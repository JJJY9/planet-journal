// 旅行等级：按点亮省份数计算，护照与「我的」共用
function travelerLevel(provinces) {
  const count = Number(provinces) || 0;
  if (count >= 26) return '中国探索者 V';
  if (count >= 16) return '中国探索者 IV';
  if (count >= 8) return '中国探索者 III';
  if (count >= 3) return '中国探索者 II';
  return '中国探索者 I';
}

module.exports = { travelerLevel };
