// 结构检查：app.json 里注册的页面必须有 js/wxml/json 文件
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('miniprogram');
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
const missing = [];
const pages = [];

for (const page of app.pages || []) pages.push(page);
const subs = app.subpackages || app.subPackages || [];
for (const sub of subs) {
  for (const page of sub.pages || []) pages.push(path.join(sub.root, page));
}
for (const page of pages) {
  for (const ext of ['.js', '.wxml', '.json']) {
    const file = path.join(ROOT, page + ext);
    if (!fs.existsSync(file)) missing.push(page + ext);
  }
}
const tabs = (app.tabBar && app.tabBar.list) || [];
for (const tab of tabs) {
  if (pages.indexOf(tab.pagePath) < 0) missing.push('tabBar: ' + tab.pagePath);
}

console.log('pages: ' + pages.length + ' (' + subs.length + ' subpackage)');
if (missing.length) {
  console.error('missing files:');
  for (const item of missing) console.error('  ' + item);
  process.exit(1);
}
