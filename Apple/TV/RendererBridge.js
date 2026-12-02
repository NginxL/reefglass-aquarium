// The tank, routes, contour meshes and growth come from the desktop aquarium.
// Native callbacks supply decoded artwork and send the same geometry to Metal.
const tvReefRenderer=(()=>{
  const models=new Map(),clamp=Reef.clamp;
  let school,coverage;
  function start(pixels,w,h){
    models.clear();
    const stride=w+1,sum=new Uint32Array((w+1)*(h+1));
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y+1)*stride+x+1;
      sum[i]=(pixels[4*(y*w+x)+3]>60)+sum[i-1]+sum[i-stride]-sum[i-stride-1];
    }
    coverage=(x,y,rx,ry)=>{
      const l=Math.max(0,Math.floor((x-rx)*w)),r=Math.min(w,Math.ceil((x+rx)*w));
      const a=Math.max(0,Math.floor((y-ry)*h)),b=Math.min(h,Math.ceil((y+ry)*h));
      return l<r&&a<b?(sum[b*stride+r]-sum[a*stride+r]-sum[b*stride+l]+sum[a*stride+l])/((r-l)*(b-a)):0;
    };
    school=Reef.swimmingSchool((x,y,rx,ry)=>coverage(x,y,rx,ry)===0);
    return makeCoralField().bytes;
  }
  function load(type){
    if(models.has(type))return models.get(type);
    const side=tvSkinSize(type),catalog=!!species[type].illustrated;
    const face=catalog?tvSkinSize('catalog-faces'):{width:1536,height:2560};
    const mesh=fishMesh(type,side,face,null,(_,w,h)=>tvContour(type,w,h),skin=>skin);
    const packed=new Float32Array(mesh.vertices.length*20);
    mesh.vertices.forEach((v,i)=>{
      packed.set([v.u,v.v,v.fu,v.fv,v.joint,v.mix,v.y,v.z,v.fan,v.coil??0,v.ribbon??0,+!!v.median,
        v.nx,v.ny,v.nz,v.shade,v.head,0,0,0],20*i);
    });
    tvRegisterMesh(type,packed,mesh.indices,catalog);
    const model={swim:mesh.swim,upright:mesh.upright,contoured:mesh.contoured};
    models.set(type,model);
    return model;
  }
  function frame(){
    const t=tvTank.time,residents=tvTank.drift??tvTank;
    const present=new Set(residents.fish.map(f=>f.type));
    for(const k of models.keys())if(!present.has(k))models.delete(k);
    const fish=school(residents.fish,t).sort((a,b)=>b.p.depth-a.p.depth);
    const shadows=[],inverts=[],swimmers=[];
    function shadow(type,x,y,len,girth,angle,slope,gap,alpha,surface){
      if(alpha>.003)shadows.push({type,data:new Float32Array([x-gap*.16,y,len+gap*.29,girth+gap*.47,
        angle,slope,clamp(gap/(.025+len*.36),0,1),alpha,surface,0,0,0])});
    }
    for(const {f,p} of fish){
      const mesh=load(f.type),mode=mesh.swim,age=clamp(.14+Math.max(0,t-f.born)*1.2,0,1);
      const shade=p.shade*(1-.34*coverage(p.screenX+.018,p.screenY-.083,.032,.051)*clamp((p.depth-.22)/.40,0,1));
      poseSpine(mesh,p,t);
      const g=Reef.growth(f,t),front=clamp((Math.sin(p.yaw)-.62)/.35,0,1);
      const gait=mode.gait,finPhase=p.finPhase,amp=.3+p.finPower*(gait==='paddle'?1.25:.95);
      const left=finPhase+.30*p.bend,right=finPhase+.28-.30*p.bend;
      const data=new Float32Array(32+132+36);
      data.set([p.screenX,p.screenY+(p.submerged??0),p.size,p.depth,
        Math.cos(p.yaw),Math.sin(p.yaw),Math.cos(p.pitch),Math.sin(p.pitch),
        Math.cos(p.bank),Math.sin(p.bank),mode.span??1,shade,
        Math.sin(left)*amp*(1-.32*p.bend),Math.sin(right)*amp*(1+.32*p.bend),
        Math.cos(left)*amp*(1-.32*p.bend),Math.cos(right)*amp*(1+.32*p.bend),
        gait==='anchored'?.042*Math.sin(t*.67+p.phase*.12):0,front,+(!!mesh.contoured),+(!!mode.spine),
        1-g*g*(3-2*g),(.99-p.depth*.048)*age,p.bed??2,+(gait==='ripple'||gait==='dorsal'),
        +juvenileTypes.has(f.type),+({ 'kole-tang':1,lemonpeel:2,'purple-tang':3,cardinal:4 }[f.type]??0),Reef.reefDepth,0]);
      data.set(mesh.spine,32);data.set(mesh.ripples,164);
      swimmers.push({type:f.type,data});
      const footprint=p.size*(mode.span??1)*(mode.id==='hitch'||f.type==='aeoliscus-strigatus'?.30:1);
      const girth=footprint*(f.type==='bothus-lunatus'?.63:mode.id==='pipe'?.09:.23);
      function receive(y,slope,opacity,surface){
        const gap=Math.max(0,y-p.screenY),fade=Math.max(0,1-gap/(.075+footprint*.82));
        shadow(f.type,p.screenX,y,footprint,girth,p.yaw,slope,gap,age*opacity*fade*fade,surface);
      }
      if(!(p.bed!==undefined&&p.submerged>0)&&mode.id!=='moray'){
        receive((mode.site==='sand'?p.bed??p.supportY:undefined)??(1.015-.26*p.depth),.34,.46,0);
        if(p.depth<Reef.reefDepth&&mode.site!=='sand'){
          const y=p.supportY??(p.screenY+.022+.36*(Reef.reefDepth-p.depth));
          receive(Math.max(y,p.screenY),.65,.35*Math.min(1,(Reef.reefDepth-p.depth)/.07),1);
        }
      }
    }
    for(const f of residents.inverts){
      const p=Reef.floorPose(f,t),motion=invertebrates[f.type].motion;
      const alpha=Math.min(.96,.14+Math.max(0,t-f.born));
      inverts.push({type:f.type,data:new Float32Array([p.x,p.y,p.size,p.angle,p.phase,alpha,
        ({anemone:1,worm:1,clam:2,shrimp:3,scuttle:3})[motion]??0,0])});
      for(const s of [0,1])shadow(f.type,p.x-.045*p.size,p.y,p.size*.89,p.size*.41,p.angle,s?.48:.34,.002,alpha*.45,s);
    }
    return {flow:coralCurrent(t),time:t%20000,shadows,inverts,swimmers};
  }
  return {start,frame};
})();
