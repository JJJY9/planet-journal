// 生成地图用的装饰底纹：程序化噪点，不含任何地理/高程数据。
// 用法：node scripts/build-texture.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'miniprogram', 'images', 'cn-texture.jpg');
const LOW_OUT = path.join(ROOT, 'miniprogram', 'images', 'cn-texture-low.jpg');

function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}
function smooth(t) { return t * t * (3 - 2 * t); }
function noise(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const v00 = hash(xi, yi, seed);
  const v10 = hash(xi + 1, yi, seed);
  const v01 = hash(xi, yi + 1, seed);
  const v11 = hash(xi + 1, yi + 1, seed);
  const u = smooth(xf);
  const v = smooth(yf);
  return (v00 * (1 - u) + v10 * u) * (1 - v) + (v01 * (1 - u) + v11 * u) * v;
}
function fbm(x, y, seed) {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  for (let o = 0; o < 5; o++) {
    sum += amp * noise(x * freq, y * freq, seed + o * 19);
    amp *= 0.5;
    freq *= 2.05;
  }
  return sum;
}
function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t)
  ];
}
function build(width, height, seed) {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = x / width * 5.2;
      const ny = y / height * 3.8;
      const e = Math.min(1, Math.max(0, fbm(nx, ny, seed) * 1.12 - 0.06));
      let color = mix([10, 18, 42], [28, 54, 88], Math.min(1, e * 1.9));
      if (e > 0.46) color = mix(color, [58, 112, 126], (e - 0.46) * 1.5);
      if (e > 0.66) color = mix(color, [201, 163, 106], (e - 0.66) * 1.1);
      // 细等高线，纯装饰
      const band = e * 18;
      if (Math.abs(band - Math.floor(band) - 0.5) < 0.035) {
        color = mix(color, [232, 236, 255], 0.16);
      }
      // 暗角
      const dx = (x / width - 0.5) * 2;
      const dy = (y / height - 0.5) * 2;
      const vignette = Math.max(0, 1 - (dx * dx + dy * dy) * 0.55);
      color = mix([5, 8, 20], color, 0.35 + vignette * 0.65);
      // 轻微颗粒
      const grain = (hash(x, y, seed + 99) - 0.5) * 10;
      const index = (y * width + x) * 3;
      buf[index] = Math.max(0, Math.min(255, color[0] + grain));
      buf[index + 1] = Math.max(0, Math.min(255, color[1] + grain));
      buf[index + 2] = Math.max(0, Math.min(255, color[2] + grain));
    }
  }
  return sharp(buf, { raw: { width: width, height: height, channels: 3 } });
}

await build(1080, 777, 20261109).jpeg({ quality: 84 }).toFile(OUT);
await build(360, 259, 20261109).jpeg({ quality: 82 }).toFile(LOW_OUT);
console.log('texture written', fs.statSync(OUT).size, fs.statSync(LOW_OUT).size);
