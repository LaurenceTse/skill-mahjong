import assert from 'node:assert/strict';
import { audio } from '../src/audio/index';
class Param {
 value=1; events:number[]=[];
 setValueAtTime(v:number){this.value=v;this.events.push(v);return this;}
 linearRampToValueAtTime(v:number){this.value=v;this.events.push(v);return this;}
 exponentialRampToValueAtTime(v:number){this.value=v;return this;}
 setTargetAtTime(v:number){this.value=v;return this;}
 cancelScheduledValues(){return this;}
 cancelAndHoldAtTime(){return this;}
}
class Node {
 gain=new Param();frequency=new Param();Q=new Param();pan=new Param();threshold=new Param();knee=new Param();ratio=new Param();attack=new Param();release=new Param();
 buffer:unknown;type='';onended:(()=>void)|null=null;
 connect(n:Node){return n;}disconnect(){}start(){playing.add(this);}stop(){playing.delete(this);}end(){playing.delete(this);this.onended?.();}
}
const playing=new Set<Node>();
class Context {
 currentTime=0;sampleRate=8000;state='running';destination=new Node();
 createGain(){return new Node();}createDynamicsCompressor(){return new Node();}createBiquadFilter(){return new Node();}
 createConvolver(){return new Node();}createStereoPanner(){return new Node();}createBufferSource(){return new Node();}createOscillator(){return new Node();}
 createBuffer(ch:number,len:number){const d=Array.from({length:ch},()=>new Float32Array(len));return {getChannelData:(c:number)=>d[c]};}
 decodeAudioData(){return Promise.resolve({duration:.6});}resume(){this.state='running';return Promise.resolve();}suspend(){this.state='suspended';return Promise.resolve();}
}
const originalFetch=globalThis.fetch;
const originalWindow=globalThis.window;
const manifest={personas:Object.fromEntries(['narrator','bailu','kiki','laozhou'].map(id=>[id,{
 discard:{0:[`${id}/discard.m4a`]},peng:{default:[`${id}/peng.m4a`]},hu:{default:[`${id}/hu.m4a`]},
 dealIn:{default:[`${id}/dealIn.m4a`]},bePeng:{default:[`${id}/bePeng.m4a`]},gasp:{default:[`${id}/gasp.m4a`]},
}]))};
(globalThis as any).window={AudioContext:Context};
globalThis.fetch=(async(url:string)=>({ok:true,json:async()=>manifest,arrayBuffer:async()=>new ArrayBuffer(2)})) as any;
const flush=()=>new Promise<void>(resolve=>setImmediate(resolve));
try {
 audio.init();audio.init();audio.setCast(['narrator','bailu','kiki','laozhou']);await flush();
 const bot=audio.say(1,'discard',0);await flush();assert.equal(playing.size,1);
 const first=[...playing][0];
 // Human speech preempts bot speech and settles its promise, without overlap.
 const human=audio.say(0,'discard',0);await flush();await bot;assert.equal(playing.size,1);assert.ok(!playing.has(first));
 const internal=audio as any;
 assert.ok(internal.duckBus.gain.events.some((x:number)=>Math.abs(x-10**(-8/20))<1e-6),'voice ducks by -8dB');
 await audio.say(2,'discard',0);assert.equal(playing.size,1,'bot cannot interrupt human');
 [...playing][0].end();await human;
 audio.humanDeciding=true;await audio.say(1,'gasp');await audio.react('hu',{initiator:0,target:1});assert.equal(playing.size,0);
 const discard=audio.say(1,'discard',0);await flush();assert.equal(playing.size,1,'discard remains audible during claim');[...playing][0].end();await discard;
 audio.humanDeciding=false;
 const victory=audio.say(0,'hu');await flush();assert.ok(internal.duckBus.gain.events.some((x:number)=>Math.abs(x-10**(-9/20))<1e-6));
 audio.suspend();await victory;assert.equal(playing.size,0);
 audio.resume();audio.setVolumes({voice:0});await audio.say(0,'discard',0);assert.equal(playing.size,0);
 audio.setVolumes({voice:1});await audio.say(1,'discard',99);await audio.say(1,'ting');assert.equal(playing.size,0);
 console.log('Audio runtime: priority, promises, claim suppression, mute, missing clips, -8/-9dB ducking passed');
} finally {
 audio.suspend();globalThis.fetch=originalFetch;(globalThis as any).window=originalWindow;
}
