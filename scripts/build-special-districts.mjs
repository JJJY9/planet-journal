// 从城市页区县边界数据中抽出港澳，供主包省份地图画区界（主包不能引用分包数据）。
// 用法：node scripts/build-special-districts.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'miniprogram', 'packageCity', 'data', 'district-bounds.js');
const OUT = path.join(ROOT, 'miniprogram', 'data', 'special-districts.js');

const all = require(SRC);
const subset = {};
// 直辖市与港澳：省份地图上只有一个地级单位，再叠区界才不显得空。
for (const code of ['22', '23', '28', '33', 'HK', 'MO']) {
  if (all[code]) subset[code] = all[code];
}
const text = '// 直辖市与港澳区界（天地图官方行政区划数据，审图号 GS(2024)0650号，简化后用于省份地图示意）。\n' +
  '// 由 scripts/build-special-districts.mjs 从 packageCity/data/district-bounds.js 生成。\n' +
  'module.exports = ' + JSON.stringify(subset) + ';\n';
fs.writeFileSync(OUT, text);
console.log('written', (Buffer.byteLength(text) / 1024).toFixed(1), 'KB');
