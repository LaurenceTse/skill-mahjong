import '../design/tokens.css';
import { openNailLibrary } from './index';
const stage=document.getElementById('nails-stage')!;
const params=new URLSearchParams(location.search);
if(params.get('pad')==='1'){stage.style.width='1180px';stage.style.height='820px';}
openNailLibrary(stage,()=>{stage.replaceChildren();});
