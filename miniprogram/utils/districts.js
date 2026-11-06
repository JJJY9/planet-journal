// 区县筛选的纯逻辑：支持全称和去掉“区/县/市/旗”的简称。
function baseDistrict(name) {
  return String(name || '').replace(/(自治县|自治旗|市|县|区|旗)$/, '');
}

function matchesDistrict(place, district) {
  const value = String(place || '').trim();
  const target = String(district || '').trim();
  if (!value || !target) return false;
  if (value === target) return true;
  return value === baseDistrict(target);
}

module.exports = { baseDistrict, matchesDistrict };
