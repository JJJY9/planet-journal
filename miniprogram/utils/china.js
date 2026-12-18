// 中国省级足迹共享数据与统计：首页、护照、统计页共用
const CITIES = require('../data/cn-cities');
const PROVINCES = require('../data/cn-provinces');
const provinceUtil = require('./provinces');
const PREFECTURES = require('../data/cn-prefectures');

const CHINA = { id: '156', zh: '中国', en: 'China', lon: 104.35, lat: 36.9 };

// 直辖市的 GeoNames 数据包含大量区县，省级页面只保留主城
const MUNICIPALITIES = {
  '22': '北京',
  '28': '天津',
  '23': '上海',
  '33': '重庆'
};

const TAIWAN_CITIES = (CITIES['158'] || []).map((rec) => ({
  name: rec[2],
  lon: rec[0],
  lat: rec[1]
}));

const SPECIALS = [
  {
    code: 'HK',
    name: '香港',
    countryId: '156',
    countryZh: '中国',
    aliases: ['香港', 'Hong Kong', '香港特别行政区'],
    cities: [{ name: '香港', lon: 114.17, lat: 22.32, aliases: ['香港', 'Hong Kong', '香港特别行政区'] }]
  },
  {
    code: 'MO',
    name: '澳门',
    countryId: '156',
    countryZh: '中国',
    aliases: ['澳门', 'Macao', 'Macau', '澳门特别行政区'],
    cities: [{ name: '澳门', lon: 113.54, lat: 22.2, aliases: ['澳门', 'Macao', 'Macau', '澳门特别行政区'] }]
  },
  {
    code: 'TW',
    name: '台湾',
    countryId: '158',
    countryZh: '中国台湾省',
    aliases: TAIWAN_CITIES.map((city) => city.name).concat(['台湾', '台湾省', '中国台湾省']),
    // 只点到省级名称的旅程不点亮任何城市（与 prefectureStats / 旅行统计口径一致）
    provinceAliases: ['台湾', '台湾省', '中国台湾省'],
    cities: TAIWAN_CITIES
  }
];

const PROVINCE_TOTAL = PROVINCES.order.length + SPECIALS.length;

const ETHNIC_SUFFIXES = [
  '蒙古族', '蒙古', '回族', '藏族', '维吾尔族', '维吾尔', '苗族', '彝族', '壮族', '布依族',
  '侗族', '白族', '傣族', '景颇族', '傈僳族', '羌族', '土家族', '哈尼族', '朝鲜族',
  '柯尔克孜', '哈萨克族', '哈萨克', '黎族', '土族', '撒拉族', '东乡族', '裕固族', '纳西族',
  '拉祜族', '佤族', '水族', '仡佬族', '锡伯族', '达斡尔族', '鄂温克族', '鄂伦春族',
  '赫哲族', '门巴族', '珞巴族', '基诺族', '布朗族', '阿昌族', '普米族', '怒族', '德昂族',
  '独龙族', '保安族', '俄罗斯族', '塔吉克族', '塔塔尔族', '乌孜别克族', '瑶族', '畲族',
  '高山族', '仫佬族', '毛南族', '京族', '满族'
];

// 查表只认自有属性：用户输入的地名可能是 constructor / __proto__ / toString 这类原型键。
function own(map, key) {
  if (!map || key === null || key === undefined) return undefined;
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

function stripEthnic(value) {
  let v = String(value || '');
  let changed = true;
  while (changed) {
    changed = false;
    // 龙胜各族自治县：先去掉「各族」。
    if (v.endsWith('各族') && v.length > 2) {
      v = v.slice(0, -2);
      changed = true;
      continue;
    }
    // 东乡族自治县、鄂温克族自治旗：去掉自治县/自治旗后短名本身就是民族称谓，再去掉「族」。
    if (v.endsWith('族') && v.length > 2 && ETHNIC_SUFFIXES.indexOf(v) >= 0) {
      v = v.slice(0, -1);
      changed = true;
      continue;
    }
    for (let i = 0; i < ETHNIC_SUFFIXES.length; i++) {
      const suffix = ETHNIC_SUFFIXES[i];
      if (v.endsWith(suffix) && v.length > suffix.length) {
        v = v.slice(0, -suffix.length);
        changed = true;
        break;
      }
    }
  }
  return v;
}

function shortDistrict(name) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  // 浦东新区 / 滨海新区 / 六枝特区：简称去掉「新区」「特区」两个字，而不是只去掉一个「区」剩「浦东新」；
  // 清新区这种三字区名其实是「清新 + 区」，仍只去一个「区」。
  const value = /(新区|特区)$/.test(raw) && raw.length >= 4
    ? stripEthnic(raw.slice(0, -2))
    : stripEthnic(raw.replace(/(自治县|自治旗|林区|县|区|市|旗)$/, ''));
  return value.length >= 2 ? value : '';
}

function prefectureAliases(pref) {
  const out = [];
  const seen = Object.create(null);
  const add = (value) => {
    if (!value || seen[value]) return;
    seen[value] = true;
    out.push(value);
  };
  const base = pref.aliases || [pref.name, pref.seat].concat(pref.districts || []);
  for (let i = 0; i < base.length; i++) add(base[i]);
  add(shortDistrict(pref.name));
  // 恩施州、延边州、伊犁州：自治州常见简称是短名加「州」，数据里存的是去掉「州」的短名。
  if (!/州$/.test(pref.name)) add(pref.name + '州');
  // 港澳全称与英文别名（香港特别行政区、Hong Kong、澳门特别行政区、Macao、Macau）归到对应城市条目
  for (let i = 0; i < SPECIALS.length; i++) {
    const special = SPECIALS[i];
    if ((special.code === 'HK' || special.code === 'MO') && special.name === pref.name) {
      for (let j = 0; j < special.aliases.length; j++) add(special.aliases[j]);
    }
  }
  const districts = pref.districts || [];
  for (let i = 0; i < districts.length; i++) add(shortDistrict(districts[i]));
  return out;
}

// 地级市/自治州层级索引：用于省份页、首页城市卡和护照城市数。
// 同省不同地级市下同名的区县简称（石家庄/张家口都有桥西区、内江/乐山都有市中区、
// 台北/基隆都有中正区）在别名表里记为 null，没有已存地级市上下文时不猜归属。
const PREFECTURE_INDEX = Object.create(null);
for (const code of Object.keys(PREFECTURES)) {
  const list = PREFECTURES[code] || [];
  const alias = Object.create(null);
  for (let i = 0; i < list.length; i++) {
    const aliases = prefectureAliases(list[i]);
    for (let j = 0; j < aliases.length; j++) {
      const value = aliases[j];
      if (!value) continue;
      if (!Object.prototype.hasOwnProperty.call(alias, value)) alias[value] = list[i].name;
      else if (alias[value] !== list[i].name) alias[value] = null;
    }
  }
  PREFECTURE_INDEX[code] = { list: list, alias: alias };
}

const PREFECTURE_NAME_PROVINCE = Object.create(null);
const PREFECTURE_ALIAS_PROVINCE = Object.create(null);
const PREFECTURE_ALIAS_SEEN = Object.create(null);
for (const code of Object.keys(PREFECTURE_INDEX)) {
  const index = PREFECTURE_INDEX[code];
  for (let i = 0; i < index.list.length; i++) {
    const pref = index.list[i];
    // 地级市/州/盟全名优先于任何简称与区县别名，避免被同名区县覆盖。
    if (pref.name) {
      PREFECTURE_NAME_PROVINCE[pref.name] = code;
      if (!/州$/.test(pref.name)) PREFECTURE_NAME_PROVINCE[pref.name + '州'] = code;
    }
    if (code === 'TW' || code === 'HK' || code === 'MO') continue;
    const aliases = prefectureAliases(pref);
    for (let j = 0; j < aliases.length; j++) {
      const alias = aliases[j];
      if (!alias) continue;
      if (!PREFECTURE_ALIAS_SEEN[alias]) {
        PREFECTURE_ALIAS_SEEN[alias] = code;
        PREFECTURE_ALIAS_PROVINCE[alias] = code;
      } else if (PREFECTURE_ALIAS_SEEN[alias] !== code) {
        // 同名区县（如朝阳区、市中区）不跨省猜测。
        PREFECTURE_ALIAS_PROVINCE[alias] = null;
      }
    }
  }
}

const PROVINCE_CODE_BY_NAME = Object.create(null);
const PROVINCE_FULL_NAMES = {
  '22': '北京市',
  '28': '天津市',
  '23': '上海市',
  '33': '重庆市',
  '20': '内蒙古自治区',
  '16': '广西壮族自治区',
  '14': '西藏自治区',
  '21': '宁夏回族自治区',
  '13': '新疆维吾尔自治区'
};
for (let i = 0; i < PROVINCES.order.length; i++) {
  const code = PROVINCES.order[i];
  const name = PROVINCES.names[code];
  if (!name) continue;
  PROVINCE_CODE_BY_NAME[name] = code;
  PROVINCE_CODE_BY_NAME[PROVINCE_FULL_NAMES[code] || (name + '省')] = code;
}

// 数据里地级市存简称（杭州、阿坝、阿拉善），旅程里常是“杭州市”“湘西土家族苗族自治州”这类全名。
// 注意不要接受裸“区”后缀：朝阳区属于北京、文山区属于台北，不能被朝阳/文山两个地级市抢走。
const ADMIN_SUFFIX_RE = /(自治州|自治县|自治旗|地区|林区|盟|州|市|县|旗)$/;
const DISTRICT_TAIL_RE = /^.{1,}(区|县|市|旗)$/;

function matchesPrefectureFullName(value, name) {
  if (!value || !name || value === name) return false;
  if (value.slice(0, name.length) !== name) return false;
  const rest = value.slice(name.length);
  if (ADMIN_SUFFIX_RE.test(rest)) return true;
  // 「地级市/州全名 + 区县全称」：杭州市西湖区、北京市朝阳区、湘西土家族苗族自治州吉首市
  if (/^(市|地区|盟|州)/.test(rest) && DISTRICT_TAIL_RE.test(rest.replace(/^(市|地区|盟|州)/, ''))) return true;
  const autonomous = /^.*?自治州/.exec(rest);
  if (autonomous && DISTRICT_TAIL_RE.test(rest.slice(autonomous[0].length))) return true;
  return false;
}

const PREFECTURE_ENTRY_LIST = [];
for (const code of Object.keys(PREFECTURE_INDEX)) {
  const list = PREFECTURE_INDEX[code].list;
  for (let i = 0; i < list.length; i++) {
    PREFECTURE_ENTRY_LIST.push({ code: code, name: list[i].name, entry: list[i] });
  }
}

function prefectureByName(provinceCode, place) {
  const index = PREFECTURE_INDEX[provinceCode];
  if (!index) return null;
  const value = String(place || '').trim();
  if (!value) return null;
  for (let i = 0; i < index.list.length; i++) {
    if (index.list[i].name === value) return index.list[i];
  }
  const aliasOwned = Object.prototype.hasOwnProperty.call(index.alias, value);
  if (aliasOwned) {
    const aliasName = index.alias[value];
    // 值被标成 null 表示同省多个地级市共用这个区县简称：直接判为未分类，不再落到全称匹配
    if (!aliasName) return null;
    for (let i = 0; i < index.list.length; i++) {
      if (index.list[i].name === aliasName) return index.list[i];
    }
  }
  let best = null;
  for (let i = 0; i < index.list.length; i++) {
    const name = index.list[i].name;
    if (!name || !matchesPrefectureFullName(value, name)) continue;
    if (!best || name.length > best.name.length) best = index.list[i];
  }
  return best;
}

// 只有地名、没有省份信息时，按全名在所有地级单位里找唯一归属。
function prefectureForPlace(place) {
  const value = String(place || '').trim();
  if (!value) return null;
  // 与 provinceForVisit 的 guard 一致：同名区县（朝阳区、西安区）不跨省猜成同名地级市。
  if (Object.prototype.hasOwnProperty.call(PREFECTURE_ALIAS_PROVINCE, value) &&
      !PREFECTURE_ALIAS_PROVINCE[value]) return null;
  let best = null;
  for (let i = 0; i < PREFECTURE_ENTRY_LIST.length; i++) {
    const item = PREFECTURE_ENTRY_LIST[i];
    if (!matchesPrefectureFullName(value, item.name)) continue;
    if (!best || item.name.length > best.name.length) best = item;
  }
  return best;
}

// 只填了省级名称（如「浙江」「台湾」「台湾省」）的旅程只点亮省份，不算任何城市。
// 直辖市与港澳的省名本身就是城市名（北京、香港），吉林市这类与省同名的地级市也照常按城市统计，
// 所以只有「省名且在该省解析不到任何地级市」才算只填了省名。
function isProvinceOnlyPlace(province, place) {
  const code = province && province.code;
  const value = String(place || '').trim();
  if (!code || !value) return false;
  let matched = PROVINCE_CODE_BY_NAME[value] === code;
  const special = SPECIAL_BY_CODE[code];
  if (!matched && special && special.provinceAliases && special.provinceAliases.indexOf(value) >= 0) matched = true;
  if (!matched) return false;
  return !prefectureByName(code, value);
}

function prefectureForVisit(visit) {
  const province = provinceForVisit(visit);
  if (!province) return null;
  const index = PREFECTURE_INDEX[province.code];
  if (!index) return null;
  // 只填了省名的旅程不能再被旧记录里残留的地级市字段顶成一座城市
  if (isProvinceOnlyPlace(province, visit && visit.place)) return null;
  // 地名明确能归到某座地级市时以地名为准，旧记录里残留的 prefecture 不能把「苏州」算成南京；
  // 区县同名歧义、或自定义地点（灵隐寺、西湖）解析不出地级市时才回退到已存的地级市
  const matched = prefectureByName(province.code, visit && visit.place);
  let name = matched ? matched.name : '';
  if (!name) {
    // 旧记录/手改备份里的已存地级市可能是全称或别名（杭州市、恩施州）：与地名同一套 prefectureByName 解析，
    // 归一到数据里的简称，统计、小书与城市页过滤才能按同一把钥匙匹配
    const stored = String((visit && visit.prefecture) || '').trim();
    const storedEntry = stored ? prefectureByName(province.code, stored) : null;
    if (storedEntry) name = storedEntry.name;
  }
  if (!name) {
    // 港澳只有一个城市条目（香港/澳门），特区内的其他地名（铜锣湾、九龙、氹仔…）都归它：
    // 与 provinces.buildStats 的单城市兜底及 resolveVisitAttribution 口径一致，
    // 从港澳省份页新添加、未存 prefecture 的旅程也能点亮城市；空地点/脏地点仍不算城市
    const place = visit && visit.place;
    if (SPECIAL_BY_CODE[province.code] && index.list.length === 1 && typeof place === 'string' && place.trim()) {
      name = index.list[0].name;
    }
  }
  if (!name) return null;
  return { code: province.code, name: name, province: province };
}

function visitInPrefecture(visit, provinceCode, prefName) {
  const pref = prefectureForVisit(visit);
  return !!pref && pref.code === provinceCode && pref.name === prefName;
}

function findPrefectureEntry(provinceCode, prefName) {
  const index = PREFECTURE_INDEX[provinceCode];
  if (!index || !prefName) return null;
  for (let i = 0; i < index.list.length; i++) {
    if (index.list[i].name === prefName) return index.list[i];
  }
  return null;
}

// 只按地级市/州/盟的全名匹配（如“宁波”“宁波市”“延边朝鲜族自治州”），不查区县别名。
function prefectureNamed(provinceCode, place) {
  const index = PREFECTURE_INDEX[provinceCode];
  const value = String(place || '').trim();
  if (!index || !value) return null;
  let best = null;
  for (let i = 0; i < index.list.length; i++) {
    const item = index.list[i];
    if (item.name === value) return item;
    if (matchesPrefectureFullName(value, item.name)) {
      if (!best || item.name.length > best.name.length) best = item;
    }
  }
  return best;
}

// 港澳常用片区简称：区界数据里只有「九龙城区」「大埔区」等全称/简称，
// 从港澳旅程或港澳城市页填写「九龙」「氹仔」时仍留在本特别行政区，不被大陆同名区县别名（九龙→四川甘孜九龙县）抢走
const SPECIAL_AREA_ALIASES = {
  HK: ['九龙', '新界', '港岛', '香港岛', '九龙半岛'],
  MO: ['澳门半岛', '澳门岛', '氹仔', '路环', '路氹', '路氹城']
};

// 港澳台的区县/城市名只认本特别行政区内的数据：老数据带明确省码但没有 prefecture 时，
// 「东区」「大同区」「中山区」等香港/台湾区县不能被大陆同名区县别名抢到四川、黑龙江等地
function specialPlaceMatch(code, place) {
  const index = PREFECTURE_INDEX[code];
  const value = String(place || '').trim();
  if (!index || !value) return false;
  const areas = own(SPECIAL_AREA_ALIASES, code);
  if (areas && areas.indexOf(value) >= 0) return true;
  for (let i = 0; i < index.list.length; i++) {
    const item = index.list[i];
    if (item.name === value || matchesPrefectureFullName(value, item.name)) return true;
    if (prefectureAliases(item).indexOf(value) >= 0) return true;
  }
  return false;
}

// 旧记录本身能推导出的省份/地级市上下文：示例旅程与旧数据没有 provinceCode/prefecture 字段，
// 编辑/补充改地点时先用记录本身补齐上下文，避免旧坐标被沿用到新城市、或同名区县失去归属
// 异常存储/链接里的国家编码可能是数值 0、NaN 或字符串 '0'：都不是合法国家编码，
// 与缺失编码同口径按国内（156）处理（与 store.countryKey 一致），不能变成 '0'/'NaN' 去当境外编码
function countryCode(value) {
  let text = '';
  if (typeof value === 'string') text = value.trim();
  else if (typeof value === 'number' && isFinite(value) && value !== 0) text = String(value);
  if (!text || text === '0' || text === 'NaN') return '';
  return text;
}

function attributionContext(visit) {
  const source = visit || {};
  const province = provinceForVisit(source);
  const pref = prefectureForVisit(source);
  const storedProvince = validProvinceCode(source.provinceCode);
  const storedPref = typeof source.prefecture === 'string' ? source.prefecture.trim() : '';
  // 解析结果优先，解析不出来时才回退到记录里存的旧字段；盲信过期省码会把杭州的旅程标成四川
  return {
    provinceCode: province ? province.code : storedProvince,
    prefecture: pref ? pref.name : storedPref
  };
}

// 按最终地点文字重新校准省份/地级市归属：地名明确指向别处时更新，同名区县沿用已有上下文，
// 城市变化后丢弃旧坐标，避免把苏州的旅程记成南京、或把西湖区记成未归类。
function resolveVisitAttribution(visit) {
  const source = visit || {};
  const countryId = countryCode(source.countryId);
  const place = String(source.place || '').trim();
  // 异常存储里的省份编码/地级市可能是对象、数字或原型键：只认合法省码与字符串，不把脏值写回归属结果
  const contextProvince = validProvinceCode(source.provinceCode);
  // 已存地级市可能是全称/别名（杭州市、恩施州）：先归一到数据里的简称，后续上下文匹配与坐标保留按同一口径比较
  let contextPref = typeof source.prefecture === 'string' ? source.prefecture.trim() : '';
  if (contextPref && contextProvince) {
    const canonical = prefectureByName(contextProvince, contextPref);
    if (canonical) contextPref = canonical.name;
  }
  const province = provinceForVisit({
    countryId: countryId,
    place: place,
    provinceCode: contextProvince,
    prefecture: contextPref
  });
  const provinceCode = province ? province.code : contextProvince;
  let prefecture = '';
  if (provinceCode) {
    const named = prefectureNamed(provinceCode, place);
    const contextEntry = contextPref ? findPrefectureEntry(provinceCode, contextPref) : null;
    let inContext = false;
    if (contextEntry) {
      const aliases = prefectureAliases(contextEntry);
      inContext = aliases.indexOf(place) >= 0;
    }
    const provinceOnly = isProvinceOnlyPlace(province, place);
    const matched = prefectureByName(provinceCode, place);
    if (named) prefecture = named.name;
    else if (!provinceOnly && inContext) prefecture = contextPref;
    else if (matched) prefecture = matched.name;
    else if (!provinceOnly && provinceCode === contextProvince && contextEntry) {
      // 港澳只有一个城市条目（香港/澳门），特区内的地名都归它；台湾有多个城市，改成未收录的县市（如花莲县）时
      // 不能沿用旧城市（台北）和旧坐标，否则统计点亮错误城市、旧城市相册还会按坐标把这段旅程并进去
      const special = SPECIAL_BY_CODE[provinceCode];
      const contextIndex = PREFECTURE_INDEX[provinceCode];
      if (!special || (contextIndex && contextIndex.list.length <= 1)) prefecture = contextPref;
    }
    if (!prefecture && !provinceOnly) {
      // 从港澳省份页直接添加时只有省码、没有 prefecture：特区内的非空地名都归唯一城市条目；
      // 空地点/脏地点与只填省名的旅程仍不点亮城市
      const special = SPECIAL_BY_CODE[provinceCode];
      const index = PREFECTURE_INDEX[provinceCode];
      if (special && index && index.list.length === 1 && typeof source.place === 'string' && place) {
        prefecture = index.list[0].name;
      }
    }
  } else if (!contextProvince && contextPref) {
    prefecture = contextPref;
  }
  // 坐标只认有限数值或非空数值字符串：空白串、数组、布尔经 Number() 会悄悄变成 0/1 写回存储
  const coordNumber = (value) => {
    if (typeof value === 'number') return isFinite(value) ? value : NaN;
    if (typeof value === 'string' && value.trim() !== '') {
      const n = Number(value.trim());
      return isFinite(n) ? n : NaN;
    }
    return NaN;
  };
  const lon = coordNumber(source.lon);
  const lat = coordNumber(source.lat);
  let keepCoords = isFinite(lon) && isFinite(lat);
  if (keepCoords) {
    if (contextProvince && provinceCode !== contextProvince) keepCoords = false;
    if (contextPref && prefecture !== contextPref) keepCoords = false;
    if (!provinceCode) keepCoords = false;
  }
  return {
    provinceCode: provinceCode || '',
    prefecture: prefecture || '',
    lon: keepCoords ? lon : null,
    lat: keepCoords ? lat : null
  };
}

// 首页地图城市光点：去过的地级市/州/盟中心点，按区域配色。
function visitedPrefectures(visits) {
  const seen = Object.create(null);
  const out = [];
  const list = visits || [];
  for (let i = 0; i < list.length; i++) {
    const pref = prefectureForVisit(list[i]);
    if (!pref) continue;
    const key = pref.code + '|' + pref.name;
    if (seen[key]) continue;
    const index = PREFECTURE_INDEX[pref.code];
    if (!index) continue;
    let entry = null;
    for (let j = 0; j < index.list.length; j++) {
      if (index.list[j].name === pref.name) {
        entry = index.list[j];
        break;
      }
    }
    if (!entry || entry.lon == null || entry.lat == null) continue;
    seen[key] = true;
    out.push({
      name: entry.name,
      lon: entry.lon,
      lat: entry.lat,
      code: pref.code,
      countryId: pref.code === 'TW' ? '158' : '156',
      countryZh: pref.code === 'TW' ? '中国台湾省' : '中国',
      color: regionOf(pref.code).color
    });
  }
  return out;
}

// 首页足迹航线：按旅行日期连接去过的地级市中心点，连续同城只保留一次。
// 异常日期（abcd、2025-02-30）与未标日期的旅程不按字符串字典序插到航线中间，固定排在最后。
function visitedRoute(visits) {
  const list = (visits || []).slice().sort((a, b) => {
    const da = validDate(a && a.date);
    const db = validDate(b && b.date);
    if (da !== db) {
      if (!da) return 1;
      if (!db) return -1;
      return da < db ? -1 : 1;
    }
    return (Number(a && a.createdAt) || 0) - (Number(b && b.createdAt) || 0);
  });
  const out = [];
  let lastKey = '';
  for (let i = 0; i < list.length; i++) {
    const pref = prefectureForVisit(list[i]);
    if (!pref) continue;
    const key = pref.code + '|' + pref.name;
    if (key === lastKey) continue;
    const index = PREFECTURE_INDEX[pref.code];
    if (!index) continue;
    let entry = null;
    for (let j = 0; j < index.list.length; j++) {
      if (index.list[j].name === pref.name) {
        entry = index.list[j];
        break;
      }
    }
    if (!entry || entry.lon == null || entry.lat == null) continue;
    lastKey = key;
    out.push({
      name: entry.name,
      lon: entry.lon,
      lat: entry.lat,
      code: pref.code,
      color: regionOf(pref.code).color,
      date: validDate(list[i] && list[i].date)
    });
  }
  return out;
}

function prefectureStats(visits) {
  const visited = Object.create(null);
  const list = visits || [];
  for (let i = 0; i < list.length; i++) {
    const pref = prefectureForVisit(list[i]);
    if (pref) visited[pref.code + '|' + pref.name] = true;
  }
  const byProvince = Object.create(null);
  let visitedCityCount = 0;
  for (const code of Object.keys(PREFECTURE_INDEX)) {
    const prefs = PREFECTURE_INDEX[code].list;
    let count = 0;
    for (let i = 0; i < prefs.length; i++) {
      if (visited[code + '|' + prefs[i].name]) count++;
    }
    byProvince[code] = { total: prefs.length, visited: count };
    visitedCityCount += count;
  }
  return { byProvince: byProvince, visitedCityCount: visitedCityCount, visited: visited };
}

// 地理区域配色：地图、省份卡、图例和城市弹层共用一套颜色
const REGIONS = [
  { id: 'north', name: '华北', color: '#F0523D', soft: '#FFE5DF', glow: 'rgba(240, 82, 61, 0.28)', codes: ['22', '28', '10', '24', '20'] },
  { id: 'northeast', name: '东北', color: '#3D6BFF', soft: '#E6ECFF', glow: 'rgba(61, 107, 255, 0.25)', codes: ['19', '05', '08'] },
  { id: 'east', name: '华东', color: '#0FAE9B', soft: '#DFF8F3', glow: 'rgba(15, 174, 155, 0.25)', codes: ['23', '04', '02', '01', '07', '03', '25'] },
  { id: 'central', name: '华中', color: '#E89B00', soft: '#FFF1D2', glow: 'rgba(232, 155, 0, 0.26)', codes: ['09', '12', '11'] },
  { id: 'south', name: '华南', color: '#E83E8C', soft: '#FFE3F0', glow: 'rgba(232, 62, 140, 0.25)', codes: ['30', '16', '31'] },
  { id: 'southwest', name: '西南', color: '#7C5CFC', soft: '#EDE7FF', glow: 'rgba(124, 92, 252, 0.25)', codes: ['33', '32', '18', '29', '14'] },
  { id: 'northwest', name: '西北', color: '#B07A1A', soft: '#F6EBD6', glow: 'rgba(176, 122, 26, 0.25)', codes: ['26', '15', '06', '21', '13'] },
  { id: 'special', name: '港澳台', color: '#F2749A', soft: '#FFE8EF', glow: 'rgba(242, 116, 154, 0.25)', codes: ['HK', 'MO', 'TW'] }
];

const REGION_BY_CODE = Object.create(null);
for (let i = 0; i < REGIONS.length; i++) {
  for (let j = 0; j < REGIONS[i].codes.length; j++) {
    REGION_BY_CODE[REGIONS[i].codes[j]] = REGIONS[i];
  }
}

function regionOf(code) {
  return REGION_BY_CODE[code] || REGIONS[0];
}

const cityByProvince = Object.create(null);
const cn = CITIES['156'] || [];
for (let i = 0; i < cn.length; i++) {
  const rec = cn[i];
  const code = PROVINCES.cityProvince[rec[2]];
  if (!code) continue;
  if (MUNICIPALITIES[code] && rec[2] !== MUNICIPALITIES[code]) continue;
  if (!cityByProvince[code]) cityByProvince[code] = [];
  cityByProvince[code].push({ name: rec[2], lon: rec[0], lat: rec[1] });
}

const SPECIAL_BY_CODE = Object.create(null);
for (let i = 0; i < SPECIALS.length; i++) SPECIAL_BY_CODE[SPECIALS[i].code] = SPECIALS[i];
const SPECIAL_BY_ALIAS = Object.create(null);
for (let i = 0; i < SPECIALS.length; i++) {
  const aliases = SPECIALS[i].aliases || [];
  for (let j = 0; j < aliases.length; j++) SPECIAL_BY_ALIAS[aliases[j]] = SPECIALS[i];
}

// 旧城市表（cn-cities）只认地级市简称，杭州市、恩施市、西湖区这类全名/区县名命中不了。
// 先把已能归到地级市的旅程换成地级市简称，让 buildStats 的城市点亮与 prefectureStats 口径一致。
function cityAdjustedVisits(visits) {
  const list = visits || [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const visit = list[i];
    if (!visit) {
      out.push(visit);
      continue;
    }
    const countryId = countryCode(visit.countryId);
    if (countryId && countryId !== '156' && countryId !== '158') {
      out.push(visit);
      continue;
    }
    const place = String(visit.place || '').trim();
    const pref = prefectureForVisit(visit);
    if (!pref || !pref.name || pref.name === place) {
      out.push(visit);
      continue;
    }
    // 改写后的地级市简称可能和另一个省同名（青海海南州 → 「海南」会被当成海南省），
    // 同时带上原省份编码，省份归属与城市光点都仍按原归属计算。
    out.push(Object.assign({}, visit, { place: pref.name, provinceCode: pref.code }));
  }
  return out;
}

function buildStats(visits) {
  const list = cityAdjustedVisits(visits);
  const provinceByPlace = Object.create(null);
  const placeProvinces = Object.create(null);
  const provinceByVisit = [];
  const prefectureByVisit = [];
  for (let i = 0; i < list.length; i++) {
    const place = String((list[i] && list[i].place) || '').trim();
    const province = provinceForVisit(list[i]);
    const code = province ? province.code : '';
    provinceByVisit.push(code);
    prefectureByVisit.push(prefectureForVisit(list[i]));
    if (!place || !code) continue;
    provinceByPlace[place] = code;
    if (!placeProvinces[place]) placeProvinces[place] = Object.create(null);
    placeProvinces[place][code] = true;
  }
  return provinceUtil.buildStats(list, {
    order: PROVINCES.order,
    names: PROVINCES.names,
    cityProvince: PROVINCES.cityProvince,
    citiesByProvince: cityByProvince,
    municipalities: MUNICIPALITIES,
    specials: SPECIALS,
    provinceByPlace: provinceByPlace,
    placeProvinces: placeProvinces,
    provinceByVisit: provinceByVisit,
    prefectureByVisit: prefectureByVisit
  });
}

// 把一条旅程归到省级行政区；港澳台作为特殊省份
function provinceForVisit(visit) {
  if (!visit) return null;
  const countryId = countryCode(visit.countryId);
  const place = String(visit.place || '').trim();
  if (countryId === '158') return SPECIAL_BY_CODE.TW;
  if (countryId && countryId !== '156') return null;
  const explicit = String(visit.provinceCode || '');
  let explicitProvince = null;
  if (explicit) {
    if (SPECIAL_BY_CODE[explicit]) {
      explicitProvince = SPECIAL_BY_CODE[explicit];
    } else if (own(PROVINCES.names, explicit)) {
      explicitProvince = {
        code: explicit,
        name: own(PROVINCES.names, explicit),
        countryId: countryId || '156',
        countryZh: '中国'
      };
    }
  }
  const storedPref = String(visit.prefecture || '').trim();
  const provinceNameCode = PROVINCE_CODE_BY_NAME[place];
  // 全名优先：甘南、兴安、双河等既是地级/直辖单位，也容易被同名区县误伤。
  const prefNameCode = PREFECTURE_NAME_PROVINCE[place];
  // 海南州与海南省同名：无明确省份时按省名理解；从海南州城市页添加时按已记录省份。
  // 地名本身是省份名/全称（海南、上海、浙江省）时以地名为准，不被编辑前的旧省份编码绑住，
  // 也不被旧地级市的区县别名抢先命中（天津「河北区」改成「河北」应归河北省）。
  if (explicitProvince && prefNameCode && provinceNameCode) {
    if (prefNameCode === explicitProvince.code) return explicitProvince;
  }
  if (provinceNameCode) {
    return {
      code: provinceNameCode,
      name: own(PROVINCES.names, provinceNameCode) || place,
      countryId: '156',
      countryZh: '中国'
    };
  }
  // 明确省码是港澳台时，本特别行政区内的城市/区县名优先于大陆同名区县别名（东区、大同区等）
  if (explicitProvince && SPECIAL_BY_CODE[explicitProvince.code] && specialPlaceMatch(explicitProvince.code, place)) {
    return explicitProvince;
  }
  if (explicitProvince && storedPref) {
    const explicitIndex = PREFECTURE_INDEX[explicitProvince.code];
    if (explicitIndex) {
      for (let i = 0; i < explicitIndex.list.length; i++) {
        const item = explicitIndex.list[i];
        if (item.name !== storedPref) continue;
        const aliases = prefectureAliases(item);
        if (aliases.indexOf(place) >= 0) return explicitProvince;
        break;
      }
    }
  }
  // 其余情况继续走地级市全称、区县别名与港澳台别名解析，最后才回退到旧的省份编码：
  // 编辑旅程把「杭州」改成「苏州市」「天河区」「湘西土家族苗族自治州」「台北市」时才能换到新省份。
  if (prefNameCode) {
    if (SPECIAL_BY_CODE[prefNameCode]) return SPECIAL_BY_CODE[prefNameCode];
    return {
      code: prefNameCode,
      name: own(PROVINCES.names, prefNameCode) || place,
      countryId: '156',
      countryZh: '中国'
    };
  }
  const aliasOwned = Object.prototype.hasOwnProperty.call(PREFECTURE_ALIAS_PROVINCE, place);
  const prefCode = PREFECTURE_ALIAS_PROVINCE[place];
  if (prefCode) {
    if (SPECIAL_BY_CODE[prefCode]) return SPECIAL_BY_CODE[prefCode];
    return {
      code: prefCode,
      name: own(PROVINCES.names, prefCode) || place,
      countryId: '156',
      countryZh: '中国'
    };
  }
  const prefMatch = aliasOwned ? null : prefectureForPlace(place);
  if (prefMatch) {
    if (SPECIAL_BY_CODE[prefMatch.code]) return SPECIAL_BY_CODE[prefMatch.code];
    return {
      code: prefMatch.code,
      name: own(PROVINCES.names, prefMatch.code) || place,
      countryId: '156',
      countryZh: '中国'
    };
  }
  const specialByAlias = SPECIAL_BY_ALIAS[place];
  if (specialByAlias) return specialByAlias;
  if (explicitProvince) return explicitProvince;
  // countryId 为空视为国内旧数据（与函数开头 guard 一致），只有明确的外国编码才停止解析
  if (countryId && countryId !== '156') return null;
  // 西湖、江北这类跨省同名区县简称在地级市别名表里已被标成歧义（值为 null），
  // 不能再靠旧的省市映射表猜一个省份（旧表把「西湖」记成了重庆）
  if (aliasOwned) return null;
  const code = own(PROVINCES.cityProvince, place);
  if (code) {
    return {
      code: code,
      name: own(PROVINCES.names, code) || place,
      countryId: '156',
      countryZh: '中国'
    };
  }
  return SPECIAL_BY_ALIAS[place] || null;
}

// 直辖市与特别行政区的展示名，避免“北京 · 北京”这类重复
const MUNICIPALITY_CODES = Object.assign(Object.create(null), { '22': true, '28': true, '23': true, '33': true });

function regionLabel(province, place, fallback) {
  if (!province) return fallback || '';
  if (province.name !== place) return province.name;
  if (province.code === 'HK') return '香港特别行政区';
  if (province.code === 'MO') return '澳门特别行政区';
  if (MUNICIPALITY_CODES[province.code]) return '中国 · 直辖市';
  return province.name;
}

// 年份提取：裸年份（筛选与分享参数）只认 1900–2100 的四位数字；
// 完整日期走 validDate 严格校验，"2025x-01-01"、"2024-02-30" 这类异常日期不能把年份带进统计。
function validYear(value) {
  const text = typeof value === 'number' ? String(value) : (typeof value === 'string' ? value : '');
  if (/^\d{4}$/.test(text)) {
    const n = parseInt(text, 10);
    return n >= 1900 && n <= 2100 ? text : '';
  }
  if (/^\d{4}-/.test(text)) {
    const date = validDate(text);
    return date ? date.slice(0, 4) : '';
  }
  return '';
}

// 严格校验完整旅行日期 "YYYY-MM-DD"（允许跟 ISO 时间）：年份 1900–2100、月份与当月天数合法，否则返回 ''。
function validDate(value) {
  if (typeof value !== 'string') return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(value);
  if (!match) return '';
  const year = validYear(match[1]);
  if (!year) return '';
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1) return '';
  const lastDay = new Date(Date.UTC(parseInt(year, 10), month, 0)).getUTCDate();
  if (day > lastDay) return '';
  return year + '-' + match[2] + '-' + match[3];
}

// 省级编码只认数据里真实存在的省码（PROVINCES.names 的两位数字与 HK/MO/TW），
// 分享/深链参数里的 99、ZZ 等未知编码与原型键一样按缺失处理，避免过期省码把书/海报过滤成空
function validProvinceCode(value) {
  const code = typeof value === 'string' ? value : '';
  if (!/^([A-Z]{2}|\d{2})$/.test(code)) return '';
  return own(PROVINCES.names, code) || SPECIAL_BY_CODE[code] ? code : '';
}

// 异常存储里省码/地级市可能是数值（如 33）：与 provinceForVisit 的 String(provinceCode || '') 口径一致转成字符串，
// 数值省码也带给城市页链接；0/NaN 与对象等脏值仍按空串处理
function codeText(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && isFinite(value) && value !== 0) return String(value);
  return '';
}

function visitYears(visits) {
  const seen = Object.create(null);
  const list = visits || [];
  for (let i = 0; i < list.length; i++) {
    const date = validDate(list[i] && list[i].date);
    const year = date ? date.slice(0, 4) : '';
    if (year) seen[year] = true;
  }
  return Object.keys(seen).sort().reverse();
}

function stampList(visits) {
  const map = Object.create(null);
  const list = visits || [];
  for (let i = 0; i < list.length; i++) {
    const p = provinceForVisit(list[i]);
    if (!p) continue;
    const date = validDate(list[i] && list[i].date);
    const year = date ? date.slice(0, 4) : '';
    if (!map[p.code]) map[p.code] = { code: p.code, name: p.name, year: year };
    else if (year > map[p.code].year) map[p.code].year = year;
  }
  const order = PROVINCES.order.concat(SPECIALS.map((s) => s.code));
  const out = [];
  for (let i = 0; i < order.length; i++) {
    if (map[order[i]]) out.push(map[order[i]]);
  }
  return out;
}

function unvisitedProvinces(stats) {
  const visited = Object.create(null);
  for (let i = 0; i < (stats.provinces || []).length; i++) {
    if (stats.provinces[i].visited || stats.provinces[i].touched) visited[stats.provinces[i].code] = true;
  }
  const order = PROVINCES.order.concat(SPECIALS.map((s) => s.code));
  const names = Object.assign(Object.create(null), PROVINCES.names);
  for (let i = 0; i < SPECIALS.length; i++) names[SPECIALS[i].code] = SPECIALS[i].name;
  const out = [];
  for (let i = 0; i < order.length; i++) {
    if (!visited[order[i]]) out.push({ code: order[i], name: names[order[i]] });
  }
  return out;
}

const SPECIAL_FULL_NAMES = { HK: '香港特别行政区', MO: '澳门特别行政区', TW: '台湾省' };

// 地区名与地点名相同（日本 · 日本）或只差行政后缀（浙江省 · 浙江、香港特别行政区 · 香港）时省略地区后缀；
// 全部旅程、日历当天行动表、首页那年今日与城市页标题共用这一口径
function sameRegionName(regionName, placeText) {
  const strip = (value) => String(value == null ? '' : value).trim()
    .replace(/(壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区|省|市)$/, '');
  const region = String(regionName == null ? '' : regionName).trim();
  const place = String(placeText == null ? '' : placeText).trim();
  if (!region || !place) return false;
  return region === place || strip(region) === strip(place);
}

// 地名本身就是省级名称（简称、全称或港澳台省级别名，如「北京」「北京市」「浙江省」「香港特别行政区」「台湾省」）：
// 旅程列表与首页回忆卡片不再在它后面重复拼接省份名，避免出现「北京市 · 北京」；台北、九龙这类下级地名仍照常带省份。
function isProvinceSelfPlace(province, place) {
  const code = province && province.code;
  const value = String(place || '').trim();
  if (!code || !value) return false;
  if (province.name === value) return true;
  if (PROVINCE_CODE_BY_NAME[value] === code) return true;
  if (SPECIAL_FULL_NAMES[code] === value) return true;
  const special = SPECIAL_BY_CODE[code];
  return !!(special && special.provinceAliases && special.provinceAliases.indexOf(value) >= 0);
}

// 全部旅程搜索：把一段旅程能命中的地名（原始地点、省份简称/全称、地级市全名与常用简称）展开成文本。
// 地点只记了区县（西湖区）时搜索「杭州」也能命中；记了自治州全名时「恩施」「恩施州」也能命中。
function searchPlaceText(visit) {
  const v = visit || {};
  const terms = [];
  const add = (value) => {
    // 只认字符串：异常存储里对象/数字字段不能变成 "[object Object]"/数字参与搜索
    if (typeof value !== 'string') return;
    const text = value.trim();
    if (text && terms.indexOf(text) < 0) terms.push(text);
  };
  add(v.place);
  const province = provinceForVisit(v);
  // 归不到省份的旧记录（如无省码的「灵隐寺 + 杭州」）没有可解析的地级市，保留已存字段供搜索；
  // 能归到省份时只用解析出的地级市（下方按 prefectureForVisit 追加其简称与全称），
  // 过期残留的已存地级市（苏州旅程残留「南京」）不再让搜索「南京」误中这段旅程
  if (!province) add(v.prefecture);
  if (province) {
    add(province.name);
    add(SPECIAL_FULL_NAMES[province.code] || PROVINCE_FULL_NAMES[province.code] || (province.name + '省'));
  }
  add(v.countryZh);
  // 境外旅程可能只有英文国家名：旅行统计榜单按 countryEn 显示国家名，点榜单行按该名字搜索必须能命中
  add(v.countryEn);
  const pref = prefectureForVisit(v);
  if (pref) {
    add(pref.name);
    // 数据里地级单位只存简称（杭州、恩施、锡林郭勒），正常保存的旅程也存简称，
    // 补上「杭州市」「恩施州」「阿里地区」「锡林郭勒盟」这类全称，搜全称才能命中。
    if (pref.code !== 'HK' && pref.code !== 'MO') {
      add(pref.name + '市');
      add(pref.name + '州');
      add(pref.name + '地区');
      add(pref.name + '盟');
    }
    const core = stripEthnic(pref.name.replace(/(自治州|地区|盟)$/, ''));
    if (core && core !== pref.name) add(core);
  }
  return terms.join(' ');
}

module.exports = {
  CHINA,
  countryCode,
  PROVINCE_TOTAL,
  REGIONS,
  regionOf,
  searchPlaceText,
  prefectureStats,
  prefectureForVisit,
  isProvinceOnlyPlace,
  isProvinceSelfPlace,
  sameRegionName,
  prefectureByName,
  prefectureForPlace,
  visitInPrefecture,
  resolveVisitAttribution,
  attributionContext,
  ETHNIC_SUFFIXES,
  stripEthnic,
  visitedPrefectures,
  visitedRoute,
  SPECIALS,
  buildStats,
  provinceForVisit,
  regionLabel,
  validYear,
  validDate,
  validProvinceCode,
  codeText,
  visitYears,
  stampList,
  unvisitedProvinces
};
