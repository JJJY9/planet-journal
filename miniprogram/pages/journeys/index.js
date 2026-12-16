const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const favoriteUtil = require('../../utils/favorites');
const chinaUtil = require('../../utils/china');

function monthText(date) {
  return date ? date.replace(/-/g, '.') : '';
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
      const videos = v.videos || [];
      let cover = '';
      for (let j = 0; j < ordered.length; j++) {
        const src = photoUtil.resolvePhotoPath(ownText(photoThumbs, ordered[j]) || ordered[j]);
        if (src) {
          cover = src;
          break;
        }
      }
      if (!cover && videos[0] && videos[0].thumb) cover = photoUtil.resolvePhotoPath(videos[0].thumb);
      const date = chinaUtil.validDate(v.date);
      const year = date.slice(0, 4) || '未标日期';
      const place = v.place || '旅行足迹';
      const countryZh = v.countryZh || '';
      const province = chinaUtil.provinceForVisit(v);
      const region = province && province.name === place ? '' : (province ? province.name : countryZh);
      yearSet[year] = true;
      entries.push({
        id: v.id,
        countryId: v.countryId,
        countryZh: countryZh,
        provinceCode: v.provinceCode || '',
        prefecture: v.prefecture || '',
        region: region,
        place: place,
        date: monthText(date),
        note: v.note || '',
        cover: cover,
        photoCount: photos.length,
        videoCount: videos.length,
        lon: v.lon,
        lat: v.lat,
        year: year,
        isDemo: store.isUntouchedSeed(v),
        searchText: (chinaUtil.searchPlaceText(v) + ' ' + (v.note || '') + ' ' + date).toLowerCase()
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
    this.render();
  },

  render() {
    const entries = this.entries || [];
    const q = String(this.data.query || '').trim().toLowerCase();
    const activeYear = this.data.activeYear;
    const groups = [];
    const byYear = {};
    let totalPhotos = 0;
    let totalVideos = 0;
    let total = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (activeYear !== 'all' && e.year !== activeYear) continue;
      if (q && e.searchText.indexOf(q) < 0) continue;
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
      isFiltering: !!q || activeYear !== 'all',
      loaded: true
    });
  },

  onInput(e) {
    this.setData({ query: e.detail.value });
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.render(), 120);
  },

  onUnload() {
    if (this.timer) clearTimeout(this.timer);
  },

  clearQuery() {
    this.setData({ query: '' });
    this.render();
  },

  selectYear(e) {
    const year = e.currentTarget.dataset.year;
    this.setData({ activeYear: year });
    this.render();
  },

  openVisit(e) {
    const d = e.currentTarget.dataset;
    let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(d.country) +
      '&place=' + encodeURIComponent(d.place) +
      '&countryZh=' + encodeURIComponent(d.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(d.provinceCode || '') +
      '&prefecture=' + encodeURIComponent(d.prefecture || '');
    if (d.lon != null && d.lat != null) url += '&lon=' + d.lon + '&lat=' + d.lat;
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
    if (!id) return;
    wx.navigateTo({
      url: '/pages/edit/index?visitId=' + encodeURIComponent(id),
      fail: () => wx.showToast({ title: '编辑页打开失败', icon: 'none' })
    });
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/add/index' });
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
