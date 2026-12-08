import { SKINS, type NailLook } from './catalog';
import { nailStore, normalizeLook } from './store';
import { textures } from './textures';
const NS='http://www.w3.org/2000/svg';
let serial=0;
const cache=new Map<string,string>();
export function nailPath(shape:NailLook['shape']):string {
 const top:Record<NailLook['shape'],string>={
 round:'M8 130 L8 53 C8 -12 92 -12 92 53 L92 130',
 squoval:'M8 130 L8 28 Q8 8 25 8 H75 Q92 8 92 28 L92 130',
 almond:'M8 130 C6 71 20 14 50 3 C80 14 94 71 92 130',
 ballerina:'M8 130 L23 8 H77 L92 130',
 stiletto:'M8 130 Q7 75 50 1 Q93 75 92 130',
 };
 return top[shape]+' Q50 151 8 130Z';
}
function defs(prefix:string,shape:NailLook['shape'],seed:number):string {
 return `<defs><clipPath id="${prefix}clip"><path d="${nailPath(shape)}"/></clipPath>
 <linearGradient id="${prefix}curve"><stop stop-color="#000" stop-opacity=".68"/><stop offset=".23" stop-color="#000" stop-opacity="0"/><stop offset=".54" stop-color="#fff" stop-opacity=".08"/><stop offset=".8" stop-color="#000" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".68"/></linearGradient>
 <linearGradient id="${prefix}gloss"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff9e8" stop-opacity=".65"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
 <linearGradient id="${prefix}metal" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#6f481b"/><stop offset=".3" stop-color="#f9df8e"/><stop offset=".55" stop-color="#ad8237"/><stop offset=".75" stop-color="#fff0ad"/><stop offset="1" stop-color="#a57828"/></linearGradient>
 <filter id="${prefix}noise"><feTurbulence type="fractalNoise" baseFrequency=".13" numOctaves="2" seed="${seed+3}"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="discrete" tableValues="0 0 0 0 1"/><feFuncG type="discrete" tableValues="0 0 0 0 1"/><feFuncB type="discrete" tableValues="0 0 0 0 1"/></feComponentTransfer></filter>
 <mask id="${prefix}foil"><rect width="100" height="160" filter="url(#${prefix}noise)"/></mask></defs>`;
}
/** Cached source uses local placeholders; every live instance gets unique SVG ids. */
export function nailLayers(styleId:string,shape:NailLook['shape'],length:NailLook['length'],seed=0,prefix=`nl${serial++}-`):string {
 const id=Object.prototype.hasOwnProperty.call(textures,styleId)?styleId:'rug';
 const key=`${id}/${shape}/${length}/${seed}`;
 let source=cache.get(key);
 if(!source) {
 const y={s:32,m:17,l:0}[length], sy=(145-y)/141;
 source=`<g transform="translate(0 ${y}) scale(1 ${sy})">${defs('@',shape,seed)}
 <path data-layer="bed-shadow" d="${nailPath(shape)}" fill="#291c16" stroke="#593b2c" stroke-width="3"/>
 <g clip-path="url(#@clip)"><g data-layer="base"><rect width="100" height="160" fill="#c9ad8c"/></g><g data-layer="texture">${textures[id](100,160,seed)}</g>
 ${['jewelbox','baroque','celestial','faberge','gothic'].includes(id)?'<g data-layer="gold-leaf" fill="url(#@metal)" mask="url(#@foil)" opacity=".55"><rect x="14" y="19" width="14" height="13"/><rect x="73" y="116" width="15" height="19"/></g>':''}<g data-layer="curvature"><rect width="100" height="160" fill="url(#@curve)"/></g>
 <g data-layer="gloss" opacity="${id==='sweater'?'.1':'.64'}"><path d="M28 24 C18 42 21 92 28 107 C35 91 38 45 34 25Z" fill="url(#@gloss)"/><ellipse cx="72" cy="35" rx="2" ry="12" fill="#fff7df" opacity=".6"/></g>
 <g data-layer="rim"><path d="${nailPath(shape)}" fill="none" stroke="#fff1d4" stroke-opacity=".38" stroke-width="1.5"/></g></g></g>`;
 if(cache.size>500) cache.delete(cache.keys().next().value!);
 cache.set(key,source);
 }
 return source.split('@').join(prefix);
}
function skinDefs(p:string):string {return `<defs><linearGradient id="${p}skin"><stop stop-color="#352015" stop-opacity=".65"/><stop offset=".15" stop-color="#713d2a" stop-opacity=".26"/><stop offset=".4" stop-color="#fff5dc" stop-opacity=".28"/><stop offset=".65" stop-color="#fff4da" stop-opacity=".13"/><stop offset="1" stop-color="#432316" stop-opacity=".5"/></linearGradient><radialGradient id="${p}blush"><stop stop-color="#ad5145" stop-opacity=".2"/><stop offset="1" stop-color="#ad5145" stop-opacity="0"/></radialGradient><linearGradient id="${p}fade" x2="0" y2="1"><stop offset=".64" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="${p}fadeMask"><rect width="100" height="290" fill="url(#${p}fade)"/></mask></defs>`;}
function fingerSkin(p:string):string {return `<g data-layer="skin" mask="url(#${p}fadeMask)"><path d="M2 290 L5 84 Q1 19 50 17 Q99 19 95 84 L98 290Z" fill="var(--finger-skin)"/><path d="M2 290 L5 84 Q1 19 50 17 Q99 19 95 84 L98 290Z" fill="url(#${p}skin)"/><ellipse cx="50" cy="91" rx="49" ry="76" fill="url(#${p}blush)"/><g stroke="#714a36" stroke-opacity=".2" fill="none" stroke-width=".7"><path d="M13 181 Q49 174 86 183 M15 187 Q50 181 85 189 M17 193 Q50 188 82 195"/></g></g>`;}
export function fingerMarkup(style:string,look:NailLook,seed:number,p:string):string {
 return `${skinDefs(p)}${fingerSkin(p)}<g data-nail="">${nailLayers(style,look.shape,look.length,seed,p+'n-')}</g><path data-layer="cuticle" d="M10 136 Q50 154 90 136" fill="none" stroke="var(--finger-skin)" stroke-width="4"/><path d="M12 139 Q50 157 88 139" fill="none" stroke="#fff1da" stroke-opacity=".18" stroke-width="1.4"/>`;
}
const thumbs=new Map<string,string>();
export function thumbnail(style:string,w:number,h:number,shape:NailLook['shape']='almond',length:NailLook['length']='m',skin=0):string {
 w=Math.max(1,Math.min(2048,Math.round(w)||70)); h=Math.max(1,Math.min(2048,Math.round(h)||90));
 const key=`${style}/${w}/${h}/${shape}/${length}/${skin}`;
 const prior=thumbs.get(key); if(prior) return prior;
 const l=normalizeLook({...nailStore.get(),shape,length,skin});
 const p=`thumb-${style.replace(/[^a-z]/g,'')}-${w}-${h}-${shape}-${length}-${skin}-`;
 const source=`<svg xmlns="${NS}" width="${w}" height="${h}" viewBox="0 0 110 166" style="--finger-skin:${SKINS[l.skin]}" aria-hidden="true"><g transform="translate(5 5)">${fingerMarkup(style,l,0,p)}</g></svg>`;
 if(thumbs.size>300) thumbs.delete(thumbs.keys().next().value!);
 thumbs.set(key,source); return source;
}
export const nailThumb=(styleId:string,w:number,h:number):string=>thumbnail(styleId,w,h);
export type FingerPose='table-left'|'table-right'|'tryon'|'win'|'title';
type Live={update:(l:NailLook)=>void; connected:boolean};
const live=new Map<SVGSVGElement,Live>();
let observer:MutationObserver|undefined;
function watch(svg:SVGSVGElement,update:(l:NailLook)=>void) {
 live.set(svg,{update,connected:svg.isConnected});
 if(!observer) {
 observer=new MutationObserver(()=>{ for(const [el,item] of live) { if(el.isConnected) item.connected=true; else if(item.connected) live.delete(el); } });
 observer.observe(document.documentElement,{childList:true,subtree:true});
 nailStore.subscribe(l=>{ for(const [el,item] of live) { if(item.connected&&!el.isConnected) live.delete(el); else item.update(l); } });
 }
}
/** Release a deliberately detached renderer before it has ever been mounted. */
export function updateFingertips(svg:SVGSVGElement,look:NailLook):void { live.get(svg)?.update(normalizeLook(look)); }
export function releaseFingertips(svg:SVGSVGElement):void { live.delete(svg); }
export function fingertips(opts:{pose:FingerPose;width:number;height:number;look?:NailLook}):SVGSVGElement {
 const svg=document.createElementNS(NS,'svg');
 svg.setAttribute('xmlns',NS); svg.setAttribute('viewBox','0 0 300 230');
 svg.setAttribute('width',String(opts.width)); svg.setAttribute('height',String(opts.height));
 svg.setAttribute('preserveAspectRatio',opts.pose==='table-left'?'xMinYMax meet':opts.pose==='table-right'||opts.pose==='title'?'xMaxYMax meet':'xMidYMax meet'); svg.setAttribute('aria-hidden','true');
 svg.style.pointerEvents='none'; svg.style.overflow='hidden'; svg.dataset.pose=opts.pose;
 const placements:Record<FingerPose,number[][]>={
 tryon:[[61,108, .47,-7,1],[105,58,.51,0,2],[151,88,.49,5,3],[198,153,.40,10,4]],
 win:[[85,120,.48,-9,1],[126,77,.52,0,2],[172,112,.48,8,3]],
 title:[[177,103,.47,-23,1],[220,132,.43,-13,2]],
 'table-left':[[2,179,.32,-32,0],[35,170,.35,-28,1],[70,180,.32,-22,2]],
 'table-right':[[201,180,.32,22,7],[232,170,.35,28,8],[266,179,.32,32,9]],
 };
 const p=`fingertips-${serial++}-`;
 let last=normalizeLook(opts.look??nailStore.get());
 const nodes=placements[opts.pose].map(([x,y,s,a,f],i)=>{
 const g=document.createElementNS(NS,'g'); g.dataset.finger=String(f);
 g.setAttribute('transform',`translate(${x} ${y}) rotate(${a}) scale(${s})`);
 g.style.setProperty('--finger-skin',SKINS[last.skin]);
 g.innerHTML=fingerMarkup(last.styles[last.perFinger[f]]||last.styles[0],last,f,p+i+'-'); svg.append(g);return g;
 });
 const update=(l:NailLook)=>{
 nodes.forEach((g,i)=>{ const f=placements[opts.pose][i][4];
 if(l.skin!==last.skin) g.style.setProperty('--finger-skin',SKINS[l.skin]);
 const style=l.styles[l.perFinger[f]]||l.styles[0],old=last.styles[last.perFinger[f]]||last.styles[0];
 if(style!==old||l.shape!==last.shape||l.length!==last.length) g.querySelector('[data-nail]')!.innerHTML=nailLayers(style,l.shape,l.length,f,p+i+'-n-');
 }); last=normalizeLook(l);
 };
 watch(svg,update); return svg;
}
