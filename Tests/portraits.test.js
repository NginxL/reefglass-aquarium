'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {species}=require('../Aquarium/tank.js');

const artDir=path.join(__dirname,'..','Aquarium','Art');
const localFishPath=path.join(artDir,'local-fish.js');

// Embedded portraits live in local-fish.js as a browser global. Read the
// source and collect the keys without executing it (it touches `window`).
function embeddedPortraitKeys(){
  const src=fs.readFileSync(localFishPath,'utf8');
  const keys=new Set();
  const re=/["']([a-z0-9-]+)["']\s*:\s*"data:image\/webp;base64,/g;
  let m;
  while((m=re.exec(src)))keys.add(m[1]);
  return keys;
}

test('every fish has an embedded portrait and a standalone WebP on disk',()=>{
  const embedded=embeddedPortraitKeys();
  const missingWebp=[];
  const missingEmbedded=[];
  for(const type of Object.keys(species)){
    const webp=path.join(artDir,type+'.webp');
    if(!fs.existsSync(webp))missingWebp.push(type);
    if(!embedded.has(type))missingEmbedded.push(type);
  }
  assert.deepEqual(missingWebp,[],'missing WebP portraits: '+missingWebp.join(', '));
  assert.deepEqual(missingEmbedded,[],'missing embedded portraits: '+missingEmbedded.join(', '));
});