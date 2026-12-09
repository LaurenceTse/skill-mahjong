# Salon voices

`lines.mjs` is the dialogue source. Run `node game/scripts/voices/lines.mjs` to regenerate `lines.csv` without synthesis. `instruct` is editorial emotion metadata for `me`; CosyVoice receives only the Shanghai dialect instruction because dialect and emotion instructions cannot be combined. Emotion comes from wording and punctuation.

Install Python dependencies with `python3 -m pip install edge-tts gradio_client`, and install an AAC-capable ffmpeg. From `game/`:

```sh
npm run voices:neural -- --force --workers 4
npm run voices:neural -- --persona me --only-missing --workers 2
```

Set `FFMPEG=/path/to/ffmpeg` as needed. `npm run voices` is a compatibility entry point for the same neural builder; `npm run voices -- --lines-only` only regenerates CSV. Use `--force` for the first migration from the old macOS pack, and whenever edited text keeps an existing line ID. Existing valid clips are skipped by default. `--persona a,b` limits synthesis while preserving other valid personas in the manifest. Do not run two builders against the same output directory simultaneously.

The builder validates every existing clip, checkpoints the manifest and `build-status.json` after every completed line, and publishes only nonempty, audible AAC clips. Invalid clips are removed and failures logged. Output is trimmed at both ends, sped up if necessary, normalized toward −16 LUFS / −1.5 dBTP, limited to 2.6 seconds including AAC framing, and encoded as mono 24 kHz / 48 kbps AAC. Very short tile names without measurable integrated loudness use −3 dB peak normalization.

AI cast uses Edge neural voices. `me` uses the public `FunAudioLLM/Fun-CosyVoice3-0.5B` Space, with an Edge-generated 16 kHz mono reference at `me-ref.wav` (gitignored). Calls and retries to this Space are serial. Four failed CosyVoice attempts trigger Mandarin Xiaoxiao fallback for that line; `fallbacks` and per-line reasons are recorded in `build-status.json`, including across resumed runs. To retry fallback lines in Shanghainese, run `--persona me --force`. Queue availability and audible dialect/style quality require owner verification on the real service. No synthesized output is committed by this change.

## UI integration

The `sound` facade exports these methods; UI wiring is intentionally left to the owner:

- `setCast([null, ai1, ai2, ai3])`: seat 0 always uses separately exported `me`, even if a different seat-0 ID is supplied. `personas` and `drawCast` contain only opponents.
- `say(seat, event, tileKind?, { target? })`: trigger at the action; await if coordinating follow-up. For `hu`, `gang`, and `peng`, a different valid target selects `*_from_shang` (seat + 3), `*_from_dui` (+2), or `*_from_xia` (+1), falling back to the plain event when that group is missing. Tile keys are used for `discard` and `flower`. Seat 0 has the existing human call priority.
- `react(event, { initiator, target? })`: call immediately after `say` to queue a reaction after the call. Emit `chi` / `peng` / `gang` with claimant and tile donor; `hu` with winner and discarder (including target 0); `zimo` with winner; `qiao` with knocker; `snatch` with winning claimant and losing claimant as target (emit once per loser; global cooldown permits only one reaction in a burst). For the winner's own snatch quip use `say(winner, 'snatch')` after their call. Emit `bigSkill` with skill user and optional victim; `cancel` / `betray` with actor and victim; `ally` with speaker; `winBig` with winner as initiator; `loseBig` with payer as target or initiator. Emit big-win/payment reactions after the call settles; the global reaction cooldown may suppress them if another reaction just spoke.
- Set `sound.humanDeciding = true` on each decision, then `false` when it ends, including consecutive human discard/claim decisions. Other reactions are muted during decisions. After 8 seconds call `sound.urge()` (equivalently `urge(0)`); polling is safe. It chooses a cast AI, allows at most two nags per decision and one per 12 seconds globally, then gives `me` a 50% reply chance after 1.2 seconds. Changing decision, cast, muting, or starting a call suppresses a pending reply. Calls preempt banter; reactions never interrupt calls and are spaced at least 2.5 seconds apart. Urge/reply is an intentional conversational exception to the reaction cooldown and persona-spacing rule.

VoiceEvent: `discard`, `flower`, `chi`, `peng`, `gang`, `hu`, `zimo`, `qiao`, `ting` (legacy), `dealIn`, `beChi`, `bePeng`, `beGang`, `snatch`, `beSnatched`, `qiaoReact`, `urge`, `urgeReply`, `bigSkill`, `cancel`, `beCancelled`, `ally`, `betray`, `beBetrayed`, `concede`, `praise`, `gasp`, `start`, `winBig`, `loseBig`. Targeted manifest keys are chosen through `say` options rather than additional VoiceEvent values. Missing manifests/clips remain silent.
