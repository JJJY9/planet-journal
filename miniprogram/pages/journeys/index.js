const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const favoriteUtil = require('../../utils/favorites');
const chinaUtil = require('../../utils/china');
const searchHistory = require('../../utils/searchhistory');

function monthText(date) {
  return date ? date.replace(/-/g, '.') : '';
}

// 异常存储里的坐标可能是 NaN 或脏字符串：非有限值按没有坐标处理，不把脏值带进城市页链接
function numOrNull(value) {
  // 只认有限数值或裁剪后非空的有限数值字符串：空白串、布尔、数组经 Number() 会悄悄变成 0/1/数值
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return isFinite(n) ? n : null;
  }
  return null;
}

// 搜索词若是日期（2025、2025年、2025.08、2025.8.12、2025年8月、2025年8月12号 等界面显示与口语写法），
// 换成列表里有的 2025-08-12 形式再匹配
function normalizeQuery(text) {
  const q = String(text || '').trim().toLowerCase();
  // 纯年份中文写法（2025年）与输入 2025 等价
  const yearOnly = /^(\d{4})\s*年$/.exec(q);
  if (yearOnly) return yearOnly[1];
  const match = /^(\d{4})\s*[.\-/年]\s*(\d{1,2})(?:(?:\s*[.\-/月]\s*(\d{1,2})\s*[日号]?)|(?:\s*月))?$/.exec(q);
  if (!match) return q;
  const year = match[1];
  const month = Number(match[2]);
  if (month < 1 || month > 12) return q;
  if (match[3] == null) return year + '-' + String(month).padStart(2, '0');
  const day = Number(match[3]);
  if (day < 1 || day > 31) return q;
  return year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

// 空格分隔的多个关键词按「都要命中」组合（如「杭州 西湖」「苏州 2025年8月」）；
// 整串先按日期风格归一，保证「2025年8 月」这类日期中间带空格的中文写法仍当作一个整体；
// 混在关键词里的日期把紧跟「年/月/日/号」前的空格去掉，并尝试把相邻数字片段拼成一个日期整体
function queryTerms(text) {
  const raw = String(text || '').trim().toLowerCase().replace(/\s+(?=[年月日号])/g, '');
  if (!raw) return [];
  const whole = normalizeQuery(raw);
  if (whole !== raw) return [whole];
  const parts = raw.split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    let term = normalizeQuery(parts[i]);
    if (!term) continue;
    // 日期被空格拆成多段（「2025年 8月」「2025年8月 12号」）：向后拼接最多两段，能归一成日期就整段作为一个词
    if (/^\d{4}/.test(parts[i])) {
      let joined = parts[i];
      for (let j = i + 1; j < parts.length && j <= i + 2; j++) {
        joined += parts[j];
        const merged = normalizeQuery(joined);
        if (merged !== joined) {
          term = merged;
          i = j;
          break;
        }
      }
    }
    if (term && out.indexOf(term) < 0) out.push(term);
  }
  return out;
}

// 从旅行统计等入口带 ?q= 关键词打开：解码失败回退原始串，超长关键词截断，空白视为未传
function decodeQuery(value) {
  if (value == null) return '';
  let text = String(value);
  try {
    text = decodeURIComponent(text);
  } catch (e) {}
  return text.trim().slice(0, 60);
}

// 照片路径可能是 constructor / __proto__ 等原型键（恢复备份带来），读缩略图只认自有属性。
function ownText(map, key) {
  if (!map || typeof map !== 'object' || key === null || key === undefined) return '';
  if (!Object.prototype.hasOwnProperty.call(map, key)) return '';
  const value = map[key];
  return typeof value === 'string' ? value : '';
}

Page({
  data: {
    query: '',
    recentSearches: [],
    years: [],
    activeYear: 'all',
    isFiltering: false,
    groups: [],
    total: 0,
    totalPhotos: 0,
    totalVideos: 0,
    loaded: false,
    guest: false,
    readOnly: false
  },

  onLoad(options) {
    options = options || {};
    this.fromShare = options.from === 'share';
    // 关键词只取一次：用户清空搜索后返回本页不再被重新填回
    const q = decodeQuery(options.q);
    if (q) this.pendingQuery = q;
    this.setData({ recentSearches: searchHistory.all() });
  },

  onShow() {
    this.load();
  },

  load() {
    this.fromShare = store.guestShareActive(this);
    // 访客从分享打开时只读本机已存数据，不能用 store.all() 触发示例播种、改动对方本地存储；
    // 未改动的示例不算，改过的示例旅程属于用户数据照常显示
    const source = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    // 恢复备份里的异常日期（abcd、202x-01-01）排到最后，不再按字符串字典序冒充最新旅程
    const list = source.slice().sort((a, b) => {
      const da = chinaUtil.validDate(a && a.date);
      const db = chinaUtil.validDate(b && b.date);
      if (da !== db) {
        if (!da) return 1;
        if (!db) return -1;
        return db < da ? -1 : 1;
      }
      return (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0);
    });
    const entries = [];
    const yearSet = {};
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      const ordered = favoriteUtil.order(v);
      const photoThumbs = v.photoThumbs || {};
      const photos = ordered.map(photoUtil.resolvePhotoPath).filter(Boolean);
      const videos = photoUtil.effectiveVideos(v.videos);
      const note = typeof v.note === 'string' ? v.note : '';
      // 单张照片的备注也是旅程内容：搜索备注时一并命中（异常存储里可能不是对象/混入脏值）
      const photoNotes = v.photoNotes && typeof v.photoNotes === 'object' && !Array.isArray(v.photoNotes) ? v.photoNotes : {};
      const photoNoteKeys = Object.keys(photoNotes);
      const photoNoteTexts = [];
      for (let j = 0; j < photoNoteKeys.length; j++) {
        const text = photoNotes[photoNoteKeys[j]];
        if (typeof text === 'string' && text.trim()) photoNoteTexts.push(text.trim());
      }
      let cover = '';
      // 本机文件已丢失（恢复备份、清理缓存后）的照片/缩略图不参与列表封面，由后面的可用照片补位；
      // 缩略图丢失时退回原图，不显示裂图
      for (let j = 0; j < ordered.length; j++) {
        const thumb = ownText(photoThumbs, ordered[j]);
        let src = '';
        if (thumb && photoUtil.pathExists(thumb)) src = photoUtil.resolvePhotoPath(thumb);
        if (!src && photoUtil.pathExists(ordered[j])) src = photoUtil.resolvePhotoPath(ordered[j]);
        if (src) {
          cover = src;
          break;
        }
      }
      if (!cover) {
        // 首段视频没有封面时继续往后找，与省份页/小书/那年今日的封面口径一致
        for (let j = 0; j < videos.length; j++) {
          const thumb = videos[j].thumb;
          const src = thumb && photoUtil.pathExists(thumb) ? photoUtil.resolvePhotoPath(thumb) : '';
          if (src) {
            cover = src;
            break;
          }
        }
      }
      const date = chinaUtil.validDate(v.date);
      const year = date.slice(0, 4) || '未标日期';
      // 异常存储里地点/国家名称可能是对象或数字：只认字符串，显示与跳转参数不出现 [object Object]
      const rawPlace = typeof v.place === 'string' ? v.place : '';
      // 纯空白地点与空地点同口径，展示兜底「旅行足迹」；跳转仍用原始地点匹配
      const place = rawPlace.trim() || '旅行足迹';
      const countryZh = typeof v.countryZh === 'string' ? v.countryZh : '';
      const province = chinaUtil.provinceForVisit(v);
      // 境外旅程地点与国家同名（日本 · 日本）或只差行政后缀时同样省略国家名，与日历当天行动表口径一致
      const region = province
        ? (chinaUtil.isProvinceSelfPlace(province, place) ? '' : province.name)
        : (chinaUtil.sameRegionName(countryZh, place) ? '' : countryZh);
      yearSet[year] = true;
      // 列表键带原始下标：异常存储里缺 id 或重复 id 的旅程用 wx:key="id" 会键冲突
      const usableId = (typeof v.id === 'string' && v.id.trim() !== '') ||
        (typeof v.id === 'number' && isFinite(v.id));
      entries.push({
        key: '@' + i + '|' + (usableId ? String(v.id) : ''),
        id: v.id,
        countryId: chinaUtil.countryCode(v.countryId),
        countryZh: countryZh,
        // 异常存储里省码/地级市可能是数值：与 china.provinceForVisit 口径一致带给城市页，点击不会落进未归类相册
        provinceCode: chinaUtil.codeText(v.provinceCode),
        prefecture: chinaUtil.codeText(v.prefecture),
        region: region,
        place: place,
        rawPlace: rawPlace,
        date: monthText(date),
        note: note,
        cover: cover,
        photoCount: photos.length,
        videoCount: videos.length,
        lon: numOrNull(v.lon),
        lat: numOrNull(v.lat),
        year: year,
        isDemo: store.isUntouchedSeed(v),
        searchText: (chinaUtil.searchPlaceText(v) + ' ' + note + ' ' + photoNoteTexts.join(' ') + ' ' + date).toLowerCase()
      });
    }
    this.entries = entries;
    // 年份倒序排列，「未标日期」固定放在最后
    const years = Object.keys(yearSet).sort((a, b) => {
      if (a === '未标日期') return 1;
      if (b === '未标日期') return -1;
      return b.localeCompare(a);
    });
    const currentYear = this.data.activeYear;
    const nextYear = currentYear === 'all' || yearSet[currentYear] ? currentYear : 'all';
    this.setData({
      years: years,
      activeYear: nextYear,
      guest: !!this.fromShare && list.length === 0,
      readOnly: !!this.fromShare
    });
    if (this.pendingQuery) {
      const q = this.pendingQuery;
      this.pendingQuery = '';
      this.setData({ query: q });
    }
    this.render();
  },

  render() {
    const entries = this.entries || [];
    const terms = queryTerms(this.data.query);
    const activeYear = this.data.activeYear;
    const groups = [];
    const byYear = {};
    let totalPhotos = 0;
    let totalVideos = 0;
    let total = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (activeYear !== 'all' && e.year !== activeYear) continue;
      let matched = true;
      for (let j = 0; j < terms.length; j++) {
        if (e.searchText.indexOf(terms[j]) < 0) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;
      total++;
      totalPhotos += e.photoCount;
      totalVideos += e.videoCount;
      if (!byYear[e.year]) {
        byYear[e.year] = { year: e.year, items: [] };
        groups.push(byYear[e.year]);
      }
      byYear[e.year].items.push(e);
    }
    this.setData({
      groups: groups,
      total: total,
      totalPhotos: totalPhotos,
      totalVideos: totalVideos,
      isFiltering: terms.length > 0 || activeYear !== 'all',
      loaded: true
    });
  },

  onInput(e) {
    this.setData({ query: e.detail.value });
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.render(), 120);
  },

  // 最近搜索只记真正搜过的词（键盘确认、打开旅程、清空或离开页面时），空白与纯符号不记；
  // keepData 用于卸载前只落盘不 setData
  rememberQuery(text, keepData) {
    if (!queryTerms(text).length) return;
    const next = searchHistory.add(text);
    if (keepData) return;
    if (JSON.stringify(next) !== JSON.stringify(this.data.recentSearches)) {
      this.setData({ recentSearches: next });
    }
  },

  onConfirm() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.render();
    this.rememberQuery(this.data.query);
  },

  onHide() {
    this.rememberQuery(this.data.query);
  },

  onUnload() {
    if (this.timer) clearTimeout(this.timer);
    this.rememberQuery(this.data.query, true);
  },

  clearQuery() {
    const prev = this.data.query;
    this.setData({ query: '' });
    this.rememberQuery(prev);
    this.render();
  },

  useRecent(e) {
    const q = typeof e.currentTarget.dataset.q === 'string' ? e.currentTarget.dataset.q : '';
    if (!q) return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.setData({ query: q });
    this.render();
  },

  clearRecent() {
    searchHistory.clear();
    this.setData({ recentSearches: [] });
  },

  // 筛选无结果时一键清空搜索词与年份筛选，回到全部旅程（同时取消尚未触发的搜索防抖）
  resetFilters() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.setData({ query: '', activeYear: 'all' });
    this.render();
  },

  selectYear(e) {
    const year = e.currentTarget.dataset.year;
    this.setData({ activeYear: year });
    this.render();
  },

  openVisit(e) {
    this.rememberQuery(this.data.query);
    const d = e.currentTarget.dataset;
    let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(d.country || '') +
      '&place=' + encodeURIComponent(d.place) +
      '&countryZh=' + encodeURIComponent(d.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(d.provinceCode || '') +
      '&prefecture=' + encodeURIComponent(d.prefecture || '');
    // 数据集里的坐标可能来自异常存储（脏字符串、NaN）或 WXML 序列化，只把有限数值带进链接；
    // 空地点旅程（如「旅行足迹」占位）不传坐标，避免城市页按坐标兜底把附近有名字的旅程并进来
    const lon = numOrNull(d.lon);
    const lat = numOrNull(d.lat);
    if (String(d.place == null ? '' : d.place).trim() && lon !== null && lat !== null) url += '&lon=' + lon + '&lat=' + lat;
    if (this.fromShare) url += '&from=share';
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
    });
  },

  editTrip(e) {
    if (this.fromShare) {
      wx.showToast({ title: '分享页面只读，不能编辑', icon: 'none' });
      return;
    }
    const id = e.currentTarget.dataset.id;
    // 异常存储里旅程 id 可能是数字 0：不能用 !id 拦截；
    // 缺编号或对象/数组等脏编号无法按 id 打开编辑页，与城市页同一口径提示而不是静默无反应
    const usable = (typeof id === 'string' && id !== '') || (typeof id === 'number' && isFinite(id));
    if (!usable) {
      wx.showToast({ title: '这条旅程缺少编号，无法编辑', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: '/pages/edit/index?visitId=' + encodeURIComponent(String(id)),
      fail: () => wx.showToast({ title: '编辑页打开失败', icon: 'none' })
    });
  },

  goAdd() {
    wx.navigateTo({
      url: '/pages/add/index',
      fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
    });
  },

  onShareAppMessage() {
    return {
      title: '旅行手账 · 一路收集的旅程',
      path: '/pages/journeys/index?from=share'
    };
  },

  onShareTimeline() {
    return {
      title: '旅行手账 · 一路收集的旅程',
      query: 'from=share'
    };
  }
});
