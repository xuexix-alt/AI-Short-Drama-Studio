// Offline integration tests. Bundle the actual screenwriter, replace only external services.
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { reactive } from 'vue'
const stub = {
  './client': 'export const getAIMode=()=>"real", callLLM=req=>globalThis.llm(req)',
  './runtime': 'export const getLlmConfig=()=>({model:"test"}), getVideoPromptStyle=()=>""',
  './mock': 'export const mockStoryboardFromPrompt=()=>{}',
  '@/stores/project': 'export const useProjectStore=()=>globalThis.store',
  '@/stores/settings': 'export const useSettingsStore=()=>({config:{scriptReferenceType:"off"}})',
  '@/services/settings/directorSkill': 'export const importedDirectorPrefix=()=>"", directorPlaybookText=()=>""'
}
const result = await build({
  stdin: { contents: `export {generatePlay} from './src/services/ai/storyboard'
    export * from './src/services/ai/writingPlan'
    export * from './src/services/canvas/writingSession'`, resolveDir: process.cwd() },
  bundle:true, write:false, format:'cjs', platform:'node', external:['vue'],
  loader:{'.md':'text'}, plugins:[{ name:'offline', setup(b) {
    b.onResolve({filter:/.*/}, args => Object.hasOwn(stub,args.path) ? {path:args.path,namespace:'stub'} : undefined)
    b.onLoad({filter:/.*/,namespace:'stub'}, args => ({ contents:stub[args.path] }))
  }}]
})
const mod = { exports:{} }
new Function('module','require',result.outputFiles[0].text)(mod,createRequire(import.meta.url))
const { generatePlay, questionsOf, applyReview, askUser, replyToWriter } = mod.exports
const user = '写一场女帝微服私访'
const draft = '# 夜雨\n## 故事背景\n微服私访\n## 人物\n女帝和书生\n## 环境与场景\n驿站\n## 场景1｜雨夜\n门外雨声渐急。'
const plan = {tool:'ask_user',plan:'文戏，试探身份',questions:[{title:'揭晓身份？',options:['揭晓','隐藏'],recommended:1}]}
const revision = {patches:[{before:'门外雨声渐急。',after:'书生把伞推向她。'}]}
let queue, calls, asks
async function run(mode, instruction=user, resume, old='') {
  calls=[]; asks=0
  globalThis.llm = async req => {
    calls.push(req.messages)
    const r=queue.shift()
    assert.ok(r)
    return {content:typeof r==='string'?r:JSON.stringify(r)}
  }
  return (await generatePlay({
    topic:user, content:old, style:'cinematic', playMode:old?'continue':'write',
    writing:{mode,instruction,decisions:'保留驿站',resume,ask:async () => {asks++;return '隐藏身份'}}
  })).result
}
queue=[plan,draft,revision]
assert.match((await run('smart')).playMarkdown,/书生把伞/)
assert.equal(asks,1)
assert.equal(calls.length,3)
assert.match(calls[1][1].content,/隐藏身份/)
assert.match(calls[1][0].content,/故事引擎/)
assert.doesNotMatch(calls[1][0].content,/集号\]-\[场号/)
for (const [mode,text] of [['smart','不要问我，直接写'],['auto',user]]) {
  queue=[plan,draft,{patches:[]}]
  await run(mode,text)
  assert.equal(asks,0)
}
queue=[plan,{...plan,questions:[{title:'场尾如何收束？'}]},draft,revision]
await run('deep')
assert.equal(asks,2)
assert.match(calls[1][1].content,/隐藏身份/)
queue=[draft,revision]
await run('smart',user,{card:{round:0,answers:'',plan:'驿站'},answer:'暂不相认'})
assert.equal(calls.length,2)
assert.match(calls[0][1].content,/暂不相认/)
queue=[{plan:'续写'},'## 场景2｜清晨\n两人分别。',revision]
assert.ok((await run('auto','续写',undefined,draft)).playMarkdown.startsWith(draft))
queue=[plan,'坏格式']
await assert.rejects(run('auto'),/格式/)
assert.equal(applyReview('甲甲',[{before:'甲',after:'乙'}]),'甲甲')
assert.equal(questionsOf([null,{},...Array(5).fill(plan.questions[0])]).length,1)
let saved
globalThis.store=reactive({current:{},save:async()=>{saved=JSON.parse(JSON.stringify(store.current))}})
const pending=askUser({id:'a',questions:plan.questions})
assert.equal(saved.writing.pending.id,'a')
store.current.writing.pending.selected=[[1]]
store.current.writing={...store.current.writing}
await store.save()
assert.deepEqual(saved.writing.pending.selected,[[1]])
assert.equal(replyToWriter('a','自定义回答'),true)
assert.equal(await pending,'自定义回答')
assert.ok(!saved.writing.pending)
const controller=new AbortController()
const cancelled=askUser({id:'b'},controller.signal)
controller.abort()
await assert.rejects(cancelled,{name:'AbortError'})
assert.equal(replyToWriter('b','无效'),false)
const switching=askUser({id:'c'})
store.current={}
await assert.rejects(switching,{name:'AbortError'})
assert.equal(saved.writing.pending.id,'c')
console.log('PASS writing modes, interview, resume, dialogue, revision, continuation, format and cancellation')
