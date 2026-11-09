const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const favoriteUtil = require('../../utils/favorites');
const chinaUtil = require('../../utils/china');

function monthText(date) {
  return date ? date.replace(/-/g, '.') : '';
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
    loaded: false
  },

  onShow() {
    this.load();
  },

  load() {
    const list = store.all().slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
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
        const src = photoUtil.resolvePhotoPath(photoThumbs[ordered[j]] || ordered[j]);
        if (src) {
          cover = src;
          break;
        }
      }
      if (!cover && videos[0] && videos[0].thumb) cover = photoUtil.resolvePhotoPath(videos[0].thumb);
      const year = String(v.date || '').slice(0, 4) || '未标日期';
      const place = v.place || '旅行足迹';
      const countryZh = v.countryZh || '';
      const province = chinaUtil.provinceForVisit(v);
      const region = province && province.name === place ? '' : (province ? province.name : countryZh);
      const regionSearch = province ? province.name : countryZh;
      yearSet[year] = true;
      entries.push({
        id: v.id,
        countryId: v.countryId,
        countryZh: countryZh,
        provinceCode: v.provinceCode || '',
        prefecture: v.prefecture || '',
        region: region,
        place: place,
        date: monthText(v.date),
        note: v.note || '',
        cover: cover,
        photoCount: photos.length,
        videoCount: videos.length,
        lon: v.lon,
        lat: v.lat,
        year: year,
        isDemo: store.isSeed(v),
        searchText: (place + ' ' + regionSearch + ' ' + (v.note || '') + ' ' + (v.date || '')).toLowerCase()
      });
    }
    this.entries = entries;
    const years = Object.keys(yearSet).sort().reverse();
    const currentYear = this.data.activeYear;
    const nextYear = currentYear === 'all' || yearSet[currentYear] ? currentYear : 'all';
    this.setData({ years: years, activeYear: nextYear });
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
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
    });
  },

  editTrip(e) {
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
      path: '/pages/journeys/index'
    };
  },

  onShareTimeline() {
    return {
      title: '旅行手账 · 一路收集的旅程'
    };
  }
});
