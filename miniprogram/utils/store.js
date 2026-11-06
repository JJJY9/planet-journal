// 本地数据层：v0.1 先用本地存储，后续换成云开发只需替换本文件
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
    return Array.isArray(value) ? value : null;
  } catch (e) {
    return null;
  }
}

function ensureSeed() {
  if (!readRaw()) {
    persist(SEED);
  }
}

function all() {
  ensureSeed();
  return readRaw() || SEED.slice();
}

function add(visit) {
  const list = all();
  list.unshift(visit);
  persist(list);
  return list;
}

function get(id) {
  const list = all();
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

function remove(id) {
  const list = all();
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) {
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
    if (list[i].id === id) {
      list[i] = Object.assign({}, list[i], patch);
      persist(list);
      return list[i];
    }
  }
  return null;
}

// 恢复备份：按 id 去重，保留本机已有数据
function merge(incoming) {
  const list = all();
  const seen = {};
  for (let i = 0; i < list.length; i++) seen[list[i].id] = true;
  let added = 0;
  let skipped = 0;
  const next = list.slice();
  const items = Array.isArray(incoming) ? incoming : [];
  for (let i = 0; i < items.length; i++) {
    const visit = items[i];
    if (!visit || !visit.id) {
      skipped++;
      continue;
    }
    if (seen[visit.id]) {
      skipped++;
      continue;
    }
    seen[visit.id] = true;
    next.push(visit);
    added++;
  }
  if (added) {
    next.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    persist(next);
  }
  return { added: added, skipped: skipped, persisted: added ? lastOk : true };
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

// 台湾在数据源中是独立 feature，但在护照/统计中并入中国口径
function countryKey(countryId) {
  const id = String(countryId || '');
  return id === '158' ? '156' : id;
}

function realVisits(list) {
  return (list || []).filter((visit) => visit && !isSeed(visit));
}

function removeSeeds() {
  const list = all();
  const removed = list.filter(isSeed);
  if (!removed.length) return [];
  persist(list.filter((visit) => !isSeed(visit)));
  return removed;
}

function byCountry(list, countryId) {
  return list.filter((v) => v.countryId === countryId);
}

function byPlace(list, countryId, place, lon, lat) {
  const DEG = Math.PI / 180;
  return list.filter((v) => {
    if (v.countryId !== countryId) return false;
    if (v.place === place) return true;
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

// 旅行日期优先；同一天再按创建时间倒序
function byDateDesc(list) {
  return (list || []).slice().sort((a, b) => {
    const dateCompare = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateCompare) return dateCompare;
    return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
  });
}

function stats(list) {
  const countries = {};
  const cities = {};
  let photos = 0;
  let videos = 0;
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    const key = countryKey(v.countryId);
    countries[key] = true;
    cities[key + '|' + (v.place || '')] = true;
    photos += (v.photos || []).length;
    videos += (v.videos || []).length;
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
  add,
  get,
  remove,
  update,
  merge,
  reset,
  clear,
  removeSeeds,
  isSeed,
  realVisits,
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
