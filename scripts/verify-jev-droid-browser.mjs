import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
const root=process.argv[2];
assert.ok(root?.startsWith('/tmp/spider-droid-browser.'),'Use only a disposable Spider browser profile');
const base='http://127.0.0.1:'+readFileSync(join(root,'DevToolsActivePort'),'utf8').split('\n')[0];
const endpoint=process.argv[3]??'http://127.0.0.1:8775/v1',only=process.argv.slice(4);
assert.match(endpoint,/^http:\/\/127\.0\.0\.1:\d+\/v1$/);
const out='/tmp/spider-browser-connections-'+Date.now();mkdirSync(out);
const sleep=ms=>new Promise(r=>setTimeout(r,ms)), targets=()=>fetch(base+'/json/list').then(r=>r.json());
async function connect(url){
 const ws=new WebSocket(url),pending=new Map();let id=0;
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p[1](Error(m.error.message)):p[0](m.result)}};
 return {send(method,params={}){return new Promise((ok,bad)=>{const n=++id;pending.set(n,[ok,bad]);ws.send(JSON.stringify({id:n,method,params}));setTimeout(()=>{if(pending.delete(n))bad(Error(method+' timeout'))},30000).unref()})},close:()=>ws.close()};
}
async function ev(c,expression){const r=await c.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function wait(fn,ms=20000){const start=Date.now();while(Date.now()-start<ms){const v=await fn();if(v)return v;await sleep(150)}throw Error('condition timed out')}
const prefs=JSON.parse(readFileSync(join(root,'Default','Preferences'),'utf8'));
const ext=Object.entries(prefs.extensions.settings).find(([,v])=>v.path?.endsWith('/spider-crawler-extension'))?.[0];
assert.ok(ext,'actual unpacked extension');
const browser=await connect((await fetch(base+'/json/version').then(r=>r.json())).webSocketDebuggerUrl);
let option,opened;const rows=[];
try{
 opened=await browser.send('Target.createTarget',{url:'chrome-extension://'+ext+'/options.html'});
 const t=await wait(async()=>(await targets()).find(t=>t.id===opened.targetId));
 option=await connect(t.webSocketDebuggerUrl);
 await wait(()=>ev(option,'document.readyState==="complete" && !!chrome.storage?.local'));
 assert.equal(await ev(option,'chrome.runtime.getManifest().name'),'Spider Crawler');
 await option.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await ev(option,'chrome.storage.local.set('+JSON.stringify({jevProvider:'local',jevLocalUrl:endpoint,jevLocalModel:''})+')');
 await option.send('Page.reload');
 await wait(()=>ev(option,'document.readyState==="complete" && document.getElementById("jevProvider").value==="local" && !document.getElementById("jevRefresh").disabled && document.getElementById("jevLocalModel").options.length>1'),30000);
 const ids=await ev(option,'Array.from(document.getElementById("jevLocalModel").options).filter(o=>o.value).map(o=>({id:o.value,label:o.text}))');
 console.log('EXPOSED',JSON.stringify(ids));
 for(const {id,label} of ids.filter(x=>!only.length||only.includes(x.id))){
  const start=Date.now();
  try{
   await ev(option,'(()=>{const s=document.getElementById("jevLocalModel");s.value='+JSON.stringify(id)+';s.dispatchEvent(new Event("change"));return s.value})()');
   await wait(()=>ev(option,'chrome.storage.local.get("jevLocalModel").then(s=>s.jevLocalModel==='+JSON.stringify(id)+')'));
   await ev(option,'document.getElementById("testKey").click();true');
   const result=await wait(async()=>{const r=await ev(option,'({cls:document.getElementById("testOut").className,text:document.getElementById("testOut").textContent,model:document.getElementById("jevLocalModel").value})');return ['ok','bad'].includes(r.cls)?r:null},270000);
   const shot=await option.send('Page.captureScreenshot',{format:'png'});
   writeFileSync(out+'/'+rows.length+'.png',Buffer.from(shot.data,'base64'));
   const catalog=await fetch(endpoint+'/models').then(r=>r.json());
   rows.push({id,label,ms:Date.now()-start,...result,providerModel:catalog.data?.find(m=>m.id===id)?.provider_model??null});
  }catch(e){rows.push({id,label,error:String(e)})}
  console.log(JSON.stringify(rows.at(-1)));writeFileSync(out+'/report.json',JSON.stringify({endpoint,ids,rows},null,2));
 }
 console.log('EVIDENCE',out,'PASS',rows.filter(r=>r.cls==='ok').length,'/',rows.length);
 if(!rows.length||rows.some(r=>r.cls!=='ok'||r.model!==r.id)||only.some(id=>!rows.some(r=>r.id===id)))process.exitCode=1;
}finally{option?.close();if(opened)await browser.send('Target.closeTarget',{targetId:opened.targetId}).catch(()=>{});browser.close()}
