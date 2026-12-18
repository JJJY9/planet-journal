const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const favoriteUtil = require('../../utils/favorites');
const booksUtil = require('../../utils/books');
const bookCover = require('../../utils/bookcover');
const lastBook = require('../../utils/lastbook');
const chinaUtil = require('../../utils/china');

function exists(text) {
  return typeof text === 'string' && text !== '' && photoUtil.pathExists(text);
}

function coverOf(visit) {
  const ordered = favoriteUtil.order(visit);
  const thumbs = visit.photoThumbs || {};
  for (let i = 0; i < ordered.length; i++) {
    // 照片路径可能是 constructor / __proto__ 等原型键，缩略图只认自有属性
    const thumb = Object.prototype.hasOwnProperty.call(thumbs, ordered[i]) && typeof thumbs[ordered[i]] === 'string'
      ? thumbs[ordered[i]]
      : '';
    // 恢复备份或清理缓存后本机文件可能已丢失：丢失的照片跳过，由后面的可用照片补位；
    // 缩略图丢失时退回原图，原图也不在才跳过，不让书封出现裂图
    if (exists(thumb)) {
      const src = photoUtil.resolvePhotoPath(thumb);
      if (src) return src;
    }
    if (exists(ordered[i])) {
      const src = photoUtil.resolvePhotoPath(ordered[i]);
      if (src) return src;
    }
  }
  const videos = photoUtil.effectiveVideos(visit.videos);
  for (let i = 0; i < videos.length; i++) {
    if (!exists(videos[i].thumb)) continue;
    const src = photoUtil.resolvePhotoPath(videos[i].thumb);
    if (src) return src;
  }
  return '';
}

Page({
  data: {
    books: [],
    allCount: 0,
    provinces: [],
    filterProvince: 'all',
    sortMode: 'recent',
    filteredEmpty: false,
    resume: null,
    totalPhotos: 0,
    totalVideos: 0,
    // 摘要只列实际存在的媒体类别（纯视频书架不再写「0 张照片」）
    mediaText: '',
    loaded: false,
    guest: false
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
    const visits = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    const allBooks = booksUtil.buildBooks(visits, coverOf, (book) => {
      const raw = bookCover.get(book.key);
      // 自定义封面文件可能已不在本机（恢复备份/清理缓存）：回退到默认封面，不显示裂图
      if (!raw || book.photoPaths.indexOf(raw) < 0 || !photoUtil.pathExists(raw)) return '';
      return photoUtil.resolvePhotoPath(raw);
    });
    this.allBooks = allBooks;
    const provinceMap = {};
    for (let i = 0; i < allBooks.length; i++) {
      const book = allBooks[i];
      if (!book.provinceCode) continue;
      if (!provinceMap[book.provinceCode]) {
        provinceMap[book.provinceCode] = {
          code: book.provinceCode,
          name: book.provinceName || book.provinceCode,
          count: 0
        };
      }
      provinceMap[book.provinceCode].count++;
    }
    const provinces = Object.keys(provinceMap).map((code) => provinceMap[code]);
    provinces.sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh'));
    let filterProvince = this.data.filterProvince;
    // 筛选栏只在至少两个省份有书时显示；只剩一个省份时旧筛选会让境外/未归类小书消失且没有入口切回「全部」
    if (filterProvince !== 'all' && (provinces.length <= 1 || !provinceMap[filterProvince])) filterProvince = 'all';
    let resume = lastBook.get();
    if (!allBooks.length || !lastBook.isValid(resume, allBooks, visits)) {
      if (!this.fromShare) lastBook.clear();
      resume = null;
    }
    // 异常存储里 name 不是字符串时 get() 归一为空串：按路径补回可读书名，恢复卡片不出现空书名与残缺读屏标签
    if (resume) resume.name = lastBook.displayName(resume);
    this.setData({
      allCount: allBooks.length,
      provinces: provinces,
      filterProvince: filterProvince,
      resume: resume,
      guest: !!this.fromShare && visits.length === 0
    }, () => this.applyView());
  },

  applyView() {
    const filtered = booksUtil.filterBooks(this.allBooks, this.data.filterProvince);
    const books = booksUtil.sortBooks(filtered, this.data.sortMode);
    let totalPhotos = 0;
    let totalVideos = 0;
    for (let i = 0; i < books.length; i++) {
      totalPhotos += books[i].photoCount;
      totalVideos += books[i].videoCount;
    }
    this.setData({
      books: books,
      totalPhotos: totalPhotos,
      totalVideos: totalVideos,
      mediaText: photoUtil.mediaCountText(totalPhotos, totalVideos),
      filteredEmpty: this.allBooks.length > 0 && books.length === 0,
      loaded: true
    });
  },

  selectProvince(e) {
    const code = e.currentTarget.dataset.code || 'all';
    if (code === this.data.filterProvince) return;
    this.setData({ filterProvince: code }, () => this.applyView());
  },

  selectSort(e) {
    const mode = e.currentTarget.dataset.mode || 'recent';
    if (mode === this.data.sortMode) return;
    this.setData({ sortMode: mode }, () => this.applyView());
  },

  clearFilter() {
    this.setData({ filterProvince: 'all' }, () => this.applyView());
  },

  openResume() {
    const resume = this.data.resume;
    if (!resume || !resume.path) return;
    let url = resume.path;
    if (this.fromShare) url += (url.indexOf('?') >= 0 ? '&' : '?') + 'from=share';
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '这本小书暂时打不开', icon: 'none' })
    });
  },

  onResumeCoverError() {
    if (this.data.resume && this.data.resume.cover) this.setData({ 'resume.cover': '' });
  },

  openBook(e) {    const index = Number(e.currentTarget.dataset.index);
    const book = this.data.books[index];
    if (!book) return;
    const placeValue = book.place !== undefined ? book.place : book.name;
    // 只有地级市小书在翻页手账里走地级市解析分支；未归类地点、境外与省级小书按地点名精确匹配，
    // 不传坐标，避免翻页手账按坐标兜底把附近其他书名的旅程并进来（与空地点小书口径一致）
    const prefectureBook = book.provinceCode ? chinaUtil.prefectureByName(book.provinceCode, placeValue) : null;
    let url = '/pages/flipbook/index?countryId=' + encodeURIComponent(book.countryId) +
      '&place=' + encodeURIComponent(placeValue) +
      '&countryZh=' + encodeURIComponent(book.countryZh) +
      '&provinceCode=' + encodeURIComponent(book.provinceCode || '');
    if (prefectureBook && placeValue && book.lon != null && book.lat != null) url += '&lon=' + book.lon + '&lat=' + book.lat;
    if (this.fromShare) url += '&from=share';
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '小书暂时打不开', icon: 'none' })
    });
  },

  goChina() {
    wx.switchTab({
      url: '/pages/china/index',
      fail: () => wx.reLaunch({ url: '/pages/china/index' })
    });
  },

  onShareAppMessage() {
    return {
      title: '我的翻页小书 · 把旅行翻成一本小书',
      path: '/pages/books/index?from=share'
    };
  },

  onShareTimeline() {
    return { title: '我的翻页小书 · 把旅行翻成一本小书', query: 'from=share' };
  }
});
