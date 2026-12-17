// 微信 showToast 带 success 图标时标题最多显示 7 个汉字，超出会被省略。
// 批量保存/删除的结果文案随数量变长，统一在这里生成：装不下就退回普通提示完整显示。
const SUCCESS_MAX_CHARS = 7;

function charLength(text) {
  return Array.from(String(text == null ? '' : text)).length;
}

function iconFor(title) {
  return charLength(title) <= SUCCESS_MAX_CHARS ? 'success' : 'none';
}

function batchResult(saved, failed, unit) {
  const ok = Math.max(0, Number(saved) || 0);
  const bad = Math.max(0, Number(failed) || 0);
  const suffix = unit || '';
  if (!ok) return { title: '没有保存成功', icon: 'none' };
  if (bad) return { title: '已保存' + ok + suffix + '，' + bad + suffix + '失败', icon: 'none' };
  const title = '已保存' + ok + suffix;
  return { title: title, icon: iconFor(title) };
}

// wx.showLoading 的标题单行展示，超过 7 个字会被截断。媒体保存进度按「保存3/12」生成，
// 数量超过两位数时改用百分比，保证任何数量下都完整可读。
function loadingTitle(current, total) {
  const all = Math.max(0, Math.floor(Number(total) || 0));
  if (!all) return '保存中';
  const cur = Math.min(all, Math.max(0, Math.floor(Number(current) || 0)));
  const text = '保存' + cur + '/' + all;
  if (charLength(text) <= SUCCESS_MAX_CHARS) return text;
  // 还没保存完时四舍五入可能到 100（如 199/200），封顶 99%，避免提前显示「保存100%」
  const pct = Math.min(100, Math.round((cur / all) * 100));
  return '保存' + (cur < all && pct >= 100 ? 99 : pct) + '%';
}

function success(title) {
  const text = String(title == null ? '' : title);
  return { title: text, icon: iconFor(text) };
}

module.exports = { SUCCESS_MAX_CHARS, iconFor, batchResult, loadingTitle, success };
