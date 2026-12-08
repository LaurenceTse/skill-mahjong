import { NAIL_STYLES, type NailLook } from './catalog';
export const STORAGE_KEY = 'skill-mahjong-nails-v1';
const defaults = (): NailLook => ({ mode:'same', styles:['rug'], perFinger:Array(10).fill(0), shape:'almond', length:'m', skin:0 });
export function normalizeLook(value: unknown): NailLook {
 const d=defaults();
 if (!value || typeof value !== 'object') return d;
 const l=value as Partial<NailLook>;
 d.mode=l.mode==='alt'?'alt':'same';
 if (Array.isArray(l.styles)) d.styles=[...new Set(l.styles.filter(x=>NAIL_STYLES.some(s=>s.id===x)))].slice(0,d.mode==='alt'?2:1);
 if (!d.styles.length) d.styles=['rug'];
 if (d.mode==='alt' && d.styles.length===1) d.styles.push(NAIL_STYLES.find(s=>s.id!==d.styles[0])!.id);
 d.perFinger=Array.from({length:10},(_,i)=>d.mode==='alt' && l.perFinger?.[i]===1?1:0);
 if (['round','squoval','almond','ballerina','stiletto'].includes(l.shape as string)) d.shape=l.shape!;
 if (['s','m','l'].includes(l.length as string)) d.length=l.length!;
 if (Number.isInteger(l.skin) && l.skin!>=0 && l.skin!<=5) d.skin=l.skin!;
 return d;
}
const copy=(l:NailLook):NailLook=>({...l,styles:[...l.styles],perFinger:[...l.perFinger]});
let current=defaults();
try { current=normalizeLook(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || 'null')); } catch { /* Unavailable storage uses the in-memory look. */ }
const listeners=new Set<(l:NailLook)=>void>();
export const nailStore={
 get:()=>copy(current),
 set(l:NailLook) { current=normalizeLook(l); try { globalThis.localStorage?.setItem(STORAGE_KEY,JSON.stringify(current)); } catch { /* Private browsing / quota: selection remains usable. */ } for(const fn of listeners) fn(copy(current)); },
 subscribe(fn:(l:NailLook)=>void) { listeners.add(fn); return ()=>{listeners.delete(fn);}; }
};
if (typeof window!=='undefined') window.addEventListener('storage',e=>{ if(e.key===STORAGE_KEY) { try { current=normalizeLook(JSON.parse(e.newValue||'null')); for(const fn of listeners) fn(copy(current)); } catch { /* Ignore malformed cross-tab data. */ } } });
