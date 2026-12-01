import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const root={};
runInNewContext(readFileSync(new URL('../interaction-effects.js',import.meta.url),'utf8'),{self:root,Math});
const fx=root.SpiderEffects;
const ids=['jumping-spider','tarantula','ballista-spider','mechanical','armored','stylized','crystalline','ghost','scorpio-7'];
test('nine distinct contact profiles with projected anatomy anchors',()=>{
  assert.equal(new Set(ids.map(id=>fx.profile(id).style)).size,9);
  for(const id of ids){
    const data=JSON.parse(readFileSync(new URL('../assets/designs-v4/'+id+'/manifest.json',import.meta.url)));
    const p=fx.anchor(data,112,'mouth');
    assert.ok(p>0&&p<112*1.6,id);
    assert.ok(fx.anchor(data,112,'silk')<0,id);
  }
});
test('contact commits once after anticipation and cancellation prevents commit',()=>{
  const target={isConnected:true};
  const a=fx.begin('armored','bite',target,100,false);
  assert.equal(fx.advance(a,100,true),'anticipation');
  assert.equal(fx.advance(a,1000,true),'contact');
  assert.equal(fx.advance(a,1001,true),'collect');
  assert.equal(fx.advance(a,1100,false),'cancelled');
  assert.equal(fx.advance(a,2000,true),'cancelled');
  const b=fx.begin('ghost','wrap',target,100,false);
  assert.equal(fx.advance(b,101,false),'cancelled');
});
test('bounded directional fragments are stable and reduced motion is static',()=>{
  const a=fx.begin('mechanical','bite',{},0,false);
  fx.advance(a,1000,true);
  const shards=fx.fragments('A long link with emoji 🕷️ and words '.repeat(20),a.profile);
  assert.ok(shards.length<=8);
  assert.ok(shards.every(s=>s.text.length<=40));
  const b=fx.begin('ghost','wrap',{},0,true);
  assert.equal(fx.advance(b,0,true),'contact');
  assert.equal(fx.advance(b,100,true),'wrap');
  assert.equal(fx.advance(b,2000,true),'settled');
});

test('cancelling a new interaction preserves earlier cocoon aftermath',()=>{
  const source=readFileSync(new URL('../content.js',import.meta.url),'utf8');
  const fn=source.match(/  function clearEffects\([^]*?\n  }/)[0];
  const mark=()=>{const classes=new Set(['__spider_hit','__spider_cocoon']);return {classes,classList:{remove:(...names)=>names.forEach(n=>classes.delete(n))}}};
  const old=mark(),active=mark();
  const context={interaction:{target:active},effectTimers:new Set([1]),clearTimeout:()=>{},sp:{silk:{}},rings:[],cocoons:[],overlayRoot:null,document:{querySelectorAll:()=>[old,active]}};
  runInNewContext(fn+'\nclearEffects(false)',context);
  assert.equal(old.classes.has('__spider_cocoon'),true);
  assert.equal(active.classes.size,0);
  assert.equal(context.interaction,null);
  assert.equal(context.effectTimers.size,0);
});
test('draws different real marks for each creature; reduced motion has no transforms',()=>{
  const calls=[];
  const g=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>calls.push([k,...args]))});
  const signatures=[];
  for(const id of ids){
    const a=fx.begin(id,'bite',{},0,false);
    a.rect={left:20,top:20,width:120,height:20};a.shards=fx.fragments('collect this link',a.profile);
    fx.advance(a,1000,true);
    calls.length=0;fx.draw(g,a,1300,{x:10,y:20},0);
    assert.ok(calls.some(c=>c[0]==='fillText'),id);
    signatures.push(JSON.stringify(calls.filter(c=>['lineTo','ellipse','bezierCurveTo','quadraticCurveTo'].includes(c[0]))));
    a.reduced=true;calls.length=0;fx.draw(g,a,1300,{x:10,y:20},0);
    assert.ok(calls.some(c=>c[0]==='strokeRect'));
    assert.ok(!calls.some(c=>['translate','rotate','lineTo'].includes(c[0])));
    fx.advance(a,1400,false);calls.length=0;fx.draw(g,a,1400,{x:10,y:20},0);
    assert.equal(calls.length,0);
  }
  assert.equal(new Set(signatures).size,9);
});

test('one clock reaches peak at contact then returns to rest',()=>{
  const a=fx.begin('armored','bite',{},100,false);
  assert.equal(fx.progress(a,100),0);
  assert.equal(fx.progress(a,100+a.profile.anticipation/2),.25);
  assert.equal(fx.advance(a,100+a.profile.anticipation,true),'contact');
  assert.equal(fx.progress(a,a.contactAt),.5);
  assert.equal(fx.progress(a,a.contactAt+a.duration),1);
  const r=fx.begin('armored','bite',{},100,true);
  fx.advance(r,100,true);
  assert.equal(fx.progress(r,200),0);
});

test('material classification stays within selected link and opt-in markup',()=>{
  const link={dataset:{},querySelector:()=>null};
  assert.equal(fx.materialKind(link),'text');
  const img={};
  assert.equal(fx.materialKind({...link,querySelector:s=>s==='img'?img:null}),'image');
  assert.equal(fx.materialKind({...link,dataset:{spiderMaterial:'card'}}),'card');
  assert.equal(fx.materialKind({...link,dataset:{spiderMaterial:'rule'}}),'rule');
  assert.equal(fx.materialKind({...link,dataset:{spiderMaterial:'unknown'}}),'text');
});

test('material reactions draw bounded overlay geometry and never animate reduced motion',()=>{
  const calls=[];
  const g=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>calls.push([k,...args]))});
  for(const kind of ['card','rule','image']){
    const a=fx.begin('armored','bite',{},0,false);
    a.rect={left:10,top:20,width:1000,height:500};
    a.material={kind,bitmap:kind==='image'?{width:96,height:48}:null};
    fx.advance(a,1000,true);
    calls.length=0;fx.draw(g,a,1300,{x:10,y:20},0);
    if(kind==='image')assert.equal(calls.filter(c=>c[0]==='drawImage').length,6);
    else assert.ok(calls.some(c=>c[0]===(kind==='card'?'strokeRect':'lineTo')));
    assert.ok(calls.length<160);
    a.reduced=true;calls.length=0;fx.draw(g,a,1300,{x:10,y:20},0);
    assert.ok(!calls.some(c=>['drawImage','translate','rotate','lineTo'].includes(c[0])));
  }
});
