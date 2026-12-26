import type { MoodyOutput } from './moodyOutput'
import { parseJsonRobust } from '@/utils/jsonRepair'

export const parts = {
  face: '面部与辨识点', hair: '发型与轮廓', build: '身形与站姿', outfit: '服装、鞋履与配饰'
}
export type Design = Record<keyof typeof parts | 'quote' | 'additions' | 'conflicts' | 'temporary', string>

export const designSchema = [
  '返回一个 JSON 对象，所有字段为中文字符串，禁止 markdown。只生成指定人物的基础设定。',
  'quote 为包含人物名的连续剧本原文，最多 150 字，无依据填空字符串。additions 逐项标出新增的设计建议。conflicts 为待确认的矛盾，temporary 为临时状态，无则留空。',
  ...Object.entries(parts).map(([k, v]) => k + ' 写' + v + '，直接用于出图，不带字段名。'),
  '如果输入明显不是人物，只返回 {"error":"原因"}。'
].join('\n')

export function parseDesign(text: string, script: string): Design {
  const raw = parseJsonRobust(text)
  if (typeof raw?.error === 'string') throw new Error(raw.error)
  const data = {} as Design
  for (const key of [...Object.keys(parts), 'quote', 'additions', 'conflicts', 'temporary'] as (keyof Design)[]) {
    const value = raw?.[key]
    if (typeof value !== 'string' || (key in parts && !value.trim())) {
      throw new Error('返回的人物设定不完整，请重新规划。')
    }
    data[key] = value.trim()
  }
  if (data.quote && !script.includes(data.quote)) {
    data.quote = ''
    data.conflicts = '模型引用未能匹配剧本，已移除，请核对人物身份。' + data.conflicts
  }
  return data
}

export function designText(data: Design) {
  return (Object.keys(parts) as (keyof typeof parts)[]).map(k => data[k].trim().replace(/[。；]+$/, '')).join('。') + '。'
}

// 只改剧流四视图模板的开头，保留用户正文和其他比例描述。
export function sheetRatio(prompt: string, size?: MoodyOutput) {
  if (!size) return prompt
  const tag = size.ratio === 'source' ? '' : '【' + (size.ratio === 'custom' ? size.width + ':' + size.height : size.ratio) + '】'
  return prompt.replace(/^(?:【\d+:\d+】)?(?=「[^」]+」角色四视图)/, tag)
}
