// 区县筛选的纯逻辑：支持全称和去掉“区/县/市/旗”及民族称谓的简称。
const { stripEthnic } = require('./china');

function baseDistrict(name) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  if (raw === '神农架林区') return '神农架';
  // 浦东新区 / 滨海新区 / 六枝特区：简称去掉「新区」「特区」两个字；清新区这种三字区名仍只去一个「区」。
  if (/(新区|特区)$/.test(raw) && raw.length >= 4) return stripEthnic(raw.slice(0, -2));
  return stripEthnic(raw.replace(/(自治县|自治旗|市辖区|市|县|区|旗)$/, ''));
}

// cityName 为当前城市（地级市/州/盟）名称：地点就是城市本身（如「长沙」「大理」「喀什」）时
// 不能被下辖同名区县简称（长沙县、大理市、喀什市）误命中，只认区县全称。
function matchesDistrict(place, district, cityName) {
  const value = String(place || '').trim();
  const target = String(district || '').trim();
  if (!value || !target) return false;
  if (value === target) return true;
  const city = String(cityName || '').trim();
  if (city && value === city) return false;
  if (value === baseDistrict(target)) return true;
  // 地点写成「杭州市西湖区」「北京市朝阳区」这类带地市前缀的全称时按区县全称后缀匹配；
  // 前缀必须以市/州/地区/盟结尾，避免「海城区」被当成「城区」。
  if (value.length > target.length && value.endsWith(target) &&
      /(市|州|地区|盟)$/.test(value.slice(0, value.length - target.length))) {
    return true;
  }
  return false;
}

// 从旅程地点里找出对应区县；同名市/县只按全名匹配，裸地名不猜。
function visitedDistrictsFor(places, districts, cityName) {
  const out = [];
  const seen = {};
  const list = Array.isArray(places) ? places : [];
  const names = Array.isArray(districts) ? districts : [];
  for (let i = 0; i < list.length; i++) {
    const value = String(list[i] || '').trim();
    if (!value) continue;
    let exact = '';
    const loose = [];
    for (let j = 0; j < names.length; j++) {
      const target = String(names[j] || '').trim();
      if (!target || seen[target]) continue;
      if (value === target) exact = target;
      else if (matchesDistrict(value, target, cityName)) loose.push(target);
    }
    const targets = exact ? [exact] : (loose.length === 1 ? loose : []);
    for (let k = 0; k < targets.length; k++) {
      if (seen[targets[k]]) continue;
      seen[targets[k]] = true;
      out.push(targets[k]);
    }
  }
  return out;
}

module.exports = { baseDistrict, matchesDistrict, visitedDistrictsFor };
