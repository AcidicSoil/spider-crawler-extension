// Independent browser cadence baseline. Run on the same local, inactive fixture.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const [base,out]=process.argv.slice(2);
assert.match(base||'',/^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(out,'explicit evidence destination required');
const tabs=(await fetch(base+'/json/list').then(r=>r.json())).filter(t=>t.type==='page'&&t.url==='http://127.0.0.1:5195/');
assert.equal(tabs.length,1);
const ws=new WebSocket(tabs[0].webSocketDebuggerUrl);
await new Promise((ok,bad)=>{ws.onopen=ok;ws.onerror=bad});
try{
  const result=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('inactive cadence measurement timed out')),45000);
    ws.onmessage=e=>{
      const m=JSON.parse(e.data);
      if(m.id!==1)return;
      clearTimeout(timer);
      if(m.error||m.result?.exceptionDetails)reject(Error(JSON.stringify(m.error||m.result.exceptionDetails)));
      else resolve(m.result.result.value);
    };
    ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{awaitPromise:true,returnByValue:true,
      expression:'new Promise((resolve,reject)=>{const values=[];let last;function tick(ts){if(document.hidden||document.querySelector("#__spider_root"))return reject(Error("baseline must remain visible and inactive"));if(last!==undefined)values.push(ts-last);last=ts;if(values.length===600)resolve({values,active:false,hidden:false});else requestAnimationFrame(tick)}requestAnimationFrame(tick)})'}}));
  });
  const p95=result.values.slice().sort((a,b)=>a-b)[Math.ceil(result.values.length*.95)-1];
  writeFileSync(out,JSON.stringify({...result,p95},null,2)+'\n');
  console.log('Inactive baseline',p95,'ms,',result.values.length,'intervals');
}finally{ws.close()}
