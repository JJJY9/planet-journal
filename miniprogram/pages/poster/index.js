const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const profileUtil = require('../../utils/profile');
const favoriteUtil = require('../../utils/favorites');
const privacyUtil = require('../../utils/privacy');
const chinaUtil = require('../../utils/china');
const posterUtil = require('../../utils/poster');
const prefectureData = require('../../data/cn-prefectures');
const districtUtil = require('../../utils/districts');

const THEME_KEY = 'pj_poster_theme';
const THEMES = {
  night: {
    label: '夜色',
    bg: ['#0B1029', '#111A3D', '#070811'],
    star: '#FFFFFF',
    starAlt: '#8FF7FF',
    starGold: '#FFD9A8',
    starAlpha: 1,
    glow: ['rgba(255,107,26,0.22)', 'rgba(255,107,26,0)'],
    brand: 'rgba(255,217,138,0.8)',
    text: '#F8F2E7',
    sub: 'rgba(255,255,255,0.55)',
    sub2: 'rgba(255,255,255,0.5)',
    accent: '#FFC24D',
    frame: '#FFFDF7',
    placeholder: ['#22336E', '#111A3D', '#FF6B1A'],
    placeholderMark: 'rgba(255,217,138,0.9)',
    note: 'rgba(255,255,255,0.82)',
    footer: 'rgba(255,217,138,0.9)',
    footerSub: 'rgba(255,255,255,0.35)',
    mark: 'rgba(255,255,255,0.3)'
  },
  sunset: {
    label: '落日',
    bg: ['#1A0B2E', '#3A1440', '#120714'],
    star: '#FFF4E6',
    starAlt: '#FFD1A8',
    starGold: '#FFB347',
    starAlpha: 0.9,
    glow: ['rgba(255,107,26,0.28)', 'rgba(255,107,26,0)'],
    brand: 'rgba(255,217,168,0.85)',
    text: '#FFF4E6',
    sub: 'rgba(255,235,220,0.62)',
    sub2: 'rgba(255,235,220,0.55)',
    accent: '#FFB347',
    frame: '#FFF8F0',
    placeholder: ['#5A2A6E', '#2A0E3F', '#FF6B1A'],
    placeholderMark: 'rgba(255,218,138,0.9)',
    note: 'rgba(255,240,225,0.85)',
    footer: 'rgba(255,209,168,0.9)',
    footerSub: 'rgba(255,244,230,0.4)',
    mark: 'rgba(255,244,230,0.35)'
  },
  paper: {
    label: '纸页',
    bg: ['#FBF6E9', '#F0E4CE', '#E8D9BF'],
    star: '#B18345',
    starAlt: '#D8B98A',
    starGold: '#C8891E',
    starAlpha: 0.45,
    glow: ['rgba(214,150,40,0.22)', 'rgba(214,150,40,0)'],
    brand: 'rgba(140,91,18,0.9)',
    text: '#2B2620',
    sub: 'rgba(43,38,32,0.62)',
    sub2: 'rgba(43,38,32,0.55)',
    accent: '#C2542D',
    frame: '#FFFDF7',
    placeholder: ['#E8D9BF', '#D8C7A8', '#C8891E'],
    placeholderMark: 'rgba(140,91,18,0.9)',
    note: 'rgba(43,38,32,0.82)',
    footer: 'rgba(140,91,18,0.9)',
    footerSub: 'rgba(43,38,32,0.48)',
    mark: 'rgba(43,38,32,0.32)'
  }
};
const THEME_LIST = [
  { id: 'night', label: THEMES.night.label },
  { id: 'sunset', label: THEMES.sunset.label },
  { id: 'paper', label: THEMES.paper.label }
];

// 只认 THEMES 的自有键：缓存或参数里的 constructor / __proto__ 会命中原型，取到的不是主题配置
function isTheme(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(THEMES, value);
}

function decode(value) {
  if (value == null) return '';
  try {
    return decodeURIComponent(value);
  } catch (e) {
    return String(value);
  }
}

function yearMonth(date) {
  return date ? date.replace(/-/g, '.').slice(0, 7) : '';
}

// 分享/深链里的坐标可能不是数字（如 "abc"）：非有限值按没有坐标处理，不把 NaN 带进匹配与转发链接
function numOrNull(value) {
  // 只认有限数值或裁剪后非空的有限数值字符串：空白串、布尔、数组经 Number() 会悄悄变成 0/1/数值
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return isFinite(n) ? n : null;
  }
  return null;
}

const MUNICIPALITY_CODES = ['22', '28', '23', '33'];

// 城市海报副标题：直辖市（含全称「北京市」）显示「中国」；地点本身就是省份名或港澳台名时
// 显示对应的省级名称（浙江、香港特别行政区），不能跟着直辖市规则写成「中国」
function citySubtitle(province, cityPlace, fallback) {
  if (!province) {
    // 境外地点与国家同名（新加坡 · 新加坡、日本 · 日本）时省略国家名，与全部旅程/日历口径一致
    const country = String(fallback == null ? '' : fallback).trim();
    return country && !chinaUtil.sameRegionName(country, cityPlace) ? country : '';
  }
  if (province.name !== cityPlace) return province.name;
  if (MUNICIPALITY_CODES.indexOf(province.code) >= 0) return '中国';
  if (province.code === 'HK') return '香港特别行政区';
  if (province.code === 'MO') return '澳门特别行政区';
  return province.name;
}

// 海报优先用精选照片，不够再按旅程时间补足，最后才用视频封面
function pickPhotos(visits, limit) {
  const out = [];
  // 照片路径可能是 constructor / __proto__ 等原型键（恢复备份带来），去重集合不能命中 Object 原型
  const seen = Object.create(null);
  const push = (path) => {
    if (out.length >= limit) return;
    // 本机文件已丢失（恢复备份、清理缓存后）的照片不参与拼贴：否则主图位留空、后面的可用照片也无法补位
    if (!photoUtil.pathExists(path)) return;
    const src = photoUtil.resolvePhotoPath(path);
    if (!src || seen[src]) return;
    seen[src] = true;
    out.push(src);
  };
  // 精选里可能混有本机已丢失的文件：不能先按 limit 截断再过滤，否则丢失的精选占满名额，
  // 后面仍在的精选永远进不了海报；这里取全部精选，由 push 按 pathExists 过滤并按 limit 截取
  const favorites = favoriteUtil.pick(visits, Infinity);
  for (let i = 0; i < visits.length && out.length < limit; i++) {
    if (visits[i] && visits[i].cover) push(visits[i].cover);
  }
  for (let i = 0; i < favorites.length; i++) push(favorites[i]);
  for (let i = 0; i < visits.length && out.length < limit; i++) {
    const photos = visits[i] ? photoUtil.effectivePhotos(visits[i].photos) : [];
    for (let j = 0; j < photos.length && out.length < limit; j++) push(photos[j]);
  }
  for (let i = 0; i < visits.length && out.length < limit; i++) {
    const videos = visits[i] ? photoUtil.effectiveVideos(visits[i].videos) : [];
    for (let j = 0; j < videos.length && out.length < limit; j++) {
      if (videos[j].thumb) push(videos[j].thumb);
    }
  }
  return out;
}

// 异常存储里国家编码可能是对象/数组/数值 0/NaN：只认有效编码，与 store.countryKey 的国内 156 口径一致
function idText(value) {
  return chinaUtil.countryCode(value);
}

// 年度/月度海报的地名汇总：省份/国家与「最常出现」城市的口径与旅行统计、精选城市数一致——
// 只填了省名的国内旅程（浙江、台湾）与没填地点的境外旅程只计入省份/国家，不算城市。
function summarize(raw) {
  const countries = Object.create(null);
  const cities = Object.create(null);
  const cityPhotos = Object.create(null);
  const cityNames = Object.create(null);
  let provinceCount = 0;
  let foreignCount = 0;
  let photoCount = 0;
  let videoCount = 0;
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i];
    const province = chinaUtil.provinceForVisit(v);
    const prefecture = chinaUtil.prefectureForVisit(v);
    const countryId = idText(v.countryId);
    // 缺失（旧版本）或异常国家编码的旅程按国内口径处理，归不到省份时不计省份/城市，
    // 不能当成境外国家凭空多出「1 个省份」
    const foreign = !province && !!countryId && countryId !== '156' && countryId !== '158';
    // 异常存储里 photos/videos 可能不是数组或混入脏条目：只计有效媒体元素，数量统计不再出现 NaN 或虚计
    const videoList = photoUtil.effectiveVideos(v.videos);
    const list = photoUtil.effectivePhotos(v.photos).map(photoUtil.resolvePhotoPath).filter(Boolean);
    if (province || foreign) {
      // 国内省份与境外国家分开命名空间：异常备份里的境外国家编码可能与省份编码相同（如 '03'），
      // 不加前缀会少算「N 个省份」；副标题里省份与国家也分开报数，境外旅程不冒充省份
      const countryKey = province ? 'P:' + province.code : 'F:' + countryId;
      if (!countries[countryKey]) {
        countries[countryKey] = true;
        if (province) provinceCount++;
        else foreignCount++;
      }
      const cityName = prefecture ? prefecture.name : (province ? '' : (typeof v.place === 'string' ? v.place.trim() : ''));
      if (cityName) {
        const cityKey = countryKey + '|' + cityName;
        cities[cityKey] = true;
        cityNames[cityKey] = cityName;
        cityPhotos[cityKey] = (cityPhotos[cityKey] || 0) + list.length + videoList.length;
      }
    }
    photoCount += list.length;
    videoCount += videoList.length;
  }
  let topCity = '';
  let topCount = 0;
  Object.keys(cityPhotos).forEach((key) => {
    if (cityPhotos[key] > topCount) {
      topCount = cityPhotos[key];
      topCity = cityNames[key];
    }
  });
  const parts = [];
  if (provinceCount) parts.push(provinceCount + ' 个省份');
  if (foreignCount) parts.push(foreignCount + ' 个国家');
  if (!parts.length) parts.push('0 个省份');
  parts.push(Object.keys(cities).length + ' 座城市');
  return {
    dateText: parts.join(' · '),
    topCity: topCity,
    photoCount: photoCount,
    videoCount: videoCount
  };
}

function roundRect(ctx, x, y, w, h, r) {
  const min = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + min, y);
  ctx.arcTo(x + w, y, x + w, y + h, min);
  ctx.arcTo(x + w, y + h, x, y + h, min);
  ctx.arcTo(x, y + h, x, y, min);
  ctx.arcTo(x, y, x + w, y, min);
  ctx.closePath();
}

function seeded(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

Page({
  data: {
    mode: 'city',
    year: '',
    month: '',
    place: '',
    countryZh: '',
    theme: 'night',
    themes: THEME_LIST,
    tripCount: 0,
    photoCount: 0,
    videoCount: 0,
    dateText: '',
    note: '',
    hint: '海报使用当前城市的本地照片生成，不会上传云端',
    author: '旅行者',
    ready: false,
    posterPath: '',
    saving: false,
    guest: false,
    guestFromShare: false,
    invalidLink: false,
    privacyOpen: false
  },

  onLoad(options) {
    options = options || {};
    this.fromShare = options.from === 'share';
    let theme = 'night';
    try {
      const savedTheme = wx.getStorageSync(THEME_KEY);
      if (isTheme(savedTheme)) theme = savedTheme;
    } catch (e) {}
    this.setData({ theme: theme });
    // 按参数是否存在判断年份/月度，而不是按真值：?month=&from=share 这类空值链接也要走失效提示，
    // 不能落进城市分支渲染一张没有旅行的海报
    if (options.month !== undefined) {
      this.loadMonth(String(options.month || ''));
      return;
    }
    if (options.year !== undefined) {
      this.loadYear(String(options.year || ''));
      return;
    }
    const countryId = chinaUtil.countryCode(options.countryId);
    // 与翻页手账一致：分享/旧链接里带首尾空白的地点名按去空白后的名字展示与重新分享
    const place = decode(options.place).trim();
    // 境外编码的链接即使残留省份编码也不回退：境外旅程解析不到国内省份，沿用会把海报过滤成空图
    const domestic = !countryId || countryId === '156' || countryId === '158';
    const explicitProvince = domestic ? chinaUtil.validProvinceCode(decode(options.provinceCode)) : '';
    const province = chinaUtil.provinceForVisit({ countryId: countryId, place: place, provinceCode: explicitProvince });
    // 与翻页手账/城市页同一口径：地名能明确归位时以解析结果为准，分享/深链里过期或错写的省码不能把海报过滤成空图
    const provinceCode = province ? province.code : (explicitProvince || '');
    const lon = numOrNull(options.lon);
    const lat = numOrNull(options.lat);
    // 访客从分享打开时只读本机已存数据，不能用 store.all() 触发示例播种、改动对方本地存储；
    // 未改动的示例不算，改过的示例旅程属于用户数据照常显示
    const source = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    const prefectures = provinceCode && prefectureData[provinceCode] ? prefectureData[provinceCode] : [];
    // 与翻页手账/城市页共用一套解析：分享/深链里的「杭州市」「恩施州」「湘西土家族苗族自治州」
    // 「喀什地区」等全称与简称别名也要能归位到地级市，不能只认数据里的短名
    const prefecture = chinaUtil.prefectureByName(provinceCode, place) ||
      prefectures.find((p) => p.name === place) || null;
    const cityPlace = prefecture ? prefecture.name : place;
    // 直辖市全称链接（北京市）也要与短名（北京）一样显示「中国」，而不是「北京 · 日期」
    const countryZh = citySubtitle(province, cityPlace, decode(options.countryZh));
    let raw;
    if (prefecture) {
      raw = source.filter((visit) => {
        if (store.countryKey(visit.countryId) !== store.countryKey(countryId)) return false;
        return chinaUtil.visitInPrefecture(visit, provinceCode, prefecture.name);
      });
    } else {
      raw = store.byPlace(source, countryId, place, lon, lat);
      // 与翻页手账/城市页/我的小书分组口径一致：带省份编码的小书只收能归到该省的旅程（归不到省的大陆空地点旅程不算）；
      // 无省份编码的地点/空地点小书只收同样归不到省的旅程，跨省同名地点（鼓楼区）里能归到省的旅程
      // 不能混进未归类的那一本，台湾与大陆的空地点小书也不再互相混入
      raw = raw.filter((visit) => {
        const resolved = chinaUtil.provinceForVisit(visit);
        if (provinceCode) return !!resolved && resolved.code === provinceCode;
        return !resolved;
      });
    }
    raw = store.byDateDesc(raw);
    const rawFilterYear = String(options.filterYear || '');
    const filterYear = /^\d{4}$/.test(rawFilterYear) ? chinaUtil.validYear(rawFilterYear) : '';
    const district = decode(options.district);
    if (filterYear) {
      raw = raw.filter((visit) => chinaUtil.validDate(visit && visit.date).slice(0, 4) === filterYear);
    }
    if (district) {
      raw = raw.filter((visit) => districtUtil.matchesDistrict(visit.place, district, prefecture ? prefecture.name : ''));
    }
    if (!raw.length && (this.fromShare || !store.all().length)) {
      this.query = {
        countryId: countryId,
        place: place,
        countryZh: countryZh,
        provinceCode: provinceCode,
        filterYear: filterYear,
        district: district,
        lon: lon,
        lat: lat
      };
      this.photoUrls = [];
      this.setData({
        mode: 'city',
        guest: true,
        guestFromShare: this.fromShare,
        // 空地点旅程的海报没有地名：与海报画布标题一致兜底「旅行手账」，访客页标题不为空
        place: cityPlace || '旅行手账',
        countryZh: countryZh,
        hint: '',
        author: '',
        ready: true
      });
      return;
    }
    let videoCount = 0;
    let note = '';
    const dates = [];
    for (let i = 0; i < raw.length; i++) {
      const v = raw[i];
      if (!note && typeof v.note === 'string' && v.note) note = v.note;
      videoCount += photoUtil.effectiveVideos(v.videos).length;
      const validDate = chinaUtil.validDate(v.date);
      if (validDate) dates.push(validDate);
    }
    const photos = pickPhotos(raw, 3);
    dates.sort();
    const dateText = dates.length
      ? (yearMonth(dates[0]) === yearMonth(dates[dates.length - 1])
        ? yearMonth(dates[0])
        : yearMonth(dates[0]) + ' — ' + yearMonth(dates[dates.length - 1]))
      : '';
    this.query = {
      countryId: countryId,
      place: place,
      countryZh: countryZh,
      provinceCode: provinceCode,
      filterYear: filterYear,
      district: district,
      lon: lon,
      lat: lat
    };
    this.photoUrls = photos;
    this.setData({
      mode: 'city',
      // 空地点旅程保持 place 为空串：画布标题、读屏说明与分享标题各自按同一口径兜底「旅行手账」，
      // 页脚署名仍省略空地名；重新分享用 this.query.place 里的原始地点匹配旅程
      place: cityPlace,
      countryZh: countryZh,
      tripCount: raw.length,
      photoCount: (raw.reduce((sum, v) => sum + photoUtil.effectivePhotos(v && v.photos).length, 0)),
      videoCount: videoCount,
      dateText: dateText,
      note: note,
      hint: '海报使用当前城市的本地照片生成，不会上传云端',
      author: profileUtil.getProfile().name,
      ready: true
    });
  },

  // 分享链接里的年份/月份不合法时不再渲染空白海报（否则空画布还会自动导出、分享出空链接）
  showInvalidLink() {
    this.query = null;
    this.photoUrls = [];
    this.setData({
      guest: true,
      guestFromShare: !!this.fromShare,
      invalidLink: true,
      place: '',
      countryZh: '',
      hint: '',
      author: '',
      ready: true
    });
  },

  loadYear(year) {
    const valid = chinaUtil.validYear(year);
    // validYear('') 也是空串：必须先确认年份有效，再比对规范形式，空年份按失效链接处理
    if (!valid || String(year) !== valid) {
      this.showInvalidLink();
      return;
    }
    const source = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    const raw = store.byDateDesc(source.filter((v) => chinaUtil.validDate(v && v.date).slice(0, 4) === year));
    if (!raw.length && (this.fromShare || !store.all().length)) {
      this.query = { year: year };
      this.photoUrls = [];
      this.setData({
        mode: 'year',
        guest: true,
        guestFromShare: this.fromShare,
        year: year,
        place: year,
        countryZh: '年度旅行报告',
        hint: '',
        ready: true
      });
      return;
    }
    const summary = summarize(raw);
    const photos = pickPhotos(raw, 3);
    this.query = { year: year };
    this.photoUrls = photos;
    this.setData({
      mode: 'year',
      year: year,
      place: year,
      countryZh: '年度旅行报告',
      tripCount: raw.length,
      photoCount: summary.photoCount,
      videoCount: summary.videoCount,
      dateText: summary.dateText,
      note: summary.topCity ? '最常出现：' + summary.topCity : '这一年，去过的地方都会发光。',
      hint: '海报使用 ' + year + ' 年的本地照片生成，不会上传云端',
      author: profileUtil.getProfile().name,
      ready: true
    });
  },

  loadMonth(month) {
    const prefix = month;
    const parts = /^(\d{4})-(\d{2})$/.exec(prefix);
    const monthNum = parts ? parseInt(parts[2], 10) : 0;
    if (!parts || chinaUtil.validYear(parts[1]) !== parts[1] || monthNum < 1 || monthNum > 12) {
      this.showInvalidLink();
      return;
    }
    const source = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    const raw = store.byDateDesc(source.filter((v) => chinaUtil.validDate(v && v.date).slice(0, 7) === prefix));
    const label = prefix.replace('-', '.');
    if (!raw.length && (this.fromShare || !store.all().length)) {
      this.query = { month: prefix };
      this.photoUrls = [];
      this.setData({
        mode: 'month',
        guest: true,
        guestFromShare: this.fromShare,
        month: prefix,
        year: prefix.slice(0, 4),
        place: label,
        countryZh: '月度旅行报告',
        hint: '',
        author: '',
        ready: true
      });
      return;
    }
    const summary = summarize(raw);
    const photos = pickPhotos(raw, 3);
    this.query = { month: prefix };
    this.photoUrls = photos;
    this.setData({
      mode: 'month',
      month: prefix,
      year: prefix.slice(0, 4),
      place: label,
      countryZh: '月度旅行报告',
      tripCount: raw.length,
      photoCount: summary.photoCount,
      videoCount: summary.videoCount,
      dateText: summary.dateText,
      note: summary.topCity ? '最常出现：' + summary.topCity : '这个月，去过的地方都会发光。',
      hint: '海报使用 ' + label + ' 的本地照片生成，不会上传云端',
      author: profileUtil.getProfile().name,
      ready: true
    });
  },

  setTheme(e) {
    if (this.data.guest) return;
    const theme = e.currentTarget.dataset.theme;
    if (!isTheme(theme) || theme === this.data.theme) return;
    this.setData({ theme: theme, posterPath: '' });
    try {
      wx.setStorageSync(THEME_KEY, theme);
    } catch (e) {}
    this.invalidatePoster();
    if (this.ctx) {
      this.draw();
      if (this.exportTimer) clearTimeout(this.exportTimer);
      this.exportTimer = setTimeout(() => this.exportPoster(), 80);
    }
  },

  // 清掉缓存图并让尚未返回的导出作废：旧主题/旧画面的导出结果晚到时不能覆盖新海报
  invalidatePoster() {
    this.posterPath = '';
    if (this.data.posterPath) this.setData({ posterPath: '' });
    this.exportSeq = (this.exportSeq || 0) + 1;
  },

  onUnload() {
    this.unloaded = true;
    this.exportWaiters = [];
    if (this.initTimer) clearTimeout(this.initTimer);
    if (this.exportTimer) clearTimeout(this.exportTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.initTimer = null;
    this.exportTimer = null;
    this.retryTimer = null;
  },

  onReady() {
    if (this.data.guest) return;
    this.initCanvas();
  },

  onPrivacyChange(e) {
    this.setData({ privacyOpen: !!(e && e.detail && e.detail.open) });
  },

  initCanvas() {
    if (this.unloaded) return;
    const query = wx.createSelectorQuery().in(this);
    query.select('#poster').fields({ node: true, size: true }).exec((res) => {
      if (this.unloaded) return;
      const item = res && res[0];
      if (!item || !item.node || !item.width) {
        // 与导出重试同一上限：画布节点一直拿不到时停止轮询，不再每 120ms 空转到页面卸载
        this.initRetry = (this.initRetry || 0) + 1;
        this.initTimer = null;
        if (this.initRetry < 50) this.initTimer = setTimeout(() => this.initCanvas(), 120);
        return;
      }
      this.initRetry = 0;
      let dpr = 2;
      try {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        dpr = info.pixelRatio || 2;
      } catch (e) {}
      const canvas = item.node;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = item.width;
      this.height = item.height;
      this.dpr = dpr;
      canvas.width = Math.round(item.width * dpr);
      canvas.height = Math.round(item.height * dpr);
      this.ctx.scale(dpr, dpr);
      this.images = [];
      this.draw();
      const urls = this.photoUrls || [];
      this.imagesPending = urls.length;
      if (!urls.length) {
        if (this.exportTimer) clearTimeout(this.exportTimer);
        // 等待画布期间留下的重试链由这条导出统一接管，避免两条导出并发
        if (this.retryTimer) {
          clearTimeout(this.retryTimer);
          this.retryTimer = null;
        }
        this.exportTimer = setTimeout(() => this.exportPoster(), 80);
        return;
      }
      let pending = urls.length;
      for (let i = 0; i < urls.length; i++) {
        const img = canvas.createImage();
        img.onload = () => {
          if (this.unloaded) return;
          this.images[i] = img;
          pending--;
          if (pending === 0) this.imagesPending = 0;
          this.draw();
          if (pending === 0) {
            this.invalidatePoster();
            // 图片都到位后由这里统一触发导出：清掉还在轮询的 retryTimer，避免和这条导出并发
            if (this.exportTimer) clearTimeout(this.exportTimer);
            if (this.retryTimer) {
              clearTimeout(this.retryTimer);
              this.retryTimer = null;
            }
            this.exportTimer = setTimeout(() => this.exportPoster(), 120);
          }
        };
        img.onerror = () => {
          if (this.unloaded) return;
          pending--;
          if (pending === 0) this.imagesPending = 0;
          if (pending === 0) {
            this.invalidatePoster();
            // 图片都到位后由这里统一触发导出：清掉还在轮询的 retryTimer，避免和这条导出并发
            if (this.exportTimer) clearTimeout(this.exportTimer);
            if (this.retryTimer) {
              clearTimeout(this.retryTimer);
              this.retryTimer = null;
            }
            this.exportTimer = setTimeout(() => this.exportPoster(), 120);
          }
        };
        img.src = urls[i];
      }
    });
  },

  draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.width;
    const H = this.height;
    let extraCount = 0;
    for (let i = 1; i < 3; i++) {
      if (this.images && this.images[i] && this.images[i].width) extraCount++;
    }
    const L = posterUtil.layout(W, H, { extras: extraCount, hasNote: !!this.data.note });
    const pad = L.pad;
    const theme = isTheme(this.data.theme) ? THEMES[this.data.theme] : THEMES.night;
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createLinearGradient(0, 0, W * 0.6, H);
    bg.addColorStop(0, theme.bg[0]);
    bg.addColorStop(0.55, theme.bg[1]);
    bg.addColorStop(1, theme.bg[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const rand = seeded(20261105);
    for (let i = 0; i < 52; i++) {
      const x = rand() * W;
      const y = rand() * H * 0.72;
      const r = 0.4 + rand() * 1.2;
      ctx.globalAlpha = (0.15 + rand() * 0.55) * theme.starAlpha;
      ctx.fillStyle = i % 5 === 0 ? theme.starAlt : i % 7 === 0 ? theme.starGold : theme.star;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const glow = ctx.createRadialGradient(W * 0.82, H * 0.18, 4, W * 0.82, H * 0.18, W * 0.55);
    glow.addColorStop(0, theme.glow[0]);
    glow.addColorStop(1, theme.glow[1]);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = theme.brand;
    ctx.font = '600 ' + L.brandSize + 'px sans-serif';
    const brand = this.data.mode === 'year'
      ? '年度报告'
      : this.data.mode === 'month'
        ? '月度回忆'
        : '星球手账';
    ctx.fillText('PLANET JOURNAL · ' + brand, pad, L.brandY);

    ctx.fillStyle = theme.text;
    let titleSize = L.titleSize;
    const title = this.data.place || '旅行手账';
    const maxTextWidth = L.maxTextWidth;
    ctx.font = '800 ' + titleSize + 'px sans-serif';
    while (titleSize > L.titleSize * 0.58 && ctx.measureText(title).width > maxTextWidth) {
      titleSize -= 2 * L.scale;
      ctx.font = '800 ' + titleSize + 'px sans-serif';
    }
    let displayTitle = title;
    if (ctx.measureText(displayTitle).width > maxTextWidth) {
      // 按码点截断，不拆开 emoji 等代理对（与副标题/页脚署名用的 fitText 一致）
      const chars = Array.from(title);
      while (chars.length > 1 && ctx.measureText(chars.join('') + '…').width > maxTextWidth) chars.pop();
      displayTitle = chars.join('') + '…';
    }
    ctx.fillText(displayTitle, pad, L.titleY);
    ctx.fillStyle = theme.sub;
    ctx.font = L.subSize + 'px sans-serif';
    const measure = (value) => ctx.measureText(value).width;
    // 副标题与页脚署名同样按画布宽度截断：超长地名/国家名/昵称不越过右边界压到角标；
    // 空片段不参与拼接，空地点/缺国家名时不画出「 · 2025.08」这类孤立分隔符
    const subtitleParts = [];
    if (this.data.countryZh) subtitleParts.push(this.data.countryZh);
    if (this.data.dateText) subtitleParts.push(this.data.dateText);
    const subtitle = subtitleParts.join(' · ');
    ctx.fillText(posterUtil.fitText(subtitle, maxTextWidth, measure), pad, L.subY);

    ctx.fillStyle = theme.accent;
    ctx.fillRect(pad, L.accentY, L.accentW, L.accentH);

    const statsY = L.statsY;
    const statsOffsets = posterUtil.statsColumns({
      photo: this.data.photoCount,
      video: this.data.videoCount,
      trip: this.data.tripCount
    }, L.scale);
    ctx.fillStyle = theme.text;
    ctx.font = '700 ' + L.statsSize + 'px sans-serif';
    ctx.fillText(String(this.data.photoCount), pad, statsY);
    ctx.fillStyle = theme.sub2;
    ctx.font = L.statsSubSize + 'px sans-serif';
    ctx.fillText('张照片', pad + statsOffsets.photoLabel, statsY);

    ctx.fillStyle = theme.text;
    ctx.font = '700 ' + L.statsSize + 'px sans-serif';
    ctx.fillText(String(this.data.videoCount), pad + statsOffsets.videoValue, statsY);
    ctx.fillStyle = theme.sub2;
    ctx.font = L.statsSubSize + 'px sans-serif';
    ctx.fillText('段视频', pad + statsOffsets.videoLabel, statsY);

    ctx.fillStyle = theme.text;
    ctx.font = '700 ' + L.statsSize + 'px sans-serif';
    ctx.fillText(String(this.data.tripCount), pad + statsOffsets.tripValue, statsY);
    ctx.fillStyle = theme.sub2;
    ctx.font = L.statsSubSize + 'px sans-serif';
    ctx.fillText('次旅程', pad + statsOffsets.tripLabel, statsY);

    const photoX = L.photoX;
    const photoY = L.photoY;
    const photoW = L.photoW;
    const photoH = L.photoH;

    ctx.save();
    ctx.translate(photoX + photoW / 2, photoY + photoH / 2);
    ctx.rotate(-0.022);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = L.frameShadowBlur;
    ctx.shadowOffsetY = L.frameShadowY;
    roundRect(ctx, -photoW / 2, -photoH / 2, photoW, photoH, L.frameRadius);
    ctx.fillStyle = theme.frame;
    ctx.fill();
    ctx.restore();

    const inset = L.frameInset;
    const ix = photoX + inset;
    const iy = photoY + inset;
    const iw = photoW - inset * 2;
    const ih = photoH - inset * 2;
    const main = this.images && this.images[0];
    if (main && main.width) {
      this.drawCover(main, ix, iy, iw, ih, L.innerRadius);
    } else {
      const g = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
      g.addColorStop(0, theme.placeholder[0]);
      g.addColorStop(0.6, theme.placeholder[1]);
      g.addColorStop(1, theme.placeholder[2]);
      roundRect(ctx, ix, iy, iw, ih, L.innerRadius);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = theme.placeholderMark;
      ctx.font = L.placeholderMarkSize + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✺', ix + iw / 2, iy + ih / 2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }

    const smallY = L.smallY;
    const smallW = L.smallW;
    const smallH = L.smallH;
    const extras = [];
    for (let i = 1; i < 3; i++) {
      if (this.images && this.images[i] && this.images[i].width) extras.push(this.images[i]);
    }
    if (extras.length) {
      const totalW = extras.length * smallW + (extras.length - 1) * L.smallGap;
      const startX = (W - totalW) / 2;
      for (let i = 0; i < extras.length; i++) {
        const x = startX + i * (smallW + L.smallGap);
        ctx.save();
        ctx.translate(x + smallW / 2, smallY + smallH / 2);
        ctx.rotate((i % 2 === 0 ? 1 : -1) * 0.02);
        roundRect(ctx, -smallW / 2, -smallH / 2, smallW, smallH, L.smallRadius);
        ctx.fillStyle = theme.frame;
        ctx.fill();
        this.drawCover(extras[i], -smallW / 2 + L.smallInset, -smallH / 2 + L.smallInset, smallW - L.smallInset * 2, smallH - L.smallInset * 2, L.smallImgRadius);
        ctx.restore();
      }
    }

    const noteY = L.noteY;
    if (this.data.note) {
      ctx.fillStyle = theme.note;
      ctx.font = L.noteSize + 'px sans-serif';
      const chars = Array.from(this.data.note);
      let display = '“' + chars.join('') + '”';
      while (chars.length > 1 && ctx.measureText(display).width > maxTextWidth) {
        chars.pop();
        display = '“' + chars.join('') + '…”';
      }
      ctx.fillText(display, pad, noteY);
    }

    ctx.fillStyle = theme.footer;
    ctx.font = '600 ' + L.footerSize + 'px sans-serif';
    ctx.fillText('去过的地方，都会发光。', pad, L.footerY);
    ctx.fillStyle = theme.footerSub;
    ctx.font = L.footerSubSize + 'px sans-serif';
    const footerParts = ['PLANET JOURNAL'];
    if (this.data.place) footerParts.push(this.data.place);
    if (this.data.author) footerParts.push('by ' + this.data.author);
    const footerSub = footerParts.join(' · ');
    ctx.fillText(posterUtil.fitText(footerSub, L.footerSubMaxWidth, measure), pad, L.footerSubY);
    ctx.textAlign = 'right';
    ctx.fillStyle = theme.mark;
    ctx.fillText('✦', W - pad, L.footerMarkY);
    ctx.textAlign = 'left';
  },

  drawCover(img, x, y, w, h, r) {
    const ctx = this.ctx;
    ctx.save();
    roundRect(ctx, x, y, w, h, r);
    ctx.clip();
    const iw = img.width;
    const ih = img.height;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
  },

  // 导出完成后统一结算所有等待中的回调（预览/保存/自动导出）；连点不会创建多条并行导出链
  flushExportWaiters(path) {
    const waiters = this.exportWaiters || [];
    this.exportWaiters = [];
    for (let i = 0; i < waiters.length; i++) {
      try {
        waiters[i](path);
      } catch (e) {}
    }
  },

  exportPoster(callback) {
    if (typeof callback === 'function') {
      if (!this.exportWaiters) this.exportWaiters = [];
      this.exportWaiters.push(callback);
    }
    if (this.unloaded) {
      this.flushExportWaiters('');
      return;
    }
    if (this.imagesPending > 0) {
      this.exportTries = (this.exportTries || 0) + 1;
      if (this.exportTries < 50) {
        // 只保留一条重试链，后续调用只追加回调
        if (!this.retryTimer) {
          this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            this.exportPoster();
          }, 120);
        }
        return;
      }
      // 图片事件长时间不返回时不再无限轮询，按当前画面导出。
      this.imagesPending = 0;
    }
    this.exportTries = 0;
    // 画布还没初始化好（onReady 的查询或重试尚未返回）时先保留等待中的回调并走单条重试链，
    // 画布就绪后由 initCanvas 或下一次重试触发导出；不能立刻以空路径回调误报「生成失败」
    if (!this.canvas) {
      this.canvasTries = (this.canvasTries || 0) + 1;
      if (this.canvasTries < 50) {
        if (!this.retryTimer) {
          this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            this.exportPoster();
          }, 120);
        }
        return;
      }
      this.canvasTries = 0;
      this.flushExportWaiters('');
      return;
    }
    this.canvasTries = 0;
    if (this.posterPath) {
      this.flushExportWaiters(this.posterPath);
      return;
    }
    const seq = this.exportSeq || 0;
    // 画布导出进行中时后续预览/保存只排队等待：否则连点会并发两次 canvasToTempFilePath，
    // 回调先后触发两次预览，并让后一次结果覆盖第一次的缓存图
    if (this.exportInFlight) return;
    this.exportInFlight = true;
    wx.canvasToTempFilePath({
      canvas: this.canvas,
      x: 0,
      y: 0,
      width: this.width,
      height: this.height,
      destWidth: Math.round(this.width * this.dpr),
      destHeight: Math.round(this.height * this.dpr),
      success: (res) => {
        this.exportInFlight = false;
        // 页面已离开：旧画面的导出结果不能在新页面弹提示、调起预览或写回已卸载页面
        if (this.unloaded) return;
        if ((this.exportSeq || 0) !== seq) {
          // 导出期间主题/画面已变，丢弃旧画面并按最新画面重新导出（等待中的回调保留到新导出完成）
          this.exportPoster();
          return;
        }
        this.posterPath = res.tempFilePath;
        this.setData({ posterPath: this.posterPath });
        this.flushExportWaiters(this.posterPath);
      },
      fail: () => {
        this.exportInFlight = false;
        if (this.unloaded) return;
        if ((this.exportSeq || 0) !== seq) {
          this.exportPoster();
          return;
        }
        if (this.exportWaiters && this.exportWaiters.length) this.flushExportWaiters('');
        else wx.showToast({ title: '海报生成失败', icon: 'none' });
      }
    });
  },

  saveToAlbum() {
    if (this.data.saving) return;
    this.setData({ saving: true });
    const release = () => this.setData({ saving: false });
    this.exportPoster((path) => {
      if (this.unloaded) return;
      if (!path) {
        release();
        wx.showToast({ title: '海报生成失败', icon: 'none' });
        return;
      }
      // 旧版基础库没有保存相册接口时不能同步抛错把按钮锁死在「生成中…」
      if (typeof wx.saveImageToPhotosAlbum !== 'function') {
        release();
        wx.showToast({ title: '保存失败，可长按预览保存', icon: 'none' });
        if (typeof wx.previewImage === 'function') wx.previewImage({ urls: [path] });
        return;
      }
      // 缓存命中时 exportPoster 会同步回调，锁定状态要一直保持到相册写入完成，连点不会保存两次
      wx.saveImageToPhotosAlbum({
        filePath: path,
        success: () => {
          if (this.unloaded) return;
          release();
          wx.showToast({ title: '已保存到相册', icon: 'success' });
        },
        fail: (err) => {
          if (this.unloaded) return;
          release();
          if (privacyUtil.explain(err)) return;
          const msg = (err && err.errMsg) || '';
          if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
            wx.showModal({
              title: '需要相册权限',
              content: '请在设置中允许保存图片到相册。',
              confirmText: '去设置',
              success: (res) => {
                if (res.confirm && !this.unloaded) wx.openSetting();
              }
            });
          } else {
            wx.showToast({ title: '保存失败，可长按预览保存', icon: 'none' });
            wx.previewImage({ urls: [path] });
          }
        }
      });
    });
  },

  previewPoster() {
    this.exportPoster((path) => {
      if (this.unloaded) return;
      if (path) wx.previewImage({ urls: [path] });
      else wx.showToast({ title: '海报生成失败，请稍后重试', icon: 'none' });
    });
  },

  startJourney() {
    wx.reLaunch({ url: '/pages/china/index' });
  },

  openHelp() {
    wx.navigateTo({ url: '/pages/help/index' });
  },

  onShareAppMessage() {
    if (this.data.invalidLink) {
      // 失效链接页转发出去的也应该让对方看到「链接已失效」，而不是拼出参数全空的城市海报链接
      return {
        title: '星球手账 · 旅行海报',
        path: '/pages/poster/index?year=invalid&from=share'
      };
    }
    const q = this.query || {};
    if (this.data.mode === 'month') {
      return {
        title: (this.data.place || '') + ' · 月度旅行报告',
        path: '/pages/poster/index?month=' + encodeURIComponent(this.data.month || '') + '&from=share',
        imageUrl: this.data.posterPath || undefined
      };
    }
    if (this.data.mode === 'year') {
      return {
        title: (this.data.year || '') + ' · 年度旅行报告',
        path: '/pages/poster/index?year=' + encodeURIComponent(this.data.year || '') + '&from=share',
        imageUrl: this.data.posterPath || undefined
      };
    }
    let path = '/pages/poster/index?countryId=' + encodeURIComponent(q.countryId || '') +
      '&place=' + encodeURIComponent(q.place || '') +
      '&countryZh=' + encodeURIComponent(q.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(q.provinceCode || '');
    if (q.filterYear) path += '&filterYear=' + encodeURIComponent(q.filterYear);
    if (q.district) path += '&district=' + encodeURIComponent(q.district);
    if (q.lon != null && q.lat != null) path += '&lon=' + q.lon + '&lat=' + q.lat;
    path += '&from=share';
    return {
      // 空地点海报与访客页/画布标题同一口径兜底「旅行手账」，分享卡片标题不为「我的 · 星球手账」
      title: (this.data.place || '旅行手账') + ' · 星球手账',
      path: path,
      imageUrl: this.data.posterPath || undefined
    };
  },

  onShareTimeline() {
    const shared = this.onShareAppMessage();
    const path = shared.path || '';
    const index = path.indexOf('?');
    return {
      title: shared.title,
      query: index >= 0 ? path.slice(index + 1) : '',
      imageUrl: shared.imageUrl
    };
  }
});
