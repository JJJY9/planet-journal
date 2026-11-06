// 主包/分包体积检查：微信小程序单个分包上限 2MB
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('miniprogram');
const SUB = path.join(ROOT, 'packageScene');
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

const subBytes = dirSize(SUB);
const mainBytes = dirSize(ROOT) - subBytes;
const kb = (bytes) => (bytes / 1024).toFixed(0) + 'KB';

console.log('main package:      ' + kb(mainBytes));
console.log('packageScene:      ' + kb(subBytes));
console.log('total:             ' + kb(mainBytes + subBytes));

let failed = false;
if (mainBytes > MAIN_LIMIT) {
  console.error('main package exceeds 1.8MB guard: ' + kb(mainBytes));
  failed = true;
}
if (subBytes > SUB_LIMIT) {
  console.error('packageScene exceeds 1.9MB guard: ' + kb(subBytes));
  failed = true;
}
if (failed) process.exit(1);
