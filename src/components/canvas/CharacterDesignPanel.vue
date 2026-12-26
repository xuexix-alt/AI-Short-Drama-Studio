<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { Subject } from '@/types'
import { useProjectStore, useSettingsStore, useToastStore } from '@/stores'
import { getSkillBody } from '@/skills'
import { callLLM, getAIMode } from '@/services/ai/client'
import { designSchema, designText, parseDesign, parts, sheetRatio, type Design } from '@/services/ai/characterDesign'
import { outputFor } from '@/services/ai/moodyOutput'
import { withPictureControl } from '@/services/ai/image'
import { defaultSubjectSheetPrompt, subjectSendPrompt } from '@/utils/nodePrompt'
import { lookFromScript } from '@/utils/visualStyle'

const props = defineProps<{ subject: Subject; nodeId: string }>()
const project = useProjectStore()
const settings = useSettingsStore()
const toast = useToastStore()
const modal = ref<HTMLDialogElement>()
const draft = ref<Design>()
const plannedDirection = ref('')
const direction = ref('')
const error = ref('')
const busy = ref(false)
const saving = ref(false)
let request: AbortController | undefined
const script = computed(() => project.current?.script?.content?.trim() || '')
const size = computed(() => {
  const cfg = settings.config
  const preset = cfg.image.adapter?.moodyPreset
  const node = project.current?.canvas?.nodes.find(n => n.id === props.nodeId)
  return preset ? outputFor(preset, cfg.activeImageId, project.current?.settings.moodyOutputs, node?.data.moodyOutputs) : undefined
})
const proposed = computed(() => {
  const p = project.current
  if (!p || !draft.value) return ''
  const s = { ...props.subject, description: designText(draft.value) }
  return sheetRatio(defaultSubjectSheetPrompt(s, p), size.value)
})
const current = computed(() => project.current ? sheetRatio(subjectSendPrompt(props.subject, project.current), size.value) : '')
const complete = computed(() => draft.value && (Object.keys(parts) as (keyof typeof parts)[]).every(k => draft.value![k].trim()))
const snapshot = () => JSON.stringify([project.current?.id, script.value, props.subject.id, props.subject.name, props.subject.description, props.subject.sheetPrompt])
let opened = ''
function open() {
  opened = snapshot()
  error.value = ''
  const saved = props.subject.characterDesign
  draft.value = saved ? { ...saved.plan } : undefined
  direction.value = saved?.direction || ''
  plannedDirection.value = direction.value
  modal.value?.showModal()
}
function stop() {
  request?.abort()
  request = undefined
  busy.value = false
}
onBeforeUnmount(stop)
async function plan() {
  if (!project.current || busy.value) return
  error.value = ''
  const controller = new AbortController()
  request = controller
  busy.value = true
  try {
    if (getAIMode() === 'mock') throw new Error('请在设置里启用真实文本模型。')
    const s = props.subject
    const text = script.value
    const response = await callLLM({
      messages: [
        { role: 'system', content: getSkillBody('character-design') + '\n' + designSchema },
        { role: 'user', content: JSON.stringify({
          name: s.name, role: s.role, currentDescription: s.description, existingPrompt: s.sheetPrompt,
          style: lookFromScript(project.current.script).medium, direction: direction.value,
          otherCharacters: project.current.subjects?.filter(x => x.id !== s.id).map(x => [x.name,x.description]),
          script: text
        }) }
      ],
      temperature: 0.55, maxTokens: 2200, jsonMode: true, disableThinking: true, signal: controller.signal
    })
    if (request === controller) {
      draft.value = parseDesign(response.content, text)
      plannedDirection.value = direction.value
    }
  } catch (e) {
    if (!controller.signal.aborted) error.value = e instanceof Error ? e.message : String(e)
  } finally {
    if (request === controller) { busy.value = false; request = undefined }
  }
}
async function apply() {
  if (!draft.value || !complete.value || busy.value || saving.value || !project.current) return
  if (snapshot() !== opened) { error.value = '剧本或角色已更改，请关闭后重新打开核对。'; return }
  saving.value = true
  try {
    const s = props.subject
    project.updateSubject(s.id, {
      description: designText(draft.value), sheetPrompt: proposed.value,
      characterDesign: { plan: { ...draft.value }, direction: direction.value, original: s.characterDesign?.original ?? s.description }
    })
    await project.save()
    modal.value?.close()
    toast.success('人物设定已写入，已有图片保留。需要新图时点重新生成。')
  } catch (e) { error.value = '保存失败，请检查项目目录。' + String(e) }
  finally { saving.value = false }
}
</script>

<template>
  <div class="designer nodrag nopan nowheel" @click.stop @pointerdown.stop @dblclick.stop @keydown.stop>
    <button type="button" class="primary" @click="open">人物设定</button>
    <span>{{ subject.characterDesign ? '已应用 · 可重新规划' : '规划外貌与四视图提示词' }}</span>
    <dialog ref="modal" aria-label="人物设定" @close="stop">
      <header><strong>{{ subject.name }} · 人物设定</strong><button @click="modal?.close()">关闭</button></header>
      <main v-if="modal">
        <small>当前项目正文 {{ script.length }} 字 · {{ settings.config.llm.model }}</small>
        <p v-if="!script || /^##\s*故事背景\s*$/m.test(script) && !/^##\s*(人物|场景|第)/m.test(script)" class="warn">正文缺失或只有故事背景。请核对完整稿，缺少的外貌将作为设计建议。</p>
        <p>{{ subject.characterDesign?.original || subject.description }}</p>
        <details><summary>当前四视图提示词</summary><p>{{ current }}</p></details>
        <label>设计要求（可选）<textarea v-model="direction" :disabled="busy" rows="2" placeholder="例如保留圆框眼镜，深灰通勤装，避免西装领带" /></label>
        <button class="primary" :disabled="busy || saving" @click="plan">{{ busy ? '规划中…' : draft ? '重新规划' : 'AI 规划人物' }}</button>
        <button v-if="busy" @click="stop">停止</button>
        <p v-if="error" class="warn" role="alert">{{ error }}</p>
        <p v-if="draft && direction !== plannedDirection" class="warn">设计要求已改变，请重新规划后应用。</p>
        <template v-if="draft">
          <p><b>剧本原文</b>　{{ draft.quote && script.includes(draft.quote) ? draft.quote : '未找到可核对的原文' }}</p>
          <p><b>设计补充</b>　{{ draft.additions || '未标注，请对照原文检查' }}</p>
          <p v-if="draft.conflicts" class="warn">待核对 · {{ draft.conflicts }}</p>
          <p v-if="draft.temporary">临时状态（不写入基础造型） · {{ draft.temporary }}</p>
          <div class="grid">
            <label v-for="(title,k) in parts" :key="k">{{ title }}
              <textarea v-model="draft[k]" :disabled="busy || saving" rows="4" />
            </label>
          </div>
          <b>四视图提示词预览</b>
          <p class="preview">{{ size ? withPictureControl(proposed) : proposed }}</p>
        </template>
      </main>
      <footer><small>应用会替换当前外貌与出图提示词，保留已有图片和语音。</small>
        <button class="primary" :disabled="!complete || busy || saving || direction !== plannedDirection" @click="apply">应用到角色</button>
      </footer>
    </dialog>
  </div>
</template>

<style scoped>
.designer { display:flex; align-items:center; gap:10px; margin:8px 0; font:13px/1.55 system-ui; }
.designer span,small { opacity:.76; }
dialog { width:min(760px,94vw); padding:0; margin:auto; border:1px solid #808b9b55; border-radius:16px; color:var(--color-text-1,#edf1fa); background:var(--color-bg-1,#161b24); white-space:normal; text-align:left; box-shadow:0 20px 70px #0007; }
dialog::backdrop { background:#05081299; }
header,footer { display:flex; align-items:center; justify-content:space-between; padding:12px 20px; gap:12px; border-block:1px solid #8893a322; }
strong { font-size:16px; }
main { max-height:65vh; overflow:auto; padding:16px 20px; }
button,summary { cursor:pointer; }
.designer button { background:#8290ad22; border:1px solid #8290ad44; border-radius:7px; padding:6px 12px; color:inherit; }
.designer button.primary { background:#196ea6; color:white; }
.designer button:hover { filter:brightness(1.18); }
.designer button:disabled { opacity:.48; cursor:default; }
p { margin:9px 0; white-space:pre-wrap; overflow-wrap:anywhere; }
.warn { color:#e29945; }
.grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:0 14px; }
label { display:block; margin:12px 0; }
.designer textarea,.preview { display:block; box-sizing:border-box; width:100%; margin-top:5px; padding:10px; border-radius:8px; background:#8590a313; border:1px solid #8690a44d; color:inherit; font:inherit; resize:vertical; }
</style>
