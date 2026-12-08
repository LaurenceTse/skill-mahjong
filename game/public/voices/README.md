# Placeholder voices

These are macOS system TTS placeholders pending licensed voice actors. They are not recordings or clones of the described characters. No captions/subtitles are emitted by the runtime; subtitle_zh is intentionally blank in the production CSV.

Build on macOS: `node game/scripts/voices/build.mjs`. Requires installed system voices and AAC-capable ffmpeg (override `FFMPEG` if needed). `--lines-only` regenerates the script/empty manifest without synthesizing. The build validates nonempty audio, normalizes to −16 LUFS / −1.5 dBTP, limits clips to 2.5 s, and emits mono 48 kbps AAC M4A.

If VoiceServices returns empty AIFF files, the build fails explicitly; an empty manifest means voices are unavailable and the runtime resolves immediately. Never ship silent files as voice placeholders.
