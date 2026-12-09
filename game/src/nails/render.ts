import { SKINS, type NailLook } from './catalog';
import { nailStore, normalizeLook } from './store';
import { textures, fingerSlot } from './textures';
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
/** Final argument selects anatomy independently of the procedural seed (defaults to seed). */
export function nailLayers(styleId:string,shape:NailLook['shape'],length:NailLook['length'],seed=0,prefix=`nl${serial++}-`,finger=seed):string {
 const id=Object.prototype.hasOwnProperty.call(textures,styleId)?styleId:'rug';
 const slot=fingerSlot(finger);
 const key=`${id}/${shape}/${length}/${seed}/${slot}`;
 let source=cache.get(key);
 if(!source) {
 const y={s:32,m:17,l:0}[length], sy=(145-y)/141;
 source=`<g transform="translate(0 ${y}) scale(1 ${sy})">${defs('@',shape,seed)}
 <path data-layer="bed-shadow" d="${nailPath(shape)}" fill="#291c16" stroke="#593b2c" stroke-width="3"/>
 <g clip-path="url(#@clip)"><g data-layer="base"><rect width="100" height="160" fill="#c9ad8c"/></g><g data-layer="texture">${textures[id](100,160,seed,slot)}</g>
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
export function fingerMarkup(style:string,look:NailLook,seed:number,p:string,finger=seed):string {
 return `${skinDefs(p)}${fingerSkin(p)}<g data-nail="">${nailLayers(style,look.shape,look.length,seed,p+'n-',finger)}</g><path data-layer="cuticle" d="M10 136 Q50 154 90 136" fill="none" stroke="var(--finger-skin)" stroke-width="4"/><path d="M12 139 Q50 157 88 139" fill="none" stroke="#fff1da" stroke-opacity=".18" stroke-width="1.4"/>`;
}
/** Standalone fingertip; slot is thumb=0 through pinky=4 on either hand. */
export function nailSVG(styleId:string,slot:number,look:NailLook,w:number,h:number):string {
 const l=normalizeLook(look),f=fingerSlot(slot),p=`nail-${serial++}-`;
 return `<svg xmlns="${NS}" width="${dimension(w)}" height="${dimension(h)}" viewBox="0 0 110 190" style="--finger-skin:${SKINS[l.skin]}" aria-hidden="true"><g data-slot="${f}" transform="translate(5 5)">${fingerMarkup(styleId,l,f,p,f)}</g></svg>`;
}
function dimension(n:number):number {return Math.max(1,Math.min(2048,Math.round(n)||1));}
const thumbs=new Map<string,string>();
/** Five nails in anatomical order, with staggered tips and no overlapping paintings. */
export function thumbnail(style:string,w:number,h:number,shape:NailLook['shape']='almond',length:NailLook['length']='m',skin=0):string {
 w=dimension(w);h=dimension(h);
 const l=normalizeLook({...nailStore.get(),shape,length,skin});
 const key=`${style}/${w}/${h}/${l.shape}/${l.length}/${l.skin}`;
 const prior=thumbs.get(key); if(prior) return prior;
 const p=`thumb-${serial++}-`;
 const source=`<svg xmlns="${NS}" width="${w}" height="${h}" viewBox="0 0 290 235" style="--finger-skin:${SKINS[l.skin]}" aria-hidden="true">${[0,1,2,3,4].map(f=>`<g data-slot="${f}" transform="translate(${7+f*56} ${[51,22,7,24,54][f]}) scale(.52)">${fingerMarkup(style,l,f,p+f+'-',f)}</g>`).join('')}</svg>`;
 if(thumbs.size>300) thumbs.delete(thumbs.keys().next().value!);
 thumbs.set(key,source); return source;
}
export const nailThumb=(styleId:string,w:number,h:number):string=>thumbnail(styleId,w,h);
export type FingerPose='table-left'|'table-right'|'tryon'|'win'|'title'|'carry';
const placements:Record<FingerPose,readonly (readonly number[])[]>={
 tryon:[[61,108, .47,-7,1],[105,58,.51,0,2],[151,88,.49,5,3],[198,153,.40,10,4]],
 win:[[85,120,.48,-9,1],[126,77,.52,0,2],[172,112,.48,8,3]],
 title:[[177,103,.47,-23,1],[220,132,.43,-13,2]],
 'table-left':[[2,179,.32,-32,0],[35,170,.35,-28,1],[70,180,.32,-22,2]],
 'table-right':[[298,179,.32,-32,5],[265,170,.35,-28,6],[230,180,.32,-22,7]],
 // 出牌：右手从玩家一侧伸出、手背朝向玩家，指尖扣住牌的下沿（牌位于 x 110–190，下沿 y=100）
 carry:[[190,93,.40,13,8],[84,98,.42,40,5],[106,70,.44,-4,6],[148,66,.45,5,7]],
 };
/** carry 姿势里牌的位置（viewBox 单位）：宽 80，下沿 y=100，水平 110–190 */
export const CARRY_TILE=Object.freeze({x:110,w:80,bottom:100});
/** Global indices preserve A/B selection; right hand reverses geometry, not anatomical slots. */
export function fingerSlotsForPose(pose:FingerPose):number[] {return placements[pose].map(p=>p[4]);}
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
 svg.setAttribute('preserveAspectRatio',opts.pose==='carry'?'none':opts.pose==='table-left'?'xMinYMax meet':opts.pose==='table-right'||opts.pose==='title'?'xMaxYMax meet':'xMidYMax meet'); svg.setAttribute('aria-hidden','true');
 svg.style.pointerEvents='none'; svg.style.overflow='hidden'; svg.dataset.pose=opts.pose;
 const p=`fingertips-${serial++}-`;
 let last=normalizeLook(opts.look??nailStore.get());
 const nodes=placements[opts.pose].map(([x,y,s,a,f],i)=>{
 const g=document.createElementNS(NS,'g'); g.dataset.finger=String(f);g.dataset.slot=String(fingerSlot(f));
 g.setAttribute('transform',`translate(${x} ${y}) rotate(${opts.pose==='table-right'?-a:a}) scale(${opts.pose==='table-right'?-s:s} ${s})`);
 g.style.setProperty('--finger-skin',SKINS[last.skin]);
 g.innerHTML=fingerMarkup(last.styles[last.perFinger[f]]||last.styles[0],last,fingerSlot(f),p+i+'-',f); svg.append(g);return g;
 });
 const update=(l:NailLook)=>{
 nodes.forEach((g,i)=>{ const f=placements[opts.pose][i][4];
 if(l.skin!==last.skin) g.style.setProperty('--finger-skin',SKINS[l.skin]);
 const style=l.styles[l.perFinger[f]]||l.styles[0],old=last.styles[last.perFinger[f]]||last.styles[0];
 if(style!==old||l.shape!==last.shape||l.length!==last.length) g.querySelector('[data-nail]')!.innerHTML=nailLayers(style,l.shape,l.length,fingerSlot(f),p+i+'-n-',f);
 }); last=normalizeLook(l);
 };
 watch(svg,update); return svg;
}

/** Tile centre in the fixed 340 × 360 hand viewBox. In pinch, a 40 × 48 tile
 * occupies x=115..155, y=78..126. Place the tile behind the hand SVG.
 * The anchor stays fixed in rest so animation can change poses without tile drift. */
export const HAND_ANCHOR=Object.freeze({x:135,y:102});
export const HAND_VIEWBOX='0 0 340 360';
export type HandPose='pinch'|'rest';
type HandFinger={slot:number;body:string;x:number;y:number;angle:number;sx:number;sy:number};
// Right dorsum: thumb at viewer's left, pinky at right. Curved, tapering ribbons
// merge beneath the palm; nail transforms compress length for a three-quarter view.
const handFingers:Record<HandPose,readonly HandFinger[]>={
 pinch:[
 {slot:0,body:'M155 252 C127 235 97 216 81 184 C69 160 78 136 93 123 C103 114 115 122 118 134 C121 148 103 158 111 174 Q133 200 172 205Z',x:101,y:133,angle:39,sx:.30,sy:.25},
 {slot:1,body:'M156 211 C151 175 153 145 155 120 C155 107 149 94 153 80 C158 62 177 61 184 77 C193 99 184 118 186 139 L193 212Z',x:168,y:82,angle:-12,sx:.27,sy:.28},
 {slot:2,body:'M191 215 C187 169 193 132 190 105 C183 85 182 65 197 58 C212 51 224 63 224 81 C225 107 219 124 224 148 L230 216Z',x:204,y:76,angle:-18,sx:.29,sy:.30},
 {slot:3,body:'M228 226 C224 192 228 167 230 143 C224 120 225 93 239 87 C254 79 265 93 264 111 C266 140 257 157 262 180 L267 230Z',x:245,y:104,angle:-13,sx:.27,sy:.28},
 {slot:4,body:'M261 242 C262 215 268 199 269 180 C263 160 264 143 275 138 C289 131 299 143 297 159 C297 181 288 204 292 224 L289 250Z',x:281,y:154,angle:-12,sx:.23,sy:.25},
 ],
 rest:[
 {slot:0,body:'M151 253 C120 240 88 220 66 193 C52 176 44 150 57 140 C70 129 83 146 88 160 C96 180 115 194 164 205Z',x:65,y:153,angle:-38,sx:.32,sy:.29},
 {slot:1,body:'M150 215 C141 176 129 137 116 102 C110 83 108 64 121 60 C137 54 144 69 148 88 C156 120 170 161 183 207Z',x:128,y:77,angle:-20,sx:.28,sy:.33},
 {slot:2,body:'M186 214 C180 164 178 116 174 73 C173 51 179 36 193 37 C208 38 210 56 208 76 L222 213Z',x:192,y:57,angle:-5,sx:.29,sy:.34},
 {slot:3,body:'M224 222 C225 173 232 136 233 103 C232 83 237 66 251 68 C266 70 266 87 263 106 C258 142 260 179 263 224Z',x:249,y:88,angle:7,sx:.27,sy:.32},
 {slot:4,body:'M260 239 C267 211 284 182 288 162 C290 145 296 132 307 136 C321 141 315 158 311 175 L290 247Z',x:302,y:153,angle:20,sx:.23,sy:.28},
 ],
};
/** Live, elegant right hand. Call releaseFingertips to dispose before mounting;
 * mounted hands are automatically released when removed, like fingertips(). */
export function handSVG(opts:{look:NailLook;pose:HandPose;width:number;height:number}):SVGSVGElement {
 const svg=document.createElementNS(NS,'svg');
 svg.setAttribute('xmlns',NS);svg.setAttribute('viewBox',HAND_VIEWBOX);
 svg.setAttribute('width',String(dimension(opts.width)));svg.setAttribute('height',String(dimension(opts.height)));
 svg.setAttribute('aria-hidden','true');svg.dataset.pose=opts.pose;
 svg.dataset.anchorX=String(HAND_ANCHOR.x);svg.dataset.anchorY=String(HAND_ANCHOR.y);
 svg.style.pointerEvents='none';
 const p=`hand-${serial++}-`;
 const draw=(value:NailLook)=>{
 const l=normalizeLook(value);
 svg.style.setProperty('--finger-skin',SKINS[l.skin]);
 const palm='M143 360 L140 298 C138 273 122 251 125 224 C127 202 150 191 171 194 Q221 185 270 211 C298 227 297 255 281 281 Q267 307 267 360Z';
 svg.innerHTML=`${skinDefs(p)}<defs><linearGradient id="${p}palm" x1="0" y1="0" x2="1" y2=".3"><stop stop-color="#482a1b" stop-opacity=".28"/><stop offset=".45" stop-color="#fff4dc" stop-opacity=".15"/><stop offset="1" stop-color="#482a1b" stop-opacity=".3"/></linearGradient></defs>
 <g data-layer="hand-skin" fill="var(--finger-skin)" stroke="#714a36" stroke-opacity=".22" stroke-width="1.2">${handFingers[opts.pose].map(f=>`<path d="${f.body}"/><path d="${f.body}" fill="url(#${p}palm)" stroke="none"/>`).join('')}<path d="${palm}"/><path d="${palm}" fill="url(#${p}palm)" stroke="none"/></g>
 <g fill="none" stroke="#714a36" stroke-opacity=".18" stroke-width="1.2"><path d="M158 229 Q188 249 192 286 M217 223 Q237 248 235 282 M149 308 Q204 323 267 309"/></g>
 <path d="M139 326 Q202 345 270 327 L269 340 Q202 358 141 340Z" fill="#265d49" stroke="#b89b58" stroke-width="2"/><path d="M144 329 Q205 347 265 331" fill="none" stroke="#92b399" stroke-opacity=".6" stroke-width="2"/>
 ${handFingers[opts.pose].map(f=>`<g data-finger="${f.slot+5}" data-slot="${f.slot}" transform="translate(${f.x} ${f.y}) rotate(${f.angle}) scale(${f.sx} ${f.sy}) translate(-50 -65)">${nailLayers(l.styles[l.perFinger[f.slot+5]]||l.styles[0],l.shape,l.length,f.slot,p+f.slot+'-',f.slot)}<path d="M10 136 Q50 154 90 136" fill="none" stroke="var(--finger-skin)" stroke-width="4"/></g>`).join('')}
 <path d="M233 187 Q248 196 264 190 L264 195 Q248 201 232 192Z" fill="#b89b58" stroke="#ead28f" stroke-width=".7"/><path d="M244 188 L250 183 257 189 250 196Z" fill="#285745" stroke="#ead28f" stroke-width="1"/>`;
 };
 draw(opts.look);watch(svg,draw);return svg;
}
