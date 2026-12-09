#!/usr/bin/env python3
"""Offline-safe to import. Run explicitly to synthesize; see README.md.

Dependencies: Python 3, edge-tts, gradio_client, ffmpeg (FFMPEG override).
Only validated clips are published, using atomic replacements and checkpoints.
"""
import argparse
import csv
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'public' / 'voices'
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')
COSY_LOCK = threading.Lock()
TRIM = ('silenceremove=start_periods=1:start_duration=0.015:start_threshold=-45dB,'
        'areverse,silenceremove=start_periods=1:start_duration=0.015:start_threshold=-45dB,areverse')


def run(args):
    result = subprocess.run([str(x) for x in args], capture_output=True, text=True, timeout=180)
    if result.returncode:
        raise RuntimeError(result.stderr[-1800:] or f'Command failed: {args[0]}')
    return result.stderr


def ff(*args):
    return run([FFMPEG, '-hide_banner', '-nostdin', *args])


def inspect(path, max_duration=None):
    """Decode the entire stream: nonempty bytes alone are not audio validation."""
    if not path.is_file() or path.stat().st_size < 128:
        raise ValueError(f'Empty audio: {path}')
    log = ff('-i', path, '-af', 'volumedetect', '-f', 'null', '-')
    peaks = re.findall(r'max_volume: (-?[\d.]+|-inf) dB', log)
    samples = re.findall(r'n_samples: (\d+)', log)
    durations = re.findall(r'time=(\d+):(\d+):(\d+(?:\.\d+)?)', log)
    if not peaks or not samples or int(samples[-1]) == 0 or not durations:
        raise ValueError(f'Undecodable/empty audio: {path}')
    peak = float(peaks[-1])
    h, m, s = map(float, durations[-1])
    duration = h * 3600 + m * 60 + s
    if not math.isfinite(peak) or peak < -50 or duration <= 0:
        raise ValueError(f'Silent audio ({peak} dB): {path}')
    # AAC framing can pad the decoded duration slightly beyond the filter boundary.
    if max_duration and duration > max_duration:
        raise ValueError(f'Overlong audio ({duration:.2f}s): {path}')
    return duration, peak


def process(raw, destination, temp):
    inspect(raw)
    trimmed = temp / 'trimmed.wav'
    ff('-y', '-i', raw, '-af', TRIM, '-ac', '1', '-ar', '24000', trimmed)
    seconds, peak = inspect(trimmed)
    # Speed up before limiting; do not cut the last syllable of a long delivery.
    ratio = max(1.0, seconds / 2.45)
    tempos = []
    while ratio > 2:
        tempos.append('atempo=2')
        ratio /= 2
    tempos.append(f'atempo={ratio:.8f}')
    base = ','.join(tempos + ['apad=pad_dur=0.04', 'atrim=duration=2.55'])
    log = ff('-i', trimmed, '-af', base + ',loudnorm=I=-16:TP=-1.5:LRA=7:print_format=json', '-f', 'null', '-')
    stats = json.loads(log[log.rfind('{'):log.rfind('}') + 1])
    if math.isfinite(float(stats['input_i'])):
        normal = ('loudnorm=I=-16:TP=-1.5:LRA=7:linear=true:'
                  f'measured_I={stats["input_i"]}:measured_TP={stats["input_tp"]}:'
                  f'measured_LRA={stats["input_lra"]}:measured_thresh={stats["input_thresh"]}:'
                  f'offset={stats["target_offset"]}')
    else:
        # Sub-400ms tile names have no measurable integrated LUFS; normalize their peak.
        normal = f'volume={-3 - peak:.3f}dB'
    encoded = temp / 'encoded.m4a'
    ff('-y', '-i', trimmed, '-af', base + ',' + normal + ',alimiter=limit=0.841395:level=false',
       '-ac', '1', '-ar', '24000', '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', encoded)
    duration, _ = inspect(encoded, 2.6)
    destination.parent.mkdir(parents=True, exist_ok=True)
    # Same filesystem staging makes the final replacement atomic, including across /tmp mounts.
    staging = destination.with_suffix('.pending.m4a')
    try:
        shutil.copyfile(encoded, staging)
        staging.replace(destination)
    finally:
        staging.unlink(missing_ok=True)
    return round(duration * 1000)


def edge(text, profile, destination):
    run([sys.executable, '-m', 'edge_tts', '--voice', profile['voice'],
         '--rate=' + profile.get('rate', '+0%'), '--pitch=' + profile.get('pitch', '+0Hz'),
         '--volume=' + profile.get('volume', '+0%'), '--text', text, '--write-media', destination])


def retry(action, attempts=4):
    for attempt in range(attempts):
        try:
            return action()
        except Exception as error:
            if attempt == attempts - 1:
                raise
            delay = min(60, 5 * 2 ** attempt)
            print(f'Retry {attempt + 1}/{attempts}: {str(error)[:180]}; wait {delay}s', file=sys.stderr, flush=True)
            time.sleep(delay)


class Cosy:
    def __init__(self):
        self.client = None

    def generate(self, row, profile, destination, temp):
        # Entire retries/backoff stay inside the lock: the public queue is serial.
        with COSY_LOCK:
            def attempt():
                from gradio_client import Client, handle_file
                reference = HERE / 'me-ref.wav'
                try:
                    inspect(reference)
                except (ValueError, RuntimeError):
                    ref_raw = temp / 'reference.mp3'
                    edge(profile['reference_text'], profile, ref_raw)
                    ref_stage = temp / 'reference.wav'
                    ff('-y', '-i', ref_raw, '-ac', '1', '-ar', '16000', ref_stage)
                    inspect(ref_stage)
                    shutil.copyfile(ref_stage, reference)
                if self.client is None:
                    self.client = Client(profile['space'])
                try:
                    result = self.client.predict(
                        tts_text=row['text'], mode_value='instruct', prompt_text='',
                        prompt_wav_upload=handle_file(str(reference)), prompt_wav_record=None,
                        instruct_text=profile['instruct'],
                        seed=int(hashlib.sha256(row['file'].encode()).hexdigest()[:8], 16) % (2**31),
                        stream=False, ui_lang='Zh', api_name='/generate_audio')
                    # Spaces may wrap the audio component in a tuple or FileData mapping.
                    def paths(value):
                        if isinstance(value, str):
                            yield Path(value)
                        elif isinstance(value, dict):
                            for k in ('path', 'value', 'audio'):
                                if k in value:
                                    yield from paths(value[k])
                        elif isinstance(value, (tuple, list)):
                            for item in value:
                                yield from paths(item)
                    source = next((p for p in paths(result) if p.is_file() and p.suffix.lower() in ('.wav', '.mp3', '.flac', '.ogg')), None)
                    if source is None:
                        raise RuntimeError('CosyVoice returned no local audio file')
                    shutil.copyfile(source, destination)
                    # Silent outputs count as failed attempts, too.
                    inspect(destination)
                except Exception:
                    self.client = None
                    raise
            retry(attempt)


def atomic_json(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    tmp.replace(path)


def read_json(path, default):
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except (FileNotFoundError, ValueError):
        return default


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--persona', help='Comma-separated persona IDs (default: all)')
    flags = parser.add_mutually_exclusive_group()
    flags.add_argument('--only-missing', action='store_true', help='Skip valid existing clips (also the default)')
    flags.add_argument('--force', action='store_true', help='Replace existing clips for selected personas')
    parser.add_argument('--workers', type=int, default=4, help='Parallel workers; CosyVoice remains serial')
    args = parser.parse_args(argv)
    if args.workers < 1:
        parser.error('--workers must be positive')
    profiles = read_json(HERE / 'profiles-neural.json', {})
    selected = set(args.persona.split(',')) if args.persona else set(profiles)
    if selected - set(profiles):
        parser.error('Unknown personas: ' + ', '.join(sorted(selected - set(profiles))))
    with (HERE / 'lines.csv').open(encoding='utf-8', newline='') as source:
        rows = list(csv.DictReader(source))
    # Guard source paths before performing any filesystem writes or network calls.
    seen = set()
    for row in rows:
        expected = f'{row["persona_id"]}/{row["line_id"]}.m4a'
        if row['file'] != expected or '..' in expected or Path(expected).is_absolute() or row['file'] in seen:
            raise ValueError(f'Unsafe/duplicate line path: {row["file"]}')
        seen.add(row['file'])
        if row['persona_id'] not in profiles:
            raise ValueError(f'No profile: {row["persona_id"]}')
    OUT.mkdir(parents=True, exist_ok=True)
    old = read_json(OUT / 'build-status.json', {}).get('lines', {})
    results = {}
    pending = []
    # Validate existing files even for unselected personas; partial runs preserve valid packs.
    for row in rows:
        path = OUT / row['file']
        if path.exists():
            try:
                duration, _ = inspect(path, 2.6)
                results[row['file']] = {**old.get(row['file'], {}), 'status':'existing', 'duration_ms':round(duration * 1000)}
            except Exception as error:
                print(f'Drop {row["file"]}: {error}', file=sys.stderr)
                path.unlink(missing_ok=True)
        if row['persona_id'] in selected and (args.force or row['file'] not in results):
            pending.append(row)

    def checkpoint(running):
        manifest = {'personas': {}}
        for row in rows:
            if results.get(row['file'], {}).get('status') not in ('ok', 'existing'):
                continue
            group = manifest['personas'].setdefault(row['persona_id'], {}).setdefault(row['event'], {})
            group.setdefault(row['tile_code'] or 'default', []).append(row['file'])
        failures = {f:v for f,v in results.items() if v['status'] == 'failed'}
        atomic_json(OUT / 'manifest.json', manifest)
        atomic_json(OUT / 'build-status.json', {
            'status':'running' if running else 'partial' if failures or sum(len(g) for p in manifest['personas'].values() for e in p.values() for g in e.values()) < len(rows) else 'complete',
            'expected':len(rows), 'selected':sorted(selected),
            'rendered':sum(v['status'] in ('ok','existing') for v in results.values()),
            'fallbacks':[f for f,v in results.items() if v.get('fallback')], 'lines':results})

    cosy = Cosy()

    def generate(row):
        profile = profiles[row['persona_id']]
        fallback = False
        reason = None
        try:
            with tempfile.TemporaryDirectory(prefix='mahjong-voice-') as directory:
                temp = Path(directory)
                raw = temp / 'raw.wav' if profile['backend'] == 'cosy' else temp / 'raw.mp3'
                if profile['backend'] == 'cosy':
                    try:
                        cosy.generate(row, profile, raw, temp)
                    except Exception as error:
                        fallback, reason = True, str(error)[-1500:]
                        raw = temp / 'fallback.mp3'
                        retry(lambda: (edge(row['text'], profile, raw), inspect(raw)))
                else:
                    retry(lambda: (edge(row['text'], profile, raw), inspect(raw)))
                duration = process(raw, OUT / row['file'], temp)
            return {'status':'ok', 'backend':'edge' if fallback else profile['backend'],
                    'fallback':fallback, 'fallback_reason':reason, 'duration_ms':duration,
                    'instruct':row.get('instruct', '')}
        except Exception as error:
            (OUT / row['file']).unlink(missing_ok=True)
            return {'status':'failed', 'error':str(error)[-1800:], 'fallback':fallback, 'fallback_reason':reason}

    checkpoint(True)
    try:
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            futures = {pool.submit(generate, row):row for row in pending}
            for count, future in enumerate(as_completed(futures), 1):
                row = futures[future]
                results[row['file']] = future.result()
                checkpoint(True)
                print(f'{count}/{len(pending)} {row["file"]}: {results[row["file"]]["status"]}', flush=True)
    finally:
        checkpoint(False)
    return int(any(v['status'] == 'failed' for v in results.values()))


if __name__ == '__main__':
    sys.exit(main())
