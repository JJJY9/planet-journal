const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const favoriteUtil = require('../../utils/favorites');

function yearOf(date) {
  return String(date || '').slice(0, 4) || '未记录年份';
}

function dateText(date) {
  return date ? date.replace(/-/g, '.') : '';
}

Page({
  data: {
    groups: [],
    total: 0,
    cityCount: 0,
    loaded: false
  },

  onShow() {
    this.load();
  },

  load() {
    const visits = store.byDateDesc(store.all());
    const groups = [];
    const groupIndex = {};
    const cities = {};
    const previewUrls = [];
    let total = 0;
    for (let i = 0; i < visits.length; i++) {
      const v = visits[i];
      const favorites = favoriteUtil.prune(v);
      if (!favorites.length) continue;
      const favoriteSet = {};
      for (let j = 0; j < favorites.length; j++) favoriteSet[favorites[j]] = true;
      const thumbs = v.photoThumbs || {};
      const notes = v.photoNotes || {};
      const year = yearOf(v.date);
      let group = groupIndex[year];
      const photos = v.photos || [];
      for (let j = 0; j < photos.length; j++) {
        const path = photos[j];
        if (!favoriteSet[path]) continue;
        if (!photoUtil.pathExists(path)) continue;
        const src = photoUtil.resolvePhotoPath(path);
        if (!src) continue;
        if (!group) {
          group = { year: year, count: 0, items: [] };
          groupIndex[year] = group;
          groups.push(group);
        }
        const thumbPath = thumbs[path] ? photoUtil.resolvePhotoPath(thumbs[path]) : '';
        group.items.push({
          src: src,
          thumb: thumbPath || src,
          place: v.place || '旅行足迹',
          dateText: dateText(v.date),
          note: notes[path] || ''
        });
        group.count++;
        total++;
        cities[v.countryId + '|' + v.place] = true;
        previewUrls.push(src);
      }
    }
    this.previewUrls = previewUrls;
    this.setData({
      groups: groups,
      total: total,
      cityCount: Object.keys(cities).length,
      loaded: true
    });
  },

  preview(e) {
    const src = e.currentTarget.dataset.src;
    if (!src) return;
    wx.previewImage({
      urls: this.previewUrls,
      current: src
    });
  },

  goJourneys() {
    wx.navigateTo({
      url: '/pages/journeys/index',
      fail: () => wx.switchTab({ url: '/pages/planet/index' })
    });
  }
});
