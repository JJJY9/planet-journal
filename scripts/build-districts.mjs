// 生成城市 → 区县数据，来源 modood/Administrative-divisions-of-China（WTFPL）。
// 用法：node scripts/build-districts.mjs [本地 pca-code.json 路径]
// 输出 miniprogram/data/cn-districts.js，按省级 code 分组，避免同名城市冲突。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'miniprogram', 'data', 'cn-districts.js');
const SOURCE_URL = 'https://raw.githubusercontent.com/modood/Administrative-divisions-of-China/master/dist/pca-code.json';
const provinces = require(path.join(ROOT, 'miniprogram', 'data', 'cn-provinces.js'));

const namesByCode = {};
for (const city of Object.keys(provinces.cityProvince)) {
  const code = provinces.cityProvince[city];
  if (!namesByCode[code]) namesByCode[code] = [];
  namesByCode[code].push(city);
}

function provinceCodeOf(name) {
  for (const code of provinces.order) {
    if (String(name || '').startsWith(provinces.names[code])) return code;
  }
  return null;
}

const SPECIAL = {
  HK: {
    香港: ['中西区', '湾仔区', '东区', '南区', '油尖旺区', '深水埗区', '九龙城区', '黄大仙区', '观塘区', '荃湾区', '屯门区', '元朗区', '北区', '大埔区', '沙田区', '西贡区', '离岛区']
  },
  MO: {
    澳门: ['花地玛堂区', '圣安多尼堂区', '大堂区', '望德堂区', '风顺堂区', '嘉模堂区', '圣方济各堂区', '路氹城']
  },
  TW: {
    台北: ['中正区', '大同区', '中山区', '松山区', '大安区', '万华区', '信义区', '士林区', '北投区', '内湖区', '南港区', '文山区'],
    新北: ['板桥区', '三重区', '中和区', '永和区', '新庄区', '新店区', '土城区', '淡水区', '汐止区', '树林区', '芦洲区', '三峡区', '莺歌区', '泰山区', '五股区', '瑞芳区', '深坑区', '石碇区', '坪林区', '三芝区', '石门区', '八里区', '平溪区', '双溪区', '贡寮区', '金山区', '万里区', '乌来区', '林口区'],
    桃园: ['桃园区', '中坜区', '大溪区', '杨梅区', '芦竹区', '大园区', '龟山区', '八德区', '龙潭区', '平镇区', '新屋区', '观音区', '复兴区'],
    台中: ['中区', '东区', '南区', '西区', '北区', '北屯区', '西屯区', '南屯区', '太平区', '大里区', '雾峰区', '乌日区', '丰原区', '后里区', '石冈区', '东势区', '和平区', '新社区', '潭子区', '大雅区', '神冈区', '大肚区', '沙鹿区', '龙井区', '梧栖区', '清水区', '大甲区', '外埔区', '大安区'],
    台南: ['中西区', '东区', '南区', '北区', '安平区', '安南区', '永康区', '归仁区', '新化区', '左镇区', '玉井区', '楠西区', '南化区', '仁德区', '关庙区', '龙崎区', '官田区', '麻豆区', '佳里区', '西港区', '七股区', '将军区', '学甲区', '北门区', '新营区', '后壁区', '白河区', '东山区', '六甲区', '下营区', '柳营区', '盐水区', '善化区', '大内区', '山上区', '新市区', '安定区'],
    高雄: ['新兴区', '前金区', '苓雅区', '盐埕区', '鼓山区', '旗津区', '前镇区', '三民区', '楠梓区', '小港区', '左营区', '仁武区', '大社区', '冈山区', '路竹区', '阿莲区', '田寮区', '燕巢区', '桥头区', '梓官区', '弥陀区', '永安区', '湖内区', '凤山区', '大寮区', '林园区', '鸟松区', '大树区', '旗山区', '美浓区', '六龟区', '内门区', '杉林区', '甲仙区', '桃源区', '那玛夏区', '茂林区', '茄萣区'],
    基隆: ['仁爱区', '信义区', '中正区', '中山区', '安乐区', '暖暖区', '七堵区'],
    新竹: ['东区', '北区', '香山区'],
    嘉义: ['东区', '西区']
  }
};

async function load() {
  const arg = process.argv[2];
  if (arg) return JSON.parse(fs.readFileSync(path.resolve(process.cwd(), arg), 'utf8'));
  const res = await fetch(SOURCE_URL);
  if (!res.ok) throw new Error('区划数据下载失败 ' + res.status);
  return res.json();
}

const pca = await load();
const out = {};
let cityCount = 0;
let districtCount = 0;
for (const province of pca) {
  const pcode = provinceCodeOf(province.name);
  if (!pcode) continue;
  out[pcode] = out[pcode] || {};
  const ourNames = namesByCode[pcode] || [];
  for (const city of province.children || []) {
    const kids = (city.children || []).map((x) => x.name).filter(Boolean);
    if (!kids.length) continue;
    let cityName = null;
    if (city.name === '市辖区' || city.name === '县') {
      cityName = provinces.names[pcode];
    } else if (city.name === '省直辖县级行政区划' || city.name === '自治区直辖县级行政区划') {
      continue;
    } else {
      const base = city.name.replace(/市$/, '');
      if (ourNames.indexOf(base) >= 0) cityName = base;
      else {
        let best = '';
        for (const name of ourNames) {
          if (base.indexOf(name) === 0 && name.length > best.length) best = name;
        }
        if (best) cityName = best;
      }
    }
    if (!cityName) continue;
    const key = out[pcode][cityName] || [];
    for (const district of kids) {
      if (key.indexOf(district) < 0) key.push(district);
    }
    out[pcode][cityName] = key;
    cityCount++;
    districtCount += kids.length;
  }
}
for (const code of Object.keys(SPECIAL)) {
  out[code] = out[code] || {};
  for (const city of Object.keys(SPECIAL[code])) {
    out[code][city] = SPECIAL[code][city];
    cityCount++;
    districtCount += SPECIAL[code][city].length;
  }
}

const text = '// 城市 → 区县数据（modood/Administrative-divisions-of-China，WTFPL）。\n' +
  '// 由 scripts/build-districts.mjs 生成；台湾/香港/澳门为手工补充。\n' +
  'module.exports = ' + JSON.stringify(out) + ';\n';
fs.writeFileSync(OUT, text);
console.log('cities', cityCount, 'districts', districtCount, 'bytes', Buffer.byteLength(text), 'KB', (Buffer.byteLength(text) / 1024).toFixed(1));
console.log('provinces', Object.keys(out).length);
