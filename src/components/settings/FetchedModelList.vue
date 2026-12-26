<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    models: string[]
    /** 已经加入配置的模型，用于标记；仍可点击切换为当前模型 */
    added?: string[]
    hint?: string
  }>(),
  {
    added: () => [],
    hint: '点一下加入并设为当前'
  }
)

const emit = defineEmits<{
  pick: [name: string]
}>()

const MAX_VISIBLE = 200
const filter = ref('')

const addedSet = computed(() => new Set(props.added || []))
const matched = computed(() => {
  const q = filter.value.trim().toLowerCase()
  if (!q) return props.models
  return props.models.filter((m) => m.toLowerCase().includes(q))
})
const visible = computed(() => matched.value.slice(0, MAX_VISIBLE))

watch(
  () => props.models,
  () => {
    filter.value = ''
  }
)
</script>

<template>
  <div class="fetched">
    <div class="head">
      <span>接口返回 <b>{{ models.length }}</b> 个模型</span>
      <span class="hint">{{ hint }}</span>
    </div>
    <input
      v-if="models.length > 8"
      v-model="filter"
      class="search"
      type="search"
      placeholder="筛选模型名，例如 deepseek / qwen"
      aria-label="筛选拉取到的模型"
    />
    <div class="list">
      <button
        v-for="m in visible"
        :key="m"
        type="button"
        class="item"
        :class="{ added: addedSet.has(m) }"
        :title="m"
        @click="emit('pick', m)"
      >
        <span class="name">{{ m }}</span>
        <span v-if="addedSet.has(m)" class="badge">已在列表</span>
      </button>
      <p v-if="!matched.length" class="empty">没有匹配「{{ filter.trim() }}」的模型</p>
    </div>
    <p v-if="matched.length > visible.length" class="more">
      匹配到 {{ matched.length }} 个，先显示前 {{ visible.length }} 个；输入关键词可缩小范围。
    </p>
  </div>
</template>

<style scoped>
.fetched {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  max-width: 560px;
  margin-top: 8px;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-bg-1);
}
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-text-3);
}
.head b {
  color: var(--color-text-1);
  font-weight: 650;
}
.hint {
  font-size: 11px;
  color: var(--color-text-4);
}
.search {
  box-sizing: border-box;
  width: 100%;
  margin: 0;
  padding: 6px 9px;
  border: 1px solid var(--color-border);
  border-radius: 4px;
  background: var(--color-bg-2);
  color: var(--color-text-1);
  font: inherit;
  font-size: 12px;
}
.search::placeholder {
  color: var(--color-text-4);
}
.list {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 6px;
  max-height: 220px;
  overflow-y: auto;
  padding-right: 2px;
}
.item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  margin: 0;
  padding: 5px 8px;
  border: 1px solid var(--color-border);
  border-radius: 4px;
  background: var(--color-bg-2);
  color: var(--color-text-2);
  font-size: 12px;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
}
.item:hover {
  border-color: var(--color-border-strong, var(--color-accent));
  background: var(--color-bg-3);
  color: var(--color-text-1);
}
.item.added {
  border-color: var(--color-accent);
  background: var(--color-fill, rgba(124, 58, 237, 0.12));
  color: var(--color-text-1);
}
.name {
  overflow-wrap: anywhere;
}
.badge {
  flex-shrink: 0;
  font-size: 10px;
  color: var(--color-text-4);
}
.empty {
  margin: 0;
  padding: 4px 0;
  font-size: 12px;
  color: var(--color-text-4);
}
.more {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--color-text-4);
}
</style>
