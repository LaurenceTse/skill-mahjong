import assert from 'node:assert/strict';
import { audio, relativeSeat } from '../src/audio/index';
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
const originalSetTimeout=globalThis.setTimeout;
const originalRandom=Math.random;
const originalNow=Date.now;
let now=100000;
Date.now=()=>now;
const originalFetch=globalThis.fetch;
const originalWindow=globalThis.window;
const manifest={personas:Object.fromEntries(['me','bailu','kiki','laozhou'].map(id=>[id,{
 urge:{default:[`${id}/urge.m4a`]},urgeReply:{default:[`${id}/urgeReply.m4a`]},
 hu_from_shang:{default:[`${id}/hu-shang.m4a`]},hu_from_dui:{default:[`${id}/hu-dui.m4a`]},
 discard:{0:[`${id}/discard.m4a`]},peng:{default:[`${id}/peng.m4a`]},hu:{default:[`${id}/hu.m4a`]},
 dealIn:{default:[`${id}/dealIn.m4a`]},bePeng:{default:[`${id}/bePeng.m4a`]},gasp:{default:[`${id}/gasp.m4a`]},
}]))};
(globalThis as any).window={AudioContext:Context};
globalThis.fetch=(async(url:string)=>({ok:true,json:async()=>manifest,arrayBuffer:async()=>new ArrayBuffer(2)})) as any;
const flush=()=>new Promise<void>(resolve=>setImmediate(resolve));
try {
 audio.init();audio.init();audio.setCast(['me','bailu','kiki','laozhou']);await flush();
 assert.equal((audio as any).cast[0],'me');
 for(let seat=0;seat<4;seat++){
   assert.equal(relativeSeat(seat,(seat+3)%4),'shang');
   assert.equal(relativeSeat(seat,(seat+2)%4),'dui');
   assert.equal(relativeSeat(seat,(seat+1)%4),'xia');
   assert.equal(relativeSeat(seat,seat),undefined);
 }
 assert.equal(relativeSeat(0,99),undefined);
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
 const loaded:string[]=[];const originalLoad=internal.load.bind(audio);
 internal.load=(id:string,file:string)=>{loaded.push(file);return originalLoad(id,file);};
 // Relative targeting uses the specific group; missing xia falls back to plain hu.
 for(const [target,expected] of [[3,'hu-shang.m4a'],[2,'hu-dui.m4a'],[1,'hu.m4a'] ] as const){
   const spoken=audio.say(0,'hu',undefined,{target});await flush();
   assert.equal(loaded.at(-1),`me/${expected}`);
   assert.equal(playing.size,1);[...playing][0].end();await spoken;
 }
 Math.random=()=>0;
 // Human can react to dealing in, and reactions cannot overlap a pending call.
 audio.setCast([null,'bailu','kiki','laozhou']);
 const call=audio.say(1,'hu');const reaction=audio.react('hu',{initiator:1,target:0});
 await flush();assert.equal(playing.size,1);assert.equal(internal.active.reaction,false);
 [...playing][0].end();await call;await flush();assert.equal(playing.size,1);assert.equal(internal.active.reaction,true);
 [...playing][0].end();await reaction;
 await audio.react('peng',{initiator:1,target:2});assert.equal(playing.size,0,'global reaction cooldown');
 now+=2500;
 // Same persona is excluded for the next two events.
 await audio.react('hu',{initiator:1,target:0});assert.equal(playing.size,0);
 const again=audio.react('hu',{initiator:1,target:0});await flush();assert.equal(playing.size,1);
 [...playing][0].end();await again;
 // A call preempts a reaction; a muted decision suppresses even human reactions.
 now+=2500;audio.humanDeciding=true;
 await audio.react('hu',{initiator:1,target:0});assert.equal(playing.size,0);
 // Force no reply so throttling tests do not use real timers.
 Math.random=()=>.9;
 const urge=audio.urge();await flush();assert.equal(playing.size,1,'urge allowed while deciding');
 [...playing][0].end();await urge;
 await audio.urge();assert.equal(playing.size,0,'12 second throttle');
 now+=12000;const secondUrge=audio.urge();await flush();assert.equal(playing.size,1);
 [...playing][0].end();await secondUrge;
 now+=12000;await audio.urge();assert.equal(playing.size,0,'two urges per decision');
 audio.humanDeciding=false;audio.humanDeciding=true;
 const resetUrge=audio.urge();await flush();assert.equal(playing.size,1,'new decision resets budget');
 [...playing][0].end();await resetUrge;
 // Reply is delayed, and becomes stale when a new decision starts.
 const timers:(()=>void)[]=[];
 globalThis.setTimeout=((fn:()=>void,ms:number)=>{assert.equal(ms,1200);timers.push(fn);return 1;}) as any;
 for(const stale of [false,true]) {
   now+=12000;audio.humanDeciding=false;audio.humanDeciding=true;Math.random=()=>0;
   const nag=audio.urge();await flush();assert.equal(playing.size,1);
   [...playing][0].end();await flush();assert.equal(timers.length,1);
   if(stale){audio.humanDeciding=false;audio.humanDeciding=true;}
   timers.shift()!();await flush();
   assert.equal(playing.size,stale?0:1,'reply respects decision identity');
   if(!stale){assert.equal(loaded.at(-1),'me/urgeReply.m4a');[...playing][0].end();}
   await nag;
 }
 audio.humanDeciding=false;
 console.log('Audio runtime: priority, promises, claim suppression, mute, missing clips, -8/-9dB ducking passed');
} finally {
 audio.humanDeciding=false;globalThis.setTimeout=originalSetTimeout;Math.random=originalRandom;Date.now=originalNow;audio.suspend();globalThis.fetch=originalFetch;(globalThis as any).window=originalWindow;
}
