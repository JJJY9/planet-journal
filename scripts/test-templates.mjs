// 模板守卫：WXML 事件处理函数必须在同名 JS 中定义；纯图标可点控件必须有读屏标签；
// 成功图标的 Toast 标题不超过微信 7 字截断上限。
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('miniprogram');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

function listFiles(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) listFiles(full, out);
    else out.push(full);
  }
  return out;
}

const wxmlFiles = listFiles(ROOT, []).filter((file) => file.endsWith('.wxml'));

// —— 1. 模板里绑定的事件处理函数在对应页面 / 组件 JS 中存在 ——
const missingHandlers = [];
const handlerRe = /\b(?:bind|catch|capture-bind|capture-catch)[:]?([a-z]+)\s*=\s*"([^"]*)"/g;
for (const wxml of wxmlFiles) {
  const jsFile = wxml.replace(/\.wxml$/, '.js');
  if (!fs.existsSync(jsFile)) continue;
  const tpl = fs.readFileSync(wxml, 'utf8');
  const src = fs.readFileSync(jsFile, 'utf8');
  handlerRe.lastIndex = 0;
  let match;
  while ((match = handlerRe.exec(tpl))) {
    const handler = match[2].trim();
    if (!handler || handler.indexOf('{{') >= 0) continue;
    if (!/^[A-Za-z_$][\w$]*$/.test(handler)) continue;
    const defined = new RegExp('(?:^|[^\\w$])' + handler + '\\s*(?:\\(|:\\s*(?:function\\b|\\())').test(src);
    if (!defined) missingHandlers.push(path.relative(ROOT, wxml) + ':' + handler);
  }
}
check('every wxml event handler resolves to a js function', missingHandlers.length === 0, missingHandlers.join(', '));

// —— 2. 纯图标可点的控件（删除 / 清除 / 翻页按钮、可点的图片）必须有 aria-label ——
const ICON_ONLY_CLASS_RE = /(?:^|-)(?:del|clear|close)$/;
const unlabeled = [];
const tagRe = /<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*)\/?>/g;
for (const wxml of wxmlFiles) {
  const tpl = fs.readFileSync(wxml, 'utf8');
  tagRe.lastIndex = 0;
  let match;
  while ((match = tagRe.exec(tpl))) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] || '';
    const tappable = /\b(?:bindtap|catchtap)\s*=/.test(attrs);
    if (!tappable) continue;
    const classMatch = /\bclass="([^"]*)"/.exec(attrs);
    const tokens = classMatch ? classMatch[1].split(/\s+/).filter((token) => token && token.indexOf('{{') < 0 && token.indexOf('}}') < 0) : [];
    const iconOnly = tag === 'image' || tokens.some((token) => ICON_ONLY_CLASS_RE.test(token) || token === 'hud-btn');
    if (!iconOnly) continue;
    const label = /\baria-label\s*=\s*"([^"]*)"/.exec(attrs);
    if (!label || !label[1].trim()) {
      const cls = tokens.join('.') || tag;
      unlabeled.push(path.relative(ROOT, wxml) + ':' + cls);
    }
  }
}
check('icon-only tap targets declare aria-label', unlabeled.length === 0, unlabeled.join(', '));

// —— 3. 关键读屏标签覆盖：日历日期格、照片卡片、旅程卡片、小书卡片带上动态朗读文本 ——
const requiredLabels = [
  ['pages/add/index.wxml', 'aria-label="移除第 {{index + 1}} 张照片"'],
  ['packageCity/pages/city/index.wxml', 'aria-label="删除第 {{pi + 1}} 张照片"'],
  ['packageCity/pages/city/index.wxml', 'aria-label="{{selectMode ? (photo.selected ?'],
  ['pages/journeys/index.wxml', 'aria-label="清除搜索"'],
  ['pages/journeys/index.wxml', 'aria-label="{{trip.place}}'],
  ['pages/highlights/index.wxml', 'aria-label="{{photo.place}}'],
  ['pages/books/index.wxml', 'aria-label="{{item.name}}'],
  ['pages/calendar/index.wxml', "aria-label=\"{{day.day ? day.date + (day.count ?"],
  ['pages/province/index.wxml', "aria-label=\"{{item.name}}，{{item.visited ? '去过，' + item.photoCount"],
  ['pages/insights/index.wxml', 'aria-label="{{year.year}} 年'],
  ['pages/profile/index.wxml', 'aria-label="更换头像"']
];
for (const pair of requiredLabels) {
  const file = path.join(ROOT, pair[0]);
  const src = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  check('aria label present: ' + pair[0] + ' (' + pair[1].slice(0, 28) + ')', src.indexOf(pair[1]) >= 0);
}

// —— 4. showToast 使用 success 图标时标题最多 7 个汉字，超长会被微信省略 ——
const longToasts = [];
const toastRe = /showToast\(\{\s*title:\s*'([^']*)'[^}]*?icon:\s*'success'/g;
for (const jsFile of listFiles(ROOT, []).filter((file) => file.endsWith('.js'))) {
  const src = fs.readFileSync(jsFile, 'utf8');
  toastRe.lastIndex = 0;
  let match;
  while ((match = toastRe.exec(src))) {
    const length = Array.from(match[1]).length;
    if (length > 7) longToasts.push(path.relative(ROOT, jsFile) + ':' + match[1] + '(' + length + ')');
  }
}
check('literal success toast titles fit in 7 chars', longToasts.length === 0, longToasts.join(', '));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
