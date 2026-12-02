'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Reef,species,invertebrates}=require('../Aquarium/tank.js');
test('ocean waves are opt-in and the preference survives reopening',()=>{
  const reef=Reef.fresh();
  assert.equal(reef.waterSound,false);
  const legacy={...reef};delete legacy.waterSound;
  assert.equal(Reef.restore(legacy).waterSound,false);
  reef.waterSound=true;assert.equal(Reef.restore(JSON.parse(JSON.stringify(reef))).waterSound,true);
});
test('ocean waves swell and recede quietly, in stereo, across a seamless loop',()=>{
  const {makeWaterLoop}=require('../Aquarium/water.js');
  const buffer=makeWaterLoop({createBuffer(channels,length,rate){
    return {channels:Array.from({length:channels},()=>new Float32Array(length)),rate,getChannelData(i){return this.channels[i];}};
  }});
  assert.equal(buffer.channels.length,2);
  let stereoDifference=0;
  for(const samples of buffer.channels){
    assert.ok(samples.length>=150*buffer.rate);
    let energy=0,peak=0,mean=0;
    for(const sample of samples){energy+=sample*sample;peak=Math.max(peak,Math.abs(sample));mean+=sample;}
    const rms=Math.sqrt(energy/samples.length);
    assert.ok(rms>.005 && rms<.012 && peak<.06);
    assert.ok(Math.abs(mean/samples.length)<.001);
    assert.ok(Math.abs(samples[0]-samples.at(-1))<.008);
    const blocks=[],blockSize=buffer.rate;
    for(let at=0;at+blockSize<=samples.length;at+=blockSize){
      let power=0;
      for(let i=at;i<at+blockSize;i++)power+=samples[i]*samples[i];
      const db=10*Math.log10(power/blockSize);
      blocks.push(db);
    }
    assert.ok(Math.abs(blocks[0]-blocks.at(-1))<3);
    blocks.sort((a,b)=>a-b);
    const swell=blocks[Math.floor(.9*blocks.length)]-blocks[Math.floor(.1*blocks.length)];
    // A quiet beach still has distinct wave crests and lulls between them.
    assert.ok(swell>6 && swell<15);
  }
  let leftEnergy=0,rightEnergy=0,shared=0;
  for(let i=0;i<buffer.channels[0].length;i++){
    const l=buffer.channels[0][i],r=buffer.channels[1][i];
    stereoDifference+=Math.abs(l-r);leftEnergy+=l*l;rightEnergy+=r*r;shared+=l*r;
  }
  assert.ok(stereoDifference/buffer.channels[0].length>.002);
  // Each swell spans both stereo channels.
  assert.ok(shared/Math.sqrt(leftEnergy*rightEnergy)>.20);
});
test('every fish can be added, removed and restored',()=>{
  const reef=Reef.fresh();
  for(const type of Object.keys(species)){
    const n=reef.fish.length;assert.ok(Reef.add(reef,type));assert.equal(reef.fish.length,n+1);
    assert.equal(reef.fish.at(-1).type,type);assert.ok(Reef.remove(reef,type));
  }
  reef.desktop=true;assert.deepEqual(Reef.restore(JSON.parse(JSON.stringify(reef))),reef);
});
test('an empty reef stays empty after reopening and a full reef keeps its fish',()=>{
  const reef=Reef.restore({version:2,time:2,fish:[],desktop:true});
  assert.equal(reef.fish.length,0);
  for(let i=0;i<Reef.limit;i++)assert.ok(Reef.add(reef,'blue-tang'));
  assert.equal(Reef.add(reef,'flame'),false);assert.equal(reef.fish.length,Reef.limit);
  assert.equal(Reef.remove(reef,'flame'),false);
});
test('old chemistry saves and unknown species open safely',()=>{
  assert.deepEqual(Reef.restore({version:1,volume:120}),Reef.fresh());
  assert.equal(Reef.restore({version:2,time:12,fish:[{type:'unknown',seed:0,born:0}]}).fish.length,0);
});
test('all swimming paths remain in the aquarium and produce finite poses',()=>{
  const fish=Object.keys(species).map(type=>({type,seed:.31,born:0}));
  for(let t=0;t<300;t+=.4)for(const f of fish){
    const p=Reef.pose(f,t);assert.ok(Object.values(p).every(Number.isFinite));assert.ok(p.x>0&&p.x<1&&p.y>0&&p.y<1);
    assert.ok(p.screenX>0&&p.screenX<1&&p.screenY>0&&p.screenY<1&&p.depth>0&&p.depth<1);
  }
});
test('a tang approaches the glass and scales continuously through the foreground pass',()=>{
  const tang=Reef.fresh().fish.find(f=>f.type==='blue-tang');
  let prev=Reef.pose(tang,0),near=prev,far=prev;
  for(let t=1/24;t<150;t+=1/24){
    const p=Reef.pose(tang,t);
    if(p.depth<near.depth)near=p;
    if(p.depth>far.depth)far=p;
    assert.ok(Math.abs(p.size/prev.size-1)<.007,'abrupt change in apparent size');
    assert.ok((p.depth-prev.depth)*(p.size-prev.size)<=0,'size should increase towards the glass');
    prev=p;
  }
  assert.ok(near.depth<.12 && far.depth>.55);
  assert.ok(near.size/far.size>1.40 && near.size/far.size<1.70);
});
test('reversals follow the path through front and rear headings without a one-frame flip',()=>{
  for(const type of Object.keys(species)){
    const f={type,seed:.48,born:-120},dt=1/24;
    let prev=Reef.pose(f,0),nearest=-1,farthest=1;
    for(let t=dt;t<115;t+=dt){
      const p=Reef.pose(f,t),delta=p.yaw-prev.yaw;
      assert.ok(Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))<.13,type+' stepped too far in one frame');
      const dx=p.x-prev.x,dz=(prev.depth-p.depth)*.31;
      const alignment=(Math.cos(p.yaw)*dx+Math.sin(p.yaw)*dz)/Math.hypot(dx,dz);
      if(Math.hypot(dx,dz)>1e-6 && p.bed===undefined && species[type].swim.id!=='moray')
        assert.ok(alignment>.99,type+' faces away from its direction of travel');
      nearest=Math.max(nearest,Math.sin(p.yaw));farthest=Math.min(farthest,Math.sin(p.yaw));prev=p;
    }
    if(!species[type].swim.site)assert.ok(nearest>.99 && farthest<-.99,type+' has an incomplete turn');
  }
});

test('coiled residents back into the same cave, and the flounder stays on its side',()=>{
  for(const [type,{swim}] of Object.entries(species)){
    if(swim.id!=='moray')continue;
    const f={type,seed:.41,born:0},initial=Reef.pose(f,0);
    let low=Infinity,high=-Infinity,advanced=false,backed=false,prev=initial;
    assert.ok(swim.span>.4 && swim.span<.92,type+' has an implausible coiled length');
    for(let t=.1;t<105;t+=.1){
      const p=Reef.pose(f,t),dx=(p.screenX-prev.screenX)*Math.cos(p.yaw);
      assert.ok(Math.cos(p.yaw-initial.yaw)>.90 && p.depth>Reef.reefDepth);
      low=Math.min(low,p.screenX);high=Math.max(high,p.screenX);
      advanced ||= dx>.0001;backed ||= dx<-.0001;prev=p;
    }
    assert.ok(advanced && backed && high-low>.02,type+' failed to emerge and withdraw');
  }
  const f={type:'bothus-lunatus',born:0,seed:.41};
  for(let t=0;t<120;t+=.15){
    const p=Reef.pose(f,t);
    assert.ok(p.bank<-1 && Math.abs(p.screenY-p.supportY)<p.size*.31);
  }
});

test('free swimmers pitch into climbs and descents and keep their noses level on a flat course',()=>{
  for(const [type,animal] of Object.entries(species)){
    if(animal.swim.site)continue;
    const f={type,seed:.6875,born:0};
    for(let t=0;t<150;t+=.73){
      const p=Reef.pose(f,t),before=Reef.pose(f,t-.16),after=Reef.pose(f,t+.16);
      const climb=(after.y-before.y)*.563/.32;
      assert.ok(p.pitch*climb>=-1e-8,type+' pitched against its course');
      if(Math.abs(climb)<.01*animal.cm/300)assert.ok(Math.abs(p.pitch)<.05,type+' nodded on level water');
    }
  }
  // These two ten-second passes previously showed repeated head dips in open water.
  for(const [type,seed,start] of [['powder-blue',.6875,122],['copperband',.5625,153.5]]){
    const f={type,seed,born:0},first=Reef.pose(f,start).pitch;
    let previous=first,total=0;
    for(let frame=1;frame<=240;frame++){
      const pitch=Reef.pose(f,start+frame/24).pitch;
      total+=Math.abs(pitch-previous);previous=pitch;
    }
    assert.ok(total-Math.abs(previous-first)<.045,type+' repeatedly reversed pitch through one climb');
  }
});

test('hovering fish carry their turns forward and a cruising tail follows swimming effort',()=>{
  for(const type of ['ocellaris','azure-damsel','cardinal']){
    const f={type,seed:.42,born:0};
    let turningFrames=0,previous=Reef.pose(f,0);
    for(let frame=1;frame<1800;frame++){
      const p=Reef.pose(f,frame/24);
      const delta=p.yaw-previous.yaw,rotation=Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)));
      if(!previous.drive && !p.drive && rotation>.015){
        const distance=Math.hypot(p.x-previous.x,(p.depth-previous.depth)*.31);
        assert.ok(distance>1e-8,type+' rotated in place');turningFrames++;
      }
      previous=p;
    }
    assert.ok(turningFrames>50,type+' did not make a hovering turn');
  }
  const f={type:'blue-tang',seed:.42,born:0};
  const course=speed=>(fish,t)=>({x:.2+t*speed,y:.3,depth:.23,drive:0,travel:t});
  const slow=Reef.pose(f,2,course(.005)),fast=Reef.pose(f,2,course(.13));
  assert.ok(fast.stroke>slow.stroke+.20);
});

test('short hops between neighbouring perches do not swing the nose sharply up and down',()=>{
  for(const type of ['watchman','flame-hawkfish','neon-goby']){
    const f={type,seed:.64,born:-120};
    let previous=Reef.pose(f,0);
    for(let frame=1;frame<2400;frame++){
      const p=Reef.pose(f,frame/24);
      assert.ok(Math.abs(p.pitch-previous.pitch)<.05,type+' tipped abruptly on a short hop');
      previous=p;
    }
  }
});

test('both life stages use measured lengths in the same perspective and survive a save',()=>{
  const s=Reef.fresh();s.time=75;
  for(const type of Object.keys(species)){
    assert.ok(Reef.add(s,type,'young'));
    const young=s.fish.at(-1),adult={...young,stage:'mature'};
    const a=Reef.pose(adult,75),b=Reef.pose(young,75);
    assert.ok(Math.abs(a.size*(1+.74*(a.depth-.43))*300-species[type].cm)<1e-8);
    assert.ok(Math.abs(b.size/a.size-Reef.lengthCm(type,'young')/species[type].cm)<1e-8);
    assert.equal(Reef.restore(JSON.parse(JSON.stringify(s))).fish.at(-1).stage,'young');
    assert.ok(Reef.remove(s,type,'young'));
  }
  const old=Reef.restore({version:2,time:120,fish:[{type:'gramma',seed:.2,born:-8}]});
  assert.equal(old.fish[0].stage,'mature');assert.equal(old.inverts.length,3);
});
test('each species grows continuously, with its own birthday and a stable mature length',()=>{
  for(const [type,{cm}] of Object.entries(species)){
    const s=Reef.fresh();s.fish=[];s.time=12345;
    Reef.add(s,type,'young');const first=s.fish[0],start=s.time,entry=Reef.lengthCm(type,'young');
    s.time+=Reef.growthSeconds/2;
    Reef.add(s,type,'young');const second=s.fish[1];
    assert.equal(Reef.currentLength(second,s.time),entry);
    assert.ok(Math.abs(Reef.currentLength(first,s.time)-(entry+cm)/2)<1e-8);
    const p=Reef.pose(first,s.time);
    assert.ok(Math.abs(p.size*(1+.74*(p.depth-.43))*300-(entry+cm)/2)<1e-8);
    const reopened=Reef.restore(JSON.parse(JSON.stringify(s)));
    assert.deepEqual(reopened,s);
    reopened.time=start+Reef.growthSeconds;
    assert.equal(Reef.stageAt(first,reopened.time-.01),'young');
    assert.equal(Reef.stageAt(first,reopened.time),'mature');
    assert.equal(Reef.currentLength(first,reopened.time*3),cm);
    assert.equal(Reef.stageAt(second,reopened.time),'young');
    assert.ok(Reef.remove(reopened,type,'mature'));
    assert.deepEqual(reopened.fish,[second]);assert.ok(Reef.remove(reopened,type,'young'));
  }
});
test('a long-running legacy reef keeps its juveniles at their previous length on first open',()=>{
  const s=Reef.restore({version:2,time:180000,fish:[{type:'kole-tang',seed:.4,born:3,stage:'young'}]});
  const f=s.fish[0];assert.equal(f.born,3);assert.equal(Reef.growth(f,s.time),0);
  s.time+=600;assert.deepEqual(Reef.restore(s),s);assert.ok(Reef.growth(f,s.time)>0);
});
test('grazers use distinct sites, restore, and stay removed',()=>{
  const s=Reef.fresh();
  for(const type of Object.keys(invertebrates)){
    assert.ok(Reef.add(s,type));assert.deepEqual(Reef.restore(s),s);assert.ok(Reef.remove(s,type));
  }
  while(s.inverts.length<Reef.invertLimit)assert.ok(Reef.add(s,'trochus'));
  assert.equal(new Set(s.inverts.map(f=>f.site)).size,Reef.invertLimit);
  assert.equal(Reef.add(s,'trochus'),false);
  assert.deepEqual(Reef.restore(JSON.parse(JSON.stringify(s))),s);
  for(const type of Object.keys(invertebrates))while(Reef.remove(s,type)){}
  assert.deepEqual(Reef.restore(s).inverts,[]);
});
test('a same-depth crossing makes one clownfish yield, while a distant fish holds course',()=>{
  const pair=Reef.fresh().fish.slice(0,2),swim=Reef.swimmingSchool(()=>true);
  let closest=1,straight=1,veer=0;
  const distance=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*.563,(a.depth-b.depth)*.31);
  for(let t=100;t<123;t+=1/24){
    const [a,b]=swim(pair,t).map(o=>o.p),first=Reef.pose(pair[0],t),second=Reef.pose(pair[1],t);
    assert.equal(distance(a,first),0);
    closest=Math.min(closest,distance(a,b));straight=Math.min(straight,distance(a,second));
    veer=Math.max(veer,Math.abs(b.pitch-second.pitch));
  }
  assert.ok(straight<.01 && closest>.018 && veer>.08);
  const distant=[pair[0],Reef.fresh().fish.find(f=>f.type==='gramma')];
  const both=Reef.swimmingSchool(()=>true)(distant,25);
  assert.deepEqual(both[1].p,Reef.pose(distant[1],25));
});

test('clams and anemones keep their attachment point as their animation advances',()=>{
  for(const [type,animal] of Object.entries(invertebrates)){
    if(!['anemone','clam'].includes(animal.motion))continue;
    const resident={type,seed:.37,site:3};
    const first=Reef.floorPose(resident,0),later=Reef.floorPose(resident,13);
    assert.deepEqual([first.x,first.y,first.angle],[later.x,later.y,later.angle]);
    assert.ok(Object.values(later).every(Number.isFinite));
    assert.notEqual(first.phase,later.phase);
  }
});

test('predation warnings name actual tankmates in either stocking order',()=>{
  const tank={...Reef.fresh(),fish:[],inverts:[]};
  const grouper='cephalopholis-miniatus',goby='neon-goby';
  assert.deepEqual(Reef.predationWarnings(tank,grouper),[]);
  Reef.add(tank,goby);
  Reef.add(tank,goby);
  const warning=[species[grouper].name+' could eat '+species[goby].name+'.'];
  assert.deepEqual(Reef.predationWarnings(tank,grouper),warning);
  tank.fish=[];
  Reef.add(tank,grouper);
  assert.deepEqual(Reef.predationWarnings(tank,goby),warning);
});

test('invertebrate predation and current fish sizes affect a stocking decision',()=>{
  const tank={...Reef.fresh(),fish:[],inverts:[]};
  Reef.add(tank,'fromia-star');
  assert.match(Reef.predationWarnings(tank,'hymenocera-elegans').join(' '),/could eat Orange Fromia sea star/);
  tank.inverts=[];
  Reef.add(tank,'yellow-tang');
  assert.deepEqual(Reef.predationWarnings(tank,'neon-goby'),[]);
  tank.fish=[];
  Reef.add(tank,'flame-hawkfish');
  assert.match(Reef.predationWarnings(tank,'sexy-shrimp').join(' '),/Flame hawkfish could eat Sexy anemone shrimp/);
});

test('young predators get a growth warning when only adult sizes present a risk',()=>{
  const tank={...Reef.fresh(),fish:[],inverts:[]};
  Reef.add(tank,'gramma');
  assert.deepEqual(Reef.predationWarnings(tank,'calloplesiops-altivelis','young'),
    ['Marine Betta could grow large enough to eat Royal gramma.']);
  assert.deepEqual(Reef.predationWarnings(tank,'calloplesiops-altivelis','mature'),
    ['Marine Betta could eat Royal gramma.']);
});

test('perchers settle between hops, shoalmates travel together and burrow residents hold their openings',()=>{
  const fish=(type,seed=.42)=>({type,seed,born:-120});
  const hawk=fish('flame-hawkfish'),tang=fish('blue-tang'),eel=fish('taenioconger-hassi'),jaw=fish('yellowhead-jawfish');
  const chromis=[fish('chromis',.20),fish('chromis',.64)];
  let rests=0,hops=0,aligned=0,cruising=0,low=Infinity,high=-Infinity,retracted=false;
  const opening=Reef.pose(eel,0);
  for(let t=0;t<160;t+=.25){
    const h=Reef.pose(hawk,t),g=Reef.pose(eel,t),j=Reef.pose(jaw,t);
    const speed=f=>{const a=Reef.pose(f,t),b=Reef.pose(f,t+.1);return Math.hypot(b.x-a.x,(b.y-a.y)*.563,(b.depth-a.depth)*.31)*10;};
    if(speed(hawk)<.0001 && h.stroke<.02)rests++;
    if(speed(hawk)>.01 && h.drive>.5)hops++;
    if(speed(tang)>.002)cruising++;
    const [a,b]=chromis.map(f=>Reef.pose(f,t));
    if(Math.cos(a.yaw-b.yaw)>.9 && Math.abs(a.screenX-b.screenX)<.12)aligned++;
    assert.equal(g.bed,opening.bed);assert.equal(g.burrowX,opening.burrowX);assert.ok(j.pitch<-.8);
    if(g.submerged>g.size*.5/.563)retracted=true;
    low=Math.min(low,g.screenY);high=Math.max(high,g.screenY);
  }
  assert.ok(rests>350 && hops>20 && cruising>450 && aligned>550);
  assert.ok(high-low>.10 && retracted);
});

test('Drifting Reef builds from empty, keeps cycling, and preserves both collections on reopen',()=>{
  const s=Reef.fresh(),personal=JSON.stringify([s.fish,s.inverts]);
  Reef.setDrift(s,true);
  assert.equal(s.drift.fish.length,0);
  let seed=19,arrivals=0,departures=0,seenLeaving=false;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let t=0;t<3600;t+=.5){
    s.time=t;const old=s.drift.fish.slice();
    Reef.tickDrift(s,random);
    assert.ok(s.drift.fish.length<=9);
    if(t>120)assert.ok(s.drift.fish.length>=5);
    for(const f of s.drift.fish){
      if(f.born===t){
        arrivals++;
        const p=Reef.pose(f,t),settled=Reef.pose(f,t+16);
        assert.ok(p.screenX+p.size/2<0 || p.screenX-p.size/2>1);
        assert.ok(settled.screenX>0 && settled.screenX<1);
      }
      if(f.leaveAt===t){
        const p=Reef.pose(f,t+16);
        assert.ok(p.screenX+p.size/2<0 || p.screenX-p.size/2>1);
        if(!seenLeaving){
          const reopened=Reef.restore(JSON.parse(JSON.stringify(s)));
          assert.deepEqual(reopened,s);
          assert.deepEqual(Reef.pose(reopened.drift.fish.find(v=>v.seed===f.seed),t+3),Reef.pose(f,t+3));
          seenLeaving=true;
        }
      }
    }
    departures+=old.filter(f=>!s.drift.fish.some(v=>v.seed===f.seed)).length;
  }
  assert.ok(arrivals>35 && departures>30 && seenLeaving);
  Reef.setDrift(s,false);assert.equal(s.drift,undefined);
  assert.equal(JSON.stringify([s.fish,s.inverts]),personal);
  Reef.setDrift(s,true);assert.equal(s.drift.fish.length,0);
});

test('mobile invertebrates crawl through the edges, settle on separate sites, and cycle independently',()=>{
  const mobile=['shrimp','scuttle','graze','star'];
  for(const [type,animal] of Object.entries(invertebrates).filter(([,v])=>mobile.includes(v.motion))){
    for(const site of [0,6]){
      const f={type,site,born:0,seed:.42,visitor:true};
      const first=Reef.floorPose(f,0),last=Reef.floorPose({...f,leaveAt:400},800);
      for(const p of [first,last])assert.ok(p.x+p.size*.5<0 || p.x-p.size*.5>1,type);
      assert.deepEqual(Reef.floorPose(f,400),Reef.floorPose({...f,visitor:false},400));
      const step=Reef.floorPose(f,1);
      assert.ok(Math.abs(step.x-first.x)>0 && Math.abs(step.x-first.x)<.035);
    }
  }
  const s=Reef.fresh();Reef.setDrift(s,true);assert.deepEqual(s.drift.inverts,[]);
  let seed=21,arrivals=0,departures=0;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let t=0;t<5400;t++){
    s.time=t;const old=s.drift.inverts.slice();Reef.tickDrift(s,random);const crew=s.drift.inverts;
    assert.ok(crew.length<=3 && (t<120 || crew.length>=1));
    assert.equal(new Set(crew.map(f=>f.site)).size,crew.length);
    assert.ok(crew.every(f=>mobile.includes(invertebrates[f.type].motion)));
    arrivals+=crew.filter(f=>f.born===t).length;
    departures+=old.filter(f=>!crew.includes(f)).length;
    if(crew.some(f=>f.leaveAt===t))assert.deepEqual(Reef.restore(JSON.parse(JSON.stringify(s))),s);
  }
  assert.ok(arrivals>15 && departures>12);
});
