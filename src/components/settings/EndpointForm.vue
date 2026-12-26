<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { ProviderPreset } from '@/services/ai/providers'
import { applyProviderPreset, findProvider, matchProviderId } from '@/services/ai/providers'
import type { AdapterConfig } from '@/services/ai/adapters'
import { fetchLanguageModelList } from '@/services/ai/modelListClient'
import FetchedModelList from '@/components/settings/FetchedModelList.vue'

const props = defineProps<{
  title: string
  hint?: string
  presets: ProviderPreset[]
  baseUrl: string
  apiKey: string
  model: string
  models: string[]
  provider?: string
  /** 语言模型接入可用的高级鉴权设置（authHeader / authPrefix） */
  adapter?: AdapterConfig
  /** 仅语言模型接入显示「拉取模型列表」 */
  fetchModels?: boolean
}>()

const emit = defineEmits<{
  patch: [
    patch: {
      provider?: string
      baseUrl?: string
      apiKey?: string
      model?: string
      models?: string[]
    }
  ]
  addModel: [name: string]
  removeModel: [name: string]
}>()

const draft = ref('')
const showKey = ref(false)
const fetchingModels = ref(false)
const fetchedModels = ref<string[]>([])
const fetchMessage = ref('')
const fetchFailed = ref(false)
let fetchSeq = 0

const providerId = computed({
  get() {
    if (props.provider && props.presets.some((p) => p.id === props.provider)) return props.provider
    return matchProviderId(props.baseUrl, props.presets)
  },
  set(id: string) {
    const preset = findProvider(id, props.presets)
    // 换官方来源时只留下该来源的默认模型名。其余目录名要点「加入」才算配置。
    const base =
      preset.id === 'custom' ? props : { ...props, model: '', models: [] as string[] }
    emit('patch', applyProviderPreset(base, preset))
  }
})

const baseUrlModel = computed({
  get: () => props.baseUrl,
  set: (v: string) => emit('patch', { baseUrl: v })
})

const apiKeyModel = computed({
  get: () => props.apiKey,
  set: (v: string) => emit('patch', { apiKey: v })
})

const currentPreset = computed(() => findProvider(providerId.value, props.presets))

watch(
  () => props.baseUrl,
  (url) => {
    const matched = matchProviderId(url, props.presets)
    if (props.provider && props.provider !== matched && matched !== 'custom') {
      emit('patch', { provider: matched })
    }
  }
)

const suggested = computed(() =>
  currentPreset.value.models.filter((m) => m && !props.models.includes(m))
)

function onAdd() {
  const name = draft.value.trim()
  if (!name) return
  emit('addModel', name)
  draft.value = ''
}

// 换了接口地址、Key 或鉴权方式后，旧的模型列表不再可信。
watch(
  () => [props.fetchModels, props.baseUrl, props.apiKey, props.adapter?.authHeader, props.adapter?.authPrefix],
  () => {
    fetchSeq += 1
    fetchingModels.value = false
    fetchedModels.value = []
    fetchMessage.value = ''
    fetchFailed.value = false
  }
)

onBeforeUnmount(() => {
  fetchSeq += 1
})

async function onFetchModels() {
  if (!props.fetchModels || fetchingModels.value) return
  if (!props.baseUrl.trim()) {
    fetchFailed.value = true
    fetchMessage.value = '请先填写 Base URL'
    return
  }
  const seq = ++fetchSeq
  fetchingModels.value = true
  fetchedModels.value = []
  fetchMessage.value = ''
  fetchFailed.value = false
  try {
    const result = await fetchLanguageModelList({
      baseUrl: props.baseUrl,
      apiKey: props.apiKey,
      adapter: props.adapter
    })
    if (seq !== fetchSeq) return
    fetchedModels.value = result.models
    fetchMessage.value = `已拉取 ${result.models.length} 个模型，点击下方模型即可加入并设为当前。`
  } catch (err) {
    if (seq !== fetchSeq) return
    fetchFailed.value = true
    fetchMessage.value = err instanceof Error ? err.message : '拉取模型列表失败，请稍后再试。'
  } finally {
    if (seq === fetchSeq) fetchingModels.value = false
  }
}
</script>

<template>
  <section class="form">
    <header class="head">
      <h3>{{ title }}</h3>
      <p v-if="hint" class="hint">{{ hint }}</p>
    </header>

    <label>API 来源</label>
    <select v-model="providerId">
      <option v-for="p in presets" :key="p.id" :value="p.id">{{ p.name }}</option>
    </select>
    <p class="hint">大厂官方和中转站都在这里配置。选择预设会自动填写推荐地址；中转站请选择“自定义”。</p>
    <p class="hint">{{ currentPreset.hint }}</p>

    <label>Base URL（接口地址）</label>
    <input
      v-model="baseUrlModel"
      :placeholder="currentPreset.baseUrl || 'https://…/v1'"
    />

    <label>API Key</label>
    <div class="secret">
      <input
        :type="showKey ? 'text' : 'password'"
        autocomplete="off"
        v-model="apiKeyModel"
        :placeholder="currentPreset.keyPlaceholder || 'sk-…'"
      />
      <button type="button" class="eye" @click="showKey = !showKey">
        {{ showKey ? '隐藏' : '显示' }}
      </button>
    </div>

    <label>模型名称</label>
    <p class="hint">
      点击模型即可设为当前使用。同一地址和 Key 支持多个模型时，也可以继续添加。
    </p>
    <div class="chips">
      <button
        v-for="m in models"
        :key="m"
        type="button"
        class="chip"
        :class="{ on: m === model }"
        @click="emit('patch', { model: m })"
      >
        {{ m }}
        <span
          v-if="models.length > 1"
          class="x"
          title="从列表移除"
          @click.stop="emit('removeModel', m)"
        >×</span>
      </button>
      <span v-if="!models.length" class="hint">还没有模型</span>
    </div>
    <div v-if="suggested.length" class="suggest">
      <span>常用，点一下加入</span>
      <button
        v-for="m in suggested"
        :key="m"
        type="button"
        class="chip ghost"
        @click="emit('addModel', m)"
      >
        + {{ m }}
      </button>
    </div>

    <template v-if="fetchModels">
      <div class="fetch-block">
        <button
          type="button"
          class="mini fetch-btn"
          :disabled="fetchingModels || !baseUrl.trim()"
          @click="onFetchModels"
        >
          {{ fetchingModels ? '正在拉取…' : '拉取模型列表' }}
        </button>
        <span
          v-if="fetchMessage"
          class="fetch-msg"
          :class="{ error: fetchFailed }"
          :role="fetchFailed ? 'alert' : 'status'"
        >{{ fetchMessage }}</span>
        <span v-else class="fetch-msg">从当前接口的 /models 获取可用模型。</span>
      </div>
      <FetchedModelList
        v-if="fetchedModels.length"
        :models="fetchedModels"
        :added="models"
        @pick="emit('addModel', $event)"
      />
    </template>

    <label>添加模型名</label>
    <div class="add-row">
      <input
        v-model="draft"
        :placeholder="currentPreset.id === 'custom' || !currentPreset.models.length
          ? '填接口要求的模型名'
          : `例如 ${currentPreset.models[0]}`"
        @keydown.enter.prevent="onAdd"
      />
      <button class="mini" type="button" @click="onAdd">加入列表</button>
    </div>

    <slot />
  </section>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 560px;
}
.head h3 {
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 700;
}
.hint {
  margin: 0 0 4px;
  font-size: 12px;
  color: var(--color-text-4);
  line-height: 1.5;
}
label {
  margin-top: 6px;
  font-size: 11px;
  color: var(--color-text-4);
}
input,
select {
  width: 100%;
  background: var(--color-bg-2);
  border: 1px solid var(--color-border);
  border-radius: 4px;
  color: var(--color-text-1);
  padding: 8px 10px;
  font: inherit;
  font-size: 13px;
  -webkit-app-region: no-drag;
  app-region: no-drag;
}
.secret {
  display: flex;
  gap: 6px;
}
.secret input {
  flex: 1;
  min-width: 0;
}
.eye {
  flex-shrink: 0;
  margin: 0;
  padding: 0 12px;
  border: 1px solid var(--color-border);
  border-radius: 4px;
  background: var(--color-bg-3);
  color: var(--color-text-2);
  font-size: 12px;
  white-space: nowrap;
}
.eye:hover {
  color: var(--color-text-1);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 4px 8px;
  border: 1px solid var(--color-border);
  border-radius: 4px;
  background: var(--color-bg-2);
  color: var(--color-text-2);
  font-size: 11px;
  cursor: pointer;
}
.chip.on {
  border-color: var(--color-accent);
  color: var(--color-text-1);
  background: rgba(124, 58, 237, 0.18);
}
.chip.ghost {
  border-style: dashed;
  opacity: 0.85;
}
.suggest {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
}
.suggest > span {
  width: 100%;
  font-size: 11px;
  color: var(--color-text-4);
}
.chip .x {
  opacity: 0.55;
  font-size: 13px;
  line-height: 1;
}
.chip .x:hover {
  opacity: 1;
  color: var(--color-error, #f87171);
}
.add-row {
  display: flex;
  gap: 6px;
  margin-top: 4px;
}
.add-row input {
  flex: 1;
  min-width: 0;
}
.mini {
  font-size: 12px;
  padding: 0 12px;
  border-radius: 4px;
  color: var(--color-text-2);
  background: var(--color-bg-3);
  white-space: nowrap;
}
.mini:hover {
  color: var(--color-text-1);
}
.fetch-block {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-top: 8px;
}
.fetch-btn {
  flex-shrink: 0;
  margin: 0;
  padding: 6px 12px;
  border: 1px solid var(--color-border);
  cursor: pointer;
}
.fetch-btn:hover:not(:disabled) {
  border-color: var(--color-border-strong, var(--color-accent));
  color: var(--color-text-1);
}
.fetch-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.fetch-msg {
  flex: 1 1 240px;
  min-width: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--color-text-4);
  overflow-wrap: anywhere;
}
.fetch-msg.error {
  color: var(--color-error, #f87171);
}
</style>
