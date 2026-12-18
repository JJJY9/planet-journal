const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const favoriteUtil = require('../../utils/favorites');
const privacyUtil = require('../../utils/privacy');
const chinaUtil = require('../../utils/china');
const districtUtil = require('../../utils/districts');
const flipbookUtil = require('../../utils/flipbook');
const themeUtil = require('../../utils/flipbooktheme');
const bookCover = require('../../utils/bookcover');
const lastBook = require('../../utils/lastbook');
const sound = require('../../utils/sound');

// 翻页手账可以反复进出：上一页实例晚到的保存回调不能再收起新保存弹出的全局加载框
let exportGeneration = 0;

function decode(value) {
  if (value == null) return '';
  try {
    return decodeURIComponent(value);
  } catch (e) {
    return String(value);
  }
}

function monthTitle(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
  return match ? match[1] + ' 年 ' + Number(match[2]) + ' 月' : '月度手账';
}

// 分享/深链里的坐标可能不是数字（如 "abc"）：非有限值按没有坐标处理，
// 否则 NaN 会带进坐标兜底匹配并随转发链接继续传播
function numOrNull(value) {
  // 只认有限数值或裁剪后非空的有限数值字符串：空白串、布尔、数组经 Number() 会悄悄变成 0/1/数值
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return isFinite(n) ? n : null;
  }
  return null;
}

Page({
  data: {
    ready: false,
    pages: [],
    thumbs: [],
    thumbAnchor: '',
    index: 0,
    flipPage: null,
    flipping: false,
    prevAnim: false,
    dragging: false,
    dragRelease: false,
    dragAngle: 0,
    dragPage: null,
    dragUnder: null,
    soundOn: false,
    bookTheme: 'paper',
    themeLabel: '米白',
    autoPlay: false,
    mode: 'place',
    year: '',
    month: '',
    place: '',
    countryZh: '',
    totalPhotos: 0,
    totalVideos: 0,
    fromShare: false,
    invalidLink: false
  },

  onLoad(options) {
    options = options || {};
    this.query = {
      // 分享/旧链接里的国家编码可能是数值 0/NaN 或 '0'：按缺失编码留空串，与 store.countryKey 的国内 156 口径一致
      countryId: chinaUtil.countryCode(options.countryId),
      place: decode(options.place).trim(),
      countryZh: decode(options.countryZh),
      provinceCode: chinaUtil.validProvinceCode(decode(options.provinceCode)),
      filterYear: /^\d{4}$/.test(options.filterYear || '') ? chinaUtil.validYear(options.filterYear) : '',
      district: decode(options.district),
      lon: numOrNull(options.lon),
      lat: numOrNull(options.lat)
    };
    this.fromShare = options.from === 'share';
    this.mode = options.mode === 'year' ? 'year' : (options.mode === 'month' ? 'month' : 'place');
    this.year = this.mode === 'year' && /^\d{4}$/.test(options.year || '') ? chinaUtil.validYear(options.year) : '';
    const monthMatch = /^(\d{4})-(\d{2})$/.exec(options.month || '');
    this.month = this.mode === 'month' && monthMatch && chinaUtil.validYear(monthMatch[1]) === monthMatch[1] &&
      parseInt(monthMatch[2], 10) >= 1 && parseInt(monthMatch[2], 10) <= 12 ? options.month : '';
    this.shownOnce = false;
    this.windowWidth = (wx.getWindowInfo ? wx.getWindowInfo().windowWidth : wx.getSystemInfoSync().windowWidth) || 375;
    this.bookWidth = (this.windowWidth * 610) / 750;
    const title = this.mode === 'year' ? '年度手账' : (this.mode === 'month' ? '月度手账' : '翻页手账');
    wx.setNavigationBarTitle({ title: title });
    this.setData({ soundOn: sound.isOn() });
    sound.preload();
    let theme = 'paper';
    try {
      theme = themeUtil.normalize(wx.getStorageSync('pj_flipbook_theme'));
    } catch (e) {}
    this.setData({ bookTheme: theme, themeLabel: themeUtil.label(theme) });
    this.load();
  },

  onShow() {
    if (!this.loadedOnce) return;
    if (!this.shownOnce) {
      this.shownOnce = true;
      return;
    }
    this.load({ keepIndex: true });
  },

  load(options) {
    if (this.flipTimer) {
      clearTimeout(this.flipTimer);
      this.flipTimer = null;
    }
    if (this.prevTimer) {
      clearTimeout(this.prevTimer);
      this.prevTimer = null;
    }
    if (this.dragTimer) {
      clearTimeout(this.dragTimer);
      this.dragTimer = null;
    }
    if (this.autoTimer) {
      clearInterval(this.autoTimer);
      this.autoTimer = null;
    }
    this.dragging = false;
    this.dragSettling = false;
    this.touchStart = null;
    this.touchMoved = false;
    this.touchId = null;
    const keepIndex = !!(options && options.keepIndex) && this.loadedOnce;
    const previousIndex = this.data.index || 0;
    const q = this.query;
    const isYear = this.mode === 'year';
    const isMonth = this.mode === 'month';
    // 与城市页共用同一套省码口径：地名能明确归位时以解析结果为准，分享/深链里过期或错写的省码不把书过滤成空书
    // 境外编码的链接即使残留省份编码也不回退：境外旅程解析不到国内省份，沿用会把整本书过滤成空书
    const domestic = !q.countryId || q.countryId === '156' || q.countryId === '158';
    const province = (isYear || isMonth) ? null : chinaUtil.provinceForVisit({
      countryId: q.countryId,
      place: q.place,
      provinceCode: domestic ? q.provinceCode : ''
    });
    const provinceCode = province ? province.code : (domestic ? (q.provinceCode || '') : '');
    q.provinceCode = provinceCode;
    // 与地名解析共用一套匹配：分享/深链里的「杭州市」「恩施州」等全称与简称也能归位到地级市
    const prefecture = provinceCode ? chinaUtil.prefectureByName(provinceCode, q.place) : null;
    this.prefectureName = prefecture ? prefecture.name : '';
    const bookName = prefecture ? prefecture.name : String(q.place || '').trim();
    // 空地点小书的封面键也要按原始空地点算，与书架小书 key 一致，长按照片才能设置/恢复本书封面
    this.bookKey = isYear
      ? bookCover.keyForYear(this.year)
      : (isMonth ? bookCover.keyForMonth(this.month) : bookCover.keyForBook(q.countryId || '156', provinceCode, bookName));
    this.fromShare = store.guestShareActive(this);
    // 年度/月度链接缺少年份、月份或值不合法（截断/旧分享链接）：按失效链接展示，不显示成空手账或跳到无日期的添加页
    if ((isYear && !this.year) || (isMonth && !this.month)) {
      this.loadedOnce = true;
      this.setData({
        ready: true,
        pages: [],
        thumbs: [],
        thumbAnchor: '',
        index: 0,
        flipPage: null,
        flipping: false,
        prevAnim: false,
        dragging: false,
        dragRelease: false,
        dragAngle: 0,
        dragPage: null,
        dragUnder: null,
        soundOn: sound.isOn(),
        autoPlay: false,
        mode: this.mode,
        year: this.year,
        month: this.month,
        place: isYear ? '年度手账' : '月度手账',
        countryZh: '',
        totalPhotos: 0,
        totalVideos: 0,
        fromShare: this.fromShare,
        invalidLink: true
      });
      return;
    }
    // 访客从分享打开时只读本机已存数据，不能用 store.all() 触发示例播种、改动对方本地存储；
    // 未改动的示例不算，改过的示例旅程属于用户数据照常显示
    const source = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    let visits;
    if (isYear) {
      visits = flipbookUtil.visitsInYear(source, this.year);
    } else if (isMonth) {
      visits = flipbookUtil.visitsInMonth(source, this.month);
    } else if (prefecture) {
      visits = source.filter((visit) => {
        if (store.countryKey(visit.countryId) !== store.countryKey(q.countryId)) return false;
        return chinaUtil.visitInPrefecture(visit, provinceCode, prefecture.name);
      });
    } else {
      visits = store.byPlace(source, q.countryId, q.place, q.lon, q.lat);
      // 与「我的小书」分组口径一致：带省份编码的小书只收能归到该省的旅程（归不到省的大陆空地点旅程不算）；
      // 无省份编码的空地点小书只收同样归不到省的旅程，台湾与大陆的空地点小书不再互相混入
      visits = visits.filter((visit) => {
        const resolved = chinaUtil.provinceForVisit(visit);
        if (provinceCode) return !!resolved && resolved.code === provinceCode;
        // 无省份编码的小书只收同样归不到省的旅程：跨省同名地点（鼓楼区）分属各省的书，
        // 像福州鼓楼区这种能归到省的旅程不能混进未归类的地点小书（与城市页、书架口径一致）
        return !resolved;
      });
    }
    if (q.filterYear) {
      visits = visits.filter((visit) => chinaUtil.validDate(visit && visit.date).slice(0, 4) === q.filterYear);
    }
    if (q.district) {
      visits = visits.filter((visit) => districtUtil.matchesDistrict(visit.place, q.district, this.prefectureName));
    }
    // 按旅行日期从早到晚排；异常日期排到最后，不被字符串字典序混进书页中间
    visits = visits.slice().sort((a, b) => {
      const da = chinaUtil.validDate(a && a.date);
      const db = chinaUtil.validDate(b && b.date);
      if (da !== db) {
        if (!da) return 1;
        if (!db) return -1;
        return da < db ? -1 : 1;
      }
      return (Number(a && a.createdAt) || 0) - (Number(b && b.createdAt) || 0);
    });

    const media = [];
    const dates = [];
    let latestCover = '';
    let undatedCover = '';
    for (let i = 0; i < visits.length; i++) {
      const visit = visits[i];
      const validDate = chinaUtil.validDate(visit.date);
      // 地点去首尾空白；纯空白地点退回书本身的地点（空地点书再由 buildPages 兜底「旅行手账」），
      // 与封面/结束页的统一地名口径一致
      const visitPlace = typeof visit.place === 'string' ? visit.place.trim() : '';
      // 纯空白地点退回书本身的地名：优先解析出的地级市简称（与封面/结束页一致，全称链接打开时书页标题也是简称），
      // 其次原始地点（空地点书再由 buildPages 兜底「旅行手账」）
      const pagePlace = visitPlace || this.prefectureName || q.place;
      const before = media.length;
      let visitCover = '';
      const ordered = favoriteUtil.order(visit);
      for (let j = 0; j < ordered.length; j++) {
        // 本机文件已丢失（恢复备份、清理缓存后）的照片/视频不进入书页：翻到裂图页、占住书封都无法查看或保存；
        // 缩略图丢失时退回原图，原图也不在才跳过（与精选页、海报、城市页封面的 pathExists 口径一致）
        if (!photoUtil.pathExists(ordered[j])) continue;
        const src = photoUtil.resolvePhotoPath(ordered[j]);
        if (!src) continue;
        if (!visitCover) visitCover = src;
        const orderedPath = ordered[j];
        const ownThumb = visit.photoThumbs && Object.prototype.hasOwnProperty.call(visit.photoThumbs, orderedPath) &&
          typeof visit.photoThumbs[orderedPath] === 'string' ? visit.photoThumbs[orderedPath] : '';
        const rawThumb = ownThumb && photoUtil.pathExists(ownThumb) ? ownThumb : orderedPath;
        media.push({
          type: 'photo',
          src: src,
          thumb: photoUtil.resolvePhotoPath(rawThumb) || src,
          raw: ordered[j],
          seed: store.isSeedPhoto(ordered[j]),
          date: validDate ? flipbookUtil.dateLabel(validDate) : '',
          place: pagePlace,
          note: typeof visit.note === 'string' ? visit.note : '',
          visitId: visit.id || ''
        });
      }
      const videos = photoUtil.effectiveVideos(visit.videos);
      for (let j = 0; j < videos.length; j++) {
        const video = videos[j];
        if (!video || !video.src) continue;
        if (!photoUtil.pathExists(video.src)) continue;
        const src = photoUtil.resolvePhotoPath(video.src);
        if (!src) continue;
        const thumb = video.thumb && photoUtil.pathExists(video.thumb) ? photoUtil.resolvePhotoPath(video.thumb) : '';
        if (!visitCover && thumb) visitCover = thumb;
        media.push({
          type: 'video',
          src: src,
          thumb: thumb || '',
          durationText: Math.round(Number(video.duration) || 0) > 0
            ? flipbookUtil.formatDuration(video.duration)
            : '',
          date: validDate ? flipbookUtil.dateLabel(validDate) : '',
          place: pagePlace,
          note: typeof visit.note === 'string' ? visit.note : '',
          visitId: visit.id || ''
        });
      }
      if (media.length > before && validDate) dates.push(validDate);
      // 异常日期排在最后，不能顶掉合法日期旅程的封面；全都没有合法日期时才用它兜底
      if (media.length > before && visitCover) {
        if (validDate) latestCover = visitCover;
        else undatedCover = visitCover;
      }
    }

    const place = isYear ? (this.year ? this.year + ' 年' : '年度手账') : (isMonth ? monthTitle(this.month) : (this.prefectureName || q.place || '旅行手账'));
    const override = this.bookKey ? bookCover.get(this.bookKey) : '';
    let cover = latestCover || undatedCover;
    if (override) {
      for (let i = 0; i < media.length; i++) {
        if (media[i].type === 'photo' && media[i].raw === override) {
          cover = media[i].src;
          break;
        }
      }
    }
    const range = flipbookUtil.dateRange(dates);
    const built = flipbookUtil.buildPages(media, place, range, cover);
    if (!this.fromShare && built.pages.length) {
      lastBook.set({
        path: this.bookPath(),
        name: place,
        cover: built.pages[0].cover
      });
    }
    const targetIndex = keepIndex && built.pages.length
      ? Math.min(previousIndex, built.pages.length - 1)
      : 0;
    this.loadedOnce = true;
    this.setData({
      ready: true,
      pages: built.pages,
      thumbs: flipbookUtil.thumbnailList(built.pages),
      thumbAnchor: built.pages.length ? 'thumb-' + targetIndex : '',
      index: targetIndex,
      flipPage: null,
      flipping: false,
      prevAnim: false,
      dragging: false,
      dragRelease: false,
      dragAngle: 0,
      dragPage: null,
      dragUnder: null,
      soundOn: sound.isOn(),
      autoPlay: false,
      mode: this.mode,
      year: this.year,
      month: this.month,
      place: place,
      countryZh: q.countryZh || '中国',
      totalPhotos: built.photoCount,
      totalVideos: built.videoCount,
      fromShare: this.fromShare,
      invalidLink: false
    });
  },

  next() {
    const d = this.data;
    if (d.flipping || this.dragging || this.dragSettling || !d.pages.length || d.index >= d.pages.length - 1) return;
    sound.play();
    if (this.prevTimer) {
      clearTimeout(this.prevTimer);
      this.prevTimer = null;
    }
    const old = d.pages[d.index];
    this.setData({
      index: d.index + 1,
      thumbAnchor: 'thumb-' + (d.index + 1),
      flipPage: old,
      flipping: true,
      prevAnim: false
    });
    if (this.flipTimer) clearTimeout(this.flipTimer);
    this.flipTimer = setTimeout(() => {
      this.setData({ flipping: false, flipPage: null });
      this.flipTimer = null;
    }, 520);
    try {
      wx.vibrateShort({ type: 'light', fail() {} });
    } catch (e) {}
  },

  prev() {
    this.stopAuto();
    const d = this.data;
    if (d.flipping || this.dragging || this.dragSettling || !d.pages.length || d.index <= 0) return;
    sound.play();
    this.setData({ index: d.index - 1, thumbAnchor: 'thumb-' + (d.index - 1), prevAnim: true });
    if (this.prevTimer) clearTimeout(this.prevTimer);
    this.prevTimer = setTimeout(() => {
      this.setData({ prevAnim: false });
      this.prevTimer = null;
    }, 240);
    try {
      wx.vibrateShort({ type: 'light', fail() {} });
    } catch (e) {}
  },

  onTouchStart(e) {
    this.stopAuto();
    const touches = (e && e.touches) || [];
    // 双指按下（缩放或误触）时取消已开始的点按/拖动跟踪，避免之后任一根手指抬起被当成单击翻页
    if (touches.length > 1) {
      this.lastTouchAt = Date.now();
      this.touchStart = null;
      this.touchId = null;
      this.touchMoved = false;
      if (this.dragging) this.finishDrag(true);
      return;
    }
    if (this.dragging || this.dragSettling || this.touchStart) return;
    const touch = touches[0];
    if (!touch) return;
    this.touchId = touch.identifier != null ? touch.identifier : 0;
    this.touchStart = { x: touch.clientX, y: touch.clientY };
    this.touchMoved = false;
  },

  onVideoTouchStart() {
    if (this.dragging || this.dragSettling) return;
    this.stopAuto();
    this.touchStart = null;
    this.touchMoved = false;
    this.touchId = null;
  },

  touchFor(list) {
    if (!list || !list.length) return null;
    for (let i = 0; i < list.length; i++) {
      if (list[i].identifier === this.touchId) return list[i];
    }
    if (list.length === 1 && list[0].identifier == null) return list[0];
    return null;
  },

  canDragNext() {
    const d = this.data;
    return !d.flipping && !d.prevAnim && d.pages.length > 1 && d.index < d.pages.length - 1;
  },

  startDrag() {
    const d = this.data;
    this.dragging = true;
    this.lastDragDx = 0;
    this.setData({
      dragging: true,
      dragRelease: false,
      dragAngle: 0,
      dragPage: d.pages[d.index],
      dragUnder: d.pages[d.index + 1]
    });
  },

  updateDrag(dx) {
    this.lastDragDx = dx;
    let angle = (dx / this.bookWidth) * 170;
    if (angle > 0) angle = 0;
    if (angle < -172) angle = -172;
    this.setData({ dragAngle: Math.round(angle * 10) / 10 });
  },

  finishDrag(forceCancel) {
    const d = this.data;
    const complete = !forceCancel && (this.lastDragDx <= -45 || d.dragAngle <= -30);
    if (complete) sound.play();
    this.dragging = false;
    this.dragSettling = true;
    this.touchStart = null;
    this.touchMoved = false;
    this.setData({ dragRelease: true, dragAngle: complete ? -175 : 0 });
    if (this.dragTimer) clearTimeout(this.dragTimer);
    this.dragTimer = setTimeout(() => {
      this.dragTimer = null;
      this.dragSettling = false;
      if (complete) {
        const nextIndex = Math.min(this.data.index + 1, this.data.pages.length - 1);
        this.setData({
          index: nextIndex,
          thumbAnchor: 'thumb-' + nextIndex,
          dragging: false,
          dragRelease: false,
          dragAngle: 0,
          dragPage: null,
          dragUnder: null
        });
        try {
          wx.vibrateShort({ type: 'light', fail() {} });
        } catch (e) {}
      } else {
        this.setData({ dragging: false, dragRelease: false, dragAngle: 0, dragPage: null, dragUnder: null });
      }
    }, 320);
  },

  onTouchMove(e) {
    if (!this.touchStart || this.dragSettling) return;
    const touch = this.touchFor(e.touches);
    if (!touch) return;
    const dx = touch.clientX - this.touchStart.x;
    const dy = touch.clientY - this.touchStart.y;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) this.touchMoved = true;
    if (!this.dragging && dx < -12 && Math.abs(dx) > Math.abs(dy) * 1.2 && this.canDragNext()) {
      this.startDrag();
    }
    if (this.dragging) this.updateDrag(dx);
  },

  onTouchEnd(e) {
    if (this.dragSettling) return;
    if (this.dragging && !this.touchStart) {
      this.lastTouchAt = Date.now();
      this.finishDrag(true);
      return;
    }
    if (!this.touchStart) return;
    // 只处理按下的那根手指抬起；其他手指的 touchend 不能当成本次触碰结束，否则多指时会误翻页
    const touch = this.touchFor(e.changedTouches);
    if (!touch) {
      const remaining = (e && e.touches) || [];
      if (!remaining.length) {
        this.touchStart = null;
        this.touchId = null;
        this.touchMoved = false;
        if (this.dragging) this.finishDrag(true);
      }
      return;
    }
    // 按下的手指先抬起而其他手指还在屏幕上，仍是多指手势：取消跟踪，不当作单击/滑动翻页
    if (((e && e.touches) || []).length) {
      const draggingNow = this.dragging;
      this.lastTouchAt = Date.now();
      this.touchStart = null;
      this.touchId = null;
      this.touchMoved = false;
      if (draggingNow) this.finishDrag(true);
      return;
    }
    const dx = touch.clientX - this.touchStart.x;
    const dy = touch.clientY - this.touchStart.y;
    const moved = this.touchMoved || Math.abs(dx) > 45;
    const wasDragging = this.dragging;
    this.touchStart = null;
    this.touchId = null;
    if (wasDragging) {
      this.lastTouchAt = Date.now();
      this.finishDrag();
      return;
    }
    if (this.data.flipping) return;
    this.lastTouchAt = Date.now();
    if (moved) {
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) this.next();
        else if (this.data.index === 0) this.next();
        else this.prev();
      }
      return;
    }
    if (touch.clientX < this.windowWidth * 0.26 && this.data.index > 0) this.prev();
    else this.next();
  },

  onTouchCancel() {
    this.touchStart = null;
    this.touchMoved = false;
    this.touchId = null;
    if (this.dragging) this.finishDrag(true);
  },

  onTap(e) {
    if (this.data.flipping || this.dragging || this.dragSettling) return;
    if (Date.now() - (this.lastTouchAt || 0) < 500) return;
    this.stopAuto();
    const x = e && e.detail && e.detail.x != null ? e.detail.x : this.windowWidth / 2;
    if (x < this.windowWidth * 0.26 && this.data.index > 0) this.prev();
    else this.next();
  },

  // 手动点 HUD 的下一页时停掉自动翻阅，避免自动定时器随后又翻一页
  nextTap() {
    this.stopAuto();
    this.next();
  },

  playVideo() {
    this.stopAuto();
    const page = this.data.pages[this.data.index];
    if (!page || page.type !== 'video' || !page.src) return;
    if (typeof wx.previewMedia !== 'function') {
      wx.showToast({ title: '当前微信版本不支持视频预览', icon: 'none' });
      return;
    }
    wx.previewMedia({
      sources: [{ url: page.src, type: 'video', poster: page.thumb }],
      current: 0,
      fail: () => wx.showToast({ title: '视频暂时无法预览', icon: 'none' })
    });
  },

  onLongPress() {
    if (this.data.flipping || this.dragging || this.dragSettling) return;
    const page = this.data.pages[this.data.index];
    if (!page) return;
    this.touchStart = null;
    this.lastTouchAt = Date.now();
    this.stopAuto();
    if (page.type === 'video') {
      this.videoActions(page);
      return;
    }
    if (page.type !== 'photo' || !page.src) return;
    // 示例占位图是包内演示插画，不是用户媒体，不写进手机相册也不作为分享图片（与城市页/精选页/我的页同一口径）
    const isSeed = store.isSeedPhoto(page.raw);
    const actions = ['查看大图'];
    if (!isSeed) actions.push('保存到相册');
    if (wx.showShareImageMenu && !isSeed) actions.push('分享给朋友');
    if (!this.fromShare && this.bookKey && page.raw) actions.push('设为本书封面');
    if (!this.fromShare && this.bookKey && bookCover.get(this.bookKey)) actions.push('恢复默认封面');
    wx.showActionSheet({
      itemList: actions,
      success: (res) => {
        if (this.unloaded) return;
        const action = actions[res.tapIndex];
        if (action === '查看大图') this.previewPhotos(page);
        else if (action === '保存到相册') this.saveCurrentPhoto(page);
        else if (action === '分享给朋友') this.shareCurrentPhoto(page);
        else if (action === '设为本书封面') this.setBookCover(page.raw);
        else if (action === '恢复默认封面') this.restoreBookCover();
      },
      fail: (err) => {
        if (this.unloaded) return;
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('cancel') < 0) wx.showToast({ title: '操作菜单暂时不可用', icon: 'none' });
      }
    });
  },

  previewPhotos(page) {
    const urls = [];
    // 多段旅程可能共用同一照片路径：预览列表去重，wx.previewImage 的 current 才不会定位到前面重复的那一项
    const seen = Object.create(null);
    const pages = this.data.pages || [];
    for (let i = 0; i < pages.length; i++) {
      if (pages[i].type !== 'photo' || !pages[i].src || seen[pages[i].src]) continue;
      seen[pages[i].src] = true;
      urls.push(pages[i].src);
    }
    if (!urls.length) return;
    wx.previewImage({
      current: page.src,
      urls: urls,
      fail: () => wx.showToast({ title: '照片暂时无法预览', icon: 'none' })
    });
  },

  videoActions(page) {
    const actions = ['播放视频', '保存到相册'];
    wx.showActionSheet({
      itemList: actions,
      success: (res) => {
        if (this.unloaded) return;
        const action = actions[res.tapIndex];
        if (action === '播放视频') this.playVideo();
        else if (action === '保存到相册') this.saveCurrentVideo(page);
      },
      fail: (err) => {
        if (this.unloaded) return;
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('cancel') < 0) wx.showToast({ title: '操作菜单暂时不可用', icon: 'none' });
      }
    });
  },

  saveCurrentVideo(page) {
    if (!page || !page.src) return;
    if (!wx.saveVideoToPhotosAlbum) {
      wx.showToast({ title: '当前微信版本不支持保存视频', icon: 'none' });
      return;
    }
    privacyUtil.ensureAuthorized('saveVideoToPhotosAlbum').then((ok) => {
      if (ok && !this.unloaded) this.doSaveVideo(page);
    });
  },

  doSaveVideo(page) {
    const generation = ++exportGeneration;
    const hideOwnLoading = () => {
      if (generation === exportGeneration) wx.hideLoading();
    };
    wx.showLoading({ title: '保存到相册', mask: true });
    photoUtil.prepareForAlbum(page.src, 'video').then((file) => {
      if (this.unloaded) {
        photoUtil.cleanupAlbumFile(file);
        hideOwnLoading();
        return;
      }
      wx.saveVideoToPhotosAlbum({
        filePath: file.path,
        success: () => {
          photoUtil.cleanupAlbumFile(file);
          hideOwnLoading();
          if (this.unloaded) return;
          wx.showToast({ title: '已保存到相册', icon: 'success' });
        },
        fail: (err) => {
          photoUtil.cleanupAlbumFile(file);
          hideOwnLoading();
          if (this.unloaded) return;
          if (privacyUtil.explain(err)) return;
          const msg = (err && err.errMsg) || '';
          if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
            wx.showModal({
              title: '需要相册权限',
              content: '请在设置中允许保存视频到相册。',
              confirmText: '去设置',
              success: (r) => {
                if (r.confirm && !this.unloaded) wx.openSetting();
              }
            });
            return;
          }
          wx.showToast({ title: '保存失败，请稍后再试', icon: 'none' });
        }
      });
    }).catch(() => {
      hideOwnLoading();
      if (this.unloaded) return;
      wx.showToast({ title: '视频暂时无法保存', icon: 'none' });
    });
  },

  saveCurrentPhoto(page) {
    if (!page || !page.src) return;
    if (store.isSeedPhoto(page.raw)) {
      wx.showToast({ title: '示例图片不能保存', icon: 'none' });
      return;
    }
    privacyUtil.ensureAuthorized('saveImageToPhotosAlbum').then((ok) => {
      if (ok && !this.unloaded) this.doSavePhoto(page);
    });
  },

  doSavePhoto(page) {
    const generation = ++exportGeneration;
    const hideOwnLoading = () => {
      if (generation === exportGeneration) wx.hideLoading();
    };
    wx.showLoading({ title: '保存到相册', mask: true });
    photoUtil.prepareForAlbum(page.src, 'image').then((file) => {
      if (this.unloaded) {
        photoUtil.cleanupAlbumFile(file);
        hideOwnLoading();
        return;
      }
      if (!wx.saveImageToPhotosAlbum) {
        photoUtil.cleanupAlbumFile(file);
        hideOwnLoading();
        wx.showToast({ title: '当前微信版本不支持保存', icon: 'none' });
        return;
      }
      wx.saveImageToPhotosAlbum({
        filePath: file.path,
        success: () => {
          photoUtil.cleanupAlbumFile(file);
          hideOwnLoading();
          if (this.unloaded) return;
          wx.showToast({ title: '已保存到相册', icon: 'success' });
        },
        fail: (err) => {
          photoUtil.cleanupAlbumFile(file);
          hideOwnLoading();
          if (this.unloaded) return;
          if (privacyUtil.explain(err)) return;
          const msg = (err && err.errMsg) || '';
          if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
            wx.showModal({
              title: '需要相册权限',
              content: '请在设置中允许保存图片到相册。',
              confirmText: '去设置',
              success: (r) => {
                if (r.confirm && !this.unloaded) wx.openSetting();
              }
            });
            return;
          }
          wx.showToast({ title: '保存失败，请稍后再试', icon: 'none' });
        }
      });
    }).catch(() => {
      hideOwnLoading();
      if (this.unloaded) return;
      wx.showToast({ title: '照片暂时无法保存', icon: 'none' });
    });
  },

  shareCurrentPhoto(page) {
    if (!page || store.isSeedPhoto(page.raw)) {
      wx.showToast({ title: '示例图片不能分享', icon: 'none' });
      return;
    }
    photoUtil.prepareForAlbum(page.src, 'image').then((file) => {
      if (this.unloaded) {
        photoUtil.cleanupAlbumFile(file);
        return;
      }
      wx.showShareImageMenu({
        path: file.path,
        complete: () => photoUtil.cleanupAlbumFile(file)
      });
    }).catch(() => {
      if (!this.unloaded) wx.showToast({ title: '照片暂时无法分享', icon: 'none' });
    });
  },

  setBookCover(raw) {
    if (this.unloaded || this.fromShare || !this.bookKey || !raw) return;
    if (!bookCover.set(this.bookKey, raw)) {
      wx.showToast({ title: '封面保存失败', icon: 'none' });
      return;
    }
    this.load({ keepIndex: true });
    wx.showToast({ title: '已设为本书封面', icon: 'success' });
  },

  restoreBookCover() {
    if (this.unloaded || this.fromShare || !this.bookKey) return;
    if (!bookCover.set(this.bookKey, '')) {
      wx.showToast({ title: '封面保存失败', icon: 'none' });
      return;
    }
    this.load({ keepIndex: true });
    wx.showToast({ title: '已恢复默认封面', icon: 'none' });
  },

  jumpTo(e) {
    this.stopAuto();
    if (this.data.flipping || this.dragging || this.dragSettling) return;
    const index = Number(e.currentTarget.dataset.index);
    if (!isFinite(index) || index < 0 || index >= this.data.pages.length || index === this.data.index) return;
    this.setData({ index: index, thumbAnchor: 'thumb-' + index, prevAnim: false });
  },

  toggleSound() {
    const next = !this.data.soundOn;
    sound.setOn(next);
    this.setData({ soundOn: next });
  },

  cycleTheme() {
    const theme = themeUtil.next(this.data.bookTheme);
    this.setData({ bookTheme: theme, themeLabel: themeUtil.label(theme) });
    try {
      wx.setStorageSync('pj_flipbook_theme', theme);
    } catch (e) {}
  },

  toggleAuto() {
    if (this.dragging || this.dragSettling) return;
    if (this.data.autoPlay) {
      this.stopAuto();
      return;
    }
    if (this.data.pages.length < 2) return;
    if (this.data.index >= this.data.pages.length - 1) {
      this.setData({ index: 0, thumbAnchor: 'thumb-0', prevAnim: false });
    }
    this.setData({ autoPlay: true });
    if (this.autoTimer) clearInterval(this.autoTimer);
    this.autoTimer = setInterval(() => {
      const d = this.data;
      if (!d.pages.length || d.index >= d.pages.length - 1) {
        this.stopAuto();
        return;
      }
      const nextPage = d.pages[d.index + 1];
      if (nextPage && nextPage.type === 'video') {
        this.next();
        this.stopAuto();
        return;
      }
      this.next();
    }, 2800);
  },

  stopAuto(silent) {
    if (this.autoTimer) {
      clearInterval(this.autoTimer);
      this.autoTimer = null;
    }
    // 页面卸载时只清定时器，不再对已卸载页面 setData
    if (!silent && this.data.autoPlay) this.setData({ autoPlay: false });
  },

  goAdd() {
    if (this.data.invalidLink) {
      wx.showToast({ title: '手账链接已失效', icon: 'none' });
      return;
    }
    const q = this.query;
    let url;
    if (this.mode === 'year') {
      url = '/pages/add/index' + (this.year ? '?date=' + this.year + '-01-01' : '');
    } else if (this.mode === 'month') {
      url = '/pages/add/index' + (this.month ? '?date=' + this.month + '-01' : '');
    } else {
      // 与城市页一致：旧版境外小书不支持在添加页记录，避免境外地点被静默保存成中国旅程
      const cid = chinaUtil.countryCode(q.countryId);
      if (cid && cid !== '156' && cid !== '158') {
        wx.showToast({ title: '当前版本只记录中国旅程', icon: 'none' });
        return;
      }
      const place = q.district || q.place;
      url = '/pages/add/index?countryId=' + encodeURIComponent(q.countryId || '156') +
        '&countryZh=' + encodeURIComponent(q.countryZh || '中国') +
        '&place=' + encodeURIComponent(place) +
        '&provinceCode=' + encodeURIComponent(q.provinceCode || '') +
        '&prefecture=' + encodeURIComponent(this.prefectureName || '');
      if (q.filterYear) url += '&date=' + q.filterYear + '-01-01';
      if (q.lon != null && q.lat != null) url += '&lon=' + q.lon + '&lat=' + q.lat;
    }
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
    });
  },

  bookPath() {
    if (this.mode === 'year') {
      return '/pages/flipbook/index?mode=year&year=' + encodeURIComponent(this.year);
    }
    if (this.mode === 'month') {
      return '/pages/flipbook/index?mode=month&month=' + encodeURIComponent(this.month);
    }
    const q = this.query;
    let path = '/pages/flipbook/index?countryId=' + encodeURIComponent(q.countryId || '156') +
      '&place=' + encodeURIComponent(this.prefectureName || q.place) +
      '&countryZh=' + encodeURIComponent(q.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(q.provinceCode || '');
    if (q.filterYear) path += '&filterYear=' + encodeURIComponent(q.filterYear);
    if (q.district) path += '&district=' + encodeURIComponent(q.district);
    if (q.lon != null && q.lat != null) path += '&lon=' + q.lon + '&lat=' + q.lat;
    return path;
  },

  openPoster() {
    const guest = this.fromShare ? '&from=share' : '';
    if (this.mode === 'year') {
      if (!this.year) return;
      wx.navigateTo({
        url: '/pages/poster/index?year=' + this.year + guest,
        fail: () => wx.showToast({ title: '海报暂时不可用', icon: 'none' })
      });
      return;
    }
    if (this.mode === 'month') {
      if (!this.month) return;
      wx.navigateTo({
        url: '/pages/poster/index?month=' + encodeURIComponent(this.month) + guest,
        fail: () => wx.showToast({ title: '海报暂时不可用', icon: 'none' })
      });
      return;
    }
    const q = this.query;
    let url = '/pages/poster/index?countryId=' + encodeURIComponent(q.countryId || '156') +
      '&place=' + encodeURIComponent(q.place) +
      '&countryZh=' + encodeURIComponent(q.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(q.provinceCode || '');
    if (q.filterYear) url += '&filterYear=' + encodeURIComponent(q.filterYear);
    if (q.district) url += '&district=' + encodeURIComponent(q.district);
    if (q.lon != null && q.lat != null) url += '&lon=' + q.lon + '&lat=' + q.lat;
    url += guest;
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '海报暂时不可用', icon: 'none' })
    });
  },

  backToCity() {
    if (this.mode === 'year') {
      wx.navigateBack({
        fail: () => {
          // 访客从分享直接打开时没有上一页，回首页而不是跳进会播种示例数据的统计页
          if (this.fromShare) wx.switchTab({ url: '/pages/china/index', fail: () => wx.reLaunch({ url: '/pages/china/index' }) });
          else wx.redirectTo({ url: '/pages/insights/index' });
        }
      });
      return;
    }
    if (this.mode === 'month') {
      wx.navigateBack({
        fail: () => {
          if (this.fromShare) wx.switchTab({ url: '/pages/china/index', fail: () => wx.reLaunch({ url: '/pages/china/index' }) });
          else wx.redirectTo({ url: '/pages/calendar/index' });
        }
      });
      return;
    }
    wx.navigateBack({
      fail: () => {
        const q = this.query;
        let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(q.countryId || '156') +
          '&place=' + encodeURIComponent(q.place) +
          '&countryZh=' + encodeURIComponent(q.countryZh || '') +
          '&provinceCode=' + encodeURIComponent(q.provinceCode || '');
        if (q.filterYear) url += '&filterYear=' + encodeURIComponent(q.filterYear);
        if (q.district) url += '&district=' + encodeURIComponent(q.district);
        if (q.lon != null && q.lat != null) url += '&lon=' + q.lon + '&lat=' + q.lat;
        if (this.fromShare) url += '&from=share';
        wx.redirectTo({ url: url });
      }
    });
  },

  onHide() {
    this.stopAuto();
  },

  onUnload() {
    this.unloaded = true;
    if (this.flipTimer) clearTimeout(this.flipTimer);
    if (this.prevTimer) clearTimeout(this.prevTimer);
    if (this.dragTimer) clearTimeout(this.dragTimer);
    this.dragSettling = false;
    this.dragging = false;
    this.stopAuto(true);
  },

  shareQuery() {
    if (this.mode === 'year') {
      return 'from=share&mode=year&year=' + encodeURIComponent(this.year);
    }
    if (this.mode === 'month') {
      return 'from=share&mode=month&month=' + encodeURIComponent(this.month);
    }
    const q = this.query;
    let query = 'from=share&countryId=' + encodeURIComponent(q.countryId || '156') +
      '&place=' + encodeURIComponent(q.place) +
      '&countryZh=' + encodeURIComponent(q.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(q.provinceCode || '');
    if (q.filterYear) query += '&filterYear=' + encodeURIComponent(q.filterYear);
    if (q.district) query += '&district=' + encodeURIComponent(q.district);
    if (q.lon != null && q.lat != null) query += '&lon=' + q.lon + '&lat=' + q.lat;
    return query;
  },

  shareTitle() {
    const label = this.mode === 'year' ? '年度手账' : (this.mode === 'month' ? '月度手账' : '翻页手账');
    return (this.data.place || '旅行') + ' · ' + label;
  },

  onShareAppMessage() {
    if (this.data.invalidLink) {
      // 失效链接转发出去的也应是失效链接，而不是 mode=year&year= 这类空参数
      return { title: '星球手账 · 翻页手账', path: '/pages/flipbook/index?mode=year&year=invalid&from=share' };
    }
    return {
      title: this.shareTitle(),
      path: '/pages/flipbook/index?' + this.shareQuery()
    };
  },

  onShareTimeline() {
    if (this.data.invalidLink) {
      return { title: '星球手账 · 翻页手账', query: 'mode=year&year=invalid&from=share' };
    }
    return { title: this.shareTitle(), query: this.shareQuery() };
  }
});
