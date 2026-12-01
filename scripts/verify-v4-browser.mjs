// Run only on the dedicated managed browser with a disposable backend DB.
// Pass the freshly resolved raw CDP endpoint; never infer it from a profile name.
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const [base, ...requested]=process.argv.slice(2);
assert.match(base||'',/^http:\/\/127\.0\.0\.1:\d+$/);
const pageUrl='http://127.0.0.1:5195/';
const designs=['armored','jumping-spider','tarantula','ballista-spider','mechanical','stylized','crystalline','ghost','scorpio-7'];
const selected=requested.filter(v=>!v.startsWith('--'));
const reduced=requested.includes('--reduced');
const retro=requested.includes('--retro');
const perf=requested.includes('--perf');
const lifecycle=requested.includes('--lifecycle');
const record=requested.includes('--record');
const screenshots=requested.includes('--screenshots');
const crossOrigin=requested.includes('--cross-origin');
const fallback=requested.includes('--fallback');
const locomotion=requested.includes('--locomotion');
const testSpeed=Number(requested.find(v=>v.startsWith('--speed='))?.slice(8)??2);
assert.ok(testSpeed>=.5&&testSpeed<=2,'valid fixture speed');
const files=['content.js','sprite-renderer.js','interaction-effects.js','manifest.json','background.js','shared.js','server/app.mjs','assets/designs-v4/catalog.json',
  ...designs.flatMap(id=>['manifest.json','atlas-0.png'].map(f=>'assets/designs-v4/'+id+'/'+f))].sort();
const candidate=Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]));
const runId=Date.now().toString(36);
const out=resolve('.design/evidence/v4-completion',runId);
mkdirSync(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const targets=()=>fetch(base+'/json/list').then(r=>r.json());
async function connect(url){
  const ws=new WebSocket(url);
  await new Promise((ok,bad)=>{ws.onopen=ok;ws.onerror=bad});
  let id=0;
  const pending=new Map(),events=[];
  ws.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.method)events.push(m);
    const p=pending.get(m.id);
    if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}
  };
  return {events,send(method,params={}){
    return new Promise((resolve,reject)=>{
      const n=++id;pending.set(n,{resolve,reject});
      ws.send(JSON.stringify({id:n,method,params}));
      setTimeout(()=>{if(pending.delete(n))reject(Error(method+' timeout'))},30000).unref();
    });
  },close:()=>ws.close()};
}
async function evaluate(c,expression,contextId){
  const r=await c.send('Runtime.evaluate',{expression,contextId,awaitPromise:true,returnByValue:true});
  if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
  return r.result.value;
}
async function waitFor(fn,ms=20000){
  const start=Date.now();
  while(Date.now()-start<ms){const result=await fn();if(result)return result;await sleep(80)}
  throw Error('observable condition timed out');
}
const list=await targets();
const pages=list.filter(t=>t.type==='page'&&t.url===pageUrl);
assert.equal(pages.length,1,'exact local fixture tab');
const browser=await connect((await fetch(base+'/json/version').then(r=>r.json())).webSocketDebuggerUrl);
const page=await connect(pages[0].webSocketDebuggerUrl);
let option,opened,prior,priorLog,priorActivation,tabId,extension;
const keys=['design','creature','mode','useJev','hunt','enabled','size','speed','wrapRejects'];
const rows=[];
async function save(){writeFileSync(out+'/report.json',JSON.stringify({runId,reduced,retro,perf,lifecycle,record,crossOrigin,fallback,screenshots,locomotion,testSpeed,candidate,rows},null,2))}
try{
  await browser.send('Target.activateTarget',{targetId:pages[0].id});
  await page.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await page.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'}]});
  await page.send('Runtime.enable');
  const findIsolated=async()=>{
    for(const c of page.events.filter(e=>e.method==='Runtime.executionContextCreated').map(e=>e.params.context).reverse()){
      try{const id=await evaluate(page,'typeof self.SpiderSprites!=="undefined" && typeof chrome!=="undefined" && chrome.runtime?.getManifest()?.name==="Spider Crawler" ? chrome.runtime.id : null',c.id);
      if(id)return {id,context:c.id}}catch{}
    }
  };
  let world=await waitFor(findIsolated);
  extension=world.id;
  opened=await browser.send('Target.createTarget',{url:'chrome-extension://'+extension+'/options.html',background:true});
  const opt=await waitFor(async()=>(await targets()).find(t=>t.id===opened.targetId&&t.url==='chrome-extension://'+extension+'/options.html'));
  option=await connect(opt.webSocketDebuggerUrl);
  const optEval=x=>evaluate(option,x);
  await waitFor(()=>optEval('typeof chrome!=="undefined" && !!chrome.tabs && !!chrome.storage?.local && document.readyState==="complete"'));
  // This temporary extension tab is an API controller, not an interactive
  // settings window. Keep real user/desktop input from hitting its sliders.
  await optEval('document.body.inert=true; document.body.style.pointerEvents="none"; true');
  const pageEval=x=>evaluate(page,x);
  tabId=await optEval('chrome.tabs.query({url:'+JSON.stringify(pageUrl)+'}).then(t=>{if(t.length!==1)throw Error("ambiguous tab");return t[0].id})');
  prior=await optEval('chrome.storage.local.get('+JSON.stringify(keys)+')');
  priorLog=await optEval('chrome.storage.local.get({crawlLog:[]})');
  const sessionKey='spider-tab-'+tabId;
  priorActivation=await optEval('chrome.storage.session.get('+JSON.stringify(sessionKey)+')');
  const activate=enabled=>optEval('chrome.storage.session.set('+JSON.stringify({[sessionKey]:enabled})+').then(()=>chrome.tabs.sendMessage('+tabId+',{type:"spider-tab-activation",enabled:'+enabled+'}))');
  await activate(false);
  await page.send('Page.reload');
  await sleep(500);
  world=await waitFor(findIsolated);
  const iso=x=>evaluate(page,x,world.context);
  await browser.send('Target.activateTarget',{targetId:pages[0].id});
  await iso(`(()=>{
    const fx=self.SpiderEffects,sprites=self.SpiderSprites,draw=fx.draw,render=sprites.draw,transform=sprites.segmentTransform;
    self.__v4probe={};
    const advance=fx.advance;
    fx.advance=function(a,now,valid){
      const result=advance(a,now,valid);
      if(result==='cancelled')self.__v4probe.cancelled=a.href;
      if(result==='settled' && self.__v4probe.actions[a.href])self.__v4probe.actions[a.href].terminal='settled';
      return result;
    };
    function sampleRaf(ts){
      const p=self.__v4probe;
      if(p.rafIntervals && p.last!==undefined){
        if(p.lastRaf!==undefined){
          p.rafIntervals.push(ts-p.lastRaf);
          if(p.effectActive&&p.previousEffect)p.effectIntervals.push(ts-p.lastRaf);
        }
        p.lastRaf=ts;p.previousEffect=p.effectActive;
      }else if(p.rafIntervals){p.lastRaf=undefined;p.previousEffect=false}
      requestAnimationFrame(sampleRaf);
    }
    requestAnimationFrame(sampleRaf);
    sprites.draw=function(g,asset,sp,pose,now,r8,motion){
      const p=self.__v4probe;
      if(p.last!==undefined)p.intervals.push(now-p.last);
      p.last=now;p.draws++;p.effectActive=!!motion;
      p.motion=motion?{root:motion.root,front:motion.front,stinger:motion.stinger,layers:motion.layers}:null;
      p.source=asset.data.source_sha256;
      if(!p.scales.includes(sp.scale))p.scales.push(sp.scale);
      p.contactParts=asset.data.interaction_motion?.contact_parts;
      if(p.gait&&sp.state==='walk'&&!motion){
        p.gait.push({now,ts:p.lastRaf,ms:sp.motionMs,x:sp.x,y:sp.y,h:sp.h,speed:sp.speed,
          steps:sp.stepsTaken,legs:sp.legs.map(l=>({t:l.t,stepping:l.stepping,x:l.foot.x,y:l.foot.y}))});
      }
      if(motion&&!p.perf){p.renderPose=motion;p.renderScale=sp.R/Math.max(...Object.values(asset.data.legs).map(l=>Math.hypot(...l.foot)));p.renderSp={x:sp.x,y:sp.y,h:sp.h,R:sp.R};}
      if(motion&&!p.perf){
        const scale=sp.R/Math.max(...Object.values(asset.data.legs).map(l=>Math.hypot(...l.foot)));
        for(const [key,leg] of Object.entries(motion.legs)){
          for(const [part,a,b] of [['upper','hip','knee'],['lower','knee','foot']]){
            const length=Math.hypot(leg[a][0]-leg[b][0],leg[a][1]-leg[b][1])*scale;
            const name=sprites.poseSprite(asset.data,asset.data.legs[key][part],length,scale);
            const s=asset.data.sprites[name],nominal=Math.hypot(s.endpoint[0]-s.pivot[0],s.endpoint[1]-s.pivot[1])*scale;
            p.worstResidual=Math.max(p.worstResidual,Math.abs(length/nominal-1));p.segments++;
          }
        }
      }
      return render(g,asset,sp,pose,now,r8,motion);
    };
    fx.draw=function(g,a,now,origin,h){
      const p=self.__v4probe;
      const r=a.rect,record=p.actions[a.href]??={kind:a.kind,phases:[],contacts:0,material:null,changed:false};
      if(!record.phases.includes(a.phase))record.phases.push(a.phase);
      if(a.phase==='contact'){
        record.contacts++;
        record.gap=Math.hypot(origin.x-r.left-r.width/2,origin.y-r.top-r.height/2);
        record.material=a.material?.kind;
        record.imagePixels=!!a.material?.bitmap;
        record.motion=p.motion;
        record.reduced=a.reduced;
        record.part=a.reduced?'front':p.contactParts?.[a.kind]||'front';
        if(!p.perf&&p.renderPose){
          const v=p.renderPose[record.part],sp=p.renderSp;
          const scale=p.renderScale;
          const x=sp.x+scale*(v[0]*Math.cos(sp.h)-v[1]*Math.sin(sp.h));
          const y=sp.y+scale*(v[0]*Math.sin(sp.h)+v[1]*Math.cos(sp.h));
          record.vertexGap=Math.hypot(origin.x-x,origin.y-y);
        }
      }
      if(!p.perf&&(a.target.className!==''||a.target.getAttribute('style')!==a.target.dataset.originalStyle))record.changed=true;
      draw(g,a,now,origin,h);
      if(['remove','reflow'].includes(p.scenario)&&a.phase==='anticipation'&&!p.triggered){
        p.triggered=true;
        if(p.scenario==='remove')a.target.remove();
        else if(p.scenario==='reflow')a.target.style.transform='translateX(250px)';
      }
      if(p.scenario==='after-contact'&&a.phase==='contact'&&!p.triggered){
        p.triggered=true;a.target.style.transform='translateX(80px)';
      }
      if(p.scenario==='after-contact'&&p.triggered&&a.phase!=='contact'){
        const current=a.target.getBoundingClientRect();
        record.reflowGap=Math.hypot(current.left-r.left,current.top-r.top);
      }
    };
    return true;
  })()`);
  async function state(){return pageEval('(()=>{const c=document.querySelector("#__spider_root")?.shadowRoot?.querySelector("canvas");return c?{...c.dataset}:null})()')}
  async function shot(name){
    const r=await page.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1920,height:1080,scale:1}});
    const bytes=Buffer.from(r.data,'base64');
    assert.equal(bytes.readUInt32BE(16),1920);assert.equal(bytes.readUInt32BE(20),1080);
    writeFileSync(out+'/'+name+'.png',bytes);
  }
  async function fixtures(design,scenario='normal'){
    return pageEval(`(()=>{
      const nav=document.querySelector('nav');nav.replaceChildren();
      const root='fx-${runId}-${design}-${scenario}';
      const kinds=${JSON.stringify(scenario==='perf'?Array.from({length:12},(_,i)=>['text','image','card','rule'][i%4]):scenario==='normal'?['text','image','card','rule']:['text'])};
      for(let i=0;i<kinds.length;i++){
        const material=kinds[i],a=document.createElement('a');
        a.href='/'+root+'/'+i;
        a.dataset.spiderMaterial=material;
        a.textContent=(i%2===0?'matchtoken ':'rejected ') + material;
        a.style.cssText='position:fixed;left:'+(${scenario==='perf'? '590+(i%4)*210':'620+(i%2)*480'})+'px;top:'+(${scenario==='perf'?'330+Math.floor(i/4)*150':'375+Math.floor(i/2)*240'})+'px;display:block;width:190px;min-height:42px;padding:8px;border:1px solid #777;';
        if(material==='image'){
          const img=document.createElement('img');
          img.src=${JSON.stringify((crossOrigin?'http://localhost:5195':'')+'/assets/designs-v4/armored/preview.png')};
          img.width=72;img.height=72;img.alt='same origin image';a.append(img);
        }else if(material==='rule'){const hr=document.createElement('hr');a.append(hr)}
        else if(material==='card'){const b=document.createElement('strong');b.textContent='Card title';a.append(b)}
        a.dataset.originalStyle=a.getAttribute('style');nav.append(a);
      }
      return [...nav.children].map(a=>({href:a.href,html:a.outerHTML,rect:a.getBoundingClientRect().toJSON(),color:getComputedStyle(a).color}));
    })()`);
  }
  const resetProbe=scenario=>iso('self.__v4probe='+JSON.stringify({actions:{},intervals:[],rafIntervals:[],effectIntervals:[],draws:0,segments:0,worstResidual:0,scales:[],scenario,triggered:false,perf}));
  const settings=design=>({design,creature:'spider',mode:retro?'8bit':'neon',useJev:false,hunt:'matchtoken',enabled:true,size:1,speed:testSpeed,wrapRejects:true});
  const setSettings=design=>optEval('chrome.storage.local.set('+JSON.stringify(settings(design))+')');
  const records=async expected=>(await fetch(pageUrl+'api/results').then(r=>r.json())).actions.filter(a=>expected.some(e=>e.href===a.href));
  const percentile=values=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1];
  if(locomotion){
    for(const design of (selected.length?selected:designs)){
      for(const rate of [.5,1,2]){
        await activate(false);
        await fixtures(design,'locomotion-'+rate);
        await pageEval('(()=>{const a=document.querySelector("nav a");a.style.left="40px";a.style.top="40px";return true})()');
        await resetProbe('locomotion');
        await iso('self.__v4probe.gait=[]');
        await optEval('chrome.storage.local.set('+JSON.stringify({...settings(design),speed:rate})+')');
        await activate(true);
        await waitFor(()=>iso('self.__v4probe.gait.length>0'));
        if(record)await pageEval(`(()=>{
          const canvas=document.querySelector("#__spider_root").shadowRoot.querySelector("canvas");
          const stream=canvas.captureStream(30),chunks=[];
          const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
          window.__v4video={recorder,stream,chunks};
          recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
          recorder.start(500);return true;
        })()`);
        await waitFor(()=>iso('(()=>{const a=self.__v4probe.gait;return a.length>=8&&a.at(-1).ms-a[0].ms>=700})()'),20000);
        const samples=await iso('self.__v4probe.gait');
        if(record){
          const video=await pageEval(`new Promise((resolve,reject)=>{
            const {recorder,stream,chunks}=window.__v4video;
            recorder.onstop=()=>{
              stream.getTracks().forEach(t=>t.stop());
              const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;
              reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));delete window.__v4video;
            };recorder.stop();
          })`);
          writeFileSync(out+'/'+design+'-'+rate+'.webm',Buffer.from(video,'base64'));
        }
        await activate(false);
        const phaseRates=[],clockRates=[],motionSpeeds=[],frameGaps=[];
        for(let i=1;i<samples.length;i++){
          const a=samples[i-1],b=samples[i],ms=b.ms-a.ms,dt=b.ts-a.ts;
          assert.ok(Number.isFinite(ms)&&ms>=0,'live motion clock');
          if(dt>0)frameGaps.push(dt);
          if(dt>0&&ms>0){
            clockRates.push(ms/Math.min(50,dt));
            motionSpeeds.push(Math.hypot(b.x-a.x,b.y-a.y)*1000/dt);
          }
          for(let j=0;j<a.legs.length;j++){
            const l=a.legs[j],r=b.legs[j];
            if(!l.stepping||!r.stepping||r.t<=l.t)continue;
            assert.ok(Math.abs(r.t-l.t-ms/120)<1e-6,'step phase must match shared clock');
            if(dt>0)phaseRates.push((r.t-l.t)*1000/Math.min(50,dt));
          }
        }
        const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
        const row={design,rate,samples,clockRate:median(clockRates),phaseRate:median(phaseRates),
          medianTravelSpeed:median(motionSpeeds),phaseSamples:phaseRates.length,frameGaps};
        rows.push(row);await save();
        console.log(design,rate,'clock',row.clockRate,'swing phase/s',row.phaseRate,'travel px/s',row.medianTravelSpeed,'phase samples',phaseRates.length);
        assert.ok(phaseRates.length>=5,'insufficient swing phase evidence');
        assert.ok(Math.abs(row.clockRate/rate-1)<.15,'clock speed mismatch');
        assert.ok(Math.abs(row.phaseRate/(rate/.12)-1)<.15,'leg speed mismatch');
      }
    }
  }else if(fallback){
    const design='armored';
    await activate(false);
    const expected=await fixtures(design,'fallback');
    await resetProbe('fallback');
    await setSettings(design);
    await page.send('Network.enable');
    await page.send('Network.setBlockedURLs',{urls:['*assets/designs-v4/*']});
    await activate(true);
    let current;
    await waitFor(async()=>{
      current=await state();
      return current?.design===design && current.spriteSchema==='1';
    });
    await shot('schema-1-fallback');
    await waitFor(async()=> (await records(expected)).length===1);
    await activate(false);await sleep(250);
    const row={design,schema:Number(current.spriteSchema),records:(await records(expected)).length,stopped:!(await state())};
    rows.push(row);await save();console.log('fallback',row);
    assert.equal(row.schema,1);assert.equal(row.records,1);assert.ok(row.stopped);
  }else if(lifecycle){
    for(const scenario of ['remove','reflow','after-contact','stop','hunt','design']){
      const design='ghost';
      await activate(false);
      const expected=await fixtures(design,scenario);
      await resetProbe(scenario);
      await setSettings(design);
      await activate(true);
      const href=expected[0].href, expr=JSON.stringify(href);
      if(['stop','hunt','design'].includes(scenario)){
        await waitFor(()=>iso('self.__v4probe.actions['+expr+']?.phases.includes("anticipation")'));
        if(scenario==='stop')await activate(false);
        else if(scenario==='hunt')await optEval('chrome.storage.local.set({hunt:"changed-hunt"})');
        else await optEval('chrome.storage.local.set({design:"armored"})');
        await sleep(130);await activate(false);
      }else if(scenario==='after-contact'){
        await waitFor(()=>iso('self.__v4probe.actions['+expr+']?.phases.includes("settle")'));
        await activate(false);
      }else{
        await waitFor(()=>iso('self.__v4probe.cancelled==='+expr));
        await activate(false);
      }
      await sleep(250);
      const probe=await iso('self.__v4probe'), db=await records(expected);
      const row={scenario,probe,db,stopped:!(await state())};
      rows.push(row);await save();
      console.log(scenario,'contacts',probe.actions[href]?.contacts,'db',db.length,'cancelled',probe.cancelled||'', 'stopped',row.stopped);
      assert.equal(db.length,scenario==='after-contact'?1:0,scenario);
      assert.equal(probe.actions[href]?.contacts,scenario==='after-contact'?1:0,scenario);
      assert.ok(row.stopped);
      if(scenario==='after-contact')assert.ok(probe.actions[href].reflowGap<.1);
    }
  }else
  for(const design of (selected.length?selected:designs)){
    assert.ok(designs.includes(design));
    await activate(false);
    const expected=await fixtures(design,perf?'perf':'normal');
    await resetProbe(perf?'perf':'normal');
    await setSettings(design);
    await activate(true);
    const captured=new Set();
    let probe;
    if(record){
      await waitFor(()=>pageEval('!!document.querySelector("#__spider_root")?.shadowRoot?.querySelector("canvas")'));
      await pageEval(`(()=>{
        const canvas=document.querySelector("#__spider_root").shadowRoot.querySelector("canvas");
        const stream=canvas.captureStream(24), chunks=[];
        const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
        window.__v4video={recorder,stream,chunks};
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
        recorder.start(500);
        return true;
      })()`);
    }
    try{
      await waitFor(async()=>{
        if(screenshots){
          const current=await state();
          if(current?.design===design&&['collect','wrap'].includes(current.effectPhase)&&!captured.has(current.effectMaterial)&&current.effectMaterial){
            await shot(design+'-'+current.effectMaterial);captured.add(current.effectMaterial);
          }
        }
        const status=await iso('({scales:self.__v4probe.scales,settled:Object.values(self.__v4probe.actions).filter(a=>a.terminal==="settled").length})');
        assert.ok(status.scales.every(s=>s===1),'unexpected creature scale during isolated fixture');
        return status.settled>=expected.length;
      },90000);
    }catch(e){
      probe=await iso('self.__v4probe').catch(()=>probe);
      await shot(design+'-failure').catch(()=>{});
      rows.push({design,error:e.message,probe,state:await state()});await save();throw e;
    }
    probe=await iso('self.__v4probe');
    if(record){
      const video=await pageEval(`new Promise((resolve,reject)=>{
        const {recorder,stream,chunks}=window.__v4video;
        recorder.onstop=()=>{
          stream.getTracks().forEach(t=>t.stop());
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result.split(',')[1]);
          reader.onerror=reject;
          reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));
          delete window.__v4video;
        };
        recorder.stop();
      })`);
      writeFileSync(out+'/'+design+'.webm',Buffer.from(video,'base64'));
    }
    await activate(false);await sleep(250);
    const actual=await pageEval('Array.from(document.querySelector("nav").children).map(a=>({href:a.href,html:a.outerHTML,rect:a.getBoundingClientRect().toJSON(),color:getComputedStyle(a).color}))');
    const db=(await fetch(pageUrl+'api/results').then(r=>r.json())).actions.filter(a=>expected.some(e=>e.href===a.href));
    const ordered=probe.intervals.slice().sort((a,b)=>a-b);
    const p95=ordered[Math.ceil(ordered.length*.95)-1];
    const row={design,probe,db,captured:[...captured],p95,rafP95:percentile(probe.rafIntervals),effectP95:percentile(probe.effectIntervals),unchanged:JSON.stringify(actual)===JSON.stringify(expected),stopped:!(await state())};
    if(!row.unchanged)row.hostDifference={expected,actual};
    rows.push(row);await save();
    console.log(design,'contacts',Object.values(probe.actions).map(a=>[a.material,a.contacts,a.gap,a.imagePixels]),'p95',p95,'intervals',ordered.length,'residual',probe.worstResidual,'db',db.length,'unchanged',row.unchanged,'rafP95',row.rafP95,'effectP95',row.effectP95,'effect intervals',probe.effectIntervals.length);
    assert.equal(db.length,expected.length);
    assert.ok(expected.every(e=>probe.actions[e.href]?.contacts===1&&probe.actions[e.href].gap<=3&&!probe.actions[e.href].changed));
    assert.ok(row.unchanged&&row.stopped);
    assert.ok(probe.worstResidual<=.050001);
    if(!perf)for(const a of Object.values(probe.actions)){
      assert.ok(a.phases.includes('settle')&&a.terminal==='settled','settle frame and terminal state');
      assert.equal(a.part,design==='scorpio-7'&&a.kind==='wrap'&&!reduced?'stinger':'front');
      assert.ok(a.vertexGap<=1e-6,'effect origin must equal rendered vertex');
    }
    if(perf)assert.ok(probe.rafIntervals.length>=600&&probe.effectIntervals.length>=600,'sustained interval sample');
    assert.ok(expected.every(e=>db.filter(a=>a.href===e.href).length===1));
  }
}finally{
  await save();
  if(option&&prior){
    await evaluate(option,'chrome.storage.local.set('+JSON.stringify(prior)+')').catch(console.error);
    const missing=keys.filter(k=>!(k in prior));
    if(missing.length)await evaluate(option,'chrome.storage.local.remove('+JSON.stringify(missing)+')').catch(console.error);
    if(priorActivation&&tabId){
      const key='spider-tab-'+tabId;
      await evaluate(option,key in priorActivation?'chrome.storage.session.set('+JSON.stringify(priorActivation)+')':'chrome.storage.session.remove('+JSON.stringify(key)+')').catch(console.error);
      await evaluate(option,'chrome.tabs.sendMessage('+tabId+',{type:"spider-tab-activation",enabled:'+Boolean(priorActivation[key])+'})').catch(()=>{});
    }
  }
  if(fallback)await page.send('Network.setBlockedURLs',{urls:[]}).catch(()=>{});
  await page.send('Emulation.setEmulatedMedia',{features:[]}).catch(()=>{});
  await page.send('Page.reload').catch(()=>{});
  if(option&&priorLog){await sleep(600);await evaluate(option,'chrome.storage.local.set('+JSON.stringify(priorLog)+')').catch(console.error)}
  option?.close();if(opened)await browser.send('Target.closeTarget',{targetId:opened.targetId}).catch(()=>{});
  page.close();browser.close();
  console.log('Evidence:',out);
}
