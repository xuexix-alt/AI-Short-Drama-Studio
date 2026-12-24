// Exercise the canvas router with no external requests, file reads or model usage.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
const mocks = {
  '@/services/ai/client': 'export const getAIMode=()=>"real"',
  './aiSdkAgent': 'export const planStudioActions=async()=>({say:"done",actions:[{tool:"create_image_node",text:"test"}]})',
  '@/services/settings/directorSkill':'export const importedDirectorPrefix=()=>""',
  '@/stores':'export const useProjectStore=()=>globalThis.store',
  '@/utils/videoStill':'export const shotsMissingStoryboard=()=>[],shotsMissingKeyframe=()=>[],needsShotFrames=()=>false,frameStagePending=()=>false',
  '@/utils/shot':'export const needsExternalTts=()=>false',
  './layout':'export const rebuildCanvasGraph=()=>({})',
  './contextBuilder':'export const projectContextPrompt=()=>""',
  './agentLoop':'export const runAgentLoop=async(a,o)=>globalThis.run(a,o)',
  './agentMedia':'export const canvasInspectionRefs=()=>[],canvasVisionReady=()=>false,isTailContinuationRequest=()=>false',
  './attachments':'export const buildMaterialBlock=async()=>""',
  './taskStore':'export const getAgentState=()=>({autonomy:"assist"})',
  './intent':'export const detectIntentSmart=async t=>globalThis.classify(t)',
  './planner':'export const buildPlanFromActions=()=>({summary:""})',
  '@/services/memory/memoryStore':'export const memoryContextPrompt=async()=>"",forgetMemory=()=>{},rememberMemory=()=>{},parseRememberRequest=()=>{},parseForgetRequest=()=>{}'
}
const bundle = await build({
  stdin: { contents: "export * from './src/services/canvas/agent'; export * from './src/services/canvas/styleTurn'", resolveDir: process.cwd() },
  bundle:true, write:false, platform:'node', format:'cjs',loader:{'.md':'text'},
  plugins:[{name:'stub',setup(b){
    b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'stub'}:undefined)
    b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:mocks[a.path]}))
  }}]
})
const mod={exports:{}}
new Function('module',bundle.outputFiles[0].text)(mod)
const {runAgentTurn,styleReply,requiresVisualStyle}=mod.exports
const blank=()=>({shots:[],subjects:[],scenes:[],script:{content:'',style:'cinematic'},canvas:{nodes:[]}})
globalThis.store={current:blank(),save:async()=>{},setScript(s){this.current.script=s}}
let calls=[],classifications=0
globalThis.run=async(actions,options)=>{
  calls.push({actions,request:options.request})
  return {results:actions.map(a=>({...a,ok:true}))}
}
globalThis.classify=async text=>{
  classifications++
  assert.equal(text,'画一张猫')
  return {kind:'create_asset',label:'创建生成节点',needsTools:true,confidence:'high'}
}
const user=content=>({role:'user',content})
const bot=content=>({role:'assistant',content})
const turn=(text,history=[])=>runAgentTurn([...history,user(text)],text,()=>{},{history})
for(const input of ['电影质感。','就用电影质感！','画风：电影质感','电影质感']) {
  assert.equal(styleReply(input)?.medium,'电影质感')
  assert.equal(styleReply(input)?.matched,'cinematic')
}
assert.equal(styleReply('真人写实。')?.matched,'photorealistic')
for(const input of ['电影质感怎么样？','不要电影质感','开始创作剧情','画风','电影质感，写个短剧']) assert.equal(styleReply(input),undefined)
assert.equal(requiresVisualStyle([{tool:'generate_play'}]),false)
assert.equal(requiresVisualStyle([{tool:'generate_shot_image'}]),true)
const original='把这段剧情提炼出来，做成短剧：\n小林在雨天找到一封旧信，发现收信人是十年前搬家的邻居。他犹豫着要不要寄出去。'
await turn(original)
assert.deepEqual(calls[0].actions.map(a=>a.tool),['seed_script','generate_play'])
assert.equal(calls[0].actions[1].text,original)
await turn('电影质感。')
assert.equal(store.current.visualStylePreference,'电影质感')
assert.equal(classifications,0)
store.current=blank()
const ask=bot('开始制作前，你希望采用什么画风？例如 3D 半写实')
const legacy=[user(original),ask,user('电影质感。'),bot('不可靠的梗概'),user('转、合是重点，承一笔带过。'),ask,user('电影质感。'),bot('错误推测')]
await turn('开始创作剧情',legacy)
assert.equal(store.current.visualStylePreference,'电影质感')
assert.match(calls.at(-1).actions[1].text,/小林.*旧信/)
assert.match(calls.at(-1).actions[1].text,/承一笔带过/)
assert.doesNotMatch(calls.at(-1).actions[1].text,/错误推测|不可靠/)
store.current=blank()
await turn('电影质感。',[user(original),ask])
assert.equal(calls.at(-1).actions[1].text,original+'\n\n开始创作剧情')
assert.equal(classifications,0)
store.current=blank()
const first=await turn('画一张猫')
assert.match(first.reply,/画风/)
assert.equal(store.current.pendingVisualStyle.request,'画一张猫')
store.current=JSON.parse(JSON.stringify(store.current))
await turn('电影质感。')
assert.equal(classifications,1)
assert.equal(calls.at(-1).request,'画一张猫')
assert.equal(store.current.pendingVisualStyle,undefined)
assert.equal(store.current.script.visualStyleOverride,'电影质感')
await turn('画一张猫')
assert.equal(calls.length,5)
console.log('PASS script adaptation, prior conversation, style confirmation and task resumption')
