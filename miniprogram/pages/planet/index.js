const geo = require('../../utils/geo');
const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const memoryUtil = require('../../utils/memory');
const onboarding = require('../../utils/onboarding');
const favoriteUtil = require('../../utils/favorites');
const WORLD = require('../../data/world');

const BY_ID = {};
for (let i = 0; i < WORLD.length; i++) BY_ID[WORLD[i].id] = WORLD[i];

const HOME = { lon: 116.4, lat: 39.9 };
const STAR_COLORS = ['#FFFFFF', '#CFE0FF', '#8FF7FF', '#FFD9A8'];
const AUTO_ROTATE_MS = 10000;

function formatNum(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function monthText(date) {
  return date ? date.replace(/-/g, '.').slice(0, 7) : '';
}

Page({
  data: {
    safeTop: 20,
    rightPad: 20,
    stats: { countries: 0, cities: 0, photos: 0, videos: 0 },
    recent: null,
    memory: null,
    demoMode: false,
    demoOnly: false,
    demoCount: 0
  },

  onLoad() {
    let info = {};
    try {
      info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    } catch (e) {}
    let rightPad = 20;
    try {
      const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      const winW = info.windowWidth || 375;
      if (menu && menu.left) rightPad = Math.max(20, winW - menu.left + 6);
    } catch (e) {}
    this.setData({ safeTop: info.statusBarHeight || 20, rightPad: rightPad });
    this.state = {
      rot: 108 * geo.DEG,
      tilt: 20 * geo.DEG,
      visits: [],
      pins: [],
      visited: {},
      recentId: '',
      dragging: false,
      lastX: 0,
      startX: 0,
      startY: 0,
      startTime: 0,
      moved: false,
      lastTime: 0,
      lastDraw: 0,
      ripples: [],
      resumeAt: 0,
      autoUntil: Date.now() + AUTO_ROTATE_MS,
      hidden: false,
      alive: true
    };
    this.loopRunning = false;
    this.loopToken = 0;
    this.rafId = null;
    this.loadData();
    this.maybeWelcome();
  },

  maybeWelcome() {
    if (this.welcomeShown || onboarding.hasWelcomed()) return;
    this.welcomeShown = true;
    setTimeout(() => {
      if (onboarding.hasWelcomed()) return;
      wx.navigateTo({
        url: '/pages/welcome/index',
        fail: () => {}
      });
    }, 350);
  },

  onShow() {
    if (!this.state) return;
    this.state.hidden = false;
    this.state.autoUntil = Date.now() + AUTO_ROTATE_MS;
    this.loadData();
    if (this.globe) this.startLoop();
  },

  onReady() {
    this.initCanvas();
  },

  onHide() {
    if (!this.state) return;
    this.state.hidden = true;
    this.stopLoop();
  },

  onUnload() {
    if (!this.state) return;
    this.state.alive = false;
    this.stopLoop();
  },

  loadData() {
    const visits = store.all();
    const stats = store.stats(visits);
    const recentRaw = store.recent(visits);
    const visited = {};
    const pins = [];
    for (let i = 0; i < visits.length; i++) {
      const v = visits[i];
      visited[v.countryId] = true;
      if (!isFinite(v.lon) || !isFinite(v.lat)) continue;
      pins.push({
        id: v.id,
        countryId: v.countryId,
        lon: v.lon,
        lat: v.lat,
        place: v.place,
        dateText: monthText(v.date),
        phase: i
      });
    }
    let recent = null;
    if (recentRaw) {
      const photos = recentRaw.photos || [];
      const videos = recentRaw.videos || [];
      const photoThumbs = recentRaw.photoThumbs || {};
      const thumbs = favoriteUtil.order(recentRaw)
        .map((p) => ({ src: photoUtil.resolvePhotoPath(photoThumbs[p] || p), video: false }))
        .concat(videos.map((v) => ({ src: v.thumb ? photoUtil.resolvePhotoPath(v.thumb) : '', video: true })))
        .filter((t) => t.src)
        .slice(0, 3)
        .map((t, i) => ({ src: t.src, video: t.video, key: i + '-' + t.src }));
      recent = {
        id: recentRaw.id,
        countryId: recentRaw.countryId,
        place: recentRaw.place,
        countryZh: recentRaw.countryZh,
        lon: recentRaw.lon,
        lat: recentRaw.lat,
        dateText: monthText(recentRaw.date),
        note: recentRaw.note,
        thumbs: thumbs,
        photoCount: photos.length,
        videoCount: videos.length
      };
    }
    this.state.visits = visits;
    this.state.visited = visited;
    this.state.pins = pins;
    this.state.recentId = recent ? recent.id : '';
    const demoCount = visits.filter((v) => String(v.id || '').indexOf('seed-') === 0).length;
    this.setData({
      stats: {
        countries: stats.countries,
        cities: stats.cities,
        photos: formatNum(stats.photos),
        videos: formatNum(stats.videos || 0)
      },
      recent,
      memory: this.buildMemory(visits),
      demoMode: demoCount > 0,
      demoOnly: demoCount > 0 && demoCount === visits.length,
      demoCount: demoCount
    });
  },

  buildMemory(visits) {
    const match = memoryUtil.findOnThisDay(visits, new Date());
    if (!match) return null;
    const v = match.visit;
    const ordered = favoriteUtil.order(v);
    const thumbs = v.photoThumbs || {};
    const photos = ordered.map(photoUtil.resolvePhotoPath).filter(Boolean);
    const videos = v.videos || [];
    let cover = '';
    for (let i = 0; i < ordered.length; i++) {
      const src = photoUtil.resolvePhotoPath(thumbs[ordered[i]] || ordered[i]);
      if (src) {
        cover = src;
        break;
      }
    }
    if (!cover && videos[0] && videos[0].thumb) cover = photoUtil.resolvePhotoPath(videos[0].thumb);
    return {
      id: v.id,
      countryId: v.countryId,
      place: v.place || '旅行足迹',
      countryZh: v.countryZh || '',
      lon: v.lon,
      lat: v.lat,
      yearsAgo: match.yearsAgo,
      dateText: match.dateText,
      cover: cover,
      photoCount: photos.length,
      videoCount: videos.length
    };
  },

  initCanvas() {
    if (this.globe) return;
    const query = wx.createSelectorQuery().in(this);
    query.select('#globe').fields({ node: true, size: true, rect: true }).exec((res) => {
      const item = res && res[0];
      if (!item || !item.node || !item.width || !item.height) {
        setTimeout(() => this.initCanvas(), 150);
        return;
      }
      this.canvasRect = { left: item.left || 0, top: item.top || 0 };
      const canvas = item.node;
      const ctx = canvas.getContext('2d');
      let dpr = 2;
      try {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        dpr = info.pixelRatio || 2;
      } catch (e) {}
      const width = item.width;
      const height = item.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.scale(dpr, dpr);
      this.globe = {
        canvas,
        ctx,
        width,
        height,
        cx: width / 2,
        cy: height * 0.4,
        R: Math.min(width * 0.43, height * 0.3)
      };
      this.stars = [];
      for (let i = 0; i < 100; i++) {
        this.stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: 0.4 + Math.random() * 1.3,
          a: 0.12 + Math.random() * 0.5,
          p: Math.random() * Math.PI * 2,
          c: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)]
        });
      }
      this.state.lastTime = Date.now();
      this.state.autoUntil = Date.now() + AUTO_ROTATE_MS;
      console.log('[planet] canvas ready', width, height);
      this.startLoop();
    });
  },

  startLoop() {
    if (!this.state || !this.state.alive || !this.globe || this.state.hidden) return;
    if (this.loopRunning) return;
    this.loopRunning = true;
    this.loopToken = (this.loopToken || 0) + 1;
    this.state.lastTime = Date.now();
    this.loop(this.loopToken);
  },

  stopLoop() {
    this.loopRunning = false;
    this.loopToken = (this.loopToken || 0) + 1;
    if (this.rafId && this.globe && this.globe.canvas && this.globe.canvas.cancelAnimationFrame) {
      try {
        this.globe.canvas.cancelAnimationFrame(this.rafId);
      } catch (e) {}
    }
    this.rafId = null;
  },

  loop(token) {
    if (!this.state || !this.state.alive || !this.globe || token !== this.loopToken) {
      if (token === this.loopToken) this.loopRunning = false;
      return;
    }
    const st = this.state;
    const now = Date.now();
    const dt = Math.min(64, now - (st.lastTime || now));
    st.lastTime = now;

    const hasRipple = st.ripples && st.ripples.length > 0;
    const auto = now < (st.autoUntil || 0);
    const animating = st.dragging || hasRipple || auto;

    // 空闲后彻底停下 RAF：省电，等触摸或切回页面再唤醒
    if (st.hidden || !animating) {
      this.stopLoop();
      return;
    }

    if (!st.dragging && auto && now > st.resumeAt) {
      st.rot += 0.000035 * dt;
    }

    const interval = st.dragging ? 32 : 46;
    if (now - st.lastDraw >= interval) {
      st.lastDraw = now;
      this.draw(now);
    }

    const canvas = this.globe.canvas;
    this.rafId = canvas.requestAnimationFrame(() => this.loop(token));
  },

  currentProjection() {
    if (!this.globe) return null;
    const g = this.globe;
    return {
      rot: this.state.rot,
      tilt: this.state.tilt,
      cx: g.cx,
      cy: g.cy,
      R: g.R
    };
  },

  draw(now) {
    const g = this.globe;
    const ctx = g.ctx;
    const st = this.state;
    const p = this.currentProjection();
    this.proj = p;

    ctx.clearRect(0, 0, g.width, g.height);

    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      ctx.globalAlpha = s.a * (0.65 + 0.35 * Math.sin(now / 1600 + s.p));
      ctx.fillStyle = s.c;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    let grad = ctx.createRadialGradient(g.cx, g.cy, g.R * 0.86, g.cx, g.cy, g.R * 1.32);
    grad.addColorStop(0, 'rgba(61,242,224,0.16)');
    grad.addColorStop(0.5, 'rgba(61,242,224,0.05)');
    grad.addColorStop(1, 'rgba(61,242,224,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(g.cx, g.cy, g.R * 1.32, 0, Math.PI * 2);
    ctx.fill();

    grad = ctx.createRadialGradient(
      g.cx - g.R * 0.35,
      g.cy - g.R * 0.42,
      g.R * 0.08,
      g.cx,
      g.cy,
      g.R
    );
    grad.addColorStop(0, '#2A4BC8');
    grad.addColorStop(0.55, '#122568');
    grad.addColorStop(1, '#060A22');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(g.cx, g.cy, g.R, 0, Math.PI * 2);
    ctx.fill();

    this.drawGraticule(ctx, p);
    for (let i = 0; i < WORLD.length; i++) {
      this.drawCountry(ctx, WORLD[i], p, st);
    }
    this.drawArcs(ctx, p, st);
    this.drawPins(ctx, p, st, now);
    this.drawRipples(ctx, st, now);

    ctx.strokeStyle = 'rgba(150,220,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(g.cx, g.cy, g.R, 0, Math.PI * 2);
    ctx.stroke();
  },

  drawGraticule(ctx, p) {
    ctx.strokeStyle = 'rgba(150,190,255,0.14)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let lon = -180; lon < 180; lon += 30) {
      let open = false;
      for (let lat = -90; lat <= 90; lat += 6) {
        const q = geo.project(lon, lat, p);
        if (q[2] > 0.02) {
          if (!open) { ctx.moveTo(q[0], q[1]); open = true; }
          else ctx.lineTo(q[0], q[1]);
        } else open = false;
      }
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      let open = false;
      for (let lon = -180; lon <= 180; lon += 6) {
        const q = geo.project(lon, lat, p);
        if (q[2] > 0.02) {
          if (!open) { ctx.moveTo(q[0], q[1]); open = true; }
          else ctx.lineTo(q[0], q[1]);
        } else open = false;
      }
    }
    ctx.stroke();
  },

  drawCountry(ctx, c, p, st) {
    const visited = !!st.visited[c.id];
    ctx.beginPath();
    const rings = c.p;
    for (let k = 0; k < rings.length; k++) {
      const flat = rings[k];
      let open = false;
      for (let i = 0; i < flat.length; i += 2) {
        const q = geo.project(flat[i], flat[i + 1], p);
        if (q[2] > 0.02) {
          if (!open) { ctx.moveTo(q[0], q[1]); open = true; }
          else ctx.lineTo(q[0], q[1]);
        } else open = false;
      }
    }
    if (visited) {
      ctx.fillStyle = 'rgba(255,122,24,0.30)';
      ctx.strokeStyle = 'rgba(255,174,60,0.95)';
      ctx.lineWidth = 0.8;
      ctx.shadowColor = 'rgba(255,122,24,0.7)';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = 'rgba(22,32,80,0.95)';
      ctx.strokeStyle = 'rgba(120,170,255,0.45)';
      ctx.lineWidth = 0.5;
      ctx.fill();
      ctx.stroke();
    }
  },

  drawArcs(ctx, p, st) {
    if (!st.pins.length) return;
    const home = geo.project(HOME.lon, HOME.lat, p);
    if (home[2] <= 0.06) return;
    ctx.save();
    ctx.setLineDash([3, 5]);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = 'rgba(90,245,255,0.5)';
    const max = Math.min(st.pins.length, 8);
    for (let i = 0; i < max; i++) {
      const q = geo.project(st.pins[i].lon, st.pins[i].lat, p);
      if (q[2] <= 0.06) continue;
      const dx = q[0] - home[0];
      const dy = q[1] - home[1];
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 12) continue;
      const mx = (home[0] + q[0]) / 2 - (dy / len) * len * 0.18;
      const my = (home[1] + q[1]) / 2 + (dx / len) * len * 0.18;
      ctx.beginPath();
      ctx.moveTo(home[0], home[1]);
      ctx.quadraticCurveTo(mx, my, q[0], q[1]);
      ctx.stroke();
    }
    ctx.restore();
  },

  drawPins(ctx, p, st, now) {
    for (let i = 0; i < st.pins.length; i++) {
      const pin = st.pins[i];
      const q = geo.project(pin.lon, pin.lat, p);
      if (q[2] <= 0.04) continue;
      const pulse = 0.5 + 0.5 * Math.sin(now / 650 + i * 1.3);
      const halo = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], 14 + pulse * 7);
      halo.addColorStop(0, 'rgba(255,150,40,0.7)');
      halo.addColorStop(1, 'rgba(255,107,26,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(q[0], q[1], 14 + pulse * 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF0C2';
      ctx.beginPath();
      ctx.arc(q[0], q[1], 2.6, 0, Math.PI * 2);
      ctx.fill();
      if (pin.id === st.recentId) {
        this.drawLabel(ctx, q[0], q[1], pin.place + ' · ' + pin.dateText);
      }
    }
  },

  drawLabel(ctx, x, y, text) {
    ctx.font = '500 11px sans-serif';
    const w = ctx.measureText(text).width + 22;
    const h = 22;
    const left = x - w / 2;
    const top = y - 38;
    const r = 11;
    ctx.beginPath();
    ctx.moveTo(left + r, top);
    ctx.arcTo(left + w, top, left + w, top + h, r);
    ctx.arcTo(left + w, top + h, left, top + h, r);
    ctx.arcTo(left, top + h, left, top, r);
    ctx.arcTo(left, top, left + w, top, r);
    ctx.closePath();
    ctx.fillStyle = 'rgba(8,12,34,0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,180,60,0.65)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = '#FFD98A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, top + h / 2 + 0.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.beginPath();
    ctx.moveTo(x, top + h);
    ctx.lineTo(x, y - 6);
    ctx.strokeStyle = 'rgba(255,107,26,0.4)';
    ctx.stroke();
  },

  drawRipples(ctx, st, now) {
    if (!st.ripples.length) return;
    const keep = [];
    for (let i = 0; i < st.ripples.length; i++) {
      const r = st.ripples[i];
      const age = now - r.t;
      if (age > 700) continue;
      keep.push(r);
      const k = age / 700;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 6 + k * 30, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,174,60,' + (0.7 * (1 - k)).toFixed(3) + ')';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    st.ripples = keep;
  },

  addRipple(x, y) {
    this.state.ripples.push({ x, y, t: Date.now() });
  },

  touchPoint(e, useChanged) {
    const first = (useChanged ? e.changedTouches : e.touches) || [];
    const second = (useChanged ? e.touches : e.changedTouches) || [];
    const t = first[0] || second[0];
    if (!t) return null;
    let x = t.x;
    let y = t.y;
    if (x === undefined || x === null) {
      if (t.clientX !== undefined && t.clientX !== null) {
        x = t.clientX - (this.canvasRect ? this.canvasRect.left : 0);
      } else if (t.pageX !== undefined && t.pageX !== null) {
        x = t.pageX - (this.canvasRect ? this.canvasRect.left : 0);
      }
    }
    if (y === undefined || y === null) {
      if (t.clientY !== undefined && t.clientY !== null) {
        y = t.clientY - (this.canvasRect ? this.canvasRect.top : 0);
      } else if (t.pageY !== undefined && t.pageY !== null) {
        y = t.pageY - (this.canvasRect ? this.canvasRect.top : 0);
      }
    }
    if (x === undefined || x === null || y === undefined || y === null) return null;
    return { x, y };
  },

  onTouchStart(e) {
    const pt = this.touchPoint(e, false);
    if (!pt) return;
    const st = this.state;
    st.dragging = true;
    st.lastX = pt.x;
    st.startX = pt.x;
    st.startY = pt.y;
    st.startTilt = st.tilt;
    st.startTime = Date.now();
    st.moved = false;
    st.resumeAt = 0;
    st.autoUntil = Date.now() + AUTO_ROTATE_MS;
    this.startLoop();
  },

  onTouchMove(e) {
    const st = this.state;
    if (!st.dragging) return;
    const pt = this.touchPoint(e, false);
    if (!pt) return;
    const dx = pt.x - st.lastX;
    const dy = pt.y - st.startY;
    if (Math.abs(pt.x - st.startX) > 6 || Math.abs(pt.y - st.startY) > 6) {
      st.moved = true;
    }
    st.rot -= dx * 0.0045;
    const limit = 72 * geo.DEG;
    st.tilt = Math.max(-limit, Math.min(limit, st.startTilt + dy * 0.005));
    st.lastX = pt.x;
  },

  onTouchEnd(e) {
    const st = this.state;
    const pt = this.touchPoint(e, true);
    st.dragging = false;
    st.resumeAt = Date.now() + 2200;
    st.autoUntil = Date.now() + AUTO_ROTATE_MS;
    this.startLoop();
    if (!pt) return;
    if (!st.moved) {
      this.handleTap(pt.x, pt.y);
    }
  },

  handleTap(x, y) {
    const p = this.proj || this.currentProjection();
    if (!p) return;
    console.log('[planet] tap', x, y);
    const pin = geo.nearestPin(this.state.pins, x, y, p, 22);
    if (pin) {
      const country = BY_ID[pin.countryId];
      if (country) {
        console.log('[planet] hit pin', country.nz || country.n);
        this.addRipple(x, y);
        this.openCountry(country);
      }
      return;
    }
    const point = geo.unproject(x, y, p);
    if (!point) {
      this.addRipple(x, y);
      return;
    }
    const country = geo.hitCountry(WORLD, point.lon, point.lat);
    console.log('[planet] hit', country ? (country.nz || country.n) : 'ocean', point.lon.toFixed(1), point.lat.toFixed(1));
    if (country) {
      this.addRipple(x, y);
      this.openCountry(country);
    } else {
      this.addRipple(x, y);
    }
  },

  openCountry(country) {
    if (this.opening) return;
    this.opening = true;
    try {
      wx.vibrateShort({ type: 'light' });
    } catch (e) {}
    console.log('[planet] open country', country.id, country.nz || country.n);
    wx.navigateTo({
      url: '/packageScene/pages/country3d/index?countryId=' + country.id,
      success: () => {
        this.opening = false;
        console.log('[planet] navigate ok');
      },
      fail: (err) => {
        this.opening = false;
        console.error('[planet] navigate fail', err);
        wx.showModal({
          title: '进入失败',
          content: (err && err.errMsg) || '未知错误，请重新编译后再试',
          showCancel: false,
          confirmText: '知道了'
        });
      }
    });
  },

  startTrip() {
    wx.navigateTo({ url: '/pages/add/index' });
  },

  openSearch() {
    wx.navigateTo({
      url: '/packageScene/pages/search/index',
      fail: () => wx.showToast({ title: '搜索暂时不可用', icon: 'none' })
    });
  },

  openInsights() {
    wx.navigateTo({
      url: '/pages/insights/index',
      fail: () => wx.showToast({ title: '统计暂时不可用', icon: 'none' })
    });
  },

  onFabTap() {
    this.startTrip();
  },

  startFresh() {
    if (!this.data.demoOnly) {
      const count = this.data.demoCount;
      wx.showModal({
        title: '清除示例旅程',
        content: '将删除 ' + count + ' 段示例旅程和其中的本地媒体，你自己的旅程会保留。',
        confirmText: '清除',
        confirmColor: '#D9482E',
        success: (res) => {
          if (!res.confirm) return;
          const removed = store.removeSeeds();
          if (!store.lastWriteOk()) {
            wx.showModal({
              title: '清除失败',
              content: '本地存储写入失败，示例旅程和媒体都未删除。请清理微信存储空间后重试。',
              showCancel: false
            });
            return;
          }
          for (let i = 0; i < removed.length; i++) {
            const photos = removed[i].photos || [];
            for (let j = 0; j < photos.length; j++) photoUtil.removePhoto(photos[j]);
            const videos = removed[i].videos || [];
            for (let j = 0; j < videos.length; j++) photoUtil.removeVideo(videos[j]);
          }
          this.loadData();
          wx.showToast({ title: '已清除示例旅程', icon: 'success' });
        }
      });
      return;
    }
    wx.showModal({
      title: '开始我的星球',
      content: '会清空 10 段示例旅程和本地媒体，从空白开始。之后可以在「我的 → 重置演示数据」恢复示例。',
      confirmText: '开始',
      confirmColor: '#D9482E',
      success: (res) => {
        if (!res.confirm) return;
        if (!store.clear()) {
          wx.showModal({
            title: '清空失败',
            content: '本地存储写入失败，示例数据和媒体文件都未删除。请清理微信存储空间后重试。',
            showCancel: false
          });
          return;
        }
        photoUtil.clearAllMedia();
        this.loadData();
        wx.showToast({ title: '星球已清空', icon: 'success' });
      }
    });
  },

  openRecent() {
    const recent = this.data.recent;
    if (!recent) return;
    if (!recent.countryId) {
      this.previewRecent();
      return;
    }
    let url = '/pages/city/index?countryId=' + encodeURIComponent(recent.countryId) +
      '&place=' + encodeURIComponent(recent.place || '') +
      '&countryZh=' + encodeURIComponent(recent.countryZh || '');
    if (recent.lon != null && recent.lat != null) {
      url += '&lon=' + recent.lon + '&lat=' + recent.lat;
    }
    wx.navigateTo({
      url: url,
      fail: () => this.previewRecent()
    });
  },

  openMemory() {
    const memory = this.data.memory;
    if (!memory || !memory.countryId) return;
    let url = '/pages/city/index?countryId=' + encodeURIComponent(memory.countryId) +
      '&place=' + encodeURIComponent(memory.place || '') +
      '&countryZh=' + encodeURIComponent(memory.countryZh || '');
    if (memory.lon != null && memory.lat != null) {
      url += '&lon=' + memory.lon + '&lat=' + memory.lat;
    }
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '打开失败', icon: 'none' })
    });
  },

  previewRecent() {
    const recent = this.data.recent;
    if (!recent) return;
    const urls = (recent.thumbs || []).map((t) => t.src).filter(Boolean);
    if (!urls.length) {
      wx.showToast({ title: '这段旅程还没有照片', icon: 'none' });
      return;
    }
    wx.previewImage({
      urls: urls,
      current: urls[0],
      fail: () => wx.showToast({ title: '照片暂时无法预览', icon: 'none' })
    });
  },

  onShareAppMessage() {
    return {
      title: '星球手账 · 把去过的世界点亮',
      path: '/pages/planet/index'
    };
  },

  onShareTimeline() {
    return {
      title: '星球手账 · 把去过的世界点亮'
    };
  }
});
