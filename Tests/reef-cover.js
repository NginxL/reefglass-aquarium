// Runs inside the isolated native test window, against the bundled artwork.
async function verifyShadows(){
  const host=document.createElement('div'),field=document.createElement('canvas');
  host.append(field);
  const cover=await scene.loadArt('reef-cover'),shadows=reefShadows(field,cover),art={};
  for(const type of ['watchman','flame-hawkfish','trochus'])art[type]=await scene.loadArt(type);
  const c=shadows.layer,ctx=c.getContext('2d');
  function measure(type,x,y,ground,depth,yaw){
    const f={type,seed:.32,born:-120},p={...Reef.pose(f,10),size:.09,screenX:x,screenY:y,supportY:ground,depth,yaw};
    shadows.draw([{f,p}],[],art,10);
    const a=ctx.getImageData(0,0,c.width,c.height).data;
    let total=0,max=0,lo=c.width,hi=0;
    for(let i=3;i<a.length;i+=4){
      total+=a[i];max=Math.max(max,a[i]);
      if(a[i]>4){const col=(i>>2)%c.width;lo=Math.min(lo,col);hi=Math.max(hi,col);}
    }
    return {total,max,width:hi-lo};
  }
  const contact=measure('watchman',.46,.93,.94,.16,0),raised=measure('watchman',.46,.855,.94,.16,0);
  const end=measure('watchman',.46,.93,.94,.16,Math.PI/2);
  if(!(contact.max>45 && contact.total>raised.total && contact.max>raised.max*2 && end.width<contact.width*.7))
    throw Error('Sand shadow failed to respond to height and heading '+JSON.stringify({contact,raised,end}));
  const ledge=measure('flame-hawkfish',.44,.54,.55,.18,0);
  if(ledge.max<30 || measure('flame-hawkfish',.44,.54,.55,.72,0).total ||
    measure('flame-hawkfish',.14,.15,.16,.16,0).total)throw Error('Shadow crossed open water or lit the wrong face of the rock');
  for(const site of [2,8]){
    shadows.draw([],[{type:'trochus',site,seed:.32,born:-120}],art,10);
    const contact=ctx.getImageData(0,0,c.width,c.height).data;
    if(!contact.some((v,i)=>i%4===3 && v>20))throw Error('Missing snail contact shadow at site '+site);
  }
  shadows.draw([],[],art,10);
  if(ctx.getImageData(0,0,c.width,c.height).data.some(Boolean))throw Error('Shadow remained after removing the animal');
  return true;
}

async function verifyReefCover(){
  const matte=new Image();
  matte.src='Art/reef-cover.webp';
  await matte.decode();
  const map=document.createElement('canvas');
  map.width=418;map.height=235;
  const g=map.getContext('2d');
  g.drawImage(matte,0,0,map.width,map.height);
  const rgba=g.getImageData(0,0,map.width,map.height).data;
  // A summed area table lets us check the whole fish footprint at each crossing.
  const stride=map.width+1,solid=new Uint32Array(stride*(map.height+1));
  for(let y=0;y<map.height;y++)for(let x=0;x<map.width;x++){
    const i=(y+1)*stride+x+1;
    solid[i]=(rgba[(y*map.width+x)*4+3]>90)+solid[i-1]+solid[i-stride]-solid[i-stride-1];
  }
  const modeled=Object.keys(species).filter(type=>!species[type].illustrated);
  for(const type of modeled)for(let i=0;i<24;i++){
    const fish={type,seed:i/24,born:-120};
    for(let t=0;t<300;t+=.125){
      const p=Reef.pose(fish,t),side=Math.abs(Math.cos(p.yaw)),end=Math.abs(Math.sin(p.yaw));
      const bodyLength=p.size*(1+.74*(p.depth-.43));
      const halfDepth=bodyLength*(.52*end+.16*side)/.31;
      if(Math.abs(p.depth-Reef.reefDepth)>halfDepth+.015)continue;
      const rx=p.size*(.52*side+.14*end),ry=p.size*.63;
      const x0=Math.floor((p.screenX-rx)*map.width),x1=Math.ceil((p.screenX+rx)*map.width);
      const y0=Math.floor((p.screenY-ry)*map.height),y1=Math.ceil((p.screenY+ry)*map.height);
      const overlap=solid[y1*stride+x1]-solid[y1*stride+x0]-solid[y0*stride+x1]+solid[y0*stride+x0];
      if(overlap)throw Error(type+' overlaps solid reef while crossing at '+t);
    }
  }

  // Compare real rendered frames at identical times with and without one fish.
  // Each triplet is a visible approach, a retreat behind cover, and an emergence.
  const passes=['blue-tang','yellow-tang','gramma','flame','orchid','six-line'];
  const oldTime=state.time,oldFish=state.fish,oldInverts=state.inverts,canvas=$('wildlife'),ctx=canvas.getContext('2d');
  const scale=Math.max(canvas.clientWidth/matte.width,canvas.clientHeight/matte.height);
  const ww=matte.width*scale,wh=matte.height*scale,dpr=Math.min(1.65,devicePixelRatio||1);
  function visiblePixels(f,t){
    const p=Reef.pose(f,t);
    const x=((canvas.clientWidth-ww)*.47+p.screenX*ww)*dpr;
    const y=((canvas.clientHeight-wh)*.51+p.screenY*wh)*dpr;
    const radius=Math.ceil(p.size*ww*dpr*.65);
    const sample=()=>ctx.getImageData(Math.floor(x-radius),Math.floor(y-radius),radius*2,radius*2).data;
    state.time=t;state.fish=[];scene.draw();const empty=sample();
    state.fish=[f];scene.draw();const full=sample();
    let count=0;
    for(let i=0;i<full.length;i+=4)if(Math.abs(full[i+3]-empty[i+3])>35)count++;
    return count;
  }
  try{
    // Prime the reusable reef mask with a large tang. The border around a
    // smaller fish must still match the same frame of water pixel for pixel.
    const large={type:'blue-tang',seed:.48,born:-120};
    state.inverts=[];
    for(const type of ['flame','gramma','ocellaris'])for(const t of [19,25,34]){
      const f={type,seed:.48,born:-120},p=Reef.pose(f,t);
      const x=((canvas.clientWidth-ww)*.47+p.screenX*ww)*dpr,y=((canvas.clientHeight-wh)*.51+p.screenY*wh)*dpr;
      const width=p.size*ww*dpr*fishTileSpan,span=Math.ceil(width)+7;
      const left=Math.floor(x-width/2)-3,top=Math.floor(y-width/2)-3;
      const sample=()=>ctx.getImageData(left,top,span,span).data;
      state.fish=[];state.time=t;scene.draw();const water=sample();
      state.fish=[large];state.time=28;scene.draw();
      state.fish=[f];state.time=t;scene.draw();const full=sample();
      for(let j=0;j<span;j++)for(let i=0;i<span;i++){
        if(Math.max(Math.abs(left+i+.5-x),Math.abs(top+j+.5-y))<width*.475)continue;
        const a=(j*span+i)*4+3;
        if(full[a]!==water[a])throw Error(type+' changed a pixel outside its silhouette at '+t);
      }
    }
    for(const type of passes){
      const fish=Reef.fresh().fish.find(f=>f.type===type)??{type,seed:.28,born:-120};
      let before=0,hidden=false,emerged=false;
      for(let t=0;t<200;t+=1.5){
        const p=Reef.pose(fish,t);if(p.screenX<.14 || p.screenX>.83)continue;
        const count=visiblePixels(fish,t);
        if(!hidden && before>60 && p.depth>Reef.reefDepth && count<before*.08)hidden=true;
        if(p.depth<Reef.reefDepth && count>60){
          if(hidden){emerged=true;break;}
          before=Math.max(before,count);
        }
      }
      if(!emerged)throw Error(type+' did not emerge from a verified reef passage');
    }
    for(const type of modeled){
      const f={type,seed:.38,born:-120,stage:'mature'};
      let t=0;
      for(;t<120;t+=.5){
        const p=Reef.pose(f,t);
        if(p.depth<.32 && Math.abs(Math.cos(p.yaw))>.85 && p.screenX>.19 && p.screenX<.80)break;
      }
      const adult=visiblePixels(f,t),young=visiblePixels({...f,stage:'young'},t);
      if(adult<30 || young/adult<.15 || young/adult>.40)throw Error(type+' stage pixels '+[adult,young]);
    }
    // Decode every sprite at least once, including less common catalog residents.
    for(const type of Object.keys(animals)){
      const image=await scene.loadArt(type);
      if(!image.naturalWidth || !image.naturalHeight)throw Error('Missing portrait for '+type);
    }
    state.fish=[];state.time=40;
    const shape=document.createElement('canvas'),brush=shape.getContext('2d',{willReadFrequently:true});
    for(const type of Object.keys(invertebrates)){
      const f={type,seed:.5,born:-120,site:3},p=Reef.floorPose(f,state.time);
      const x=((canvas.clientWidth-ww)*.47+p.x*ww)*dpr;
      const y=((canvas.clientHeight-wh)*.51+p.y*wh)*dpr,im=await scene.loadArt(type);
      const w=p.size*ww*dpr,h=w*im.height/im.width,r=Math.ceil(Math.hypot(w*.6,h)*1.1)+4;
      const left=Math.floor(x)-r,top=Math.floor(y)-r,n=2*r;
      const sample=()=>new Uint32Array(ctx.getImageData(left,top,n,n).data.buffer);
      state.inverts=[];scene.draw();const empty=sample();
      state.inverts=[f];scene.draw();const full=sample();
      // Include the contact shadow and allow for the strips that animate legs
      // and antennae. Beyond that silhouette the water must match exactly.
      shape.width=im.width;shape.height=im.height;brush.drawImage(im,0,0);
      const mask=brush.getImageData(0,0,im.width,im.height).data,stride=im.width+1;
      const coverage=new Uint32Array(stride*(im.height+1));
      for(let row=0;row<im.height;row++)for(let col=0;col<im.width;col++){
        const a=(row+1)*stride+col+1;
        coverage[a]=+(mask[(row*im.width+col)*4+3]>0)+coverage[a-1]+coverage[a-stride]-coverage[a-stride-1];
      }
      const margin=.04*w+.048*h+3,c=Math.cos(p.angle),sn=Math.sin(p.angle),unit=im.width/w;
      const bound=(v,max)=>Math.max(0,Math.min(max,v));
      let drawn=0;
      for(let k=0;k<full.length;k++)if(full[k]!==empty[k]){
        if(Math.abs((full[k]>>>24)-(empty[k]>>>24))>64)drawn++;
        const dx=left+k%n+.5-x,dy=top+Math.floor(k/n)+.5-y;
        const u=dx*c+dy*sn,v=dy*c-dx*sn;
        if((u/(w*.32+3))**2+(v/(h*.077+3))**2<1)continue;
        const col=(u+w/2)*unit,row=(v+h)*unit,pad=margin*unit;
        const l=bound(Math.floor(col-pad),im.width),rr=bound(Math.ceil(col+pad),im.width);
        const a=bound(Math.floor(row-pad),im.height)*stride,b=bound(Math.ceil(row+pad),im.height)*stride;
        if(coverage[b+rr]-coverage[b+l]-coverage[a+rr]+coverage[a+l]===0)throw Error(type+' drew beyond its outline');
      }
      if(drawn<(invertebrates[type].cm<3?1:15))throw Error(type+' is missing from its grazing patch');
      state.inverts=[];scene.draw();const gone=sample();
      if(!gone.every((pixel,k)=>pixel===empty[k]))throw Error(type+' left a mark after removal');
    }
  }finally{state.fish=oldFish;state.inverts=oldInverts;state.time=oldTime;scene.draw();}
  return true;
}

// Hold the pose and lighting fixed to measure the pigment blend independently
// of perspective and growth. Exercise the same school used by the live scene.
async function verifyFishColors(){
  const types=['kole-tang','lemonpeel','purple-tang','cardinal','blue-tang'];
  const art={};
  await Promise.all([...types,'fish-faces','reef-faces','blenny-faces','lagoon-faces'].map(async type=>{
    const im=new Image();im.src='Art/'+type+'.webp';await im.decode();art[type]=im;
  }));
  const proof=document.createElement('canvas');proof.width=960;proof.height=650;
  const sheet=proof.getContext('2d');sheet.fillStyle='#10252d';sheet.fillRect(0,0,960,650);
  sheet.font='600 17px system-ui';sheet.fillStyle='#dce9e4';sheet.textAlign='center';
  ['Young · 0 h','Growing · 6 h','Mature · 12 h'].forEach((label,i)=>sheet.fillText(label,295+260*i,32));
  const sample=document.createElement('canvas');sample.width=sample.height=240;
  const ctx=sample.getContext('2d',{willReadFrequently:true});
  for(const software of [false,true]){
    const original=HTMLCanvasElement.prototype.getContext;
    if(software)HTMLCanvasElement.prototype.getContext=function(kind,...args){
      return kind==='webgl'?null:original.call(this,kind,...args);
    };
    let school;
    try{school=fishSchool(art);}finally{HTMLCanvasElement.prototype.getContext=original;}
    if(school.renderer!==(software?'Canvas 2D':'WebGL'))throw Error('Unexpected fish renderer: '+school.renderer);
    for(const [n,type] of types.entries()){
      for(const yaw of type==='kole-tang'?[0,Math.PI/2]:[0]){
        const views=[];
        for(const [j,age] of [0,.5,1].entries()){
          const t=Reef.growthSeconds,f={type,seed:.42,born:0,stage:'young',growthStart:t*(1-age)};
          const pose={yaw,pitch:0,bank:0,bend:0,phase:0,stroke:0,shade:1};
          school.prepare([{f,p:pose}],t,1600);
          ctx.clearRect(0,0,240,240);ctx.save();ctx.translate(120,120);school.draw(ctx,0,196);ctx.restore();
          views.push(ctx.getImageData(0,0,240,240).data);
          if(!software && yaw===0 && n<4){
            const centerY=105+145*n,size=196*Reef.currentLength(f,t)/species[type].cm;
            sheet.save();sheet.translate(295+j*260,centerY);school.draw(sheet,0,size);sheet.restore();
            if(j===0){
              sheet.font='14px system-ui';sheet.textAlign='left';sheet.fillStyle='#c6d9d6';
              sheet.fillText(species[type].name,20,centerY);
              sheet.font='12px system-ui';sheet.fillStyle='#a4bdbb';
              sheet.fillText(Reef.lengthCm(type,'young')+' → '+species[type].cm+' cm',20,centerY+20);
            }
          }
        }
        const [young,mid,adult]=views;
        let changed=0,error=0,total=0;
        for(let i=0;i<adult.length;i+=4){
          if(adult[i+3]<220)continue;
          for(let c=0;c<3;c++){
            const delta=Math.abs(young[i+c]-adult[i+c]);
            if(delta<8)continue;
            changed++;total+=delta;error+=Math.abs(mid[i+c]-(young[i+c]+adult[i+c])/2);
          }
        }
        if(type==='blue-tang'?changed!==0:changed<12 || error/total>.09)
          throw Error([type,software?'CPU':'GPU',yaw,'changed channels',changed,'blend error',error/total].join(' '));
      }
    }
  }
  sheet.font='12px system-ui';sheet.fillStyle='#a4bdbb';sheet.textAlign='left';
  sheet.fillText('Each species is magnified separately to show its markings.',20,633);
  return proof.toDataURL('image/png').split(',')[1];
}
