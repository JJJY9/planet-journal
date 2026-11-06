const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const profileUtil = require('../../utils/profile');
const levelUtil = require('../../utils/level');
const achievementsUtil = require('../../utils/achievements');
const privacyUtil = require('../../utils/privacy');

const COLORS = ['#FF6B1A', '#8FF7FF', '#FFD98A', '#FF3D5E', '#7C9CFF', '#3DD68C'];

function seeded(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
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

Page({
  data: {
    saving: false,
    posterPath: '',
    profileName: '旅行者',
    hint: '海报只使用本机数据生成，不会上传云端',
    privacyOpen: false
  },

  onLoad() {
    this.loadData();
  },

  onPrivacyChange(e) {
    this.setData({ privacyOpen: !!(e && e.detail && e.detail.open) });
  },

  loadData() {
    const visits = store.all();
    const stats = store.stats(visits);
    const profile = profileUtil.getProfile();
    const profileAvatar = profile.avatar && photoUtil.pathExists(profile.avatar)
      ? photoUtil.resolvePhotoPath(profile.avatar)
      : '';
    const by = {};
    for (let i = 0; i < visits.length; i++) {
      const v = visits[i];
      if (!by[v.countryId]) by[v.countryId] = { zh: v.countryZh || '', year: '' };
      const year = String(v.date || '').slice(0, 4);
      if (year > by[v.countryId].year) by[v.countryId].year = year;
    }
    const ids = Object.keys(by);
    const stamps = ids.slice(0, 6).map((id, i) => ({
      zh: by[id].zh,
      year: by[id].year || '—',
      color: COLORS[i % COLORS.length]
    }));
    let sinceYear = '';
    for (let i = 0; i < visits.length; i++) {
      const y = String(visits[i].date || '').slice(0, 4);
      if (y && (!sinceYear || y < sinceYear)) sinceYear = y;
    }
    this.canvasData = {
      stats: stats,
      stamps: stamps,
      badges: achievementsUtil.buildBadges(stats, visits),
      percent: Math.min(100, (stats.countries / 195) * 100),
      sinceYear: sinceYear || String(new Date().getFullYear()),
      level: levelUtil.travelerLevel(stats.countries),
      name: profile.name,
      initial: profileUtil.initialOf(profile.name),
      avatar: profileAvatar
    };
    this.setData({
      profileName: profile.name
    });
  },

  onReady() {
    this.initCanvas();
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query.select('#passport-poster').fields({ node: true, size: true }).exec((res) => {
      const item = res && res[0];
      if (!item || !item.node || !item.width || !item.height) {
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
      this.draw();
      const avatarUrl = this.canvasData && this.canvasData.avatar;
      this.avatarPending = !!avatarUrl;
      if (!avatarUrl) this.exportPoster();
      if (avatarUrl) {
        const img = canvas.createImage();
        img.onload = () => {
          this.avatarImg = img;
          this.avatarPending = false;
          this.posterPath = '';
          this.draw();
          this.exportPoster();
        };
        img.onerror = () => {
          this.avatarPending = false;
          this.exportPoster();
        };
        img.src = avatarUrl;
      }
    });
  },

  draw() {
    const ctx = this.ctx;
    if (!ctx || !this.canvasData) return;
    const W = this.width;
    const H = this.height;
    const data = this.canvasData;
    const pad = 24;
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createLinearGradient(0, 0, W * 0.7, H);
    bg.addColorStop(0, '#0B1029');
    bg.addColorStop(0.55, '#111A3D');
    bg.addColorStop(1, '#070811');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const rand = seeded(20261106);
    for (let i = 0; i < 64; i++) {
      const x = rand() * W;
      const y = rand() * H;
      const r = 0.4 + rand() * 1.1;
      ctx.globalAlpha = 0.14 + rand() * 0.5;
      ctx.fillStyle = i % 6 === 0 ? '#8FF7FF' : i % 9 === 0 ? '#FFD9A8' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const glow = ctx.createRadialGradient(W * 0.82, H * 0.14, 4, W * 0.82, H * 0.14, W * 0.6);
    glow.addColorStop(0, 'rgba(255,107,26,0.2)');
    glow.addColorStop(1, 'rgba(255,107,26,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,217,138,0.8)';
    ctx.font = '600 9px sans-serif';
    ctx.fillText('PLANET JOURNAL · PASSPORT', pad, 28);
    ctx.fillStyle = '#F8F2E7';
    ctx.font = '800 22px sans-serif';
    ctx.fillText('旅行护照', pad, 56);
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.font = '9px sans-serif';
    ctx.fillText('TRAVELER SINCE ' + data.sinceYear, pad, 72);

    const avatarX = pad + 38;
    const avatarY = 128;
    const avatarR = 38;
    if (this.avatarImg && this.avatarImg.width) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(avatarX, avatarY, avatarR, 0, Math.PI * 2);
      ctx.clip();
      const iw = this.avatarImg.width;
      const ih = this.avatarImg.height;
      const scale = Math.max((avatarR * 2) / iw, (avatarR * 2) / ih);
      ctx.drawImage(this.avatarImg, avatarX - (iw * scale) / 2, avatarY - (ih * scale) / 2, iw * scale, ih * scale);
      ctx.restore();
    } else {
      const av = ctx.createRadialGradient(avatarX - 12, avatarY - 14, 4, avatarX, avatarY, avatarR);
      av.addColorStop(0, '#FFD24A');
      av.addColorStop(0.6, '#FF6B1A');
      av.addColorStop(1, '#FF2E63');
      ctx.fillStyle = av;
      ctx.beginPath();
      ctx.arc(avatarX, avatarY, avatarR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F8F2E7';
      ctx.font = '700 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(data.initial, avatarX, avatarY + 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(avatarX, avatarY, avatarR, 0, Math.PI * 2);
    ctx.stroke();

    const nameX = avatarX + avatarR + 16;
    const nameChars = Array.from(data.name);
    const displayName = nameChars.length > 7 ? nameChars.slice(0, 7).join('') + '…' : data.name;
    ctx.fillStyle = '#F8F2E7';
    ctx.font = '800 22px sans-serif';
    ctx.fillText(displayName, nameX, 122);
    ctx.fillStyle = '#FFD98A';
    ctx.font = '600 13px sans-serif';
    ctx.fillText(data.level, nameX, 142);
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.font = '9px sans-serif';
    ctx.fillText('WORLD ' + data.percent.toFixed(1) + '% LIT', nameX, 158);

    const ringX = W - 58;
    const ringY = 128;
    const ringR = 34;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(ringX, ringY, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#FF7A18';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(ringX, ringY, ringR, -Math.PI / 2, -Math.PI / 2 + (data.percent / 100) * Math.PI * 2);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F8F2E7';
    ctx.font = '700 13px sans-serif';
    ctx.fillText(data.percent.toFixed(1) + '%', ringX, ringY + 1);
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.font = '7px sans-serif';
    ctx.fillText('世界点亮', ringX, ringY + 13);
    ctx.textAlign = 'left';

    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.moveTo(pad, 188);
    ctx.lineTo(W - pad, 188);
    ctx.stroke();

    const statY = 218;
    const labels = ['国家', '城市', '照片'];
    const values = [data.stats.countries, data.stats.cities, data.stats.photos];
    const colW = (W - pad * 2) / 3;
    for (let i = 0; i < 3; i++) {
      const x = pad + colW * i + colW / 2;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F8F2E7';
      ctx.font = '700 22px sans-serif';
      ctx.fillText(String(values[i]), x, statY);
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.font = '9px sans-serif';
      ctx.fillText(labels[i], x, statY + 15);
    }
    ctx.textAlign = 'left';

    const badgeTitleY = 264;
    ctx.fillStyle = 'rgba(255,217,138,0.8)';
    ctx.font = '600 11px sans-serif';
    ctx.fillText('旅行成就', pad, badgeTitleY);
    const gap = 8;
    const cardW = (W - pad * 2 - gap * 2) / 3;
    const cardH = 54;
    const startY = badgeTitleY + 12;
    for (let i = 0; i < data.badges.length && i < 9; i++) {
      const badge = data.badges[i];
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = pad + col * (cardW + gap);
      const y = startY + row * (cardH + gap);
      roundRect(ctx, x, y, cardW, cardH, 10);
      ctx.fillStyle = badge.unlocked ? 'rgba(255,205,100,0.14)' : 'rgba(255,255,255,0.04)';
      ctx.fill();
      ctx.strokeStyle = badge.unlocked ? 'rgba(255,205,100,0.45)' : 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = badge.unlocked ? '#FFD98A' : 'rgba(255,255,255,0.32)';
      ctx.font = '700 15px sans-serif';
      ctx.fillText(badge.icon, x + cardW / 2, y + 22);
      ctx.fillStyle = badge.unlocked ? '#F8F2E7' : 'rgba(255,255,255,0.35)';
      ctx.font = '9px sans-serif';
      ctx.fillText(badge.name, x + cardW / 2, y + 38);
      ctx.fillStyle = badge.unlocked ? 'rgba(255,217,138,0.7)' : 'rgba(255,255,255,0.24)';
      ctx.font = '7px sans-serif';
      ctx.fillText(badge.hint, x + cardW / 2, y + 48);
    }
    ctx.textAlign = 'left';

    const stampTitleY = startY + 3 * (cardH + gap) + 16;
    ctx.fillStyle = 'rgba(255,217,138,0.8)';
    ctx.font = '600 11px sans-serif';
    ctx.fillText('印章收藏', pad, stampTitleY);
    const stampStart = stampTitleY + 14;
    const stampCell = (W - pad * 2) / 3;
    for (let i = 0; i < data.stamps.length && i < 6; i++) {
      const stamp = data.stamps[i];
      const col = i % 3;
      const row = Math.floor(i / 3);
      const cx = pad + col * stampCell + stampCell / 2;
      const cy = stampStart + row * 56 + 22;
      ctx.beginPath();
      ctx.arc(cx, cy, 21, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8,12,34,0.55)';
      ctx.fill();
      ctx.strokeStyle = stamp.color;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = stamp.color;
      ctx.font = '700 9px sans-serif';
      const name = stamp.zh.length > 6 ? stamp.zh.slice(0, 6) : stamp.zh;
      ctx.fillText(name, cx, cy + 1);
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.font = '7px sans-serif';
      ctx.fillText(stamp.year, cx, cy + 11);
    }
    ctx.textAlign = 'left';

    ctx.fillStyle = 'rgba(255,217,138,0.9)';
    ctx.font = '600 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('去过的地方，都会发光。', W / 2, H - 32);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = '8px sans-serif';
    ctx.fillText('PLANET JOURNAL · ' + data.name, W / 2, H - 16);
    ctx.textAlign = 'left';
  },

  exportPoster(callback) {
    if (this.avatarPending) {
      setTimeout(() => this.exportPoster(callback), 100);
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
          if (privacyUtil.explain(err)) return;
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
      else wx.showToast({ title: '海报生成失败', icon: 'none' });
    });
  },

  onShareAppMessage() {
    return {
      title: this.data.profileName + ' 的旅行护照',
      path: '/pages/passport/index?from=share',
      imageUrl: this.data.posterPath || undefined
    };
  },

  onShareTimeline() {
    return {
      title: this.data.profileName + ' 的旅行护照',
      imageUrl: this.data.posterPath || undefined
    };
  }
});
