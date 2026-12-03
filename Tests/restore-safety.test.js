'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Reef}=require('../Aquarium/tank.js');

test('invalid saves and invalid tank clocks reopen as a fresh reef',()=>{
  for(const save of [null,42,'tank',false])assert.deepEqual(Reef.restore(save),Reef.fresh());
  for(const time of [-1,NaN]){
    assert.deepEqual(Reef.restore({version:2,time,fish:[]}),Reef.fresh());
  }
});

test('restore drops invalid fish before keeping the first 36 valid residents',()=>{
  const fish=Array.from({length:40},(_,i)=>({type:'gramma',seed:i/40,born:0,stage:'mature'}));
  const invalid=[{...fish[0],seed:NaN},{...fish[0],born:NaN}];
  const tank=Reef.restore({version:2,time:10,fish:[...invalid,...fish]});
  assert.deepEqual(tank.fish,fish.slice(0,36));
});

test('restore keeps only the first invertebrate at each valid site',()=>{
  const first={type:'trochus',seed:.2,born:0,site:0};
  const last={...first,site:Reef.invertLimit-1};
  const inverts=[first,{...first,seed:.7},{...first,site:-1},{...first,site:Reef.invertLimit},last];
  assert.deepEqual(Reef.restore({version:2,time:10,fish:[],inverts}).inverts,[first,last]);
});

test('restore filters invalid drift visitors and keeps valid fish and invertebrates',()=>{
  const fish={type:'gramma',seed:.3,born:1};
  const invert={type:'trochus',site:0,seed:.4,born:2};
  const drift={
    fish:[null,{...fish,type:'unknown'},{...fish,seed:1.1},{...fish,born:11},fish],
    inverts:[null,{...invert,site:-1},{...invert,seed:NaN},{...invert,born:11},invert]
  };
  const tank=Reef.restore({version:2,time:10,fish:[],drift});
  assert.deepEqual(tank.drift.fish,[{...fish,stage:'mature',visitor:true}]);
  assert.deepEqual(tank.drift.inverts,[{...invert,visitor:true}]);
});
