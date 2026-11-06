const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const favoriteUtil = require('../../utils/favorites');
const booksUtil = require('../../utils/books');
const bookCover = require('../../utils/bookcover');

function coverOf(visit) {
  const ordered = favoriteUtil.order(visit);
  const thumbs = visit.photoThumbs || {};
  for (let i = 0; i < ordered.length; i++) {
    const src = photoUtil.resolvePhotoPath(thumbs[ordered[i]] || ordered[i]);
    if (src) return src;
  }
  const videos = visit.videos || [];
  for (let i = 0; i < videos.length; i++) {
    if (!videos[i] || !videos[i].thumb) continue;
    const src = photoUtil.resolvePhotoPath(videos[i].thumb);
    if (src) return src;
  }
  return '';
}

Page({
  data: {
    books: [],
    totalPhotos: 0,
    totalVideos: 0,
    loaded: false
  },

  onShow() {
    this.load();
  },

  load() {
    const visits = store.all();
    const books = booksUtil.buildBooks(visits, coverOf, (book) => {
      const raw = bookCover.get(book.key);
      if (!raw || book.photoPaths.indexOf(raw) < 0) return '';
      return photoUtil.resolvePhotoPath(raw);
    });
    let totalPhotos = 0;
    let totalVideos = 0;
    for (let i = 0; i < books.length; i++) {
      totalPhotos += books[i].photoCount;
      totalVideos += books[i].videoCount;
    }
    this.setData({ books: books, totalPhotos: totalPhotos, totalVideos: totalVideos, loaded: true });
  },

  openBook(e) {
    const index = Number(e.currentTarget.dataset.index);
    const book = this.data.books[index];
    if (!book) return;
    let url = '/pages/flipbook/index?countryId=' + encodeURIComponent(book.countryId) +
      '&place=' + encodeURIComponent(book.name) +
      '&countryZh=' + encodeURIComponent(book.countryZh) +
      '&provinceCode=' + encodeURIComponent(book.provinceCode || '');
    if (book.lon != null && book.lat != null) url += '&lon=' + book.lon + '&lat=' + book.lat;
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
      path: '/pages/books/index'
    };
  },

  onShareTimeline() {
    return { title: '我的翻页小书 · 把旅行翻成一本小书' };
  }
});
