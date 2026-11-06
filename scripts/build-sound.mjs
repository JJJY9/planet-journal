// 生成翻页音效：一段 0.32 秒的纸页沙沙声（22.05kHz / 16-bit / 单声道）。
// 运行：node scripts/build-sound.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'miniprogram', 'audio');
const outFile = path.join(outDir, 'page-turn.wav');

const rate = 22050;
const duration = 0.32;
const total = Math.round(rate * duration);
const samples = new Int16Array(total);

// 固定种子，保证每次生成的音效一致。
let seed = 20261106;
function noise() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return (seed / 0xFFFFFFFF) * 2 - 1;
}

let lowFast = 0;
let lowSlow = 0;
let peak = 0;
const raw = new Float64Array(total);
for (let i = 0; i < total; i++) {
  const t = i / rate;
  const attack = Math.min(1, t / 0.014);
  const decay = Math.pow(1 - t / duration, 2.4);
  const flutter = 0.82 + 0.18 * Math.sin(2 * Math.PI * 34 * t);
  const n = noise();
  lowFast += 0.62 * (n - lowFast);
  lowSlow += 0.06 * (lowFast - lowSlow);
  let value = (lowFast * 0.9 - lowSlow * 0.55) * attack * decay * flutter;
  // 末尾 22ms 淡出，避免爆音。
  if (t > duration - 0.022) value *= (duration - t) / 0.022;
  raw[i] = value;
  if (Math.abs(value) > peak) peak = Math.abs(value);
}

const gain = peak > 0 ? 0.46 / peak : 1;
const buffer = Buffer.alloc(44 + total * 2);
buffer.write('RIFF', 0);
buffer.writeUInt32LE(36 + total * 2, 4);
buffer.write('WAVE', 8);
buffer.write('fmt ', 12);
buffer.writeUInt32LE(16, 16);
buffer.writeUInt16LE(1, 20);
buffer.writeUInt16LE(1, 22);
buffer.writeUInt32LE(rate, 24);
buffer.writeUInt32LE(rate * 2, 28);
buffer.writeUInt16LE(2, 32);
buffer.writeUInt16LE(16, 34);
buffer.write('data', 36);
buffer.writeUInt32LE(total * 2, 40);
for (let i = 0; i < total; i++) {
  samples[i] = Math.max(-32768, Math.min(32767, Math.round(raw[i] * gain * 32767)));
  buffer.writeInt16LE(samples[i], 44 + i * 2);
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, buffer);
console.log('wrote', path.relative(root, outFile), Math.round(buffer.length / 1024) + 'KB', total + ' samples');
