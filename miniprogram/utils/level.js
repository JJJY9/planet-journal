// 旅行等级：按点亮国家数计算，护照与「我的」共用
function travelerLevel(countries) {
  const count = Number(countries) || 0;
  if (count >= 50) return '环球探索者 V';
  if (count >= 20) return '环球探索者 IV';
  if (count >= 10) return '环球探索者 III';
  if (count >= 5) return '环球探索者 II';
  return '环球探索者 I';
}

module.exports = { travelerLevel };
