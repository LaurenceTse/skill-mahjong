// tokens.json（设计系统唯一真相）→ CSS 变量 + TS 常量。改一个 token，全局生效。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '../../design-system/source/tokens.json');
const outCss = resolve(here, '../src/design/tokens.css');
const outTs = resolve(here, '../src/design/tokens.ts');
const t = JSON.parse(readFileSync(src, 'utf8'));

const themes = t.color.themes.map((x) => x.id);
const colorByName = Object.fromEntries(t.color.tokens.map((x) => [x.name, x.value]));
const resolveColor = (v, theme, depth = 0) => {
  if (typeof v === 'object') v = v[theme];
  const m = /^\{(.+)\}$/.exec(v);
  if (m && depth < 8) return resolveColor(colorByName[m[1]], theme, depth + 1);
  return v;
};
const valOf = (v, theme) => (typeof v === 'object' ? v[theme] : v);

const lines = { [themes[0]]: [], [themes[1]]: [] };
for (const th of themes) {
  for (const c of t.color.tokens) lines[th].push(`--${c.name}: ${resolveColor(c.value, th)};`);
  for (const s of t.shadow.tokens) lines[th].push(`--${s.name}: ${valOf(s.value, th)};`);
}
const common = [];
for (const [k, v] of Object.entries(t.type.families)) common.push(`--font-${k}: ${v};`);
for (const g of ['spacing', 'radius', 'size', 'duration', 'easing', 'z']) for (const x of t[g].tokens) common.push(`--${x.name}: ${x.value};`);
const typeClasses = [];
for (const g of t.type.groups)
  for (const s of g.styles) {
    common.push(`--type-${s.name}-size: ${s.fontSize};`);
    typeClasses.push(
      `.t-${s.name}{font-family:var(--font-${g.family});font-size:${s.fontSize};line-height:${s.lineHeight};font-weight:${s.fontWeight};${s.letterSpacing ? `letter-spacing:${s.letterSpacing};` : ''}}`,
    );
  }

const css = `/* 由 scripts/build-tokens.mjs 从 design-system/source/tokens.json 生成，勿手改 */
:root{${common.join('')}${lines[themes[0]].join('')}}
:root[data-theme="${themes[1]}"]{${lines[themes[1]].join('')}}
${typeClasses.join('\n')}
`;
writeFileSync(outCss, css);

// TS 常量：时长（ms 数字）、尺寸（px 数字）、颜色（当前默认主题）
const num = (v) => parseFloat(v);
const dur = Object.fromEntries(t.duration.tokens.map((x) => [x.name, num(x.value)]));
const size = Object.fromEntries(t.size.tokens.map((x) => [x.name, num(x.value)]));
const color = Object.fromEntries(t.color.tokens.map((x) => [x.name, resolveColor(x.value, themes[0])]));
const ease = Object.fromEntries(t.easing.tokens.map((x) => [x.name, x.value]));
const ts = `// 由 scripts/build-tokens.mjs 生成，勿手改
export const DUR = ${JSON.stringify(dur, null, 1)} as const;
export const SIZE = ${JSON.stringify(size, null, 1)} as const;
export const COLOR = ${JSON.stringify(color, null, 1)} as const;
export const EASE = ${JSON.stringify(ease, null, 1)} as const;
export type DurToken = keyof typeof DUR;
`;
writeFileSync(outTs, ts);
console.log(`tokens → ${outCss}`);
