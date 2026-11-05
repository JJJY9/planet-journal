// 用 AWS Open Data Terrain Tiles（Mapzen Terrarium）生成全球等高阴影地形图
// 数据源：https://registry.opendata.aws/terrain-tiles/ （基于 SRTM / ETOPO 等公开高程数据）
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const Z = 3;
const N = 1 << Z;
const TILE = 256;
const MERC = N * TILE;
const OUT_W = 2048;
const OUT_H = 1024;
const TILE_DIR = '.tmp/terrain/tiles';
const OUT = 'miniprogram/packageScene/images/terrain/world-relief.jpg';

fs.mkdirSync(TILE_DIR, { recursive: true });
fs.mkdirSync(path.dirname(OUT), { recursive: true });

async function fetchTile(x, y) {
  const file = path.join(TILE_DIR, `${Z}_${x}_${y}.png`);
  if (fs.existsSync(file) && fs.statSync(file).size > 1000) {
    return fs.readFileSync(file);
  }
  const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`;
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(file, buf);
      return buf;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  throw new Error('tile failed ' + url + ' ' + (lastErr && lastErr.message));
}

const elevMerc = new Float32Array(MERC * MERC);
const tasks = [];
for (let x = 0; x < N; x++) {
  for (let y = 0; y < N; y++) tasks.push([x, y]);
}

let cursor = 0;
let done = 0;
async function worker() {
  while (cursor < tasks.length) {
    const [x, y] = tasks[cursor++];
    const buf = await fetchTile(x, y);
    const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
    const ch = info.channels;
    for (let py = 0; py < TILE; py++) {
      for (let px = 0; px < TILE; px++) {
        const o = (py * TILE + px) * ch;
        const e = data[o] * 256 + data[o + 1] + data[o + 2] / 256 - 32768;
        elevMerc[(y * TILE + py) * MERC + (x * TILE + px)] = e;
      }
    }
    done++;
    if (done % 8 === 0 || done === tasks.length) {
      console.log(`tiles ${done}/${tasks.length}`);
    }
  }
}

await Promise.all(Array.from({ length: 10 }, worker));

function sampleMerc(mx, my) {
  const x = Math.min(MERC - 1.001, Math.max(0, mx));
  const y = Math.min(MERC - 1.001, Math.max(0, my));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const i00 = elevMerc[y0 * MERC + x0];
  const i10 = elevMerc[y0 * MERC + x0 + 1];
  const i01 = elevMerc[(y0 + 1) * MERC + x0];
  const i11 = elevMerc[(y0 + 1) * MERC + x0 + 1];
  return i00 * (1 - fx) * (1 - fy) + i10 * fx * (1 - fy) + i01 * (1 - fx) * fy + i11 * fx * fy;
}

const E = new Float32Array(OUT_W * OUT_H);
const DEG = Math.PI / 180;
for (let j = 0; j < OUT_H; j++) {
  const lat = 90 - ((j + 0.5) / OUT_H) * 180;
  const latRad = lat * DEG;
  const yF = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2;
  const my = Math.min(MERC - 1, Math.max(0, yF * MERC));
  for (let i = 0; i < OUT_W; i++) {
    const lon = ((i + 0.5) / OUT_W) * 360 - 180;
    const mx = ((lon + 180) / 360) * MERC;
    E[j * OUT_W + i] = sampleMerc(mx, my);
  }
}

function mix(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k
  ];
}

function ramp(e) {
  if (e <= 0) return [12, 20, 46];
  if (e < 200) return mix([20, 40, 78], [30, 64, 88], e / 200);
  if (e < 800) return mix([30, 64, 88], [52, 102, 92], (e - 200) / 600);
  if (e < 1800) return mix([52, 102, 92], [112, 110, 66], (e - 800) / 1000);
  if (e < 3200) return mix([112, 110, 66], [176, 124, 52], (e - 1800) / 1400);
  if (e < 5000) return mix([176, 124, 52], [222, 176, 100], (e - 3200) / 1800);
  return mix([222, 176, 100], [244, 232, 206], Math.min(1, (e - 5000) / 3000));
}

const lx = -0.45, ly = -0.60, lz = 0.66;
const rgb = Buffer.alloc(OUT_W * OUT_H * 3);

for (let j = 0; j < OUT_H; j++) {
  const lat = 90 - ((j + 0.5) / OUT_H) * 180;
  const dx = 111320 * (360 / OUT_W) * Math.max(0.12, Math.cos(lat * DEG));
  const dy = 111320 * (180 / OUT_H);
  const jU = Math.max(0, j - 1);
  const jD = Math.min(OUT_H - 1, j + 1);
  for (let i = 0; i < OUT_W; i++) {
    const iL = Math.max(0, i - 1);
    const iR = Math.min(OUT_W - 1, i + 1);
    const e = E[j * OUT_W + i];
    const dzdx = (E[j * OUT_W + iR] - E[j * OUT_W + iL]) / (2 * dx);
    const dzdy = (E[jD * OUT_W + i] - E[jU * OUT_W + i]) / (2 * dy);

    const nx = -dzdx;
    const ny = -dzdy;
    const nz = 1;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
    const dot = (nx / nl) * lx + (ny / nl) * ly + (nz / nl) * lz;
    let shade = 0.58 + 0.62 * Math.max(0, dot);
    shade = Math.min(1.32, Math.max(0.5, shade));

    const [r, g, b] = ramp(e);
    const o = (j * OUT_W + i) * 3;
    rgb[o] = Math.min(255, Math.round(r * shade));
    rgb[o + 1] = Math.min(255, Math.round(g * shade));
    rgb[o + 2] = Math.min(255, Math.round(b * shade));
  }
}

await sharp(rgb, { raw: { width: OUT_W, height: OUT_H, channels: 3 } })
  .jpeg({ quality: 82, chromaSubsampling: '4:2:0' })
  .toFile(OUT);

const size = fs.statSync(OUT).size;
console.log('terrain written:', OUT, (size / 1024).toFixed(0) + 'KB');
