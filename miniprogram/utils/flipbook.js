// 翻页手账的纯数据构建：照片 → 封面/照片页/结束页。
function dateLabel(value) {
  return value ? String(value).replace(/-/g, '.') : '';
}

function dateRange(dates) {
  const list = (dates || []).filter(Boolean).slice().sort();
  if (!list.length) return '';
  return list[0] === list[list.length - 1]
    ? dateLabel(list[0])
    : dateLabel(list[0]) + ' — ' + dateLabel(list[list.length - 1]);
}

function buildPages(photos, place, range) {
  const list = photos || [];
  const pages = [];
  if (!list.length) return { pages: pages, photoCount: 0, dateRange: range || '' };
  pages.push({
    type: 'cover',
    place: place || '旅行手账',
    count: list.length,
    dateRange: range || '',
    cover: list[0].src
  });
  for (let i = 0; i < list.length; i++) {
    pages.push({
      type: 'photo',
      src: list[i].src,
      place: list[i].place || place || '旅行手账',
      date: list[i].date || '',
      note: list[i].note || '',
      index: i + 1,
      total: list.length
    });
  }
  pages.push({
    type: 'end',
    place: place || '旅行手账',
    count: list.length,
    dateRange: range || ''
  });
  return { pages: pages, photoCount: list.length, dateRange: range || '' };
}

module.exports = {
  dateLabel,
  dateRange,
  buildPages
};
