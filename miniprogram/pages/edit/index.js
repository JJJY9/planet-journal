const store = require('../../utils/store');
const chinaUtil = require('../../utils/china');
const photoUtil = require('../../utils/photo');

function decode(value) {
  if (value == null) return '';
  try {
    return decodeURIComponent(value);
  } catch (e) {
    return String(value);
  }
}

// 异常存储里地点/备注可能是数字或对象，输入框与保存流程只接受字符串
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

Page({
  data: {
    place: '',
    date: '',
    note: '',
    region: '',
    photoCount: 0,
    videoCount: 0,
    mediaText: '',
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
    // 异常存储里旅程 id 可能是数字 0：统一按字符串保存，save() 与 store.update 都用它匹配
    this.visitId = String(visit.id);
    // 原记录地点为空（备份恢复/旧数据）时允许保持空地点只改日期或备注，与添加页补充模式口径一致
    this.originalBlank = !textOf(visit.place).trim();
    const photoCount = photoUtil.effectivePhotos(visit.photos).length;
    const videoCount = photoUtil.effectiveVideos(visit.videos).length;
    const province = chinaUtil.provinceForVisit(visit);
    // 原旅程日期异常（恢复备份带来的 abcd 等）时日期选择器不预填，用户没改日期就不能把原值改写掉
    this.invalidStoredDate = !chinaUtil.validDate(visit.date);
    this.dateEdited = false;
    this.setData({
      place: textOf(visit.place),
      date: chinaUtil.validDate(visit.date),
      note: textOf(visit.note),
      // 纯空白国家名按缺失处理：模板里 wx:if="{{region}}" 不能渲染出孤立的「 · 」
      region: province ? province.name : textOf(visit.countryZh).trim(),
      photoCount: photoCount,
      videoCount: videoCount,
      mediaText: photoUtil.mediaCountText(photoCount, videoCount),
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
    // 与全应用日期口径一致：只接受 1900–2100 的合法日期，平台 picker 默认范围更宽
    const value = chinaUtil.validDate(e && e.detail && e.detail.value);
    if (!value) return;
    this.dateEdited = true;
    this.setData({ date: value });
  },

  onNote(e) {
    this.setData({ note: e.detail.value });
  },

  save() {
    if (!this.visitId || this.saving) return;
    const place = textOf(this.data.place).trim();
    if (!place && !this.originalBlank) {
      wx.showToast({ title: '填一下城市或地点', icon: 'none' });
      return;
    }
    const current = store.get(this.visitId) || {};
    const patch = {
      place: place,
      note: textOf(this.data.note).trim()
    };
    if (!this.invalidStoredDate || this.dateEdited) patch.date = this.data.date;
    const countryId = chinaUtil.countryCode(current.countryId);
    // 世界版遗留的境外旅程没有中国省份归属，改地点时不能把原经纬度清成 null
    const domestic = countryId === '' || countryId === '156' || countryId === '158';
    if (domestic && place !== String(current.place || '').trim()) {
      // 示例旅程与旧数据没有 provinceCode/prefecture：用旧记录本身能推导出的上下文补齐，
      // 否则改成别的城市会沿用旧坐标、改成同名区县（朝阳区）会失去省份归属
      const context = chinaUtil.attributionContext(current);
      const attribution = chinaUtil.resolveVisitAttribution({
        countryId: current.countryId,
        place: place,
        provinceCode: context.provinceCode,
        prefecture: context.prefecture,
        lon: current.lon,
        lat: current.lat
      });
      patch.provinceCode = attribution.provinceCode;
      patch.prefecture = attribution.prefecture;
      patch.lon = attribution.lon;
      patch.lat = attribution.lat;
    } else if (!domestic && place !== String(current.place || '').trim()) {
      // 境外旅程没有地级市坐标表：仅当地名只是补/去行政后缀（京都 → 京都市）时保留原坐标；
      // 换成另一个地名（京都 → 大阪）时旧坐标不再可信，清空以免小书/相册按旧坐标把旧城市旅程混进来
      const oldPlace = String(current.place || '').trim();
      const samePlace = !!oldPlace && (place.indexOf(oldPlace) === 0 || oldPlace.indexOf(place) === 0);
      if (!samePlace) {
        patch.lon = null;
        patch.lat = null;
      }
    }
    this.saving = true;
    const updated = store.update(this.visitId, patch);
    // 打开编辑页后旅程被删除/清空时 store.update 找不到记录直接返回 null，不写存储也就不会刷新写入状态，
    // 不能沿用上一次的写入结果谎报「已保存」
    if (!updated) {
      wx.showModal({
        title: '旅程已不存在',
        content: '这段旅程可能已被删除，本次修改没有保存。',
        showCancel: false,
        success: () => {
          if (this.unloaded) return;
          wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) });
        }
      });
      return;
    }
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
    // 防连点：第一次返回已退出本页，第二次返回会多退一层
    if (this.canceling) return;
    this.canceling = true;
    wx.navigateBack({
      fail: () => {
        this.canceling = false;
        wx.switchTab({ url: '/pages/china/index' });
      }
    });
  }
});
