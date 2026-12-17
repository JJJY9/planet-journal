// 本地数据层：v0.1 先用本地存储，后续换成云开发只需替换本文件
const chinaUtil = require('./china');
const photoUtil = require('./photo');
const KEY = 'pj_visits_v1';
let lastOk = true;
let dataVersion = 0;

function persist(list) {
  try {
    wx.setStorageSync(KEY, list);
    const saved = wx.getStorageSync(KEY);
    lastOk = Array.isArray(saved) && saved.length === list.length;
  } catch (e) {
    lastOk = false;
  }
  if (lastOk) dataVersion++;
  return lastOk;
}

function version() {
  return dataVersion;
}

function lastWriteOk() {
  return lastOk;
}

const SEED = [
  {
    id: 'seed-cn-beijing',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '北京',
    date: '2025-08-12',
    note: '故宫与胡同',
    lon: 116.4074,
    lat: 39.9042,
    photos: ['/images/seed/bamboo.jpg', '/images/seed/leaf.jpg', '/images/seed/fields.jpg'],
    createdAt: 1754966400000
  },
  {
    id: 'seed-cn-shanghai',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '上海',
    date: '2024-10-03',
    note: '外滩夜色',
    lon: 121.4737,
    lat: 31.2304,
    photos: ['/images/seed/leaf.jpg', '/images/seed/coast.jpg'],
    createdAt: 1727913600000
  },
  {
    id: 'seed-cn-hangzhou',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '杭州',
    date: '2024-09-20',
    note: '西湖边散步',
    lon: 120.1551,
    lat: 30.2741,
    photos: ['/images/seed/fields.jpg'],
    createdAt: 1726790400000
  },
  {
    id: 'seed-cn-chengdu',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '成都',
    date: '2024-02-11',
    note: '火锅与熊猫',
    lon: 104.0665,
    lat: 30.5728,
    photos: ['/images/seed/bamboo.jpg'],
    createdAt: 1707609600000
  },
  {
    id: 'seed-cn-xian',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '西安',
    date: '2023-12-01',
    note: '城墙与雁塔',
    lon: 108.9398,
    lat: 34.3416,
    photos: ['/images/seed/fields.jpg'],
    createdAt: 1701388800000
  },
  {
    id: 'seed-cn-xiamen',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '厦门',
    date: '2023-05-18',
    note: '海风与骑楼',
    lon: 118.0894,
    lat: 24.4798,
    photos: ['/images/seed/coast.jpg'],
    createdAt: 1684368000000
  },
  {
    id: 'seed-cn-qingdao',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '青岛',
    date: '2023-04-06',
    note: '栈桥边看海',
    lon: 120.3826,
    lat: 36.0671,
    photos: ['/images/seed/coast.jpg'],
    createdAt: 1680739200000
  },
  {
    id: 'seed-cn-dali',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '大理',
    date: '2019-10-01',
    note: '洱海的风',
    lon: 100.2676,
    lat: 25.6065,
    photos: ['/images/seed/fields.jpg'],
    createdAt: 1569888000000
  },
  {
    id: 'seed-cn-chongqing',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '重庆',
    date: '2019-09-22',
    note: '山城夜色',
    lon: 106.5516,
    lat: 29.5630,
    photos: ['/images/seed/leaf.jpg'],
    createdAt: 1569110400000
  },
  {
    id: 'seed-cn-lhasa',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '拉萨',
    date: '2019-06-15',
    note: '布达拉宫',
    lon: 91.1409,
    lat: 29.6456,
    photos: ['/images/seed/leaf.jpg'],
    createdAt: 1560556800000
  }
];

// 世界版（v0.1~v0.7）示例基线：升级到中国限定版时用来识别旧示例有没有被用户改过。
// 早期版本没有 favorites 字段（后来才给京都/雷克雅未克/纽约补了精选），缺省 favorites 也算未改动。
const LEGACY_SEED = [
  {
    id: 'seed-jp-kyoto',
    countryId: '392',
    countryZh: '日本',
    countryEn: 'Japan',
    place: '京都',
    date: '2025-08-12',
    note: '岚山与保津川',
    lon: 135.7681,
    lat: 35.0116,
    photos: ['/images/seed/bamboo.jpg', '/images/seed/leaf.jpg', '/images/seed/fields.jpg'],
    favorites: ['/images/seed/bamboo.jpg'],
    createdAt: 1754966400000
  },
  {
    id: 'seed-fr-paris',
    countryId: '250',
    countryZh: '法国',
    countryEn: 'France',
    place: '巴黎',
    date: '2024-10-03',
    note: '塞纳河的黄昏',
    lon: 2.3522,
    lat: 48.8566,
    photos: [],
    createdAt: 1727913600000
  },
  {
    id: 'seed-is-reykjavik',
    countryId: '352',
    countryZh: '冰岛',
    countryEn: 'Iceland',
    place: '雷克雅未克',
    date: '2024-09-20',
    note: '极光没有出现',
    lon: -21.9426,
    lat: 64.1466,
    photos: ['/images/seed/coast.jpg'],
    favorites: ['/images/seed/coast.jpg'],
    createdAt: 1726790400000
  },
  {
    id: 'seed-au-sydney',
    countryId: '036',
    countryZh: '澳大利亚',
    countryEn: 'Australia',
    place: '悉尼',
    date: '2024-02-11',
    note: '第一次在南半球过夏天',
    lon: 151.2093,
    lat: -33.8688,
    photos: [],
    createdAt: 1707609600000
  },
  {
    id: 'seed-cn-beijing',
    countryId: '156',
    countryZh: '中国',
    countryEn: 'China',
    place: '北京',
    date: '2023-12-01',
    note: '从家出发',
    lon: 116.4074,
    lat: 39.9042,
    photos: [],
    createdAt: 1701388800000
  },
  {
    id: 'seed-th-bangkok',
    countryId: '764',
    countryZh: '泰国',
    countryEn: 'Thailand',
    place: '曼谷',
    date: '2023-05-18',
    note: '雨季的第一天',
    lon: 100.5018,
    lat: 13.7563,
    photos: [],
    createdAt: 1684368000000
  },
  {
    id: 'seed-it-rome',
    countryId: '380',
    countryZh: '意大利',
    countryEn: 'Italy',
    place: '罗马',
    date: '2023-04-06',
    note: '许愿池边的人潮',
    lon: 12.4964,
    lat: 41.9028,
    photos: [],
    createdAt: 1680739200000
  },
  {
    id: 'seed-us-nyc',
    countryId: '840',
    countryZh: '美国',
    countryEn: 'United States of America',
    place: '纽约',
    date: '2019-10-01',
    note: '第一次看到曼哈顿',
    lon: -74.006,
    lat: 40.7128,
    photos: ['/images/seed/nyc.jpg'],
    favorites: ['/images/seed/nyc.jpg'],
    createdAt: 1569888000000
  },
  {
    id: 'seed-gb-london',
    countryId: '826',
    countryZh: '英国',
    countryEn: 'United Kingdom',
    place: '伦敦',
    date: '2019-09-22',
    note: '红色双层巴士',
    lon: -0.1278,
    lat: 51.5074,
    photos: [],
    createdAt: 1569110400000
  },
  {
    id: 'seed-es-barcelona',
    countryId: '724',
    countryZh: '西班牙',
    countryEn: 'Spain',
    place: '巴塞罗那',
    date: '2019-06-15',
    note: '高迪的房子',
    lon: 2.1686,
    lat: 41.3874,
    photos: [],
    createdAt: 1560556800000
  }
];

function readRaw() {
  try {
    const value = wx.getStorageSync(KEY);
    if (!Array.isArray(value)) return null;
    // 异常空记录（null 等非对象条目）直接忽略，避免统计、书架等读取字段时崩溃
    return value.filter((visit) => visit && typeof visit === 'object');
  } catch (e) {
    return null;
  }
}

function isChinaSeed(visit) {
  return isSeed(visit) && String(visit.id || '').indexOf('seed-cn-') === 0;
}

// 旧示例是否被用户改过（与对应世界版基线逐字段比对）；不在基线里的旧 id 仍按未改动移除
function legacySeedTouched(visit) {
  const base = LEGACY_SEED.find((item) => item.id === visit.id);
  if (!base) return false;
  const keys = {};
  Object.keys(base).forEach((key) => { keys[key] = true; });
  Object.keys(visit).forEach((key) => { keys[key] = true; });
  const list = Object.keys(keys);
  for (let i = 0; i < list.length; i++) {
    const key = list[i];
    if (key === 'id') continue;
    // 早期世界版示例没有 favorites 字段：visit 里根本没有这个键时不算改动
    if (key === 'favorites' && !Object.prototype.hasOwnProperty.call(visit, 'favorites')) continue;
    if (!sameValue(visit[key], base[key])) return true;
  }
  return false;
}

// 迁移时判断一条示例是否被用户改过：中国版示例与中国版基线比；
// 旧世界版也有 seed-cn-beijing 这个 id，要与新旧两条基线都比过才不算改动。
function migratedSeedTouched(visit) {
  if (!isChinaSeed(visit)) return legacySeedTouched(visit);
  if (LEGACY_SEED.some((item) => item.id === visit.id)) {
    return seedTouched(visit) && legacySeedTouched(visit);
  }
  return seedTouched(visit);
}

// 改过的示例转成用户自己的旅程（新 id，脱离 seed- 前缀），与「清除示例」保留口径一致；
// 记下原示例 id，之后恢复旧备份里同一条示例时不会再被当成新旅程重复合并进来
function adoptSeed(visit, index) {
  const id = 'visit-' + Date.now().toString(36) + '-' + index + '-' + Math.floor(Math.random() * 1e6).toString(36);
  const adopted = Object.assign({}, visit, { id: id, convertedFromSeed: true });
  const origin = visitIdKey(visit && visit.id);
  if (origin) adopted.convertedFromId = origin;
  return adopted;
}

function ensureSeed() {
  const current = readRaw();
  if (!current) {
    persist(SEED);
    return [];
  }
  // 世界版示例的 id 不是 seed-cn-*；升级到中国限定版时清掉未改动的旧示例，保留用户自己的旅程。
  // 用户在旧示例上补过的照片/备注/精选属于用户数据，转成自己的旅程保留，不再随旧示例一起丢弃。
  // 世界版的 seed-cn-beijing 与中国版同 id：只剩它一条时也要凭「与旧基线一致」认出是旧示例。
  const hasWorldSeed = current.some((v) => {
    if (!isSeed(v)) return false;
    if (!isChinaSeed(v)) return true;
    return LEGACY_SEED.some((item) => item.id === v.id) && !legacySeedTouched(v);
  });
  if (!hasWorldSeed) return [];
  const dropped = [];
  const next = [];
  for (let i = 0; i < current.length; i++) {
    const visit = current[i];
    if (!visit || typeof visit !== 'object') {
      next.push(visit);
      continue;
    }
    if (!isSeed(visit)) {
      next.push(visit);
      continue;
    }
    if (migratedSeedTouched(visit)) next.push(adoptSeed(visit, i));
    else dropped.push(visit);
  }
  for (let i = 0; i < SEED.length; i++) next.push(SEED[i]);
  next.sort((a, b) => (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0));
  persist(next);
  return dropped;
}

function all() {
  ensureSeed();
  return readRaw() || SEED.slice();
}

// 只读本机已保存的旅程，不触发示例播种（分享/访客模式使用）。
function storedVisits() {
  return readRaw() || [];
}

function add(visit) {
  const list = all();
  list.unshift(visit);
  persist(list);
  return list;
}

// 异常存储/备份里 id 可能是数字：读写按字符串比对，与 merge() 以对象键去重的口径一致
function sameId(a, b) {
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return a === b || String(a) === String(b);
}

// 数字 id 0 是合法旅程 id（与 sameId 一致）；对象/布尔等脏值不能当 id 合并进来
function visitIdKey(value) {
  if (typeof value === 'string') return value.trim() ? value : '';
  if (typeof value === 'number' && isFinite(value)) return String(value);
  return '';
}

function get(id) {
  const list = all();
  for (let i = 0; i < list.length; i++) {
    if (sameId(list[i].id, id)) return list[i];
  }
  return null;
}

function remove(id) {
  const list = all();
  for (let i = 0; i < list.length; i++) {
    if (sameId(list[i].id, id)) {
      const removed = list.splice(i, 1)[0];
      persist(list);
      return removed;
    }
  }
  return null;
}

function update(id, patch) {
  const list = all();
  for (let i = 0; i < list.length; i++) {
    if (sameId(list[i].id, id)) {
      list[i] = Object.assign({}, list[i], patch);
      persist(list);
      return list[i];
    }
  }
  return null;
}

// 异常存储里缺少可用 id 的旧旅程无法按 id 定位：按读取时在存储数组里的下标记住它，
// 写回前核对 id/地点/日期仍是读取时那一段（避免别的写入改了顺序后改错旅程）
function sameLegacySlot(current, expect) {
  if (!current || typeof current !== 'object' || !expect) return false;
  // 重新读存储会反序列化出新对象：对象/数组型脏 id、地点、日期按结构比对，引用相等会把同一位置误判成已变
  return sameValue(current.id, expect.id) && sameValue(current.place, expect.place) && sameValue(current.date, expect.date);
}

function updateAt(index, expect, patch) {
  if (typeof index !== 'number' || index < 0 || Math.floor(index) !== index) return null;
  const list = all();
  if (index >= list.length) return null;
  const current = list[index];
  if (!sameLegacySlot(current, expect)) return null;
  const changes = typeof patch === 'function' ? patch(current) : patch;
  list[index] = Object.assign({}, current, changes);
  persist(list);
  return list[index];
}

// 恢复备份：按 id 去重，保留本机已有数据。
// replaceUntouchedSeeds：本机还是未改动示例、备份里带来改过的同一示例时，用备份内容替换本机示例
// （改过的示例属于用户数据，新设备上刚播种的示例不能把它当成重复旅程跳过）
function merge(incoming, options) {
  const opts = options || {};
  const list = all();
  const seen = Object.create(null);
  const index = Object.create(null);
  for (let i = 0; i < list.length; i++) {
    seen[list[i].id] = true;
    index[list[i].id] = i;
  }
  // 本机由旧示例转换来的旅程（新 id）记着原示例 id：备份里携带同一条旧示例时视为同一段旅程，跳过不重复恢复
  const convertedFrom = Object.create(null);
  for (let i = 0; i < list.length; i++) {
    const origin = visitIdKey(list[i].convertedFromId);
    if (origin) convertedFrom[origin] = true;
  }
  let added = 0;
  let replaced = 0;
  let skipped = 0;
  // 未改动的示例旅程不是「本机已有的旅程」：单独计数，恢复提示不再把它们说成跳过本机已有旅程
  let skippedSeeds = 0;
  // 实际新增/替换的旅程 id：恢复页据此只对真正写入本机的旅程提示缺失媒体
  const adopted = [];
  const next = list.slice();
  const items = Array.isArray(incoming) ? incoming : [];
  for (let i = 0; i < items.length; i++) {
    const visit = items[i];
    const id = visitIdKey(visit && visit.id);
    if (!visit || !id) {
      skipped++;
      continue;
    }
    // 未改动的旧世界版示例不是用户数据：升级时会随旧示例一起移除，
    // 恢复时直接跳过，不计入「新增 N 段旅程」
    if (isUntouchedLegacySeed(visit)) {
      skipped++;
      skippedSeeds++;
      continue;
    }
    // 未改动的当前版示例同样不是用户数据：本机清过示例（从空白开始/清除示例）或示例被单独删掉后，
    // 恢复之前导出的备份不能把示例旅程又当成「新增 N 段旅程」塞回来；改过的示例上面那条不会命中，照常恢复
    if (isUntouchedSeed(visit)) {
      skipped++;
      skippedSeeds++;
      continue;
    }
    // 备份里由示例转换来的旅程（新 id，记着 convertedFromId）：与本机同一来源的旅程视为同一段，不重复恢复
    const origin = visitIdKey(visit.convertedFromId);
    if (origin) {
      // 本机已有由同一条示例转换出的副本（如两台设备各转换一次后互恢复）：跳过
      if (convertedFrom[origin]) {
        skipped++;
        continue;
      }
      // 本机仍保留着这条示例：本机示例未改动时用备份里的用户旅程替换它，否则按重复跳过
      if (seen[origin]) {
        const at = index[origin];
        if (opts.replaceUntouchedSeeds && at !== undefined && isUntouchedSeed(next[at])) {
          next[at] = visit;
          replaced++;
          adopted.push(id);
          convertedFrom[origin] = true;
          continue;
        }
        skipped++;
        continue;
      }
    }
    // 本机已经把它（或其迁移后的副本）收为自己的旅程：不能按旧示例 id 再合并一次造成重复
    if (convertedFrom[id]) {
      skipped++;
      continue;
    }
    if (seen[id]) {
      const at = index[id];
      if (opts.replaceUntouchedSeeds && at !== undefined &&
          isUntouchedSeed(next[at]) && !isUntouchedSeed(visit) && !isUntouchedLegacySeed(visit)) {
        next[at] = visit;
        replaced++;
        adopted.push(id);
        continue;
      }
      skipped++;
      continue;
    }
    seen[id] = true;
    index[id] = next.length;
    // 备份里改过的旧世界版示例（id 不在当前 SEED 里）：不能以 seed- id 原样入库，
    // 否则下次 all()/ensureSeed() 会把它当成整库旧版数据迁移，把 10 段中国版示例重新播种回来、清空的示例又出现；
    // 与升级迁移、清除示例同口径转成用户自己的旅程（新 visit- id，记着原示例 id 防止重复恢复）
    let stored = visit;
    if (isSeed(visit) && !isChinaSeed(visit)) {
      stored = adoptSeed(visit, i);
      convertedFrom[id] = true;
    }
    next.push(stored);
    if (origin) convertedFrom[origin] = true;
    added++;
    adopted.push(id);
  }
  if (added || replaced) {
    next.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    persist(next);
  }
  return { added: added, replaced: replaced, skipped: skipped, skippedSeeds: skippedSeeds, adopted: adopted, persisted: (added || replaced) ? lastOk : true };
}

function reset() {
  return persist(SEED);
}

function clear() {
  return persist([]);
}

function isSeed(visit) {
  return String((visit && visit.id) || '').indexOf('seed-') === 0;
}

// 台湾在数据源中是独立 feature，但在护照/统计中并入中国口径；
// 缺少国家编码的旧旅程与 provinceForVisit 口径一致按国内（156）处理
function countryKey(countryId) {
  // 数值 0/NaN 与字符串 '0' 不是合法国家编码，统一按缺失编码归入国内 156，不能单独成组
  const id = chinaUtil.countryCode(countryId);
  return id === '158' || id === '' ? '156' : id;
}

function realVisits(list) {
  return (list || []).filter((visit) => visit && !isSeed(visit));
}

// 包内示例占位图，不是用户媒体
function isSeedPhoto(path) {
  return typeof path === 'string' && path.indexOf('/images/seed/') === 0;
}

// 纯示例：用户没有改动过的示例旅程，清除示例会删除它
function isUntouchedSeed(visit) {
  return isSeed(visit) && !seedTouched(visit);
}

// 旧世界版里未改动的示例（含与中国版同 id 的 seed-cn-beijing）：升级时会丢弃换成中国版示例，
// 恢复旧备份时不能拿它顶掉本机未改动的中国版示例
function isUntouchedLegacySeed(visit) {
  if (!isSeed(visit)) return false;
  if (LEGACY_SEED.some((item) => item.id === visit.id)) return !legacySeedTouched(visit);
  // 不在两条基线里的旧世界版示例 id（如 seed-kyoto）：ensureSeed 升级时同样按未改动旧示例移除，
  // 恢复备份与访客只读要按同一口径不算用户数据，不能刚提示新增又悄悄删掉
  return !isChinaSeed(visit);
}

// 用户旅程：自己添加的，加上在示例基础上改过的（与 removeSeeds 保留口径一致）；
// 未改动的旧世界版示例不算用户数据——seedTouched 对当前 SEED 里没有的旧 id 一律返回 true，
// 不确定时要用 legacy 基线再判一次，否则访客只读会把这些旧示例当成本机自有旅程
function ownVisits(list) {
  return (list || []).filter((visit) => visit &&
    (!isSeed(visit) || (seedTouched(visit) && !isUntouchedLegacySeed(visit))));
}

// 分享进入的访客视图：只读本机已存数据、不播种示例；访客在本机记录了自己的旅程（自有旅程数比进入时增加）后
// 退出访客视图，示例与统计照常显示，与首页/护照/我的页面口径一致。host 为页面实例，会复位 host.fromShare。
function guestShareActive(host) {
  if (!host || !host.fromShare) return false;
  const ownCount = ownVisits(storedVisits()).length;
  if (host.guestOwnCount === undefined) host.guestOwnCount = ownCount;
  else if (ownCount > host.guestOwnCount) host.fromShare = false;
  return !!host.fromShare;
}

// 备份归一化、取消精选等操作会补出 provinceCode: ''、favorites: []、photoNotes: {} 这类空字段；
// 它们与基线里缺省同义，不能因此把未改动的示例判成用户改过
function isEmptyValue(value) {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') {
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) {
      if (value[keys[i]] !== undefined) return false;
    }
    return true;
  }
  return false;
}

function sameValue(a, b) {
  if (a === b) return true;
  if (isEmptyValue(a) && isEmptyValue(b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const aArray = Array.isArray(a);
  if (aArray !== Array.isArray(b)) return false;
  if (aArray) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!sameValue(a[i], b[i])) return false;
    }
    return true;
  }
  const aKeys = Object.keys(a).filter((key) => a[key] !== undefined);
  const bKeys = Object.keys(b).filter((key) => b[key] !== undefined);
  if (aKeys.length !== bKeys.length) return false;
  for (let i = 0; i < aKeys.length; i++) {
    const key = aKeys[i];
    if (!Object.prototype.hasOwnProperty.call(b, key) || !sameValue(a[key], b[key])) return false;
  }
  return true;
}

// 用户在示例旅程里补过照片/视频、写备注/封面/精选或改过地点日期：
// 与 SEED 基线逐字段比对，任一可编辑字段变化都视为已修改，清除示例时要保留。
function seedTouched(visit) {
  const base = SEED.find((item) => item.id === visit.id);
  if (!base) return true;
  const keys = {};
  Object.keys(base).forEach((key) => { keys[key] = true; });
  Object.keys(visit).forEach((key) => { keys[key] = true; });
  const list = Object.keys(keys);
  for (let i = 0; i < list.length; i++) {
    const key = list[i];
    if (key === 'id') continue;
    if (!sameValue(visit[key], base[key])) return true;
  }
  return false;
}

function removeSeeds() {
  const list = all();
  const removed = [];
  const next = [];
  let changed = false;
  for (let i = 0; i < list.length; i++) {
    const visit = list[i];
    if (!isSeed(visit)) {
      next.push(visit);
      continue;
    }
    changed = true;
    if (seedTouched(visit)) {
      next.push(adoptSeed(visit, i));
    } else {
      removed.push(visit);
    }
  }
  if (!changed) return [];
  persist(next);
  return removed;
}

// 本机缺少的示例旅程：已存在同 id 示例（含改过的），或用户已在示例上改过并转换出的副本
// （新 id，convertedFromId 记着原示例 id）都不算缺少，补种时不会重复出两段
function missingSeeds(list) {
  const source = Array.isArray(list) ? list : all();
  const seen = Object.create(null);
  const convertedFrom = Object.create(null);
  for (let i = 0; i < source.length; i++) {
    const visit = source[i];
    if (!visit || typeof visit !== 'object') continue;
    const id = visitIdKey(visit.id);
    if (id) seen[id] = true;
    const origin = visitIdKey(visit.convertedFromId);
    if (origin) convertedFrom[origin] = true;
  }
  const missing = [];
  for (let i = 0; i < SEED.length; i++) {
    const id = visitIdKey(SEED[i] && SEED[i].id);
    if (!id || seen[id] || convertedFrom[id]) continue;
    seen[id] = true;
    missing.push(SEED[i]);
  }
  return missing;
}

// 恢复示例旅程：只补本机缺少的示例，不改动用户自己的旅程（「先看看示例」「恢复示例旅程」使用）
function restoreSeeds() {
  const list = all();
  const missing = missingSeeds(list);
  if (!missing.length) return { added: 0, ok: true };
  const next = list.concat(missing);
  next.sort((a, b) => (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0));
  const ok = persist(next);
  return { added: missing.length, ok: ok };
}

function byCountry(list, countryId) {
  const target = countryKey(countryId);
  return list.filter((v) => countryKey(v.countryId) === target);
}

function byPlace(list, countryId, place, lon, lat) {
  const DEG = Math.PI / 180;
  // 国家编码与统计口径一致（台湾 158 并入中国 156），书架合并的书在小书/城市页里不会漏掉旧编码的旅程
  const targetCountry = countryKey(countryId);
  return list.filter((v) => {
    if (countryKey(v.countryId) !== targetCountry) return false;
    if (String(v.place || '').trim() === String(place || '').trim()) return true;
    if (lon == null || lat == null || v.lon == null || v.lat == null) return false;
    const dLat = Math.abs(v.lat - lat);
    const dLon = Math.abs(v.lon - lon) * Math.cos(lat * DEG);
    // 坐标只做极小范围兜底，避免广州/佛山、香港/深圳被合并
    return Math.max(dLat, dLon) < 0.02;
  });
}

function recent(list) {
  if (!list.length) return null;
  return byDateDesc(list)[0];
}

// 旅行日期优先；同一天再按创建时间倒序。异常日期（abcd、2025x-01-01）不参与日期排序，固定排在最后。
function byDateDesc(list) {
  return (list || []).slice().sort((a, b) => {
    const da = chinaUtil.validDate(a && a.date);
    const db = chinaUtil.validDate(b && b.date);
    if (da !== db) {
      if (!da) return 1;
      if (!db) return -1;
      return db < da ? -1 : 1;
    }
    return (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0);
  });
}

function stats(list) {
  const countries = Object.create(null);
  const cities = Object.create(null);
  let photos = 0;
  let videos = 0;
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    if (!v) continue;
    const key = countryKey(v.countryId);
    countries[key] = true;
    cities[key + '|' + (v.place || '')] = true;
    // 异常存储里 photos/videos 可能不是数组或混入脏条目：只计有效媒体元素，与页面展示口径一致
    photos += photoUtil.effectivePhotos(v.photos).length;
    videos += photoUtil.effectiveVideos(v.videos).length;
  }
  return {
    countries: Object.keys(countries).length,
    cities: Object.keys(cities).length,
    photos: photos,
    videos: videos
  };
}

module.exports = {
  KEY,
  all,
  storedVisits,
  add,
  get,
  remove,
  update,
  updateAt,
  merge,
  reset,
  clear,
  removeSeeds,
  missingSeeds,
  restoreSeeds,
  isSeed,
  isUntouchedSeed,
  isSeedPhoto,
  realVisits,
  ownVisits,
  guestShareActive,
  countryKey,
  byCountry,
  byPlace,
  byDateDesc,
  recent,
  stats,
  lastWriteOk,
  dataVersion: version,
  ensureSeed
};
