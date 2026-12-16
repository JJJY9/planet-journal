// 地图合规守卫：确认地图只使用天地图官方边界与本地位图，并保留审图号标注。
// 同时支持 MAP_ENABLED=false 的关闭地图合规模式。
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
const enabled = config.MAP_ENABLED === true;
check('map switch is boolean', typeof config.MAP_ENABLED === 'boolean', String(config.MAP_ENABLED));
if (enabled) {
  check('review number present', typeof config.MAP_REVIEW_NUMBER === 'string' && /GS\(\d{4}\)\d+号/.test(config.MAP_REVIEW_NUMBER), config.MAP_REVIEW_NUMBER);
  check('map source present', typeof config.MAP_SOURCE === 'string' && config.MAP_SOURCE.length > 0, config.MAP_SOURCE);

  const cnMap = require(path.join(MINI, 'data', 'cn-map.js'));
  check('source mentions Tianditu', /天地图/.test(String(cnMap.source || '')), cnMap.source);
  check('source mentions configured review number', !!config.MAP_REVIEW_NUMBER && String(cnMap.source || '').indexOf(config.MAP_REVIEW_NUMBER) >= 0, cnMap.source);
  check('34 province features', Array.isArray(cnMap.features) && cnMap.features.length === 34, cnMap.features && cnMap.features.length);
  check('official boundary lines', Array.isArray(cnMap.lines) && cnMap.lines.length >= 8, cnMap.lines && cnMap.lines.length);
  check('ten-dash line present', !!cnMap.lines.find((line) => String(line.code) === '990000'));
  check('South China Sea islands present', !!cnMap.sea && Array.isArray(cnMap.sea.rings) && cnMap.sea.rings.length >= 100, cnMap.sea && cnMap.sea.rings.length);
  check('texture image exists', fs.existsSync(path.join(MINI, 'images', 'cn-texture.jpg')));
  check('texture low image exists', fs.existsSync(path.join(MINI, 'images', 'cn-texture-low.jpg')));
  check('old relief image removed', !fs.existsSync(path.join(MINI, 'images', 'cn-relief.jpg')) && !fs.existsSync(path.join(MINI, 'images', 'cn-relief-low.jpg')));

  const bindings = [
    ['pages/china/index.wxml', /review-number=/],
    ['pages/province/index.wxml', /review-number=/],
    ['packageCity/pages/city/index.wxml', /review-number=/]
  ];
  const missingBindings = bindings.filter(([file, pattern]) => {
    const full = path.join(MINI, file);
    return !fs.existsSync(full) || !pattern.test(fs.readFileSync(full, 'utf8'));
  });
  check('map pages bind review number', missingBindings.length === 0, missingBindings.map(([file]) => file).join(', '));

  // 可见的审图号标注必须是完整的 {{ }} 模板表达式：只写在 aria-label 里或被改坏成字面量都不算
  const visibleAttribution = [
    'pages/province/index.wxml',
    'packageCity/pages/city/index.wxml',
    'components/china-map/index.wxml'
  ];
  const missingVisible = visibleAttribution.filter((file) => {
    const full = path.join(MINI, file);
    if (!fs.existsSync(full)) return true;
    const visible = fs.readFileSync(full, 'utf8').replace(/\baria-label="[^"]*"/g, '');
    return !/\{\{[^{}]*审图号[^{}]*\}\}/.test(visible);
  });
  check('map pages render visible attribution text', missingVisible.length === 0, missingVisible.join(', '));

  const components = ['components/china-map/index.js', 'components/province-map/index.js', 'components/city-map/index.js'];
  const missingDraw = components.filter((file) => !/drawReview|reviewNumber/.test(fs.readFileSync(path.join(MINI, file), 'utf8')));
  check('map components draw attribution', missingDraw.length === 0, missingDraw.join(', '));
} else {
  console.log('ok   map disabled mode (attribution/assets not required)');
}

const special = path.join(MINI, 'data', 'special-districts.js');
if (fs.existsSync(special)) {
  const header = fs.readFileSync(special, 'utf8').slice(0, 260);
  check('special districts source label', /天地图/.test(header), header.split('\n')[0]);
}

// 扫描小程序源码，禁止第三方地图/高程数据源与旧资源。
const forbidden = [
  { pattern: /geo\.datav\.aliyun\.com/i, label: 'DataV GeoAtlas URL' },
  { pattern: /DataV GeoAtlas/i, label: 'DataV text' },
  { pattern: /mapzen/i, label: 'Mapzen' },
  { pattern: /terrarium/i, label: 'Terrarium DEM' },
  { pattern: /mapbox/i, label: 'Mapbox' },
  { pattern: /maps\.google|mt\d*\.google/i, label: 'Google Maps' },
  { pattern: /webapi\.amap|amap\.com/i, label: 'AMap' },
  { pattern: /api\.map\.baidu/i, label: 'Baidu Maps' },
  { pattern: /openstreetmap|tile\.osm/i, label: 'OpenStreetMap' },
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

// 地图页面必须引用审图号配置（关闭地图模式不要求）。
if (enabled) {
  const pages = ['pages/china/index.js', 'pages/province/index.js', 'packageCity/pages/city/index.js'];
  const missing = pages.filter((page) => !new RegExp('MAP_REVIEW_NUMBER').test(fs.readFileSync(path.join(MINI, page), 'utf8')));
  check('map pages wire review number', missing.length === 0, missing.join(', '));
}

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
