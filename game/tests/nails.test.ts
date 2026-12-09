import assert from 'node:assert/strict';
import { NAIL_STYLES, SKINS, type NailLook } from '../src/nails/catalog';
import { nailStore, normalizeLook, STORAGE_KEY } from '../src/nails/store';
import { nailThumb, nailLayers, nailPath, nailSVG, handSVG, HAND_ANCHOR, HAND_VIEWBOX, fingertips, fingerSlotsForPose, releaseFingertips } from '../src/nails/render';
import { textures, setTextures } from '../src/nails/textures';
const expected=['rug','leopard','animal','jewelbox','baroque','nouveau','paisley','gothic','sweater','celestial','tortoise','cameo','stained','vintagexmas','evileye','masters','botanical','faberge','folk','tarot'];
assert.deepEqual(NAIL_STYLES.map(s=>s.id),expected);
assert.deepEqual(NAIL_STYLES.map(s=>s.rank),Array.from({length:20},(_,i)=>i+1));
assert.deepEqual(NAIL_STYLES.map(s=>s.tier),['华','雅','雅','绝','华','华','绝','珍','雅','珍','雅','绝','珍','绝','雅','华','绝','绝','珍','华']);
assert.deepEqual(Object.keys(textures),expected);
assert.equal(STORAGE_KEY,'skill-mahjong-nails-v1');
function validSvg(svg:string){
 const ids=Array.from(svg.matchAll(/\bid="([^"]+)"/g),m=>m[1]);
 assert.equal(new Set(ids).size,ids.length,'SVG ids are unique');
 for(const m of svg.matchAll(/url\(#([^)]*)\)/g))assert.ok(ids.includes(m[1]),`Missing ${m[1]}`);
 const stack:string[]=[];
 for(const m of svg.matchAll(/<(\/?)([\w:-]+)([^>]*?)(\/?)>/g)) {
  const [,closing,name,attributes,selfClosing]=m;
  if(closing){assert.equal(stack.pop(),name,'SVG elements are balanced');continue;}
  const rest=attributes.replace(/[\w:-]+\s*=\s*"[^"]*"/g,'').trim();
  assert.equal(rest,'','XML attributes require quoted values');
  if(!selfClosing)stack.push(name);
 }
 assert.equal(stack.length,0);
 assert.ok(!/<image\b/.test(svg),'No licensed image dependencies');
 assert.ok(!/NaN|undefined|<script|https?:\/\/(?!www.w3.org)/.test(svg));
}
const distinct=new Set<string>();
for(const style of NAIL_STYLES){
 const svg=nailThumb(style.id,70,90);validSvg(svg);distinct.add(svg);
 assert.equal(svg,nailThumb(style.id,70,90),'Thumbnail cache is deterministic');
 for(const shape of ['round','squoval','almond','ballerina','stiletto'] as const){
  for(const length of ['s','m','l'] as const){
   const content=nailLayers(style.id,shape,length,2,'test-');
   validSvg(`<svg xmlns="http://www.w3.org/2000/svg">${content}</svg>`);
   assert.ok(content.includes(nailPath(shape)));
  }
 }
}
assert.equal(distinct.size,20);
assert.notEqual(textures.animal(100,160,0),textures.animal(100,160,1));
assert.notEqual(textures.tarot(100,160,0),textures.tarot(100,160,1));
assert.notEqual(textures.masters(100,160,0),textures.masters(100,160,1));
const normalized=normalizeLook({mode:'alt',styles:['missing','rug','rug','gothic','tarot'],perFinger:[1,15,-2],skin:99,shape:'invalid',length:'xx'});
assert.deepEqual(normalized.styles,['rug','gothic']);assert.equal(normalized.perFinger.length,10);assert.deepEqual(normalized.perFinger.slice(0,3),[1,0,0]);assert.equal(normalized.skin,0);
assert.equal(normalizeLook({mode:'alt',styles:['rug']}).styles.length,2);
assert.deepEqual(normalizeLook({mode:'same',styles:['gothic','rug'],perFinger:Array(10).fill(1)}).perFinger,Array(10).fill(0));
let persisted='';
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(key:string,value:string)=>{assert.equal(key,STORAGE_KEY);persisted=value;}}});
let calls=0;const unsubscribe=nailStore.subscribe(l=>{calls++;l.styles[0]='outside-mutation';});
const look:NailLook={mode:'alt',styles:['rug','gothic'],perFinger:Array.from({length:10},(_,i)=>i%2),shape:'stiletto',length:'l',skin:5};
nailStore.set(look);assert.equal(calls,1);assert.deepEqual(JSON.parse(persisted),look);
look.styles[0]='mutated';assert.equal(nailStore.get().styles[0],'rug');
const clone=nailStore.get();clone.perFinger[0]=1;assert.equal(nailStore.get().perFinger[0],0);
unsubscribe();nailStore.set(nailStore.get());assert.equal(calls,1);
Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('Storage denied');}});
assert.doesNotThrow(()=>nailStore.set(nailStore.get()));
console.log('Nails: exact Top 20, 300 shape/length combinations, SVG references, variants, normalization, persistence, and subscriptions passed.');

// Slot identity must come from anatomy, not from incidental procedural seeds.
for(const style of NAIL_STYLES){
 assert.equal(setTextures[style.id].length,5);
 const designs=Array.from({length:5},(_,slot)=>textures[style.id](100,160,0,slot));
 assert.ok(new Set(designs).size>=3,`${style.id} needs at least three actual paintings`);
 for(let slot=0;slot<5;slot++){
  assert.equal(designs[slot],textures[style.id](100,160,0,slot+5),'Right hand repeats anatomical design');
  const layers=nailLayers(style.id,'almond','m',0,'slots-',slot);
  assert.ok(layers.includes(designs[slot].replaceAll('@','slots-')),'Cache includes slot');
  validSvg(`<svg>${layers}</svg>`);
  validSvg(nailSVG(style.id,slot,normalizeLook(null),50,90));
 }
 assert.equal((nailThumb(style.id,100,81).match(/data-slot=/g)||[]).length,5);
}
assert.notEqual(nailSVG('rug',0,normalizeLook(null),50,90),nailSVG('rug',0,normalizeLook(null),50,90),'Standalone instances have unique IDs');

// Minimal DOM surface exercises the real renderer and subscription callbacks in Node.
// Geometry and SVG reference validity are checked as markup, without a browser.
class SvgNode {
 attrs=new Map<string,string>();dataset:Record<string,string>={};
 style:Record<string,unknown> & {setProperty:(key:string,value:string)=>void}={setProperty:(key,value)=>{this.style[key]=value;}};
 children:SvgNode[]=[];innerHTML='';isConnected=false;
 setAttribute(key:string,value:string){this.attrs.set(key,value);}
 append(node:SvgNode){this.children.push(node);}
 querySelector(){return {set innerHTML(value:string){nailUpdates.push(value);}};}
}
const nailUpdates:string[]=[];
Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{},createElementNS:()=>new SvgNode()}});
Object.defineProperty(globalThis,'MutationObserver',{configurable:true,value:class {observe(){} }});
for(const pose of ['title','table-left','table-right','win','tryon'] as const){
 const svg=fingertips({pose,width:300,height:230,look:normalizeLook(null)});
 const node=svg as unknown as SvgNode;
 assert.deepEqual(node.children.map(g=>Number(g.dataset.finger)),fingerSlotsForPose(pose));
 assert.ok(new Set(node.children.map(g=>g.dataset.slot)).size>=2);
 for(const g of node.children)validSvg(`<svg>${g.innerHTML}</svg>`);
 releaseFingertips(svg);
}
assert.deepEqual(fingerSlotsForPose('tryon'),[1,2,3,4]);
const left=fingertips({pose:'table-left',width:300,height:230});
const right=fingertips({pose:'table-right',width:300,height:230});
const leftNodes=(left as unknown as SvgNode).children,rightNodes=(right as unknown as SvgNode).children;
assert.deepEqual(rightNodes.map(g=>g.dataset.slot),leftNodes.map(g=>g.dataset.slot));
leftNodes.forEach((g,i)=>{
 const parse=(node:SvgNode)=>Array.from(node.attrs.get('transform')!.matchAll(/-?\d+(?:\.\d+)?/g),m=>Number(m[0]));
 const a=parse(g),b=parse(rightNodes[i]);
 assert.equal(a[0]+b[0],300);assert.equal(a[1],b[1]);assert.equal(a[2],-b[2]);assert.equal(a[3],-b[3]);assert.equal(a[4],b[4]);
});
releaseFingertips(left);releaseFingertips(right);
assert.deepEqual(HAND_ANCHOR,{x:135,y:102});
assert.equal(HAND_VIEWBOX,'0 0 340 360');
for(const pose of ['pinch','rest'] as const){
 const l=normalizeLook({mode:'alt',styles:['rug','gothic'],perFinger:[0,0,0,0,0,1,0,1,0,1]});
 const hand=handSVG({look:l,pose,width:340,height:360});
 const node=hand as unknown as SvgNode;
 validSvg(`<svg>${node.innerHTML}</svg>`);
 assert.equal(node.attrs.get('viewBox'),HAND_VIEWBOX);
 assert.equal(node.dataset.anchorX,String(HAND_ANCHOR.x));assert.equal(node.dataset.anchorY,String(HAND_ANCHOR.y));
 assert.deepEqual(Array.from(node.innerHTML.matchAll(/data-finger="(\d+)" data-slot="(\d+)"/g),m=>[+m[1],+m[2]]),[[5,0],[6,1],[7,2],[8,3],[9,4]]);
 for(let slot=0;slot<5;slot++)assert.ok(node.innerHTML.includes(textures[l.styles[l.perFinger[slot+5]]](100,160,slot,slot)),'Hand respects per-finger A/B style and anatomical design');
 const before=node.innerHTML;
 nailStore.set(normalizeLook({styles:['folk'],skin:4,shape:'round',length:'s'}));
 assert.notEqual(node.innerHTML,before);assert.equal(node.style['--finger-skin'],SKINS[4]);
 assert.ok(node.innerHTML.includes(nailPath('round')));
 releaseFingertips(hand);
 const released=node.innerHTML;nailStore.set(normalizeLook(null));assert.equal(node.innerHTML,released);
}
const liveTips=fingertips({pose:'tryon',width:300,height:230,look:normalizeLook(null)});
nailUpdates.length=0;
nailStore.set(normalizeLook({mode:'alt',styles:['rug','gothic'],perFinger:[0,1,0,1,0,0,0,0,0,0],shape:'round'}));
assert.equal(nailUpdates.length,4);
[1,2,3,4].forEach((slot,i)=>{
 const painting=textures[slot%2?'gothic':'rug'](100,160,slot,slot);
 const source=nailUpdates[i].replace(/fingertips-\d+-\d+-n-/g,'@');
 assert.ok(source.includes(painting),'Live A/B updates keep slot-specific designs');
});
releaseFingertips(liveTips);
console.log('Nail sets: 100 slot designs, mirrored anatomy, cache isolation, five-nail previews, live A/B fingertips, standalone tips and anchored live hands passed.');
