// 隐私与数据合规守卫：确认小程序不联网上传、敏感能力有隐私门、隐私说明覆盖必需条目。
// 用法：node scripts/check-privacy.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(full, out);
    } else if (entry.name.endsWith('.js')) {
      out.push(full);
    }
  }
}

const jsFiles = [];
walk(MINI, jsFiles);

const networkPatterns = [
  /wx\.request\s*\(/,
  /wx\.uploadFile\s*\(/,
  /wx\.downloadFile\s*\(/,
  /wx\.connectSocket\s*\(/,
  /wx\.cloud\s*\./,
  /wx\.getLocation\s*\(/,
  /wx\.onLocationChange\s*\(/,
  /wx\.startLocationUpdate\s*\(/,
  /wx\.getClipboardData\s*\(/
];
const networkHits = [];
for (const file of jsFiles) {
  const text = fs.readFileSync(file, 'utf8');
  for (const pattern of networkPatterns) {
    if (pattern.test(text)) networkHits.push(path.relative(ROOT, file) + ' :: ' + pattern.source);
  }
}
check('no network or location APIs', networkHits.length === 0, networkHits.slice(0, 6).join(' | '));

const sensitivePatterns = [
  /wx\.saveImageToPhotosAlbum\s*\(/,
  /wx\.saveVideoToPhotosAlbum\s*\(/,
  /wx\.chooseMedia\s*\(/,
  /wx\.chooseMessageFile\s*\(/,
  /wx\.chooseAvatar\s*\(/,
  /wx\.setClipboardData\s*\(/
];
const gateMissing = [];
for (const file of jsFiles) {
  const text = fs.readFileSync(file, 'utf8');
  if (!sensitivePatterns.some((pattern) => pattern.test(text))) continue;
  // 只检查页面目录；组件与工具不直接承载隐私门。
  const rel = path.relative(MINI, file);
  if (!/pages[\\/].*[\\/]index\.js$/.test(rel)) continue;
  const dir = path.dirname(file);
  const json = path.join(dir, 'index.json');
  const wxml = path.join(dir, 'index.wxml');
  const hasGate = (fs.existsSync(json) && /privacy-gate/.test(fs.readFileSync(json, 'utf8'))) ||
    (fs.existsSync(wxml) && /privacy-gate/.test(fs.readFileSync(wxml, 'utf8')));
  const usesEnsure = /ensureAuthorized|privacyUtil/.test(text);
  if (!hasGate || !usesEnsure) gateMissing.push(rel + ' (gate=' + hasGate + ', util=' + usesEnsure + ')');
}
check('sensitive pages have privacy gate', gateMissing.length === 0, gateMissing.join(' | '));

const appJs = fs.readFileSync(path.join(MINI, 'app.js'), 'utf8');
check('app registers privacy handler', /onNeedPrivacyAuthorization/.test(appJs) && /handlePrivacyNeed/.test(appJs));

const privacyWxml = fs.readFileSync(path.join(MINI, 'pages', 'privacy', 'index.wxml'), 'utf8');
const required = ['相册', '相机', '保存', '文件', '剪贴板', '昵称', '本机'];
const missingCopy = required.filter((word) => privacyWxml.indexOf(word) < 0);
check('privacy page covers sensitive capabilities', missingCopy.length === 0, missingCopy.join(','));

const privacyJson = path.join(MINI, 'pages', 'privacy', 'index.json');
check('privacy page registered', fs.existsSync(privacyJson));

const helpWxml = fs.readFileSync(path.join(MINI, 'pages', 'help', 'index.wxml'), 'utf8');
check('help mentions map source and review number', /审图号/.test(helpWxml) && /天地图/.test(helpWxml));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
