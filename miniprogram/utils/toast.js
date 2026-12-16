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

function success(title) {
  const text = String(title == null ? '' : title);
  return { title: text, icon: iconFor(text) };
}

module.exports = { SUCCESS_MAX_CHARS, iconFor, batchResult, success };
