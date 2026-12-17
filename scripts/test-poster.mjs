// 海报画布布局测试：小屏/大屏下照片、备注与页脚不重叠，整体按画布高度等比缩放
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const poster = require('../miniprogram/utils/poster.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

// 画布宽高比 702:1100 来自海报页 wxss（rpx），高度随屏宽变化
const CANVAS_RATIO = 702 / 1100;
const HEIGHTS = [400, 469, 550, 572, 607, 631, 700];

const base = poster.layout(351, 550, { extras: 0, hasNote: false });
check('base scale is 1', base.scale === 1, String(base.scale));
check('base pad', base.pad === 34, String(base.pad));
check('base photo position', base.photoY === 196 && base.photoW === 283, base.photoY + '/' + base.photoW);
check('base main photo height', Math.abs(base.photoH - 550 * 0.34) < 0.01, String(base.photoH));
check('base footer inside canvas', base.footerY < base.footerSubY && base.footerSubY < 550);
check('base small width', Math.abs(base.smallW - (283 - 18) / 3) < 0.01, String(base.smallW));

// 在全部屏宽 × 配图数 × 有无备注组合上验证布局不变式
const results = {};
function invariant(name, ok, detail) {
  if (!(name in results)) results[name] = { ok: true, detail: '' };
  if (!ok && results[name].ok) results[name] = { ok: false, detail: detail };
}

for (const H of HEIGHTS) {
  const W = Math.round(H * CANVAS_RATIO * 100) / 100;
  const s = H / 550;
  for (const extras of [0, 1, 2]) {
    for (const hasNote of [false, true]) {
      const L = poster.layout(W, H, { extras: extras, hasNote: hasNote });
      const tag = 'H=' + H + ' extras=' + extras + ' note=' + hasNote;
      const photoBottom = L.photoY + L.photoH;
      const footerTop = L.footerY - L.footerSize;
      invariant('header above photo', L.statsY + L.statsSize < L.photoY, tag);
      invariant('photo areas positive', L.photoW > 0 && L.smallW > 0 && L.photoH > 0, tag);
      invariant('footer sub inside canvas', L.footerSubY + 3 * s <= H + 0.01, tag);
      if (extras > 0) {
        const smallBottom = L.smallY + L.smallH;
        invariant('small row below main photo', L.smallY - photoBottom >= 15 * s, tag + ' gap=' + (L.smallY - photoBottom).toFixed(2));
        invariant('small row above footer', smallBottom <= L.footerY - L.footerSize + 0.01, tag);
        if (hasNote) {
          const noteTop = L.noteY - 13 * s;
          invariant('note below small row', noteTop - smallBottom >= 7.9 * s, tag + ' gap=' + (noteTop - smallBottom).toFixed(2));
        }
      } else {
        invariant('main photo above footer', photoBottom <= L.footerY - L.footerSize + 0.01, tag);
      }
      if (hasNote) {
        invariant('note above footer text', L.noteY <= footerTop + 0.01 && L.noteY + 3 * s <= L.footerY - 2 * s, tag);
        invariant('note below photos', L.noteY - 13 * s >= photoBottom + 3 * s, tag);
      }
    }
  }
}
for (const name of Object.keys(results)) {
  check(name + ' (all sizes)', results[name].ok, results[name].detail);
}

// 320pt 小屏回归：此前 smallY 固定为 375.5、备注被压在 H-72=397，三图 + 备注严重重叠
const small = poster.layout(299.54, 469, { extras: 2, hasNote: true });
const smallGap = small.noteY - 13 * small.scale - (small.smallY + small.smallH);
check('small screen note clears extra photos', smallGap >= 8 * small.scale - 0.05, smallGap.toFixed(2));
check('small screen note clears footer', small.noteY <= small.footerY - small.footerSize, small.noteY + '/' + small.footerY);

// 等比缩放：任意高度下坐标/字号与基准 550 成同一比例
for (const H of [469, 631]) {
  const s = H / 550;
  const L = poster.layout(351 * s, H, { extras: 2, hasNote: true });
  const ref = poster.layout(351, 550, { extras: 2, hasNote: true });
  const keys = ['photoY', 'photoH', 'smallY', 'smallH', 'noteY', 'footerY', 'titleSize', 'noteSize', 'smallW'];
  let ok = true;
  for (const key of keys) {
    if (Math.abs(L[key] / s - ref[key]) > 0.05) ok = false;
  }
  check('layout scales with height ' + H, ok);
}

// 统计行列位置：1~2 位数保持基准版面，三位数及以上数字与标签、后续列不重叠且不超出画布
const baseCols = poster.statsColumns({ photo: 12, video: 3, trip: 1 }, 1);
check('stats columns keep baseline offsets for 1-2 digit counts',
  baseCols.photoLabel === 30 && baseCols.videoValue === 92 && baseCols.videoLabel === 112 &&
  baseCols.tripValue === 186 && baseCols.tripLabel === 206,
  JSON.stringify(baseCols));
let colsOk = true;
let colsDetail = '';
for (const scale of [400 / 550, 1, 700 / 550]) {
  const s = scale;
  const pad = 34 * s;
  const W = 351 * s;
  const valueW = (n) => String(n).length * 10.5 * s;
  const labelW = 33 * s;
  const gap = 3 * s;
  for (const photo of [8, 120, 1500, 12000]) {
    for (const video of [2, 105, 1020]) {
      for (const trip of [7, 365, 2026]) {
        const cols = poster.statsColumns({ photo: photo, video: video, trip: trip }, s);
        const tag = 'scale=' + s.toFixed(2) + ' ' + photo + '/' + video + '/' + trip;
        const ok = cols.photoLabel >= valueW(photo) + gap &&
          cols.videoValue >= cols.photoLabel + labelW + gap &&
          cols.videoLabel >= cols.videoValue + valueW(video) + gap &&
          cols.tripValue >= cols.videoLabel + labelW + gap &&
          cols.tripLabel >= cols.tripValue + valueW(trip) + gap &&
          pad + cols.tripLabel + labelW <= pad + W - pad + 0.01;
        if (!ok && colsOk) {
          colsOk = false;
          colsDetail = tag + ' ' + JSON.stringify(cols);
        }
      }
    }
  }
}
check('stats columns do not overlap for 1-5 digit counts (all sizes)', colsOk, colsDetail);
const threeDigit = poster.statsColumns({ photo: 120, video: 105, trip: 365 }, 1);
check('three-digit stats shift labels right of old fixed offsets',
  threeDigit.videoLabel > 112 && threeDigit.tripLabel > 206 && threeDigit.photoLabel > 30,
  JSON.stringify(threeDigit));
const fallbackCols = poster.statsColumns(null, 0);
check('stats columns tolerate empty input', fallbackCols.photoLabel === 30 && fallbackCols.tripLabel === 206, JSON.stringify(fallbackCols));

// 边界入参不抛错
const fallback = poster.layout(351, 0, null);
check('invalid height falls back to design height', fallback.scale === 1);
const clamped = poster.layout(351, 550, { extras: 9, hasNote: false });
check('too many extras clamped to 2', clamped.extras === 2);
const noExtras = poster.layout(351, 550, { extras: -2, hasNote: false });
check('negative extras treated as 0', noExtras.extras === 0 && noExtras.smallY === 0);

// 画布单行文字截断：超宽时按码点截断加省略号，不拆开表情等代理对
const measure = (value) => Array.from(value).length * 10;
check('fitText keeps text that fits', poster.fitText('杭州 · 2025.08', 200, measure) === '杭州 · 2025.08');
const fitted = poster.fitText('湘西土家族苗族自治州湘西土家族苗族自治州', 100, measure);
check('fitText truncates with ellipsis within width',
  fitted.endsWith('…') && measure(fitted) <= 100 && Array.from(fitted).length === 10, fitted);
const emoji = poster.fitText('😀😀😀😀', 35, measure);
check('fitText never splits surrogate pairs', emoji === '😀😀…', emoji);
check('fitText tolerates empty or invalid input',
  poster.fitText(null, 100, measure) === '' && poster.fitText('abc', 0, measure) === 'abc' &&
    poster.fitText('abc', 5, null) === 'abc');

// 页脚署名行右侧为「✦」角标让位：任何画布高度下可用宽度小于正文最大宽度且保持为正
let footerWidthOk = true;
for (const H of HEIGHTS) {
  const W = Math.round(H * CANVAS_RATIO * 100) / 100;
  const L = poster.layout(W, H, { extras: 0, hasNote: false });
  if (!(L.footerSubMaxWidth > 0 && L.footerSubMaxWidth < L.maxTextWidth &&
    L.footerSubMaxWidth <= L.maxTextWidth - L.footerSubSize * 2 + 0.01)) footerWidthOk = false;
}
check('footer sub width reserves room for corner mark (all sizes)', footerWidthOk);

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
