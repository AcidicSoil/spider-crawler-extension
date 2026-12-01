// The extension runs directly from its unpacked source; no generated bundle.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=path=>JSON.parse(readFileSync(resolve(root,path),'utf8'));
const files=dir=>readdirSync(resolve(root,dir),{withFileTypes:true}).flatMap(e=>{
  const path=join(dir,e.name);
  if(e.isDirectory())return ['__pycache__','node_modules'].includes(e.name)?[]:files(path);
  return /\.(?:js|mjs)$/.test(e.name)?[path]:[];
});
if(process.argv.includes('--syntax')){
  const paths=[...readdirSync(root).filter(n=>n.endsWith('.js')),...files('server'),...files('scripts'),...files('tests')];
  for(const path of paths){
    const r=spawnSync(process.execPath,['--check',resolve(root,path)],{stdio:'inherit'});
    assert.equal(r.status,0,path);
  }
  console.log('JavaScript syntax verified:',paths.length,'files');
}else{
  const manifest=read('manifest.json');
  assert.equal(manifest.manifest_version,3);
  const referenced=[manifest.background.service_worker,manifest.action.default_popup,manifest.options_page,
    ...Object.values(manifest.icons),...Object.values(manifest.action.default_icon),
    ...manifest.content_scripts.flatMap(x=>x.js)];
  for(const path of referenced)assert.ok(statSync(resolve(root,path)).isFile(),path);
  const self={};
  for(const path of ['shared.js','sprite-renderer.js'])runInNewContext(readFileSync(resolve(root,path),'utf8'),{self,Math});
  let pages=0,sprites=0;
  for(const [directory,version] of [['assets/designs',1],['assets/designs-v4',2]]){
    const catalog=read(directory+'/catalog.json');
    assert.equal(catalog.designs.length,9);
    for(const row of catalog.designs){
      const data=read(directory+'/'+row.manifest);
      self.SpiderSprites.validate(data,row.id);
      assert.equal(data.schema_version,version);
      if(version===2)assert.ok(data.interaction_motion,row.id);
      for(const page of data.pages){
        const bytes=readFileSync(resolve(root,directory,row.id,page.file));
        assert.equal(bytes.readUInt32BE(16),page.width);
        assert.equal(bytes.readUInt32BE(20),page.height);
        assert.equal(createHash('sha256').update(bytes).digest('hex'),page.sha256);
        pages++;
      }
      sprites+=Object.keys(data.sprites).length;
    }
  }
  console.log('Unpacked extension verified:',pages,'atlas pages,',sprites,'sprites, both schema versions');
}
