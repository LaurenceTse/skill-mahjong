export interface Persona {
  id: string; name: string; gender: 'f' | 'm' | 'x';
  age: 'young' | 'mid' | 'old'; pitch: 'low' | 'mid' | 'high'; rare?: boolean;
}
// The human voice is fixed at seat zero and never enters the opponent pool.
export const me: Persona = { id: 'me', name: '我', gender: 'f', age: 'mid', pitch: 'low' };
// Unknown-age 鹃 occupies the elder timbre bucket; this is a casting trait, not lore.
export const personas: Persona[] = [
  { id: 'bailu', name: '白露', gender: 'f', age: 'young', pitch: 'high' },
  { id: 'shen', name: '沈先生', gender: 'm', age: 'mid', pitch: 'low' },
  { id: 'arong', name: '阿蓉', gender: 'f', age: 'mid', pitch: 'high' },
  { id: 'laozhou', name: '老周', gender: 'm', age: 'old', pitch: 'low' },
  { id: 'kiki', name: 'Kiki', gender: 'x', age: 'young', pitch: 'mid' },
  { id: 'hetai', name: '何太', gender: 'f', age: 'mid', pitch: 'mid' },
  { id: 'xiaolin', name: '小林', gender: 'm', age: 'young', pitch: 'high' },
  { id: 'lu', name: '陆小姐', gender: 'f', age: 'young', pitch: 'low' },
  { id: 'pangge', name: '胖哥', gender: 'm', age: 'young', pitch: 'low' },
  { id: 'juan', name: '鹃', gender: 'f', age: 'old', pitch: 'low', rare: true },
];
export function contrasting(a: Persona, b: Persona): boolean {
  return Number(a.gender !== b.gender) + Number(a.age !== b.age) + Number(a.pitch !== b.pitch) >= 2;
}
/** Oldest hand first. RNG is injectable; history is never changed. Rare rate is 5%
 * whenever a legal rare trio exists; the three-hand exclusion takes precedence. */
export function drawCast(history: string[][], random: () => number = Math.random): string[] {
  const last = history[history.length - 1] ?? [];
  const blocked = new Set(history.length < 3 ? [] : personas.filter(p => history.slice(-3).every(h => h.includes(p.id))).map(p => p.id));
  const candidates: string[][] = [];
  for (let a = 0; a < personas.length; a++) for (let b = a + 1; b < personas.length; b++) for (let c = b + 1; c < personas.length; c++) {
    const ps = [personas[a], personas[b], personas[c]];
    const ids = ps.map(p => p.id);
    if (ids.some(id => blocked.has(id)) || (last.length === 3 && ids.every(id => last.includes(id)))) continue;
    if (contrasting(ps[0], ps[1]) && contrasting(ps[0], ps[2]) && contrasting(ps[1], ps[2])) candidates.push(ids);
  }
  const rare = candidates.filter(c => c.includes('juan'));
  const regular = candidates.filter(c => !c.includes('juan'));
  const unit = () => Math.max(0, Math.min(0.999999999, random()));
  const pool = rare.length && unit() < 0.05 ? rare : regular.length ? regular : rare;
  if (!pool.length) return []; // Defensive only: impossible with valid consecutive hand history.
  const cast = [...pool[Math.floor(unit() * pool.length)]];
  for (let i = cast.length - 1; i > 0; i--) { const j = Math.floor(unit() * (i + 1)); [cast[i], cast[j]] = [cast[j], cast[i]]; }
  return cast;
}
