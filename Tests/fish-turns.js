// Render the production meshes in the native window; hold lighting and the
// spine still so a reversal measures yaw independently of a tail beat.
async function verifyCatalogTurns(){
  const types=Object.keys(species).filter(k=>species[k].illustrated);
  const art={};
  for(const k of ['fish-faces','reef-faces','blenny-faces','lagoon-faces','catalog-faces',...types])art[k]=await scene.loadArt(k);
  const atlas=art['catalog-faces'],cell=atlas.width/23;
  const tile=document.createElement('canvas');tile.width=tile.height=cell;
  const pixels=tile.getContext('2d',{willReadFrequently:true});
  const slots=new Set();
  for(const type of types){
    const slot=species[type].faceSlot;
    if(!Number.isInteger(slot)||slot<0||slot>=23*23||slots.has(slot))throw Error(type+' has an invalid front portrait');
    const eyes=species[type].eyes;
    if(eyes?.length!==4||!eyes.every(v=>v>0&&v<1)||eyes[2]>=.5)throw Error(type+' has invalid eye landmarks');
    slots.add(slot);pixels.clearRect(0,0,cell,cell);
    pixels.drawImage(atlas,slot%23*cell,Math.floor(slot/23)*cell,cell,cell,0,0,cell,cell);
    const data=pixels.getImageData(0,0,cell,cell).data;
    let area=0;
    for(let i=3;i<data.length;i+=4)if(data[i]>160)area++;
    if(area<cell*cell*.12)throw Error(type+' has an empty front portrait');
  }
  const examples=['pomacanthus-imperator','canthigaster-valentini','pterois-volitans','gymnothorax-funebris','hippocampus-erectus'];
  const proof=document.createElement('canvas');proof.width=1040;proof.height=645;
  const sheet=proof.getContext('2d');sheet.fillStyle='#112831';sheet.fillRect(0,0,proof.width,proof.height);
  sheet.font='15px system-ui';sheet.textAlign='center';sheet.fillStyle='#c2d9d5';
  ['Broadside','Turning in','Head-on','Turning out','Other flank'].forEach((v,i)=>sheet.fillText(v,258+174*i,26));
  const sample=document.createElement('canvas');sample.width=sample.height=96;
  const ctx=sample.getContext('2d',{willReadFrequently:true});
  const pose={pitch:0,bank:0,bend:0,phase:0,stroke:0,shade:1};
  const issues=[];
  for(const software of [false,true]){
    const original=HTMLCanvasElement.prototype.getContext;
    if(software)HTMLCanvasElement.prototype.getContext=function(kind,...args){
      return kind==='webgl'?null:original.call(this,kind,...args);
    };
    // Render a second school with an empty face atlas. Only approaches should
    // change when the individual front artwork is present.
    const blank=document.createElement('canvas');blank.width=atlas.width;blank.height=atlas.height;
    let school,withoutFront;
    try{school=fishSchool(art);withoutFront=fishSchool({...art,'catalog-faces':blank});}
    finally{HTMLCanvasElement.prototype.getContext=original;}
    if(school.renderer!==(software?'Canvas 2D':'WebGL'))throw Error('Unexpected catalog renderer '+school.renderer);
    // Each pennant used to extend beyond its own cell in one of these banks.
    const tile=document.createElement('canvas');tile.width=tile.height=256;
    const edge=tile.getContext('2d',{willReadFrequently:true});edge.translate(128,128);
    for(const [type,t,yaw] of [['heniochus-chrysostomus',0,Math.PI],['heniochus-pleurotaenia',12,0],['selene-vomer',24.5,.0445]]){
      const f={type,seed:.48,stage:'mature',born:-120};
      school.prepare([{f,p:{...Reef.pose(f,t),yaw}}],t,1800);
      edge.clearRect(-128,-128,256,256);school.draw(edge,0,256/fishTileSpan);
      const rgba=edge.getImageData(0,0,256,256).data;
      for(let i=0;i<256;i++)for(const px of [i,255*256+i,i*256,i*256+255]){
        if(rgba[px*4+3]>2)throw Error(type+' clips a fin on '+school.renderer);
      }
    }
    function view(type,yaw,painter=school){
      painter.prepare([{f:{type,stage:'mature'},p:{...pose,yaw}}],0,30);
      ctx.clearRect(0,0,96,96);ctx.save();ctx.translate(48,48);painter.draw(ctx,0,83);ctx.restore();
      return ctx.getImageData(0,0,96,96).data;
    }
    function extent(rgba){
      let area=0,left=96,right=-1,top=96,bottom=-1;
      for(let i=3;i<rgba.length;i+=4)if(rgba[i]>96){
        const x=(i>>2)%96,y=Math.floor((i>>2)/96);
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);area++;
      }
      return {area,width:right-left+1,height:bottom-top+1};
    }
    function difference(a,b){
      let error=0,opacity=0;
      for(let i=0;i<a.length;i+=4){
        const aa=a[i+3]/255,ba=b[i+3]/255;
        opacity+=Math.max(aa,ba);error+=Math.abs(aa-ba);
        for(let c=0;c<3;c++)error+=Math.abs(a[i+c]*aa-b[i+c]*ba)/255;
      }
      return error/(4*Math.max(1,opacity));
    }
    for(const type of types){
      const side=extent(view(type,0)),other=extent(view(type,Math.PI));
      if(side.area<12 || Math.abs(side.width-other.width)>3 || Math.abs(side.height-other.height)>3)
        throw Error(type+' flank extents disagree on '+school.renderer);
      for(const yaw of [Math.PI/2,-Math.PI/2]){
        const a=view(type,yaw-.008),b=view(type,yaw+.008),front=view(type,yaw),end=extent(front);
        const delta=difference(front,view(type,yaw,withoutFront));
        if(yaw>0 ? delta<.0005 : delta>.00001)
          issues.push([type,school.renderer,'front portrait contribution',yaw,delta]);
        if(end.width<2 || end.area<6 || difference(a,b)>.22)
          issues.push([type,school.renderer,end.width,end.area,difference(a,b)]);
      }
      const row=examples.indexOf(type);
      if(!software && row>=0){
        const y=93+116*row;sheet.textAlign='left';sheet.fillText(species[type].name,14,y+4);
        [0,.98,Math.PI/2,Math.PI-.98,Math.PI].forEach((yaw,i)=>{
          school.prepare([{f:{type,stage:'mature'},p:{...pose,yaw,stroke:.23,bend:.17,phase:1.1}}],0,1400);
          sheet.save();sheet.translate(258+174*i,y);school.draw(sheet,0,143);sheet.restore();
        });
      }
    }
  }
  return {image:proof.toDataURL('image/png').split(',')[1],issues};
}
