// 翻页手账的纯数据构建：照片 → 封面/照片页/结束页。
const chinaUtil = require('./china');
const photoUtil = require('./photo');

function dateLabel(value) {
  return value ? String(value).replace(/-/g, '.') : '';
}

function dateRange(dates) {
  const list = (dates || []).map(chinaUtil.validDate).filter(Boolean).sort();
  if (!list.length) return '';
  return list[0] === list[list.length - 1]
    ? dateLabel(list[0])
    : dateLabel(list[0]) + ' — ' + dateLabel(list[list.length - 1]);
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m + ':' + String(s).padStart(2, '0');
}

function visitsInYear(visits, year) {
  const target = String(year || '');
  if (!/^\d{4}$/.test(target)) return [];
  return (visits || []).filter((visit) => chinaUtil.validDate(visit && visit.date).slice(0, 4) === target);
}

function visitsInMonth(visits, month) {
  const target = String(month || '');
  if (!/^\d{4}-\d{2}$/.test(target)) return [];
  return (visits || []).filter((visit) => chinaUtil.validDate(visit && visit.date).slice(0, 7) === target);
}

function buildPages(media, place, range, cover) {
  const list = media || [];
  const pages = [];
  if (!list.length) return { pages: pages, photoCount: 0, videoCount: 0, mediaText: '', dateRange: range || '' };
  let photoCount = 0;
  let videoCount = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i].type === 'video') videoCount++;
    else photoCount++;
  }
  // 书封与结束页只列实际存在的媒体类别（只有视频时不显示「0 张照片」）
  const mediaText = photoUtil.mediaCountText(photoCount, videoCount);
  let coverSrc = cover || '';
  for (let i = 0; i < list.length && !coverSrc; i++) {
    if (list[i].type !== 'video' && list[i].src) coverSrc = list[i].src;
  }
  for (let i = 0; i < list.length && !coverSrc; i++) {
    if (list[i].type === 'video' && list[i].thumb) coverSrc = list[i].thumb;
  }
  pages.push({
    type: 'cover',
    place: place || '旅行手账',
    count: list.length,
    photoCount: photoCount,
    videoCount: videoCount,
    mediaText: mediaText,
    dateRange: range || '',
    cover: coverSrc
  });
  for (let i = 0; i < list.length; i++) {
    const item = Object.assign({}, list[i]);
    item.type = item.type === 'video' ? 'video' : 'photo';
    item.index = i + 1;
    item.total = list.length;
    item.place = item.place || place || '旅行手账';
    pages.push(item);
  }
  pages.push({
    type: 'end',
    place: place || '旅行手账',
    count: list.length,
    photoCount: photoCount,
    videoCount: videoCount,
    mediaText: mediaText,
    dateRange: range || ''
  });
  return { pages: pages, photoCount: photoCount, videoCount: videoCount, mediaText: mediaText, dateRange: range || '' };
}

function thumbnailList(pages) {
  const list = [];
  for (let i = 0; i < (pages || []).length; i++) {
    const page = pages[i];
    if (page.type === 'cover') list.push({ pageIndex: i, type: 'cover', thumb: page.cover });
    else if (page.type === 'photo') list.push({ pageIndex: i, type: 'photo', thumb: page.thumb || page.src });
    else if (page.type === 'video') list.push({ pageIndex: i, type: 'video', thumb: page.thumb || '' });
  }
  return list;
}

module.exports = {
  dateLabel,
  dateRange,
  formatDuration,
  visitsInYear,
  visitsInMonth,
  buildPages,
  thumbnailList
};
