// 结构检查：页面、自定义组件与隐私授权组件挂载
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('miniprogram');
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
const missing = [];
const pages = [];
const pageJsons = {};

for (const page of app.pages || []) pages.push(page);
const subs = app.subpackages || app.subPackages || [];
for (const sub of subs) {
  for (const page of sub.pages || []) pages.push(path.join(sub.root, page).split(path.sep).join('/'));
}

for (const page of pages) {
  for (const ext of ['.js', '.wxml', '.json']) {
    const file = path.join(ROOT, page + ext);
    if (!fs.existsSync(file)) missing.push(page + ext);
  }
  const jsonFile = path.join(ROOT, page + '.json');
  if (fs.existsSync(jsonFile)) {
    try {
      pageJsons[page] = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
    } catch (e) {
      missing.push('invalid json: ' + page + '.json');
    }
  }
}

const componentRefs = [];
function collect(map, ownerDir) {
  for (const name of Object.keys(map || {})) {
    componentRefs.push({ name: name, raw: String(map[name] || ''), ownerDir: ownerDir });
  }
}
collect(app.usingComponents, '');
for (const page of pages) collect((pageJsons[page] || {}).usingComponents, path.dirname(page));

for (const ref of componentRefs) {
  const raw = ref.raw.replace(/\.(js|json|wxml|wxss)$/, '');
  const base = raw.startsWith('/')
    ? raw.slice(1)
    : path.normalize(path.join(ref.ownerDir, raw));
  for (const ext of ['.js', '.wxml', '.json', '.wxss']) {
    if (!fs.existsSync(path.join(ROOT, base + ext))) missing.push('component:' + ref.name + ext + ' (' + ref.raw + ')');
  }
}

// 调用隐私接口的页面必须挂载隐私授权组件
const PRIVACY_PAGES = [
  'pages/add/index',
  'pages/backup/index',
  'packageCity/pages/city/index',
  'pages/flipbook/index',
  'pages/highlights/index',
  'pages/me/index',
  'pages/poster/index',
  'pages/profile/index'
];
for (const page of PRIVACY_PAGES) {
  const json = pageJsons[page];
  if (!json || !json.usingComponents || !json.usingComponents['privacy-gate']) {
    missing.push('privacy-gate not registered: ' + page);
  }
  const wxmlFile = path.join(ROOT, page + '.wxml');
  if (fs.existsSync(wxmlFile) && fs.readFileSync(wxmlFile, 'utf8').indexOf('<privacy-gate') < 0) {
    missing.push('privacy-gate not mounted: ' + page);
  }
}

const gateWxmlFile = path.join(ROOT, 'components/privacy-gate/index.wxml');
if (fs.existsSync(gateWxmlFile)) {
  const gateWxml = fs.readFileSync(gateWxmlFile, 'utf8');
  if (gateWxml.indexOf('id="agree-btn"') < 0) missing.push('privacy-gate: missing agree-btn id');
  if (gateWxml.indexOf('open-type="agreePrivacyAuthorization"') < 0) missing.push('privacy-gate: missing agree open-type');
  if (gateWxml.indexOf('bindagreeprivacyauthorization=') < 0) missing.push('privacy-gate: missing agree bind');
}
const appJsFile = path.join(ROOT, 'app.js');
if (fs.existsSync(appJsFile)) {
  const appJs = fs.readFileSync(appJsFile, 'utf8');
  const registrations = appJs.match(/wx\.onNeedPrivacyAuthorization\s*\(\s*handlePrivacyNeed\s*\)/g) || [];
  if (registrations.length !== 1) missing.push('privacy listener must be registered exactly once');
}

const tabs = (app.tabBar && app.tabBar.list) || [];
for (const tab of tabs) {
  if (pages.indexOf(tab.pagePath) < 0) missing.push('tabBar: ' + tab.pagePath);
}

console.log('pages: ' + pages.length + ' (' + subs.length + ' subpackage)');
console.log('components: ' + componentRefs.length + ', privacy pages: ' + PRIVACY_PAGES.length);
if (missing.length) {
  console.error('missing files:');
  for (const item of missing) console.error('  ' + item);
  process.exit(1);
}
