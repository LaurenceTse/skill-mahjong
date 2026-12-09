#!/usr/bin/env node
// Compatibility entry point. Neural synthesis replaces the macOS placeholders.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeCSV } from './lines.mjs';
await writeCSV();
if (!process.argv.includes('--lines-only')) {
  const child = spawn('python3', [fileURLToPath(new URL('./build-neural.py', import.meta.url)), ...process.argv.slice(2)], {stdio:'inherit'});
  child.on('error', error => { console.error(error.message); process.exitCode=1; });
  child.on('exit', code => { process.exitCode=code ?? 1; });
}
