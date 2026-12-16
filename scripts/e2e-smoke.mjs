// 微信开发者工具全站烟测：逐页导航、收集控制台错误、检查关键数据与交互。
// 前置：开发者工具已打开本项目，并执行过
//   "D:\software\WX web\微信web开发者工具\cli.bat" auto --project "D:\Code\app" --auto-port 9422
// 用法：
//   node scripts/e2e-smoke.mjs                 # 全量巡检（关键流程缺元素算失败）
//   node scripts/e2e-smoke.mjs --shots .tmp/e2e # 额外保存截图
//   node scripts/e2e-smoke.mjs --ws ws://127.0.0.1:9422
//   node scripts/e2e-smoke.mjs --allow-skip    # 空数据环境下允许关键流程缺元素时跳过
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const automator = require('miniprogram-automator');

const args = process.argv.slice(2);
function argValue(name) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : '';
}
const WS = argValue('--ws') || process.env.AUTO_WS || 'ws://127.0.0.1:9422';
const SHOTS = argValue('--shots');
const ALLOW_SKIP = args.indexOf('--allow-skip') >= 0;

const PROVINCE_CODES = [
  '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12',
  '13', '14', '15', '16', '18', '19', '20', '21', '22', '23', '24', '25',
  '26', '28', '29', '30', '31', '32', '33', 'HK', 'MO', 'TW'
];
const CITY_PLACES = [
  '杭州市', '湘西土家族苗族自治州', '阿坝藏族羌族自治州', '阿拉善盟',
  '玉树藏族自治州', '仙桃市', '三沙市', '北京市', '上海市', '香港',
  '澳门', '台北市', '高雄市', '新星市'
];
const PLAIN_PAGES = [
  '/pages/welcome/index',
  '/pages/passport/index',
  '/pages/me/index',
  '/pages/books/index',
  '/pages/journeys/index',
  '/pages/highlights/index',
  '/pages/insights/index',
  '/pages/calendar/index',
  '/pages/backup/index',
  '/pages/profile/index',
  '/pages/help/index',
  '/pages/privacy/index',
  '/pages/add/index',
  '/pages/poster/index',
  '/pages/flipbook/index',
  '/pages/edit/index'
];
const KNOWN_NOISE = [/routeDone with a webviewId .* is not found/, /^\{\}$/, /^\[\{\}\]$/];

let failures = 0;
let consoleErrors = [];
let visited = 0;
let skipped = 0;
let currentRoute = '';

function check(name, cond, detail) {
  if (cond) {
    console.log('ok   ' + name);
  } else {
    failures++;
    console.log('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

// 关键流程缺元素多半是模板类名或数据回归，默认按失败处理，避免烟测静默绿；空数据环境才传 --allow-skip
function skipFlow(name, reason) {
  if (ALLOW_SKIP) {
    skipped++;
    console.log('skip ' + name + ' — ' + reason);
    return;
  }
  check(name, false, reason);
}

function noteError(message) {
  const text = String(message || '');
  if (!text) return;
  for (const pattern of KNOWN_NOISE) if (pattern.test(text)) return;
  consoleErrors.push(currentRoute + ' :: ' + text.slice(0, 300));
}

async function open(mp, route, wait) {
  currentRoute = route;
  const page = await mp.reLaunch(route);
  await page.waitFor(wait || 1300);
  return page;
}

async function shot(mp, name) {
  if (!SHOTS) return;
  try {
    fs.mkdirSync(SHOTS, { recursive: true });
    await mp.screenshot({ path: path.join(SHOTS, name + '.png') });
  } catch (e) {
    console.log('warn screenshot skipped ' + name);
  }
}

async function main() {
  let mp;
  try {
    mp = await automator.connect({ wsEndpoint: WS });
  } catch (e) {
    console.error('无法连接开发者工具自动化端口 ' + WS);
    console.error('请先打开项目并执行：cli.bat auto --project "D:\\Code\\app" --auto-port 9422');
    process.exit(2);
  }
  mp.on('console', (msg) => {
    if (msg && msg.type === 'error') noteError(JSON.stringify(msg.args || msg));
  });
  mp.on('exception', (err) => noteError(err && (err.message || JSON.stringify(err))));

  // 首页
  let page = await open(mp, '/pages/china/index', 2000);
  let data = await page.data();
  check('china page renders', page.path === 'pages/china/index');
  check('china has 34 provinces', Array.isArray(data.provinces) && data.provinces.length === 34, String(data.provinces && data.provinces.length));
  visited++;
  await shot(mp, 'china');

  // 34 个省份页
  for (const code of PROVINCE_CODES) {
    page = await open(mp, '/pages/province/index?code=' + code, 1350);
    data = await page.data();
    let total = Number(data.cityTotal || 0);
    let list = (data.mapCities || data.visibleCities || []);
    if (!(page.path === 'pages/province/index' && data.ready === true && total > 0 && Array.isArray(list) && list.length > 0)) {
      // 首次加载或热编译刚结束时会短暂读不到数据，稍等再确认一次。
      await page.waitFor(900);
      data = await page.data();
      total = Number(data.cityTotal || 0);
      list = (data.mapCities || data.visibleCities || []);
    }
    const ok = page.path === 'pages/province/index' && data.ready === true && total > 0 && Array.isArray(list) && list.length > 0;
    check('province ' + code, ok, 'ready=' + data.ready + ' total=' + total + ' cities=' + (Array.isArray(list) ? list.length : 'n/a'));
    if (['31', 'HK', 'MO', 'TW', '22', '33', '13', '06'].indexOf(code) >= 0) await shot(mp, 'province-' + code);
    visited++;
  }

  // 城市页（全称 / 特殊城市）
  for (const place of CITY_PLACES) {
    const route = '/packageCity/pages/city/index?countryId=156&countryZh=' + encodeURIComponent('中国') +
      '&place=' + encodeURIComponent(place);
    page = await open(mp, route, 1650);
    data = await page.data();
    if (!(page.path === 'packageCity/pages/city/index' && data.loaded === true)) {
      await page.waitFor(900);
      data = await page.data();
    }
    const ok = page.path === 'packageCity/pages/city/index' && !!data.place && data.loaded === true;
    check('city ' + place, ok, 'place=' + data.place + ' loaded=' + data.loaded + ' districts=' + (data.districts || []).length);
    if (['杭州市', '香港', '台北市', '玉树藏族自治州'].indexOf(place) >= 0) await shot(mp, 'city-' + encodeURIComponent(place));
    visited++;
  }
  // 台湾 158 口径
  page = await open(mp, '/packageCity/pages/city/index?countryId=158&countryZh=' + encodeURIComponent('中国台湾省') +
    '&place=' + encodeURIComponent('台北市'), 1500);
  data = await page.data();
  check('city Taipei (158)', page.path === 'packageCity/pages/city/index' && data.provinceCode === 'TW', data.provinceCode);
  visited++;

  // 无参页面
  for (const route of PLAIN_PAGES) {
    page = await open(mp, route, 1300);
    data = await page.data();
    const numbers = Object.keys(data).filter((key) => typeof data[key] === 'number' && !isFinite(data[key]));
    check('page ' + route, numbers.length === 0, 'bad numbers: ' + numbers.join(','));
    visited++;
  }

  // 流程 1：书架 → 打开第一本小书
  page = await open(mp, '/pages/books/index', 1600);
  const cards = await page.$$('.book-card');
  if (cards.length) {
    await cards[0].tap();
    await page.waitFor(1500);
    const flip = await mp.currentPage();
    check('open first book', flip.path === 'pages/flipbook/index');
    await shot(mp, 'flipbook');
    visited++;
  } else {
    skipFlow('open first book', 'no .book-card elements');
  }

  // 流程 2：省份方位筛选
  page = await open(mp, '/pages/province/index?code=31', 1500);
  const dirs = await page.$$('.direction-chip');
  if (dirs.length > 1) {
    const before = (await page.data()).activeDirection;
    await dirs[1].tap();
    await page.waitFor(600);
    const after = (await page.data()).activeDirection;
    check('province direction filter', after !== before, before + ' -> ' + after);
  } else {
    skipFlow('province direction filter', 'no .direction-chip elements');
  }

  // 流程 3：城市页区县筛选
  page = await open(mp, '/packageCity/pages/city/index?countryId=156&place=' + encodeURIComponent('杭州市'), 1500);
  const chips = await page.$$('.district-chip');
  if (chips.length > 1) {
    const first = await chips[1].text();
    await chips[1].tap();
    await page.waitFor(600);
    const active = (await page.data()).activeDistrict;
    check('city district filter', !!active, String(first));
    const all = await page.$$('.district-chip');
    if (all.length) {
      await all[0].tap();
      await page.waitFor(500);
    }
  } else {
    skipFlow('city district filter', 'no .district-chip elements');
  }

  // 回到首页
  await open(mp, '/pages/china/index', 1500);

  console.log('\nvisited ' + visited + ' routes, console errors ' + consoleErrors.length + ', failures ' + failures + ', skipped ' + skipped);
  if (consoleErrors.length) {
    console.log('\nconsole errors:');
    for (const line of consoleErrors.slice(0, 20)) console.log('  ' + line);
  }
  await mp.disconnect();
  process.exit(failures || consoleErrors.length ? 1 : 0);
}

main().catch((error) => {
  console.error('E2E smoke failed:', error && error.stack ? error.stack : error);
  process.exit(1);
});
