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
    // 候选按当前城市的全部区县算，不跳过已访问的：先访问「伊宁市」再写「伊宁」时，
    // 「伊宁」仍同时对应伊宁市与伊宁县，不能因伊宁市已访问就只剩一个候选而误点亮伊宁县
    for (let j = 0; j < names.length; j++) {
      const target = String(names[j] || '').trim();
      if (!target) continue;
      if (value === target) exact = target;
      else if (matchesDistrict(value, target, cityName) && loose.indexOf(target) < 0) loose.push(target);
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

// 没有官方中心点的区县：用区县多边形的包围盒中心补一个点（取面积最大的环）。
// 新区/特区类功能区（如北戴河新区）只认同名边界，不借用同简称的行政区（北戴河区）边界。
function boundsCenter(fullName, bounds) {
  const target = String(fullName || '').trim();
  const name = baseDistrict(target);
  if (!name) return null;
  const exactOnly = /(新区|特区)$/.test(target);
  const list = Array.isArray(bounds) ? bounds : [];
  let best = null;
  let bestArea = -1;
  for (let d = 0; d < list.length; d++) {
    const region = list[d];
    if (!region) continue;
    if (exactOnly ? String(region.name || '').trim() !== target : baseDistrict(region.name) !== name) continue;
    const rings = region.rings || [];
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      if (!ring || ring.length < 6) continue;
      let mnx = 999;
      let mxx = -999;
      let mny = 999;
      let mxy = -999;
      for (let j = 0; j < ring.length; j += 2) {
        if (ring[j] < mnx) mnx = ring[j];
        if (ring[j] > mxx) mxx = ring[j];
        if (ring[j + 1] < mny) mny = ring[j + 1];
        if (ring[j + 1] > mxy) mxy = ring[j + 1];
      }
      const area = (mxx - mnx) * (mxy - mny);
      if (area > bestArea) {
        bestArea = area;
        best = [(mnx + mxx) / 2, (mny + mxy) / 2];
      }
    }
  }
  return best;
}

module.exports = { baseDistrict, matchesDistrict, visitedDistrictsFor, boundsCenter };
