// The test tank uses the app's canvases, fish, and reef mask. Only the poses
// are scripted so even fish that normally stay on a perch cross the same rock.
async function verifyCatalogEdges(software,offset=0,count=Object.keys(species).length){
  const frame=document.createElement('iframe');
  const scripts=Array.from(document.scripts).filter(s=>s.src && !s.src.endsWith('/app.js'));
  frame.style.cssText='position:absolute;left:-10000px;width:640px;height:360px;border:0';
  frame.srcdoc='<base href="'+document.baseURI+'"><style>*{margin:0}main{width:640px;height:360px}canvas{position:absolute;inset:0;width:100%;height:100%}</style>'+
    '<main><canvas id="backdrop"></canvas><canvas id="wildlife"></canvas></main>'+
    scripts.map(s=>'<script src="'+s.src+'"></script>').join('')+
    '<script>Reef.swimmingSchool=()=>fish=>fish.map(f=>({f,p:f.pose}));</script>';
  try{
    const loaded=new Promise(resolve=>frame.onload=resolve);
    document.body.appendChild(frame);await loaded;
    const win=frame.contentWindow,doc=win.document,makeSchool=win.fishSchool;
    if(software)win.gpuFishAtlas=()=>null;
    let isolated,renderer;
    win.fishSchool=art=>{
      const school=makeSchool(art);isolated=makeSchool(art);
      renderer=school.renderer;return school;
    };
    const tank={time:12,fish:[],inverts:[]};
    const reef=await win.createScene(doc.querySelector('main'),tank);
    if(renderer!==(software?'Canvas 2D':'WebGL') || isolated.renderer!==renderer)throw Error('Unexpected fish renderer '+renderer);
    const canvas=doc.querySelector('#wildlife'),ctx=canvas.getContext('2d');
    const art=await reef.loadArt('reef-cover'),dpr=Math.min(1.65,win.devicePixelRatio||1);
    const width=Math.max(640,360*art.width/art.height),height=width*art.height/art.width;
    const ox=(640-width)*.47,oy=(360-height)*.51;
    const ref=doc.createElement('canvas'),clean=ref.getContext('2d',{willReadFrequently:true});
    // Draw a bigger fish in the adjacent atlas cell and through the rock mask
    // immediately before each target. This exposed the original square.
    const primer={type:'blue-tang',born:-120,stage:'mature',seed:.48};
    primer.pose={...Reef.pose(primer,12),depth:.91,screenX:.22,screenY:.16,size:.15,yaw:0};
    tank.fish=[primer];reef.draw();
    const water=new Uint32Array(ctx.getImageData(0,0,canvas.width,canvas.height).data.buffer);
    let draws=0,stages=0;
    for(const type of Object.keys(species).slice(offset,offset+count)){
      await reef.loadArt(type);
      for(const stage of ['young','mature']){
        const f={type,stage,seed:.48,born:-120,growthStart:12};
        const pose=Reef.pose(f,tank.time);
        delete pose.bed; // The test fixture supplies the rock rather than a burrow.
        // A controlled viewing distance keeps the smallest juveniles measurable.
        pose.size=stage==='young'?.044:.079;
        const span=pose.size*width*dpr*fishTileSpan,side=Math.ceil(span)+8;
        ref.width=ref.height=side;
        const label=type+' '+stage+' on '+renderer;
        tank.fish=[primer,f];f.pose=pose;
        function sample(x,y,yaw,behind,hidden=false){
          Object.assign(pose,{screenX:x,screenY:y,depth:behind?.68:.22,yaw});
          reef.draw();draws++;
          const cx=(ox+x*width)*dpr,cy=(oy+y*height)*dpr;
          const left=Math.floor(cx-side/2),top=Math.floor(cy-side/2);
          const pixels=new Uint32Array(ctx.getImageData(left,top,side,side).data.buffer);
          // Render this exact pose on its own clean sheet. A bannerfish's long
          // pennant can legitimately reach the border while it banks.
          isolated.prepare([{f,p:pose}],tank.time,width*dpr);
          clean.setTransform(1,0,0,1,0,0);clean.clearRect(0,0,side,side);
          clean.translate(cx-left,cy-top);clean.imageSmoothingQuality='high';
          isolated.draw(clean,0,pose.size*width*dpr);
          const expected=clean.getImageData(0,0,side,side).data;
          let area=0;
          for(let j=0;j<side;j++)for(let i=0;i<side;i++){
            const k=j*side+i;
            if(pixels[k]===water[(top+j)*canvas.width+left+i])continue;
            if(hidden)throw Error(label+' visible through solid rock');
            area++;
            if(expected[k*4+3])continue;
            // The extra masked draw resamples the outline at a fractional pixel.
            let near=false;
            for(let row=Math.max(0,j-3);row<=Math.min(side-1,j+3)&&!near;row++)
              for(let col=Math.max(0,i-3);col<=Math.min(side-1,i+3);col++)if(expected[(row*side+col)*4+3]){near=true;break;}
            if(!near)throw Error(label+' stray pixel outside the silhouette at '+[x,y,yaw,i,j]);
          }
          return area;
        }
        // Fractional placement and both sides of the head-on and tail-on views.
        for(const yaw of [0,.8,1.54,Math.PI/2,1.60,2.4,Math.PI,-1.60,-Math.PI/2,-1.54]){
          const area=sample(.3867,.1731,yaw,false);
          if(area<2)throw Error(label+' missing in open water at '+yaw);
        }
        let partial=false;
        function lip(x,yaw){
          const clear=sample(x,.6813,yaw,false),masked=sample(x,.6813,yaw,true);
          partial ||= masked>2 && masked<clear*.9;
        }
        lip(.576,Math.PI);lip(.564,2.7);
        sample(.4437,.6513,Math.PI/2,true,true);
        lip(.558,1.45);lip(.566,0);
        if(!partial || sample(.6517,.6663,0,true)<2)throw Error(label+' missing partial cover or emergence');
        stages++;
      }
    }
    return {renderer,species:stages/2,stages,draws};
  }finally{frame.remove();}
}
