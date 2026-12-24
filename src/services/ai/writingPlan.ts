import { parseJsonRobust } from '@/utils/jsonRepair'
import { playSceneHeadings } from '@/utils/playContinue'
import type { Collaboration, Interview, Question } from '../canvas/writingSession'
import develop from '@/skills/screenwriter/develop.md?raw'
import dialogue from '@/skills/screenwriter/dialogue.md?raw'
import action from '@/skills/screenwriter/action.md?raw'
import review from '@/skills/screenwriter/review.md?raw'
import { getSkillBody } from '@/skills'
import { callLLM } from './client'
import { assertScriptCompletion } from './scriptCompletion'
import { throwIfAborted } from './abort'

export interface WritingContext {
  mode: Collaboration
  instruction: string
  decisions: string
  resume?: { card: Interview; answer: string }
  ask: (data: Pick<Interview, 'questions' | 'reason' | 'plan' | 'round' | 'answers'>) => Promise<string>
  progress?: (text: string) => void
}

export function questionsOf(raw: unknown): Question[] {
  if (!Array.isArray(raw)) return []
  const questions: Question[] = []
  for (const q of raw) {
    if (typeof q?.title !== 'string' || !q.title.trim() || questions.some(x => x.title === q.title.trim())) continue
    const options: string[] = Array.isArray(q.options)
      ? [...new Set<string>(q.options.filter((s: unknown) => typeof s === 'string' && s.trim()).map((s: string) => s.trim()))].slice(0, 5)
      : []
    const recommended = Number.isInteger(q.recommended) && options[q.recommended] ? q.recommended : undefined
    questions.push({ title: q.title.trim(), options, recommended, multi: q.type === 'multi' })
    if (questions.length === 3) break
  }
  return questions
}

export function applyReview(text: string, changes: unknown): string {
  if (!Array.isArray(changes)) throw Error('审稿格式错误')
  let result = text
  for (const patch of changes) {
    const before = patch?.before, after = patch?.after
    if (typeof before !== 'string' || typeof after !== 'string' || !before.trim() || !after.trim()
      || /^\s*#/m.test(before) || /^\s*#/m.test(after) || !result.includes(before)
      || result.indexOf(before) !== result.lastIndexOf(before)) continue
    result = result.replace(before, () => after)
  }
  return result
}

export function validPlay(text: string, continuation: boolean) {
  return Boolean(playSceneHeadings(text).length && (continuation ||
    (/^#\s+\S/m.test(text) && ['故事背景','人物','环境与场景'].every(title => text.includes('## ' + title)))))
}

export function writer(model: string | undefined, signal?: AbortSignal) {
  async function json(system: string, user: string) {
    const resp = await callLLM({
      model, signal, temperature: 0.35, disableThinking: true, timeoutMs: 300_000,
      useProviderOutputLimit: true,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
    })
    throwIfAborted(signal)
    assertScriptCompletion(resp)
    return parseJsonRobust(resp.content)
  }

  async function prepare(user: string, ctx: WritingContext) {
    const auto = ctx.mode === 'auto' || /直接写|直接生成|你自己决定|你决定|交给\s*(?:你|AI)|不要问|别问|不用问|无需提问|全自动|全流程/i.test(ctx.instruction)
    const rounds = auto ? 0 : ctx.mode === 'deep' ? 2 : 1
    const resume = ctx.resume
    let plan = resume?.card.plan ?? ''
    let answers = resume?.card.answers ?? ''
    let round = resume?.card.round ?? 0
    let skip = false
    if (resume) {
      skip = !resume.answer
      answers = [answers, resume.answer].filter(Boolean).join('\n')
      round++
    }
    const facts = () => [user, ctx.decisions && '历史创作决定（本次明确要求优先）：'+ctx.decisions, answers && '本次用户确认（优先于草案）：'+answers].filter(Boolean).join('\n')
    while (!skip && (!plan || round < rounds && ctx.mode === 'deep')) {
      ctx.progress?.('正在分析人物动机、剧情边界和场次…')
      const task = round >= rounds ? '自行确定未指定细节，不提问。'
        : ctx.mode === 'deep' ? (round ? '根据第一轮回答，提出具体的分场或转折方案供选择。' : '先请用户选择人物关系或主线方向，至少提供两个不同走向。')
        : '仅遇到重要分歧时调用 ask_user，信息充分就直接完成方案。'
      const result = await json(`你是剧情开发编剧。只做内部规划，不写正文。\n${develop}
${task}
只返回 JSON，plan 用简短文字写清不可改事实、人物动机、因果与逐场变化。kinds 可标注文戏或动作戏。
{"plan":"...","kinds":["文戏"],"tool":"ready"}
需要提问则 tool 改成 "ask_user"，附加 reason 和 questions 数组，最多3项，格式 {"title":"具体问题","type":"single 或 multi","options":["方案甲","方案乙"],"recommended":0}。推荐索引从0开始。可混搭方案用 multi。`, [facts(), plan && '上一轮暂拟方案：' + plan].filter(Boolean).join('\n'))
      const summary = typeof result?.plan === 'string' ? result.plan.trim() : result?.plan ? JSON.stringify(result.plan) : ''
      const questions = questionsOf(result?.questions).filter(q => ![ctx.decisions, answers].some(s => s.includes(q.title + ' →')))
      plan = [summary, Array.isArray(result?.kinds) ? result.kinds.join('、') : ''].filter(Boolean).join('\n')
      if (round >= rounds || result?.tool !== 'ask_user' || !questions.length) {
        if (!summary) throw Error('编剧未返回可用的剧情方案，请重试')
        break
      }
      ctx.progress?.('等待你在右侧确认创作方向…')
      const answer = await ctx.ask({ plan, round, answers, questions, reason: typeof result.reason === 'string' ? result.reason : '' })
      if (!answer) break
      answers = [answers, answer].filter(Boolean).join('\n')
      round++
      if (round >= rounds || /不要问|直接写|你决定|别问/.test(answer)) break
    }
    const manual = getSkillBody('ai-short-film-screenwriter')
    const sections = manual.split(/(?=^## )/m).filter(s => /^## (故事引擎|逐场|AI 制作)/.test(s))
      .map(s => s.split('使用以下场次格式')[0].trim())
    const skills = [develop, ...sections, dialogue]
    if (/动作戏|打斗|打戏|追逐|追杀|武打|搏斗|交战|战斗/.test(plan + facts())) skills.push(action)
    return { answers, plan, facts: facts(), skills: skills.join('\n') }
  }

  async function check(text: string, facts: string, progress?: (msg: string) => void) {
    progress?.('正在审查因果、人物和对白…')
    try {
      const result = await json(review, facts + '\n待修正文：\n' + text)
      const revised = applyReview(text, result?.patches)
      if (revised !== text) progress?.('已按审稿意见局部修订')
      return revised
    } catch (err) {
      throwIfAborted(signal)
      progress?.('审稿未完成，保留生成稿：' + (err instanceof Error ? err.message : String(err)))
      return text
    }
  }
  return { prepare, check }
}
