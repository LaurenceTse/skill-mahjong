import '../design/tokens.css';
import { openNailLibrary } from './index';
const stage=document.getElementById('nails-stage')!;
const params=new URLSearchParams(location.search);
if(params.get('pad')==='1'){stage.style.width='1180px';stage.style.height='820px';}
openNailLibrary(stage,()=>{stage.replaceChildren();});

// /src/nails/dev.html?sets=1: anatomical sets and both hand poses, for art review.
if(params.get('sets')==='1'){
 const { NAIL_STYLES }=await import('./catalog');
 const { nailStore }=await import('./store');
 const { thumbnail, handSVG, HAND_ANCHOR }=await import('./render');
 document.body.style.display='flex';document.body.style.flexDirection='column';
 const gallery=document.createElement('section');
 gallery.setAttribute('aria-label','五指套装与手势预览');
 gallery.style.cssText='width:min(100%,1000px);display:flex;flex-wrap:wrap;gap:16px;padding:24px;box-sizing:border-box;color:var(--ink);font-family:var(--font-serif)';
 for(const style of NAIL_STYLES){
 const item=document.createElement('figure');item.style.cssText='margin:0;width:160px;text-align:center';
 const image=document.createElement('img');image.width=160;image.height=130;image.alt=style.name+'：拇指至小指';
 image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(thumbnail(style.id,160,130));
 const label=document.createElement('figcaption');label.textContent=style.name;
 item.append(image,label);gallery.append(item);
 }
 for(const pose of ['pinch','rest'] as const){
 const item=document.createElement('figure');item.style.cssText='margin:0;position:relative;width:340px;height:390px';
 const label=document.createElement('figcaption');label.textContent=`${pose} · tile anchor (${HAND_ANCHOR.x}, ${HAND_ANCHOR.y})`;
 const tile=document.createElement('div');tile.textContent='發';
 tile.style.cssText=`position:absolute;left:${HAND_ANCHOR.x-20}px;top:${HAND_ANCHOR.y-24}px;width:40px;height:48px;box-sizing:border-box;border:2px solid var(--gilt);border-radius:7px;background:var(--ivory);color:var(--tile-green);display:grid;place-items:center;font-size:26px`;
 const hand=handSVG({look:nailStore.get(),pose,width:340,height:360});
 hand.style.position='relative';item.append(tile,hand,label);gallery.append(item);
 }
 document.body.append(gallery);
}
