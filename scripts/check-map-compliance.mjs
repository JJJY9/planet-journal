// 地图合规守卫：确认地图只使用天地图官方边界与本地位图，并保留审图号标注。
// 用法：node scripts/check-map-compliance.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MINI = path.join(ROOT, 'miniprogram');
let failed = 0;

function check(name, cond, detail) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (detail ? ' — ' + detail : ''));
    failed++;
  }
}

const config = require(path.join(MINI, 'utils', 'config.js'));
check('map enabled', config.MAP_ENABLED === true);
check('review number present', typeof config.MAP_REVIEW_NUMBER === 'string' && /GS\(\d{4}\)\d+号/.test(config.MAP_REVIEW_NUMBER), config.MAP_REVIEW_NUMBER);
check('map source present', typeof config.MAP_SOURCE === 'string' && config.MAP_SOURCE.length > 0, config.MAP_SOURCE);

const cnMap = require(path.join(MINI, 'data', 'cn-map.js'));
check('source mentions Tianditu', /天地图/.test(String(cnMap.source || '')), cnMap.source);
check('source mentions review number', /GS\(2024\)0650号/.test(String(cnMap.source || '')), cnMap.source);
check('34 province features', Array.isArray(cnMap.features) && cnMap.features.length === 34, cnMap.features && cnMap.features.length);
check('official boundary lines', Array.isArray(cnMap.lines) && cnMap.lines.length >= 8, cnMap.lines && cnMap.lines.length);
check('ten-dash line present', !!cnMap.lines.find((line) => String(line.code) === '990000'));
check('South China Sea islands present', !!cnMap.sea && Array.isArray(cnMap.sea.rings) && cnMap.sea.rings.length >= 100, cnMap.sea && cnMap.sea.rings.length);
check('texture image exists', fs.existsSync(path.join(MINI, 'images', 'cn-texture.jpg')));
check('texture low image exists', fs.existsSync(path.join(MINI, 'images', 'cn-texture-low.jpg')));
check('old relief image removed', !fs.existsSync(path.join(MINI, 'images', 'cn-relief.jpg')) && !fs.existsSync(path.join(MINI, 'images', 'cn-relief-low.jpg')));

// 扫描小程序源码，禁止第三方地图/高程数据源与旧资源。
const forbidden = [
  { pattern: /geo\.datav\.aliyun\.com/i, label: 'DataV GeoAtlas' },
  { pattern: /mapzen/i, label: 'Mapzen' },
  { pattern: /terrarium/i, label: 'Terrarium DEM' },
  { pattern: /api\.mapbox/i, label: 'Mapbox' },
  { pattern: /maps\.google/i, label: 'Google Maps' },
  { pattern: /cn-relief/i, label: 'old relief image' }
];
const offenders = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(full);
      continue;
    }
    if (!/\.(js|json|wxml|wxss|md)$/.test(entry.name)) continue;
    const text = fs.readFileSync(full, 'utf8');
    for (const item of forbidden) {
      if (item.pattern.test(text)) offenders.push(path.relative(ROOT, full) + ' :: ' + item.label);
    }
  }
}
walk(MINI);
check('no third-party map/terrain sources in mini program', offenders.length === 0, offenders.slice(0, 6).join(' | '));

// 所有地图界面必须引用审图号配置。
const pages = ['pages/china/index.js', 'pages/province/index.js', 'packageCity/pages/city/index.js'];
const missing = pages.filter((page) => {
  const text = fs.readFileSync(path.join(MINI, page), 'utf8');
  return !/MAP_REVIEW_NUMBER/.test(text);
});
check('map pages wire review number', missing.length === 0, missing.join(', '));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
