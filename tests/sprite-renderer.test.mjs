import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const self = {};
runInNewContext(readFileSync(new URL('shared.js', root), 'utf8'), { self });
runInNewContext(readFileSync(new URL('sprite-renderer.js', root), 'utf8'), { self, URL, Math });
const { validate, rig, segmentTransform, frameFor } = self.SpiderSprites;
const catalog = read('assets/designs/catalog.json');

test('every bundled design has a complete valid manifest and eight live legs', () => {
  for (const entry of catalog.designs) {
    const data = read('assets/designs/' + entry.manifest);
    validate(data, entry.id);
    const legs = rig(data, 112);
    assert.equal(legs.length, 8);
    assert.equal(new Set(legs.map(l => l.key)).size, 8);
    assert.ok(legs.every(l => l.l1 > 0 && l.l2 > 0));
    assert.ok(Math.abs(Math.max(...legs.map(l => Math.hypot(l.rest.x,l.rest.y))) - 112) < 1e-6);
  }
});
test('rejects invalid geometry, paths and atlas rectangles', () => {
  const data = read('assets/designs/ballista-spider/manifest.json');
  for (const mutate of [
    x => x.pages[0].file = '../bad.png',
    x => x.sprites.body.rect[0] = -1,
    x => x.legs.fl.foot = [NaN, 0],
    x => delete x.sprites.leg_fl_upper,
    x => x.id = 'other',
  ]) {
    const copy = structuredClone(data); mutate(copy);
    assert.throws(() => validate(copy, 'ballista-spider'));
  }
});
test('sprite segment transform maps both projected endpoints', () => {
  const transform = segmentTransform({pivot:[5,7],endpoint:[15,7]}, {x:20,y:30}, {x:20,y:50});
  const {a,b,c,d,e,f} = transform;
  assert.ok(Math.hypot(a*5+c*7+e-20,b*5+d*7+f-30)<1e-6);
  assert.ok(Math.hypot(a*15+c*7+e-20,b*15+d*7+f-50)<1e-6);
});
test('SCORPIO-7 uses state-specific action frames', () => {
  const data = read('assets/designs/scorpio-7/manifest.json');
  assert.equal(frameFor(data,'tail','walk',1000), 'tail--walk--06');
  assert.equal(frameFor(data,'claws','collect',1000,'bite'), 'claws--claws--06');
  assert.equal(frameFor(data,'tail','collect',5000,'wrap'), 'tail--tail-strike--11');
});

test('bundled assets decode transactionally; a bad page releases decoded bitmaps', async () => {
  const data = read('assets/designs/scorpio-7/manifest.json');
  const closed = [];
  const requests = [];
  let pageIndex=0;
  const vmSelf={SpiderShared:self.SpiderShared};
  runInNewContext(readFileSync(new URL('sprite-renderer.js',root),'utf8'),{
    self:vmSelf,URL,Math,
    fetch:async url=>{
      requests.push(url);
      return url.endsWith('manifest.json') ? {ok:true,json:async()=>data} :
        {ok:true,blob:async()=>readFileSync(new URL('assets/designs/scorpio-7/'+url.split('/').at(-1),root))};
    },
    createImageBitmap:async bytes=>{
      assert.equal(bytes.subarray(1,4).toString(),'PNG');
      const i=pageIndex++;
      return {width:bytes.readUInt32BE(16)+(i===1?1:0),height:bytes.readUInt32BE(20),close:()=>closed.push(i)};
    }
  });
  await assert.rejects(vmSelf.SpiderSprites.load('scorpio-7','asset:///',new AbortController().signal),/Invalid or cancelled atlas/);
  assert.deepEqual(closed,[0,1]);
  assert.deepEqual(requests,['asset:///manifest.json','asset:///atlas-0.png','asset:///atlas-1.png']);
});

test('bundled catalog agrees with settings and actual atlas hashes', async () => {
  const {createHash}=await import('node:crypto');
  assert.deepEqual(Object.keys(self.SpiderShared.DESIGNS).sort(),catalog.designs.map(d=>d.id).sort());
  for (const entry of catalog.designs) {
    const data=read('assets/designs/'+entry.manifest);
    for(const page of data.pages) {
      const bytes=readFileSync(new URL('assets/designs/'+entry.id+'/'+page.file,root));
      assert.equal(createHash('sha256').update(bytes).digest('hex'),page.sha256);
    }
  }
});
