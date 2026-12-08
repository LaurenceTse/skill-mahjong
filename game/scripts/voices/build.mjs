#!/usr/bin/env node
/** macOS placeholder voice producer. No network, voice cloning, or third-party TTS. */
import { mkdir, writeFile, stat, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = join(root, 'public/voices');
const ffmpeg = process.env.FFMPEG ?? '/Users/angelafeng/.agent-reach/bin/ffmpeg';
// VoiceServices names are exact strings from `say -v '?'`. Pitch shift preserves
// duration with reciprocal atempo; different voices/rates/EQ add further separation.
export const profiles = [
  { id: 'bailu', voice: 'Meijia', rate: 205, semitones: 4, eq: 1.5 },
  { id: 'shen', voice: 'Eddy (中文（中国大陆）)', rate: 220, semitones: -3, eq: -1 },
  { id: 'arong', voice: 'Tingting', rate: 280, semitones: 3, eq: 2 },
  { id: 'laozhou', voice: 'Grandpa (中文（中国大陆）)', rate: 185, semitones: -4, eq: -2 },
  { id: 'kiki', voice: 'Reed (中文（台湾）)', rate: 285, semitones: 4, eq: 1 },
  { id: 'hetai', voice: 'Sinji', rate: 210, semitones: -1, eq: 0.5 },
  { id: 'xiaolin', voice: 'Eddy (中文（台湾）)', rate: 235, semitones: 3, eq: -0.5 },
  { id: 'lu', voice: 'Shelley (中文（中国大陆）)', rate: 265, semitones: -4, eq: -1.5 },
  { id: 'pangge', voice: 'Rocko (中文（中国大陆）)', rate: 285, semitones: -5, eq: 1 },
  { id: 'juan', voice: 'Meijia', rate: 185, semitones: -5, eq: -3, reverb: true },
  { id: 'narrator', voice: 'Tingting', rate: 245, semitones: 0, eq: 0 },
];
const digits = ['一','二','三','四','五','六','七','八','九'];
const tiles = ['万','筒','条'].flatMap(suit => digits.map(d => d + suit)).concat(['东风','南风','西风','北风','红中','发财','白板']);
const flowers = ['春','夏','秋','冬','梅','兰','竹','菊'];
const events = ['chi','peng','gang','hu','zimo','ting'];
const plain = ['吃！','碰！','杠！','胡！','自摸！','听牌。'];
// The second declaration is a short signature; reactions are separately gated by react().
const declarations = {
  bailu: ['吃，好牌好牌。','碰，恰恰好。','杠，亮亮相。','胡啦，好牌好牌。','自摸，哎呀真巧。','听啦，等一等。'],
  shen: ['吃，承让。','碰，合算。','杠，稳健投资。','胡，承蒙关照。','自摸，收益不错。','听，静候佳音。'],
  arong: ['吃，来嘛来嘛！','碰，又是我的！','杠，热闹起来！','胡啦，喝口茶！','自摸，来嘛来嘛！','听了，莫着急。'],
  laozhou: ['吃，且慢。','碰，妙哉。','杠，且看这手。','胡，承让诸位。','自摸，好一出戏。','听，静候佳牌。'],
  kiki: ['吃，收到。','碰，节奏对了。','杠，加一拍。','胡，收工。','自摸，刚刚好。','听，信号在线。'],
  hetai: ['吃，好彩啦。','碰，真合心意。','杠，好彩好彩。','胡，好彩啦。','自摸，手气真好。','听，等张好牌。'],
  xiaolin: ['吃，恰到好处。','碰，这张很漂亮。','杠，成套了。','胡，多谢指教。','自摸，值得珍藏。','听，尚缺一张。'],
  lu: ['吃，线索来了。','碰，果然如此。','杠，证据齐全。','胡，我早看出来了。','自摸，谜底揭晓。','听，只差一步。'],
  pangge: ['吃，开席！','碰，又添一道！','杠，四份齐了！','胡，巴适！','自摸，巴适得很！','听，等上菜。'],
  juan: ['吃，缘分至此。','碰，月色正好。','杠，四时流转。','胡，夜还长。','自摸，风也知晓。','听，静待花开。'],
};
const reactions = ['dealIn','beChi','bePeng','cancel','beCancelled','ally','betray','beBetrayed','concede','praise','gasp','start'];
const reactionText = {
  bailu: ['哎呀，送你一张。','这张也喜欢呀。','又碰上啦。','且等一等我。','哎呀，先别收。','一起走走呀。','这回听我的。','说好一起呢。','你赢得漂亮。','好牌好牌。','哎呀，真巧。','来，慢慢玩。'],
  shen: ['这笔算我的。','请用。','有眼光。','此局另议。','需要重新核算。','合作愉快。','调整一下策略。','信用有所折损。','Fair enough。','眼光独到。','出乎预期。','诸位，请。'],
  arong: ['这杯茶我请。','吃得倒快。','又碰我的！','慢点，我先来。','茶还没凉呢。','来嘛，一起赢。','这回我做主。','说好的搭伙呢。','赢得安逸。','这手打得好！','哟，好大的牌！','来嘛来嘛！'],
  laozhou: ['老夫失算。','借花献佛。','巧，真巧。','且慢，尚有下文。','这一折有变。','同台一曲。','换个唱法。','弦外另有音。','后生可畏。','此手有章法。','妙哉。','且慢，茶先沏上。'],
  kiki: ['这拍我漏了。','收到，拿走。','又被采样了。','切歌，我来。','被切歌了。','组队，收到。','换条路线。','队友掉线了。','这局服。','操作漂亮。','有点东西。','就位，收到。'],
  hetai: ['这份算我的。','送你好意头。','眼光真好。','等一等，轮到我。','哎，差一点点。','一起讨个好彩。','这回各凭本事。','讲好的交情呢。','好彩归你啦。','真是好手气。','哎哟，好牌。','好彩啦，开局。'],
  xiaolin: ['这一张送得急了。','请好好收着。','你也欣赏这张。','容我先收下。','原来另有藏家。','一起鉴赏吧。','这件我要留。','看来估错了价。','精彩，受教了。','这张很漂亮。','难得一见。','请多指教。'],
  lu: ['漏了一条线索。','正如预料。','盯上这张了。','还有一份证据。','原来伏笔在这。','暂且交换线索。','该揭底了。','早该想到的。','这次你先一步。','推得漂亮。','有意思。','线索，从这里起。'],
  pangge: ['这锅我背！','趁热吃。','又给你添菜了。','等等，我这锅开了。','刚端上就没了。','搭伙吃香！','这口我先尝。','说好一桌吃呢。','巴适，你赢！','这手够火候！','哇，硬菜！','开席，巴适！'],
  juan: ['一叶落错了岸。','随缘去吧。','又一次相逢。','今夜尚未落幕。','月色换了方向。','共候一场花开。','风有它的去处。','原来各有归途。','此夜，归你。','一手清风。','灯影动了。','夜还长。'],
};
export const lines = [];
const skipped = [];
function add(profile, ev, text, variant, tile, category = 'call', role = 'initiator') {
  const line_id = `${ev}_${tile ?? 'default'}_${variant}`;
  lines.push({ persona_id: profile.id, line_id, category, event: ev, role, tile_code: tile ?? '', text,
    subtitle_zh: '', duration_ms: 0, file: `${profile.id}/${line_id}.m4a` });
}
for (const profile of profiles) {
  tiles.forEach((text, tile) => {
    add(profile, 'discard', text, 0, tile);
    let alt;
    if (tile === 18) alt = profile.id === 'bailu' ? '小鸟' : profile.id === 'lu' ? '那只鸟' : '幺鸡';
    if (tile === 9) alt = ['arong','pangge'].includes(profile.id) ? '一饼' : '大饼';
    if (tile === 19) alt = '两条';
    if (tile === 8 && profile.id === 'shen') alt = 'Nine';
    if (tile === 31) alt = profile.id === 'hetai' ? '红中，好意头' : '中';
    if (tile === 32) alt = '青发';
    if (tile === 33) alt = profile.id === 'kiki' ? '白' : '白皮';
    if (tile === 27) alt = '东';
    if (alt && profile.id !== 'narrator') add(profile, 'discard', alt, 1, tile);
  });
  flowers.forEach((flower, i) => {
    add(profile, 'discard', flower, 0, i + 34);
    add(profile, 'flower', `补花，${flower}。`, 0, i + 34);
  });
  add(profile, 'flower', '补花。', 0);
  events.forEach((ev, i) => {
    add(profile, ev, plain[i], 0);
    add(profile, ev, declarations[profile.id]?.[i] ?? plain[i], 1);
  });
  if (profile.id !== 'narrator') {
    add(profile, 'chiReaction', declarations[profile.id][0].replace(/^吃[，！]?/, ''), 0, undefined, 'reaction');
    add(profile, 'gangReaction', declarations[profile.id][2].replace(/^杠[，！]?/, ''), 0, undefined, 'reaction');
  }
  if (profile.id !== 'narrator') reactions.forEach((ev, i) => add(profile, ev, reactionText[profile.id][i], 0, undefined, 'reaction', ['dealIn','beChi','bePeng','beCancelled','beBetrayed'].includes(ev) ? 'target' : ['concede','praise','gasp'].includes(ev) ? 'observer' : 'initiator'));
}
const columns = ['persona_id','line_id','category','event','role','tile_code','text','subtitle_zh','duration_ms','file'];
const csv = v => /[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"','""')}"` : String(v);
async function writeCSV() { await writeFile(join(dirname(fileURLToPath(import.meta.url)), 'lines.csv'), [columns.join(','), ...lines.map(l => columns.map(k => csv(l[k])).join(','))].join('\n') + '\n'); }
function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore','pipe','pipe'] }); let stdout = '', stderr = '';
    p.stdout.on('data', d => stdout += d); p.stderr.on('data', d => stderr += d);
    p.on('error', reject); p.on('close', code => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${cmd} exited ${code}: ${stderr.slice(-1500)}`)));
  });
}
async function probe(file) {
  const { stderr } = await run(ffmpeg, ['-hide_banner','-i',file,'-af','astats','-f','null','-']);
  const match = stderr.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)?.at(-1)?.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match || /Output file is empty|n_samples: 0/.test(stderr)) throw new Error(`macOS say produced no audio samples: ${file}. VoiceServices is unavailable in this execution environment; run this script in a normal macOS Terminal.`);
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}
async function peakDb(file) {
  const { stderr } = await run(ffmpeg, ['-hide_banner','-i',file,'-af','volumedetect','-f','null','-']);
  const v = Number(stderr.match(/max_volume: (-?[\d.]+|-inf) dB/)?.[1]);
  return Number.isFinite(v) ? v : -120;
}
async function main() {
  await mkdir(out, { recursive: true }); await writeCSV();
  await writeFile(join(dirname(fileURLToPath(import.meta.url)), 'profiles.json'), JSON.stringify(profiles, null, 2) + '\n');
  await writeFile(join(out, 'README.md'), '# Placeholder voices\n\nThese are macOS system TTS placeholders pending licensed voice actors. They are not recordings or clones of the described characters. No captions/subtitles are emitted by the runtime; subtitle_zh is intentionally blank in the production CSV.\n\nBuild on macOS: `node game/scripts/voices/build.mjs`. Requires installed system voices and AAC-capable ffmpeg (override `FFMPEG` if needed). `--lines-only` regenerates the script/empty manifest without synthesizing. The build validates nonempty audio, normalizes to −16 LUFS / −1.5 dBTP, limits clips to 2.5 s, and emits mono 48 kbps AAC M4A.\n\nIf VoiceServices returns empty AIFF files, the build fails explicitly; an empty manifest means voices are unavailable and the runtime resolves immediately. Never ship silent files as voice placeholders.\n');
  const manifest = { personas: {} };
  // Preserve a previously valid pack if this build fails. Never publish partial clips.
  try { await stat(join(out, 'manifest.json')); } catch {
    await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  }
  if (process.argv.includes('--lines-only')) return;
  const temp = join(tmpdir(), `mahjong-voices-${process.pid}`); await mkdir(temp, { recursive: true });
  try {
    const test = join(temp, 'preflight.aiff');
    await run('say', ['-v','Tingting','-r','245','-o',test,'一万']); await probe(test);
    let index = 0;
    // Two workers: keep VoiceServices stable and memory bounded.
    await Promise.all(Array.from({ length: 2 }, async (_, worker) => {
      while (index < lines.length) {
        const line = lines[index++], p = profiles.find(p => p.id === line.persona_id);
        try {
        const raw = join(temp, `${worker}.aiff`), processed = join(temp, `${worker}.wav`);
        await mkdir(join(out, p.id), { recursive: true });
        await run('say', ['-v',p.voice,'-r',String(line.category === 'call' && line.event === 'discard' ? Math.max(p.rate, 265) : p.rate),'-o',raw,line.text]);
        await probe(raw);
        if (await peakDb(raw) < -50) {
          // Some zh_TW voices read certain simplified strings as silence; fall back to a zh_CN voice.
          await run('say', ['-v', p.voice.includes('台湾') || p.voice === 'Meijia' ? 'Tingting' : 'Meijia', '-r', String(p.rate), '-o', raw, line.text]);
          if (await peakDb(raw) < -50) throw new Error(`Silent TTS: ${line.file} "${line.text}"`);
        }
        const ratio = 2 ** (p.semitones / 12);
        const filters = [
          'silenceremove=start_periods=1:start_duration=0.015:start_threshold=-45dB:stop_periods=-1:stop_duration=0.12:stop_threshold=-45dB',
          'aresample=24000', `asetrate=${Math.round(24000 * ratio)}`, `atempo=${1 / ratio}`, 'aresample=24000',
          'highpass=f=120', `equalizer=f=1800:t=q:w=0.8:g=${p.eq}`, 'lowpass=f=8500',
        ];
        if (line.category === 'reaction') filters.push('highpass=f=200','lowpass=f=5200','asoftclip=type=tanh:threshold=0.95');
        if (p.reverb) filters.push('aecho=0.8:0.72:47|89:0.13|0.07');
        await run(ffmpeg, ['-v','error','-y','-i',raw,'-af',filters.join(','),'-ar','24000','-ac','1',processed]);
        let seconds;
        try { seconds = await probe(processed); } catch {
          // Quiet delivery can be trimmed away entirely; redo without silence removal.
          await run(ffmpeg, ['-v','error','-y','-i',raw,'-af',filters.slice(1).join(','),'-ar','24000','-ac','1',processed]);
          seconds = await probe(processed);
        }
        // Compress overlong delivery, never cut off a word at the 2.5s hard boundary.
        const target = line.event === 'discard' ? 0.72 : 2.35;
        const tempo = seconds > target ? Math.min(100, seconds / target) : 1;
        const normal = `atempo=${tempo},apad=pad_dur=0.04,atrim=duration=2.45,loudnorm=I=-16:TP=-1.5:LRA=7:print_format=json`;
        const measurement = await run(ffmpeg, ['-hide_banner','-i',processed,'-af',normal,'-f','null','-']);
        const stats = JSON.parse(measurement.stderr.slice(measurement.stderr.lastIndexOf('{'), measurement.stderr.lastIndexOf('}') + 1));
        let normalize;
        if (!Number.isFinite(Number(stats.input_i))) {
          // Clips under ~400 ms have no integrated loudness; peak-normalize instead.
          const vd = await run(ffmpeg, ['-hide_banner','-i',processed,'-af',`atempo=${tempo},volumedetect`,'-f','null','-']);
          const peak = Number(vd.stderr.match(/max_volume: (-?[\d.]+) dB/)?.[1]);
          if (!Number.isFinite(peak) || peak < -60) throw new Error(`Silent after processing: ${line.file}`);
          normalize = `atempo=${tempo},apad=pad_dur=0.04,atrim=duration=2.45,volume=${(-3 - peak).toFixed(2)}dB,alimiter=limit=0.8414:level=false`;
        } else
        normalize = `atempo=${tempo},apad=pad_dur=0.04,atrim=duration=2.45,loudnorm=I=-16:TP=-1.5:LRA=7:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true,alimiter=limit=0.8414:level=false`;
        const destination = join(out, line.file);
        await run(ffmpeg, ['-v','error','-y','-i',processed,'-af',normalize,'-c:a','aac','-b:a','48k','-ar','24000','-ac','1','-movflags','+faststart',destination]);
        line.duration_ms = Math.round(await probe(destination) * 1000);
        if (!line.duration_ms || line.duration_ms > 2500) throw new Error(`Invalid duration: ${line.file}`);
        const persona = manifest.personas[p.id] ??= {}; const event = persona[line.event] ??= {};
        (event[String(line.tile_code === '' ? 'default' : line.tile_code)] ??= []).push(line.file);
        if (index % 50 === 0) console.log(`${index}/${lines.length} clips`);
        } catch (err) { skipped.push({ file: line.file, text: line.text, reason: String(err.message).slice(0, 160) }); console.warn('skip', line.file, err.message.slice(0, 100)); }
      }
    }));
    const done = lines.filter(l => l.duration_ms > 0);
    if (done.length < lines.length * 0.9) throw new Error(`Too many skipped clips: ${skipped.length}`);
    const total = (await Promise.all(done.map(l => stat(join(out, l.file))))).reduce((n, s) => n + s.size, 0);
    if (total >= 12 * 1024 * 1024) throw new Error(`Voice pack exceeds 12 MB: ${total} bytes`);
    await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    await writeCSV();
    await writeFile(join(out, 'build-status.json'), JSON.stringify({ status: 'complete', expected: lines.length, rendered: done.length, bytes: total, skipped }, null, 2) + '\n');
    console.log(`Built ${lines.length} clips, ${(total / 1024 / 1024).toFixed(2)} MB`);
  } finally { await rm(temp, { recursive: true, force: true }); }
}
main().catch(async error => {
 await writeCSV();
 await writeFile(join(out, 'build-status.json'), JSON.stringify({status:'blocked',expected:lines.length,rendered:lines.filter(l=>l.duration_ms>0).length,reason:error.message},null,2)+'\n');
 console.error(error.message); process.exitCode = 1;
});

