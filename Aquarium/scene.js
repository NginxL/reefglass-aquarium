'use strict';

const vertex='attribute vec2 position;varying vec2 uv;void main(){uv=vec2(.5+.5*position.x,.5-.5*position.y);gl_Position=vec4(position,0.,1.);}';
const fragment=`
precision highp float;
uniform sampler2D reef,flex;
uniform vec2 current,pixel;
uniform vec4 coralRect;
uniform float time;
uniform vec4 camera;
varying vec2 uv;
void main(){
  vec2 p=camera.xy+uv*camera.zw;
  float t=time;
  vec2 q=p;
  vec2 local=(p-coralRect.xy)/coralRect.zw;
  if(all(greaterThanEqual(local,vec2(0.))) && all(lessThanEqual(local,vec2(1.)))){
    vec4 bend=(texture2D(flex,local)*255.-128.)/112.;
    q+=pixel*(current.x*bend.rg+current.y*bend.ba);
  }
  float skin=1.-smoothstep(.0,.135,p.y);
  q+=skin*vec2(.0018*sin(p.y*71.+t*1.55),.0018*cos(p.x*56.+t*.88));
  vec3 c=texture2D(reef,clamp(q,0.,1.)).rgb;
  float luminance=dot(c,vec3(.25,.59,.16));
  float sand=smoothstep(.72,.95,p.y)*smoothstep(.24,.63,luminance);
  float net=sin(p.x*50.+p.y*28.+t*.47+2.*sin(p.y*31.-t*.36))+sin(p.x*35.-p.y*59.-t*.41);
  float glint=pow(max(0.,1.-abs(net)*.84),8.);
  c*=1.+sand*(glint*.24-.035);
  // Surface ripples focus light into broad, shifting patches on exposed reef.
  float exposure=smoothstep(.20,.65,p.y)*smoothstep(.16,.56,luminance);
  float swell=sin(22.*p.x+7.*p.y+.8*sin(9.*p.y)-t*.43);
  float crossing=sin(13.*p.x-11.*p.y+t*.31);
  c*=1.+exposure*(.042*swell+.019*crossing);
  // Moving shafts are strongest in the water column and dissipate with depth.
  float rayCoord=p.x+.32*p.y+.015*sin(t*.17+p.y*5.);
  float rays=pow(.5+.5*sin(rayCoord*27.-t*.19+1.15*sin(rayCoord*8.+t*.14)),7.);
  float fine=pow(.5+.5*sin(rayCoord*88.-t*.25),5.);
  float water=(1.-smoothstep(.13,.55,luminance))*(1.-smoothstep(.12,.76,p.y));
  c+=vec3(.026,.095,.102)*water*(rays+.16*fine)*(.71+.23*sin(t*.27));
  c*=.985+.020*sin(p.x*16.+p.y*15.+t*.56)*smoothstep(.2,.7,luminance);
  gl_FragColor=vec4(c,1.);
}`;
function reefShader(canvas,textureImage,field=makeCoralField()){
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,powerPreference:'low-power'});
  if(!gl)return null;
  function compile(type,src){
    const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));
  gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const pos=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  function texture(name,unit){
    gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.uniform1i(gl.getUniformLocation(program,name),unit);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
  }
  texture('reef',0);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,textureImage);
  texture('flex',1);
  const {x,y,width,height}=coralBounds;
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,field.bytes);
  const iw=textureImage.width,ih=textureImage.height;
  gl.uniform4f(gl.getUniformLocation(program,'coralRect'),x/iw,y/ih,width/iw,height/ih);
  gl.uniform2f(gl.getUniformLocation(program,'pixel'),1/iw,1/ih);
  const flow=gl.getUniformLocation(program,'current');
  const clock=gl.getUniformLocation(program,'time'), frame=gl.getUniformLocation(program,'camera');
  return (t,cam)=>{
    gl.viewport(0,0,canvas.width,canvas.height);gl.uniform1f(clock,t%20000);gl.uniform4fv(frame,cam);
    gl.uniform2fv(flow,coralCurrent(t));gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  };
}

// The software renderer only needs a small light map for these broad patches.
function canvasReefLight(photo){
  const map=document.createElement('canvas');map.width=128;map.height=72;
  const light=map.getContext('2d'),frame=light.createImageData(map.width,map.height);
  light.drawImage(photo,0,0,map.width,map.height);
  let surface;
  try{surface=light.getImageData(0,0,map.width,map.height).data;}
  catch(error){if(error.name!=='SecurityError')throw error;}
  const swellPhase=[],crossPhase=[];
  function smooth(lo,hi,value){
    const u=Math.max(0,Math.min(1,(value-lo)/(hi-lo)));return u*u*(3-2*u);
  }
  for(let i=0;i<map.width*map.height;i++){
    const x=(i%map.width+.5)/map.width,y=(Math.floor(i/map.width)+.5)/map.height;
    const k=i*4,luma=surface?(.25*surface[k]+.59*surface[k+1]+.16*surface[k+2])/255:1;
    frame.data[k+3]=255*smooth(.20,.65,y)*smooth(.16,.56,luma);
    swellPhase.push(22*x+7*y+.8*Math.sin(9*y));crossPhase.push(13*x-11*y);
  }
  let lastTime=-Infinity;
  return (t,ctx,x,y,w,h)=>{
    if(t<lastTime || t-lastTime>=1/20){
      for(let i=0;i<swellPhase.length;i++){
        const k=i*4,value=128+19*Math.sin(swellPhase[i]-t*.43)+9*Math.sin(crossPhase[i]+t*.31);
        frame.data[k]=frame.data[k+1]=frame.data[k+2]=value;
      }
      light.putImageData(frame,0,0);lastTime=t;
    }
    ctx.save();ctx.globalCompositeOperation='soft-light';ctx.drawImage(map,x,y,w,h);ctx.restore();
  };
}
// Cache an occupancy table so a fish can check an entire fin span in one lookup.
function reefGeometry(image){
  const map=document.createElement('canvas');map.width=418;map.height=235;
  const g=map.getContext('2d');g.drawImage(image,0,0,map.width,map.height);
  const pixels=g.getImageData(0,0,map.width,map.height).data;
  const stride=map.width+1,solid=new Uint32Array(stride*(map.height+1));
  for(let y=0;y<map.height;y++)for(let x=0;x<map.width;x++){
    const i=(y+1)*stride+x+1;
    solid[i]=(pixels[(y*map.width+x)*4+3]>60)+solid[i-1]+solid[i-stride]-solid[i-stride-1];
  }
  function coverage(x,y,rx,ry){
    const left=Math.max(0,Math.floor((x-rx)*map.width)),right=Math.min(map.width,Math.ceil((x+rx)*map.width));
    const top=Math.max(0,Math.floor((y-ry)*map.height)),bottom=Math.min(map.height,Math.ceil((y+ry)*map.height));
    if(right<=left || bottom<=top)return 0;
    return (solid[bottom*stride+right]-solid[top*stride+right]-solid[bottom*stride+left]+solid[top*stride+left])/((right-left)*(bottom-top));
  }
  return {clear:(x,y,rx,ry)=>coverage(x,y,rx,ry)===0,coverage};
}

// Cast onto two receiving surfaces in the same coordinates as the reef photo.
// Cache the soft silhouettes; the per-frame work is a few small image draws.
function reefShadows(wildlife,cover){
  const w=836,h=Math.round(w*cover.height/cover.width);
  function surface(){
    const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d');
  }
  const output=surface(),rock=surface(),sand=surface(),sandMask=surface(),shapes=new Map();
  const active=new Set();
  const layer=output.canvas;
  layer.className='reef-shadows';layer.setAttribute('aria-hidden','true');
  layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:47% 51%;pointer-events:none';
  wildlife.before(layer);
  // The cave has open water above a small patch of sand at its back.
  sandMask.beginPath();sandMask.moveTo(0,h);sandMask.lineTo(0,.72*h);sandMask.lineTo(.42*w,.72*h);
  sandMask.lineTo(.53*w,.82*h);sandMask.lineTo(.72*w,.82*h);sandMask.lineTo(w,.78*h);sandMask.lineTo(w,h);
  sandMask.fill();sandMask.globalCompositeOperation='destination-out';sandMask.drawImage(cover,0,0,w,h);
  function silhouette(type,im){
    if(shapes.has(type))return shapes.get(type);
    const n=64,src=document.createElement('canvas');src.width=src.height=n;
    const g=src.getContext('2d');g.drawImage(im,10,14,44,36);
    g.globalCompositeOperation='source-in';g.fillStyle='#071722';g.fillRect(0,0,n,n);
    function blur(radius){
      let input=src;
      for(const horizontal of [true,false]){
        const tile=document.createElement('canvas');tile.width=tile.height=n;
        const ctx=tile.getContext('2d');ctx.globalCompositeOperation='lighter';ctx.globalAlpha=1/(2*radius+1);
        for(let j=-radius;j<=radius;j++)ctx.drawImage(input,horizontal?j:0,horizontal?0:j);
        input=tile;
      }
      return input;
    }
    const pair=[blur(2),blur(7)];shapes.set(type,pair);return pair;
  }
  function cast(ctx,shape,x,y,length,girth,heading,slope,gap,alpha){
    active.add(ctx);
    const softness=Reef.clamp(gap/(.025+length*.36),0,1),c=Math.cos(heading),s=Math.sin(heading);
    const l=w*(length+gap*.29)*64/44,d=w*(girth+gap*.47)*64/36;
    ctx.save();ctx.translate((x-gap*.16)*w,y*h);
    ctx.transform(l*c,l*s*slope,-d*s,d*c*slope,0,0);
    for(let i=0;i<2;i++){
      ctx.globalAlpha=alpha*(i?softness:1-softness);
      if(ctx.globalAlpha>.003)ctx.drawImage(shape[i],-.5,-.5,1,1);
    }
    ctx.restore();
  }
  function draw(fish,inverts,art,t){
    if(active.size)output.clearRect(0,0,w,h);
    for(const g of active)g.clearRect(0,0,w,h);
    active.clear();
    for(const {f,p} of fish){
      const mode=species[f.type].swim,len=p.size*(mode.span??1);
      if((p.bed!==undefined && p.submerged>0) || mode.id==='moray')continue;
      const footprint=mode.id==='hitch'||f.type==='aeoliscus-strigatus'?len*.30:len;
      const girth=footprint*(f.type==='bothus-lunatus'?.63:mode.id==='pipe'?.09:.23);
      const age=Reef.clamp(.14+Math.max(0,t-f.born)*1.2,0,1);
      function receive(ctx,y,slope,opacity){
        const gap=Math.max(0,y-p.screenY);
        const range=.075+footprint*.82;
        const fade=Math.max(0,1-gap/range);
        if(fade<=0 || opacity<=0)return;
        cast(ctx,silhouette(f.type,art[f.type]),p.screenX,y,footprint,girth,p.yaw,slope,gap,age*opacity*fade*fade);
      }
      const sandY=(mode.site==='sand'?p.bed??p.supportY:undefined)??(1.015-.26*p.depth);
      receive(sand,sandY,.34,.46);
      if(p.depth<Reef.reefDepth && mode.site!=='sand'){
        const drop=.022+.36*(Reef.reefDepth-p.depth);
        const y=p.supportY??(p.screenY+drop);
        receive(rock,Math.max(p.screenY,y),.65,.35*Math.min(1,(Reef.reefDepth-p.depth)/.07));
      }
    }
    for(const f of inverts){
      const im=art[f.type];if(!im)continue;
      const p=Reef.floorPose(f,t),len=p.size;
      const shape=silhouette(f.type,im),opacity=.45*Reef.clamp(.14+t-f.born,0,1);
      // The masks partition the footprint as a grazer crosses a rock edge.
      for(const g of [sand,rock])
        cast(g,shape,p.x-.045*len,p.y,len*.89,len*.41,p.angle,g===sand?.34:.48,.002,opacity);
    }
    for(const g of active){
      g.globalCompositeOperation='destination-in';g.drawImage(g===rock?cover:sandMask.canvas,0,0,w,h);g.globalCompositeOperation='source-over';
      output.drawImage(g.canvas,0,0);
    }
  }
  return {draw,layer};
}
async function createScene(stage,state){
  const bg=document.getElementById('backdrop'),canvas=document.getElementById('wildlife'),ctx=canvas.getContext('2d');
  // Browsers restrict pixel reads from file URLs. Use the small, packaged
  // skin copies on that entry point so both 3D renderers can sample them.
  if(location.protocol==='file:' && !window.localFishSkins){
    await new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='Art/local-fish.js';
      script.onload=resolve;script.onerror=()=>reject(Error('Local fish textures could not be opened.'));
      document.head.appendChild(script);
    });
  }
  const loaded=await Promise.all(['lagoon','reef-cover','fish-faces','reef-faces','blenny-faces','lagoon-faces','catalog-faces',...Object.keys(animals).filter(key=>!animals[key].illustrated)].map(async key=>{
    const im=new Image();im.src=window.localFishSkins?.[key]||'Art/'+key+'.webp';await im.decode();return [key,im];
  }));
  const art=Object.fromEntries(loaded);
  const pendingArt=new Map();
  function loadArt(type){
    if(art[type])return Promise.resolve(art[type]);
    if(!pendingArt.has(type)){
      const image=new Image();image.src=window.localFishSkins?.[type]||'Art/'+type+'.webp';
      pendingArt.set(type,image.decode().then(()=>art[type]=image).finally(()=>pendingArt.delete(type)));
    }
    return pendingArt.get(type);
  }
  function loadResidents(){
    const reef=state.drift??state,residents=[...reef.fish,...reef.inverts];
    return Promise.all([...new Set(residents.map(f=>f.type))].map(loadArt));
  }
  await loadResidents();
  const reef=reefGeometry(art['reef-cover']),school=fishSchool(art),swim=Reef.swimmingSchool(reef.clear);
  const shadows=reefShadows(canvas,art['reef-cover']);
  const field=makeCoralField();
  const tile=document.createElement('canvas'),layer=tile.getContext('2d');
  tile.width=tile.height=1;
  let softwareCoral,softwareLight,shader,w,h,ww,wh,ox,oy,dpr,cam;
  function attachShader(){try{shader=reefShader(bg,art.lagoon,field);}catch{shader=null;}bg.dataset.renderer=shader?'WebGL':'Canvas 2D';}
  attachShader();
  bg.addEventListener('webglcontextlost',e=>{e.preventDefault();shader=null;});
  bg.addEventListener('webglcontextrestored',attachShader);
  const motes=Array.from({length:82},(_,i)=>({x:(.04+i*.618033)%1,y:(.11+i*.37619)%1,z:(i*.4127)%1})).sort((a,b)=>a.z-b.z);
  function resize(){
    w=stage.clientWidth;h=stage.clientHeight;dpr=Math.min(1.65,devicePixelRatio||1);
    const scale=Math.max(w/art.lagoon.width,h/art.lagoon.height);
    ww=art.lagoon.width*scale;wh=art.lagoon.height*scale;ox=(w-ww)*.47;oy=(h-wh)*.51;
    cam=[-ox/ww,-oy/wh,w/ww,h/wh];
    for(const c of [bg,canvas]){c.width=Math.max(1,Math.round(w*dpr));c.height=Math.max(1,Math.round(h*dpr));}
    draw();
  }
  function particle(m,t){
    const x=((m.x+t*(.0016+.0053*m.z))%1)*w;
    const y=(m.y+.008*Math.sin(t*.28+m.x*21)+.004*Math.cos(t*.18+m.z))*h;
    const r=.32+m.z*.94;ctx.fillStyle='rgba(191,230,222,'+(.10+m.z*.20)+')';
    ctx.beginPath();ctx.ellipse(x,y,r*(1+m.z*.25),r*.73,-.28,0,Math.PI*2);ctx.fill();
  }
  function fish(f,p,t,index){
    const screenY=p.screenY+(p.submerged??0),x=ox+p.screenX*ww,y=oy+screenY*wh;
    const size=p.size*ww,age=Math.max(0,t-f.born);
    ctx.save();
    ctx.translate(x,y);
    if(p.bed!==undefined){
      const lip=(p.bed-screenY)*wh;
      ctx.fillStyle='rgba(26,40,40,.29)';ctx.beginPath();
      ctx.ellipse((p.burrowX-p.screenX)*ww,lip,Math.max(1.5,size*.10),Math.max(.9,size*.025),-.08,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.rect(-size,-2*size,2*size,Math.max(0,2*size+lip));ctx.clip();
    }
    ctx.globalAlpha=(.99-p.depth*.048)*Math.min(1,.14+age*1.2);
    if(p.depth<=Reef.reefDepth){
      school.draw(ctx,index,size);
    }else{
      // Mask only this fish. Rock and coral keep their original moving light,
      // and closer fish can overlap the same edge without being cut out.
      const side=Math.min(Math.ceil(Math.max(w,h)*dpr*2),Math.ceil(size*dpr*fishTileSpan)+2);
      if(tile.width<side)tile.width=tile.height=Math.ceil(side/32)*32;
      // Fractional placement can sample just outside this crop. Clear the
      // whole reusable surface so a larger fish cannot bleed into its edges.
      layer.clearRect(0,0,tile.width,tile.height);
      layer.save();layer.translate(side/2,side/2);
      school.draw(layer,index,size*dpr);layer.restore();
      const matte=art['reef-cover'],sourceSide=side*matte.width/(ww*dpr);
      layer.globalCompositeOperation='destination-out';
      layer.drawImage(matte,p.screenX*matte.width-sourceSide/2,p.screenY*matte.height-sourceSide/2,
        sourceSide,sourceSide,0,0,side,side);
      layer.globalCompositeOperation='source-over';
      const span=side/dpr;
      ctx.drawImage(tile,0,0,side,side,-span/2,-span/2,span,span);
    }
    ctx.restore();
  }
  function draw(){
    const t=state.time;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.imageSmoothingQuality='high';ctx.clearRect(0,0,w,h);
    if(shader)shader(t,cam);
    else {
      ctx.drawImage(art.lagoon,ox,oy,ww,wh);
      if(softwareCoral===undefined){
        try{softwareCoral=canvasCoral(art.lagoon,field);}
        catch(error){
          if(error.name!=='SecurityError')throw error;
          softwareCoral=null; // A browser opened directly on local files may deny pixel reads.
        }
      }
      softwareCoral?.(t,ctx,ox,oy,ww,wh);
      softwareLight??=canvasReefLight(art.lagoon);
      softwareLight(t,ctx,ox,oy,ww,wh);
    }
    const residents=state.drift??state;
    const fishByDepth=swim(residents.fish,t).filter(({f})=>art[f.type]).sort((a,b)=>b.p.depth-a.p.depth);
    for(const item of fishByDepth){
      const p=item.p,under=Reef.clamp((p.depth-.22)/.40,0,1);
      if(under){
        const canopy=reef.coverage(p.screenX+.018,p.screenY-.083,.032,.051);
        item.p={...p,shade:p.shade*(1-.34*canopy*under)};
      }
    }
    shadows.draw(fishByDepth,residents.inverts,art,t);
    if(!shader)ctx.drawImage(shadows.layer,ox,oy,ww,wh);
    for(const resident of residents.inverts){
      const p=Reef.floorPose(resident,t),im=art[resident.type],motion=invertebrates[resident.type].motion;
      if(!im)continue;
      const width=ww*p.size,height=width*im.height/im.width;
      ctx.save();ctx.translate(ox+p.x*ww,oy+p.y*wh);ctx.rotate(p.angle);
      ctx.globalAlpha=Math.min(.96,.14+Math.max(0,t-resident.born));
      if(motion==='anemone' || motion==='worm'){
        // Bend the crown with the current while the foot stays on its patch.
        ctx.transform(1,0,.045*Math.sin(p.phase),1+.012*Math.cos(p.phase),0,0);
      }else if(motion==='clam'){
        ctx.scale(1,1+.012*Math.sin(.54*p.phase));
      }
      if(motion==='shrimp'||motion==='scuttle'){
        // Antennae and legs move around a stable body. Short strips keep the
        // delicate appendages attached while shifting their tips a few pixels.
        const strips=14;
        for(let k=0;k<strips;k++){
          const u=k/strips,flex=motion==='shrimp'?Math.max(0,.46-u)+Math.max(0,u-.65):Math.max(0,u-.59);
          const shift=width*.033*flex*Math.sin(p.phase+u*4);
          const y=im.height*u,next=im.height*(k+1)/strips;
          ctx.drawImage(im,0,y,im.width,next-y,-width/2+shift,height*(u-1),width,height/strips+.20);
        }
      }else ctx.drawImage(im,-width/2,-height,width,height);
      ctx.restore();
    }
    school.prepare(fishByDepth,t,ww*dpr);
    let mote=0;
    fishByDepth.forEach(({f,p},i)=>{
      while(mote<motes.length && motes[mote].z<1-p.depth)particle(motes[mote++],t);
      fish(f,p,t,i);
    });
    while(mote<motes.length)particle(motes[mote++],t);
  }
  new ResizeObserver(resize).observe(stage);resize();
  return {draw,loadArt,loadResidents,youngPortrait:school.youngPortrait};
}
