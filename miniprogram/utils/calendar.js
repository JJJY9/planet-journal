// 旅行日历：把旅程日期铺成年历，按天聚合
const chinaUtil = require('./china');
const photoUtil = require('./photo');

function pad(n) {
  return String(n).padStart(2, '0');
}

// 只认严格完整的日期；"2025x-01-01" 这类异常日期不能被收进年份选项却对不上日历格
function datedText(value) {
  return chinaUtil.validDate(value);
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function firstWeekday(year, month) {
  // 周一为 0，周日为 6
  const day = new Date(year, month - 1, 1).getDay();
  return (day + 6) % 7;
}

function collectByDate(visits, year) {
  const map = {};
  const list = Array.isArray(visits) ? visits : [];
  for (let i = 0; i < list.length; i++) {
    const visit = list[i] || {};
    const date = datedText(visit.date);
    if (!date || parseInt(date.slice(0, 4), 10) !== year) continue;
    if (!map[date]) map[date] = { journeys: 0, photos: 0, videos: 0, visits: [] };
    const bucket = map[date];
    bucket.journeys++;
    // 异常存储里 photos/videos 可能不是数组或混入脏条目：只计有效媒体元素
    bucket.photos += photoUtil.effectivePhotos(visit.photos).length;
    bucket.videos += photoUtil.effectiveVideos(visit.videos).length;
    bucket.visits.push(visit);
  }
  return map;
}

function levelOf(count) {
  if (!count) return 0;
  if (count >= 3) return 3;
  return count;
}

function buildYearCalendar(visits, year) {
  const y = parseInt(year, 10) || new Date().getFullYear();
  const byDate = collectByDate(visits, y);
  const months = [];
  let daysTraveled = 0;
  let journeyCount = 0;
  let photoCount = 0;
  let videoCount = 0;
  let maxCount = 0;

  for (let month = 1; month <= 12; month++) {
    const total = daysInMonth(y, month);
    const offset = firstWeekday(y, month);
    const cells = [];
    let monthPhotos = 0;
    let monthVideos = 0;
    for (let i = 0; i < offset; i++) {
      cells.push({ key: 'blank-' + month + '-' + i, day: 0 });
    }
    for (let day = 1; day <= total; day++) {
      const date = y + '-' + pad(month) + '-' + pad(day);
      const bucket = byDate[date];
      const count = bucket ? bucket.journeys : 0;
      if (bucket) {
        daysTraveled++;
        journeyCount += bucket.journeys;
        photoCount += bucket.photos;
        videoCount += bucket.videos;
        monthPhotos += bucket.photos;
        monthVideos += bucket.videos;
        if (count > maxCount) maxCount = count;
      }
      cells.push({
        key: date,
        day: day,
        date: date,
        count: count,
        photos: bucket ? bucket.photos : 0,
        videos: bucket ? bucket.videos : 0,
        level: levelOf(count)
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: 'tail-' + month + '-' + cells.length, day: 0 });
    }
    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) {
      weeks.push({
        key: month + '-' + weeks.length,
        days: cells.slice(i, i + 7)
      });
    }
    months.push({
      month: month,
      label: month + ' 月',
      weeks: weeks,
      photos: monthPhotos,
      videos: monthVideos,
      activeDays: cells.filter((cell) => cell.level > 0).length
    });
  }

  return {
    year: y,
    months: months,
    daysTraveled: daysTraveled,
    journeys: journeyCount,
    photos: photoCount,
    videos: videoCount,
    maxCount: maxCount
  };
}

function availableYears(visits) {
  const seen = {};
  const list = Array.isArray(visits) ? visits : [];
  for (let i = 0; i < list.length; i++) {
    const date = datedText(list[i] && list[i].date);
    const year = parseInt(date.slice(0, 4), 10);
    if (date && year >= 1900 && year <= 2100) seen[year] = true;
  }
  return Object.keys(seen)
    .map(Number)
    .sort((a, b) => b - a);
}

function visitsOnDate(visits, date) {
  const target = datedText(date);
  const list = Array.isArray(visits) ? visits : [];
  if (!target) return [];
  return list.filter((visit) => datedText(visit && visit.date) === target);
}

module.exports = {
  buildYearCalendar,
  availableYears,
  visitsOnDate,
  daysInMonth
};
