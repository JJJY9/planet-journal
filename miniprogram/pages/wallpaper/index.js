const store = require('../../utils/store');
const profileUtil = require('../../utils/profile');
const privacyUtil = require('../../utils/privacy');
const WORLD = require('../../data/world');

const BY_ID = {};
for (let i = 0; i < WORLD.length; i++) BY_ID[WORLD[i].id] = WORLD[i];

function seeded(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function globePoint(lon, lat, rotation, cx, cy, radius) {
  const DEG = Math.PI / 180;
  const phi = lat * DEG;
  const lambda = (lon - rotation) * DEG;
  const x = Math.cos(phi) * Math.sin(lambda);
  const y = Math.sin(phi);
  const z = Math.cos(phi) * Math.cos(lambda);
  if (z <= 0.02) return null;
  return [cx + radius * x, cy - radius * (y * 0.92 + z * 0.18), z];
}

Page({
  data: {
    year: String(new Date().getFullYear()),
    countryTotal: WORLD.filter((c) => c.id !== '158').length,
    stats: { countries: 0, cities: 0, photos: 0, videos: 0 },
    countryNames: [],
    author: '旅行者',
    posterPath: '',
    saving: false,
    guest: false,
    guestFromShare: false,
    privacyOpen: false
  },

  onLoad(options) {
    options = options || {};
    this.fromShare = options.from === 'share';
    const allVisits = store.all();
    const visits = this.fromShare ? store.realVisits(allVisits) : allVisits;
    const stats = store.stats(visits);
    if (!visits.length) {
      this.setData({ guest: true, guestFromShare: this.fromShare, ready: true });
      return;
    }
    const ids = {};
    for (let i = 0; i < visits.length; i++) ids[visits[i].countryId] = true;
    const names = [];
    Object.keys(ids).forEach((id) => {
      const c = BY_ID[id];
      if (c) names.push(c.nz || c.n);
    });
    let year = '';
    for (let i = 0; i < visits.length; i++) {
      const y = String(visits[i].date || '').slice(0, 4);
      if (y > year) year = y;
    }
    this.visitedIds = Object.keys(ids);
    this.setData({
      year: year || String(new Date().getFullYear()),
      stats: stats,
      countryNames: names.slice(0, 10),
      author: profileUtil.getProfile().name,
      ready: true
    });
  },

  onReady() {
    if (this.data.guest) return;
    this.initCanvas();
  },

  onPrivacyChange(e) {
    this.setData({ privacyOpen: !!(e && e.detail && e.detail.open) });
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query.select('#wallpaper').fields({ node: true, size: true }).exec((res) => {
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
      this.draw();
      setTimeout(() => this.exportPoster(), 120);
    });
  },

  draw() {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createLinearGradient(0, 0, W * 0.5, H);
    bg.addColorStop(0, '#080B1E');
    bg.addColorStop(0.5, '#101B42');
    bg.addColorStop(1, '#05060D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const rand = seeded(20261105);
    for (let i = 0; i < 80; i++) {
      const x = rand() * W;
      const y = rand() * H;
      const r = 0.4 + rand() * 1.3;
      ctx.globalAlpha = 0.12 + rand() * 0.55;
      ctx.fillStyle = i % 6 === 0 ? '#8FF7FF' : i % 9 === 0 ? '#FFD9A8' : '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,217,138,0.82)';
    ctx.font = '600 9px sans-serif';
    ctx.fillText('PLANET JOURNAL · 足迹壁纸', W / 2, 38);

    ctx.fillStyle = '#F8F2E7';
    ctx.font = '800 36px sans-serif';
    ctx.fillText(this.data.year, W / 2, 84);
    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.font = '11px sans-serif';
    ctx.fillText('MY PLANET', W / 2, 104);

    const cx = W / 2;
    const cy = H * 0.34;
    const radius = W * 0.41;
    const glow = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 1.35);
    glow.addColorStop(0, 'rgba(61,242,224,0.13)');
    glow.addColorStop(0.6, 'rgba(74,111,224,0.1)');
    glow.addColorStop(1, 'rgba(61,242,224,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, cy - radius * 1.5, W, radius * 3);

    const sphere = ctx.createRadialGradient(cx - radius * 0.35, cy - radius * 0.35, radius * 0.1, cx, cy, radius);
    sphere.addColorStop(0, '#2A4590');
    sphere.addColorStop(0.55, '#13245A');
    sphere.addColorStop(1, '#080D24');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = sphere;
    ctx.fill();
    ctx.strokeStyle = 'rgba(143,247,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(143,247,255,0.12)';
    ctx.lineWidth = 0.7;
    for (let i = -2; i <= 2; i++) {
      const y = cy + (radius * i) / 3;
      const half = Math.sqrt(Math.max(0, radius * radius - (y - cy) * (y - cy)));
      ctx.beginPath();
      ctx.moveTo(cx - half, y);
      ctx.lineTo(cx + half, y);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const x = cx - radius + (radius * 2 * i) / 5;
      const half = Math.sqrt(Math.max(0, radius * radius - (x - cx) * (x - cx)));
      ctx.beginPath();
      ctx.moveTo(x, cy - half);
      ctx.lineTo(x, cy + half);
      ctx.stroke();
    }
    ctx.restore();

    const rotation = 105;
    const visited = this.visitedIds || [];
    for (let i = 0; i < visited.length; i++) {
      const country = BY_ID[visited[i]];
      if (!country || !country.c) continue;
      const p = globePoint(country.c[0], country.c[1], rotation, cx, cy, radius);
      if (!p) {
        const phi = country.c[1] * Math.PI / 180;
        const lambda = (country.c[0] - rotation) * Math.PI / 180;
        const x = Math.cos(phi) * Math.sin(lambda);
        const y = Math.sin(phi);
        const len = Math.sqrt(x * x + y * y) || 1;
        const ex = cx + (x / len) * radius * 0.96;
        const ey = cy - (y / len) * radius * 0.96;
        ctx.fillStyle = 'rgba(255,194,77,0.35)';
        ctx.beginPath();
        ctx.arc(ex, ey, 1.8, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const alpha = 0.45 + p[2] * 0.5;
      ctx.fillStyle = 'rgba(255,194,77,' + alpha.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(p[0], p[1], 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,194,77,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p[0], p[1], 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    const statsY = H * 0.64;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '10px sans-serif';
    ctx.fillText('COUNTRIES · CITIES · PHOTOS', W / 2, statsY - 28);
    ctx.fillStyle = '#F8F2E7';
    ctx.font = '700 24px sans-serif';
    ctx.fillText(
      this.data.stats.countries + ' 国  ' + this.data.stats.cities + ' 城',
      W / 2,
      statsY
    );
    ctx.fillStyle = 'rgba(255,217,138,0.85)';
    ctx.font = '12px sans-serif';
    ctx.fillText(
      this.data.stats.photos + ' 张照片' + (this.data.stats.videos ? ' · ' + this.data.stats.videos + ' 段视频' : ''),
      W / 2,
      statsY + 26
    );

    const names = this.data.countryNames || [];
    if (names.length) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '11px sans-serif';
      const lines = [names.slice(0, 5).join(' · '), names.slice(5, 10).join(' · ')].filter(Boolean);
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], W / 2, H * 0.75 + i * 22);
      }
    }

    ctx.fillStyle = 'rgba(255,217,138,0.9)';
    ctx.font = '600 12px sans-serif';
    ctx.fillText('去过的地方，都会发光。', W / 2, H - 52);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = '9px sans-serif';
    ctx.fillText('PLANET JOURNAL' + (this.data.author ? ' · by ' + this.data.author : ''), W / 2, H - 30);
  },

  exportPoster(callback) {
    if (!this.canvas) {
      if (callback) callback('');
      return;
    }
    if (this.data.posterPath && callback) {
      callback(this.data.posterPath);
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
        this.setData({ posterPath: res.tempFilePath });
        if (callback) callback(res.tempFilePath);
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
        wx.showToast({ title: '壁纸生成失败', icon: 'none' });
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

  goPlanet() {
    wx.switchTab({ url: '/pages/planet/index' });
  },

  openHelp() {
    wx.navigateTo({
      url: '/pages/help/index',
      fail: () => wx.showToast({ title: '使用说明暂时不可用', icon: 'none' })
    });
  },

  onShareAppMessage() {
    return {
      title: '星球手账 · 把走过的世界做成壁纸',
      path: '/pages/wallpaper/index?from=share',
      imageUrl: this.data.posterPath || undefined
    };
  }
});
