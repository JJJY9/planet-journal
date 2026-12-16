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
      this.backTimer = setTimeout(() => {
        this.backTimer = null;
        if (this.unloaded) return;
        wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) });
      }, 600);
      return;
    }
    this.visitId = visit.id;
    const photoCount = (visit.photos || []).length;
    const videoCount = (visit.videos || []).length;
    const province = chinaUtil.provinceForVisit(visit);
    // 原旅程日期异常（恢复备份带来的 abcd 等）时日期选择器不预填，用户没改日期就不能把原值改写掉
    this.invalidStoredDate = !chinaUtil.validDate(visit.date);
    this.dateEdited = false;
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

  onUnload() {
    this.unloaded = true;
    if (this.backTimer) {
      clearTimeout(this.backTimer);
      this.backTimer = null;
    }
  },

  onPlace(e) {
    this.setData({ place: e.detail.value });
  },

  onDate(e) {
    this.dateEdited = true;
    this.setData({ date: e.detail.value });
  },

  onNote(e) {
    this.setData({ note: e.detail.value });
  },

  save() {
    if (!this.visitId || this.saving) return;
    const place = this.data.place.trim();
    if (!place) {
      wx.showToast({ title: '填一下城市或地点', icon: 'none' });
      return;
    }
    const current = store.get(this.visitId) || {};
    const patch = {
      place: place,
      note: this.data.note.trim()
    };
    if (!this.invalidStoredDate || this.dateEdited) patch.date = this.data.date;
    const countryId = String(current.countryId || '');
    // 世界版遗留的境外旅程没有中国省份归属，改地点时不能把原经纬度清成 null
    const domestic = countryId === '' || countryId === '156' || countryId === '158';
    if (domestic && place !== String(current.place || '').trim()) {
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
    this.backTimer = setTimeout(() => {
      this.backTimer = null;
      if (this.unloaded) return;
      wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) });
    }, 600);
  },

  cancel() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) });
  }
});
