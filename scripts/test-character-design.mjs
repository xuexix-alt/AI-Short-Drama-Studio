import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import electron from 'electron'

const dir = fs.mkdtempSync(path.join(os.tmpdir(),'studio-design-check-'))
const target = path.resolve('src/components/canvas/CharacterDesignPanel.vue').replaceAll('\\','/')
const mocks = {
  '@/stores': `
    import { reactive } from 'vue'
    export const subject = reactive({id:'A',name:'甲',kind:'person',description:'原描述',sheetPrompt:'原提示词',designSheetAssetId:'image',voicePrompt:'voice'})
    const p = {current:{id:'x',script:{content:'甲是一位程序员。'},subjects:[subject],settings:{moodyOutputs:{k:{ratio:'4:3'}}}},updateSubject(id,v){ Object.assign(subject,v) },save:async()=>{}}
    export const useProjectStore=()=>p, useToastStore=()=>({success(){}}), useSettingsStore=()=>({config:{llm:{model:'test'},image:{adapter:{moodyPreset:'krea2'}},activeImageId:'k'}})
  `,
  '@/services/ai/client': `
    export const getAIMode=()=>'real',callLLM=async ({messages})=>{
      if(!messages[0].content.includes('提取与设计'))throw Error('missing skill')
      return {content:JSON.stringify({face:'椭圆脸',hair:'短发',build:'瘦高',outfit:'蓝衬衫',quote:'原文不存在',temporary:'淋湿',additions:'发型',conflicts:''})}
    }
  `,
  '@/services/ai/image': 'export const withPictureControl=s=>s',
  '@/utils/nodePrompt': `
    import { characterSheetPrompt } from '@/services/ai/consistency'
    export const defaultSubjectSheetPrompt=s=>characterSheetPrompt(s,'cinematic',false), subjectSendPrompt=s=>s.sheetPrompt
  `
}
const entry = `
import { createApp, nextTick } from 'vue'
import Panel from '${target}'
import {subject} from '@/stores'
import {selectSkills} from '@/skills'
import {parseDesign,sheetRatio} from '@/services/ai/characterDesign'
window.run = async () => {
 const check=(ok,label)=>{if(!ok)throw Error(label)}
 check(selectSkills({userText:'规划人物设定'}).some(s=>s.id==='character-design'),'intent')
 let rejected=false
 try{parseDesign('{}','')}catch{rejected=true}
 check(rejected,'missing fields')
 check(sheetRatio('【16:9】「甲」角色四视图',{ratio:'source'})==='「甲」角色四视图','source ratio')
 createApp(Panel,{subject,nodeId:'n'}).mount('#app')
 const click=async text=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===text);check(b&&!b.disabled,text);b.click();await nextTick();await new Promise(r=>setTimeout(r,30))}
 await click('人物设定');await click('AI 规划人物')
 check(document.body.innerText.includes('引用未能匹配'),'unverified quote')
 check(document.querySelector('.preview').innerText.includes('【4:3】'),'ratio')
 await click('关闭');check(subject.sheetPrompt==='原提示词','dismiss')
 await click('人物设定');await click('AI 规划人物')
 const el=document.querySelector('.grid textarea');el.value='方脸';el.dispatchEvent(new Event('input'));await nextTick()
 await click('应用到角色')
 check(subject.sheetPrompt.includes('方脸')&&!subject.sheetPrompt.includes('淋湿')&&subject.description.includes('蓝衬衫'),'apply')
 check(subject.designSheetAssetId==='image'&&subject.voicePrompt==='voice','preserve')
 await click('人物设定');check(document.querySelector('.grid textarea').value==='方脸','reopen')
 return 'PASS design skill, validation, ratio, preview, cancel, edit, apply, preserve, reopen (offline)'
}`
await build({configFile:false,define:{'process.env.NODE_ENV':JSON.stringify('production')},logLevel:'error',plugins:[{name:'fixture',enforce:'pre',resolveId(id){if(id.endsWith('/fixture')||id.endsWith('\\fixture'))return '\0fixture';if(id==='fixture'||id.startsWith('virtual-@'))return '\0'+id.replace('virtual-','')},load(id){if(id==='\0fixture')return entry;if(id.startsWith('\0'))return mocks[id.slice(1)]}},vue()],resolve:{alias:[...Object.keys(mocks).map(find=>({find,replacement:'virtual-'+find})),{find:'@',replacement:path.resolve('src')}]},build:{outDir:dir,emptyOutDir:false,lib:{entry:'fixture',name:'test',formats:['iife'],fileName:()=> 'bundle.js'}}})
fs.writeFileSync(path.join(dir,'test.html'),'<div id="app"></div><script src="bundle.js"></script>')
fs.writeFileSync(path.join(dir,'main.cjs'),`
const {app,BrowserWindow}=require('electron')
app.setPath('userData',__dirname)
app.whenReady().then(async()=>{const win=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}})
await win.loadFile(__dirname+'/test.html')
const result=await win.webContents.executeJavaScript('window.run().catch(e=>String(e)+" "+e.stack)');console.log(result);app.exit(result.startsWith('PASS')?0:1)}).catch(e=>{console.error(e);app.exit(1)})`)
const env={...process.env}
delete env.ELECTRON_RUN_AS_NODE
const r=spawnSync(electron,[path.join(dir,'main.cjs')],{env,stdio:'inherit',timeout:30000,windowsHide:true})
process.exitCode=r.status??1
