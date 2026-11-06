// 翻页手账纸张主题：米白、牛皮、夜色。
const THEMES = ['paper', 'kraft', 'night'];
const LABELS = { paper: '米白', kraft: '牛皮', night: '夜色' };

function normalize(value) {
  return THEMES.indexOf(value) >= 0 ? value : 'paper';
}

function next(value) {
  const index = THEMES.indexOf(normalize(value));
  return THEMES[(index + 1) % THEMES.length];
}

function label(value) {
  return LABELS[normalize(value)];
}

module.exports = { THEMES, normalize, next, label };
