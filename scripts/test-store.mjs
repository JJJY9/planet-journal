// 用最小 wx mock 验证本地数据层
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const storage = {};
let failWrites = false;
globalThis.wx = {
  getStorageSync(key) {
    return storage[key] === undefined ? '' : JSON.parse(JSON.stringify(storage[key]));
  },
  setStorageSync(key, value) {
    if (failWrites) throw new Error('quota exceeded');
    storage[key] = JSON.parse(JSON.stringify(value));
  }
};

const store = require('../miniprogram/utils/store.js');
const backupUtil = require('../miniprogram/utils/backup.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

store.ensureSeed();
let list = store.all();
check('seed size', list.length === 10, list.length);
check('real visits starts empty', store.realVisits(list).length === 0);

let stats = store.stats(list);
check('seed stats', stats.countries === 1 && stats.cities === 10 && stats.photos === 13, JSON.stringify(stats));
const merged = store.stats([
  { countryId: '156', place: '北京' },
  { countryId: '158', place: '台北' }
]);
check('Taiwan merges into China country count', merged.countries === 1 && merged.cities === 2, JSON.stringify(merged));
check('countryKey maps Taiwan to China', store.countryKey('158') === '156' && store.countryKey('156') === '156');

const latest = store.recent(list);
check('recent is beijing', latest && latest.id === 'seed-cn-beijing', latest && latest.id);

const jp = store.byCountry(list, '156');
check('byCountry china', jp.length === 10, jp.length);

store.add({
  id: 'test-nz',
  countryId: '554',
  countryZh: '新西兰',
  countryEn: 'New Zealand',
  place: '皇后镇',
  date: '2026-01-02',
  note: '测试',
  lon: 168.7,
  lat: -45.0,
  photos: ['/tmp/a.jpg'],
  createdAt: Date.now()
});
list = store.all();
stats = store.stats(list);
check('add visit', list.length === 11 && stats.countries === 2 && stats.photos === 14, JSON.stringify(stats));
check('recent updated', store.recent(list).id === 'test-nz', store.recent(list).id);
check('real visits excludes seeds', store.realVisits(list).length === 1 && store.realVisits(list)[0].id === 'test-nz');

const updated = store.update('test-nz', { note: '改过的备注', videos: [{ src: 'local://videos/x.mp4', thumb: 'local://videos/x.jpg', duration: 8 }] });
check('update visit', updated && updated.note === '改过的备注' && updated.videos.length === 1);
let afterUpdate = store.stats(store.all());
check('stats count videos', afterUpdate.videos === 1, JSON.stringify(afterUpdate));
const nearby = store.byPlace(store.all(), '554', '皇后镇附近', 168.71, -45.01);
check('byPlace proximity', nearby.length === 1 && nearby[0].id === 'test-nz', nearby.length);

const metro = [
  { id: 'gz', countryId: '156', place: '广州', lon: 113.264, lat: 23.129 },
  { id: 'fs', countryId: '156', place: '佛山', lon: 113.122, lat: 23.028 },
  { id: 'hk', countryId: '156', place: '香港', lon: 114.17, lat: 22.32 },
  { id: 'sz', countryId: '156', place: '深圳', lon: 114.06, lat: 22.54 }
];
const gz = store.byPlace(metro, '156', '广州', 113.264, 23.129);
check('adjacent Guangzhou/Foshan do not merge', gz.length === 1 && gz[0].id === 'gz', gz.length);
const hk = store.byPlace(metro, '156', '香港', 114.17, 22.32);
check('adjacent Hong Kong/Shenzhen do not merge', hk.length === 1 && hk[0].id === 'hk', hk.length);

// 台湾 158 与旧数据 156 按同一国家口径合并（书架小书 countryId 取最新旅程）
const taiwanPlaces = [
  { id: 'tw-old', countryId: '156', place: '花莲', photos: ['a.jpg'] },
  { id: 'tw-new', countryId: '158', place: '花莲', photos: ['b.jpg'] }
];
const twFrom158 = store.byPlace(taiwanPlaces, '158', '花莲', null, null);
const twFrom156 = store.byPlace(taiwanPlaces, '156', '花莲', null, null);
check('byPlace merges Taiwan 156 and 158 country codes',
  twFrom158.length === 2 && twFrom156.length === 2,
  JSON.stringify([twFrom158.map((v) => v.id), twFrom156.map((v) => v.id)]));
// 旧备份或手改数据里带首尾空格的地名：小书按 trim 后的名字建书，点开时 byPlace 也要能匹配
const spacedPlaces = [{ id: 'spaced-place', countryId: '392', place: ' 京都 ', lon: null, lat: null }];
const spacedByName = store.byPlace(spacedPlaces, '392', '京都', null, null);
const spacedByQuery = store.byPlace([{ id: 'plain-place', countryId: '392', place: '京都' }], '392', ' 京都 ', null, null);
check('byPlace matches places ignoring surrounding whitespace',
  spacedByName.length === 1 && spacedByName[0].id === 'spaced-place' &&
    spacedByQuery.length === 1 && spacedByQuery[0].id === 'plain-place',
  JSON.stringify({ byName: spacedByName.length, byQuery: spacedByQuery.length }));

const removed = store.remove('test-nz');
check('remove visit', removed && removed.id === 'test-nz' && store.get('test-nz') === null);
list = store.all();
check('remove updates list', list.length === 10, list.length);

const mergeResult = store.merge([
  { id: 'seed-cn-beijing', countryId: '156', place: '北京', date: '2025-08-12', createdAt: 1 },
  {
    id: 'test-merge',
    countryId: '250',
    countryZh: '法国',
    place: '里昂',
    date: '2022-01-01',
    photos: [],
    videos: [],
    createdAt: 1790000000000
  }
]);
check(
  'merge adds new and skips existing',
  mergeResult.added === 1 && mergeResult.skipped === 1 && store.all().length === 11 && !!store.get('test-merge'),
  JSON.stringify(mergeResult)
);
check(
  'merge reports adopted ids for added visits only',
  JSON.stringify(mergeResult.adopted) === JSON.stringify(['test-merge']),
  JSON.stringify(mergeResult.adopted)
);
const mergeAgain = store.merge([{ id: 'test-merge', countryId: '250', place: '里昂', date: '2022-01-01', createdAt: 1790000000000 }]);
check(
  'merge re-import adopts nothing and lists no ids',
  mergeAgain.added === 0 && mergeAgain.skipped === 1 && mergeAgain.adopted.length === 0,
  JSON.stringify(mergeAgain)
);
check('merge keeps newest first', store.all()[0].id === 'test-merge', store.all()[0].id);
check(
  'recent follows travel date, not createdAt',
  store.recent(store.all()).id === 'seed-cn-beijing',
  store.recent(store.all()).id
);
const ordered = store.byDateDesc([
  { id: 'old', date: '2020-01-01' },
  { id: 'new', date: '2024-01-01', createdAt: 200 },
  { id: 'tie', date: '2024-01-01', createdAt: 100 }
]);
check('byDateDesc sorts by date then createdAt', ordered[0].id === 'new' && ordered[1].id === 'tie', JSON.stringify(ordered.map((v) => v.id)));
const malformedOrder = store.byDateDesc([
  { id: 'bad', date: 'abcd', createdAt: 999 },
  { id: 'old', date: '2020-01-01', createdAt: 1 },
  { id: 'bad2', date: '2025x-01-01', createdAt: 500 },
  { id: 'feb30', date: '2025-02-30', createdAt: 600 },
  { id: 'good', date: '2024-05-01', createdAt: 2 }
]);
check('byDateDesc puts malformed dates after valid ones', malformedOrder.map((v) => v.id).join(',') === 'good,old,bad,feb30,bad2', malformedOrder.map((v) => v.id + ':' + v.date).join(','));
check('recent skips malformed date masquerading as newest', store.recent([{ id: 'bad', date: 'abcd', createdAt: 5 }, { id: 'ok', date: '2024-05-01', createdAt: 1 }]).id === 'ok');

const removedSeeds = store.removeSeeds();
check(
  'removeSeeds keeps real visits',
  removedSeeds.length === 10 && store.all().length === 1 && store.all()[0].id === 'test-merge',
  JSON.stringify({ removed: removedSeeds.length, left: store.all().map((v) => v.id) })
);

const protoMerge = store.merge([
  { id: 'constructor', countryId: '250', place: '原型城甲', date: '2021-01-01', photos: [], videos: [], createdAt: 20 },
  { id: 'toString', countryId: '250', place: '原型城乙', date: '2021-01-02', photos: [], videos: [], createdAt: 21 },
  { id: '__proto__', countryId: '250', place: '原型城丙', date: '2021-01-03', photos: [], videos: [], createdAt: 22 }
]);
check(
  'merge accepts ids matching Object prototype keys',
  protoMerge.added === 3 && protoMerge.skipped === 0 &&
    ['constructor', 'toString', '__proto__'].every((id) => !!store.get(id)),
  JSON.stringify(protoMerge)
);
const protoAgain = store.merge([
  { id: 'constructor', countryId: '250', place: '原型城甲', date: '2021-01-01', photos: [], videos: [], createdAt: 20 },
  { id: '__proto__', countryId: '250', place: '原型城丙', date: '2021-01-03', photos: [], videos: [], createdAt: 22 }
]);
check(
  'merge still deduplicates prototype-key ids',
  protoAgain.added === 0 && protoAgain.skipped === 2 && store.all().length === 4,
  JSON.stringify(protoAgain)
);
store.remove('constructor');
store.remove('toString');
store.remove('__proto__');
const protoStats = store.stats([{ countryId: '__proto__', place: '原型国', photos: [], videos: [] }]);
check('stats counts prototype-key country id', protoStats.countries === 1 && protoStats.cities === 1, JSON.stringify(protoStats));

failWrites = true;
store.add({ id: 'write-fail', countryId: '250', place: '失败城', date: '2025-01-01', photos: [], videos: [], createdAt: 1 });
check('write failure reported', store.lastWriteOk() === false);
delete storage[store.KEY];
const seedOnly = store.all();
store.add({ id: 'ghost', countryId: '250', place: '幽灵城', date: '2025-01-01', photos: [], videos: [], createdAt: 1 });
check('failed add does not mutate seed', store.all().length === seedOnly.length && !store.all().some((v) => v.id === 'ghost'));
failWrites = false;
store.reset();
check('reset after failure recovers', store.lastWriteOk() === true && store.all().length === 10);

store.clear();
check('clear empties list', store.all().length === 0, store.all().length);

store.reset();
check('reset', store.all().length === 10);

// 示例旅程被用户改过照片备注/精选/封面/排序/删图后，清除示例要保留为真实旅程
store.update('seed-cn-hangzhou', { photoNotes: { '/images/seed/fields.jpg': '西湖边的桂花' } });
store.update('seed-cn-beijing', { favorites: ['/images/seed/leaf.jpg'] });
store.update('seed-cn-shanghai', {
  cover: '/images/seed/coast.jpg',
  photos: ['/images/seed/coast.jpg', '/images/seed/leaf.jpg']
});
store.update('seed-cn-xian', { photos: [] });
const beforeRemove = store.all();
const untouchedBefore = beforeRemove.filter((v) => store.isUntouchedSeed(v));
const ownBefore = store.ownVisits(beforeRemove);
check(
  'isUntouchedSeed counts only unedited demo journeys',
  untouchedBefore.length === 6 && !untouchedBefore.some((v) => v.id === 'seed-cn-hangzhou'),
  JSON.stringify(untouchedBefore.map((v) => v.id))
);
check(
  'ownVisits treats edited demo journeys as user data',
  ownBefore.length === 4 && ownBefore.some((v) => v.id === 'seed-cn-hangzhou') &&
    ownBefore.every((v) => store.isSeed(v)),
  JSON.stringify(ownBefore.map((v) => v.id))
);
check(
  'isSeedPhoto only matches bundled seed placeholders',
  store.isSeedPhoto('/images/seed/leaf.jpg') === true &&
    store.isSeedPhoto('local://photos/a.jpg') === false &&
    store.isSeedPhoto(null) === false
);
const touchedRemoved = store.removeSeeds();
const keptTouched = store.all();
check(
  'removeSeeds keeps touched seeds (photo notes/favorites/cover/order/delete)',
  touchedRemoved.length === 6 &&
    keptTouched.length === 4 &&
    keptTouched.every((v) => v.convertedFromSeed && String(v.id).indexOf('visit-') === 0) &&
    keptTouched.some((v) => v.photoNotes && v.photoNotes['/images/seed/fields.jpg'] === '西湖边的桂花') &&
    keptTouched.some((v) => Array.isArray(v.favorites) && v.favorites.length === 1) &&
    keptTouched.some((v) => v.cover === '/images/seed/coast.jpg' && v.photos[0] === '/images/seed/coast.jpg') &&
    keptTouched.some((v) => Array.isArray(v.photos) && v.photos.length === 0),
  JSON.stringify({ removed: touchedRemoved.length, kept: keptTouched.map((v) => v.id) })
);
store.clear();
store.reset();

// —— 归一化补出的空字段 / 取消精选不算改动示例 ——
const freshSeed = store.get('seed-cn-beijing');
const normalizedSeed = Object.assign({}, freshSeed, {
  provinceCode: '', prefecture: '', videos: [], favorites: [], cover: '', photoNotes: {}, photoThumbs: {}
});
check(
  'normalized empty fields keep demo untouched',
  store.isUntouchedSeed(normalizedSeed) && store.ownVisits([normalizedSeed]).length === 0
);
const unfavorited = store.update('seed-cn-beijing', { favorites: [] });
check(
  'clearing favorites back to empty keeps demo untouched',
  store.isUntouchedSeed(unfavorited) && store.ownVisits(store.all()).length === 0
);
const stillFavorite = store.update('seed-cn-beijing', { favorites: ['/images/seed/leaf.jpg'] });
check('non-empty favorites still mark demo touched', !store.isUntouchedSeed(stillFavorite));

// 示例旅程导出备份再解析回来，未改动示例仍是未改动
store.clear();
store.reset();
const roundTrip = backupUtil.parseBackup(JSON.stringify(backupUtil.buildBackup(store.all(), Date.now())));
check(
  'untouched demos survive backup round-trip as untouched',
  roundTrip.ok && roundTrip.visits.length === 10 && roundTrip.visits.filter((v) => store.isUntouchedSeed(v)).length === 10,
  JSON.stringify(roundTrip.visits.map((v) => [v.id, store.isUntouchedSeed(v)]))
);

// —— 恢复备份：本机未改动示例、备份里是改过的同一示例 → 用备份替换 ——
store.clear();
store.reset();
const editedSeed = Object.assign({}, freshSeed, { note: '我改过的北京行程' });
const seedReplace = store.merge([editedSeed], { replaceUntouchedSeeds: true });
check(
  'merge replaces untouched local seed with edited seed from backup',
  seedReplace.added === 0 && seedReplace.replaced === 1 && seedReplace.skipped === 0 &&
    store.get('seed-cn-beijing').note === '我改过的北京行程',
  JSON.stringify(seedReplace)
);
check(
  'merge reports replaced seed id as adopted',
  JSON.stringify(seedReplace.adopted) === JSON.stringify(['seed-cn-beijing']),
  JSON.stringify(seedReplace.adopted)
);
const seedReplaceAgain = store.merge([editedSeed], { replaceUntouchedSeeds: true });
check(
  'merge does not replace a seed that is already user data',
  seedReplaceAgain.replaced === 0 && seedReplaceAgain.skipped === 1,
  JSON.stringify(seedReplaceAgain)
);
store.clear();
store.reset();
const stockSeed = Object.assign({}, freshSeed, {
  provinceCode: '', prefecture: '', videos: [], favorites: [], cover: '', photoNotes: {}, photoThumbs: {}
});
const stockMerge = store.merge([stockSeed], { replaceUntouchedSeeds: true });
check(
  'merge still skips unchanged seed backups',
  stockMerge.added === 0 && stockMerge.replaced === 0 && stockMerge.skipped === 1,
  JSON.stringify(stockMerge)
);
const noReplaceOption = store.merge([editedSeed]);
check(
  'merge without replaceUntouchedSeeds keeps old skip behavior',
  noReplaceOption.replaced === 0 && noReplaceOption.skipped === 1 && store.get('seed-cn-beijing').note === '故宫与胡同',
  JSON.stringify(noReplaceOption)
);
// 本机清过示例（从空白开始 / 清除示例）后恢复之前导出的备份：未改动的当前版示例不再被加回来，
// 备份里真正属于用户的旅程照常恢复；备份往返归一化补出的空字段不算改动
store.reset();
const exportedStock = backupUtil.buildBackup(store.all(), Date.now()).visits;
store.clear();
const stockOnlyMerge = store.merge(exportedStock, { replaceUntouchedSeeds: true });
check(
  'merge skips untouched current-version seeds when local demos were cleared',
  stockOnlyMerge.added === 0 && stockOnlyMerge.replaced === 0 && stockOnlyMerge.skipped === 10 &&
    stockOnlyMerge.adopted.length === 0 && store.all().length === 0,
  JSON.stringify({ result: stockOnlyMerge, after: store.all().map((v) => v.id) })
);
const mixedSeedBackup = exportedStock.concat([
  { id: 'mine-after-clear', countryId: '156', countryZh: '中国', place: '杭州', date: '2025-05-01', photos: [], videos: [], createdAt: 1 }
]);
const mixedSeedMerge = store.merge(mixedSeedBackup, { replaceUntouchedSeeds: true });
check(
  'merge still restores user journeys from a backup that includes stock seeds',
  mixedSeedMerge.added === 1 && mixedSeedMerge.skipped === 10 &&
    JSON.stringify(mixedSeedMerge.adopted) === JSON.stringify(['mine-after-clear']) &&
    store.all().length === 1 && store.all()[0].id === 'mine-after-clear',
  JSON.stringify({ result: mixedSeedMerge, after: store.all().map((v) => v.id) })
);
check(
  'merge reports ignored untouched seeds separately from skipped existing journeys',
  stockOnlyMerge.skippedSeeds === 10 && mixedSeedMerge.skippedSeeds === 10 &&
    mixedSeedMerge.skipped - mixedSeedMerge.skippedSeeds === 0,
  JSON.stringify({ stock: stockOnlyMerge.skippedSeeds, mixed: mixedSeedMerge.skippedSeeds })
);
store.clear();
store.reset();

// 世界版老示例升级：未改动的旧示例移除，真实旅程保留，中国示例补齐
const LEGACY_KYOTO = {
  id: 'seed-jp-kyoto', countryId: '392', countryZh: '日本', countryEn: 'Japan', place: '京都',
  date: '2025-08-12', note: '岚山与保津川', lon: 135.7681, lat: 35.0116,
  photos: ['/images/seed/bamboo.jpg', '/images/seed/leaf.jpg', '/images/seed/fields.jpg'],
  favorites: ['/images/seed/bamboo.jpg'], createdAt: 1754966400000
};
const LEGACY_PARIS_V1 = {
  id: 'seed-fr-paris', countryId: '250', countryZh: '法国', countryEn: 'France', place: '巴黎',
  date: '2024-10-03', note: '塞纳河的黄昏', lon: 2.3522, lat: 48.8566, photos: [], createdAt: 1727913600000
};
const LEGACY_NYC = {
  id: 'seed-us-nyc', countryId: '840', countryZh: '美国', countryEn: 'United States of America', place: '纽约',
  date: '2019-10-01', note: '第一次看到曼哈顿', lon: -74.006, lat: 40.7128,
  photos: ['/images/seed/nyc.jpg'], favorites: ['/images/seed/nyc.jpg'], createdAt: 1569888000000
};
const LEGACY_BEIJING = {
  id: 'seed-cn-beijing', countryId: '156', countryZh: '中国', countryEn: 'China', place: '北京',
  date: '2023-12-01', note: '从家出发', lon: 116.4074, lat: 39.9042, photos: [], createdAt: 1701388800000
};
const copy = (v) => JSON.parse(JSON.stringify(v));

storage[store.KEY] = [
  copy(LEGACY_KYOTO),
  copy(LEGACY_PARIS_V1),
  Object.assign(copy(LEGACY_NYC), {
    note: '我在纽约看百老汇',
    photos: ['/images/seed/nyc.jpg', 'local://photos/nyc-street.jpg']
  }),
  copy(LEGACY_BEIJING),
  { id: 'mine', countryId: '156', place: '杭州', date: '2025-01-01', photos: [], createdAt: 1790000000000 }
];
const droppedLegacy = store.ensureSeed();
const migrated = store.all();
const adopted = migrated.find((v) => v.convertedFromSeed);
check(
  'world demo migrates to china demo',
  migrated.length === 12 &&
    adopted && adopted.id.indexOf('visit-') === 0 && adopted.note === '我在纽约看百老汇' &&
    adopted.photos.length === 2 &&
    !migrated.some((v) => ['seed-jp-kyoto', 'seed-fr-paris', 'seed-us-nyc'].indexOf(v.id) >= 0) &&
    migrated.filter((v) => v.id === 'seed-cn-beijing').length === 1 &&
    migrated.some((v) => v.id === 'mine') &&
    migrated.some((v) => v.id === 'seed-cn-lhasa'),
  JSON.stringify(migrated.map((v) => v.id))
);
check(
  'untouched legacy seeds are reported dropped, edited one is not',
  Array.isArray(droppedLegacy) && droppedLegacy.length === 3 &&
    droppedLegacy.every((v) => v.id.indexOf('seed-us-nyc') !== 0) &&
    droppedLegacy.some((v) => v.id === 'seed-jp-kyoto') &&
    droppedLegacy.some((v) => v.id === 'seed-cn-beijing'),
  JSON.stringify((droppedLegacy || []).map((v) => v.id))
);
check(
  'edited legacy seed becomes an own visit',
  store.ownVisits(migrated).length === 2 &&
    store.ownVisits(migrated).some((v) => v.id === adopted.id) &&
    store.isUntouchedSeed(store.get('seed-cn-beijing')) &&
    store.get('seed-cn-beijing').note === '故宫与胡同'
);
check('migration keeps real visit on top', migrated[0].id === 'mine', migrated[0].id);
// 未改动的旧世界版示例不是用户数据：访客只读/清除示例等口径都不能把它们当成本机自有旅程
const touchedLegacyNyc = Object.assign(copy(LEGACY_NYC), { note: '我在纽约看百老汇' });
check(
  'untouched legacy seeds are never own visits',
  store.ownVisits([copy(LEGACY_KYOTO), copy(LEGACY_BEIJING), copy(LEGACY_NYC)]).length === 0 &&
    store.ownVisits([touchedLegacyNyc, copy(LEGACY_BEIJING)]).length === 1 &&
    store.ownVisits([touchedLegacyNyc])[0].id === 'seed-us-nyc',
  JSON.stringify(store.ownVisits([copy(LEGACY_KYOTO), touchedLegacyNyc]).map((v) => v.id))
);

// 用户改过的旧版北京示例（与中国版同 id）：转成自己的旅程保留，中国版新示例照常补上
storage[store.KEY] = [
  copy(LEGACY_KYOTO),
  Object.assign(copy(LEGACY_BEIJING), { note: '在北海公园划船' })
];
store.ensureSeed();
const afterEditedBeijing = store.all();
const editedBeijing = afterEditedBeijing.find((v) => v.convertedFromSeed);
check(
  'edited legacy beijing seed is kept as own visit',
  editedBeijing && editedBeijing.place === '北京' && editedBeijing.note === '在北海公园划船' &&
    editedBeijing.id.indexOf('seed-') !== 0 &&
    afterEditedBeijing.length === 11 &&
    afterEditedBeijing.filter((v) => v.id === 'seed-cn-beijing').length === 1 &&
    store.get('seed-cn-beijing').note === '故宫与胡同',
  JSON.stringify(afterEditedBeijing.map((v) => [v.id, v.note]))
);

// 早期世界版示例没有 favorites 字段：缺省不算改动；用户清空精选后的空数组仍算改动
const legacyKyotoV1 = copy(LEGACY_KYOTO);
delete legacyKyotoV1.favorites;
storage[store.KEY] = [
  legacyKyotoV1,
  Object.assign(copy(LEGACY_NYC), { favorites: [] })
];
store.ensureSeed();
const afterV1 = store.all();
const adoptedV1 = afterV1.filter((v) => v.convertedFromSeed);
check(
  'legacy seed without favorites key stays untouched, cleared favorites counts as edit',
  afterV1.length === 11 &&
    !afterV1.some((v) => v.id === 'seed-jp-kyoto') &&
    adoptedV1.length === 1 && adoptedV1[0].place === '纽约' && adoptedV1[0].photos[0] === '/images/seed/nyc.jpg',
  JSON.stringify(afterV1.map((v) => [v.id, v.convertedFromSeed || false]))
);

// 不在基线里的旧示例 id 仍按未改动移除；异常空记录不导致崩溃
storage[store.KEY] = [
  null,
  { id: 'seed-kyoto', countryId: '392', place: '京都', date: '2024-04-01', photos: [], createdAt: 2 },
  { id: 'seed-paris', countryId: '250', place: '巴黎', date: '2024-03-01', photos: [], createdAt: 1 },
  { id: 'mine', countryId: '156', place: '杭州', date: '2025-01-01', photos: [], createdAt: 1790000000000 }
];
const migratedUnknown = store.all().filter((v) => v);
check(
  'unknown legacy seed ids are dropped',
  migratedUnknown.length === 11 &&
    !migratedUnknown.some((v) => v.id === 'seed-kyoto' || v.id === 'seed-paris') &&
    !migratedUnknown.some((v) => v.convertedFromSeed) &&
    migratedUnknown.some((v) => v.id === 'mine') &&
    migratedUnknown.some((v) => v.id === 'seed-cn-lhasa'),
  JSON.stringify(migratedUnknown.map((v) => v.id))
);

// 异常空记录不随迁移落盘，也不出现在 all()/storedVisits() 里，后续统计不会读到 null 崩溃
const cleanMigrated = store.all();
let statsOkAfterNull = true;
try {
  const stat = store.stats(cleanMigrated);
  statsOkAfterNull = typeof stat.photos === 'number';
} catch (e) {
  statsOkAfterNull = false;
}
check(
  'null records are dropped from migrated storage and stats stays safe',
  cleanMigrated.length === 11 && cleanMigrated.every((v) => v && typeof v === 'object') &&
    (storage[store.KEY] || []).length === 11 &&
    (storage[store.KEY] || []).every((v) => v && typeof v === 'object') &&
    store.storedVisits().every((v) => v && typeof v === 'object') &&
    statsOkAfterNull,
  JSON.stringify({ all: cleanMigrated.length, stored: (storage[store.KEY] || []).length, statsOkAfterNull: statsOkAfterNull })
);

storage[store.KEY] = [];
check('empty data is not reseeded', store.all().length === 0);

storage[store.KEY] = [
  { id: 'seed-cn-beijing', countryId: '156', place: '北京', date: '2025-08-12', photos: [], createdAt: 1 }
];
check('china demo is left alone', store.all().length === 1 && store.all()[0].id === 'seed-cn-beijing');

// 恢复旧世界版备份（早于精选功能，没有 favorites 字段）：未改动的旧示例不会顶掉本机中国版示例，
// 也不会被误判成用户自己的旅程
delete storage[store.KEY];
store.ensureSeed();
const legacyKyotoNoFav = copy(LEGACY_KYOTO);
delete legacyKyotoNoFav.favorites;
const mergedLegacy = store.merge([legacyKyotoNoFav, copy(LEGACY_BEIJING)], { replaceUntouchedSeeds: true });
const afterLegacyMerge = store.all();
check(
  'restoring untouched legacy backup seeds does not replace, adopt or count them as added',
  mergedLegacy.replaced === 0 && mergedLegacy.skipped === 2 && mergedLegacy.added === 0 &&
    afterLegacyMerge.length === 10 &&
    !afterLegacyMerge.some((v) => v.convertedFromSeed) &&
    store.ownVisits(afterLegacyMerge).length === 0 &&
    store.get('seed-cn-beijing').note === '故宫与胡同' &&
    !afterLegacyMerge.some((v) => v.place === '京都'),
  JSON.stringify({ mergedLegacy: mergedLegacy, after: afterLegacyMerge.map((v) => v.id) })
);

// 旧世界版备份里用户自己的旅程照常恢复；同一份备份里未改动的旧示例跳过且不计入新增
const restoredOwn = { id: 'visit-old-kobe', countryId: '392', countryZh: '日本', countryEn: 'Japan', place: '神户', date: '2024-05-01', photos: [], favorites: [], createdAt: 1714521600000 };
const mergedLegacyOwn = store.merge([legacyKyotoNoFav, restoredOwn], { replaceUntouchedSeeds: true });
const afterLegacyOwn = store.all();
check(
  'restoring legacy backup counts only real user journeys',
  mergedLegacyOwn.added === 1 && mergedLegacyOwn.skipped === 1 && mergedLegacyOwn.replaced === 0 &&
    afterLegacyOwn.some((v) => v.id === 'visit-old-kobe') &&
    !afterLegacyOwn.some((v) => v.id === 'seed-jp-kyoto') &&
    afterLegacyOwn.length === 11,
  JSON.stringify({ merged: mergedLegacyOwn, after: afterLegacyOwn.map((v) => v.id) })
);

// 旧世界版只剩一条未改动的 seed-cn-beijing（与中国版同 id）：也要认出是旧示例并换成中国版示例
storage[store.KEY] = [copy(LEGACY_BEIJING)];
const droppedOnlyBeijing = store.ensureSeed();
const migratedOnlyBeijing = store.all();
check(
  'sole untouched legacy beijing seed still migrates',
  migratedOnlyBeijing.length === 10 &&
    migratedOnlyBeijing.filter((v) => v.id === 'seed-cn-beijing').length === 1 &&
    store.get('seed-cn-beijing').note === '故宫与胡同' &&
    store.isUntouchedSeed(store.get('seed-cn-beijing')) &&
    !migratedOnlyBeijing.some((v) => v.convertedFromSeed) &&
    store.ownVisits(migratedOnlyBeijing).length === 0 &&
    Array.isArray(droppedOnlyBeijing) && droppedOnlyBeijing.length === 1 &&
    droppedOnlyBeijing[0].id === 'seed-cn-beijing',
  JSON.stringify(migratedOnlyBeijing.map((v) => v.id))
);

// 本机清过示例后恢复含「改过的旧世界版示例」的旧备份：转成用户旅程入库，不能再触发旧版迁移把 10 段中国版示例补回来
storage[store.KEY] = [];
const legacyTouchedBackup = Object.assign(copy(LEGACY_KYOTO), { note: '我改过的京都' });
const legacyTouchedMerge = store.merge([legacyTouchedBackup], { replaceUntouchedSeeds: true });
const afterLegacyTouchedMerge = store.all();
const adoptedLegacy = afterLegacyTouchedMerge.filter((v) => v.convertedFromSeed);
check(
  'merge adopts touched legacy-world seed instead of re-seeding china demo',
  legacyTouchedMerge.added === 1 && legacyTouchedMerge.skipped === 0 && legacyTouchedMerge.skippedSeeds === 0 &&
    JSON.stringify(legacyTouchedMerge.adopted) === JSON.stringify(['seed-jp-kyoto']) &&
    afterLegacyTouchedMerge.length === 1 && adoptedLegacy.length === 1 &&
    adoptedLegacy[0].id.indexOf('visit-') === 0 && adoptedLegacy[0].convertedFromId === 'seed-jp-kyoto' &&
    adoptedLegacy[0].note === '我改过的京都' && adoptedLegacy[0].place === '京都' &&
    !afterLegacyTouchedMerge.some((v) => v.id.indexOf('seed-') === 0),
  JSON.stringify({ result: legacyTouchedMerge, after: afterLegacyTouchedMerge.map((v) => [v.id, v.convertedFromId]) })
);
const legacyTouchedAgain = store.merge([legacyTouchedBackup], { replaceUntouchedSeeds: true });
check(
  'restoring same touched legacy seed again is skipped once adopted',
  legacyTouchedAgain.added === 0 && legacyTouchedAgain.replaced === 0 && legacyTouchedAgain.skipped === 1 &&
    store.all().length === 1,
  JSON.stringify(legacyTouchedAgain)
);

delete storage[store.KEY];
check('storedVisits does not seed demo data', store.storedVisits().length === 0 && storage[store.KEY] === undefined);
storage[store.KEY] = [{ id: 'only-mine', countryId: '156', place: '杭州', date: '2025-01-01', photos: [], createdAt: 1 }];
check('storedVisits reads local visits', store.storedVisits().length === 1 && store.storedVisits()[0].id === 'only-mine');

// 访客视图退出判定：只有本机自有旅程数比进入时增加才复位 fromShare
delete storage[store.KEY];
const guestHost = { fromShare: true };
check('guest share stays active without own journey',
  store.guestShareActive(guestHost) === true && guestHost.fromShare === true &&
    guestHost.guestOwnCount === 0 && storage[store.KEY] === undefined,
  JSON.stringify(guestHost));
store.add({ id: 'mine-guest', countryId: '156', place: '南京', date: '2025-09-01', photos: [], createdAt: 1 });
check('guest share ends after recording own journey',
  store.guestShareActive(guestHost) === false && guestHost.fromShare === false,
  JSON.stringify(guestHost));
const normalHost = { fromShare: false };
check('non-guest host is untouched',
  store.guestShareActive(normalHost) === false && normalHost.guestOwnCount === undefined,
  JSON.stringify(normalHost));

// —— 异常存储里 photos/videos 不是数组：统计按空列表计，不出现 NaN 或按字符数虚计 ——
const oddMediaStats = store.stats([
  { countryId: '156', place: '杭州', photos: {}, videos: 'abc' },
  { countryId: '156', place: '北京', photos: ['a', 'b'], videos: [{ src: 'v' }] }
]);
check('stats tolerates non-array photos/videos',
  oddMediaStats.photos === 2 && oddMediaStats.videos === 1 && oddMediaStats.countries === 1,
  JSON.stringify(oddMediaStats));

// —— 异常存储里数组混入脏条目：只计有效媒体元素（非空字符串照片、带 src 的视频对象） ——
const dirtyElementStats = store.stats([
  { countryId: '156', place: '杭州', photos: [null, '', 'a', 42], videos: [{ src: 'v' }, null, { thumb: 'x' }, 'bad'] },
  { countryId: '156', place: '北京', photos: ['b'], videos: [{ src: '' }] }
]);
check('stats counts only valid media elements',
  dirtyElementStats.photos === 2 && dirtyElementStats.videos === 1,
  JSON.stringify(dirtyElementStats));

// —— 异常存储里 id 是数字：get/update/remove 按字符串比对，与 merge 的对象键口径一致 ——
storage[store.KEY] = [{ id: 123, countryId: '156', place: '苏州', date: '2025-01-01', photos: [], createdAt: 1 }];
const numericById = store.get('123');
check('get matches numeric stored id', !!numericById && numericById.place === '苏州', JSON.stringify(numericById));
const numericUpdated = store.update('123', { note: '园林' });
check('update matches numeric stored id',
  !!numericUpdated && numericUpdated.note === '园林' && store.all()[0].note === '园林',
  JSON.stringify(numericUpdated));
const numericRemoved = store.remove('123');
check('remove matches numeric stored id', !!numericRemoved && store.all().length === 0, JSON.stringify(numericRemoved));

// —— 缺失国家编码的旧旅程按国内口径处理：统计/按地名取旅程都与 provinceForVisit 一致 ——
check('countryKey treats missing countryId as China',
  store.countryKey('') === '156' && store.countryKey(null) === '156' && store.countryKey('392') === '392',
  JSON.stringify([store.countryKey(''), store.countryKey(null), store.countryKey('392')]));
const blankCountryStats = store.stats([{ place: '杭州' }, { countryId: '392', place: '京都' }]);
check('stats counts missing countryId as China',
  blankCountryStats.countries === 2 && blankCountryStats.cities === 2, JSON.stringify(blankCountryStats));
const blankCountryPlaces = [
  { id: 'blank-c', place: '杭州', photos: ['a.jpg'] },
  { id: 'cn-c', countryId: '156', place: '杭州', photos: ['b.jpg'] }
];
check('byPlace treats missing countryId as domestic',
  store.byPlace(blankCountryPlaces, '156', '杭州', null, null).length === 2 &&
    store.byPlace(blankCountryPlaces, '158', '杭州', null, null).length === 2 &&
    store.byPlace(blankCountryPlaces, '392', '杭州', null, null).length === 0,
  JSON.stringify(store.byPlace(blankCountryPlaces, '156', '杭州', null, null).map((v) => v.id)));

// —— merge：数字 id 0 是合法 id；空白/对象 id 不合并 ——
store.clear();
const zeroMerge = store.merge([{ id: 0, countryId: '156', place: '苏州', date: '2025-01-01', photos: [], createdAt: 1 }]);
check('merge accepts numeric id 0',
  zeroMerge.added === 1 && JSON.stringify(zeroMerge.adopted) === JSON.stringify(['0']) &&
    store.all().length === 1 && !!store.get('0') && store.get('0').place === '苏州',
  JSON.stringify(zeroMerge));
const zeroAgain = store.merge([{ id: '0', countryId: '156', place: '苏州' }]);
check('merge dedupes numeric 0 against string id', zeroAgain.added === 0 && zeroAgain.skipped === 1, JSON.stringify(zeroAgain));
const badIdMerge = store.merge([
  { id: { x: 1 }, countryId: '156', place: '苏州' },
  { id: '   ', countryId: '156', place: '杭州' },
  { countryId: '156', place: '北京' }
]);
check('merge skips blank and non-string ids', badIdMerge.added === 0 && badIdMerge.skipped === 3 && store.all().length === 1, JSON.stringify(badIdMerge));

// —— 国家编码口径统一：数值 0/NaN 与字符串 '0' 都按国内 156；不在基线里的旧示例 id 不算用户数据 ——
check('countryKey treats numeric 0, NaN and string 0 as domestic',
  store.countryKey(0) === '156' && store.countryKey('0') === '156' && store.countryKey(NaN) === '156' &&
    store.countryKey('392') === '392' && store.countryKey('158') === '156',
  JSON.stringify([store.countryKey(0), store.countryKey('0'), store.countryKey(NaN)]));
check('byPlace folds numeric 0, NaN and string 0 countryId into domestic',
  store.byPlace([
    { id: 'bp-0', countryId: 0, place: '杭州' },
    { id: 'bp-s0', countryId: '0', place: '杭州' },
    { id: 'bp-nan', countryId: NaN, place: '杭州' }
  ], '156', '杭州', null, null).length === 3,
  JSON.stringify(store.byPlace([{ id: 'bp-0', countryId: 0, place: '杭州' }], '158', '杭州', null, null).map((v) => v.id)));
const unknownSeedVisit = { id: 'seed-kyoto', countryId: '392', place: '京都', date: '2024-04-01', photos: [], videos: [], createdAt: 2 };
check('unknown non-China legacy seed ids are not user data',
  store.ownVisits([unknownSeedVisit]).length === 0 &&
    store.ownVisits([{ id: 'seed-cn-new', place: '某地', date: '2025-01-01', photos: ['a'], videos: [] }]).length === 1,
  JSON.stringify(store.ownVisits([unknownSeedVisit]).map((v) => v.id)));
store.reset();
const unknownSeedMerge = store.merge([
  unknownSeedVisit,
  { id: 'mine-seed-case', countryId: '156', place: '杭州', date: '2025-05-01', photos: [], createdAt: 1 }
]);
const afterUnknownSeedMerge = store.all();
check('merge skips unknown legacy seed ids instead of adding then dropping them',
  unknownSeedMerge.added === 1 && unknownSeedMerge.skipped === 1 &&
    JSON.stringify(unknownSeedMerge.adopted) === JSON.stringify(['mine-seed-case']) &&
    !afterUnknownSeedMerge.some((v) => v.id === 'seed-kyoto') &&
    afterUnknownSeedMerge.some((v) => v.id === 'mine-seed-case'),
  JSON.stringify({ result: unknownSeedMerge, ids: afterUnknownSeedMerge.map((v) => v.id) }));

// 无 id 旧旅程按读取时下标核对写回：核对字段不一致时不写入，避免改错别的旅程
storage[store.KEY] = [
  { place: '杭州', date: '2025-01-01', favorites: ['local://photos/u1.jpg'] },
  { id: 'keep', place: '苏州', date: '2025-02-01', favorites: [] }
];
const legacySlot = { id: undefined, place: '杭州', date: '2025-01-01' };
check('updateAt rejects mismatched legacy slot',
  store.updateAt(0, { id: undefined, place: '别的', date: '2025-01-01' }, { favorites: [] }) === null &&
    storage[store.KEY][0].favorites.length === 1,
  JSON.stringify(storage[store.KEY][0]));
const updatedLegacy = store.updateAt(0, legacySlot, (current) => ({ favorites: current.favorites.slice(1) }));
check('updateAt patches id-less visit at verified slot',
  !!updatedLegacy && Array.isArray(storage[store.KEY][0].favorites) &&
    storage[store.KEY][0].favorites.length === 0 && storage[store.KEY][1].id === 'keep',
  JSON.stringify(storage[store.KEY]));
check('updateAt rejects out-of-range slot', store.updateAt(9, legacySlot, { favorites: [] }) === null);

// 异常存储里对象型 id/地点的旧旅程：重新读取存储后是新对象，updateAt 要按结构比对同一位置，不能一律判失败
storage[store.KEY] = [
  { id: { tag: 'legacy' }, place: { name: '北京' }, date: '2025-01-01', favorites: ['local://photos/obj1.jpg'] }
];
const objSlotCurrent = store.all()[0];
const objSlotUpdated = store.updateAt(0, { id: objSlotCurrent.id, place: objSlotCurrent.place, date: objSlotCurrent.date },
  (current) => ({ favorites: current.favorites.slice(1) }));
check('updateAt matches object-valued legacy slot structurally',
  !!objSlotUpdated && Array.isArray(storage[store.KEY][0].favorites) && storage[store.KEY][0].favorites.length === 0,
  JSON.stringify(storage[store.KEY][0]));
check('updateAt still rejects structurally different object slot',
  store.updateAt(0, { id: { tag: 'other' }, place: { name: '北京' }, date: '2025-01-01' }, { favorites: [] }) === null &&
    store.updateAt(0, { id: objSlotCurrent.id, place: { name: '上海' }, date: '2025-01-01' }, { favorites: [] }) === null,
  JSON.stringify(storage[store.KEY][0]));

// 旧世界版示例迁移后再恢复旧备份：迁移后的旅程记着原示例 id，同一条旧示例不再被重复加进来或顶掉本机中国版示例
storage[store.KEY] = [
  copy(LEGACY_KYOTO),
  Object.assign(copy(LEGACY_NYC), { note: '我在纽约看百老汇' }),
  Object.assign(copy(LEGACY_BEIJING), { note: '在北海公园划船' })
];
store.ensureSeed();
const migratedDupes = store.all();
const adoptedDupes = migratedDupes.filter((v) => v.convertedFromSeed);
const restoredOwnAfterMigration = { id: 'restored-own-after', countryId: '156', place: '苏州', date: '2024-06-01', photos: [], createdAt: 1717200000000 };
const dupeMerge = store.merge([
  copy(LEGACY_KYOTO),
  Object.assign(copy(LEGACY_BEIJING), { note: '在北海公园划船' }),
  Object.assign(copy(LEGACY_NYC), { note: '我在纽约看百老汇' }),
  restoredOwnAfterMigration
], { replaceUntouchedSeeds: true });
const afterDupeMerge = store.all();
check('migrated legacy seeds remember their original id',
  adoptedDupes.length === 2 &&
    adoptedDupes.some((v) => v.convertedFromId === 'seed-cn-beijing' && v.note === '在北海公园划船') &&
    adoptedDupes.some((v) => v.convertedFromId === 'seed-us-nyc' && v.note === '我在纽约看百老汇'),
  JSON.stringify(adoptedDupes.map((v) => [v.id, v.convertedFromId, v.note])));
check('restoring old-world backup after migration skips already-adopted seeds and keeps a single copy',
  dupeMerge.added === 1 && dupeMerge.replaced === 0 && dupeMerge.skipped === 3 &&
    JSON.stringify(dupeMerge.adopted) === JSON.stringify(['restored-own-after']) &&
    afterDupeMerge.length === 13 &&
    afterDupeMerge.filter((v) => v.note === '在北海公园划船').length === 1 &&
    afterDupeMerge.filter((v) => v.note === '我在纽约看百老汇').length === 1 &&
    store.get('seed-cn-beijing').note === '故宫与胡同' &&
    store.ownVisits(afterDupeMerge).length === 3,
  JSON.stringify({ dupeMerge, after: afterDupeMerge.map((v) => [v.id, v.note]) }));

// 清除示例时转换来的旅程同样记下原示例 id
const seedBeijingBase = copy(migratedDupes.find((v) => v.id === 'seed-cn-beijing'));
storage[store.KEY] = [Object.assign(seedBeijingBase, { note: '我的北京' })];
store.removeSeeds();
const afterRemoveSeed = store.all();
const convertedByRemove = afterRemoveSeed.find((v) => v.convertedFromSeed);
check('removeSeeds conversion records original seed id',
  !!convertedByRemove && convertedByRemove.convertedFromId === 'seed-cn-beijing' && convertedByRemove.note === '我的北京',
  JSON.stringify(convertedByRemove && { id: convertedByRemove.id, from: convertedByRemove.convertedFromId }));

// 备份里带 convertedFromId 的转换旅程恢复到仍有未改动同源示例的设备：不能与示例并存重复
const convBackupVisit = {
  id: 'visit-conv-a', countryId: '156', countryZh: '中国', place: '北京', date: '2023-12-01', note: '我的北京',
  photos: [], videos: [], convertedFromSeed: true, convertedFromId: 'seed-cn-beijing', createdAt: 1701388800000
};
store.reset();
const convReplace = store.merge([convBackupVisit], { replaceUntouchedSeeds: true });
const afterConvReplace = store.all();
check('merge replaces untouched seed with converted visit from same origin',
  convReplace.added === 0 && convReplace.replaced === 1 && convReplace.skipped === 0 &&
    JSON.stringify(convReplace.adopted) === JSON.stringify(['visit-conv-a']) &&
    afterConvReplace.length === 10 && !afterConvReplace.some((v) => v.id === 'seed-cn-beijing') &&
    afterConvReplace.filter((v) => v.convertedFromId === 'seed-cn-beijing').length === 1 &&
    store.get('visit-conv-a').note === '我的北京',
  JSON.stringify({ result: convReplace, ids: afterConvReplace.map((v) => v.id) }));
store.reset();
const convNoReplace = store.merge([convBackupVisit]);
check('merge without replaceUntouchedSeeds skips converted visit over untouched seed',
  convNoReplace.added === 0 && convNoReplace.replaced === 0 && convNoReplace.skipped === 1 &&
    store.get('seed-cn-beijing').note === '故宫与胡同' && !store.get('visit-conv-a'),
  JSON.stringify(convNoReplace));
// 两台设备各把同一条示例转成自己的旅程后互恢复：只保留本机那份，不重复
storage[store.KEY] = [
  { id: 'visit-conv-local', countryId: '156', countryZh: '中国', place: '北京', date: '2023-12-01', note: '本机改的北京',
    photos: [], videos: [], convertedFromSeed: true, convertedFromId: 'seed-cn-beijing', createdAt: 1701388800000 }
];
const convCross = store.merge([convBackupVisit], { replaceUntouchedSeeds: true });
check('merge skips converted visit when local already converted the same seed',
  convCross.added === 0 && convCross.replaced === 0 && convCross.skipped === 1 &&
    store.all().length === 1 && store.get('visit-conv-local').note === '本机改的北京',
  JSON.stringify({ result: convCross, ids: store.all().map((v) => v.id) }));
// 同一份备份里带两条同源转换旅程：只恢复第一条
storage[store.KEY] = [];
const convTwin = store.merge([
  convBackupVisit,
  Object.assign({}, convBackupVisit, { id: 'visit-conv-b', note: '重复来源' })
], { replaceUntouchedSeeds: true });
check('merge restores only the first converted visit per origin',
  convTwin.added === 1 && convTwin.skipped === 1 && store.all().length === 1 &&
    !!store.get('visit-conv-a') && !store.get('visit-conv-b'),
  JSON.stringify({ result: convTwin, ids: store.all().map((v) => v.id) }));

// 恢复示例旅程：只补缺少的示例，不改动自己的旅程；已从示例转换来的同源副本不重复补种
storage[store.KEY] = [
  { id: 'own-restore', countryId: '156', countryZh: '中国', place: '南京', date: '2024-06-01', photos: [], videos: [], createdAt: 5 }
];
const missingOwn = store.missingSeeds().map((v) => v.id);
const restoreOwn = store.restoreSeeds();
const afterRestoreOwn = store.all();
const restoreOwnAgain = store.restoreSeeds();
check('restoreSeeds adds missing demo journeys next to own ones',
  missingOwn.length === 10 && restoreOwn.added === 10 && restoreOwn.ok === true &&
    afterRestoreOwn.length === 11 && !!afterRestoreOwn.find((v) => v.id === 'own-restore') &&
    restoreOwnAgain.added === 0 && restoreOwnAgain.ok === true && store.all().length === 11,
  JSON.stringify({ missing: missingOwn.length, restoreOwn, again: restoreOwnAgain, total: afterRestoreOwn.length }));
storage[store.KEY] = [
  { id: 'visit-conv-restore', countryId: '156', countryZh: '中国', place: '北京', date: '2023-12-01', note: '自己的北京',
    photos: [], videos: [], convertedFromSeed: true, convertedFromId: 'seed-cn-beijing', createdAt: 6 }
];
const missingConvIds = store.missingSeeds().map((v) => v.id);
const restoreConv = store.restoreSeeds();
const afterRestoreConv = store.all();
check('restoreSeeds skips seeds already converted into own journeys',
  missingConvIds.length === 9 && missingConvIds.indexOf('seed-cn-beijing') < 0 &&
    restoreConv.added === 9 && afterRestoreConv.length === 10 &&
    afterRestoreConv.filter((v) => v.id === 'seed-cn-beijing').length === 0 &&
    afterRestoreConv.filter((v) => v.convertedFromId === 'seed-cn-beijing').length === 1,
  JSON.stringify({ missing: missingConvIds, result: restoreConv, ids: afterRestoreConv.map((v) => v.id) }));
storage[store.KEY] = [];
const origSetStorageRestore = wx.setStorageSync;
wx.setStorageSync = () => { throw new Error('storage full'); };
const restoreFail = store.restoreSeeds();
wx.setStorageSync = origSetStorageRestore;
check('restoreSeeds reports write failure without touching stored list',
  restoreFail.added === 10 && restoreFail.ok === false && Array.isArray(storage[store.KEY]) && storage[store.KEY].length === 0,
  JSON.stringify({ result: restoreFail, stored: storage[store.KEY] }));

store.reset();

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
