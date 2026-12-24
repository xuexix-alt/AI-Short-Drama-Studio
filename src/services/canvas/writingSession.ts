import { watch } from 'vue'
import { useProjectStore } from '@/stores/project'

export type Collaboration = 'smart' | 'auto' | 'deep'
export interface Question {
  title: string
  options: string[]
  recommended?: number
  multi: boolean
}
export interface WritingRequest {
  mode?: 'write' | 'continue'
  hint?: string
  brief?: string
  instruction?: string
}
export interface Interview {
  id: string
  questions: Question[]
  reason: string
  plan: string
  round: number
  request: WritingRequest
  model?: string
  source: string
  answers: string
  selected: number[][]
  note: string
}
export interface WritingSession {
  mode?: Collaboration
  decisions?: string
  pending?: Interview
}

const live = new Map<string, (answer: string | null) => void>()

export function replyToWriter(id: string, answer: string | null) {
  const finish = live.get(id)
  if (!finish) return false
  finish(answer)
  return true
}

export async function askUser(card: Interview, signal?: AbortSignal): Promise<string> {
  const store = useProjectStore()
  const owner = store.current
  if (!owner || signal?.aborted) throw new DOMException('用户取消', 'AbortError')
  owner.writing ??= {}
  const state = owner.writing
  let cleanup = () => {}
  if (state.pending) throw Error('请先处理右侧的编剧提问')
  state.pending = card
  owner.updatedAt = Date.now()
  try {
    return await new Promise<string>((resolve, reject) => {
      const cancel = () => reject(new DOMException('用户取消编剧提问', 'AbortError'))
      live.set(card.id, answer => answer === null ? cancel() : resolve(answer))
      const stop = watch(() => store.current, p => { if (p !== owner) cancel() }, { flush: 'sync' })
      signal?.addEventListener('abort', cancel, { once: true })
      cleanup = () => {
        stop()
        signal?.removeEventListener('abort', cancel)
        live.delete(card.id)
      }
      store.save().catch(reject)
    })
  } finally {
    cleanup()
    if (owner === store.current && owner.writing?.pending?.id === card.id) {
      delete owner.writing.pending
      owner.updatedAt = Date.now()
      await store.save()
    }
  }
}
