'use strict';

// Profiles fitted to the original photographs. Each station gives longitudinal
// position, upper/lower body outlines, and half-width in units of fish length.
// The median fins keep their photographed silhouettes outside this solid body.
const fishShapes={
  ocellaris:{
    rings:[[.19,.52,.60,.006],[.25,.43,.66,.028],[.35,.25,.75,.062],[.52,.19,.80,.102],[.68,.18,.80,.123],[.79,.22,.77,.115],[.89,.32,.69,.084],[.96,.42,.61,.047],[.984,.47,.56,.016],[.990,.507,.53,.001]],
    fin:[.725,.60,.586,.64,.093],eye:[.895,.445],face:[257,88,85,259,417]},
  'blue-tang':{
    rings:[[.18,.55,.60,.006],[.23,.47,.66,.023],[.32,.34,.75,.047],[.48,.21,.83,.074],[.65,.17,.86,.084],[.78,.21,.84,.081],[.87,.31,.79,.069],[.95,.44,.72,.045],[.984,.55,.65,.019],[.99,.594,.62,.001]],
    fin:[.744,.61,.653,.62,.074],eye:[.867,.414],face:[765,91,75,244,466]},
  'yellow-tang':{
    rings:[[.135,.52,.56,.004],[.21,.48,.59,.015],[.31,.36,.68,.043],[.45,.245,.77,.063],[.61,.23,.79,.073],[.74,.27,.75,.073],[.835,.38,.715,.061],[.885,.53,.695,.038],[.945,.62,.689,.023],[.977,.646,.679,.011],[.985,.655,.671,.001]],
    fin:[.70,.60,.555,.655,.072],eye:[.797,.452],face:[1278,85,106,241,452]},
  gramma:{
    rings:[[.135,.54,.59,.005],[.205,.46,.63,.019],[.32,.35,.73,.048],[.49,.25,.75,.077],[.65,.21,.73,.092],[.79,.253,.70,.081],[.90,.34,.64,.064],[.968,.44,.57,.034],[.986,.48,.53,.012],[.99,.497,.518,.001]],
    fin:[.73,.57,.565,.606,.081],eye:[.899,.423],face:[255,76,625,793,925]},
  cardinal:{
    rings:[[.25,.507,.525,.004],[.37,.48,.55,.013],[.48,.419,.608,.038],[.59,.345,.68,.068],[.69,.326,.683,.081],[.79,.36,.673,.087],[.87,.410,.635,.074],[.937,.47,.604,.044],[.97,.508,.563,.020],[.983,.529,.549,.001]],
    fin:[.767,.57,.635,.61,.075],eye:[.882,.501],face:[752,74,665,784,901]},
  flame:{
    rings:[[.15,.46,.55,.004],[.235,.39,.61,.025],[.33,.25,.70,.052],[.47,.17,.77,.081],[.62,.13,.78,.104],[.755,.19,.75,.103],[.855,.283,.70,.084],[.943,.387,.632,.052],[.981,.473,.578,.022],[.988,.511,.552,.004]],
    fin:[.74,.57,.556,.609,.088],eye:[.88,.435],face:[1264,83,632,787,927]}
};
// Allow for the diagonal reach of a lookdown or bannerfish pennant in a bank.
const fishTileSpan=1.40;
// Registered pigment maps keep the silhouette, scales and eyes in place as a
// fish changes colour. Only the four species with documented changes use one.
const juvenileTypes=new Set(['kole-tang','lemonpeel','purple-tang','cardinal']);
function juvenileSkin(type,image,front=false){
  const w=image.width,h=image.height,tile=document.createElement('canvas');
  tile.width=w;tile.height=h;
  const ctx=tile.getContext('2d');ctx.drawImage(image,0,0);
  const pixels=ctx.getImageData(0,0,w,h),data=pixels.data;
  const source=type==='cardinal'?data.slice():null;
  const clip=x=>Math.min(1,Math.max(0,x));
  for(let row=0;row<h;row++)for(let col=0;col<w;col++){
    const i=4*(row*w+col);if(!data[i+3])continue;
    const x=(col+.5)/w,y=(row+.5)/h,r=data[i],g=data[i+1],b=data[i+2];
    if(type==='kole-tang'){
      // Preserve the actual pupil and mouth shadows through the golden phase.
      const eye=front?Math.hypot((Math.abs(x-.50)-.30)/.064,(y-.49)/.092):
        Math.hypot((x-.847)/.032,(y-.35)/.075);
      const pupil=clip((1.18-eye)*5)*clip((90-Math.max(r,g)) / 55);
      const mouth=front?clip(1-Math.hypot((x-.5)/.16,(y-.86)/.075)):
        clip(1-Math.hypot((x-.96)/.07,(y-.66)/.08));
      const light=clip((.35*r+.50*g+.15*b)/195);
      const relief=clip(.45+.60*light+.11*Math.sin(Math.PI*y)-.12*y);
      const keep=Math.max(pupil,mouth*clip((72-r)/62));
      data[i]=r*keep+(1-keep)*(104+157*relief);
      data[i+1]=g*keep+(1-keep)*(48+197*relief);
      data[i+2]=b*keep+(1-keep)*(3+40*relief*relief);
    }else if(type==='lemonpeel'){
      const d=Math.hypot(x-.472,(y-.43)*h/w*1.07);
      const mark=clip((.081-d)/.005),rim=clip((d-.062)/.004);
      const light=.55+.45*g/255;
      data[i]=r*(1-mark)+mark*(11+20*rim)*light;
      data[i+1]=g*(1-mark)+mark*(16+162*rim)*light;
      data[i+2]=b*(1-mark)+mark*(28+216*rim)*light;
    }else if(type==='purple-tang'){
      const flank=clip((1-((x-.49)/.32)**2-((y-.49)/.34)**2)*5);
      const phase=(y+.48*(x-.58)**2+.011*Math.sin(9*x+2*y))*Math.PI*24;
      const stripe=clip((Math.cos(phase)-.28)*1.8)*flank*clip((b-r)/28);
      data[i]=r*(1-.25*stripe);data[i+1]=g*(1-.43*stripe);data[i+2]=b*(1-.58*stripe);
    }else{
      // The body spots between the Banggai's dark bars fill in later. Remove
      // isolated highlights locally while keeping the silver flank and fin beads.
      const flank=clip((1-((x-.65)/.20)**2-((y-.50)/.18)**2)*6);
      if(!flank)continue;
      const dx=Math.max(1,Math.round(w*.008)),dy=Math.max(1,Math.round(h*.01));
      const neighbors=[i-4*dx,i+4*dx,i-4*w*dy,i+4*w*dy];
      for(let c=0;c<3;c++){
        const nearby=neighbors.map(j=>source[j+c]).sort((a,b)=>a-b);
        data[i+c]-=flank*.88*Math.max(0,source[i+c]-nearby[1]-6);
      }
    }
  }
  ctx.putImageData(pixels,0,0);return tile;
}
function litTile(source){
  const tile=document.createElement('canvas');tile.width=source.width;tile.height=source.height;
  const g=tile.getContext('2d');g.drawImage(source,0,0);
  g.globalCompositeOperation='source-atop';
  const tint=g.createLinearGradient(0,0,0,tile.height);
  tint.addColorStop(0,'rgba(133,220,231,.12)');tint.addColorStop(.5,'rgba(10,52,76,.07)');tint.addColorStop(1,'rgba(5,33,57,.27)');
  g.fillStyle=tint;g.fillRect(0,0,tile.width,tile.height);return tile;
}
// Fit two rounded flanks to the alpha contour. Distance to open water also
// separates the coils of an eel and keeps fin rays and pennants thin.
function contourPixels(image,w,h){
  const mask=document.createElement('canvas');mask.width=w+2;mask.height=h+2;
  const ctx=mask.getContext('2d');ctx.drawImage(image,1,1,w,h);
  return ctx.getImageData(0,0,w+2,h+2).data;
}
function catalogMesh(type,image,faceArt,contour=contourPixels,tint=litTile){
  const longest=Math.max(image.width,image.height),sx=image.width/longest,sy=image.height/longest;
  const w=Math.max(4,Math.round(sx*112)),h=Math.max(4,Math.round(sy*112));
  const stride=w+2,alpha=contour(image,w,h);
  const distance=new Float32Array(stride*(h+2));
  for(let i=0;i<distance.length;i++)distance[i]=alpha[4*i+3]>105?200:0;
  // Two passes approximate Euclidean distance including the padded boundary.
  for(const dir of [1,-1]){
    for(let y=dir>0?1:h;y>=1 && y<=h;y+=dir)for(let x=dir>0?1:w;x>=1 && x<=w;x+=dir){
      const i=y*stride+x,prev=i-dir*stride;
      distance[i]=Math.min(distance[i],1+distance[i-dir],1+distance[prev],
        Math.SQRT2+distance[prev-dir],Math.SQRT2+distance[prev+dir]);
    }
  }
  const {name,latin,swim}=species[type];
  const eel=/eel\b|moray/i.test(name),pipe=/pipefish|seahorse|shrimpfish/i.test(name);
  const lion=/^(Pterois|Dendrochirus) /.test(latin);
  const seahorse=latin.startsWith('Hippocampus ');
  const round=/puffer|toby|boxfish|cowfish|frogfish|grouper|toadfish|angler/i.test(name);
  const flat=/^Bothus /.test(latin);
  const depthFactor=flat?.24:eel||pipe?.94:round?.85:.53;
  const radius=Math.min(eel?.085:pipe && sy<sx?.031:pipe?.07:round?.19:.125,.42*sy,.40*sx);
  const clamp=Reef.clamp;
  function inland(u,v){
    const x=.5+u*w,y=.5+v*h,ix=Math.floor(x),iy=Math.floor(y),k=iy*stride+ix;
    const fx=x-ix,fy=y-iy;
    return (1-fy)*(distance[k]*(1-fx)+distance[k+1]*fx)+fy*(distance[k+stride]*(1-fx)+distance[k+stride+1]*fx)-1.15;
  }
  function halfDepth(u,v){
    const d=Math.max(0,inland(u,v))/112;
    const tail=eel||sy>sx?1:.07+.93*clamp((u-.13)/.36,0,1);
    const fraction=clamp(d*depthFactor/radius,0,1);
    return radius*Math.sqrt(fraction*(2-fraction))*tail;
  }
  // Register the front portrait across the cheeks of this specimen. Sample
  // solid tissue behind the snout so crests, fin rays and eel coils stay clear.
  const shrimpfish=type==='aeoliscus-strigatus';
  const longBeak=/^(Forcipiger|Chelmon|Prognathodes) /.test(latin);
  const [eyeX,eyeY,frontEyeX,frontEyeY]=species[type].eyes;
  const cheek=Math.min(eyeX,seahorse?.60:shrimpfish?.55:longBeak?.68:pipe?.77:.825);
  const minY=seahorse?.04:shrimpfish?.66:0,maxY=seahorse?.36:1;
  let forehead=1,chin=0,cheekWidth=0;
  for(let i=0;i<=8;i++)for(let j=0;j<=h;j++){
    const u=cheek+i*.014,v=j/h;
    if(v<minY || v>maxY || inland(u,v)<.05)continue;
    forehead=Math.min(forehead,v);chin=Math.max(chin,v);
    cheekWidth=Math.max(cheekWidth,halfDepth(u,v));
  }
  if(chin<=forehead){forehead=minY;chin=maxY;}
  forehead=Math.min(forehead,eyeY-.025);chin=Math.max(chin,eyeY+.035);
  const eyeDepth=clamp(halfDepth(eyeX,eyeY),Math.max(.005,.56*cheekWidth),Math.max(.009,cheekWidth));
  const slot=species[type].faceSlot,cell=faceArt.width/23;
  const faceX=(slot%23)*cell,faceY=Math.floor(slot/23)*cell;
  const cols=Math.max(14,Math.ceil(48*sx)),rows=Math.max(10,Math.ceil(48*sy)),stepU=1/cols,stepV=1/rows;
  const vertices=[],indices=[];
  function vertex(u,v,z,side,fan=0){
    const dx=(halfDepth(Math.min(1,u+stepU),v)-halfDepth(Math.max(0,u-stepU),v))/(2*stepU*sx);
    const dy=(halfDepth(u,Math.min(1,v+stepV))-halfDepth(u,Math.max(0,v-stepV)))/(2*stepV*sy);
    const normal=1/Math.hypot(1,dx,dy);
    const along=(.5+(u-.5)*sx)*32,joint=Math.min(31,Math.floor(along));
    // The curled underside turns slightly out of the plane of the torso.
    if(seahorse)z+=.063*clamp((v-.54)*3,0,1)*Math.sin(10*(v-.54)+3*(u-.5));
    // Membrane movement fades to zero at the fin base. On an upright
    // seahorse the dorsal fin sits on the back of the trunk.
    const fringe=clamp(1-Math.max(0,inland(u,v))/4.5,0,1);
    const ribbon=swim.gait==='dorsal'&&seahorse?
      fringe*clamp(1-Math.abs(v-.49)*5,0,1)*clamp((.50-u)*5,0,1):
      fringe*clamp((u-.17)*7,0,1)*clamp((.82-u)*7,0,1)*clamp((Math.abs(v-.50)-.13)*5,0,1);
    let coil=0;
    if(swim.spine){
      let nearest=Infinity;
      for(let i=1;i<swim.spine.length;i++){
        const a=swim.spine[i-1],b=swim.spine[i],dx=b.x-a.x,dy=b.y-a.y;
        const h=clamp(((u-a.x)*dx+((v-.5)*sy-a.y)*dy)/(dx*dx+dy*dy),0,1);
        const distance=(u-a.x-h*dx)**2+((v-.5)*sy-a.y-h*dy)**2;
        if(distance<nearest){nearest=distance;coil=(a.along+h*(b.along-a.along))*swim.span*32;}
      }
    }
    // The same pupil must occupy the same point on the skin in both views.
    // Otherwise the old and new eyes can both show halfway through a turn.
    const cheekV=v<eyeY?frontEyeY*(v-forehead)/(eyeY-forehead):
      frontEyeY+(1-frontEyeY)*(v-eyeY)/(chin-eyeY);
    const alongHead=shrimpfish?clamp((v-minY)*9,0,1):clamp((u-cheek+.12)/.14,0,1);
    const head=fan?0:alongHead*clamp(1+Math.min(cheekV,1-cheekV)*12,0,1);
    const fu=(faceX+2+(cell-4)*clamp(.5-(.5-frontEyeX)*z/eyeDepth,0,1))/faceArt.width;
    const fv=(faceY+2+(cell-4)*clamp(cheekV,0,1))/faceArt.height;
    return vertices.push({u,v,joint,mix:along-joint,coil,y:(v-.5)*sy,z,fan,ribbon,median:side===0,
      shade:.97+.08*dy*normal,nx:-dx*normal,ny:-dy*normal,nz:side*normal,fu,fv,head})-1;
  }
  // Fine translucent edges (and features narrower than a grid cell) extend
  // beyond the solid. A flexible median fin sheet preserves their outline.
  const finCols=18,finRows=Math.max(4,Math.ceil(12*sy));
  for(let j=0;j<=finRows;j++)for(let i=0;i<=finCols;i++){
    const a=vertex(i/finCols,j/finRows,0,0),b=a+finCols+1;
    if(i<finCols && j<finRows)indices.push(a,b,a+1,a+1,b,b+1);
  }
  const nodes=[],crossings=new Map();
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const u=i/cols,v=j/rows;
    nodes.push({u,v,d:inland(u,v)});
  }
  // Clip to the opaque contour before rounding the two sides. Both flanks
  // meet at the exact same textured edge, even across gaps in a curled tail.
  function crossing(i,j){
    const key=Math.min(i,j)*nodes.length+Math.max(i,j);
    if(!crossings.has(key)){
      const a=nodes[i],b=nodes[j],t=a.d/(a.d-b.d);
      crossings.set(key,{u:a.u+t*(b.u-a.u),v:a.v+t*(b.v-a.v),d:0});
    }
    return crossings.get(key);
  }
  function flank(p,side){
    const key=side>0?'left':'right';
    if(p[key]===undefined){
      const spread=lion?clamp((.79-p.u)*3,0,1)*clamp((p.v-.53)*3,0,1)*clamp((p.u-.17)*6,0,1):0;
      const depth=p.d>0?halfDepth(p.u,p.v):0;
      p[key]=vertex(p.u,p.v,side*(depth+.18*spread),side,side*spread*.6);
    }
    return p[key];
  }
  function triangle(a,b,c){
    if(nodes[a].d<=0 && nodes[b].d<=0 && nodes[c].d<=0)return;
    const polygon=[];
    for(const [i,j] of [[a,b],[b,c],[c,a]]){
      if(nodes[i].d>0)polygon.push(nodes[i]);
      if((nodes[i].d>0)!==(nodes[j].d>0))polygon.push(crossing(i,j));
    }
    for(const side of [-1,1]){
      const first=flank(polygon[0],side);
      for(let n=1;n<polygon.length-1;n++){
        indices.push(first,flank(polygon[n],side),flank(polygon[n+1],side));
      }
    }
  }
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const a=j*(cols+1)+i,b=a+cols+1;
    triangle(a,b,a+1);triangle(a+1,b,b+1);
  }
  // Root a small paddle on each cheek. Sampling the species' own flank keeps
  // its markings under the fin as the tip sweeps clear of the body.
  if(!lion && ['paddle','tail','ripple','fan'].includes(swim.gait) && !flat && !eel){
    const root=.72;
    let y=.55;
    for(let v=.39;v<=.70;v+=.025)if(halfDepth(root,v)>halfDepth(root,y)*1.09)y=v;
    for(const side of [-1,1]){
      const base=vertices.length;
      for(let j=0;j<=6;j++)for(let i=0;i<=5;i++){
        const s=i/5,r=j/3-1,span=s*(1-.34*r*r);
        const u=root-.14*span,v=y+.063*span+r*(.008+.069*span);
        const index=vertex(u,v,side*(halfDepth(u,v)+.002+.054*span),side,side*span);
        vertices[index].shade*=.91+.045*Math.cos(j*Math.PI)*s;
        if(i<5 && j<6){const a=base+j*6+i;indices.push(a,a+6,a+1,a+1,a+6,a+7);}
      }
    }
  }
  const projected=new Float32Array(vertices.length*9);
  vertices.forEach((p,i)=>{projected[i*9+3]=p.u;projected[i*9+4]=p.v;projected[i*9+6]=p.fu;projected[i*9+7]=p.fv;});
  return {vertices,indices:new Uint16Array(indices),projected,tile:tint(image),faceArt,
    youngFaceRows:0,contoured:true,eel,upright:sy>sx,swim};
}
function fishMesh(type,image,faceArt,youngImage,contour=contourPixels,tint=litTile){
  if(species[type].illustrated)return catalogMesh(type,image,faceArt,contour,tint);
  const shape=fishShapes[type]??collectionProfiles[type],aspect=image.height/image.width,vertices=[],indices=[];
  function profile(x){
    const stations=shape.rings;
    let i=1;while(i<stations.length-1 && stations[i][0]<x)i++;
    const a=stations[i-1],b=stations[i],u=Reef.clamp((x-a[0])/(b[0]-a[0]),0,1);
    return a.slice(1).map((v,k)=>v+(b[k+1]-v)*u);
  }
  const top=Math.min(...shape.rings.map(r=>r[1])),bottom=Math.max(...shape.rings.map(r=>r[2]));
  const thickness=Math.max(...shape.rings.map(r=>r[3]));
  const [faceX,faceRadius,forehead,eyeY,chin]=shape.face;
  // A vertex retains its longitudinal position so all surfaces follow one spine.
  function point(x,v,z,textureU=x,textureV=v,fan=0,shade=1,head=0,ny=0,nz=0){
    const along=Reef.clamp(x,0,1)*32,joint=Math.min(31,Math.floor(along));
    const eye=shape.eye[1];
    const faceV=v<eye?eyeY+(eyeY-forehead)*(v-eye)/(eye-top):eyeY+(chin-eyeY)*(v-eye)/(bottom-eye);
    vertices.push({joint,mix:along-joint,y:(v-.51)*aspect,z,u:textureU,v:textureV,fan,shade,nx:head*.65,ny,nz,
      fu:(faceX-faceRadius*Math.abs(z)/thickness)/faceArt.width,fv:faceV/faceArt.height,head});

  }
  function grid(columns,rows,emit){
    const base=vertices.length;
    for(let y=0;y<=rows;y++)for(let x=0;x<=columns;x++)emit(x/columns,y/rows);
    for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
      const a=base+y*(columns+1)+x,b=a+columns+1;
      indices.push(a,b,a+1,a+1,b,b+1);
    }
  }
  // Only fins occupy the centre plane. A full photographic cutout here
  // would poke through the snout as the head turned towards the viewer.
  const first=shape.rings[0][0],last=shape.rings.at(-1)[0],join=first+.052;
  function finPoint(u,v){point(u,v,.011*Math.sin(u*7+2.1)*Math.min(1,2.2*Math.abs(v-.51)),u,v,0,.97);}
  grid(10,5,(u,v)=>finPoint(u*join,v));
  for(const dorsal of [true,false])grid(27,5,(s,h)=>{
    const u=join+(.885-join)*s,[top,bottom]=profile(u);
    finPoint(u,dorsal?h*(top+.018):bottom-.018+h*(1-bottom+.018));
  });
  grid(32,24,(u,a)=>{
    const x=first+(last-first)*u,[top,bottom,width]=profile(x),theta=a*2*Math.PI;
    const v=(top+bottom)/2+Math.sin(theta)*(bottom-top)/2;
    const [ex,ey]=shape.eye;
    const eyeLift=.009*Math.exp(-(((x-ex)/.031)**2+((v-ey)/.046)**2));
    point(x,v,Math.cos(theta)*(width+eyeLift),x,v,0,.99,Reef.clamp((x-.65)/.19,0,1),Math.sin(theta),Math.cos(theta));
  });
  // Pectorals attach at the gill and fan out on opposite sides of the body.
  const [rootX,rootY,tipX,tipY,spread]=shape.fin;
  const [upper,lower,width]=profile(rootX);
  const attach=width*Math.sqrt(Math.max(0,1-((2*rootY-upper-lower)/(lower-upper))**2));
  for(const side of [-1,1])grid(6,8,(span,rib)=>{
    const across=rib*2-1,radial=span*(1-.29*across*across);
    const x=rootX+(tipX-rootX)*radial;
    const v=rootY+(tipY-rootY)*radial+across*(.014+.073*radial);
    point(x,v,side*(attach+.004+radial*spread*1.32),x,v,side*radial,
      .93+.055*Math.cos(rib*Math.PI*10)*span);
  });
  const projected=new Float32Array(vertices.length*9);
  vertices.forEach((p,i)=>{projected[i*9+3]=p.u;projected[i*9+4]=p.v;projected[i*9+6]=p.fu;projected[i*9+7]=p.fv;});
  return {vertices,indices:new Uint16Array(indices),projected,tile:tint(image),youngTile:youngImage&&tint(youngImage),
    faceArt,youngFaceRows:type==='kole-tang'?768:0,swim:species[type].swim};
}

function poseSpine(mesh,pose,t){
  const {bend,phase,stroke}=pose;
  // Integrating fixed-length joints keeps a bent tail attached and lets it
  // follow the head around a turn without stretching or shortening the body.
  const spine=mesh.spine??=new Float32Array(33*4);
  const gait=mesh.swim.gait,coiled=!!mesh.swim.spine,ribbons=gait==='ripple'||gait==='dorsal';
  const ripples=mesh.ripples??=new Float32Array(33);
  const finPhase=pose.finPhase??phase*1.13+t*.12,finPower=pose.finPower??.55;
  let cx=.48,cz=0;
  for(let i=32;i>=0;i--){
    const hinge=gait==='paddle'||ribbons?.65:.81,rear=Math.max(0,(hinge-i/32)/hinge);
    const wave=coiled?0:Math.sin(phase-rear*3.45)*stroke*rear*rear;
    if(coiled)ripples[i]=Math.sin(phase-i*.22)*(.025+.21*stroke)*(1-.82*i/32);
    if(ribbons)ripples[i]=Math.sin(finPhase-i*.47)*(.013+.031*finPower);
    const theta=(-bend*rear+wave)*(mesh.upright?.28:1);
    const c=Math.cos(theta),s=Math.sin(theta),j=i*4;
    spine[j]=cx;spine[j+1]=cz;spine[j+2]=c;spine[j+3]=s;
    cx-=c/32;cz-=s/32;
  }
}
function projectFish(mesh,pose,t){
  poseSpine(mesh,pose,t);
  const {yaw,pitch,bank,bend,phase}=pose;
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cb=Math.cos(bank),sb=Math.sin(bank);
  const {spine,ripples}=mesh,gait=mesh.swim.gait,coiled=!!mesh.swim.spine,ribbons=gait==='ripple'||gait==='dorsal';
  const span=mesh.swim.span??1,finPhase=pose.finPhase??phase*1.13+t*.12,finPower=pose.finPower??.55;
  // The fin opens as it rows backward and folds on its forward recovery.
  // The two cheeks can take unequal strokes through a turn.
  const left=finPhase+.30*bend,right=finPhase+.28-.30*bend;
  const amplitude=.30+finPower*(gait==='paddle'?1.25:.95);
  const leftPower=amplitude*(1-.32*bend),rightPower=amplitude*(1+.32*bend);
  const leftSpread=Math.sin(left)*leftPower,rightSpread=Math.sin(right)*rightPower;
  const leftSweep=Math.cos(left)*leftPower,rightSweep=Math.cos(right)*rightPower;
  const anchoredSway=gait==='anchored'?.042*Math.sin(t*.67+phase*.12):0;
  const out=mesh.projected,front=Reef.clamp((sy-.62)/.35,0,1);
  // Transform the fixed overhead light into body coordinates once per pose.
  const forwardLight=.28*cy+.17*sy,sideLight=-.28*sy+.17*cy;
  const lightX=forwardLight*cp-.94*sp,up=-forwardLight*sp-.94*cp;
  const lightY=up*cb+sideLight*sb,lightZ=-up*sb+sideLight*cb;
  for(let i=0;i<mesh.vertices.length;i++){
    const v=mesh.vertices[i],j=v.joint*4,k=i*9,m=v.mix;
    const spread=v.fan<0?leftSpread:rightSpread,sweep=v.fan<0?leftSweep:rightSweep;
    const flex=ribbons?(v.ribbon??0)*ripples[v.joint]:0;
    const seg=coiled?Math.min(31,Math.floor(v.coil)):0;
    const coil=coiled?ripples[seg]+(v.coil-seg)*(ripples[seg+1]-ripples[seg]):0;
    const z=v.z+v.fan*spread*.046+flex+coil+anchoredSway*(1-v.v)*(1-v.v);
    // Keep the profile's fine fin sheet inside the snout on an approach.
    const inset=v.median?.048*v.head*front:0;
    const x=spine[j]+m*(spine[j+4]-spine[j])-z*(spine[j+3]+m*(spine[j+7]-spine[j+3]))+.042*Math.abs(v.fan)*sweep-inset;
    const lateral=spine[j+1]+m*(spine[j+5]-spine[j+1])+z*(spine[j+2]+m*(spine[j+6]-spine[j+2]));
    const y=v.y+.26*coil+Math.abs(v.fan)*(.015*spread-.010*sweep);
    const rolledY=y*cb-lateral*sb,rolledZ=y*sb+lateral*cb;
    const forward=x*cp-rolledY*sp,height=x*sp+rolledY*cp;
    const depth=forward*sy+rolledZ*cy,perspective=1/(1-depth*.10);
    out[k]=(forward*cy-rolledZ*sy)*perspective*span;out[k+1]=height*perspective*span;out[k+2]=depth*span;
    const fill=mesh.contoured?.92+.08*Math.abs(v.nx*sy+v.nz*cy):1;
    const diffuse=.98+.14*(v.nx*lightX+v.ny*lightY+v.nz*lightZ);
    out[k+5]=v.shade*pose.shade*(.965+.048*depth)*fill*diffuse;out[k+8]=v.head*front*front*(3-2*front);
  }
}

function gpuFishAtlas(canvas){
  const gl=canvas.getContext('webgl',{alpha:true,depth:true,antialias:true,premultipliedAlpha:true,powerPreference:'low-power'});
  if(!gl)return null;
  function shader(type,source){
    const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;
  }
  const program=gl.createProgram();
  gl.attachShader(program,shader(gl.VERTEX_SHADER,`attribute vec3 point;attribute vec2 uv;attribute float light;attribute vec3 face;varying vec2 coords;varying float shade;varying vec3 frontal;
    void main(){coords=uv;shade=light;frontal=face;gl_Position=vec4(point.xy*vec2(2.,-2.)/${fishTileSpan.toFixed(2)},-point.z,1.);}`));
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`precision mediump float;uniform sampler2D skin,youngSkin,heads;
    uniform float youth,faceShift,keepSkinAlpha;varying vec2 coords;varying float shade;varying vec3 frontal;
    void main(){
      vec4 c=texture2D(skin,coords);
      if(youth>0.)c.rgb=mix(c.rgb,texture2D(youngSkin,coords).rgb,youth);
      if(frontal.z>0.){
        vec4 head=texture2D(heads,frontal.xy);
        if(youth>0. && faceShift>0.)head.rgb=mix(head.rgb,texture2D(heads,frontal.xy+vec2(0.,faceShift)).rgb,youth);
        c=mix(c,vec4(head.rgb*vec3(.96,.98,1.),mix(1.,c.a,keepSkinAlpha)),frontal.z*head.a);
      }
      if(c.a<.10)discard;gl_FragColor=vec4(c.rgb*shade*c.a,c.a);
    }`));
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const vertex=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vertex);
  for(const [name,size,offset] of [['point',3,0],['uv',2,12],['light',1,20],['face',3,24]]){
    const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,36,offset);
  }
  function texture(image){
    const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    return tex;
  }
  const heads=new Map();gl.uniform1i(gl.getUniformLocation(program,'heads'),1);
  gl.activeTexture(gl.TEXTURE0);gl.uniform1i(gl.getUniformLocation(program,'skin'),0);
  gl.uniform1i(gl.getUniformLocation(program,'youngSkin'),2);
  const youthLocation=gl.getUniformLocation(program,'youth'),shiftLocation=gl.getUniformLocation(program,'faceShift');
  const alphaLocation=gl.getUniformLocation(program,'keepSkinAlpha');
  const resources=new Map();
  function bind(mesh){
    gl.activeTexture(gl.TEXTURE1);
    if(!heads.has(mesh.faceArt))heads.set(mesh.faceArt,texture(mesh.faceArt));
    else gl.bindTexture(gl.TEXTURE_2D,heads.get(mesh.faceArt));
    gl.activeTexture(gl.TEXTURE0);
    if(!resources.has(mesh)){
      const index=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
      const skin=texture(mesh.tile);
      resources.set(mesh,{index,skin,young:mesh.youngTile?texture(mesh.youngTile):skin});
    }
    const r=resources.get(mesh);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,r.index);
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,r.young);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,r.skin);
  }
  return {
    begin(){gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);},
    release(mesh){
      const r=resources.get(mesh);if(!r)return;
      gl.deleteBuffer(r.index);gl.deleteTexture(r.skin);if(r.young!==r.skin)gl.deleteTexture(r.young);
      resources.delete(mesh);
    },
    draw(mesh,x,y,size,youth=0){
      bind(mesh);gl.viewport(x,canvas.height-y-size,size,size);
      gl.uniform1f(youthLocation,youth);gl.uniform1f(shiftLocation,mesh.youngFaceRows/mesh.faceArt.height);
      gl.uniform1f(alphaLocation,mesh.contoured?1:0);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.projected,gl.STREAM_DRAW);gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
    }
  };
}

// The software path projects the same mesh, including the back, face and fins.
function softwareFishAtlas(canvas){
  const ctx=canvas.getContext('2d'),faces=new WeakMap();let frame,zBuffer;
  return {
    begin(){ctx.clearRect(0,0,canvas.width,canvas.height);},
    draw(mesh,x,y,size,youth=0){
      if(!frame || frame.width!==size){frame=ctx.createImageData(size,size);zBuffer=new Float32Array(size*size);}
      frame.data.fill(0);zBuffer.fill(-Infinity);
      const img=mesh.tile;
      const tex=mesh.pixels??=img.getContext('2d').getImageData(0,0,img.width,img.height).data;
      const young=youth && mesh.youngTile?(mesh.youngPixels??=mesh.youngTile.getContext('2d').getImageData(0,0,img.width,img.height).data):null;
      const head=mesh.faceArt;
      let headPixels=faces.get(head);
      if(!headPixels){
        const c=document.createElement('canvas');c.width=head.width;c.height=head.height;
        const g=c.getContext('2d');g.drawImage(head,0,0);headPixels=g.getImageData(0,0,c.width,c.height).data;
        faces.set(head,headPixels);
      }
      const v=mesh.projected,ix=mesh.indices,out=frame.data,scale=size/fishTileSpan;
      for(let j=0;j<ix.length;j+=3){
        const a=ix[j]*9,b=ix[j+1]*9,c=ix[j+2]*9;
        const ax=v[a]*scale+size/2,ay=v[a+1]*scale+size/2;
        const bx=v[b]*scale+size/2,by=v[b+1]*scale+size/2;
        const cx=v[c]*scale+size/2,cy=v[c+1]*scale+size/2;
        const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<.001)continue;
        const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(size-1,Math.ceil(Math.max(ax,bx,cx)));
        const y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(size-1,Math.ceil(Math.max(ay,by,cy)));
        for(let py=y0;py<=y1;py++)for(let px=x0;px<=x1;px++){
          const dx=px+.5-ax,dy=py+.5-ay;
          const wb=(dx*(cy-ay)-dy*(cx-ax))/area,wc=((bx-ax)*dy-(by-ay)*dx)/area,wa=1-wb-wc;
          if(wa<0||wb<0||wc<0)continue;
          const n=py*size+px,z=wa*v[a+2]+wb*v[b+2]+wc*v[c+2];if(z<zBuffer[n])continue;
          const u=Math.min(img.width-1,Math.max(0,Math.floor((wa*v[a+3]+wb*v[b+3]+wc*v[c+3])*img.width)));
          const row=Math.min(img.height-1,Math.max(0,Math.floor((wa*v[a+4]+wb*v[b+4]+wc*v[c+4])*img.height)));
          const k=(row*img.width+u)*4;
          const light=wa*v[a+5]+wb*v[b+5]+wc*v[c+5];
          const hu=Math.floor((wa*v[a+6]+wb*v[b+6]+wc*v[c+6])*head.width);
          const hv=Math.floor((wa*v[a+7]+wb*v[b+7]+wc*v[c+7])*head.height);
          const hk=(Reef.clamp(hv,0,head.height-1)*head.width+Reef.clamp(hu,0,head.width-1))*4;
          const mix=(wa*v[a+8]+wb*v[b+8]+wc*v[c+8])*headPixels[hk+3]/255;
          const alpha=mesh.contoured?tex[k+3]:tex[k+3]+mix*(255-tex[k+3]);if(alpha<26)continue;
          zBuffer[n]=z;
          for(let ch=0;ch<3;ch++){
            let base=tex[k+ch],face=headPixels[hk+ch];
            if(young){
              base+=youth*(young[k+ch]-base);
              if(mix && mesh.youngFaceRows)face+=youth*(headPixels[hk+4*head.width*mesh.youngFaceRows+ch]-face);
            }
            out[n*4+ch]=(base*(1-mix)+face*(.96+ch*.02)*mix)*light;
          }
          out[n*4+3]=alpha;
        }
      }
      ctx.putImageData(frame,x,y);
    }
  };
}

function fishSchool(art){
  const faces=document.createElement('canvas');faces.width=1536;faces.height=2560;
  const faceContext=faces.getContext('2d');
  faceContext.drawImage(art['fish-faces'],0,0,1536,1024);faceContext.drawImage(art['reef-faces'],0,1024,1536,768);
  faceContext.drawImage(art['blenny-faces'],0,1792,768,256);
  faceContext.drawImage(art['lagoon-faces'],0,2048,1536,512);
  // Keep a registered golden face below the adult kole tile for head-on turns.
  const head=document.createElement('canvas');head.width=head.height=256;
  head.getContext('2d').drawImage(faces,768,1024,256,256,0,0,256,256);
  faceContext.drawImage(juvenileSkin('kole-tang',head,true),768,1792);
  const juvenile={},portraits={};
  function youngSkin(type){
    return juvenileTypes.has(type)?(juvenile[type]??=juvenileSkin(type,art[type])):null;
  }
  const models=new Map();
  const hardware=document.createElement('canvas'),software=document.createElement('canvas');
  let gpu,sw,tile=0,canvas,columns;
  function attach(){try{gpu=gpuFishAtlas(hardware);}catch{gpu=null;}}
  attach();
  hardware.addEventListener('webglcontextlost',e=>{e.preventDefault();gpu=null;});
  hardware.addEventListener('webglcontextrestored',attach);
  return {
    get renderer(){return gpu?'WebGL':'Canvas 2D';},
    youngPortrait(type){
      return juvenileTypes.has(type)?(portraits[type]??=youngSkin(type).toDataURL()):null;
    },
    prepare(fish,t,reefPixels){
      canvas=gpu?hardware:software;const painter=gpu??(sw??=softwareFishAtlas(software));
      const present=new Set(fish.map(({f})=>f.type));
      for(const [type,model] of models)if(!present.has(type)){
        gpu?.release(model);models.delete(type);
      }
      // Reserve detail for the closest pass without resizing the atlas as a fish approaches.
      const largest=Math.max(.16,...fish.map(({f})=>species[f.type].cm/300*1.45));
      // A pipefish has only a few pixels across its snout at the usual
      // minimum. Supersample its markings through the head-on turn.
      const minimum=fish.some(({f})=>species[f.type].swim.id==='pipe')?180:80;
      const bodyPixels=Reef.clamp(reefPixels*largest/1.20,minimum,gpu?280:Math.max(134,minimum));
      tile=16*Math.ceil(bodyPixels*fishTileSpan/16);
      columns=Math.max(1,Math.ceil(Math.sqrt(fish.length)));
      const width=columns*tile,height=Math.max(1,Math.ceil(fish.length/columns))*tile;
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
      painter.begin();
      fish.forEach(({f,p},i)=>{
        let model=models.get(f.type);
        if(!model){
          const front=species[f.type].illustrated?art['catalog-faces']:faces;
          model=fishMesh(f.type,art[f.type],front,youngSkin(f.type));models.set(f.type,model);
        }
        const age=model.youngTile?Reef.growth(f,t):1;
        const youth=1-age*age*(3-2*age);
        projectFish(model,p,t);
        painter.draw(model,(i%columns)*tile,Math.floor(i/columns)*tile,tile,youth);
      });
    },
    draw(ctx,i,size){
      const length=size*fishTileSpan;
      ctx.drawImage(canvas,(i%columns)*tile,Math.floor(i/columns)*tile,tile,tile,-length/2,-length/2,length,length);
    }
  };
}
