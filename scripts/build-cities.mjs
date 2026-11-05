// 生成每个国家的主要城市数据（GeoNames cities15000）+ 中文名 + 地标
// 数据来源：GeoNames cities15000（CC BY 4.0，https://www.geonames.org/）
// 准备：下载 https://download.geonames.org/export/dump/cities15000.zip 并解压到 .tmp/geonames/
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const OpenCC = require('opencc-js');
const iso = require('i18n-iso-countries');
const WORLD = require('../miniprogram/data/world.js');

const converter = OpenCC.Converter({ from: 't', to: 'cn' });
const worldIds = new Set(WORLD.map((c) => c.id));
const WORLD_BY_ID = {};
for (const c of WORLD) WORLD_BY_ID[c.id] = c;
const DEG = Math.PI / 180;

function countryAreaKm2(country) {
  if (!country || !country.p) return 0;
  let total = 0;
  for (const ring of country.p) {
    const n = ring.length / 2;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const lon1 = ring[2 * i] * DEG;
      const lat1 = ring[2 * i + 1] * DEG;
      const lon2 = ring[2 * j] * DEG;
      const lat2 = ring[2 * j + 1] * DEG;
      sum += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
    }
    total += Math.abs(sum) * 6371 * 6371 / 2;
  }
  return total;
}

function cityCountForArea(areaKm2) {
  if (!areaKm2 || areaKm2 < 1000) return 2;
  const n = Math.round(4 + 5.5 * Math.log10(areaKm2 / 10000));
  return Math.min(24, Math.max(2, n));
}

function norm(name) {
  return String(name)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

// [中文名, 地标名, 地标类型]
const CURATED = {
  'CN:beijing': ['北京', '故宫', 'palace'],
  'CN:shanghai': ['上海', '东方明珠', 'tower'],
  'CN:guangzhou': ['广州', '广州塔', 'tower'],
  'CN:shenzhen': ['深圳', '平安金融中心', 'skyscraper'],
  'CN:chengdu': ['成都', '天府熊猫塔', 'tower'],
  'CN:chongqing': ['重庆', '洪崖洞', 'pagoda'],
  'CN:hangzhou': ['杭州', '雷峰塔', 'pagoda'],
  'CN:wuhan': ['武汉', '黄鹤楼', 'pagoda'],
  'CN:xian': ['西安', '大雁塔', 'pagoda'],
  'CN:nanjing': ['南京', '中山陵', 'palace'],
  'CN:tianjin': ['天津', '天津之眼', 'tower'],
  'CN:suzhou': ['苏州', '东方之门', 'arch'],
  'CN:harbin': ['哈尔滨', '圣索菲亚大教堂', 'dome'],
  'CN:shenyang': ['沈阳', '沈阳故宫', 'palace'],
  'CN:dalian': ['大连', '大连贝壳博物馆', 'dome'],
  'CN:jinan': ['济南', '济南绿地普利中心', 'skyscraper'],
  'CN:weifang': ['潍坊', '世界风筝博物馆', 'modern'],
  'CN:hefei': ['合肥', '合肥大剧院', 'opera'],
  'CN:dongguan': ['东莞', '玉兰大剧院', 'opera'],
  'JP:tokyo': ['东京', '东京塔', 'tower'],
  'JP:osaka': ['大阪', '大阪城', 'castle'],
  'JP:kyoto': ['京都', '清水寺', 'pagoda'],
  'JP:yokohama': ['横滨', '港未来21', 'skyscraper'],
  'JP:nagoya': ['名古屋', '名古屋城', 'castle'],
  'JP:sapporo': ['札幌', '札幌电视塔', 'tower'],
  'JP:fukuoka': ['福冈', '福冈塔', 'tower'],
  'JP:kobe': ['神户', '神户港塔', 'tower'],
  'JP:hiroshima': ['广岛', '原爆圆顶馆', 'dome'],
  'JP:sendai': ['仙台', '仙台城', 'castle'],
  'JP:kitakyushu': ['北九州', '小仓城', 'castle'],
  'JP:niigata': ['新潟', '万代桥', 'bridge'],
  'FR:paris': ['巴黎', '埃菲尔铁塔', 'tower'],
  'FR:marseille': ['马赛', '马赛圣母院', 'dome'],
  'FR:lyon': ['里昂', '富维耶圣母院', 'dome'],
  'FR:toulouse': ['图卢兹', '圣塞尔南教堂', 'dome'],
  'FR:nice': ['尼斯', '马塞纳广场', 'generic'],
  'FR:bordeaux': ['波尔多', '圣安德烈大教堂', 'dome'],
  'FR:nantes': ['南特', '南特城堡', 'castle'],
  'FR:lille': ['里尔', '里尔老证券交易所', 'palace'],
  'FR:montpellier': ['蒙彼利埃', '喜剧广场', 'generic'],
  'FR:strasbourg': ['斯特拉斯堡', '斯特拉斯堡大教堂', 'dome'],
  'FR:rennes': ['雷恩', '雷恩大教堂', 'dome'],
  'FR:reims': ['兰斯', '兰斯大教堂', 'dome'],
  'IT:rome': ['罗马', '斗兽场', 'colosseum'],
  'IT:milan': ['米兰', '米兰大教堂', 'dome'],
  'IT:venice': ['威尼斯', '圣马可大教堂', 'dome'],
  'IT:florence': ['佛罗伦萨', '圣母百花大教堂', 'dome'],
  'IT:pisa': ['比萨', '比萨斜塔', 'tower'],
  'IT:naples': ['那不勒斯', '新堡', 'castle'],
  'IT:turin': ['都灵', '安托内利尖塔', 'tower'],
  'IT:bologna': ['博洛尼亚', '博洛尼亚双塔', 'tower'],
  'IS:reykjavik': ['雷克雅未克', '哈尔格林姆教堂', 'dome'],
  'IS:akureyri': ['阿克雷里', '阿克雷里教堂', 'dome'],
  'AU:sydney': ['悉尼', '悉尼歌剧院', 'opera'],
  'AU:melbourne': ['墨尔本', '弗林德斯街车站', 'clocktower'],
  'AU:brisbane': ['布里斯班', '布里斯班市政厅', 'clocktower'],
  'AU:perth': ['珀斯', '天鹅钟塔', 'tower'],
  'AU:adelaide': ['阿德莱德', '圣彼得大教堂', 'dome'],
  'AU:canberra': ['堪培拉', '澳大利亚国会大厦', 'dome'],
  'AU:goldcoast': ['黄金海岸', 'Q1大厦', 'skyscraper'],
  'AU:newcastle': ['纽卡斯尔', '纽卡斯尔灯塔', 'tower'],
  'AU:sunshinecoast': ['阳光海岸', '阳光海岸海滩', 'generic'],
  'AU:centralcoast': ['中央海岸', '中央海岸灯塔', 'tower'],
  'US:newyorkcity': ['纽约', '自由女神像', 'statue'],
  'US:washington': ['华盛顿', '美国国会大厦', 'dome'],
  'US:losangeles': ['洛杉矶', '洛杉矶市政厅', 'tower'],
  'US:sanfrancisco': ['旧金山', '金门大桥', 'bridge'],
  'US:chicago': ['芝加哥', '威利斯大厦', 'skyscraper'],
  'US:seattle': ['西雅图', '太空针塔', 'tower'],
  'US:boston': ['波士顿', '老北教堂', 'tower'],
  'US:lasvegas': ['拉斯维加斯', '欢迎招牌', 'sign'],
  'US:miami': ['迈阿密', '自由塔', 'tower'],
  'US:houston': ['休斯敦', '休斯敦市政厅', 'dome'],
  'GB:london': ['伦敦', '大本钟', 'clocktower'],
  'GB:edinburgh': ['爱丁堡', '爱丁堡城堡', 'castle'],
  'GB:manchester': ['曼彻斯特', '曼彻斯特市政厅', 'clocktower'],
  'GB:liverpool': ['利物浦', '利物浦大教堂', 'dome'],
  'GB:glasgow': ['格拉斯哥', '格拉斯哥大教堂', 'dome'],
  'GB:oxford': ['牛津', '基督堂学院', 'palace'],
  'GB:cambridge': ['剑桥', '国王学院', 'palace'],
  'GB:birmingham': ['伯明翰', '伯明翰市政厅', 'dome'],
  'ES:madrid': ['马德里', '马德里王宫', 'palace'],
  'ES:barcelona': ['巴塞罗那', '圣家堂', 'dome'],
  'ES:seville': ['塞维利亚', '吉拉尔达塔', 'tower'],
  'ES:granada': ['格拉纳达', '阿尔罕布拉宫', 'palace'],
  'ES:valencia': ['瓦伦西亚', '艺术科学城', 'opera'],
  'ES:bilbao': ['毕尔巴鄂', '古根海姆博物馆', 'modern'],
  'ES:malaga': ['马拉加', '马拉加主教座堂', 'dome'],
  'ES:zaragoza': ['萨拉戈萨', '皮拉尔圣母圣殿', 'dome'],
  'TH:bangkok': ['曼谷', '大皇宫', 'palace'],
  'TH:chiangmai': ['清迈', '双龙寺', 'pagoda'],
  'TH:phuket': ['普吉', '普吉大佛', 'statue'],
  'TH:pattaya': ['芭提雅', '真理寺', 'pagoda'],
  'TH:ayutthaya': ['大城', '玛哈泰寺', 'pagoda'],
  'TH:sukhothai': ['素可泰', '素可泰历史公园', 'pagoda'],
  'TH:chiangrai': ['清莱', '白庙', 'pagoda'],
  'TH:hatyai': ['合艾', '合艾市政厅', 'clocktower'],
  'DE:berlin': ['柏林', '勃兰登堡门', 'arch'],
  'DE:munich': ['慕尼黑', '玛利亚广场', 'clocktower'],
  'NL:amsterdam': ['阿姆斯特丹', '国立博物馆', 'palace'],
  'BE:brussels': ['布鲁塞尔', '原子塔', 'tower'],
  'AT:vienna': ['维也纳', '美泉宫', 'palace'],
  'CZ:prague': ['布拉格', '查理大桥', 'bridge'],
  'HU:budapest': ['布达佩斯', '匈牙利国会大厦', 'dome'],
  'RU:moscow': ['莫斯科', '圣瓦西里大教堂', 'dome'],
  'RU:saintpetersburg': ['圣彼得堡', '冬宫', 'palace'],
  'TR:istanbul': ['伊斯坦布尔', '圣索菲亚大教堂', 'dome'],
  'AE:dubai': ['迪拜', '哈利法塔', 'skyscraper'],
  'SG:singapore': ['新加坡', '滨海湾金沙', 'modern'],
  'KR:seoul': ['首尔', '景福宫', 'palace'],
  'IN:newdelhi': ['新德里', '印度门', 'arch'],
  'IN:mumbai': ['孟买', '印度门', 'arch'],
  'EG:cairo': ['开罗', '吉萨金字塔', 'pyramid'],
  'BR:riodejaneiro': ['里约热内卢', '基督像', 'statue'],
  'AR:buenosaires': ['布宜诺斯艾利斯', '方尖碑', 'obelisk'],
  'MX:mexicocity': ['墨西哥城', '天使独立纪念碑', 'obelisk'],
  'CA:toronto': ['多伦多', 'CN塔', 'tower'],
  'CA:vancouver': ['温哥华', '加拿大广场', 'opera'],
  'NZ:auckland': ['奥克兰', '天空塔', 'tower'],
  'NZ:wellington': ['惠灵顿', '蜂巢国会大厦', 'dome'],
  'ZA:capetown': ['开普敦', '好望堡', 'castle'],
  'KE:nairobi': ['内罗毕', '肯雅塔国际会议中心', 'tower'],
  'MA:casablanca': ['卡萨布兰卡', '哈桑二世清真寺', 'dome'],
  'GR:athens': ['雅典', '帕特农神庙', 'temple'],
  'PT:lisbon': ['里斯本', '贝伦塔', 'tower'],
  'PT:porto': ['波尔图', '路易一世大桥', 'bridge'],
  'DK:copenhagen': ['哥本哈根', '小美人鱼雕像', 'statue'],
  'SE:stockholm': ['斯德哥尔摩', '斯德哥尔摩市政厅', 'tower'],
  'NO:oslo': ['奥斯陆', '奥斯陆歌剧院', 'opera'],
  'FI:helsinki': ['赫尔辛基', '赫尔辛基大教堂', 'dome'],
  'CH:zurich': ['苏黎世', '苏黎世大教堂', 'dome'],
  'CH:geneva': ['日内瓦', '大喷泉', 'generic'],
  'CH:lucerne': ['卢塞恩', '卡佩尔廊桥', 'bridge'],
  'CH:sanktgallen': ['圣加仑', '圣加仑修道院', 'dome'],
  'PL:warsaw': ['华沙', '文化科学宫', 'skyscraper'],
  'RO:bucharest': ['布加勒斯特', '议会宫', 'palace'],
  'BG:sofia': ['索菲亚', '亚历山大·涅夫斯基大教堂', 'dome'],
  'UA:kyiv': ['基辅', '圣索菲亚大教堂', 'dome'],
  'EE:tallinn': ['塔林', '亚历山大·涅夫斯基主教座堂', 'dome'],
  'IE:dublin': ['都柏林', '都柏林城堡', 'castle'],
  'GB:belfast': ['贝尔法斯特', '贝尔法斯特市政厅', 'clocktower'],
  'CA:ottawa': ['渥太华', '国会山', 'dome'],
  'CA:montreal': ['蒙特利尔', '圣母圣殿', 'dome'],
  'CA:quebeccity': ['魁北克城', '芳堤娜城堡', 'castle'],
  'CA:calgary': ['卡尔加里', '卡尔加里塔', 'tower'],
  'US:philadelphia': ['费城', '独立厅', 'palace'],
  'US:phoenix': ['凤凰城', '亚利桑那州议会大厦', 'dome'],
  'US:denver': ['丹佛', '科罗拉多州议会大厦', 'dome'],
  'US:dallas': ['达拉斯', '重逢塔', 'tower'],
  'US:austin': ['奥斯汀', '德克萨斯州议会大厦', 'dome'],
  'US:sandiego': ['圣迭戈', '巴尔博亚公园', 'generic'],
  'US:honolulu': ['檀香山', '伊奥拉尼王宫', 'palace']
};

const TYPE_POOL = ['tower', 'dome', 'skyscraper', 'pagoda', 'palace', 'castle', 'arch', 'bridge'];

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickGenericType(name) {
  return TYPE_POOL[hashString(name) % TYPE_POOL.length];
}

function pickZhName(alt, fallback) {
  const tokens = String(alt || '')
    .split(',')
    .filter((t) => /^[一-鿿·]+$/.test(t));
  const simp = [];
  for (const t of tokens) {
    const converted = converter(t);
    if (/^[一-鿿·]+$/.test(converted)) simp.push(converted);
  }
  const stripped = [];
  for (const t of simp) {
    const s = t.replace(/[市省区县都]$/, '');
    if (s.length >= 2 && s.length <= 6) stripped.push(s);
  }
  const pool = [...new Set(stripped.length ? stripped : simp)];
  pool.sort((a, b) => a.length - b.length);
  return pool[0] || fallback;
}

const text = fs.readFileSync('.tmp/geonames/cities15000.txt', 'utf8');
const byCountry = {};
for (const line of text.split('\n')) {
  const c = line.split('\t');
  if (c.length < 19) continue;
  if (c[6] !== 'P') continue;
  const cc = c[8];
  if (!cc || cc.length !== 2) continue;
  const pop = Number(c[14]) || 0;
  const city = {
    name: c[1],
    alt: c[3],
    lat: Number(c[4]),
    lon: Number(c[5]),
    code: c[7],
    cc,
    pop
  };
  (byCountry[cc] || (byCountry[cc] = [])).push(city);
}

const out = {};
const usedCurated = new Set();
let totalCities = 0;
let withLandmark = 0;
let withZh = 0;

for (const cc of Object.keys(byCountry)) {
  const numeric = iso.alpha2ToNumeric(cc);
  if (!numeric) continue;
  const countryId = String(numeric).padStart(3, '0');
  if (!worldIds.has(countryId)) continue;

  const areaKm2 = countryAreaKm2(WORLD_BY_ID[countryId]);
  const targetCount = cityCountForArea(areaKm2);

  const list = byCountry[cc];
  list.sort((a, b) => b.pop - a.pop);
  const capital = list.find((c) => c.code === 'PPLC');
  const curatedCities = list
    .filter((c) => CURATED[`${cc}:${norm(c.name)}`])
    .sort((a, b) => b.pop - a.pop);

  function nearSelected(city, threshold) {
    return selected.some((s) => {
      const dLat = Math.abs(s.lat - city.lat);
      const dLon = Math.abs(s.lon - city.lon) * Math.cos((city.lat || 0) * Math.PI / 180);
      return dLat < threshold && dLon < threshold;
    });
  }

  const selected = [];
  if (capital) selected.push(capital);
  for (const city of curatedCities) {
    if (selected.length >= targetCount) break;
    if (!selected.includes(city) && !nearSelected(city, 0.2)) selected.push(city);
  }
  for (const city of list) {
    if (selected.length >= targetCount) break;
    if (selected.includes(city)) continue;
    if (nearSelected(city, 0.35)) continue;
    selected.push(city);
  }

  const entries = [];
  for (const city of selected) {
    const curated = CURATED[`${cc}:${norm(city.name)}`];
    if (curated) usedCurated.add(`${cc}:${norm(city.name)}`);
    const zh = curated ? curated[0] : pickZhName(city.alt, city.name);
    const lm = curated
      ? { z: curated[1], t: curated[2] }
      : { t: pickGenericType(city.name) };
    entries.push({
      n: city.name,
      z: zh,
      lon: Math.round(city.lon * 1000) / 1000,
      lat: Math.round(city.lat * 1000) / 1000,
      pop: city.pop,
      cap: city.code === 'PPLC' ? 1 : 0,
      lm
    });
  }
  const unique = [];
  const byZh = {};
  for (const e of entries) {
    const prev = byZh[e.z];
    if (prev) {
      if (e.pop > prev.pop) {
        prev.n = e.n;
        prev.lon = e.lon;
        prev.lat = e.lat;
        prev.pop = e.pop;
        prev.cap = e.cap;
        prev.lm = e.lm;
      }
      continue;
    }
    byZh[e.z] = e;
    unique.push(e);
  }
  out[countryId] = unique;
}

for (const id of Object.keys(out)) {
  for (const e of out[id]) {
    totalCities++;
    if (e.lm && e.lm.z) withLandmark++;
    if (e.z && e.z !== e.n) withZh++;
  }
}

const missing = Object.keys(CURATED).filter((k) => !usedCurated.has(k));
const js = 'module.exports=' + JSON.stringify(out) + ';';
fs.writeFileSync(new URL('../miniprogram/data/cities.js', import.meta.url), js);
console.log('countries:', Object.keys(out).length);
console.log('cities:', totalCities, '| curated landmarks:', withLandmark, '| zh names:', withZh);
console.log('size KB:', Math.round(js.length / 1024));
console.log('unused curated keys (check naming):', missing.length ? missing.join(', ') : 'none');
for (const id of ['156', '392', '840', 'ru', '250', '352', '702']) {
  const key = id === 'ru' ? '643' : id;
  if (out[key]) console.log('count ' + key + ':', out[key].length);
}
console.log('sample 156:', JSON.stringify(out['156'].slice(0, 4)));
console.log('sample 392:', JSON.stringify(out['392'].slice(0, 3)));
