// Native V4 interaction profiles. Coordinates are authored model-space landmarks,
// not pixel guesses shared across every creature. Animated tip tracking is separate.
(function(root) {
  const profiles = {
    'jumping-spider': ['shred', .76, -.98, 130, '#b5e8b9', 8],
    tarantula: ['entangle', .69, -1.56, 220, '#e5ae79', 5],
    'ballista-spider': ['pierce', .24, -.68, 90, '#ffc775', 6],
    mechanical: ['shear', .78, -1.17, 160, '#70d9ff', 7],
    armored: ['crush', .83, -1.14, 190, '#ff9c85', 6],
    stylized: ['elastic', .75, -.94, 180, '#ff97c7', 5],
    crystalline: ['crystal', .76, -1.16, 170, '#c6a6ff', 8],
    ghost: ['dissolve', .52, -1.20, 240, '#9beedc', 6],
    'scorpio-7': ['sting', 2.85, -1.40, 160, '#ffad86', 7],
  };
  const clamp = t => Math.max(0,Math.min(1,t));
  const ease = t => t*t*(3-2*t);
  function profile(id) {
    const [style,mouth,silk,anticipation,color,count]=profiles[id] || profiles.armored;
    return {style,mouth,silk,anticipation,color,count};
  }
  function anchor(data,radius,part) {
    const scale=radius/Math.max(...Object.values(data.legs).map(l=>Math.hypot(...l.foot)));
    return profile(data.id)[part]*data.projection.pixels_per_unit*scale;
  }
  function begin(id,kind,target,now,reduced) {
    return {profile:profile(id),kind,target,start:now,reduced,phase:'anticipation',
      duration:kind==='wrap'?1300:1100,contactAt:null,settled:false};
  }
  function progress(a,now) {
    if (a.reduced) return 0;
    return a.contactAt===null ? .5*clamp((now-a.start)/a.profile.anticipation)
      : .5+.5*clamp((now-a.contactAt)/a.duration);
  }
  function advance(a,now,valid) {
    if (a.phase==='cancelled'||a.phase==='settled') return a.phase;
    if (!valid) return a.phase='cancelled';
    if (a.contactAt===null) {
      if (now-a.start<(a.reduced?0:a.profile.anticipation)) return 'anticipation';
      a.contactAt=now;
      return a.phase='contact';
    }
    if (now-a.contactAt>=a.duration) return a.phase='settled';
    return a.phase=now-a.contactAt>=a.duration*.8?'settle':a.kind==='wrap'?'wrap':'collect';
  }
  function fragments(value,p) {
    const chars=Array.from(String(value).slice(0,160));
    const count=Math.min(p.count,chars.length);
    return Array.from({length:count},(_,i)=>({
      text:chars.slice(Math.floor(i*chars.length/count),Math.floor((i+1)*chars.length/count)).join(''),
      side:i%2?1:-1,rank:i/Math.max(1,count-1),
    }));
  }
  function materialKind(link) {
    const explicit=link.dataset.spiderMaterial;
    if (['card','rule','text','image'].includes(explicit)) return explicit;
    return link.querySelector('img') ? 'image' : link.querySelector('hr') ? 'rule' : 'text';
  }

  function captureMaterial(link) {
    const kind=materialKind(link);
    if (kind!=='image') return {kind};
    const image=link.querySelector('img');
    // Never load resources or copy pixels across origins. Even a same-origin
    // URL may redirect, so verify origin cleanliness on an isolated canvas.
    if (!image?.complete || !image.naturalWidth || !image.naturalHeight) return {kind};
    try {
      if (new URL(image.currentSrc,location.href).origin!==location.origin) return {kind};
      const bitmap=document.createElement('canvas');
      const scale=Math.min(1,96/Math.max(image.naturalWidth,image.naturalHeight));
      bitmap.width=Math.max(1,Math.round(image.naturalWidth*scale));
      bitmap.height=Math.max(1,Math.round(image.naturalHeight*scale));
      const ctx=bitmap.getContext('2d');
      ctx.drawImage(image,0,0,bitmap.width,bitmap.height);
      ctx.getImageData(0,0,1,1);
      return {kind,bitmap};
    } catch {
      return {kind};
    }
  }

  function paintMaterial(g,a,x,y,p) {
    const {kind,bitmap}=a.material;
    const w=Math.min(a.rect.width,192),h=Math.min(a.rect.height,128);
    const spread=18*Math.sin(Math.PI*p);
    g.save();
    g.globalAlpha=(1-p)*.85;
    if (kind==='image') {
      for(let i=0;i<6;i++){
        const col=i%3,row=Math.floor(i/3);
        const dx=x-w/2+col*w/3+(col-1)*spread;
        const dy=y-h/2+row*h/2+(row-.5)*spread;
        if(bitmap)g.drawImage(bitmap,col*bitmap.width/3,row*bitmap.height/2,bitmap.width/3,bitmap.height/2,dx,dy,w/3,h/2);
        g.strokeRect(dx,dy,w/3,h/2);
      }
    } else if (kind==='card') {
      for(let i=0;i<3;i++){
        const dx=x-w/2+i*w/3+(i-1)*spread;
        g.strokeRect(dx,y-h/2+(i%2?1:-1)*spread,w/3,h);
      }
    } else if (kind==='rule') {
      g.beginPath();
      for(let i=0;i<6;i++){
        const dx=x-w/2+i*w/6;
        g.moveTo(dx,y+(i%2?1:-1)*spread);
        g.lineTo(dx+w/8,y+(i%2?-1:1)*spread);
      }
      g.stroke();
    }
    g.restore();
  }

  function paintFragments(g,a,x,y,origin,p) {
    const t=ease(p);
    g.font='600 13px system-ui,sans-serif';g.textAlign='center';
    for (const s of a.shards||[]) {
      const off=(s.rank-.5)*Math.min(120,a.rect.width);
      const spread=s.side*(12+24*s.rank)*Math.sin(Math.PI*t);
      const px=x+off+(origin.x-x-off)*t,py=y+(origin.y-y)*t+spread;
      g.save();g.translate(px,py);g.rotate(s.side*.22*Math.sin(Math.PI*t));
      g.globalAlpha=(1-t)*.95;g.fillText(s.text,0,0);g.restore();
    }
  }
  function paintMarks(g,a,x,y,p,heading) {
    const style=a.profile.style;
    const r=6+({shred:34,entangle:22,pierce:48,shear:42,crush:52,elastic:24,crystal:38,dissolve:32,sting:44}[style])*ease(p);
    const n=a.profile.count;
    g.lineWidth=1.8;
    for(let i=0;i<n;i++){
      const angle=heading+(i/n-.5)*Math.PI*1.7;
      const dx=Math.cos(angle),dy=Math.sin(angle);
      g.save();g.translate(x+dx*r,y+dy*r);g.rotate(angle);
      g.beginPath();
      switch(style){
        case 'crystal':
          g.moveTo(0,-7);g.lineTo(5,-1);g.lineTo(0,7);g.lineTo(-4,1);g.closePath();g.fill();break;
        case 'crush':
          g.moveTo(-6,-4);g.lineTo(5,-3);g.lineTo(8,4);g.lineTo(-2,6);g.closePath();g.fill();break;
        case 'dissolve':
          g.moveTo(-12,0);g.bezierCurveTo(-5,-11,5,11,12,0);g.stroke();break;
        case 'elastic':
          g.ellipse(0,0,4+p*8,2+p*3,0,0,Math.PI*2);g.stroke();break;
        case 'entangle':
          g.moveTo(-9,-4);g.quadraticCurveTo(0,10,9,-4);g.stroke();break;
        case 'shear':
          g.moveTo(-11,0);g.lineTo(-3,-4);g.lineTo(1,4);g.lineTo(9,0);g.stroke();break;
        case 'sting':
          g.moveTo(-12,-4);g.lineTo(0,0);g.lineTo(-12,4);g.stroke();break;
        case 'pierce':
          g.moveTo(-14,0);g.lineTo(5,0);g.stroke();break;
        default:
          g.moveTo(-7,-5);g.lineTo(4,5);g.moveTo(-3,-7);g.lineTo(8,3);g.stroke();
      }
      g.restore();
    }
  }
  function drawLock(g,rect,color) {
    g.save();g.strokeStyle=color;g.lineWidth=2;g.globalAlpha=.85;
    g.strokeRect(rect.left-4,rect.top-4,rect.width+8,rect.height+8);
    g.restore();
  }
  function draw(g,a,now,origin,heading) {
    if(!a?.rect||a.phase==='cancelled'||a.phase==='settled')return;
    const {left,top,width,height}=a.rect,x=left+width/2,y=top+height/2;
    g.save();g.strokeStyle=a.profile.color;g.fillStyle=a.profile.color;
    if(a.contactAt===null||a.reduced){
      g.lineWidth=2;g.globalAlpha=.85;
      g.strokeRect(left-4,top-4,width+8,height+8);
      if(a.reduced&&a.contactAt!==null){
        g.font='600 12px system-ui,sans-serif';g.fillText(a.kind==='wrap'?'Wrapped':'Collected',left,top-8);
      }
      g.restore();return;
    }
    const p=clamp((now-a.contactAt)/a.duration);
    g.globalAlpha=(1-p)*.95;
    paintMarks(g,a,x,y,p,heading);
    if(a.material && a.material.kind!=='text')paintMaterial(g,a,x,y,p);
    if(a.kind==='bite' && (!a.material || a.material.kind==='text'))paintFragments(g,a,x,y,origin,p);
    else if(a.kind==='wrap') {
      g.beginPath();
      for(let i=0;i<6;i++){
        const u=(i+.5)/6;
        g.moveTo(x-width/2-5,y-height/2+height*u);
        g.lineTo(x+width/2+5,y+height/2-height*u);
      }
      g.stroke();
    }
    g.restore();
  }
  root.SpiderEffects={profile,anchor,begin,progress,advance,fragments,materialKind,captureMaterial,drawLock,draw};
})(typeof self!=='undefined'?self:this);
