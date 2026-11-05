const geo = require('../../utils/geo');
const store = require('../../utils/store');
const WORLD = require('../../data/world');

const BY_ID = {};
for (let i = 0; i < WORLD.length; i++) BY_ID[WORLD[i].id] = WORLD[i];

const HOME = { lon: 116.4, lat: 39.9 };
const STAR_COLORS = ['#FFFFFF', '#CFE0FF', '#8FF7FF', '#FFD9A8'];

function formatNum(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function monthText(date) {
  return date ? date.replace(/-/g, '.').slice(0, 7) : '';
}

Page({
  data: {
    safeTop: 20,
    stats: { countries: 0, cities: 0, photos: 0 },
    recent: null,
    selected: null
  },

  onLoad() {
    let info = {};
    try {
      info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    } catch (e) {}
    this.setData({ safeTop: info.statusBarHeight || 20 });
    this.state = {
      rot: 108 * geo.DEG,
      tilt: 20 * geo.DEG,
      visits: [],
      pins: [],
      visited: {},
      selectedId: '',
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
      hidden: false,
      alive: true
    };
    this.loadData();
  },

  onShow() {
    if (!this.state) return;
    this.state.hidden = false;
    this.loadData();
  },

  onReady() {
    this.initCanvas();
  },

  onHide() {
    if (this.state) this.state.hidden = true;
  },

  onUnload() {
    if (this.state) this.state.alive = false;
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
      recent = {
        id: recentRaw.id,
        place: recentRaw.place,
        countryZh: recentRaw.countryZh,
        dateText: monthText(recentRaw.date),
        note: recentRaw.note,
        thumbs: (recentRaw.photos || []).slice(0, 3),
        photoCount: (recentRaw.photos || []).length
      };
    }
    this.state.visits = visits;
    this.state.visited = visited;
    this.state.pins = pins;
    this.state.recentId = recent ? recent.id : '';
    this.setData({
      stats: {
        countries: stats.countries,
        cities: stats.cities,
        photos: formatNum(stats.photos)
      },
      recent
    });
    if (this.state.selectedId) this.refreshSelected();
  },

  refreshSelected() {
    const country = BY_ID[this.state.selectedId];
    if (!country) {
      this.clearSelection();
      return;
    }
    const visits = store.byCountry(this.state.visits, country.id);
    let photos = 0;
    for (let i = 0; i < visits.length; i++) photos += (visits[i].photos || []).length;
    this.setData({
      selected: {
        id: country.id,
        zh: country.nz || country.n,
        en: country.n,
        sub: visits.length
          ? '去过 ' + visits.length + ' 次 · ' + photos + ' 张照片'
          : '还没有点亮 · 收下第一段旅程'
      }
    });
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
        R: Math.min(width * 0.56, height * 0.34)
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
      this.loop();
    });
  },

  loop() {
    if (!this.state || !this.state.alive || !this.globe) return;
    const st = this.state;
    const now = Date.now();
    const dt = Math.min(64, now - (st.lastTime || now));
    st.lastTime = now;
    if (!st.dragging && now > st.resumeAt) st.rot += 0.000035 * dt;
    if (!st.hidden && now - st.lastDraw >= 46) {
      st.lastDraw = now;
      this.draw(now);
    }
    const canvas = this.globe.canvas;
    canvas.requestAnimationFrame(() => this.loop());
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
    const selected = st.selectedId === c.id;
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
    if (visited || selected) {
      ctx.fillStyle = selected ? 'rgba(255,90,0,0.55)' : 'rgba(255,122,24,0.30)';
      ctx.strokeStyle = selected ? '#FFE066' : 'rgba(255,174,60,0.95)';
      ctx.lineWidth = selected ? 1.4 : 0.8;
      ctx.shadowColor = 'rgba(255,122,24,0.7)';
      ctx.shadowBlur = selected ? 22 : 8;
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
    const list = useChanged ? e.changedTouches : e.touches;
    const t = list && list[0];
    if (!t) return { x: 0, y: 0 };
    let x = t.x;
    let y = t.y;
    if (x === undefined || x === null) {
      x = (t.clientX || 0) - (this.canvasRect ? this.canvasRect.left : 0);
    }
    if (y === undefined || y === null) {
      y = (t.clientY || 0) - (this.canvasRect ? this.canvasRect.top : 0);
    }
    return { x, y };
  },

  onTouchStart(e) {
    const pt = this.touchPoint(e, false);
    const st = this.state;
    st.dragging = true;
    st.lastX = pt.x;
    st.startX = pt.x;
    st.startY = pt.y;
    st.startTime = Date.now();
    st.moved = false;
    st.resumeAt = 0;
  },

  onTouchMove(e) {
    const st = this.state;
    if (!st.dragging) return;
    const pt = this.touchPoint(e, false);
    const dx = pt.x - st.lastX;
    if (Math.abs(pt.x - st.startX) > 6 || Math.abs(pt.y - st.startY) > 6) {
      st.moved = true;
    }
    st.rot -= dx * 0.0045;
    st.lastX = pt.x;
  },

  onTouchEnd(e) {
    const st = this.state;
    const pt = this.touchPoint(e, true);
    st.dragging = false;
    st.resumeAt = Date.now() + 2200;
    if (!st.moved && Date.now() - st.startTime < 500) {
      this.handleTap(pt.x, pt.y);
    }
  },

  handleTap(x, y) {
    const p = this.proj || this.currentProjection();
    if (!p) return;
    const pin = geo.nearestPin(this.state.pins, x, y, p, 22);
    if (pin) {
      const country = BY_ID[pin.countryId];
      if (country) this.selectCountry(country, x, y);
      return;
    }
    const point = geo.unproject(x, y, p);
    if (!point) {
      this.clearSelection();
      return;
    }
    const country = geo.hitCountry(WORLD, point.lon, point.lat);
    if (country) {
      this.selectCountry(country, x, y);
    } else {
      this.addRipple(x, y);
      this.clearSelection();
    }
  },

  selectCountry(country, x, y) {
    this.state.selectedId = country.id;
    this.refreshSelected();
    this.addRipple(x, y);
    try {
      wx.vibrateShort({ type: 'light' });
    } catch (e) {}
  },

  clearSelection() {
    this.state.selectedId = '';
    this.setData({ selected: null });
  },

  startTrip() {
    const sel = this.data.selected;
    const target = sel ? '?countryId=' + sel.id : '';
    wx.navigateTo({ url: '/pages/add/index' + target });
  },

  onFabTap() {
    this.startTrip();
  },

  openRecent() {
    const recent = this.data.recent;
    if (!recent) return;
    if (recent.thumbs && recent.thumbs.length) {
      wx.previewImage({
        urls: recent.thumbs,
        current: recent.thumbs[0],
        fail: () => wx.showToast({ title: '照片暂时无法预览', icon: 'none' })
      });
    } else {
      wx.showToast({ title: '这段旅程还没有照片', icon: 'none' });
    }
  }
});
