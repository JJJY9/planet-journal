// 首页「那年今日」：找出与今天同月同日、往年的旅程
const chinaUtil = require('./china');

function pad(n) {
  return String(n).padStart(2, '0');
}

function mediaCount(visit) {
  const photos = visit && Array.isArray(visit.photos) ? visit.photos.length : 0;
  const videos = visit && Array.isArray(visit.videos) ? visit.videos.length : 0;
  return photos + videos;
}

function findOnThisDay(visits, now) {
  const date = now instanceof Date ? now : new Date();
  const year = date.getFullYear();
  const monthDay = pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  const list = Array.isArray(visits) ? visits : [];
  let best = null;
  for (let i = 0; i < list.length; i++) {
    const visit = list[i] || {};
    const text = chinaUtil.validDate(visit.date);
    if (!text || text.slice(5) !== monthDay) continue;
    const visitYear = parseInt(text.slice(0, 4), 10);
    if (!visitYear || visitYear >= year) continue;
    const media = mediaCount(visit);
    if (!best || visitYear > best.year || (visitYear === best.year && media > best.media)) {
      best = { visit: visit, year: visitYear, media: media };
    }
  }
  if (!best) return null;
  return {
    visit: best.visit,
    yearsAgo: year - best.year,
    dateText: chinaUtil.validDate(best.visit.date).replace(/-/g, '.'),
    mediaCount: best.media
  };
}

module.exports = {
  findOnThisDay
};
