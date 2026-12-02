'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {species}=require('../Aquarium/tank.js');

const artDir=path.join(__dirname,'..','Aquarium','Art');
const localFishPath=path.join(artDir,'local-fish.js');

// Evaluate the bundled browser script with a stub `window` and return the
// populated `window.localFishSkins` map. This only records keys that are
// actually executed (comments and non-executed text are ignored).
function embeddedPortraits(){
  const src=fs.readFileSync(localFishPath,'utf8');
  const sandbox={ window:{} };
  vm.createContext(sandbox);
  vm.runInContext(src,sandbox);
  return sandbox.window.localFishSkins||{};
}

// A valid WebP starts with the RIFF container and a WEBP form type.
function isWebp(bytes){
  return bytes.length>12
    && bytes.toString('ascii',0,4)==='RIFF'
    && bytes.toString('ascii',8,12)==='WEBP';
}

function decodeDataUrl(dataUrl){
  const comma=dataUrl.indexOf(',');
  if(comma<0)return null;
  const meta=dataUrl.slice(0,comma);
  const body=dataUrl.slice(comma+1);
  if(!/;base64$/i.test(meta))return null;
  return Buffer.from(body,'base64');
}

test('every fish has a decodable embedded portrait and a standalone WebP on disk',()=>{
  const embedded=embeddedPortraits();
  const missingWebp=[];
  const badEmbedded=[];
  for(const type of Object.keys(species)){
    const webp=path.join(artDir,type+'.webp');
    if(!fs.existsSync(webp)||!isWebp(fs.readFileSync(webp)))missingWebp.push(type);
    const dataUrl=embedded[type];
    const bytes=typeof dataUrl==='string'?decodeDataUrl(dataUrl):null;
    if(!bytes||!isWebp(bytes))badEmbedded.push(type);
  }
  assert.deepEqual(missingWebp,[],'missing or invalid WebP portraits: '+missingWebp.join(', '));
  assert.deepEqual(badEmbedded,[],'missing or invalid embedded portraits: '+badEmbedded.join(', '));
});