const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');

function monthText(date) {
  return date ? date.replace(/-/g, '.') : '';
}

Page({
  data: {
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
    const groups = [];
    const byYear = {};
    let totalPhotos = 0;
    let totalVideos = 0;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      const photos = (v.photos || []).map(photoUtil.resolvePhotoPath).filter(Boolean);
      const videos = v.videos || [];
      totalPhotos += photos.length;
      totalVideos += videos.length;
      const cover = photos[0] || (videos[0] && videos[0].thumb ? photoUtil.resolvePhotoPath(videos[0].thumb) : '');
      const year = String(v.date || '').slice(0, 4) || '未标日期';
      if (!byYear[year]) {
        byYear[year] = { year: year, items: [] };
        groups.push(byYear[year]);
      }
      byYear[year].items.push({
        id: v.id,
        countryId: v.countryId,
        countryZh: v.countryZh || '',
        place: v.place || '旅行足迹',
        date: monthText(v.date),
        note: v.note || '',
        cover: cover,
        photoCount: photos.length,
        videoCount: videos.length,
        lon: v.lon,
        lat: v.lat
      });
    }
    this.setData({
      groups: groups,
      total: list.length,
      totalPhotos: totalPhotos,
      totalVideos: totalVideos,
      loaded: true
    });
  },

  openVisit(e) {
    const d = e.currentTarget.dataset;
    let url = '/pages/city/index?countryId=' + encodeURIComponent(d.country) +
      '&place=' + encodeURIComponent(d.place) +
      '&countryZh=' + encodeURIComponent(d.countryZh || '');
    if (d.lon != null && d.lat != null) url += '&lon=' + d.lon + '&lat=' + d.lat;
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
    });
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/add/index' });
  }
});
