const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const onboarding = require('../../utils/onboarding');
const privacyUtil = require('../../utils/privacy');
const chinaUtil = require('../../utils/china');
const toastUtil = require('../../utils/toast');
const CHINA = chinaUtil.CHINA;

const MAX_PHOTOS = 200;
const MAX_VIDEOS = 12;
const MAX_VIDEO_DURATION = 60;
const MAX_VIDEO_SIZE = 180 * 1024 * 1024;
const MAX_VIDEO_TOTAL = 180 * 1024 * 1024;
const VIDEO_ORIGINAL_KEY = 'pj_video_original';
const PHOTO_ORIGINAL_KEY = 'pj_photo_original';

function decode(value) {
  if (value == null) return '';
  try {
    return decodeURIComponent(value);
  } catch (e) {
    return String(value);
  }
}

// 异常存储里国家名称可能是对象或数字：只认字符串，页面标题不出现 [object Object]
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

// 异常存储/链接里的坐标可能不是数字（如 "abc"）：非有限值按没有坐标处理
function numOrNull(value) {
  // 只认有限数值或裁剪后非空的有限数值字符串：空白串、布尔、数组经 Number() 会悄悄变成 0/1/数值
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return isFinite(n) ? n : null;
  }
  return null;
}

function today() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}

Page({
  data: {
    place: '',
    date: today(),
    note: '',
    photos: [],
    videos: [],
    originalPhoto: false,
    originalVideo: true,
    photoLimit: MAX_PHOTOS,
    videoLimit: MAX_VIDEOS,
    existingPhotoCount: 0,
    existingVideoCount: 0,
    existingMediaText: '',
    appendMode: false,
    placeLocked: false,
    pageTitle: '点亮新旅程',
    countryLabel: '中国',
    batchLimit: 9,
    saving: false,
    savingText: ''
  },
  onLoad(options) {
    options = options || {};
    const rawProvince = String(options.provinceCode || '');
    this.provinceCode = /^([A-Z]{2}|\d{2})$/.test(rawProvince) ? rawProvince : '';
    let rawPrefecture = String(options.prefecture || '');
    if (rawPrefecture) {
      try {
        rawPrefecture = decodeURIComponent(rawPrefecture);
      } catch (e) {}
    }
    this.prefecture = rawPrefecture.trim();
    let place = '';
    if (options.place) {
      try {
        place = decodeURIComponent(options.place);
      } catch (e) {
        place = options.place;
      }
    }
    let coords = null;
    const optionLon = numOrNull(options.lon);
    const optionLat = numOrNull(options.lat);
    if (optionLon !== null && optionLat !== null) coords = { lon: optionLon, lat: optionLat };

    let appendVisit = null;
    // 默认日期在每次打开页面时现取今天，不能沿用模块加载时算好的值（小程序后台常驻跨过零点会停在昨天）
    let date = today();
    let note = '';
    let placeLocked = false;
    if (options.visitId) {
      appendVisit = store.get(decode(options.visitId));
      if (!appendVisit) {
        // 打开补充页时原旅程已被删除/清空：不能退化成「点亮新旅程」让用户误存成一段新旅程，
        // 与编辑页同一口径提示并返回
        this.missingAppend = true;
        wx.showToast({ title: '旅程不存在', icon: 'none' });
        this.backTimer = setTimeout(() => {
          this.backTimer = null;
          if (this.unloaded) return;
          wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) });
        }, 600);
        return;
      }
      // 异常存储里地点/备注可能是数字或对象：只认字符串；地点不可用时解锁输入框让用户能补填
      if (typeof appendVisit.place === 'string') {
        place = appendVisit.place || place;
        placeLocked = appendVisit.place.trim() !== '';
      }
      // 原旅程日期异常（恢复备份带来的 abcd 等）时不预填，避免日期选择器拿到非法值
      date = chinaUtil.validDate(appendVisit.date) || date;
      if (typeof appendVisit.note === 'string') note = appendVisit.note;
      const storedLon = numOrNull(appendVisit.lon);
      const storedLat = numOrNull(appendVisit.lat);
      if (storedLon !== null && storedLat !== null) {
        coords = { lon: storedLon, lat: storedLat };
      }
    } else if (options.date && chinaUtil.validDate(options.date)) {
      date = chinaUtil.validDate(options.date);
    }
    this.appendVisit = appendVisit;
    // 原旅程日期异常时日期选择器只能展示今天，但用户没改日期就不能把原值改写成今天
    this.invalidStoredDate = !!(appendVisit && !chinaUtil.validDate(appendVisit.date));
    this.dateEdited = false;
    this.coords = coords;
    const requestedCountry = (appendVisit ? chinaUtil.countryCode(appendVisit.countryId) : '') ||
      chinaUtil.countryCode(options.countryId);
    const taiwan = requestedCountry === '158' || this.provinceCode === 'TW' || (appendVisit && appendVisit.provinceCode === 'TW');
    this.country = taiwan
      ? { id: '158', zh: '中国台湾省', en: 'Taiwan' }
      : CHINA;
    let originalVideo = true;
    try {
      const savedOriginal = wx.getStorageSync(VIDEO_ORIGINAL_KEY);
      if (typeof savedOriginal === 'boolean') originalVideo = savedOriginal;
    } catch (e) {}
    let originalPhoto = false;
    try {
      const savedPhotoOriginal = wx.getStorageSync(PHOTO_ORIGINAL_KEY);
      if (typeof savedPhotoOriginal === 'boolean') originalPhoto = savedPhotoOriginal;
    } catch (e) {}
    // 异常存储里 photos/videos 可能不是数组或混入脏条目：只认有效媒体元素，计数与上限按有效条目算
    const existingPhotos = appendVisit ? photoUtil.effectivePhotos(appendVisit.photos) : [];
    const existingVideos = appendVisit ? photoUtil.effectiveVideos(appendVisit.videos) : [];
    const existingPhotoCount = existingPhotos.length;
    const existingVideoCount = existingVideos.length;
    let existingVideoBytes = 0;
    for (let i = 0; i < existingVideos.length; i++) {
      existingVideoBytes += Number(existingVideos[i] && existingVideos[i].size) || 0;
    }
    this.existingVideoBytes = existingVideoBytes;
    // 补充境外旧旅程时国家名按中文名 → 英文名 → 未知国家回退，不能沿用本页默认的「中国」；
    // 首尾空白先去掉，纯空白国家名按缺失处理（与旅行统计榜单、我的小书同一口径）
    const appendForeign = !!appendVisit && !!requestedCountry && requestedCountry !== '156' && requestedCountry !== '158';
    let countryLabel = this.country.zh;
    if (appendVisit) {
      const zh = textOf(appendVisit.countryZh).trim();
      if (appendForeign) countryLabel = zh || textOf(appendVisit.countryEn).trim() || '未知国家';
      else countryLabel = zh || this.country.zh;
    }
    this.setData({
      place: place || this.data.place,
      date: date,
      note: note,
      countryLabel: countryLabel,
      originalPhoto: originalPhoto,
      originalVideo: originalVideo,
      batchLimit: photoUtil.chooseBatchLimit(),
      appendMode: !!appendVisit,
      placeLocked: placeLocked,
      pageTitle: appendVisit ? '补充这段旅程' : '点亮新旅程',
      existingPhotoCount: existingPhotoCount,
      existingVideoCount: existingVideoCount,
      existingMediaText: photoUtil.mediaCountText(existingPhotoCount, existingVideoCount),
      photoLimit: Math.max(0, MAX_PHOTOS - existingPhotoCount),
      videoLimit: Math.max(0, MAX_VIDEOS - existingVideoCount)
    });
  },

  onUnload() {
    this.unloaded = true;
    if (this.backTimer) {
      clearTimeout(this.backTimer);
      this.backTimer = null;
    }
    // 保存媒体期间离开页面：立即收起本页弹出的加载遮罩，不等保存 Promise 落定
    if (this.hideSaveLoading) this.hideSaveLoading();
  },

  onPlace(e) { this.setData({ place: e.detail.value }); },
  onDate(e) {
    // 与全应用日期口径一致：只接受 1900–2100 的合法日期，平台 picker 默认范围更宽
    const value = chinaUtil.validDate(e && e.detail && e.detail.value);
    if (!value) return;
    this.dateEdited = true;
    this.setData({ date: value });
  },
  onNote(e) { this.setData({ note: e.detail.value }); },

  onOriginalVideoChange(e) {
    const value = !!(e.detail && e.detail.value);
    this.setData({ originalVideo: value });
    try {
      wx.setStorageSync(VIDEO_ORIGINAL_KEY, value);
    } catch (e) {}
  },

  onOriginalPhotoChange(e) {
    const value = !!(e.detail && e.detail.value);
    this.setData({ originalPhoto: value });
    try {
      wx.setStorageSync(PHOTO_ORIGINAL_KEY, value);
    } catch (e) {}
  },

  ensureMediaPrimer(callback) {
    if (onboarding.hasMediaPrimer()) {
      callback();
      return;
    }
    wx.showModal({
      title: '访问相册和相机',
      content: '用于选择旅行照片和视频。媒体只复制到小程序本机，不会上传云端。',
      confirmText: '继续',
      success: (res) => {
        if (this.unloaded || !res.confirm) return;
        onboarding.markMediaPrimer();
        callback();
      }
    });
  },

  choosePhotos() {
    const remain = this.data.photoLimit - this.data.photos.length;
    if (remain <= 0) {
      wx.showToast({
        title: this.data.appendMode ? '已有 ' + MAX_PHOTOS + ' 张照片' : '最多 ' + MAX_PHOTOS + ' 张照片',
        icon: 'none'
      });
      return;
    }
    const count = Math.min(remain, this.data.batchLimit || 9);
    this.ensureMediaPrimer(() => this.pickPhotos(count));
  },

  pickPhotos(count) {
    wx.chooseMedia({
      count,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      // 始终拿原图：关闭「照片原图」时由保存流程统一压缩到长边 1600，避免选择器先压一次导致开关失效。
      sizeType: ['original'],
      success: (res) => {
        if (this.unloaded) return;
        const added = (res.tempFiles || []).map((f) => f.tempFilePath);
        const photos = this.data.photos.concat(added).slice(0, this.data.photoLimit);
        this.setData({ photos });
      },
      fail: (err) => {
        if (this.unloaded) return;
        this.handleMediaFail(err);
      }
    });
  },

  removePhoto(e) {
    const index = Number(e.currentTarget.dataset.index);
    const photos = this.data.photos.slice();
    photos.splice(index, 1);
    this.setData({ photos });
  },

  chooseVideos() {
    const remain = this.data.videoLimit - this.data.videos.length;
    if (remain <= 0) {
      wx.showToast({
        title: this.data.appendMode ? '已有 ' + MAX_VIDEOS + ' 段视频' : '最多 ' + MAX_VIDEOS + ' 段视频',
        icon: 'none'
      });
      return;
    }
    const chooseCount = Math.min(remain, 9);
    const currentSize = (this.existingVideoBytes || 0) +
      this.data.videos.reduce((sum, v) => sum + (Number(v.size) || 0), 0);
    this.ensureMediaPrimer(() => this.pickVideos(chooseCount, currentSize));
  },

  pickVideos(chooseCount, currentSize) {
    wx.chooseMedia({
      count: chooseCount,
      mediaType: ['video'],
      sourceType: ['album', 'camera'],
      maxDuration: MAX_VIDEO_DURATION,
      camera: 'back',
      success: (res) => {
        if (this.unloaded) return;
        const accepted = [];
        let rejected = 0;
        let totalSize = Number(currentSize) || 0;
        const files = res.tempFiles || [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          const duration = Number(f.duration) || 0;
          const size = Number(f.size) || 0;
          if (
            (duration && duration > MAX_VIDEO_DURATION + 1) ||
            (size && size > MAX_VIDEO_SIZE) ||
            (size && totalSize + size > MAX_VIDEO_TOTAL)
          ) {
            rejected++;
            continue;
          }
          totalSize += size;
          accepted.push({
            tempFilePath: f.tempFilePath,
            thumbTempFilePath: f.thumbTempFilePath || '',
            duration: Math.round(duration),
            durationText: Math.round(duration) > 0 ? photoUtil.formatDuration(duration) : '',
            size: size
          });
        }
        const videos = this.data.videos.concat(accepted).slice(0, this.data.videoLimit);
        this.setData({ videos });
        if (rejected) {
          wx.showModal({
            title: '部分视频未加入',
            content: '单个视频需不超过 60 秒、180MB，本地视频总大小不超过 180MB。更长的原画质视频建议先导出到手机相册或使用云存储。',
            showCancel: false
          });
        }
      },
      fail: (err) => {
        if (this.unloaded) return;
        this.handleMediaFail(err);
      }
    });
  },

  handleMediaFail(err) {
    if (this.unloaded) return;
    if (privacyUtil.explain(err)) return;
    const msg = (err && err.errMsg) || '';
    if (msg.indexOf('cancel') >= 0) return;
    if (/auth|deny|permission|authorize/i.test(msg)) {
      wx.showModal({
        title: '需要相册或相机权限',
        content: '请在设置中允许访问相册或相机，然后再试。',
        confirmText: '去设置',
        success: (res) => {
          if (res.confirm) wx.openSetting();
        }
      });
      return;
    }
    wx.showToast({ title: '无法打开相册，请重试', icon: 'none' });
  },

  removeVideo(e) {
    const index = Number(e.currentTarget.dataset.index);
    const videos = this.data.videos.slice();
    videos.splice(index, 1);
    this.setData({ videos });
  },

  previewVideos(e) {
    const index = Number(e.currentTarget.dataset.index);
    const sources = this.data.videos.map((v) => ({
      url: v.tempFilePath,
      type: 'video',
      poster: v.thumbTempFilePath || undefined
    }));
    if (!sources.length) return;
    if (wx.previewMedia) {
      wx.previewMedia({
        sources: sources,
        current: index,
        fail: () => wx.showToast({ title: '视频暂时无法预览', icon: 'none' })
      });
    } else {
      wx.showToast({ title: '当前微信版本不支持预览视频', icon: 'none' });
    }
  },

  previewPhoto(e) {
    const index = Number(e.currentTarget.dataset.index);
    const urls = this.data.photos.map(photoUtil.resolvePhotoPath).filter(Boolean);
    if (!urls.length) return;
    const current = photoUtil.resolvePhotoPath(this.data.photos[index]) || urls[0];
    wx.previewImage({
      urls: urls,
      current: current
    });
  },

  estimateSelectedBytes() {
    let bytes = 0;
    for (let i = 0; i < this.data.photos.length; i++) {
      bytes += photoUtil.estimatePhotoBytes(this.data.photos[i], !this.data.originalPhoto);
    }
    for (let i = 0; i < this.data.videos.length; i++) {
      const size = Number(this.data.videos[i].size) || 0;
      bytes += this.data.originalVideo ? size : photoUtil.estimateVideoBytes(size);
    }
    return bytes;
  },

  save() {
    // 原旅程已不存在：load 时已提示返回，等待返回期间也不允许退化成新建旅程写回
    if (this.missingAppend) return;
    const d = this.data;
    const appendVisit = this.appendVisit;
    // 补充时允许保持空地点：只补照片/视频，不让用户被迫编造一个地点改写原记录。
    // 原地点不是字符串的异常记录在 onLoad 里已按「地点不可用」解锁输入框，与编辑页 originalBlank 同口径视为空地点
    const originalPlaceText = appendVisit && typeof appendVisit.place === 'string' ? appendVisit.place.trim() : '';
    const keepingEmptyPlace = !!appendVisit && !originalPlaceText && !d.place.trim();
    if (!d.place.trim() && !keepingEmptyPlace) {
      wx.showToast({ title: '填一下城市或地点', icon: 'none' });
      return;
    }
    if (d.saving || this.submitted) return;

    const usage = photoUtil.storageUsage();
    const selectedBytes = this.estimateSelectedBytes();
    const safeLimit = 190 * 1024 * 1024;
    // 只加了文字（没有新照片/视频）时不该被已有媒体占用卡住
    if (selectedBytes > 0 && usage.bytes + selectedBytes > safeLimit) {
      const canCompress = (d.originalPhoto && d.photos.length > 0) ||
        (d.originalVideo && d.videos.length > 0);
      // 只有关闭原图后按估算确实能放进上限时才提供「关闭原图」，
      // 避免确认后估算不变、再次弹出同一提示却只剩「知道了」的死胡同
      let compressedBytes = 0;
      if (canCompress) {
        for (let i = 0; i < d.photos.length; i++) {
          compressedBytes += photoUtil.estimatePhotoBytes(d.photos[i], true);
        }
        for (let i = 0; i < d.videos.length; i++) {
          compressedBytes += photoUtil.estimateVideoBytes(Number(d.videos[i].size) || 0);
        }
      }
      const compressFits = canCompress && usage.bytes + compressedBytes <= safeLimit;
      wx.showModal({
        title: '本地空间不足',
        content: '当前已用 ' + photoUtil.formatBytes(usage.bytes) + '，本次约 ' +
          photoUtil.formatBytes(selectedBytes) + '，接近微信 200MB 本地上限。' +
          (compressFits ? '可以关闭照片原图 / 视频原画质压缩后保存，或先清理其他旅程。' : '请减少照片或视频，或先清理其他旅程。'),
        confirmText: compressFits ? '关闭原图' : '知道了',
        showCancel: compressFits,
        success: (res) => {
          if (this.unloaded || !res.confirm || !compressFits) return;
          const patch = {};
          // 与页面开关保持一致：只关掉本次确实选了媒体的原图选项，并写入本地设置
          if (d.originalPhoto && d.photos.length > 0) {
            patch.originalPhoto = false;
            try {
              wx.setStorageSync(PHOTO_ORIGINAL_KEY, false);
            } catch (e) {}
          }
          if (d.originalVideo && d.videos.length > 0) {
            patch.originalVideo = false;
            try {
              wx.setStorageSync(VIDEO_ORIGINAL_KEY, false);
            } catch (e) {}
          }
          if (Object.keys(patch).length) this.setData(patch);
        }
      });
      return;
    }

    const country = this.country || CHINA;
    const visitId = appendVisit ? appendVisit.id : country.id + '-' + Date.now();
    const photoTotal = d.photos.length;
    const videoTotal = d.videos.length;
    const mediaTotal = photoTotal + videoTotal;
    this.setData({
      saving: true,
      savingText: mediaTotal ? '保存中 0 / ' + mediaTotal : (appendVisit ? '保存补充' : '保存旅程')
    });
    if (mediaTotal) {
      wx.showLoading({ title: toastUtil.loadingTitle(0, mediaTotal), mask: true });
      this.pendingLoading = true;
    }
    // 只收起本页自己弹出的加载框：页面卸载时先收起一次，之后晚到的回调不再重复调用 hideLoading
    const hideSaveLoading = () => {
      if (!this.pendingLoading) return;
      this.pendingLoading = false;
      wx.hideLoading();
    };
    this.hideSaveLoading = hideSaveLoading;
    const progress = (current) => {
      if (this.unloaded) return;
      if (mediaTotal) {
        wx.showLoading({ title: toastUtil.loadingTitle(current, mediaTotal), mask: true });
      }
    };

    const saved = [];
    const savedVideos = [];
    const savedThumbs = {};
    let aborted = false;
    const removeSavedPhotos = () => {
      for (let i = 0; i < saved.length; i++) {
        photoUtil.removePhoto(saved[i]);
        if (savedThumbs[saved[i]]) photoUtil.removePhoto(savedThumbs[saved[i]]);
      }
    };
    const rollbackAll = () => {
      removeSavedPhotos();
      for (let i = 0; i < savedVideos.length; i++) photoUtil.removeVideo(savedVideos[i]);
    };
    // 保存媒体期间离开页面：停止后续保存并清理本次已写入的本地文件，不再写回旅程记录
    const stopIfUnloaded = () => {
      if (!this.unloaded) return false;
      hideSaveLoading();
      if (!aborted) {
        aborted = true;
        rollbackAll();
      }
      return true;
    };
    const failPersist = () => {
      rollbackAll();
      hideSaveLoading();
      if (this.unloaded) return;
      this.setData({ saving: false, savingText: '' });
      wx.showModal({
        title: '旅程记录保存失败',
        content: '刚添加的照片和视频已回滚。请清理微信存储空间后重试。',
        showCancel: false
      });
    };
    // 打开补充页后原旅程被删除/清空：store.update 找不到记录，刚复制的媒体不能挂到不存在的旅程上
    const missingVisit = () => {
      rollbackAll();
      hideSaveLoading();
      this.submitted = true;
      if (this.unloaded) return;
      this.setData({ saving: false, savingText: '' });
      wx.showModal({
        title: '旅程已不存在',
        content: saved.length || savedVideos.length
          ? '原旅程可能已被删除，刚添加的照片和视频已回滚。'
          : '原旅程可能已被删除，本次没有保存任何内容。',
        showCancel: false,
        success: () => {
          if (this.unloaded) return;
          wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) });
        }
      });
    };
    const finish = () => {
      if (stopIfUnloaded()) return;
      const nextPlace = d.place.trim();
      let attribution;
      if (appendVisit) {
        const appendCountryId = chinaUtil.countryCode(appendVisit.countryId);
        const domestic = appendCountryId === '' || appendCountryId === '156' || appendCountryId === '158';
        if (domestic && nextPlace !== String(appendVisit.place || '').trim()) {
          // 被补充的示例/旧旅程可能没有 provinceCode/prefecture：用原记录补齐上下文
          const context = chinaUtil.attributionContext(appendVisit);
          attribution = chinaUtil.resolveVisitAttribution({
            countryId: appendCountryId,
            place: nextPlace,
            provinceCode: this.provinceCode || context.provinceCode,
            prefecture: this.prefecture || context.prefecture,
            lon: this.coords ? this.coords.lon : null,
            lat: this.coords ? this.coords.lat : null
          });
        } else {
          // 补充模式地点输入框锁定，境外/未归类旅程也不参与中国省份归属：沿用原归属与坐标，
          // 不能按新旅程重新解析，否则未归类的国内地点或境外遗留旅程会被清成 null；
          // 例外：境外遗留旅程在解锁后的地点框改成了另一个地名（如空地点旧记录补填「大阪」），
          // 与编辑页同口径清掉旧坐标，避免相册/小书按旧坐标把旧城市的旅程混进来
          const oldPlace = typeof appendVisit.place === 'string' ? appendVisit.place.trim() : '';
          const placeChanged = nextPlace !== oldPlace;
          const samePlace = !placeChanged || (!!oldPlace && (nextPlace.indexOf(oldPlace) === 0 || oldPlace.indexOf(nextPlace) === 0));
          const keepCoords = domestic || samePlace;
          attribution = {
            // 异常存储里的数值省码（如 33）按 codeText 转成字符串保留，不能被 textOf 丢成空串
            provinceCode: chinaUtil.codeText(appendVisit.provinceCode),
            prefecture: textOf(appendVisit.prefecture),
            // 异常存储里的坐标（NaN、脏字符串、对象）不再原样写回，只保留有限数值
            lon: keepCoords ? numOrNull(appendVisit.lon) : null,
            lat: keepCoords ? numOrNull(appendVisit.lat) : null
          };
        }
      } else {
        attribution = chinaUtil.resolveVisitAttribution({
          countryId: country.id,
          place: nextPlace,
          provinceCode: this.provinceCode || '',
          prefecture: this.prefecture || '',
          lon: this.coords ? this.coords.lon : null,
          lat: this.coords ? this.coords.lat : null
        });
      }
      const lon = attribution.lon;
      const lat = attribution.lat;
      let wrote = false;
      if (appendVisit) {
        const nextNote = d.note.trim();
        const patch = {
          place: nextPlace,
          provinceCode: attribution.provinceCode,
          prefecture: attribution.prefecture,
          note: nextNote,
          lon: lon,
          lat: lat,
          photos: photoUtil.effectivePhotos(appendVisit.photos).concat(saved),
          videos: photoUtil.effectiveVideos(appendVisit.videos).concat(savedVideos),
          photoThumbs: photoUtil.copyMediaMap(appendVisit.photoThumbs, savedThumbs)
        };
        if (!this.invalidStoredDate || this.dateEdited) patch.date = d.date;
        const dateChanged = patch.date !== undefined && patch.date !== String(appendVisit.date || '');
        // 点了「保存补充」却没加媒体也没改文字时不要写回，避免把未改动的示例旅程变成用户数据
        const changed = saved.length > 0 || savedVideos.length > 0 ||
          nextPlace !== String(appendVisit.place || '').trim() ||
          nextNote !== String(appendVisit.note || '').trim() ||
          dateChanged;
        if (changed) {
          const updated = store.update(appendVisit.id, patch);
          // update 返回 null 说明原旅程已不在存储里，不能继续按成功写回与提示
          if (!updated) {
            missingVisit();
            return;
          }
          wrote = true;
        } else if (!store.get(appendVisit.id)) {
          missingVisit();
          return;
        }
      } else {
        store.add({
          id: visitId,
          countryId: country.id,
          countryZh: country.zh,
          countryEn: country.en,
          place: d.place.trim(),
          provinceCode: attribution.provinceCode,
          prefecture: attribution.prefecture,
          date: d.date,
          note: d.note.trim(),
          lon: lon,
          lat: lat,
          photos: saved,
          videos: savedVideos,
          photoThumbs: savedThumbs,
          createdAt: Date.now()
        });
        wrote = true;
      }
      if (wrote && !store.lastWriteOk()) {
        failPersist();
        return;
      }
      // 成功到返回上一页之间（含无媒体时的同步保存）不允许再次提交
      this.submitted = true;
      hideSaveLoading();
      if (this.unloaded) return;
      this.setData({ saving: false, savingText: '' });
      wx.showToast({ title: appendVisit ? '补充成功' : '点亮成功', icon: 'success', duration: 600 });
      this.backTimer = setTimeout(() => {
        this.backTimer = null;
        wx.navigateBack({
          fail: () => wx.switchTab({ url: '/pages/china/index' })
        });
      }, 700);
    };
    const fail = () => {
      if (stopIfUnloaded()) return;
      rollbackAll();
      hideSaveLoading();
      if (this.unloaded) return;
      this.setData({ saving: false, savingText: '' });
      wx.showModal({
        title: '媒体保存失败',
        content: '本地空间可能不足，请减少照片或视频后重试。',
        showCancel: false
      });
    };
    const stepVideos = (vi) => {
      if (stopIfUnloaded()) return;
      if (vi >= videoTotal) {
        finish();
        return;
      }
      if (!this.unloaded) this.setData({ savingText: '保存视频 ' + (vi + 1) + ' / ' + videoTotal });
      progress(photoTotal + vi + 1);
      const video = d.videos[vi];
      photoUtil.saveVideo(video.tempFilePath, video.thumbTempFilePath, visitId, vi, !d.originalVideo)
        .then((savedVideo) => {
          savedVideos.push({
            src: savedVideo.src,
            thumb: savedVideo.thumb,
            duration: video.duration,
            size: Number(savedVideo.size) || Number(video.size) || 0
          });
          if (stopIfUnloaded()) return;
          stepVideos(vi + 1);
        })
        .catch(fail);
    };
    const stepPhotos = (i) => {
      if (stopIfUnloaded()) return;
      if (i >= photoTotal) {
        stepVideos(0);
        return;
      }
      if (!this.unloaded) this.setData({ savingText: '保存照片 ' + (i + 1) + ' / ' + photoTotal });
      progress(i + 1);
      photoUtil.savePhotoSet(d.photos[i], visitId, i, !d.originalPhoto)
        .then((photo) => {
          saved.push(photo.src);
          if (photo.thumb) savedThumbs[photo.src] = photo.thumb;
          if (stopIfUnloaded()) return;
          stepPhotos(i + 1);
        })
        .catch(fail);
    };
    stepPhotos(0);
  }
});
