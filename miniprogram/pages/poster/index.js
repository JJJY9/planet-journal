const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const profileUtil = require('../../utils/profile');

function decode(value) {
  if (value == null) return '';
  try {
    return decodeURIComponent(value);
  } catch (e) {
    return String(value);
  }
}

function yearMonth(date) {
  return date ? date.replace(/-/g, '.').slice(0, 7) : '';
}

function roundRect(ctx, x, y, w, h, r) {
  const min = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + min, y);
  ctx.arcTo(x + w, y, x + w, y + h, min);
  ctx.arcTo(x + w, y + h, x, y + h, min);
  ctx.arcTo(x, y + h, x, y, min);
  ctx.arcTo(x, y, x + w, y, min);
  ctx.closePath();
}

function seeded(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

Page({
  data: {
    mode: 'city',
    year: '',
    place: '',
    countryZh: '',
    tripCount: 0,
    photoCount: 0,
    videoCount: 0,
    dateText: '',
    note: '',
    hint: '海报使用当前城市的本地照片生成，不会上传云端',
    author: '旅行者',
    ready: false,
    posterPath: '',
    saving: false
  },

  onLoad(options) {
    options = options || {};
    if (options.year) {
      this.loadYear(String(options.year));
      return;
    }
    const countryId = options.countryId || '';
    const place = decode(options.place);
    const countryZh = decode(options.countryZh);
    const lon = options.lon != null && options.lon !== '' ? Number(options.lon) : null;
    const lat = options.lat != null && options.lat !== '' ? Number(options.lat) : null;
    const raw = store.byDateDesc(store.byPlace(store.all(), countryId, place, lon, lat));
    const photos = [];
    let videoCount = 0;
    let note = '';
    const dates = [];
    for (let i = 0; i < raw.length; i++) {
      const v = raw[i];
      if (!note && v.note) note = v.note;
      videoCount += (v.videos || []).length;
      if (v.date) dates.push(v.date);
      const list = (v.photos || []).map(photoUtil.resolvePhotoPath).filter(Boolean);
      for (let j = 0; j < list.length && photos.length < 3; j++) photos.push(list[j]);
      if (photos.length < 3) {
        for (let j = 0; j < (v.videos || []).length && photos.length < 3; j++) {
          const thumb = v.videos[j].thumb ? photoUtil.resolvePhotoPath(v.videos[j].thumb) : '';
          if (thumb) photos.push(thumb);
        }
      }
    }
    dates.sort();
    const dateText = dates.length
      ? (dates[0] === dates[dates.length - 1] ? yearMonth(dates[0]) : yearMonth(dates[0]) + ' — ' + yearMonth(dates[dates.length - 1]))
      : '';
    this.query = {
      countryId: countryId,
      place: place,
      countryZh: countryZh,
      lon: lon,
      lat: lat
    };
    this.photoUrls = photos;
    this.setData({
      mode: 'city',
      place: place,
      countryZh: countryZh,
      tripCount: raw.length,
      photoCount: (raw.reduce((sum, v) => sum + (v.photos || []).length, 0)),
      videoCount: videoCount,
      dateText: dateText,
      note: note,
      hint: '海报使用当前城市的本地照片生成，不会上传云端',
      author: profileUtil.getProfile().name,
      ready: true
    });
  },

  loadYear(year) {
    const raw = store.byDateDesc(store.all().filter((v) => v && String(v.date || '').slice(0, 4) === year));
    const photos = [];
    const countries = {};
    const cities = {};
    const cityPhotos = {};
    let photoCount = 0;
    let videoCount = 0;
    for (let i = 0; i < raw.length; i++) {
      const v = raw[i];
      countries[v.countryId] = true;
      cities[v.countryId + '|' + v.place] = true;
      const list = (v.photos || []).map(photoUtil.resolvePhotoPath).filter(Boolean);
      photoCount += list.length;
      videoCount += (v.videos || []).length;
      const key = v.place || '';
      cityPhotos[key] = (cityPhotos[key] || 0) + list.length + (v.videos || []).length;
      for (let j = 0; j < list.length && photos.length < 3; j++) photos.push(list[j]);
      if (photos.length < 3) {
        for (let j = 0; j < (v.videos || []).length && photos.length < 3; j++) {
          const thumb = v.videos[j].thumb ? photoUtil.resolvePhotoPath(v.videos[j].thumb) : '';
          if (thumb) photos.push(thumb);
        }
      }
    }
    let topCity = '';
    let topCount = 0;
    Object.keys(cityPhotos).forEach((name) => {
      if (cityPhotos[name] > topCount) {
        topCount = cityPhotos[name];
        topCity = name;
      }
    });
    this.query = { year: year };
    this.photoUrls = photos;
    this.setData({
      mode: 'year',
      year: year,
      place: year,
      countryZh: '年度旅行报告',
      tripCount: raw.length,
      photoCount: photoCount,
      videoCount: videoCount,
      dateText: Object.keys(countries).length + ' 个国家 · ' + Object.keys(cities).length + ' 座城市',
      note: topCity ? '最常出现：' + topCity : '这一年，去过的地方都会发光。',
      hint: '海报使用 ' + year + ' 年的本地照片生成，不会上传云端',
      author: profileUtil.getProfile().name,
      ready: true
    });
  },

  onReady() {
    this.initCanvas();
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query.select('#poster').fields({ node: true, size: true }).exec((res) => {
      const item = res && res[0];
      if (!item || !item.node || !item.width) {
        setTimeout(() => this.initCanvas(), 120);
        return;
      }
      let dpr = 2;
      try {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        dpr = info.pixelRatio || 2;
      } catch (e) {}
      const canvas = item.node;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = item.width;
      this.height = item.height;
      this.dpr = dpr;
      canvas.width = Math.round(item.width * dpr);
      canvas.height = Math.round(item.height * dpr);
      this.ctx.scale(dpr, dpr);
      this.images = [];
      this.draw();
      const urls = this.photoUrls || [];
      this.imagesPending = urls.length;
      if (!urls.length) {
        setTimeout(() => this.exportPoster(), 80);
        return;
      }
      let pending = urls.length;
      for (let i = 0; i < urls.length; i++) {
        const img = canvas.createImage();
        img.onload = () => {
          this.images[i] = img;
          pending--;
          if (pending === 0) this.imagesPending = 0;
          this.draw();
          if (pending === 0) {
            this.posterPath = '';
            setTimeout(() => this.exportPoster(), 120);
          }
        };
        img.onerror = () => {
          pending--;
          if (pending === 0) this.imagesPending = 0;
          if (pending === 0) {
            this.posterPath = '';
            setTimeout(() => this.exportPoster(), 120);
          }
        };
        img.src = urls[i];
      }
    });
  },

  draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.width;
    const H = this.height;
    const pad = 34;
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createLinearGradient(0, 0, W * 0.6, H);
    bg.addColorStop(0, '#0B1029');
    bg.addColorStop(0.55, '#111A3D');
    bg.addColorStop(1, '#070811');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const rand = seeded(20261105);
    for (let i = 0; i < 52; i++) {
      const x = rand() * W;
      const y = rand() * H * 0.72;
      const r = 0.4 + rand() * 1.2;
      ctx.globalAlpha = 0.15 + rand() * 0.55;
      ctx.fillStyle = i % 5 === 0 ? '#8FF7FF' : i % 7 === 0 ? '#FFD9A8' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const glow = ctx.createRadialGradient(W * 0.82, H * 0.18, 4, W * 0.82, H * 0.18, W * 0.55);
    glow.addColorStop(0, 'rgba(255,107,26,0.22)');
    glow.addColorStop(1, 'rgba(255,107,26,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,217,138,0.8)';
    ctx.font = '600 10px sans-serif';
    ctx.fillText(this.data.mode === 'year' ? 'PLANET JOURNAL · 年度报告' : 'PLANET JOURNAL · 星球手账', pad, 42);

    ctx.fillStyle = '#F8F2E7';
    ctx.font = '800 34px sans-serif';
    ctx.fillText(this.data.place || '旅行手账', pad, 86);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '13px sans-serif';
    ctx.fillText((this.data.countryZh || '') + (this.data.dateText ? ' · ' + this.data.dateText : ''), pad, 108);

    ctx.fillStyle = '#FFC24D';
    ctx.fillRect(pad, 126, 36, 3);

    const statsY = 158;
    ctx.fillStyle = '#F8F2E7';
    ctx.font = '700 18px sans-serif';
    ctx.fillText(String(this.data.photoCount), pad, statsY);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '11px sans-serif';
    ctx.fillText('张照片', pad + (this.data.photoCount > 99 ? 42 : 30), statsY);

    ctx.fillStyle = '#F8F2E7';
    ctx.font = '700 18px sans-serif';
    ctx.fillText(String(this.data.videoCount), pad + 92, statsY);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '11px sans-serif';
    ctx.fillText('段视频', pad + 112, statsY);

    ctx.fillStyle = '#F8F2E7';
    ctx.font = '700 18px sans-serif';
    ctx.fillText(String(this.data.tripCount), pad + 186, statsY);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '11px sans-serif';
    ctx.fillText('次旅程', pad + 206, statsY);

    const photoX = pad;
    const photoY = 196;
    const photoW = W - pad * 2;
    const photoH = H * 0.34;

    ctx.save();
    ctx.translate(photoX + photoW / 2, photoY + photoH / 2);
    ctx.rotate(-0.022);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 12;
    roundRect(ctx, -photoW / 2, -photoH / 2, photoW, photoH, 12);
    ctx.fillStyle = '#FFFDF7';
    ctx.fill();
    ctx.restore();

    const inset = 9;
    const ix = photoX + inset;
    const iy = photoY + inset;
    const iw = photoW - inset * 2;
    const ih = photoH - inset * 2;
    const main = this.images && this.images[0];
    if (main && main.width) {
      this.drawCover(main, ix, iy, iw, ih, 7);
    } else {
      const g = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
      g.addColorStop(0, '#22336E');
      g.addColorStop(0.6, '#111A3D');
      g.addColorStop(1, '#FF6B1A');
      roundRect(ctx, ix, iy, iw, ih, 7);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = 'rgba(255,217,138,0.9)';
      ctx.font = '42px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✺', ix + iw / 2, iy + ih / 2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }

    const smallY = photoY + photoH + 20;
    const smallW = (W - pad * 2 - 18) / 3;
    const smallH = 70;
    const extras = [];
    for (let i = 1; i < 3; i++) {
      if (this.images && this.images[i] && this.images[i].width) extras.push(this.images[i]);
    }
    if (extras.length) {
      const totalW = extras.length * smallW + (extras.length - 1) * 9;
      const startX = (W - totalW) / 2;
      for (let i = 0; i < extras.length; i++) {
        const x = startX + i * (smallW + 9);
        ctx.save();
        ctx.translate(x + smallW / 2, smallY + smallH / 2);
        ctx.rotate((i % 2 === 0 ? 1 : -1) * 0.02);
        roundRect(ctx, -smallW / 2, -smallH / 2, smallW, smallH, 7);
        ctx.fillStyle = '#FFFDF7';
        ctx.fill();
        this.drawCover(extras[i], -smallW / 2 + 5, -smallH / 2 + 5, smallW - 10, smallH - 10, 4);
        ctx.restore();
      }
    }

    const noteY = extras.length ? smallY + smallH + 26 : photoY + photoH + 34;
    if (this.data.note) {
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = '13px sans-serif';
      const text = this.data.note.length > 26 ? this.data.note.slice(0, 26) + '…' : this.data.note;
      ctx.fillText('“' + text + '”', pad, noteY);
    }

    ctx.fillStyle = 'rgba(255,217,138,0.9)';
    ctx.font = '600 12px sans-serif';
    ctx.fillText('去过的地方，都会发光。', pad, H - 48);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '9px sans-serif';
    ctx.fillText('PLANET JOURNAL · ' + (this.data.place || '') +
      (this.data.author ? ' · by ' + this.data.author : ''), pad, H - 26);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillText('✦', W - pad, H - 28);
    ctx.textAlign = 'left';
  },

  drawCover(img, x, y, w, h, r) {
    const ctx = this.ctx;
    ctx.save();
    roundRect(ctx, x, y, w, h, r);
    ctx.clip();
    const iw = img.width;
    const ih = img.height;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
  },

  exportPoster(callback) {
    if (this.imagesPending > 0) {
      setTimeout(() => this.exportPoster(callback), 120);
      return;
    }
    if (!this.canvas) {
      if (callback) callback('');
      return;
    }
    if (this.posterPath && callback) {
      callback(this.posterPath);
      return;
    }
    wx.canvasToTempFilePath({
      canvas: this.canvas,
      x: 0,
      y: 0,
      width: this.width,
      height: this.height,
      destWidth: Math.round(this.width * this.dpr),
      destHeight: Math.round(this.height * this.dpr),
      success: (res) => {
        this.posterPath = res.tempFilePath;
        this.setData({ posterPath: this.posterPath });
        if (callback) callback(this.posterPath);
      },
      fail: () => {
        if (callback) callback('');
        else wx.showToast({ title: '海报生成失败', icon: 'none' });
      }
    });
  },

  saveToAlbum() {
    if (this.data.saving) return;
    this.setData({ saving: true });
    this.exportPoster((path) => {
      this.setData({ saving: false });
      if (!path) {
        wx.showToast({ title: '海报生成失败', icon: 'none' });
        return;
      }
      wx.saveImageToPhotosAlbum({
        filePath: path,
        success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
        fail: (err) => {
          const msg = (err && err.errMsg) || '';
          if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
            wx.showModal({
              title: '需要相册权限',
              content: '请在设置中允许保存图片到相册。',
              confirmText: '去设置',
              success: (res) => {
                if (res.confirm) wx.openSetting();
              }
            });
          } else {
            wx.showToast({ title: '保存失败，可长按预览保存', icon: 'none' });
            wx.previewImage({ urls: [path] });
          }
        }
      });
    });
  },

  previewPoster() {
    this.exportPoster((path) => {
      if (path) wx.previewImage({ urls: [path] });
    });
  },

  onShareAppMessage() {
    const q = this.query || {};
    if (this.data.mode === 'year') {
      return {
        title: (this.data.year || '') + ' · 年度旅行报告',
        path: '/pages/poster/index?year=' + encodeURIComponent(this.data.year || ''),
        imageUrl: this.data.posterPath || undefined
      };
    }
    let path = '/pages/poster/index?countryId=' + encodeURIComponent(q.countryId || '') +
      '&place=' + encodeURIComponent(q.place || '') +
      '&countryZh=' + encodeURIComponent(q.countryZh || '');
    if (q.lon != null && q.lat != null) path += '&lon=' + q.lon + '&lat=' + q.lat;
    return {
      title: (this.data.place || '我的') + ' · 星球手账',
      path: path,
      imageUrl: this.data.posterPath || undefined
    };
  }
});
