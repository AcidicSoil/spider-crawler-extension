import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const self={};
for(const file of ['shared.js','sprite-renderer.js']) runInNewContext(readFileSync(new URL('../'+file,import.meta.url),'utf8'),{self,Math});
const {validate,rig,poseSprite,segmentTransform}=self.SpiderSprites;
const read=path=>JSON.parse(readFileSync(new URL('../assets/designs-v4/'+path,import.meta.url),'utf8'));

test('pose selection preserves width and exact joint anchors',()=>{
  const s={pivot:[5,7],endpoint:[15,7]};
  const t=segmentTransform(s,{x:20,y:30},{x:20,y:42},2);
  const apply=([x,y])=>[t.a*x+t.c*y+t.e,t.b*x+t.d*y+t.f];
  assert.ok(Math.hypot(...apply([15,7]).map((v,i)=>v-[20,42][i]))<1e-9);
  assert.ok(Math.abs(Math.hypot(...apply([5,9]).map((v,i)=>v-[20,30][i]))-4)<1e-9);
  const data={pose_samples:{leg_fl_upper:['a','b']},sprites:{a:{pivot:[0,0],endpoint:[10,0]},b:{pivot:[0,0],endpoint:[12,0]}}};
  assert.equal(poseSprite(data,'leg_fl_upper',24,2),'b');
});

test('all V4 assets validate and retain eight live legs',()=>{
  for(const entry of read('catalog.json').designs){
    const data=read(entry.manifest);
    validate(data,entry.id);
    assert.equal(data.schema_version,2);
    assert.equal(rig(data,112).length,8);
    assert.equal(Object.keys(data.pose_samples).length,16);
    const invalid=structuredClone(data);
    invalid.pose_samples.leg_fl_upper=['missing'];
    assert.throws(()=>validate(invalid,entry.id));
    for(const names of Object.values(data.pose_samples))assert.ok(names.length>=1);
  }
});

test('reachable presentation uses the same foot endpoint as the knee solver',()=>{
  const source=readFileSync(new URL('../content.js',import.meta.url),'utf8');
  const fn=name=>source.match(new RegExp('  function '+name+'\\([^]*?\\n  }'))[0];
  for(const entry of read('catalog.json').designs){
    const data=read(entry.manifest);
    const sp={x:0,y:0,h:0,R:112};
    const context={self,sp,spriteAsset:{data},Math,toWorld:(x,y)=>({x,y}),clamp:(v,a,b)=>Math.max(a,Math.min(b,v))};
    const pose=runInNewContext(fn('solveKnee')+'\n'+fn('fitReach')+'\n'+fn('legPose')+'\nlegPose',context);
    for(const leg of rig(data,112)){
      for(const radius of [0,1,30,112,224,500]){
        for(const lift of [0,.5,1]){
          leg.lift=lift;leg.foot={x:leg.hip.x+radius,y:leg.hip.y-radius};
          const before={...leg.foot};
          const p=pose(leg);
          assert.ok(Math.abs(Math.hypot(p.knee.x-p.hip.x,p.knee.y-p.hip.y)/leg.l1-1)<1e-7,entry.id);
          assert.ok(Math.abs(Math.hypot(p.foot.x-p.knee.x,p.foot.y-p.knee.y)/leg.l2-(1+lift*.05))<1e-7,entry.id);
          assert.deepEqual(leg.foot,before);
        }
      }
    }
  }
});

test('rest sprite stays selected throughout the native page IK lift range',()=>{
  for(const entry of read('catalog.json').designs){
    const data=read(entry.manifest);
    for(const layer of Object.keys(data.pose_samples)){
      const s=data.sprites[layer],length=Math.hypot(s.endpoint[0]-s.pivot[0],s.endpoint[1]-s.pivot[1]);
      for(const factor of [1,1.01,1.03,1.05])assert.equal(poseSprite(data,layer,length*factor,1),layer);
    }
  }
});

test('V4 swing recovery lands within reach without moving reachable planted feet',()=>{
  const source=readFileSync(new URL('../content.js',import.meta.url),'utf8');
  const fn=name=>source.match(new RegExp('  function '+name+'\\([^]*?\\n  }'))?.[0]||'';
  const data=read('armored/manifest.json');
  for(const mode of ['land','recover','plant']){
    const leg=rig(data,112)[0];
    Object.assign(leg,{foot:{...leg.rest},lift:0,stepping:mode==='land',t:.9,from:{...leg.rest},to:{x:leg.hip.x+500,y:leg.hip.y}});
    if(mode==='recover')leg.foot={x:leg.hip.x+500,y:leg.hip.y};
    const before={...leg.foot};
    const sp={x:0,y:0,h:0,R:112,scale:1,speed:0,vx:0,vy:0,legs:[leg],stepsTaken:0};
    const context={sp,interaction:null,spriteAsset:{data},cfg:{speed:1},STEP_DUR:.12,Math,toWorld:(x,y)=>({x,y}),clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),lerp:(a,b,t)=>a+(b-a)*t,ease:t=>t*t*(3-2*t)};
    runInNewContext([fn('fitReach'),fn('fitSwingFoot'),fn('updateLegs'),'updateLegs(.02)'].join('\n'),context);
    const reach=Math.hypot(leg.foot.x-leg.hip.x,leg.foot.y-leg.hip.y);
    assert.ok(reach<=leg.l1+leg.l2+1e-6,mode);
    if(mode==='land')assert.equal(leg.stepping,false);
    if(mode==='recover')assert.equal(leg.stepping,true);
    if(mode==='plant')assert.deepEqual(leg.foot,before);
  }
});

test('interaction playback shares native root, contact vertex and appendage frame',()=>{
  const {interactionPose,worldPoint}=self.SpiderSprites;
  for(const entry of read('catalog.json').designs){
    const data=read(entry.manifest), motion=data.interaction_motion;
    assert.equal(motion.version,1,entry.id);
    for(const kind of ['bite','wrap']){
      const first=interactionPose(data,kind,0), middle=interactionPose(data,kind,.5), last=interactionPose(data,kind,1);
      assert.deepEqual(first.front,last.front,entry.id);
      assert.ok(middle.root[0]>0,entry.id);
      assert.ok(Math.hypot(middle.front[0]-first.front[0],middle.front[1]-first.front[1])>0,entry.id);
      assert.equal(Object.keys(middle.legs).length,8);
      const sp={x:20,y:30,h:Math.PI/2,R:112};
      const p=worldPoint(data,sp,middle.front);
      const scale=112/Math.max(...Object.values(data.legs).map(l=>Math.hypot(...l.foot)));
      assert.ok(Math.abs(p.x-(20-middle.front[1]*scale))<1e-9);
      assert.ok(Math.abs(p.y-(30+middle.front[0]*scale))<1e-9);
      if(entry.id==='scorpio-7'){
        const expected=motion.appendages[kind][6];
        assert.equal(middle.layers.claws,expected.claws);
        assert.equal(middle.layers.tail,expected.tail);
        assert.ok(Math.abs(middle.front[0]-expected.front[0]-middle.root[0])<1e-7);
      }
      const bad=structuredClone(data);
      bad.interaction_motion.clips[kind][0].front=[NaN,0];
      assert.throws(()=>validate(bad,entry.id));
    }
  }
});

test('SCORPIO uses the rendered stinger vertex for animated wrap, claw for reduced motion',()=>{
  const {contactVertex,interactionPose}=self.SpiderSprites;
  const data=read('scorpio-7/manifest.json');
  assert.equal(data.interaction_motion.contact_parts.wrap,'stinger');
  const strike=interactionPose(data,'wrap',.5);
  assert.deepEqual(contactVertex(data,'wrap',strike,false),strike.stinger);
  assert.ok(strike.stinger[0]>data.projection.pixels_per_unit);
  const rest=interactionPose(data,'wrap',0);
  assert.deepEqual(contactVertex(data,'wrap',rest,true),rest.front);
  assert.deepEqual(contactVertex(data,'bite',interactionPose(data,'bite',.5),false),interactionPose(data,'bite',.5).front);
  const other=read('armored/manifest.json');
  const pose=interactionPose(other,'wrap',.5);
  assert.deepEqual(contactVertex(other,'wrap',pose,false),pose.front);
  const invalid=structuredClone(data);
  invalid.interaction_motion.contact_parts.wrap='rear';
  assert.throws(()=>validate(invalid,'scorpio-7'));
});
