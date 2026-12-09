import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { lines, scripts, reactionEvents } from '../scripts/voices/lines.mjs';
const ids = new Set();
for(const line of lines) {
  assert(!ids.has(line.file),`duplicate ${line.file}`);ids.add(line.file);
  assert(line.text.trim());
  assert([...line.text.replace(/[\p{P}\s]/gu,'')].length <= (line.category==='call'?10:14),`overlong ${line.file}: ${line.text}`);
  assert(['','happy','soft','angry','fast'].includes(line.instruct));
  if(line.persona_id!=='me') assert.equal(line.instruct,'');
}
for(const id of Object.keys(scripts)) {
  const own = lines.filter(l=>l.persona_id===id);
  for(let kind=0;kind<34;kind++) assert(own.some(l=>l.event==='discard'&&l.tile_code===kind));
  for(let kind=34;kind<42;kind++) assert(own.some(l=>l.event==='flower'&&l.tile_code===kind));
  assert(own.some(l=>l.event==='flower'&&l.tile_code===''));
  for(const event of ['chi','peng','gang','hu','zimo','qiao',...reactionEvents]) {
    assert(own.filter(l=>l.event===event).length>=2,`${id}: ${event} variants`);
  }
  for(const event of ['hu','peng','gang']) for(const rel of ['shang','dui','xia']) assert(own.some(l=>l.event===`${event}_from_${rel}`));
  if(id==='me') {assert(!own.some(l=>l.event==='urge'));assert(own.filter(l=>l.event==='urgeReply').length>=2);}
  else assert(own.filter(l=>l.event==='urge').length>=3);
}
const csv=await readFile(new URL('../scripts/voices/lines.csv',import.meta.url),'utf8');
assert.equal(csv.trimEnd().split('\n').length,lines.length+1);
console.log(`audio dialogue: ${lines.length} short lines, complete cast/event/tile coverage`);
