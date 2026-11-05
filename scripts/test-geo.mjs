// 使用真实坐标验证投影与点击命中
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const geo = require('../miniprogram/utils/geo.js');
const WORLD = require('../miniprogram/data/world.js');

const p = {
  rot: 108 * Math.PI / 180,
  tilt: 20 * Math.PI / 180,
  cx: 195,
  cy: 300,
  R: 190
};

let failed = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log('ok   ' + name);
  } else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

// 1. 投影 / 反投影往返
for (const [lon, lat] of [[135.77, 35.01], [100.5, 13.75], [151.21, -33.87], [116.4, 39.9]]) {
  const q = geo.project(lon, lat, p);
  const r = geo.unproject(q[0], q[1], p);
  check(
    'roundtrip ' + lon + ',' + lat,
    r && Math.abs(r.lon - lon) < 0.3 && Math.abs(r.lat - lat) < 0.3,
    r ? r.lon.toFixed(2) + ',' + r.lat.toFixed(2) : 'null'
  );
}

// 1b. 上下拖动改变纬度视角后，投影仍可往返
for (const tiltDeg of [-60, 0, 60]) {
  const p2 = { rot: p.rot, tilt: tiltDeg * geo.DEG, cx: p.cx, cy: p.cy, R: p.R };
  const lon = 108;
  const lat = tiltDeg * 0.7;
  const q = geo.project(lon, lat, p2);
  const r = geo.unproject(q[0], q[1], p2);
  check(
    'tilt roundtrip ' + tiltDeg,
    q[2] > 0 && r && Math.abs(r.lon - lon) < 0.3 && Math.abs(r.lat - lat) < 0.3,
    r ? r.lon.toFixed(2) + ',' + r.lat.toFixed(2) : 'null'
  );
}

// 2. 城市 → 国家命中
const hits = [
  ['Japan', 139.69, 35.69],
  ['China', 116.4, 39.9],
  ['France', 2.35, 48.86],
  ['Australia', 149.13, -35.28],
  ['Iceland', -21.94, 64.15],
  ['United States of America', -100.0, 40.0],
  ['Brazil', -47.9, -15.8]
];
for (const [expected, lon, lat] of hits) {
  const c = geo.hitCountry(WORLD, lon, lat);
  check('hit ' + expected, !!(c && c.n === expected), c ? 'got ' + c.n : 'null');
}

// 3. 海洋应为空
check('ocean is null', geo.hitCountry(WORLD, 170, 0) === null);

// 4. 光点拾取
const pin = { lon: 135.77, lat: 35.01 };
const pq = geo.project(pin.lon, pin.lat, p);
const near = geo.nearestPin([pin], pq[0] + 6, pq[1] - 4, p, 18);
check('pin picking', near === pin);

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
