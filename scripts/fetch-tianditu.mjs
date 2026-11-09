// 拉取天地图服务中心公开的省/市/县行政区划 GeoJSON（审图号 GS(2024)0650号）。
// 数据接口：https://cloudcenter.tianditu.gov.cn/api/portal/region/map?gb=156xxxxxx&level=n
// 响应为 gzip + 每 4 字节编码一个 UTF-8 字符的自定义格式，需按官方前端同样方式解码。
// 用法：node scripts/fetch-tianditu.mjs
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'data-src', 'tianditu', 'raw');
const prefectures = require(path.join(ROOT, 'miniprogram', 'data', 'cn-prefectures.js'));

const PROVINCE_GB = {
  '01': '340000', '02': '330000', '03': '360000', '04': '320000', '05': '220000',
  '06': '630000', '07': '350000', '08': '230000', '09': '410000', '10': '130000',
  '11': '430000', '12': '420000', '13': '650000', '14': '540000', '15': '620000',
  '16': '450000', '18': '520000', '19': '210000', '20': '150000', '21': '640000',
  '22': '110000', '23': '310000', '24': '140000', '25': '370000', '26': '610000',
  '28': '120000', '29': '530000', '30': '440000', '31': '460000', '32': '510000',
  '33': '500000', HK: '810000', MO: '820000', TW: '710000'
};

// 台湾 9 个城市在官方数据里的编码（省级 children 接口返回的 gb）。
const TW_CITY_GB = {
  '台北': '710009', '新北': '710012', '桃园': '710018', '台中': '710016',
  '台南': '710014', '高雄': '710001', '基隆': '710004', '新竹': '710019', '嘉义': '710005'
};

function fetchBuf(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 30000 }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', reject);
  });
}

function decodeMapResponse(buf) {
  const gz = zlib.gunzipSync(buf);
  const bytes = new Int8Array(gz);
  const chars = [];
  for (let i = 0; i < bytes.length; i += 4) {
    let value = 0;
    for (let o = i; o <= i + 3; o++) value += (255 & bytes[o]) << (8 * (3 - o));
    value >>= 2;
    chars.push(value & 255);
  }
  return JSON.parse(Buffer.from(chars).toString('utf8'));
}

async function fetchRegion(gb, level, key) {
  const file = path.join(OUT_DIR, key + '.json');
  if (fs.existsSync(file)) return { key, cached: true };
  const url = 'https://cloudcenter.tianditu.gov.cn/api/portal/region/map?gb=156' + gb + '&level=' + level;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetchBuf(url);
      if (res.status !== 200) throw new Error('HTTP ' + res.status);
      if (res.body.length < 2 || res.body[0] !== 0x1f || res.body[1] !== 0x8b) {
        throw new Error('not gzip: ' + res.body.toString('utf8').slice(0, 80));
      }
      const data = decodeMapResponse(res.body);
      fs.writeFileSync(file, JSON.stringify(data));
      return { key, features: (data.features || []).length };
    } catch (e) {
      if (attempt === 3) return { key, error: e.message };
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  return { key, error: 'unknown' };
}

const tasks = [];
tasks.push({ gb: '000000', level: 2, key: 'national' });
for (const code of Object.keys(PROVINCE_GB)) {
  tasks.push({ gb: PROVINCE_GB[code], level: 1, key: 'prov-' + code });
  tasks.push({ gb: PROVINCE_GB[code], level: 2, key: 'prov-' + code + '-l2' });
}
for (const code of Object.keys(prefectures)) {
  for (const pref of prefectures[code]) {
    if (!pref.adcode || !/^\d{6}$/.test(String(pref.adcode))) continue;
    tasks.push({ gb: String(pref.adcode), level: 1, key: 'city-' + pref.adcode });
  }
}
for (const name of Object.keys(TW_CITY_GB)) {
  tasks.push({ gb: TW_CITY_GB[name], level: 1, key: 'twcity-' + TW_CITY_GB[name] });
}
// 澳门官方可能把堂区放在更深层级，额外探测。
tasks.push({ gb: '820000', level: 3, key: 'mo-l3' });
tasks.push({ gb: '820000', level: 4, key: 'mo-l4' });

fs.mkdirSync(OUT_DIR, { recursive: true });
console.log('fetch tasks', tasks.length);

let cursor = 0;
let done = 0;
const failures = [];
async function worker() {
  while (cursor < tasks.length) {
    const task = tasks[cursor++];
    const result = await fetchRegion(task.gb, task.level, task.key);
    done++;
    if (result.error) {
      failures.push(result);
      console.log('FAIL', result.key, result.error);
    }
    if (done % 40 === 0) console.log('progress', done, '/', tasks.length);
  }
}
await Promise.all(Array.from({ length: 5 }, worker));
fs.writeFileSync(path.join(OUT_DIR, '_failures.json'), JSON.stringify(failures, null, 2));
console.log('done', done, 'failures', failures.length);
