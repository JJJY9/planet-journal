// 区县筛选的纯逻辑：支持全称和去掉“区/县/市/旗”及民族称谓的简称。
const { ETHNIC_SUFFIXES } = require('./china');

function baseDistrict(name) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  if (raw === '神农架林区') return '神农架';
  let value = raw.replace(/(自治县|自治旗|市|县|区|旗)$/, '');
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < ETHNIC_SUFFIXES.length; i++) {
      const suffix = ETHNIC_SUFFIXES[i];
      if (value.endsWith(suffix) && value.length > suffix.length) {
        value = value.slice(0, -suffix.length);
        changed = true;
        break;
      }
    }
  }
  return value;
}

function matchesDistrict(place, district) {
  const value = String(place || '').trim();
  const target = String(district || '').trim();
  if (!value || !target) return false;
  if (value === target) return true;
  return value === baseDistrict(target);
}

// 从旅程地点里找出对应区县；同名市/县只按全名匹配，裸地名不猜。
function visitedDistrictsFor(places, districts) {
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
      else if (matchesDistrict(value, target)) loose.push(target);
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
