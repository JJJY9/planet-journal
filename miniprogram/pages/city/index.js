const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');

const DEG = Math.PI / 180;

function dateText(date) {
  return date ? date.replace(/-/g, '.') : '';
}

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
    countryId: '',
    countryZh: '',
    place: '',
    lon: null,
    lat: null,
    visits: [],
    totalPhotos: 0,
    totalVideos: 0,
    storageText: '',
    loaded: false
  },

  onLoad(options) {
    options = options || {};
    this.setData({
      countryId: options.countryId || '',
      countryZh: decode(options.countryZh),
      place: decode(options.place),
      lon: options.lon != null && options.lon !== '' ? Number(options.lon) : null,
      lat: options.lat != null && options.lat !== '' ? Number(options.lat) : null
    });
  },

  onShow() {
    this.load();
  },

  load() {
    const d = this.data;
    const raw = store.byPlace(store.all(), d.countryId, d.place, d.lon, d.lat);
    const visits = [];
    let totalPhotos = 0;
    let totalVideos = 0;
    for (let i = 0; i < raw.length; i++) {
      const v = raw[i];
      const notes = v.photoNotes || {};
      const photos = (v.photos || [])
        .map((path) => {
          const src = photoUtil.resolvePhotoPath(path);
          return src ? { src: src, path: path, note: notes[path] || '' } : null;
        })
        .filter(Boolean);
      const videos = (v.videos || []).map((item) => ({
        src: item.src,
        thumb: item.thumb ? photoUtil.resolvePhotoPath(item.thumb) : '',
        durationText: photoUtil.formatDuration(item.duration)
      }));
      totalPhotos += photos.length;
      totalVideos += videos.length;
      visits.push({
        id: v.id,
        date: dateText(v.date),
        note: v.note || '',
        photos: photos,
        videos: videos,
        photoCount: photos.length,
        videoCount: videos.length
      });
    }
    const usage = photoUtil.storageUsage();
    const countryZh = d.countryZh || (raw[0] && (raw[0].countryZh || '')) || '';
    this.setData({
      visits: visits,
      totalPhotos: totalPhotos,
      totalVideos: totalVideos,
      countryZh: countryZh,
      storageText: photoUtil.formatBytes(usage.bytes),
      loaded: true
    });
    if (countryZh) wx.setNavigationBarTitle({ title: d.place + ' · ' + countryZh });
    else wx.setNavigationBarTitle({ title: d.place || '旅程' });
  },

  previewPhoto(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit || !visit.photos.length) return;
    const urls = visit.photos.map((p) => p.src);
    wx.previewImage({
      urls: urls,
      current: (visit.photos[index] && visit.photos[index].src) || urls[0]
    });
  },

  photoActions(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit) return;
    const raw = store.get(visit.id);
    if (!raw || !raw.photos || !raw.photos[index]) return;
    const actions = [];
    if (index > 0) actions.push('设为封面');
    actions.push('写备注');
    actions.push('删除照片');
    wx.showActionSheet({
      itemList: actions,
      success: (res) => {
        const action = actions[res.tapIndex];
        if (action === '设为封面') {
          const photos = raw.photos.slice();
          const cover = photos.splice(index, 1)[0];
          photos.unshift(cover);
          store.update(raw.id, { photos: photos });
          this.load();
          wx.showToast({ title: '已设为封面', icon: 'success' });
        } else if (action === '写备注') {
          this.editPhotoNote(e);
        } else if (action === '删除照片') {
          this.removeMedia(e);
        }
      }
    });
  },

  editPhotoNote(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit) return;
    const raw = store.get(visit.id);
    if (!raw || !raw.photos || !raw.photos[index]) return;
    const path = raw.photos[index];
    const notes = Object.assign({}, raw.photoNotes || {});
    wx.showModal({
      title: '照片备注',
      editable: true,
      content: notes[path] || '',
      placeholderText: '这一张，想记住什么？',
      confirmText: '保存',
      success: (res) => {
        if (!res.confirm) return;
        const text = String(res.content || '').trim();
        if (text) notes[path] = text;
        else delete notes[path];
        store.update(raw.id, { photoNotes: notes });
        this.load();
        wx.showToast({ title: text ? '备注已保存' : '备注已清除', icon: 'success' });
      }
    });
  },

  previewVideo(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit || !visit.videos.length) return;
    const sources = visit.videos.map((v) => ({
      url: photoUtil.resolvePhotoPath(v.src),
      type: 'video',
      poster: v.thumb || undefined
    }));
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

  removeMedia(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const kind = e.currentTarget.dataset.kind;
    const visit = this.data.visits[vi];
    if (!visit) return;
    const raw = store.get(visit.id);
    if (!raw) return;
    const isVideo = kind === 'video';
    const count = isVideo ? (raw.videos || []).length : (raw.photos || []).length;
    if (index < 0 || index >= count) return;
    wx.showModal({
      title: isVideo ? '删除这段视频？' : '删除这张照片？',
      content: '会同时删除小程序本地保存的文件，无法恢复。',
      confirmText: '删除',
      confirmColor: '#D92B14',
      success: (res) => {
        if (!res.confirm) return;
        if (isVideo) {
          const videos = (raw.videos || []).slice();
          const removed = videos.splice(index, 1)[0];
          photoUtil.removeVideo(removed);
          store.update(raw.id, { videos: videos });
        } else {
          const photos = (raw.photos || []).slice();
          const removed = photos.splice(index, 1)[0];
          photoUtil.removePhoto(removed);
          const notes = Object.assign({}, raw.photoNotes || {});
          delete notes[removed];
          store.update(raw.id, { photos: photos, photoNotes: notes });
        }
        this.load();
        wx.showToast({ title: '已删除', icon: 'success' });
      }
    });
  },

  deleteVisit(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const visit = this.data.visits[vi];
    if (!visit) return;
    wx.showModal({
      title: '删除这段旅程？',
      content: '会同时删除 ' + visit.photoCount + ' 张照片、' + visit.videoCount + ' 段视频，无法恢复。',
      confirmText: '删除',
      confirmColor: '#D92B14',
      success: (res) => {
        if (!res.confirm) return;
        const raw = store.get(visit.id);
        if (raw) {
          for (let i = 0; i < (raw.photos || []).length; i++) photoUtil.removePhoto(raw.photos[i]);
          for (let i = 0; i < (raw.videos || []).length; i++) photoUtil.removeVideo(raw.videos[i]);
        }
        store.remove(visit.id);
        this.load();
        wx.showToast({ title: '旅程已删除', icon: 'success' });
      }
    });
  },

  editVisit(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const visit = this.data.visits[vi];
    if (!visit) return;
    wx.navigateTo({
      url: '/pages/add/index?visitId=' + encodeURIComponent(visit.id)
    });
  },

  goAdd() {
    const d = this.data;
    let url = '/pages/add/index?countryId=' + encodeURIComponent(d.countryId) +
      '&place=' + encodeURIComponent(d.place);
    if (d.lon != null && d.lat != null) url += '&lon=' + d.lon + '&lat=' + d.lat;
    wx.navigateTo({ url: url });
  },

  goPoster() {
    const d = this.data;
    let url = '/pages/poster/index?countryId=' + encodeURIComponent(d.countryId) +
      '&place=' + encodeURIComponent(d.place) +
      '&countryZh=' + encodeURIComponent(d.countryZh || '');
    if (d.lon != null && d.lat != null) url += '&lon=' + d.lon + '&lat=' + d.lat;
    wx.navigateTo({ url: url });
  },

  goBack() {
    wx.navigateBack({
      fail: () => wx.switchTab({ url: '/pages/planet/index' })
    });
  }
});
