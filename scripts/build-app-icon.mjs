// 生成提审用小程序图标（512 与 144 PNG）。中国轮廓来自 cn-map 官方省级边界。
// 用法：node scripts/build-app-icon.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'release');
const MAP = require(path.join(ROOT, 'miniprogram', 'data', 'cn-map.js'));

const SIZE = 512;
const BOUNDS = { lonMin: 73, lonMax: 135.5, latMin: 17.5, latMax: 54 };
const BOX = { x: 54, y: 92, w: 404, h: 336 };
const midLat = ((BOUNDS.latMin + BOUNDS.latMax) / 2) * Math.PI / 180;
const cosLat = Math.cos(midLat);
const worldW = (BOUNDS.lonMax - BOUNDS.lonMin) * cosLat;
const worldH = BOUNDS.latMax - BOUNDS.latMin;
const scale = Math.min(BOX.w / worldW, BOX.h / worldH);
const offsetX = BOX.x + (BOX.w - worldW * scale) / 2;
const offsetY = BOX.y + (BOX.h - worldH * scale) / 2;

function project(lon, lat) {
  return [offsetX + (lon - BOUNDS.lonMin) * cosLat * scale, offsetY + (BOUNDS.latMax - lat) * scale];
}

let chinaPath = '';
for (const feature of MAP.features) {
  for (const ring of feature.rings) {
    if (!ring || ring.length < 6) continue;
    const pts = [];
    for (let i = 0; i < ring.length; i += 2) {
      const p = project(ring[i], ring[i + 1]);
      pts.push((i === 0 ? 'M' : 'L') + p[0].toFixed(1) + ' ' + p[1].toFixed(1));
    }
    chinaPath += pts.join(' ') + ' Z ';
  }
}

const beijing = project(116.407, 39.904);
function star(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const radius = i % 2 === 0 ? r : r * 0.42;
    pts.push((cx + Math.cos(angle) * radius).toFixed(1) + ',' + (cy + Math.sin(angle) * radius).toFixed(1));
  }
  return pts.join(' ');
}

function frame(inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B1230"/><stop offset="0.55" stop-color="#141D46"/><stop offset="1" stop-color="#0C2036"/>
    </linearGradient>
    <linearGradient id="china" x1="0.1" y1="0.1" x2="0.9" y2="0.95">
      <stop offset="0" stop-color="#FFB13D"/><stop offset="0.42" stop-color="#FF6B4A"/>
      <stop offset="0.72" stop-color="#E83E8C"/><stop offset="1" stop-color="#3D6BFF"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="45%" r="60%">
      <stop offset="0" stop-color="#FF7A18" stop-opacity="0.35"/><stop offset="1" stop-color="#FF7A18" stop-opacity="0"/>
    </radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="10"/></filter>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" rx="112" fill="url(#bg)"/>
  <circle cx="256" cy="250" r="210" fill="url(#glow)"/>
  ${inner}
</svg>`;
}

const stars = [
  [84, 84, 3], [430, 96, 2.4], [404, 420, 3], [96, 404, 2.2], [452, 250, 1.8], [64, 236, 1.6]
].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#FFF3D6" opacity="0.75"/>`).join('');

const primary = frame(`
  <g filter="url(#blur)" opacity="0.55"><path d="${chinaPath}" fill="#E83E8C"/></g>
  <path d="${chinaPath}" fill="url(#china)" stroke="#FFF3D6" stroke-opacity="0.55" stroke-width="2.2" stroke-linejoin="round"/>
  <polygon points="${star(beijing[0], beijing[1], 22)}" fill="#FFF3D6" stroke="#FFD24A" stroke-width="3"/>
  ${stars}
`);

const planet = frame(`
  <g>
    <circle cx="256" cy="238" r="132" fill="url(#china)"/>
    <path d="M150 210 C210 160 320 160 372 228" stroke="#FFF3D6" stroke-opacity="0.75" stroke-width="10" fill="none" stroke-linecap="round"/>
    <path d="M134 300 C200 350 320 350 380 282" stroke="#0B1230" stroke-opacity="0.35" stroke-width="14" fill="none" stroke-linecap="round"/>
    <ellipse cx="256" cy="260" rx="196" ry="54" fill="none" stroke="#FFD24A" stroke-opacity="0.75" stroke-width="7" transform="rotate(-16 256 260)"/>
    <polygon points="${star(376, 186, 18)}" fill="#FFF3D6"/>
  </g>
  ${stars}
`);

fs.mkdirSync(OUT, { recursive: true });
for (const [key, svg] of [['icon-china', primary], ['icon-planet', planet]]) {
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, key + '-512.png'));
  await sharp(Buffer.from(svg)).resize(144, 144).png().toFile(path.join(OUT, key + '-144.png'));
  console.log(key, fs.statSync(path.join(OUT, key + '-512.png')).size);
}
