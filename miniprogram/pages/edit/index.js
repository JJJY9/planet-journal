const store = require('../../utils/store');
const chinaUtil = require('../../utils/china');

function decode(value) {
  if (value == null) return '';
  try {
    return decodeURIComponent(value);
  } catch (e) {
    return String(value);
  }
}

Page({
  data: {
    place: '',
    date: '',
    note: '',
    region: '',
    photoCount: 0,
    videoCount: 0,
    loaded: false
  },

  onLoad(options) {
    options = options || {};
    const id = decode(options.visitId);
    const visit = id ? store.get(id) : null;
    if (!visit) {
      wx.showToast({ title: '旅程不存在', icon: 'none' });
      setTimeout(() => wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) }), 600);
      return;
    }
    this.visitId = visit.id;
    const photoCount = (visit.photos || []).length;
    const videoCount = (visit.videos || []).length;
    const province = chinaUtil.provinceForVisit(visit);
    this.setData({
      place: visit.place || '',
      date: chinaUtil.validDate(visit.date),
      note: visit.note || '',
      region: province ? province.name : (visit.countryZh || ''),
      photoCount: photoCount,
      videoCount: videoCount,
      loaded: true
    });
    wx.setNavigationBarTitle({ title: '编辑旅程' });
  },

  onPlace(e) {
    this.setData({ place: e.detail.value });
  },

  onDate(e) {
    this.setData({ date: e.detail.value });
  },

  onNote(e) {
    this.setData({ note: e.detail.value });
  },

  save() {
    const place = this.data.place.trim();
    if (!place) {
      wx.showToast({ title: '填一下城市或地点', icon: 'none' });
      return;
    }
    if (!this.visitId || this.saving) return;
    const current = store.get(this.visitId) || {};
    const patch = {
      place: place,
      date: this.data.date,
      note: this.data.note.trim()
    };
    if (place !== String(current.place || '').trim()) {
      const attribution = chinaUtil.resolveVisitAttribution({
        countryId: current.countryId,
        place: place,
        provinceCode: current.provinceCode || '',
        prefecture: current.prefecture || '',
        lon: current.lon,
        lat: current.lat
      });
      patch.provinceCode = attribution.provinceCode;
      patch.prefecture = attribution.prefecture;
      patch.lon = attribution.lon;
      patch.lat = attribution.lat;
    }
    this.saving = true;
    store.update(this.visitId, patch);
    if (!store.lastWriteOk()) {
      this.saving = false;
      wx.showModal({
        title: '保存失败',
        content: '本地存储写入失败，这次修改没有生效。请清理微信存储空间后重试。',
        showCancel: false
      });
      return;
    }
    wx.showToast({ title: '已保存', icon: 'success', duration: 600 });
    setTimeout(() => {
      wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) });
    }, 600);
  },

  cancel() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) });
  }
});
