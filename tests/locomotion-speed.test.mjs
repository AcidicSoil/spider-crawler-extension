import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../content.js',import.meta.url),'utf8');
const fn=name=>source.match(new RegExp('  function '+name+'\\([^]*?\\n  }'))?.[0]||'';
const self={};
for(const file of ['shared.js','sprite-renderer.js'])runInNewContext(readFileSync(new URL('../'+file,import.meta.url),'utf8'),{self,Math});
const read=id=>JSON.parse(readFileSync(new URL('../assets/designs-v4/'+id+'/manifest.json',import.meta.url),'utf8'));
const ids=JSON.parse(readFileSync(new URL('../assets/designs-v4/catalog.json',import.meta.url),'utf8')).designs.map(x=>x.id);
function simulation(id,rate,reduced=false){
  const data=read(id),legs=self.SpiderSprites.rig(data,112);
  const sp={x:0,y:0,h:0,R:112,scale:1,legs,kindOf:'spider',state:'walk',target:null,
    tx:10000,ty:2000,vx:0,vy:0,speed:0,bob:0,stepsTaken:0,motionMs:0};
  for(const leg of legs)leg.foot={...leg.rest};
  const cfg={speed:rate};
  const ctx={sp,cfg,self,interaction:null,spriteAsset:{data},REDUCED:reduced,Math,
    BASE_SPEED:230,TURN_RATE:5.5,STEP_DUR:.12,IDLE_MIN:600,IDLE_MAX:1600,
    lastTs:1000,lastContextCheck:1000,frame:0,rafId:0,
    performance:{now:()=>ctx.lastTs},requestAnimationFrame:()=>1,
    extensionContextAlive:()=>true,compensateScroll:()=>{},render:()=>{},exposeDebug:()=>{},
    enhancedEffects:()=>false,
    clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),lerp:(a,b,t)=>a+(b-a)*t,
    ease:t=>t*t*(3-2*t),wrapAngle:a=>Math.atan2(Math.sin(a),Math.cos(a))};
  const run=runInNewContext(['toWorld','fitReach','fitSwingFoot','moveBody','updateLegs','tick'].map(fn).join('\n')+'\ntick',ctx);
  let now=1000;
  return {sp,cfg,advance(ms){now+=ms;run(now)}};
}
function pose(sp){
  return [sp.x,sp.y,sp.h,sp.bob,sp.stepsTaken,...sp.legs.flatMap(l=>[l.foot.x,l.foot.y,l.t,l.lift,+l.stepping])];
}
test('equal animation time produces identical body and planted-foot gait at every speed',()=>{
  for(const id of ids){
    const slow=simulation(id,.5),normal=simulation(id,1),fast=simulation(id,2);
    for(let i=0;i<120;i++){
      slow.advance(32);normal.advance(16);fast.advance(8);
      const expected=pose(normal.sp);
      for(const s of [slow,fast]){
        assert.ok(pose(s.sp).every((v,j)=>Math.abs(v-expected[j])<1e-6),id+' frame '+i+' rate '+s.cfg.speed);
        assert.ok(Math.abs(s.sp.motionMs-normal.sp.motionMs)<1e-6);
      }
    }
    assert.ok(normal.sp.stepsTaken>8,id);
    assert.ok(normal.sp.motionMs>1900,id);
  }
});
test('changing speed mid-stride preserves pose phase instead of resetting or jumping',()=>{
  const a=simulation('armored',1),b=simulation('armored',1);
  for(let i=0;i<10;i++){a.advance(16);b.advance(16)}
  const before=pose(a.sp);
  a.cfg.speed=.5;
  assert.deepEqual(pose(a.sp),before);
  a.advance(32);b.advance(16);
  assert.ok(pose(a.sp).every((v,i)=>Math.abs(v-pose(b.sp)[i])<1e-6));
  a.cfg.speed=2;
  a.advance(8);b.advance(16);
  assert.ok(pose(a.sp).every((v,i)=>Math.abs(v-pose(b.sp)[i])<1e-6));
});
test('reduced motion slows the whole gait rather than translation alone',()=>{
  const a=simulation('scorpio-7',1,true),b=simulation('scorpio-7',1);
  for(let i=0;i<80;i++){a.advance(25);b.advance(15)}
  assert.ok(pose(a.sp).every((v,i)=>Math.abs(v-pose(b.sp)[i])<1e-6));
});

test('SCORPIO renders walking tail frames from the continuous motion clock',()=>{
  const data=read('scorpio-7'),{rig,draw,worldPoint,frameFor}=self.SpiderSprites;
  const sp={x:0,y:0,h:0,R:112,state:'walk',motionMs:250,legs:rig(data,112)};
  const pose=leg=>Object.fromEntries(['hip','knee','foot'].map(k=>[k,worldPoint(data,sp,data.legs[leg.key][k])]));
  const tailAt=now=>{
    const draws=[];
    const g=new Proxy({drawImage:(image,...args)=>draws.push(args.slice(0,4))},{get:(o,k)=>o[k]??(()=>{})});
    draw(g,{data,images:data.pages.map(()=>({}))},sp,pose,now,false,null);
    return draws[data.draw_order.indexOf('tail')];
  };
  const expected=data.sprites[frameFor(data,'tail','walk',250)].rect;
  assert.deepEqual(tailAt(1000),expected);
  assert.deepEqual(tailAt(9000),expected);
  sp.motionMs=500;
  assert.deepEqual(tailAt(9010),data.sprites[frameFor(data,'tail','walk',500)].rect);
});
