import assert from 'node:assert/strict';
import { NAIL_STYLES, type NailLook } from '../src/nails/catalog';
import { nailStore, normalizeLook, STORAGE_KEY } from '../src/nails/store';
import { nailThumb, nailLayers, nailPath } from '../src/nails/render';
import { textures } from '../src/nails/textures';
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
