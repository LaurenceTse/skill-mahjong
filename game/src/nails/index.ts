import './nails.css';
import { NAIL_STYLES, SKINS, type NailLook, type NailStyle } from './catalog';
import { nailStore, normalizeLook } from './store';
import { fingertips, thumbnail, updateFingertips, releaseFingertips } from './render';
export { NAIL_STYLES, nailStore, fingertips };
export { nailThumb, nailSVG, handSVG, HAND_ANCHOR, HAND_VIEWBOX, fingerSlotsForPose, CARRY_TILE } from './render';
export type { NailStyle, NailLook };
export type { FingerPose, HandPose } from './render';
const tiers=['全部','雅','珍','绝','华'] as const;
const tierClasses:Record<string,string>={雅:'fine',珍:'rare',绝:'epic',华:'legend'};
const shapes=[['round','圆形'],['squoval','方圆'],['almond','杏仁'],['ballerina','芭蕾'],['stiletto','尖形']] as const;
const lengths=[['s','短'],['m','中'],['l','长']] as const;
const fingerNames=['左拇指','左食指','左中指','左无名指','左小指','右拇指','右食指','右中指','右无名指','右小指'];
const arrow='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5-7 7 7 7"/></svg>';
const refresh='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6v6h-6M19 12a7 7 0 1 0-1 5"/></svg>';
const mounted=new WeakMap<HTMLElement,()=>void>();
export function openNailLibrary(root:HTMLElement,onClose:()=>void):void {
 mounted.get(root)?.();
 const previousFocus=document.activeElement as HTMLElement|null;
 const previousPosition=root.style.position;
 if(getComputedStyle(root).position==='static') root.style.position='relative';
 let draft=nailStore.get(), selected=draft.styles[0], slot:0|1=draft.mode==='alt'?1:0;
 selected=draft.styles[draft.mode==='alt'?slot:0];
 let filter:string='全部',closed=false;
 const view=document.createElement('section');
 view.className='nl-library';view.setAttribute('role','dialog');view.setAttribute('aria-modal','true');view.setAttribute('aria-label','美甲库');view.tabIndex=-1;
 view.innerHTML=`<div class="nl-shell"><header class="nl-header"><button class="nl-back" type="button" aria-label="返回">${arrow}</button><h1>美甲库</h1><span class="nl-tab">美甲</span></header>
 <div class="nl-layout"><div class="nl-left"><div class="nl-stage"><div class="nl-tiles" aria-hidden="true">${'<i></i>'.repeat(6)}</div><div class="nl-hands"></div><button type="button" class="nl-refresh" aria-label="重播试戴">${refresh}</button><div class="nl-finger-dots" aria-label="十指">${fingerNames.map((s,i)=>`<button type="button" data-finger="${i}" aria-label="${s}" title="${s}"><i></i></button>`).join('')}</div><div class="nl-preview-footer"><div class="nl-chosen"><strong></strong><div class="nl-pair" aria-label="跳色款式"></div></div><button type="button" class="nl-wear">佩戴</button></div></div>
 <div class="nl-controls"><div class="nl-shapes" aria-label="甲型">${shapes.map(([s,n])=>`<button type="button" data-shape="${s}">${n}</button>`).join('')}</div><div class="nl-control-row"><div class="nl-lengths" aria-label="长度">${lengths.map(([s,n])=>`<button type="button" data-length="${s}">${n}</button>`).join('')}</div><div class="nl-modes" aria-label="配色"><button type="button" data-mode="same">十指同款</button><button type="button" data-mode="alt">跳色</button></div></div><div class="nl-skins" aria-label="肤色">${SKINS.map((_,i)=>`<button type="button" data-skin="${i}" aria-label="肤色 ${i+1}" style="--swatch:var(--skin-${i+1})"><i></i></button>`).join('')}</div></div></div>
 <div class="nl-catalogue"><div class="nl-filters" aria-label="稀有度">${tiers.map(t=>`<button type="button" data-tier="${t}" class="${tierClasses[t]||''}">${t==='全部'?'':'<i></i>'}${t}</button>`).join('')}</div><div class="nl-grid" aria-label="美甲款式">${NAIL_STYLES.map(s=>`<button type="button" class="nl-card ${tierClasses[s.tier]}" data-style="${s.id}" aria-label="${s.name}，${s.tier}，${s.kind}，限时免费"><span class="nl-badge">${s.tier}</span><span class="nl-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m4 8 3 3 5-6"/></svg></span><span class="nl-swatch"><img alt="" width="100" height="81" draggable="false" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(thumbnail(s.id,100,81,draft.shape,draft.length,draft.skin))}"/></span><span class="nl-card-name${s.name.length>6?' nl-long-name':''}">${s.name}</span><span class="nl-card-sub">${s.kind} · 限时免费</span><span class="nl-card-action">佩戴</span></button>`).join('')}</div></div></div></div>`;
 root.append(view);
 const q=<T extends Element=HTMLElement>(s:string)=>view.querySelector<T>(s)!;
 const hand=fingertips({pose:'tryon',width:300,height:230,look:draft});q('.nl-hands').append(hand);
 const cards=Array.from(view.querySelectorAll<HTMLButtonElement>('[data-style]'));
 let thumbKey='';
 const render=()=>{
 updateFingertips(hand,draft);
 q('.nl-stage').classList.toggle('nl-alt',draft.mode==='alt');
 q('.nl-chosen strong').textContent=draft.mode==='same'?NAIL_STYLES.find(s=>s.id===selected)!.name:'跳色 · 2 款';
 const active=nailStore.get();const isWorn=JSON.stringify(draft)===JSON.stringify(active);
 q<HTMLButtonElement>('.nl-wear').textContent=isWorn?'佩戴中':'佩戴';
 q('.nl-wear').setAttribute('aria-pressed',String(isWorn));
 for(const b of view.querySelectorAll<HTMLButtonElement>('[data-shape],[data-length],[data-mode],[data-skin],[data-tier]')) {
 const on=b.dataset.shape===draft.shape||b.dataset.length===draft.length||b.dataset.mode===draft.mode||b.dataset.skin===String(draft.skin)||b.dataset.tier===filter;
 b.setAttribute('aria-pressed',String(on));
 }
 const nextThumb=`${draft.shape}/${draft.length}/${draft.skin}`;
 for(const b of cards){const id=b.dataset.style!,s=NAIL_STYLES.find(s=>s.id===id)!;
 b.hidden=filter!=='全部'&&s.tier!==filter;
 b.setAttribute('aria-pressed',String(id===selected));
 const worn=active.styles.some((style,i)=>style===id&&(active.mode==='same'||active.perFinger.includes(i)));
 b.classList.toggle('nl-worn',worn);b.querySelector('.nl-card-action')!.textContent=worn?'佩戴中':'佩戴';
 if(thumbKey!==nextThumb) b.querySelector('img')!.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(thumbnail(id,100,81,draft.shape,draft.length,draft.skin));
 }
 thumbKey=nextThumb;
 q('.nl-pair').innerHTML=draft.mode==='alt'?draft.styles.map((id,i)=>`<button type="button" data-slot="${i}" aria-pressed="${i===slot}" aria-label="${NAIL_STYLES.find(s=>s.id===id)!.name}" title="${NAIL_STYLES.find(s=>s.id===id)!.name}"><img alt="" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(thumbnail(id,28,34,draft.shape,draft.length,draft.skin))}"/></button>`).join(''):'';
 for(const b of view.querySelectorAll<HTMLButtonElement>('[data-finger]')) {const f=Number(b.dataset.finger);b.setAttribute('aria-pressed',String(draft.perFinger[f]===slot));b.style.setProperty('--finger-color',draft.perFinger[f]===0?'var(--gilt-ink)':'var(--peony)');}
 };
 const replay=()=>{if(!matchMedia('(prefers-reduced-motion: reduce)').matches) hand.animate([{transform:'translateY(22px)',opacity:.6},{transform:'translateY(0)',opacity:1}],{duration:700,easing:'cubic-bezier(.3,.7,.2,1)'});};
 const unSub=nailStore.subscribe(l=>{draft=l;selected=draft.styles[Math.min(slot,draft.styles.length-1)];render();});
 const close=()=>{if(closed)return;dispose();previousFocus?.focus();onClose();};
 const dispose=()=>{if(closed)return;closed=true;unSub();resize.disconnect();removal.disconnect();releaseFingertips(hand);view.remove();root.style.position=previousPosition;mounted.delete(root);};
 view.addEventListener('click',e=>{
 const b=(e.target as Element).closest<HTMLButtonElement>('button');if(!b)return;
 if(b.classList.contains('nl-back')){close();return;}
 if(b.classList.contains('nl-refresh')){replay();return;}
 if(b.classList.contains('nl-wear')){nailStore.set(draft);return;}
 if(b.dataset.style){selected=b.dataset.style;if(draft.mode==='same'){draft.styles=[selected];draft.perFinger.fill(0);}else {const index=draft.styles.indexOf(selected);if(index>=0)slot=index as 0|1;else draft.styles[slot]=selected;}replay();}
 if(b.dataset.shape)draft.shape=b.dataset.shape as NailLook['shape'];
 if(b.dataset.length)draft.length=b.dataset.length as NailLook['length'];
 if(b.dataset.skin)draft.skin=Number(b.dataset.skin);
 if(b.dataset.tier){filter=b.dataset.tier;q('.nl-grid').scrollTop=0;}
 if(b.dataset.mode){
 if(b.dataset.mode==='same'){draft.mode='same';draft.styles=[selected];draft.perFinger.fill(0);slot=0;}
 else if(draft.mode!=='alt'){draft.mode='alt';draft.styles=[selected,NAIL_STYLES.find(s=>s.id!==selected)!.id];draft.perFinger=Array.from({length:10},(_,i)=>i%2);slot=0;}
 }
 if(b.dataset.slot){slot=Number(b.dataset.slot) as 0|1;selected=draft.styles[slot];}
 if(b.dataset.finger)draft.perFinger[Number(b.dataset.finger)]=slot;
 draft=normalizeLook(draft);render();
 });
 view.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){const items=Array.from(view.querySelectorAll<HTMLButtonElement>('button')).filter(b=>!b.hidden&&b.getClientRects().length>0);const first=items[0],last=items[items.length-1];if(e.shiftKey&&(document.activeElement===first||document.activeElement===view)){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
 const fit=()=>{const width=root.clientWidth||844,height=root.clientHeight||390;const scale=Math.min(width/844,height/390);const shell=q('.nl-shell');shell.style.width=`${width/scale}px`;shell.style.height=`${height/scale}px`;shell.style.transform=`scale(${scale})`;view.classList.toggle('nl-pad',height/width>.65);};
 const resize=new ResizeObserver(fit);resize.observe(root);
 const removal=new MutationObserver(()=>{if(!view.isConnected)dispose();});removal.observe(document.documentElement,{childList:true,subtree:true});
 mounted.set(root,dispose);fit();render();q<HTMLButtonElement>('.nl-back').focus();replay();
}
