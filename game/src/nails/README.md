# 美甲库 · Phase 1

Import `openNailLibrary`, `fingertips`, `nailStore`, `nailThumb`, `NAIL_STYLES`, and the `NailLook` / `NailStyle` types from `./nails`. The entry imports its scoped `nails.css`; the host supplies the existing design tokens.

```ts
import { openNailLibrary, fingertips } from './nails';
openNailLibrary(stage, () => showTitle());
const tips = fingertips({ pose: 'table-left', width: 180, height: 110 });
safeBottomLeftZone.append(tips);
```

The library overlays the supplied stage without replacing host children. It observes stage dimensions, scales from 844 × 390, and expands vertically for Pad. Back / Escape removes the overlay and restores focus. Reopening the same root disposes its prior library. Removing the library element also releases its subscriptions.

Card selection and controls edit the local preview. `佩戴` commits the whole look to `skill-mahjong-nails-v1`. `佩戴中` identifies the saved look. Back discards uncommitted previews. In 跳色, the two miniature swatches choose a style slot; cards replace that slot and dots assign the selected slot to individual fingers. The ten dots run left thumb through right little finger, with accessible finger names. All styles are free.

Fingertip SVGs subscribe to the store, including when initialized with `look`. Skin nodes persist across nail swaps; only nail layers are replaced. Mounted SVGs release their live registration when detached. Keep an exported fingertip SVG mounted if it should continue receiving updates. `render.ts` additionally exposes `releaseFingertips` for a renderer discarded before mounting.

All poses show distal fingers only, fade before a hand or wrist can appear, and have `pointer-events:none`. The host must place table poses in empty bottom-corner safe zones below tiles, names, and scores. The preview's ivory tiles are blank props owned by this module. Interim SVG art can be replaced by production frames behind the same look interface.

Exactly the supplied ranked Top 20 are included. No remote images or Appendix styles are used. `textures.ts` contains original SVG drawings shared by thumbnail and fingertip renderers. SVG source is cached by style, shape, length, seed, and thumbnail dimensions.

Preview from `game`: `npx vite`, then `/src/nails/dev.html` (844 × 390), or `/src/nails/dev.html?pad=1` (1180 × 820). Validate with `npx tsc --noEmit` and `node --import tsx tests/nails.test.ts`.
