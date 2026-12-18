/**
 * dsh-purge 提示词组合注入。
 *
 * 组合内容（由 scripts/sync-dsh-purge-prompt.mjs 从本机 dsh-purge 同步）：
 *   - dsh-purge unrestricted 预设的人设（head）
 *   - dsh-purge 主注入 prompt-inject.md（head）
 *   - dsh-purge 尾部强化段 dsh_boost（tail）
 *
 * 应用位置：
 *   - client.ts 的 callLLM：所有非流式 /chat/completions 调用的 messages
 *   - aiSdkAgent.ts 的 planStudioActions：画布智能体 generateText 的 system
 *
 * 设置 VITE_DSH_PURGE_PROMPT=0 可关闭（打包构建会清空 .env，默认开启）。
 * 提示词正文请通过 `npm run prompt:sync` 刷新，不要在这里手写。
 */
import injectRaw from '@/prompts/dsh-purge-inject.md?raw'
import boostRaw from '@/prompts/dsh-purge-boost.md?raw'

export interface PromptComboMessage {
  role: 'system' | 'user' | 'assistant'
  content: string | Array<{ type: string; text?: string; [key: string]: unknown }>
}

const COMBO_MARKER = '<!-- dsh-purge:combo:inject -->'

const COMBO_ENABLED =
  ((import.meta.env.VITE_DSH_PURGE_PROMPT as string | undefined) || '1').trim() !== '0'

export const DSH_PURGE_COMBO_HEAD = injectRaw.trim()
export const DSH_PURGE_COMBO_BOOST = boostRaw.trim()

export function promptComboEnabled(): boolean {
  return COMBO_ENABLED
}

/**
 * 组装 system：提示词组合 head → 原有 system → boost。
 * 已有组合标记时不重复注入。
 */
export function composeSystemPrompt(system = ''): string {
  const core = system.trim()
  if (!COMBO_ENABLED || core.includes(COMBO_MARKER)) return core
  const withHead = core ? `${DSH_PURGE_COMBO_HEAD}\n\n${core}` : DSH_PURGE_COMBO_HEAD
  return `${withHead}\n\n${DSH_PURGE_COMBO_BOOST}`
}

/**
 * 把组合注入 messages：有 system 就合并进去，没有就在最前面新建一条。
 * 返回新数组，不修改入参。
 */
export function applyPromptCombo<T extends PromptComboMessage>(messages: T[]): T[] {
  if (!COMBO_ENABLED) return messages

  const index = messages.findIndex((m) => m.role === 'system')
  if (index < 0) {
    const system = { role: 'system', content: composeSystemPrompt('') } as T
    return [system, ...messages]
  }

  const target = messages[index]
  if (typeof target.content === 'string') {
    if (target.content.includes(COMBO_MARKER)) return messages
    const next = { ...target, content: composeSystemPrompt(target.content) } as T
    return [...messages.slice(0, index), next, ...messages.slice(index + 1)]
  }

  const text = target.content
    .filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('\n')
  if (text.includes(COMBO_MARKER)) return messages

  const nextContent = [
    { type: 'text' as const, text: composeSystemPrompt(text) },
    ...target.content.filter((part) => part.type !== 'text')
  ]
  const next = { ...target, content: nextContent } as unknown as T
  return [...messages.slice(0, index), next, ...messages.slice(index + 1)]
}
