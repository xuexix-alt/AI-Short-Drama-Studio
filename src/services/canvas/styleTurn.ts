import { lookFromTexts } from '@/utils/visualStyle'
import type { AgentIntent } from './intent'

export interface PendingStyle {
  request: string
  intent: AgentIntent
  selectedNodeId?: string
  material?: string
}

type Message = { role: string; content: string }
const promptStart = '开始制作前，你希望采用什么画风？'
export const stylePrompt = promptStart + '例如电影质感、3D 半写实、3D 卡通、日系动画、真人写实或水墨。回复画风后会接着刚才的任务做。'

/** 先去掉答复的外壳再识别。不能把「电影质感怎么样？」或创作指令吞成画风。 */
export function styleReply(text: string) {
  const value = text.trim().replace(/[。！!.，,、；;\s]+$/, '')
    .replace(/^(?:画风|风格|视觉风格)?[：:\s]*(?:就用|采用|用|选择|选|我想要|我选|要|定为)?[：:\s]*/, '')
    .replace(/吧$/, '').replace(/^[「“"](.+)[」”"]$/, '$1').trim()
  if (!value || /^(画风|风格|质感|风格要求)$/.test(value) || value.length > 32 || /[？?，,。！!：:\n]|不要|别用|不用|怎么|什么|如何|吗$|能否|还是|或者|继续|生成|开始|改成|想要|写一个/.test(value)) return
  const look = lookFromTexts('cinematic', value)
  if (look.userNamed && look.medium.toLowerCase() === value.toLowerCase()) return look
}

/** 兼容旧版已经问过画风、却把用户回复当作咨询的项目。只读紧邻提问的用户答复。 */
export function priorStyle(history: Message[]) {
  for (let i = history.length - 1; i > 0; i--) {
    if (history[i].role !== 'user' || history[i - 1].role !== 'assistant' || !history[i - 1].content.startsWith(promptStart)) continue
    const chosen = styleReply(history[i].content)
    if (chosen) return chosen
  }
}

/** 旧版对话中，空画布可能只有原始素材和多轮修改要求。仅在明确开写时恢复。 */
export function stalledBrief(history: Message[], command: string) {
  if (styleReply(command) && history.at(-1)?.role === 'assistant' && history.at(-1)?.content.startsWith(promptStart)) command = '开始创作剧情'
  if (!/^(?:请|现在|直接)?开始(?:创作|写|生成)(?:剧情|剧本|短剧)[。！!]*$/.test(command.trim())) return
  const notes: string[] = []
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i]
    if (m.role !== 'user') continue
    const text = m.content.trim()
    if (/^(?:取消|停止|不要了|不用了|算了|换个故事|新故事)/.test(text)) break
    if (text === command.trim() || styleReply(text)) continue
    notes.unshift(text)
    if (history[i + 1]?.role === 'assistant' && history[i + 1].content.startsWith(promptStart) &&
        /做成短剧|改编成短剧|写成剧本|写成短剧/.test(text.split('\n')[0]) && text.length >= 40) {
      return [...notes, command].join('\n\n')
    }
  }
}

export function requiresVisualStyle(actions: { tool: string }[]) {
  return actions.some(({ tool }) => /^(?:generate_(?:all_)?(?:shot_|prop_)?(?:sheets?|scenes?|boards?|images?|frames?|videos?)|run_node|create_(?:image|video)_node|optimize_node_prompt)$/.test(tool))
}
