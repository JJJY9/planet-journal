const store = require('../../utils/store');
const WORLD = require('../../data/world');

function today() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}

function saveLocalFile(tempFilePath, index) {
  return new Promise((resolve) => {
    try {
      const fs = wx.getFileSystemManager();
      const dir = wx.env.USER_DATA_PATH + '/photos';
      try { fs.mkdirSync(dir, true); } catch (e) {}
      const filePath = dir + '/' + Date.now() + '_' + index + '.jpg';
      fs.saveFile({
        tempFilePath,
        filePath,
        success: (res) => resolve(res.savedFilePath || filePath),
        fail: () => resolve(tempFilePath)
      });
    } catch (e) {
      resolve(tempFilePath);
    }
  });
}

Page({
  data: {
    countries: [],
    countryIndex: -1,
    countryLabel: '选择国家 / 地区',
    place: '',
    date: today(),
    note: '',
    photos: [],
    saving: false
  },

  onLoad(options) {
    const countries = WORLD
      .map((c) => ({ id: c.id, zh: c.nz || c.n, en: c.n, lon: c.c[0], lat: c.c[1] }))
      .sort((a, b) => a.zh.localeCompare(b.zh, 'zh'));
    let index = -1;
    if (options && options.countryId) {
      index = countries.findIndex((c) => c.id === options.countryId);
    }
    let place = '';
    if (options && options.place) {
      try {
        place = decodeURIComponent(options.place);
      } catch (e) {
        place = options.place;
      }
    }
    let coords = null;
    if (options && options.lon != null && options.lat != null && options.lon !== '' && options.lat !== '') {
      const lon = Number(options.lon);
      const lat = Number(options.lat);
      if (isFinite(lon) && isFinite(lat)) coords = { lon: lon, lat: lat };
    }
    this.coords = coords;
    this.setData({
      countries,
      countryIndex: index,
      countryLabel: index >= 0 ? countries[index].zh : '选择国家 / 地区',
      place: place || this.data.place
    });
  },

  onCountryChange(e) {
    const index = Number(e.detail.value);
    this.coords = null;
    this.setData({
      countryIndex: index,
      countryLabel: this.data.countries[index].zh
    });
  },

  onPlace(e) { this.setData({ place: e.detail.value }); },
  onDate(e) { this.setData({ date: e.detail.value }); },
  onNote(e) { this.setData({ note: e.detail.value }); },

  choosePhotos() {
    const remain = 9 - this.data.photos.length;
    if (remain <= 0) {
      wx.showToast({ title: '最多 9 张照片', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (res) => {
        const added = (res.tempFiles || []).map((f) => f.tempFilePath);
        this.setData({ photos: this.data.photos.concat(added) });
      }
    });
  },

  removePhoto(e) {
    const index = Number(e.currentTarget.dataset.index);
    const photos = this.data.photos.slice();
    photos.splice(index, 1);
    this.setData({ photos });
  },

  previewPhoto(e) {
    const index = Number(e.currentTarget.dataset.index);
    wx.previewImage({
      urls: this.data.photos,
      current: this.data.photos[index]
    });
  },

  save() {
    const d = this.data;
    if (d.countryIndex < 0) {
      wx.showToast({ title: '先选一个国家', icon: 'none' });
      return;
    }
    if (!d.place.trim()) {
      wx.showToast({ title: '填一下城市或地点', icon: 'none' });
      return;
    }
    if (d.saving) return;
    this.setData({ saving: true });

    const country = d.countries[d.countryIndex];
    const pending = d.photos.map((path, i) => saveLocalFile(path, i));

    Promise.all(pending)
      .then((photos) => {
        store.add({
          id: country.id + '-' + Date.now(),
          countryId: country.id,
          countryZh: country.zh,
          countryEn: country.en,
          place: d.place.trim(),
          date: d.date,
          note: d.note.trim(),
          lon: this.coords ? this.coords.lon : country.lon,
          lat: this.coords ? this.coords.lat : country.lat,
          photos,
          createdAt: Date.now()
        });
        wx.showToast({ title: '点亮成功', icon: 'success', duration: 600 });
        setTimeout(() => {
          wx.navigateBack({
            fail: () => wx.switchTab({ url: '/pages/planet/index' })
          });
        }, 700);
      })
      .catch(() => {
        this.setData({ saving: false });
        wx.showToast({ title: '保存失败，再试一次', icon: 'none' });
      });
  }
});
