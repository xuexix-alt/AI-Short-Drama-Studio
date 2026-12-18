import assert from 'node:assert/strict'
import { build } from 'esbuild'

const built = await build({
  entryPoints: ['src/services/ai/nsfwPrompt.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node'
})
const mod = await import(
  'data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64')
)

const {
  detectNsfwScene,
  nsfwGuidanceForMessages,
  applyNsfwPromptSpec,
  getNsfwCallStatus,
  NSFW_PROMPT_MARKER
} = mod

// SFW 不误报
assert.equal(detectNsfwScene('他推开院门，月光落在青石台阶上，远处传来更夫的梆子声。'), false)
assert.equal(detectNsfwScene('她吻住他的额头，说了一声晚安。'), false, '单一中等信号不触发')
assert.equal(detectNsfwScene('这是全片的高潮，众人起身欢呼。'), false, '叙事高潮不触发')
assert.equal(detectNsfwScene('裸露的岩石被雨水打湿。'), false, '自然景物不触发')

// 明确 NSFW 命中
assert.equal(detectNsfwScene('他把她的衣衫褪下，手指探入两腿之间。她的喘息变得急促。'), true)
assert.equal(detectNsfwScene('She moans as his hips thrust forward and hold her close.'), true)
assert.equal(detectNsfwScene('请写一段 NSFW 剧情，要露骨一点。'), true, '明确请求触发')

// 规范内容
const guidance = nsfwGuidanceForMessages([{ role: 'user', content: '她的衣衫褪下，两腿之间一片湿润，喘息不止。' }])
assert.ok(guidance.includes(NSFW_PROMPT_MARKER))
assert.match(guidance, /词汇轮换与丰富度/u)
assert.match(guidance, /不要主动把普通剧情升级为 NSFW/u)
assert.match(guidance, /湿滑/u)
assert.match(guidance, /阴唇/u)
assert.match(guidance, /penis, shaft, glans/u)
assert.match(guidance, /不改变任务要求的 JSON 字段/u)

// SFW 消息保持原数组
const sfw = [{ role: 'system', content: '任务' }, { role: 'user', content: '写一个雨天告别的剧本。' }]
assert.equal(applyNsfwPromptSpec(sfw), sfw)
assert.equal(nsfwGuidanceForMessages(sfw), '')

// system 中出现的词不参与检测
assert.equal(
  nsfwGuidanceForMessages([
    { role: 'system', content: '术语参考：阴唇、阴茎、精液。' },
    { role: 'user', content: '他练完太极回家。' }
  ]),
  ''
)

// 有 system：追加且不改入参
const messages = [
  { role: 'system', content: '任务：写下一场。' },
  { role: 'user', content: '她的衣衫褪下，两腿之间一片湿润，喘息不止。' }
]
const applied = applyNsfwPromptSpec(messages)
assert.notEqual(applied, messages)
assert.equal(messages[0].content, '任务：写下一场。')
assert.match(applied[0].content, /任务：写下一场。/)
assert.ok(applied[0].content.includes(NSFW_PROMPT_MARKER))
assert.equal(applied[1], messages[1])
assert.equal(applied[0].content.split(NSFW_PROMPT_MARKER).length - 1, 1)

// 不重复注入
const again = applyNsfwPromptSpec(applied)
assert.equal(again, applied)

// 没有 system：新建一条
const noSystem = [{ role: 'user', content: '她的衣衫褪下，两腿之间一片湿润，喘息不止。' }]
const withSystem = applyNsfwPromptSpec(noSystem)
assert.equal(withSystem.length, 2)
assert.equal(withSystem[0].role, 'system')
assert.ok(withSystem[0].content.includes(NSFW_PROMPT_MARKER))
assert.equal(withSystem[1], noSystem[0])

// 发送按钮强制开关：SFW 也追加
const forced = applyNsfwPromptSpec(
  [{ role: 'system', content: '任务：写雨天告别。' }, { role: 'user', content: '两个人站在站台。' }],
  true
)
assert.ok(forced[0].content.includes(NSFW_PROMPT_MARKER))
assert.equal(getNsfwCallStatus().applied, true, '强制调用后状态为已调用')

// 关掉强制后，下一次 SFW 请求把状态复位
applyNsfwPromptSpec([{ role: 'user', content: '两个人站在站台，列车进站。' }], false)
assert.equal(getNsfwCallStatus().applied, false, 'SFW 请求后状态为未调用')

console.log(
  'PASS nsfw scene detection, conditional guidance injection, forced toggle, call status, no duplicate, SFW untouched'
)
