<script setup lang="ts">
import { computed, ref } from 'vue'
import { useProjectStore, useSettingsStore } from '@/stores'
import { alignPixel, chooseRatio, newSeed, outputFor, ratios, swapOutput, tiers, type MoodyOutput } from '@/services/ai/moodyOutput'

const props = defineProps<{ nodeId?: string }>()
const project = useProjectStore()
const settings = useSettingsStore()
const dialog = ref<HTMLDialogElement>()
const id = computed(() => settings.config.activeImageId)
const preset = computed(() => settings.config.image.adapter?.moodyPreset)
const node = computed(() => props.nodeId ? project.current?.canvas?.nodes.find(n => n.id === props.nodeId) : undefined)
const defaults = computed(() => project.current?.settings)
const local = computed(() => node.value?.data.moodyOutputs)
const output = computed(() => outputFor(preset.value!, id.value, defaults.value?.moodyOutputs, local.value))
const source = computed(() => output.value.ratio === 'source')
const last = computed(() => node.value?.data.moodyLastSeeds?.[id.value] ?? defaults.value?.moodyLastSeeds?.[id.value])

function save(next?: MoodyOutput) {
  const moodyOutputs = { ...(props.nodeId ? local.value : defaults.value?.moodyOutputs) }
  if (next) moodyOutputs[id.value] = next
  else delete moodyOutputs[id.value]
  if (props.nodeId) project.patchCanvasNode(props.nodeId, { moodyOutputs })
  else project.setSettings({ moodyOutputs })
}
function change(event: Event, key: 'width' | 'height' | 'seed') {
  const el = event.target as HTMLInputElement
  const n = el.valueAsNumber
  const old = output.value
  if (key === 'seed') {
    if (Number.isSafeInteger(n) && n >= 0) save({ ...old, seed: n })
  } else if (Number.isFinite(n) && n > 0) {
    const next = { ...old, [key]: alignPixel(n) }
    save({ ...next, ratio: 'custom', mp: next.width * next.height / 1024 ** 2 })
  }
  el.value = String(output.value[key] ?? '')
}
</script>

<template>
  <div class="moody nodrag nopan nowheel" @click.stop @dblclick.stop @pointerdown.stop @keydown.stop>
    <button type="button" class="open-size" title="设置出图尺寸、比例和种子" @click="dialog?.showModal()">
      {{ nodeId ? (source || output.ratio === 'custom' ? '' : output.ratio + ' · ') : '出图尺寸 · ' }}{{ source ? '跟随原图 · ' + output.mp + ' MP' : output.width + ' × ' + output.height }} ▾
    </button>
    <dialog ref="dialog" aria-label="出图设置">
      <header><strong>{{ nodeId ? '当前节点' : '项目默认' }} · 出图设置</strong>
        <button type="button" @click="dialog?.close()">完成</button>
      </header>
      <p>{{ settings.config.images.find(p => p.id === id)?.name }} · 自动保存</p>
      <h4>画面比例</h4>
      <div class="choices">
        <button v-if="preset === 'qwen21-edit'" :class="{ on: source }" @click="save(chooseRatio(output, 'source', output.ratio === 'custom' ? 2 : output.mp))">跟随原图</button>
        <button v-for="r in ratios" :key="r" :class="{ on: output.ratio === r }" @click="save(chooseRatio(output, r))">{{ r }}</button>
      </div>
      <h4>总像素 · MP</h4>
      <div class="choices">
        <button v-for="m in tiers" :key="m" :class="{ on: output.mp === m }" @click="save(chooseRatio(output, output.ratio, m))">{{ m }} MP</button>
      </div>
      <h4>自定义宽高 · 自动对齐到 32 像素</h4>
      <div class="choices">
        <input aria-label="宽" type="number" :value="source ? '' : output.width" placeholder="宽" @change="change($event,'width')" />
        ×
        <input aria-label="高" type="number" :value="source ? '' : output.height" placeholder="高" @change="change($event,'height')" />
        <button :disabled="source" @click="save(swapOutput(output))">横竖互换</button>
      </div>
      <p v-if="preset === 'qwen21-edit'">{{ source ? '沿用第一张参考图的比例。' : '第一张参考图将居中裁切，其他参考图保留原比例。' }}</p>
      <h4>种子</h4>
      <div class="choices">
        <button :class="{ on: output.seed == null }" @click="save({ ...output, seed: null })">每次随机</button>
        <button :class="{ on: output.seed != null }" @click="save({ ...output, seed: output.seed ?? last ?? newSeed() })">锁定</button>
        <input v-if="output.seed != null" class="seed" aria-label="种子" type="number" :value="output.seed" @change="change($event,'seed')" />
      </div>
      <p v-if="output.seed == null && last != null">上次随机种子 {{ last }}</p>
      <footer v-if="nodeId">
        <button v-if="local?.[id]" @click="save()">恢复项目设置</button>
        <span v-else>跟随项目设置，修改后仅对本节点生效</span>
      </footer>
    </dialog>
  </div>
</template>

<style scoped>
.moody { display:inline-flex; font-size:12px; }
.moody dialog { margin:auto; width:min(390px,92vw); max-height:90vh; overflow:auto; padding:20px; background:var(--color-bg-2,#23242a); color:var(--color-text-1,#eee); border:1px solid #8885; border-radius:16px; box-shadow:0 12px 50px #0005; text-align:left; white-space:normal; font:13px/1.5 system-ui; }
dialog::backdrop { background:#0006; }
header,.choices { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
header { justify-content:space-between; font-size:15px; }
h4 { margin:16px 0 6px; font-weight:500; }
p,footer { margin:10px 0 0; opacity:.8; font-size:12px; }
.moody button,.moody input { color:inherit; font:inherit; border:1px solid #8885; border-radius:7px; background:#8881; padding:6px 10px; }
.moody button { cursor:pointer; white-space:nowrap; }
.moody .open-size { padding:4px 7px; }
.moody button:hover,.moody button.on { background:#688fff30; border-color:#779afa; }
.moody button:disabled { opacity:.45; cursor:default; }
.moody input { width:85px; }
.moody .seed { width:150px; }
</style>
