// Bundled transparent sprites. The crawler owns simulation and page-space IK.
(function (root) {
  const IDS = root.SpiderShared.DESIGNS;
  const KEYS = ['fl','fr','m1l','m1r','m2l','m2r','rl','rr'];
  const point = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  const assert = (ok, label) => { if (!ok) throw new Error('Invalid sprite asset: ' + label); };
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);

  function validate(data, id) {
    assert(own(IDS,id) && [1,2].includes(data?.schema_version) && data.id === id, 'identity');
    const {pages,sprites,legs,projection,draw_order,appendage_clips} = data;
    assert(point(projection?.canvas) && point(projection.origin) &&
      projection.canvas.every(n => Number.isInteger(n) && n > 0 && n <= 2048) &&
      projection.pixels_per_unit > 0 && Number.isFinite(projection.pixels_per_unit) &&
      projection.forward === '+X' && projection.down === '+Y', 'projection');
    assert(Array.isArray(pages) && pages.length > 0 && pages.length <= 4, 'pages');
    for (const [i,p] of pages.entries()) {
      assert(p.file === 'atlas-' + i + '.png' && [p.width,p.height].every(n =>
        Number.isInteger(n) && n > 0 && n <= 2048), 'page');
    }
    assert(sprites && Object.keys(sprites).length <= 256, 'sprites');
    for (const [name,s] of Object.entries(sprites)) {
      const p = pages[s.page];
      assert(/^[a-z0-9_-]+$/.test(name) && Number.isInteger(s.page) && p &&
        Array.isArray(s.rect) && s.rect.length === 4 && s.rect.every(Number.isInteger) &&
        point(s.pivot) && point(s.source_offset), 'sprite');
      const [x,y,w,h] = s.rect;
      assert(x >= 0 && y >= 0 && w > 0 && h > 0 && x+w <= p.width && y+h <= p.height, 'rectangle');
    }
    assert(legs && Object.keys(legs).length === 8 && sprites.body, 'body and legs');
    for (const key of KEYS) {
      const l = legs[key];
      assert(l && [l.hip,l.knee,l.foot].every(point), 'leg points');
      for (const [part,a,b] of [['upper','hip','knee'],['lower','knee','foot']]) {
        const name = 'leg_' + key + '_' + part;
        const s = sprites[name];
        assert(l[part] === name && s && point(s.endpoint) &&
          Math.hypot(l[a][0]-l[b][0],l[a][1]-l[b][1]) > 1, 'leg segment');
        for (let i=0;i<2;i++) {
          assert(Math.abs(s.pivot[i]+s.source_offset[i]-projection.origin[i]-l[a][i]) < .001 &&
            Math.abs(s.endpoint[i]+s.source_offset[i]-projection.origin[i]-l[b][i]) < .001, 'anchor');
        }
      }
    }
    if (data.schema_version === 2) {
      assert(data.pose_samples && Object.keys(data.pose_samples).length === 16, 'pose library');
      for (const key of KEYS) {
        for (const part of ['upper','lower']) {
          const name = legs[key][part];
          const variants = data.pose_samples[name];
          assert(Array.isArray(variants) && variants.length > 0 && variants.length <= 16 &&
            variants.includes(name) && new Set(variants).size === variants.length, 'pose samples');
          for (const id of variants) {
            const sprite = sprites[id];
            assert((id === name || id.startsWith(name+'-pose-')) && sprite && point(sprite.endpoint) &&
              Math.hypot(sprite.endpoint[0]-sprite.pivot[0],sprite.endpoint[1]-sprite.pivot[1]) > 1, 'pose endpoint');
          }
        }
      }
    }
    if (data.interaction_motion) {
      const motion=data.interaction_motion;
      assert(data.schema_version===2 && motion.version===1 && /^[a-f0-9]{64}$/.test(motion.release_sha256), 'interaction motion');
      if (motion.contact_parts) assert(id==='scorpio-7' && motion.contact_parts.bite==='front' && motion.contact_parts.wrap==='stinger', 'contact parts');
      for (const [kind,count] of [['bite',27],['wrap',32]]) {
        const frames=motion.clips?.[kind];
        assert(Array.isArray(frames) && frames.length===count, 'interaction frames');
        for (const f of frames) {
          assert([f.root,f.front,f.rear].every(point) && KEYS.every(k=>[f.legs?.[k]?.hip,f.legs?.[k]?.knee,f.legs?.[k]?.foot].every(point)), 'interaction coordinates');
        }
        if (id==='scorpio-7') {
          const frames=motion.appendages?.[kind];
          assert(Array.isArray(frames) && frames.length===12 && frames.every(f=>point(f.front)&&point(f.stinger)&&own(sprites,f.claws)&&own(sprites,f.tail)), 'interaction appendages');
        }
      }
    }
    const order = [...KEYS.flatMap(k => [legs[k].upper,legs[k].lower]),'body'];
    if (id === 'scorpio-7') order.push('claws','tail');
    assert(Array.isArray(draw_order) && draw_order.length === order.length &&
      new Set(draw_order).size === order.length && order.every(k => draw_order.includes(k) && sprites[k]), 'draw order');
    for (const [layer,names] of Object.entries(id === 'scorpio-7' ?
      {claws:['Claws','Snap Left','Snap Right'],tail:['Idle','Walk','Tail','Stinger','Tail Strike']} : {})) {
      for (const name of names) {
        const clip = appendage_clips?.[layer]?.[name];
        assert(clip?.fps === 6 && Array.isArray(clip.frames) && clip.frames.length === 12 &&
          clip.frames.every(k => own(sprites,k)), 'clip');
      }
    }
    return data;
  }

  function scaleFor(data, radius) {
    return radius / Math.max(...KEYS.map(k => Math.hypot(...data.legs[k].foot)));
  }

  function interactionPose(data,kind,progress) {
    const frames=data.interaction_motion?.clips[kind];
    if (!frames) return null;
    const t=Math.max(0,Math.min(1,progress));
    const f=frames[Math.round(t*(frames.length-1))];
    const appendages=data.interaction_motion.appendages?.[kind];
    if (!appendages) return f;
    const a=appendages[t===1?0:Math.floor(t*appendages.length)];
    const add=p=>p.map((n,i)=>n+f.root[i]);
    return {...f,front:add(a.front),stinger:add(a.stinger),layers:{claws:a.claws,tail:a.tail}};
  }

  function contactVertex(data,kind,pose,reduced) {
    const part=reduced?'front':data.interaction_motion?.contact_parts?.[kind]||'front';
    return pose[part];
  }

  function worldPoint(data,sp,point) {
    const scale=scaleFor(data,sp.R),c=Math.cos(sp.h),s=Math.sin(sp.h);
    return {x:sp.x+scale*(point[0]*c-point[1]*s),y:sp.y+scale*(point[0]*s+point[1]*c)};
  }

  function rig(data, radius) {
    const scale = scaleFor(data,radius);
    const xy = p => ({x:p[0]*scale,y:p[1]*scale});
    return KEYS.map((key) => {
      const l = data.legs[key];
      const hip=xy(l.hip), knee=xy(l.knee), rest=xy(l.foot);
      const i = ['f','m1','m2','r'].indexOf(key.slice(0,-1));
      const side = key.endsWith('l') ? -1 : 1;
      const cross = (rest.x-hip.x)*(knee.y-hip.y)-(rest.y-hip.y)*(knee.x-hip.x);
      return {key,i,side,hip,rest,
        l1:Math.hypot(knee.x-hip.x,knee.y-hip.y),
        l2:Math.hypot(rest.x-knee.x,rest.y-knee.y),
        bend:cross >= 0 ? 1 : -1, group:(i+(side>0?1:0))%2,
        foot:null,from:null,to:null,t:0,stepping:false,lift:0};
    });
  }

  function poseSprite(data, layer, length, scale) {
    const variants = data.pose_samples?.[layer];
    if (!variants) return layer;
    // Keep the resting image when it already fits the 5% visual budget.
    // This avoids gratuitous sprite switches during fixed-length page IK.
    const rest = data.sprites[layer];
    if (rest) {
      const nominal = Math.hypot(rest.endpoint[0]-rest.pivot[0],rest.endpoint[1]-rest.pivot[1])*scale;
      if (Math.abs(length/nominal-1) <= .05 + 1e-9) return layer;
    }
    let best = layer, error = Infinity;
    for (const name of variants) {
      const s = data.sprites[name];
      const source = Math.hypot(s.endpoint[0]-s.pivot[0],s.endpoint[1]-s.pivot[1]);
      const delta = Math.abs(length/(source*scale)-1);
      if (delta < error) { best = name; error = delta; }
    }
    return best;
  }

  function segmentTransform(sprite, start, end, widthScale) {
    const [ax,ay]=sprite.pivot, [bx,by]=sprite.endpoint;
    const dx=bx-ax,dy=by-ay,ux=end.x-start.x,uy=end.y-start.y;
    const l=Math.hypot(dx,dy),m=Math.hypot(ux,uy);
    if (m < 1e-9) return {a:0,b:0,c:0,d:0,e:start.x,f:start.y};
    const x=dx/l,y=dy/l,p=ux/m,q=uy/m,axial=m/l;
    const width=widthScale ?? axial;
    const a=p*axial*x+q*width*y,b=q*axial*x-p*width*y;
    const c=p*axial*y-q*width*x,d=q*axial*y+p*width*x;
    return {a,b,c,d,e:start.x-a*ax-c*ay,f:start.y-b*ax-d*ay};
  }

  function frameFor(data,layer,state,elapsed,action) {
    if (!data.appendage_clips?.[layer]) return layer;
    let clip;
    if (layer === 'claws') {
      if (state !== 'collect') return data.appendage_clips.claws.Claws.frames[0];
      clip = action === 'wrap' ? 'Snap Left' : 'Claws';
    } else {
      clip = state === 'collect' ? (action === 'wrap' ? 'Tail Strike' : 'Stinger') :
        state === 'walk' ? 'Walk' : 'Idle';
    }
    const def=data.appendage_clips[layer][clip];
    const index=Math.max(0,Math.floor(elapsed*def.fps/1000));
    return def.frames[def.loop ? index%def.frames.length : Math.min(index,def.frames.length-1)];
  }

  async function load(id, baseUrl, signal) {
    assert(own(IDS,id), 'design');
    const response=await fetch(baseUrl+'manifest.json',{signal});
    if (!response.ok) throw new Error('Manifest unavailable');
    const data=validate(await response.json(),id);
    const images=[];
    try {
      for (const page of data.pages) {
        const response=await fetch(baseUrl+page.file,{signal});
        if (!response.ok) throw new Error('Atlas unavailable');
        const bitmap=await createImageBitmap(await response.blob());
        images.push(bitmap);
        if (signal.aborted || bitmap.width!==page.width || bitmap.height!==page.height)
          throw new Error('Invalid or cancelled atlas');
      }
      return {data,images};
    } catch (error) {
      images.forEach(im=>im.close());
      throw error;
    }
  }

  function dispose(asset) {
    asset?.images.forEach(im=>im.close());
  }

  function draw(g, asset, sp, pose, now, r8, motion) {
    const {data,images}=asset;
    const scale=scaleFor(data,sp.R);
    const limbs={};
    for (const leg of sp.legs) {
      const native=motion?.legs[leg.key];
      const {hip,knee,foot}=native ? {
        hip:worldPoint(data,sp,native.hip),knee:worldPoint(data,sp,native.knee),foot:worldPoint(data,sp,native.foot)
      } : pose(leg);
      const def=data.legs[leg.key];
      limbs[def.upper]=[hip,knee];
      limbs[def.lower]=[knee,foot];
    }
    g.save();
    g.imageSmoothingEnabled=!r8;
    // Canvas state persists between procedural and sprite frames.
    g.shadowBlur=0;
    g.shadowColor='transparent';
    g.shadowOffsetX=g.shadowOffsetY=0;
    g.globalAlpha=1;
    for (const layer of data.draw_order) {
      const elapsed=sp.state==='collect' && sp.silk
        ? Math.min(1999, Math.max(0, (now-sp.silk.start)/(sp.waitUntil-sp.silk.start)*2000))
        : (sp.motionMs ?? now);
      const name=motion?.layers?.[layer] || (limbs[layer] && data.schema_version===2
        ? poseSprite(data,layer,Math.hypot(limbs[layer][1].x-limbs[layer][0].x,limbs[layer][1].y-limbs[layer][0].y),scale)
        : frameFor(data,layer,sp.effectReduced?'idle':sp.state,sp.effectReduced?0:elapsed,sp.collectKind));
      const s=data.sprites[name];
      const [x,y,w,h]=s.rect;
      g.save();
      if (limbs[layer]) {
        const t=segmentTransform(s,...limbs[layer],data.schema_version===2 ? scale : undefined);
        g.transform(t.a,t.b,t.c,t.d,t.e,t.f);
      } else {
        const origin=motion?worldPoint(data,sp,motion.root):sp;
        g.translate(origin.x,origin.y);
        g.rotate(sp.h);
        g.scale(scale,scale);
        g.translate(-s.pivot[0],-s.pivot[1]);
      }
      g.drawImage(images[s.page],x,y,w,h,0,0,w,h);
      g.restore();
    }
    g.restore();
  }

  root.SpiderSprites={validate,rig,interactionPose,contactVertex,worldPoint,poseSprite,segmentTransform,frameFor,load,dispose,draw};
})(typeof self !== 'undefined' ? self : this);
