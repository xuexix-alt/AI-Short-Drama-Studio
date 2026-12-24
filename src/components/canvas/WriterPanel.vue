<script setup lang="ts">
import { computed, ref } from 'vue'
import { useProjectStore, useToastStore } from '@/stores'
import { replyToWriter, type Collaboration } from '@/services/canvas/writingSession'
import { runScriptNode } from '@/services/canvas/runner'

const props = defineProps<{ preferences?: boolean }>()
const store = useProjectStore()
const toast = useToastStore()
const session = computed(() => store.current?.writing)
const card = computed(() => session.value?.pending)
const saving = ref(false)
const modes: [Collaboration, string][] = [['smart', '智能协作'], ['auto', '全自动'], ['deep', '深度共创']]
const decisions = ref(session.value?.decisions || '')
async function save(patch = {}) {
  const p = store.current
  if (!p) return
  p.writing ??= {}
  Object.assign(p.writing, patch)
  p.updatedAt = Date.now()
  await store.save()
}
const answer = computed(() => {
  const c = card.value
  if (!c) return ''
  const parts = c.questions.map((q, i) => {
    const selected = c.selected[i].map(j => q.options[j])
    return selected.length ? q.title + ' → ' + selected.join('、') : ''
  })
  return [...parts, c.note.trim()].filter(Boolean).join('\n')
})
async function submit(value: string | null) {
  const c = card.value
  if (!c || saving.value) return
  saving.value = true
  try {
    if (replyToWriter(c.id, value)) return
    // 重启后没有等待中的 Promise，从已保存的方案继续。
    if (value !== null && store.current?.script?.content !== c.source) throw Error('原稿已变更，请取消旧提问后重新生成')
    const owner = store.current
    await save({ pending: undefined })
    if (value !== null && owner === store.current) {
      try {
        await runScriptNode(c.request.mode === 'continue' ? 'continue' : 'play', undefined, undefined,
          c.model, c.request.hint, undefined, { card: c, answer: value })
      } catch (error) {
        if ((error as Error)?.name !== 'AbortError' && store.current === owner && !card.value && owner?.script?.content === c.source) await save({ pending: c })
        throw error
      }
    }
  } catch (err: any) {
    toast.error(err?.message || '恢复编剧失败')
  } finally { saving.value = false }
}
</script>

<template>
  <div v-if="props.preferences" class="prefs">
    <strong>编剧协作</strong>
    <div class="modes">
      <button v-for="[id, label] in modes" :key="id" type="button" :aria-pressed="(session?.mode || 'smart') === id"
        @click="save({ mode: id })">{{ label }}</button>
    </div>
    <small>智能协作只问关键分歧。深度共创可再讨论分场。全自动直接写稿。</small>
    <details>
      <summary>修改本项目的创作决定</summary>
      <textarea v-model="decisions" rows="4" placeholder="已确认的方向会在这里保留，可改写或清空。" />
      <button type="button" @click="save({ decisions: decisions.trim() }).then(() => toast.success('创作决定已保存'))">保存决定</button>
    </details>
  </div>
  <form v-else-if="card" class="interview" @submit.prevent="submit(answer)">
    <strong>编剧助手 · {{ card.round ? '分场与转折' : '确认创作方向' }}</strong>
    <p v-if="card.reason">{{ card.reason }}</p>
    <details v-if="card.plan"><summary>查看暂拟剧情</summary><p>{{ card.plan }}</p></details>
    <fieldset v-for="(q,i) in card.questions" :key="i">
      <legend>{{ i + 1 }}. {{ q.title }} <small v-if="q.multi">可多选</small></legend>
      <label v-for="(option,j) in q.options" :key="j">
        <input v-if="q.multi" v-model="card.selected[i]" type="checkbox" :value="j" @change="save()" />
        <input v-else type="radio" :name="'writer-' + i" :checked="card.selected[i].includes(j)"
          @change="card.selected[i] = [j]; save()" />
        <span>{{ option }} <small v-if="q.recommended === j">推荐</small></span>
      </label>
      <button v-if="!q.multi && card.selected[i].length" type="button" @click="card.selected[i] = []; save()">清除选择</button>
    </fieldset>
    <textarea v-model="card.note" rows="3" aria-label="回复编剧" placeholder="也可以直接回答，或说明如何组合方案。没选的交给 AI。" @change="save()" />
    <div class="modes">
      <button type="button" :disabled="saving" @click="submit(null)">取消</button>
      <button type="button" :disabled="saving" @click="submit('')">交给 AI</button>
      <button type="submit" class="primary" :disabled="!answer || saving">确认并继续</button>
    </div>
  </form>
</template>

<style scoped>
.prefs,.interview { font-size:13px; line-height:1.6; color:var(--nb-t1); padding:10px 0; overflow-wrap:anywhere }
.interview { flex:1; min-height:0; overflow:auto; padding:18px }
strong { font-size:14px }
.modes { display:flex; gap:6px; flex-wrap:wrap; margin:9px 0 }
button,label,textarea { background:var(--nb-bg-2); border:1px solid var(--nb-line-2); color:inherit; padding:8px; border-radius:8px; font:inherit }
button,summary,label { cursor:pointer }
button { flex:auto; padding:6px }
button:disabled { opacity:.5; cursor:default }
button[aria-pressed=true],label:has(:checked),button.primary { border-color:var(--nb-accent); background:color-mix(in srgb,var(--nb-accent) 16%,var(--nb-bg-2)) }
label { display:flex; gap:6px; align-items:baseline; margin-top:6px }
input { accent-color:var(--nb-accent) }
fieldset { min-width:0; padding:0; border:0; margin:18px 0 }
legend { font-weight:600 }
p { white-space:pre-wrap; margin:8px 0 }
small,summary { color:var(--nb-t2); font-size:12px }
textarea { width:100%; box-sizing:border-box; resize:vertical; margin-top:8px }
details { margin-top:8px }
</style>
