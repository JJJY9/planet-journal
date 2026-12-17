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

// WXML 守卫：模板里绑定的每个事件处理函数都必须在页面/组件 JS 里有同名方法
// （漏定义或改名后点按会静默无反应），用到的自定义组件标签必须已在 usingComponents 注册
// （漏注册的标签在真机上静默不渲染）。
const BUILTIN_TAGS = new Set([
  'view', 'text', 'image', 'button', 'scroll-view', 'swiper', 'swiper-item', 'block', 'template', 'import', 'include',
  'input', 'textarea', 'picker', 'picker-view', 'picker-view-column', 'navigator', 'icon', 'progress', 'checkbox',
  'checkbox-group', 'radio', 'radio-group', 'switch', 'slider', 'label', 'form', 'canvas', 'video', 'audio', 'camera',
  'live-player', 'live-pusher', 'map', 'cover-view', 'cover-image', 'rich-text', 'web-view', 'ad', 'official-account',
  'open-data', 'movable-area', 'movable-view', 'page-meta', 'navigation-bar', 'root-portal', 'grid-view', 'list-view',
  'sticky-header', 'sticky-section', 'match-media', 'page-container', 'share-element', 'keyboard-accessory', 'editor',
  'functional-page-navigator', 'voip-room', 'channel-live', 'channel-video', 'snapshot', 'span', 'slot', 'wxs'
]);
const HANDLER_ATTR = /\b(?:bind|catch|capture-bind|capture-catch|mut-bind)(?::)?([a-zA-Z]+)\s*=\s*"([^"]*)"/g;
const METHOD_PATTERNS = [
  /^[ \t]+([A-Za-z_$][\w$]*)\s*\(/gm,
  /([A-Za-z_$][\w$]*)\s*:\s*(?:function\b|\([^)]*\)\s*=>)/g
];
const wxmlIssues = [];
let handlerCount = 0;
let tagCount = 0;

function checkWxmlOwner(rel, wxmlFile, jsFile, declared) {
  if (!fs.existsSync(wxmlFile) || !fs.existsSync(jsFile)) return;
  const js = fs.readFileSync(jsFile, 'utf8');
  const wxml = fs.readFileSync(wxmlFile, 'utf8');
  const methods = new Set();
  for (const pattern of METHOD_PATTERNS) {
    pattern.lastIndex = 0;
    let hit;
    while ((hit = pattern.exec(js))) methods.add(hit[1]);
  }
  HANDLER_ATTR.lastIndex = 0;
  let hit;
  while ((hit = HANDLER_ATTR.exec(wxml))) {
    const handler = hit[2].trim();
    if (!/^[A-Za-z_$][\w$]*$/.test(handler)) continue;
    handlerCount++;
    if (!methods.has(handler)) wxmlIssues.push(rel + ': missing handler ' + handler + ' (bind' + hit[1] + ')');
  }
  const tagRe = /<([a-zA-Z][\w-]*)/g;
  while ((hit = tagRe.exec(wxml))) {
    const tag = hit[1];
    if (BUILTIN_TAGS.has(tag) || declared.has(tag)) continue;
    tagCount++;
    wxmlIssues.push(rel + ': undeclared component <' + tag + '>');
  }
}

function declaredFor(jsonFile) {
  let own = {};
  if (jsonFile && fs.existsSync(jsonFile)) {
    try {
      own = JSON.parse(fs.readFileSync(jsonFile, 'utf8')).usingComponents || {};
    } catch (e) {
      own = {};
    }
  }
  return new Set(Object.keys(Object.assign({}, app.usingComponents || {}, own)));
}

for (const page of pages) {
  checkWxmlOwner(page, path.join(ROOT, page + '.wxml'), path.join(ROOT, page + '.js'), declaredFor(path.join(ROOT, page + '.json')));
}
const compRoot = path.join(ROOT, 'components');
if (fs.existsSync(compRoot)) {
  for (const dir of fs.readdirSync(compRoot)) {
    const base = path.join(compRoot, dir);
    if (!fs.statSync(base).isDirectory()) continue;
    checkWxmlOwner('components/' + dir, path.join(base, 'index.wxml'), path.join(base, 'index.js'), declaredFor(path.join(base, 'index.json')));
  }
}
for (const item of wxmlIssues) missing.push('wxml: ' + item);

console.log('pages: ' + pages.length + ' (' + subs.length + ' subpackage)');
console.log('components: ' + componentRefs.length + ', privacy pages: ' + PRIVACY_PAGES.length);
console.log('wxml guard: ' + handlerCount + ' handlers, ' + tagCount + ' issues');
if (missing.length) {
  console.error('missing files:');
  for (const item of missing) console.error('  ' + item);
  process.exit(1);
}
