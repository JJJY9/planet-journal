// 已弃用：地图背景已改为 scripts/build-texture.mjs 的本地装饰底纹，不再使用 Mapzen 地形。
// 生成中国地形浮雕图：Mapzen Terrarium 高程瓦片 → 暖色山体阴影 JPEG。
// 用法：node scripts/build-terrain.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'miniprogram', 'images', 'cn-relief.jpg');
const LOW_OUT = path.join(ROOT, 'miniprogram', 'images', 'cn-relief-low.jpg');
const BOUNDS = { lonMin: 73, lonMax: 135.5, latMin: 17.5, latMax: 54 };
const Z = 6;
const WIDTH = 1080;
const COS = Math.cos(((BOUNDS.latMin + BOUNDS.latMax) / 2) * Math.PI / 180);
const HEIGHT = Math.round(WIDTH * (BOUNDS.latMax - BOUNDS.latMin) / ((BOUNDS.lonMax - BOUNDS.lonMin) * COS));

function lonToWorldX(lon) {
  return (lon + 180) / 360 * 256 * Math.pow(2, Z);
}
function latToWorldY(lat) {
  const s = Math.sin(lat * Math.PI / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * Math.pow(2, Z);
}

const x0 = Math.floor(lonToWorldX(BOUNDS.lonMin) / 256);
const x1 = Math.floor(lonToWorldX(BOUNDS.lonMax) / 256);
const y0 = Math.floor(latToWorldY(BOUNDS.latMax) / 256);
const y1 = Math.floor(latToWorldY(BOUNDS.latMin) / 256);
console.log('tiles', x0, x1, y0, y1, 'count', (x1 - x0 + 1) * (y1 - y0 + 1));

const tiles = new Map();
async function loadTile(x, y) {
  const key = x + '/' + y;
  if (tiles.has(key)) return tiles.get(key);
  const url = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + Z + '/' + x + '/' + y + '.png';
  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('tile failed ' + key + ' ' + res.status);
      const png = Buffer.from(await res.arrayBuffer());
      const raw = await sharp(png).raw().toBuffer({ resolveWithObject: true });
      const tile = { data: raw.data, width: raw.info.width, height: raw.info.height, channels: raw.info.channels };
      tiles.set(key, tile);
      return tile;
    } catch (e) {
      lastError = e;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastError;
}

console.log('downloading tiles…');
for (let x = x0; x <= x1; x++) {
  for (let y = y0; y <= y1; y++) {
    await loadTile(x, y);
  }
}
console.log('tiles ready', tiles.size);

function elevationAt(lon, lat) {
  const wx = lonToWorldX(lon);
  const wy = latToWorldY(lat);
  const tx = Math.floor(wx / 256);
  const ty = Math.floor(wy / 256);
  const tile = tiles.get(tx + '/' + ty);
  if (!tile) return 0;
  const px = Math.min(255, Math.max(0, Math.floor(wx - tx * 256)));
  const py = Math.min(255, Math.max(0, Math.floor(wy - ty * 256)));
  const i = (py * tile.width + px) * tile.channels;
  const r = tile.data[i];
  const g = tile.data[i + 1];
  const b = tile.data[i + 2];
  return r * 256 + g + b / 256 - 32768;
}

const elevations = new Float32Array(WIDTH * HEIGHT);
for (let y = 0; y < HEIGHT; y++) {
  const lat = BOUNDS.latMax - (y + 0.5) / HEIGHT * (BOUNDS.latMax - BOUNDS.latMin);
  for (let x = 0; x < WIDTH; x++) {
    const lon = BOUNDS.lonMin + (x + 0.5) / WIDTH * (BOUNDS.lonMax - BOUNDS.lonMin);
    elevations[y * WIDTH + x] = elevationAt(lon, lat);
  }
}

const stops = [
  [0, [116, 143, 92]],
  [200, [146, 152, 99]],
  [500, [181, 162, 101]],
  [1000, [190, 145, 92]],
  [1500, [165, 116, 81]],
  [2500, [138, 95, 72]],
  [3500, [116, 82, 69]],
  [4500, [236, 231, 219]],
  [7000, [250, 249, 244]]
];
function ramp(elev) {
  if (elev <= 0) return [56, 100, 130];
  let a = stops[0];
  let b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (elev >= stops[i][0] && elev <= stops[i + 1][0]) {
      a = stops[i];
      b = stops[i + 1];
      break;
    }
  }
  const t = Math.max(0, Math.min(1, (elev - a[0]) / (b[0] - a[0] || 1)));
  return [a[1][0] + (b[1][0] - a[1][0]) * t, a[1][1] + (b[1][1] - a[1][1]) * t, a[1][2] + (b[1][2] - a[1][2]) * t];
}

const cell = 256 * Math.pow(2, Z) / WIDTH; // 近似像素间距（米）
const rgb = Buffer.alloc(WIDTH * HEIGHT * 3);
for (let y = 0; y < HEIGHT; y++) {
  for (let x = 0; x < WIDTH; x++) {
    const i = y * WIDTH + x;
    const e = elevations[i];
    const ex = elevations[y * WIDTH + Math.min(WIDTH - 1, x + 1)] - elevations[y * WIDTH + Math.max(0, x - 1)];
    const ey = elevations[Math.min(HEIGHT - 1, y + 1) * WIDTH + x] - elevations[Math.max(0, y - 1) * WIDTH + x];
    const dzdx = ex / (2 * cell);
    const dzdy = ey / (2 * cell);
    const slope = Math.atan(Math.sqrt(dzdx * dzdx + dzdy * dzdy));
    const aspect = Math.atan2(dzdy, -dzdx);
    const zenith = 45 * Math.PI / 180;
    const azimuth = 315 * Math.PI / 180;
    const illum = Math.cos(zenith) * Math.cos(slope) + Math.sin(zenith) * Math.sin(slope) * Math.cos(azimuth - aspect);
    const shade = Math.max(0.35, Math.min(1.25, 0.55 + illum * 0.55));
    const base = ramp(e);
    const wr = base[0] * shade;
    const wg = base[1] * shade;
    const wb = base[2] * shade;
    const o = i * 3;
    rgb[o] = Math.max(0, Math.min(255, Math.round(wr * 0.94 + 10)));
    rgb[o + 1] = Math.max(0, Math.min(255, Math.round(wg * 0.94 + 8)));
    rgb[o + 2] = Math.max(0, Math.min(255, Math.round(wb * 0.94 + 4)));
  }
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const image = sharp(rgb, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } });
await image.jpeg({ quality: 84, mozjpeg: true }).toFile(OUT);
await sharp(rgb, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
  .resize({ width: 360 })
  .jpeg({ quality: 76, mozjpeg: true })
  .toFile(LOW_OUT);
console.log('wrote', OUT, (fs.statSync(OUT).size / 1024).toFixed(1) + 'KB');
console.log('wrote', LOW_OUT, (fs.statSync(LOW_OUT).size / 1024).toFixed(1) + 'KB');
