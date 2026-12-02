'use strict';

// The offline surf mix contains a seamless stereo loop.
function makeWaterLoop(context){
  const encoded=typeof module==='undefined'?reefWaterRecording:require('./Art/water-recording.js');
  const recording=atob(encoded);
  const buffer=context.createBuffer(2,recording.length/2,24000);
  const levels=new Float32Array(256);
  // The recording was encoded at eight times the listening level to retain quiet surf.
  for(let byte=0;byte<256;byte++){
    const code=(~byte)&255,magnitude=(((code&15)*8+132)<<((code>>4)&7))-132;
    levels[byte]=(code&128?-magnitude:magnitude)/(32768*8);
  }
  for(let channel=0;channel<2;channel++){
    const samples=buffer.getChannelData(channel);
    for(let i=0;i<samples.length;i++)samples[i]=levels[recording.charCodeAt(i*2+channel)];
  }
  return buffer;
}

function waterPlayer(){
  let context,gain,source,timer,wanted=false;
  return {
    get playing(){return wanted && context?.state==='running';},
    async set(on){
      wanted=on;clearTimeout(timer);
      if(!context && !on)return;
      if(!context){
        context=new AudioContext();
        gain=context.createGain();gain.gain.value=0;gain.connect(context.destination);
        source=context.createBufferSource();source.buffer=makeWaterLoop(context);
        source.loop=true;source.connect(gain);source.start();
      }
      if(on){
        await context.resume();
        if(!wanted)return;
      }
      const now=context.currentTime;
      gain.gain.setTargetAtTime(on ? 1 : 0,now,on ? 1.2 : .15);
      if(!on)timer=setTimeout(()=>{if(!wanted)context.suspend().catch(()=>{});},1100);
    }
  };
}
if(typeof module!=='undefined')module.exports={makeWaterLoop};
