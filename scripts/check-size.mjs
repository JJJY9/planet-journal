// 主包/分包体积检查：微信小程序单个分包上限 2MB
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('miniprogram');
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
const SUBPACKAGES = app.subpackages || app.subPackages || [];
const MAIN_LIMIT = 1.8 * 1024 * 1024;
const SUB_LIMIT = 1.9 * 1024 * 1024;

function dirSize(dir) {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

const kb = (bytes) => (bytes / 1024).toFixed(0) + 'KB';
const totalBytes = dirSize(ROOT);
let subBytes = 0;
const subSizes = [];
for (const sub of SUBPACKAGES) {
  const size = dirSize(path.join(ROOT, sub.root));
  subBytes += size;
  subSizes.push({ root: sub.root, size });
}
const mainBytes = totalBytes - subBytes;

console.log('main package:      ' + kb(mainBytes));
for (const sub of subSizes) console.log(sub.root + ': ' + kb(sub.size));
console.log('total:             ' + kb(totalBytes));

let failed = false;
if (mainBytes > MAIN_LIMIT) {
  console.error('main package exceeds 1.8MB guard: ' + kb(mainBytes));
  failed = true;
}
for (const sub of subSizes) {
  if (sub.size > SUB_LIMIT) {
    console.error(sub.root + ' exceeds 1.9MB guard: ' + kb(sub.size));
    failed = true;
  }
}
if (failed) process.exit(1);
