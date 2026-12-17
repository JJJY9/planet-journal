const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const favoriteUtil = require('../../utils/favorites');
const privacyUtil = require('../../utils/privacy');
const chinaUtil = require('../../utils/china');
const toastUtil = require('../../utils/toast');

function yearOf(date) {
  // 仅接受完整日期取年份，与旅程列表/日历/统计一致；裸年份（筛选参数）不算记录年份
  const valid = chinaUtil.validDate(date);
  return valid ? valid.slice(0, 4) : '未记录年份';
}

function dateText(date) {
  const valid = chinaUtil.validDate(date);
  return valid ? valid.replace(/-/g, '.') : '';
}

// 异常存储里地点/国家名称可能是对象或数字：只认字符串，列表与跳转参数不出现 [object Object]
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

function idText(value) {
  // 数值 0/NaN 与 '0' 不是合法国家编码：留空串，与 store.countryKey 的国内 156 口径一致
  return chinaUtil.countryCode(value);
}

function codeText(value) {
  // 异常存储里省码/地级市可能是数值：与 china.provinceForVisit 的 String(provinceCode) 口径一致，数值省码也带给城市页
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && isFinite(value) && value !== 0) return String(value);
  return '';
}

// 异常存储里的坐标可能是 NaN 或脏字符串：非有限值按没有坐标处理
function numOrNull(value) {
  // 只认有限数值或裁剪后非空的有限数值字符串：空白串、布尔、数组经 Number() 会悄悄变成 0/1/数值
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return isFinite(n) ? n : null;
  }
  return null;
}

// 照片路径可能是 constructor / __proto__ 等原型键（恢复备份带来），读备注与缩略图只认自有属性。
function ownText(map, key) {
  if (!map || typeof map !== 'object' || key === null || key === undefined) return '';
  if (!Object.prototype.hasOwnProperty.call(map, key)) return '';
  const value = map[key];
  return typeof value === 'string' ? value : '';
}

// 精选城市数与旅行统计同一口径：国内按「省份 + 地级市」（区县/简称归到所在地级市，杭州与杭州市算一座），
// 只填省名归属不到地级市的国内旅程不算城市；境外按「国家 + 地点」，没填地点的不算城市。
function cityKeyOf(v) {
  const province = chinaUtil.provinceForVisit(v);
  if (province) {
    const pref = chinaUtil.prefectureForVisit(v);
    // 加 P:/F: 前缀分开国内省份与境外国家的命名空间，境外国家编码与省份编码相同时不合并城市计数
    return pref ? 'P:' + province.code + '|' + pref.name : '';
  }
  const countryId = idText(v.countryId);
  // 缺失/异常国家编码（空串）按国内 156 口径处理：归不到省的国内地点不算城市，不能计成境外城市
  if (!countryId || countryId === '156' || countryId === '158') return '';
  const place = textOf(v.place).trim();
  if (!place) return '';
  return 'F:' + countryId + '|' + place;
}

// 精选页可以反复进出：新开页面重新导出时，旧页面链上晚到的回调不能再收起新导出的全局加载框
let exportGeneration = 0;

Page({
  data: {
    groups: [],
    total: 0,
    cityCount: 0,
    loaded: false,
    saving: false
  },

  onShow() {
    this.load();
  },

  onUnload() {
    this.unloaded = true;
  },

  load() {
    // byDateDesc 返回新数组但沿用同一批对象引用：记下每段旅程在原始存储数组里的位置，
    // 缺少可用 id 的旧旅程取消精选时按这个位置核对后写回
    const rawList = store.all();
    const visits = store.byDateDesc(rawList);
    const groups = [];
    const groupIndex = {};
    const cities = Object.create(null);
    const items = [];
    let total = 0;
    for (let i = 0; i < visits.length; i++) {
      const v = visits[i];
      const favorites = favoriteUtil.prune(v);
      if (!favorites.length) continue;
      const favoriteSet = Object.create(null);
      for (let j = 0; j < favorites.length; j++) favoriteSet[favorites[j]] = true;
      const thumbs = v.photoThumbs || {};
      const notes = v.photoNotes || {};
      const year = yearOf(v.date);
      let group = groupIndex[year];
      const photos = photoUtil.effectivePhotos(v.photos);
      // 已存数据里可能有重复路径（旧备份原样导入），同一段旅程的同一张照片只列一次
      const seenPaths = Object.create(null);
      for (let j = 0; j < photos.length; j++) {
        const path = photos[j];
        if (!favoriteSet[path] || seenPaths[path]) continue;
        if (!photoUtil.pathExists(path)) continue;
        const src = photoUtil.resolvePhotoPath(path);
        if (!src) continue;
        seenPaths[path] = true;
        if (!group) {
          group = { year: year, count: 0, items: [] };
          groupIndex[year] = group;
          groups.push(group);
        }
        const thumbPath = photoUtil.resolvePhotoPath(ownText(thumbs, path));
        const rawPlace = textOf(v.place);
        // 异常存储里旧旅程可能没有可用 id（undefined/null/对象）：store.get/update 按 id 找不到它，
        // 记下读取时的下标与核对字段；列表键改用下标兜底，两段无 id 旅程共用同一路径时也不重复
        const usableId = (typeof v.id === 'string' && v.id.trim() !== '') ||
          (typeof v.id === 'number' && isFinite(v.id));
        const slotIndex = rawList.indexOf(v);
        const item = {
          index: items.length,
          // 同一张照片可能被多段旅程共用（示例占位图、恢复备份后的同一路径），列表键要带上旅程 id 才唯一；
          // 数字 id 0 是合法 id，不能按假值当成空串
          key: (usableId ? String(v.id) : '@' + slotIndex) + '|' + path,
          src: src,
          thumb: thumbPath || src,
          path: path,
          visitId: usableId ? v.id : '',
          usableId: usableId,
          slotIndex: slotIndex === -1 ? null : slotIndex,
          slot: usableId ? null : { id: v.id, place: v.place, date: v.date },
          // 异常存储里旧旅程可能没有 countryId：留空串而不是 undefined，跳转城市页才不会拼出 countryId=undefined
          countryId: idText(v.countryId),
          countryZh: textOf(v.countryZh),
          provinceCode: codeText(v.provinceCode),
          prefecture: codeText(v.prefecture),
          place: rawPlace.trim() || '旅行足迹',
          // 没填地点的旅程用「旅行足迹」占位显示；跳转城市页必须用原始空地点，否则按占位名匹配不到这段旅程
          rawPlace: rawPlace,
          lon: numOrNull(v.lon),
          lat: numOrNull(v.lat),
          dateText: dateText(v.date),
          note: ownText(notes, path)
        };
        group.items.push(item);
        items.push(item);
        group.count++;
        total++;
        const cityKey = cityKeyOf(v);
        if (cityKey) cities[cityKey] = true;
      }
    }
    this.items = items;
    // 多段旅程可能共用同一照片路径：预览列表去重，wx.previewImage 的 current 才不会定位到前面重复的那一项
    const previewUrls = [];
    const seenSrc = Object.create(null);
    for (let i = 0; i < items.length; i++) {
      const src = items[i].src;
      if (seenSrc[src]) continue;
      seenSrc[src] = true;
      previewUrls.push(src);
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
    const item = this.items && this.items[Number(e.currentTarget.dataset.index)];
    if (!item) return;
    wx.previewImage({
      urls: this.previewUrls,
      current: item.src
    });
  },

  photoActions(e) {
    const item = this.items && this.items[Number(e.currentTarget.dataset.index)];
    if (!item) return;
    wx.showActionSheet({
      itemList: ['取消精选', '查看所在旅程'],
      success: (res) => {
        if (res.tapIndex === 0) this.removeFavorite(item);
        else if (res.tapIndex === 1) this.openVisit(item);
      }
    });
  },

  removeFavorite(item) {
    if (!item) return;
    let updated = null;
    if (item.usableId) {
      const raw = store.get(item.visitId);
      if (raw) updated = store.update(raw.id, { favorites: favoriteUtil.toggle(raw, item.path) });
    } else if (item.slotIndex !== null && item.slotIndex !== undefined) {
      // 无 id 的旧旅程按读取时下标定位，写回前核对 id/地点/日期未变，避免改错别的旅程
      updated = store.updateAt(item.slotIndex, item.slot, (current) => ({ favorites: favoriteUtil.toggle(current, item.path) }));
    }
    if (!updated) {
      wx.showModal({
        title: '操作未保存',
        content: '没有找到这段旅程，它可能已被修改或删除。请返回后重新进入精选瞬间再试。',
        showCancel: false
      });
      return;
    }
    if (!store.lastWriteOk()) {
      wx.showModal({
        title: '操作未保存',
        content: '本地存储写入失败，本次修改没有生效。请清理微信存储空间后重试。',
        showCancel: false
      });
      return;
    }
    this.load();
    wx.showToast({ title: '已取消精选', icon: 'success' });
  },

  openVisit(item) {
    const place = item.rawPlace != null ? item.rawPlace : item.place;
    let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(item.countryId || '') +
      '&place=' + encodeURIComponent(place) +
      '&countryZh=' + encodeURIComponent(item.countryZh) +
      '&provinceCode=' + encodeURIComponent(item.provinceCode || '') +
      '&prefecture=' + encodeURIComponent(item.prefecture || '');
    // 空地点旅程不传坐标，避免城市页按坐标兜底把附近有名字的旅程并进来（与小书打开口径一致）
    if (String(place == null ? '' : place).trim() && item.lon != null && item.lat != null) url += '&lon=' + item.lon + '&lat=' + item.lat;
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '旅程暂时不可用', icon: 'none' })
    });
  },

  // 可保存到相册的精选照片：示例占位图是包内演示插画，不是用户媒体；
  // 同一照片路径被多段旅程共用（恢复备份后的同一文件）时只保存一次，不重复写入相册
  savableItems() {
    const source = this.items || [];
    const seen = Object.create(null);
    const out = [];
    for (let i = 0; i < source.length; i++) {
      const item = source[i];
      if (!item || store.isSeedPhoto(item.path) || seen[item.path]) continue;
      seen[item.path] = true;
      out.push(item);
    }
    return out;
  },

  saveAll() {
    if (this.data.saving || this.batchOpening || !this.items || !this.items.length) return;
    const savable = this.savableItems();
    if (!savable.length) {
      wx.showToast({ title: '精选里都是示例图片', icon: 'none' });
      return;
    }
    // 隐私授权与确认弹窗返回前是异步窗口，连点会同时进入两次导出
    this.batchOpening = true;
    const release = () => { this.batchOpening = false; };
    privacyUtil.ensureAuthorized('saveImageToPhotosAlbum').then((ok) => {
      if (!ok || this.unloaded) {
        release();
        return;
      }
      wx.showModal({
        title: '保存全部精选',
        content: '将保存 ' + savable.length + ' 张照片到手机相册。',
        confirmText: '保存',
        success: (res) => {
          if (res.confirm && !this.unloaded) this.exportAll();
          release();
        },
        fail: release
      });
    });
  },

  exportAll() {
    if (this.exporting) return;
    const source = this.items || [];
    if (!source.length) return;
    const items = this.savableItems();
    if (!items.length) {
      wx.showToast({ title: '精选里都是示例图片', icon: 'none' });
      return;
    }
    this.exporting = true;
    const generation = ++exportGeneration;
    const hideOwnLoading = () => {
      if (generation === exportGeneration) wx.hideLoading();
    };
    let index = 0;
    let saved = 0;
    let failed = 0;
    this.setData({ saving: true });
    wx.showLoading({ title: '保存到相册', mask: true });
    const finish = () => {
      hideOwnLoading();
      this.exporting = false;
      if (this.unloaded) return;
      this.setData({ saving: false });
      wx.showToast(toastUtil.batchResult(saved, failed, '张'));
    };
    const next = () => {
      // 离开页面后停掉剩余照片的保存并收起全局加载框，不再写回已卸载页面
      if (this.unloaded) {
        this.exporting = false;
        hideOwnLoading();
        return;
      }
      if (index >= items.length) {
        finish();
        return;
      }
      const item = items[index++];
      photoUtil.prepareForAlbum(item.path, 'image')
        .then((file) => {
          if (this.unloaded) {
            this.exporting = false;
            photoUtil.cleanupAlbumFile(file);
            hideOwnLoading();
            return;
          }
          if (!wx.saveImageToPhotosAlbum) {
            photoUtil.cleanupAlbumFile(file);
            failed++;
            next();
            return;
          }
          wx.saveImageToPhotosAlbum({
            filePath: file.path,
            success: () => {
              photoUtil.cleanupAlbumFile(file);
              saved++;
              next();
            },
            fail: (err) => {
              photoUtil.cleanupAlbumFile(file);
              if (this.unloaded) {
                this.exporting = false;
                hideOwnLoading();
                return;
              }
              if (privacyUtil.explain(err)) {
                this.exporting = false;
                hideOwnLoading();
                this.setData({ saving: false });
                return;
              }
              const msg = (err && err.errMsg) || '';
              if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
                this.exporting = false;
                hideOwnLoading();
                this.setData({ saving: false });
                wx.showModal({
                  title: '需要相册权限',
                  content: '请在设置中允许保存图片到相册。',
                  confirmText: '去设置',
                  success: (r) => {
                    if (r.confirm) wx.openSetting();
                  }
                });
                return;
              }
              failed++;
              next();
            }
          });
        })
        .catch(() => {
          failed++;
          next();
        });
    };
    next();
  },

  goJourneys() {
    wx.navigateTo({
      url: '/pages/journeys/index',
      fail: () => wx.switchTab({ url: '/pages/china/index' })
    });
  }
});
