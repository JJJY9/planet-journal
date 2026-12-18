// 旅行统计：纯函数，页面只负责渲染
const photoUtil = require('./photo');
function yearOf(date) {
  const year = parseInt(date.slice(0, 4), 10);
  return year >= 1900 && year <= 2100 ? year : 0;
}

function monthOf(date) {
  const month = parseInt(date.slice(5, 7), 10);
  return month >= 1 && month <= 12 ? month : 0;
}

function displayDate(date) {
  return date ? date.replace(/-/g, '.') : '';
}

// 异常存储里地点/国家名称可能是对象或数字：只认字符串，统计榜与年份汇总不出现 [object Object]
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

// 境外国家名的可信度：中文名 > 英文名 > 未知国家。同一国家先遇到缺名的旅程时先生成条目，
// 后续带更好名字的旅程按 rank 升级榜单名，不会固定成「未知国家」
function foreignNameInfo(visit) {
  const zh = textOf(visit.countryZh).trim();
  if (zh) return { name: zh, rank: 2 };
  const en = textOf(visit.countryEn).trim();
  if (en) return { name: en, rank: 1 };
  return { name: '未知国家', rank: 0 };
}

function idText(value) {
  // 数值 0/NaN 与 '0' 不是合法国家编码：留空串，按国内口径处理，与 store.countryKey 一致
  return chinaUtil.countryCode(value);
}

function daysBetween(first, last) {
  if (!first || !last) return 0;
  const a = new Date(first + 'T00:00:00').getTime();
  const b = new Date(last + 'T00:00:00').getTime();
  if (!isFinite(a) || !isFinite(b) || b < a) return 0;
  return Math.round((b - a) / 86400000) + 1;
}

function longestStreak(years) {
  const sorted = years.slice().sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = null;
  for (let i = 0; i < sorted.length; i++) {
    run = prev != null && sorted[i] === prev + 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = sorted[i];
  }
  return best;
}

function topEntries(map, max) {
  const list = Object.keys(map).map((key) => map[key]);
  list.sort((a, b) => b.journeys - a.journeys || b.photos - a.photos || b.count - a.count);
  return list.slice(0, max).map((entry, index) => {
    const item = {
      rank: index + 1,
      name: entry.name,
      journeys: entry.journeys,
      photos: entry.photos,
      videos: entry.videos,
      // 榜单行与读屏标签只列实际存在的媒体类别：纯视频或没有媒体的地方不再显示「0 张照片」
      mediaText: photoUtil.mediaCountText(entry.photos, entry.videos),
      percent: 0,
      // 榜单行可点击跳转：kind 决定去向（province → 省份页、city → 城市页、country → 旅程搜索）
      kind: entry.kind || '',
      code: entry.code || ''
    };
    // 只把跳转需要的字段带到页面，境外国家名里不含可定位编码
    const navFields = ['countryId', 'countryZh', 'place', 'provinceCode', 'prefecture', 'lon', 'lat'];
    for (let i = 0; i < navFields.length; i++) {
      if (entry[navFields[i]] !== undefined) item[navFields[i]] = entry[navFields[i]];
    }
    return item;
  });
}

// 地级市榜单跳转城市页时带上地级市坐标：入口数据缺坐标或坐标非有限数值时不带
function finiteCoord(value) {
  return typeof value === 'number' && isFinite(value) ? value : null;
}

const chinaUtil = require('./china');

function buildInsights(visits) {
  const list = Array.isArray(visits) ? visits : [];
  const countries = Object.create(null);
  const cities = Object.create(null);
  const yearMap = Object.create(null);
  const allMonths = new Array(12).fill(0);
  let photos = 0;
  let videos = 0;
  let firstDate = '';
  let lastDate = '';

  for (let i = 0; i < list.length; i++) {
    const visit = list[i] || {};
    const date = chinaUtil.validDate(visit.date);
    const year = yearOf(date);
    const month = monthOf(date);
    // 异常存储里 photos/videos 可能不是数组或混入脏条目：只计有效媒体元素，避免统计出现 NaN 或虚增
    const photoCount = photoUtil.effectivePhotos(visit.photos).length;
    const videoCount = photoUtil.effectiveVideos(visit.videos).length;
    const province = chinaUtil.provinceForVisit(visit);
    const prefecture = chinaUtil.prefectureForVisit(visit);
    const countryId = idText(visit.countryId);

    photos += photoCount;
    videos += videoCount;
    if (date) {
      if (!firstDate || date < firstDate) firstDate = date;
      if (!lastDate || date > lastDate) lastDate = date;
    }
    if (province) {
      // 国内省份与境外国家分开命名空间：境外国家编码（异常备份里的两位数字等）可能与省份编码相同，
      // 不加前缀时同名键会把一个省份和一个国家合并成一项、年份国家数也会少算
      const countryKey = 'P:' + province.code;
      const countryName = province.name;
      if (!countries[countryKey]) {
        countries[countryKey] = { name: countryName, journeys: 0, photos: 0, videos: 0, count: 0, kind: 'province', code: province.code };
      }
      countries[countryKey].journeys++;
      countries[countryKey].count++;
      countries[countryKey].photos += photoCount;
      countries[countryKey].videos += videoCount;

      // 只填了省名（浙江、海南、台湾）的旅程归属不到地级市，只计入省份，不算城市
      if (prefecture) {
        const cityKey = countryKey + '|' + prefecture.name;
        if (!cities[cityKey]) {
          const prefEntry = chinaUtil.prefectureByName(province.code, prefecture.name);
          const lon = prefEntry ? finiteCoord(prefEntry.lon) : null;
          const lat = prefEntry ? finiteCoord(prefEntry.lat) : null;
          cities[cityKey] = {
            name: prefecture.name, journeys: 0, photos: 0, videos: 0, count: 0,
            kind: 'city', countryId: province.countryId || '156', countryZh: province.countryZh || '中国',
            place: prefecture.name, provinceCode: province.code, prefecture: prefecture.name,
            lon: lon, lat: lat
          };
        }
        cities[cityKey].journeys++;
        cities[cityKey].count++;
        cities[cityKey].photos += photoCount;
        cities[cityKey].videos += videoCount;
      }
    } else if (countryId && countryId !== '156' && countryId !== '158') {
      const countryKey = 'F:' + countryId;
      // 异常存储里 countryZh 可能是纯空白：先 trim 再回退英文名，否则榜单出现空白国家名
      const nameInfo = foreignNameInfo(visit);
      const place = textOf(visit.place).trim();
      const cityKey = countryKey + '|' + place;
      let countryEntry = countries[countryKey];
      if (!countryEntry) {
        countryEntry = { name: nameInfo.name, nameRank: nameInfo.rank, journeys: 0, photos: 0, videos: 0, count: 0, kind: 'country', code: countryId };
        countries[countryKey] = countryEntry;
      } else if (nameInfo.rank > countryEntry.nameRank) {
        // 后续旅程带更可信的国家名（中文优先于英文，英文优先于未知）：升级榜单名并同步该国城市条目的 countryZh，
        // 否则榜单点按会按「未知国家」回退成全部旅程
        countryEntry.name = nameInfo.name;
        countryEntry.nameRank = nameInfo.rank;
        const prefix = countryKey + '|';
        const cityKeys = Object.keys(cities);
        for (let j = 0; j < cityKeys.length; j++) {
          if (cityKeys[j].indexOf(prefix) === 0) cities[cityKeys[j]].countryZh = nameInfo.name;
        }
      }
      countryEntry.journeys++;
      countryEntry.count++;
      countryEntry.photos += photoCount;
      countryEntry.videos += videoCount;
      if (place) {
        if (!cities[cityKey]) {
          cities[cityKey] = {
            name: place, journeys: 0, photos: 0, videos: 0, count: 0,
            kind: 'city', countryId: countryId, countryZh: countryEntry.name,
            place: place, provinceCode: '', prefecture: '', lon: null, lat: null
          };
        }
        cities[cityKey].journeys++;
        cities[cityKey].count++;
        cities[cityKey].photos += photoCount;
        cities[cityKey].videos += videoCount;
      }
    }

    if (year) {
      if (!yearMap[year]) {
        yearMap[year] = {
          year: year,
          journeys: 0,
          photos: 0,
          videos: 0,
          months: new Array(12).fill(0),
          countries: Object.create(null)
        };
      }
      const bucket = yearMap[year];
      bucket.journeys++;
      bucket.photos += photoCount;
      bucket.videos += videoCount;
      const yearCountryKey = province ? 'P:' + province.code : (
        countryId && countryId !== '156' && countryId !== '158' ? 'F:' + countryId : ''
      );
      if (yearCountryKey) bucket.countries[yearCountryKey] = true;
      if (month) {
        bucket.months[month - 1]++;
        allMonths[month - 1]++;
      }
    }
  }

  const years = Object.keys(yearMap).map((key) => yearMap[key]).sort((a, b) => b.year - a.year);
  let maxYearJourneys = 0;
  let maxYearMonth = 0;
  for (let i = 0; i < years.length; i++) {
    if (years[i].journeys > maxYearJourneys) maxYearJourneys = years[i].journeys;
    for (let m = 0; m < 12; m++) {
      if (years[i].months[m] > maxYearMonth) maxYearMonth = years[i].months[m];
    }
  }
  const yearList = years.map((bucket) => {
    // 年度省份数只算国内省份（P:），境外国家（F:）单独计数：境外旅程不冒充「省份」
    const yearKeys = Object.keys(bucket.countries);
    let yearProvinces = 0;
    for (let j = 0; j < yearKeys.length; j++) {
      if (yearKeys[j].indexOf('P:') === 0) yearProvinces++;
    }
    return {
      year: bucket.year,
      journeys: bucket.journeys,
      photos: bucket.photos,
      videos: bucket.videos,
      countryCount: yearKeys.length,
      provinceCount: yearProvinces,
      foreignCount: yearKeys.length - yearProvinces,
      mediaText: photoUtil.mediaCountText(bucket.photos, bucket.videos),
      barPercent: maxYearJourneys ? Math.round((bucket.journeys / maxYearJourneys) * 100) : 0,
      monthBars: bucket.months.map((count, index) => ({
        key: index,
        count: count,
        height: count ? Math.max(12, Math.round((count / (maxYearMonth || 1)) * 100)) : 0
      }))
    };
  });

  let maxMonthCount = 0;
  let peakMonth = 0;
  for (let m = 0; m < 12; m++) {
    if (allMonths[m] > maxMonthCount) {
      maxMonthCount = allMonths[m];
      peakMonth = m + 1;
    }
  }
  const months = allMonths.map((count, index) => ({
    label: String(index + 1),
    count: count,
    height: count ? Math.max(10, Math.round((count / (maxMonthCount || 1)) * 100)) : 0,
    peak: count > 0 && index + 1 === peakMonth
  }));

  const topCountries = topEntries(countries, 5);
  const topCities = topEntries(cities, 5);
  if (topCountries.length) {
    const max = topCountries[0].journeys || 1;
    for (let i = 0; i < topCountries.length; i++) {
      topCountries[i].percent = Math.max(10, Math.round((topCountries[i].journeys / max) * 100));
    }
  }
  if (topCities.length) {
    const max = topCities[0].journeys || 1;
    for (let i = 0; i < topCities.length; i++) {
      topCities[i].percent = Math.max(10, Math.round((topCities[i].journeys / max) * 100));
    }
  }

  const activeYears = years.map((bucket) => bucket.year);
  const busiest = years.slice().sort((a, b) => b.journeys - a.journeys)[0] || null;
  // countries 是省份 + 境外国家的合计（兼容旧调用）；页面分开显示省份与国家时用下面两个字段
  const countryKeys = Object.keys(countries);
  let provinces = 0;
  for (let i = 0; i < countryKeys.length; i++) {
    if (countryKeys[i].indexOf('P:') === 0) provinces++;
  }

  return {
    journeys: list.length,
    countries: countryKeys.length,
    provinces: provinces,
    foreignCountries: countryKeys.length - provinces,
    cities: Object.keys(cities).length,
    photos: photos,
    videos: videos,
    firstDate: displayDate(firstDate),
    lastDate: displayDate(lastDate),
    spanDays: daysBetween(firstDate, lastDate),
    activeYears: activeYears.length,
    streak: longestStreak(activeYears),
    busiestYear: busiest ? busiest.year : 0,
    busiestYearJourneys: busiest ? busiest.journeys : 0,
    averagePhotos: list.length ? Math.round((photos / list.length) * 10) / 10 : 0,
    years: yearList,
    months: months,
    peakMonth: peakMonth,
    peakMonthCount: maxMonthCount,
    topCountries: topCountries,
    topCities: topCities
  };
}

module.exports = {
  buildInsights,
  longestStreak,
  daysBetween
};
