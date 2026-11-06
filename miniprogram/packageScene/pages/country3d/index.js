const store = require('../../../utils/store');
const WORLD = require('../../../data/world');
const sceneUtil = require('../../utils/scene');
const photoUtil = require('../../../utils/photo');

const STAR_COLORS = ['#FFFFFF', '#CFE0FF', '#8FF7FF', '#FFD9A8'];
const CITY_FRONT = '#22336E';
const CITY_SIDE = '#16234F';
const CITY_TOP = '#4A6FE0';
const CITY_LANDMARK_FRONT = '#3A4C9A';
const CITY_LANDMARK_TOP = '#7C9BFF';

function formatNum(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function monthText(date) {
  return date ? date.replace(/-/g, '.').slice(0, 7) : '';
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fillPoly(ctx, pts, color) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function fillEllipse(ctx, cx, cy, rx, ry, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

const LM_LIT = { front: '#3D53A8', side: '#22306A', top: '#7C9BFF', accent: '#FFD24A' };
const LM_DIM = { front: '#1A2342', side: '#111830', top: '#2A3560', accent: '#3E4A74' };

function makeBuildings(seed) {
  let s = (seed >>> 0) || 1;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const list = [];
  const n = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    list.push({
      dx: (rnd() - 0.5) * 24,
      dy: (rnd() - 0.5) * 14,
      w: 4 + rnd() * 4,
      h: 7 + rnd() * 14,
      side: 2 + rnd() * 2
    });
  }
  list.push({
    dx: 2,
    dy: -1,
    w: 6,
    h: 20 + (seed % 6) * 2,
    side: 3,
    landmark: true
  });
  list.sort((a, b) => a.dy - b.dy);
  return list;
}

Page({
  data: {
    safeTop: 20,
    rightPad: 20,
    countryZh: '',
    countryEn: '',
    stats: { lit: 0, total: 0, photos: 0 },
    selectedCity: null,
    cityList: [],
    cityListAll: [],
    cityFilter: '',
    showCityList: false,
    empty: true,
    debugText: '',
    addLabel: '＋ 添加旅程'
  },

  onLoad(options) {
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

    this.countryId = (options && options.countryId) || '';
    this.initialCityQuery = null;
    if (options && options.place) {
      let place = options.place;
      try {
        place = decodeURIComponent(options.place);
      } catch (e) {}
      const lon = Number(options.lon);
      const lat = Number(options.lat);
      this.initialCityQuery = {
        place: place,
        lon: isFinite(lon) ? lon : null,
        lat: isFinite(lat) ? lat : null
      };
    }
    this.country = WORLD.find((c) => c.id === this.countryId);
    console.log('[country3d] onLoad', this.countryId, this.country ? (this.country.nz || this.country.n) : 'MISSING');
    if (!this.country) {
      this.setData({ debugText: '没有找到国家：' + this.countryId });
      wx.showToast({ title: '没有找到这个国家', icon: 'none' });
      setTimeout(() => {
        wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/planet/index' }) });
      }, 600);
      return;
    }

    this.setData({
      countryZh: this.country.nz || this.country.n,
      countryEn: this.country.n
    });
    this.bindMemoryWarning();

    this.imageCache = {};
    this.buildings = {};
    this.selectedPlace = '';
    this.terrainImg = null;
    this.focusK = 1;
    this.focusPanX = 0;
    this.focusPanY = 0;
    this.focusAnim = null;
    this.state = {
      yaw: -20 * sceneUtil.DEG,
      pitch: 52 * sceneUtil.DEG,
      zoom: 1,
      dragging: false,
      moved: false,
      pinch: false,
      startX: 0,
      startY: 0,
      startYaw: 0,
      startPitch: 0,
      startTime: 0,
      startDist: 0,
      startZoom: 1,
      lastDraw: 0,
      hidden: false,
      alive: true
    };

    this.loadScene();
  },

  onReady() {
    this.initCanvas();
  },

  onShow() {
    if (!this.state) return;
    this.state.hidden = false;
    this.state.lastDraw = 0;
    if (this.state.alive && !this.loopActive) this.schedule();
    if (this.canvasReady) this.loadScene();
  },

  onHide() {
    if (!this.state) return;
    this.state.hidden = true;
    this.stopLoop();
  },

  stopLoop() {
    this.loopActive = false;
    if (this.rafId && this.canvas && this.canvas.cancelAnimationFrame) {
      try {
        this.canvas.cancelAnimationFrame(this.rafId);
      } catch (e) {}
    }
    if (this.rafTimer) {
      clearTimeout(this.rafTimer);
    }
    this.rafId = null;
    this.rafTimer = null;
  },

  onUnload() {
    if (this.state) this.state.alive = false;
    this.stopLoop();
    if (this.memoryHandler && wx.offMemoryWarning) {
      try {
        wx.offMemoryWarning(this.memoryHandler);
      } catch (e) {}
    }
  },

  bindMemoryWarning() {
    if (!wx.onMemoryWarning) return;
    this.memoryHandler = () => {
      this.imageCache = {};
      this.buildings = {};
      console.warn('[country3d] memory warning: cleared image cache');
    };
    try {
      wx.onMemoryWarning(this.memoryHandler);
    } catch (e) {}
  },

  loadScene() {
    const visits = store.byDateDesc(store.byCountry(store.all(), this.countryId));
    const scene = sceneUtil.buildScene(this.country, visits);
    this.scene = scene;
    this.visibleCities = null;
    console.log('[country3d] scene', scene.rings.length, 'rings,', scene.cities.length, 'cities');
    this.selectedPlace = '';
    this.setData({ showCityList: false, cityList: [] });
    this.focusK = 1;
    this.focusPanX = 0;
    this.focusPanY = 0;
    this.focusAnim = null;
    let photos = 0;
    let lit = 0;
    let recentPlace = '';
    let recentDate = '';
    for (let i = 0; i < scene.cities.length; i++) {
      const c = scene.cities[i];
      photos += c.photos.length;
      if (c.lit) {
        lit++;
        const d = c.date || '';
        if (!recentPlace || d > recentDate) {
          recentPlace = c.place;
          recentDate = d;
        }
      }
    }
    this.recentPlace = recentPlace;
    const layoutStats = this.computeCityLayout();
    this.setData({
      stats: layoutStats || { lit: lit, total: 0, photos: photos },
      empty: (layoutStats ? layoutStats.lit : lit) === 0,
      selectedCity: null,
      addLabel: '＋ 添加旅程'
    }, () => {
      if (this.canvasReady) {
        setTimeout(() => this.resizeCanvas(), 80);
      }
    });
    if (this.canvasReady) {
      this.resizeScene();
      try {
        this.loadImages();
      } catch (e) {
        console.error('[country3d] loadImages failed', e);
      }
    }
  },

  // 全部城市按屏幕像素间距避让，能放多少放多少；点亮城市必定保留。
  computeCityLayout() {
    const W = this.layoutWidth || this.width;
    const H = this.layoutHeight || this.height;
    if (!this.scene || !W || !H) return null;
    const view = sceneUtil.makeView(W, H, this.scene, {
      yawDeg: -20,
      pitchDeg: 52,
      zoom: 1,
      cyRatio: 0.53
    });
    const visible = sceneUtil.layoutCities(this.scene, view, {
      width: W,
      height: H,
      minDist: 22,
      selectedPlace: this.selectedPlace || ''
    });
    this.visibleCities = visible;
    this.densityScale = Math.min(1, Math.max(0.4, Math.sqrt(12 / Math.max(1, visible.length))));
    let lit = 0;
    let photos = 0;
    let recentPlace = '';
    let recentDate = '';
    for (let i = 0; i < visible.length; i++) {
      const c = visible[i];
      photos += c.photos.length;
      if (c.lit) {
        lit++;
        const d = c.date || '';
        if (!recentPlace || d > recentDate) {
          recentPlace = c.place;
          recentDate = d;
        }
      }
    }
    if (recentPlace) this.recentPlace = recentPlace;
    console.log('[country3d] layout', visible.length, 'of', this.scene.cities.length, 'cities');
    return { lit: lit, total: visible.length, photos: photos, all: this.scene.cities.length };
  },

  refreshCityLayout() {
    const stats = this.computeCityLayout();
    if (stats) this.setData({ stats: stats, empty: stats.lit === 0 });
    this.focusInitialCity();
  },

  toggleCityList() {
    if (this.data.showCityList) {
      this.hideCityList();
      return;
    }
    const list = (this.visibleCities || []).map((city) => ({
      place: city.place,
      lit: city.lit,
      hidden: false,
      landmarkName: city.landmark && city.landmark.z ? city.landmark.z : '城市地标'
    }));
    list.sort((a, b) => {
      if (a.lit !== b.lit) return a.lit ? -1 : 1;
      return a.place.localeCompare(b.place, 'zh');
    });
    this.setData({ showCityList: true, cityListAll: list, cityFilter: '', cityList: list }, () => this.resizeCanvas());
  },

  onCityFilter(e) {
    const filter = String(e.detail.value || '').trim().toLowerCase();
    let list;
    if (!filter) {
      list = this.data.cityListAll || [];
    } else {
      const scene = this.scene;
      const cities = (scene && scene.cities) || [];
      const visible = this.visibleCities || [];
      list = [];
      for (let i = 0; i < cities.length; i++) {
        const city = cities[i];
        const landmarkName = city.landmark && city.landmark.z ? city.landmark.z : '城市地标';
        if ((city.place + ' ' + landmarkName).toLowerCase().indexOf(filter) < 0) continue;
        list.push({
          place: city.place,
          lit: city.lit,
          hidden: visible.indexOf(city) < 0,
          landmarkName: landmarkName
        });
        if (list.length >= 200) break;
      }
      list.sort((a, b) => {
        if (a.lit !== b.lit) return a.lit ? -1 : 1;
        return a.place.localeCompare(b.place, 'zh');
      });
    }
    this.setData({ cityFilter: e.detail.value, cityList: list });
  },

  hideCityList() {
    this.setData({ showCityList: false, cityFilter: '' }, () => this.resizeCanvas());
  },

  pickCity(e) {
    const place = e.currentTarget.dataset.place;
    const visible = this.visibleCities || [];
    let city = visible.find((c) => c.place === place);
    if (!city && this.scene) {
      city = this.scene.cities.find((c) => c.place === place);
    }
    if (city && visible.indexOf(city) < 0) {
      visible.push(city);
      let lit = 0;
      let photos = 0;
      for (let i = 0; i < visible.length; i++) {
        photos += visible[i].photos.length;
        if (visible[i].lit) lit++;
      }
      this.setData({
        stats: { lit: lit, total: visible.length, photos: photos, all: this.scene.cities.length },
        empty: lit === 0
      });
      this.loadImages();
    }
    this.setData({ showCityList: false }, () => {
      this.resizeCanvas();
      if (city) this.selectCity(city);
    });
  },

  focusInitialCity() {
    const q = this.initialCityQuery;
    if (!q || !this.scene || !this.visibleCities) return;
    this.initialCityQuery = null;
    let city = null;
    for (let i = 0; i < this.scene.cities.length; i++) {
      if (this.scene.cities[i].place === q.place) {
        city = this.scene.cities[i];
        break;
      }
    }
    if (!city && q.lon != null && q.lat != null) {
      let best = 0.02;
      for (let i = 0; i < this.scene.cities.length; i++) {
        const c = this.scene.cities[i];
        const dLat = Math.abs(c.lat - q.lat);
        const dLon = Math.abs(c.lon - q.lon) * Math.cos((q.lat || 0) * Math.PI / 180);
        const d = Math.max(dLat, dLon);
        if (d < best) {
          best = d;
          city = c;
        }
      }
    }
    if (!city) return;
    if (this.visibleCities.indexOf(city) < 0) {
      this.visibleCities.push(city);
      let lit = 0;
      let photos = 0;
      for (let i = 0; i < this.visibleCities.length; i++) {
        const c = this.visibleCities[i];
        photos += c.photos.length;
        if (c.lit) lit++;
      }
      this.setData({
        stats: { lit: lit, total: this.visibleCities.length, photos: photos, all: this.scene.cities.length },
        empty: lit === 0
      });
      this.loadImages();
    }
    setTimeout(() => {
      if (this.state && this.state.alive) this.selectCity(city);
    }, 500);
  },

  initCanvas() {
    if (this.canvas) return;
    this.canvasRetries = (this.canvasRetries || 0) + 1;
    const query = wx.createSelectorQuery().in(this);
    query.select('#scene').fields({ node: true, size: true, rect: true }).exec((res) => {
      const item = res && res[0];
      if (!item || !item.node || !item.width || !item.height) {
        if (this.canvasRetries >= 12 && !this.canvasErrorShown) {
          this.canvasErrorShown = true;
          console.error('[country3d] canvas init failed', res);
          this.setData({ debugText: '画布初始化失败（已重试 ' + this.canvasRetries + ' 次）' });
        }
        setTimeout(() => this.initCanvas(), 150);
        return;
      }
      const canvas = item.node;
      const ctx = canvas.getContext('2d');
      let dpr = 2;
      try {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        dpr = info.pixelRatio || 2;
      } catch (e) {}
      canvas.width = Math.round(item.width * dpr);
      canvas.height = Math.round(item.height * dpr);
      ctx.scale(dpr, dpr);
      this.dpr = dpr;
      this.canvas = canvas;
      this.ctx = ctx;
      this.width = item.width;
      this.height = item.height;
      this.layoutWidth = item.width;
      this.layoutHeight = item.height;
      this.canvasRect = { left: item.left || 0, top: item.top || 0 };
      this.canvasReady = true;
      this.setData({ debugText: '' });
      this.resizeScene();
      this.makeGlowSprites();
      this.refreshCityLayout();
      this.makeStars();
      console.log('[country3d] canvas ready', this.width, this.height);
      // 先启动渲染循环，图片加载失败也不影响场景显示
      this.loop();
      try {
        this.loadTerrain();
      } catch (e) {
        console.error('[country3d] loadTerrain failed', e);
      }
      try {
        this.loadImages();
      } catch (e) {
        console.error('[country3d] loadImages failed', e);
      }
    });
  },

  loadTerrain() {
    if (!this.canvas || this.terrainImg) return;
    try {
      const img = this.canvas.createImage();
      img.onload = () => {
        this.terrainImg = img;
        console.log('[country3d] terrain loaded');
      };
      img.onerror = (e) => {
        console.error('[country3d] terrain image load failed', e);
      };
      img.src = '/packageScene/images/terrain/world-relief.jpg';
    } catch (e) {
      console.error('[country3d] createImage failed (terrain)', e);
    }
  },

  resizeCanvas() {
    if (!this.canvas) return;
    const query = wx.createSelectorQuery().in(this);
    query.select('#scene').boundingClientRect().exec((res) => {
      const rect = res && res[0];
      if (!rect || !rect.width || !rect.height) return;
      this.width = rect.width;
      this.height = rect.height;
      this.canvasRect = { left: rect.left || 0, top: rect.top || 0 };
      const dpr = this.dpr || 2;
      this.canvas.width = Math.round(rect.width * dpr);
      this.canvas.height = Math.round(rect.height * dpr);
      const ctx = this.canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      this.ctx = ctx;
      this.resizeScene();
      this.makeStars();
      console.log('[country3d] canvas resized', this.width, this.height);
      this.draw(Date.now());
    });
  },

  resizeScene() {
    if (!this.scene || !this.width) return;
    const view = sceneUtil.makeView(this.width, this.height, this.scene, {
      yawDeg: -20,
      pitchDeg: 52,
      zoom: 1,
      cyRatio: 0.53
    });
    this.baseScale = view.baseScale;
    this.baseCy = view.cy;
    this.baseThickness = view.thickness;
    this.cx = view.cx;
  },

  makeStars() {
    this.stars = [];
    for (let i = 0; i < 90; i++) {
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: 0.4 + Math.random() * 1.2,
        a: 0.12 + Math.random() * 0.45,
        p: Math.random() * Math.PI * 2,
        c: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)]
      });
    }
  },

  // 城市多时每帧要画上百个光晕，缓存成两张离屏图，避免重复创建径向渐变
  makeGlowSprites() {
    if (this.glowSpritesTried) return;
    this.glowSpritesTried = true;
    const make = (stops) => {
      try {
        if (!wx.createOffscreenCanvas) return null;
        const oc = wx.createOffscreenCanvas({ type: '2d', width: 64, height: 64 });
        const c = oc.getContext('2d');
        const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 64);
        return oc;
      } catch (e) {
        return null;
      }
    };
    this.glowLitSprite = make([[0, 'rgba(255,150,40,0.35)'], [1, 'rgba(255,107,26,0)']]);
    this.glowDarkSprite = make([[0, 'rgba(90,120,220,0.16)'], [1, 'rgba(90,120,220,0)']]);
  },

  loadImages() {
    if (!this.canvas || !this.scene) return;
    const cities = this.visibleCities || [];
    for (let i = 0; i < cities.length; i++) {
      const city = cities[i];
      const src = photoUtil.resolvePhotoPath(city.photo);
      if (!src) continue;
      if (this.imageCache[src] !== undefined) continue;
      try {
        const img = this.canvas.createImage();
        this.imageCache[src] = null;
        img.onload = () => {
          this.imageCache[src] = img;
        };
        img.onerror = () => {};
        img.src = src;
      } catch (e) {
        this.imageCache[src] = null;
        console.error('[country3d] createImage failed (city)', e);
      }
    }
  },

  loop() {
    this.loopActive = false;
    this.rafId = null;
    this.rafTimer = null;
    if (!this.state || !this.state.alive || !this.canvas || this.state.hidden) return;
    const now = Date.now();
    if (!this.state.hidden && now - this.state.lastDraw >= 33) {
      this.state.lastDraw = now;
      try {
        this.draw(now);
        if (!this.firstDrawChecked) {
          this.firstDrawChecked = true;
          try {
            const c = sceneUtil.projectPoint(0, 0, 0, this.view);
            const px = this.ctx.getImageData(Math.round(c[0]), Math.round(c[1]), 1, 1).data;
            console.log('[country3d] first pixel', px[0], px[1], px[2], px[3]);
          } catch (e) {
            console.warn('[country3d] getImageData unavailable');
          }
        }
      } catch (e) {
        if (!this.drawErrorShown) {
          this.drawErrorShown = true;
          console.error('[country3d] draw error', e);
          this.setData({ debugText: '场景渲染出错：' + ((e && e.message) || e) });
        }
      }
    }
    this.schedule();
  },

  schedule() {
    const canvas = this.canvas;
    if (!canvas || !this.state || !this.state.alive || this.state.hidden) return;
    this.loopActive = true;
    const cb = () => this.loop();
    try {
      if (canvas.requestAnimationFrame) this.rafId = canvas.requestAnimationFrame(cb) || null;
      else this.rafTimer = setTimeout(cb, 50);
    } catch (e) {
      this.rafTimer = setTimeout(cb, 50);
    }
  },

  draw(now) {
    const ctx = this.ctx;
    const st = this.state;
    const focus = this.getFocus(now);
    const view = {
      yaw: st.yaw,
      pitch: st.pitch,
      scale: this.baseScale * st.zoom * focus.k,
      cx: this.cx + focus.panX,
      cy: this.baseCy + focus.panY,
      thickness: this.baseThickness || 0.06
    };
    this.view = view;

    ctx.clearRect(0, 0, this.width, this.height);
    this.drawBackground(ctx, now);
    this.drawSlab(ctx, view);
    this.drawCities(ctx, view, now);
    const visible = this.visibleCities || [];
    if (!visible.length) this.drawEmpty(ctx, view, now);
  },

  getFocus(now) {
    if (this.focusAnim) {
      const a = this.focusAnim;
      const t = Math.min(1, Math.max(0, (now - a.start) / a.dur));
      const e = 1 - Math.pow(1 - t, 3);
      this.focusK = a.fromK + (a.toK - a.fromK) * e;
      this.focusPanX = a.fromX + (a.toX - a.fromX) * e;
      this.focusPanY = a.fromY + (a.toY - a.fromY) * e;
      if (t >= 1) this.focusAnim = null;
    }
    return {
      k: this.focusK || 1,
      panX: this.focusPanX || 0,
      panY: this.focusPanY || 0
    };
  },

  drawBackground(ctx, now) {
    const W = this.width;
    const H = this.height;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0A0D24');
    g.addColorStop(0.55, '#0C1330');
    g.addColorStop(1, '#070810');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      ctx.globalAlpha = s.a * (0.65 + 0.35 * Math.sin(now / 1600 + s.p));
      ctx.fillStyle = s.c;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const rg = ctx.createRadialGradient(W / 2, this.baseCy, 10, W / 2, this.baseCy, W * 0.75);
    rg.addColorStop(0, 'rgba(61,242,224,0.10)');
    rg.addColorStop(0.5, 'rgba(255,107,26,0.06)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  },

  drawSlab(ctx, view) {
    const rings = this.scene.rings;
    const projected = [];
    for (let r = 0; r < rings.length; r++) {
      const flat = rings[r];
      const pts = [];
      for (let i = 0; i < flat.length; i += 2) {
        pts.push(sceneUtil.projectPoint(flat[i], flat[i + 1], 0, view));
      }
      if (pts.length >= 3) projected.push(pts);
    }
    if (!projected.length) return;

    const thickness = (view && isFinite(view.thickness)) ? view.thickness : 0.06;
    const off = thickness * Math.cos(view.pitch) * view.scale;
    const bw = (this.scene.bbox[2] - this.scene.bbox[0]) * view.scale;

    ctx.save();
    ctx.translate(this.cx, this.baseCy + off + 44);
    ctx.scale(1, 0.32);
    const sh = ctx.createRadialGradient(0, 0, 8, 0, 0, Math.max(80, bw * 0.62));
    sh.addColorStop(0, 'rgba(0,0,0,0.5)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(80, bw * 0.62), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const sideGrad = ctx.createLinearGradient(0, this.baseCy, 0, this.baseCy + off + 90);
    sideGrad.addColorStop(0, 'rgba(28,40,86,0.98)');
    sideGrad.addColorStop(1, 'rgba(8,12,30,0.98)');
    ctx.beginPath();
    for (let r = 0; r < projected.length; r++) {
      const pts = projected[r];
      ctx.moveTo(pts[0][0], pts[0][1] + off);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1] + off);
      ctx.closePath();
    }
    ctx.fillStyle = sideGrad;
    ctx.fill();

    this.traceTopPath(ctx, projected);
    const topGrad = ctx.createLinearGradient(0, this.baseCy - 150, 0, this.baseCy + off + 100);
    topGrad.addColorStop(0, 'rgba(36,52,110,0.98)');
    topGrad.addColorStop(1, 'rgba(16,24,54,0.98)');
    ctx.fillStyle = topGrad;
    ctx.shadowColor = 'rgba(255,122,24,0.35)';
    ctx.shadowBlur = 26;
    ctx.fill();
    ctx.shadowBlur = 0;

    if (this.terrainImg) {
      ctx.save();
      try {
        this.traceTopPath(ctx, projected);
        ctx.clip();
        this.drawTerrainTexture(ctx, view);
        ctx.fillStyle = 'rgba(8,12,34,0.26)';
        ctx.fillRect(0, 0, this.width, this.height);
      } catch (e) {
        console.error('[country3d] terrain draw failed', e);
        this.terrainImg = null;
      } finally {
        ctx.restore();
      }
      this.traceTopPath(ctx, projected);
    }

    ctx.strokeStyle = 'rgba(255,174,60,0.8)';
    ctx.lineWidth = 1;
    ctx.stroke();
  },

  traceTopPath(ctx, projected) {
    ctx.beginPath();
    for (let r = 0; r < projected.length; r++) {
      const pts = projected[r];
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
    }
  },

  drawTerrainTexture(ctx, view) {
    const img = this.terrainImg;
    const geo = this.scene.geo;
    if (!img || !img.width || !geo) return;
    const W = img.width;
    const H = img.height;
    const u0 = ((geo.minLon + 180) / 360) * W;
    const u1 = ((geo.maxLon + 180) / 360) * W;
    const v0 = ((90 - geo.maxLat) / 180) * H;
    const v1 = ((90 - geo.minLat) / 180) * H;
    const sw = Math.max(1, u1 - u0);
    const sh = Math.max(1, v1 - v0);
    const l00 = sceneUtil.lonLatToLocal(geo, geo.minLon, geo.maxLat);
    const l10 = sceneUtil.lonLatToLocal(geo, geo.maxLon, geo.maxLat);
    const l01 = sceneUtil.lonLatToLocal(geo, geo.minLon, geo.minLat);
    const p00 = sceneUtil.projectPoint(l00[0], l00[1], 0, view);
    const p10 = sceneUtil.projectPoint(l10[0], l10[1], 0, view);
    const p01 = sceneUtil.projectPoint(l01[0], l01[1], 0, view);
    const a = (p10[0] - p00[0]) / sw;
    const b = (p10[1] - p00[1]) / sw;
    const c = (p01[0] - p00[0]) / sh;
    const d = (p01[1] - p00[1]) / sh;
    ctx.save();
    try {
      ctx.transform(a, b, c, d, p00[0], p00[1]);
      ctx.drawImage(img, u0, v0, sw, sh, 0, 0, sw, sh);
    } finally {
      ctx.restore();
    }
  },

  drawCities(ctx, view, now) {
    const points = [];
    const cities = this.visibleCities || [];
    for (let i = 0; i < cities.length; i++) {
      const city = cities[i];
      const p = sceneUtil.projectPoint(city.x, city.y, 0, view);
      points.push({ city: city, sx: p[0], sy: p[1], depth: p[2] });
    }
    points.sort((a, b) => {
      const sa = a.city.place === this.selectedPlace ? 1 : 0;
      const sb = b.city.place === this.selectedPlace ? 1 : 0;
      if (sa !== sb) return sa - sb;
      return b.depth - a.depth;
    });
    this.screenCities = points;
    this.cardRects = {};
    const focusK = this.focusK || 1;
    for (let i = 0; i < points.length; i++) {
      const isSelected = points[i].city.place === this.selectedPlace;
      ctx.globalAlpha = (!isSelected && focusK > 1.2) ? 0.35 : 1;
      this.drawCity(ctx, points[i], now);
    }
    ctx.globalAlpha = 1;
  },

  drawCity(ctx, item, now) {
    const city = item.city;
    const selected = this.selectedPlace === city.place;
    const lit = !!city.lit;
    const sx = item.sx;
    const sy = item.sy;
    const focusK = this.focusK || 1;
    const density = this.densityScale || 1;
    const scale = selected ? 1 + (focusK - 1) * 0.5 : (lit ? 1 : 0.82) * density;
    const showCard = lit && (selected || (!this.selectedPlace && city.place === this.recentPlace));
    const hasSpecific = city.landmark && city.landmark.t && city.landmark.t !== 'generic';
    ctx.save();
    if (scale !== 1) {
      ctx.translate(sx, sy);
      ctx.scale(scale, scale);
      ctx.translate(-sx, -sy);
    }
    this.drawPad(ctx, sx, sy, selected, now, city.seed, lit);
    if (!hasSpecific || lit) {
      this.drawBuildings(ctx, sx, sy, city, lit);
    }
    this.drawLandmark(ctx, sx, sy, city, lit, selected, now);
    ctx.restore();
    if (showCard) {
      this.drawBeam(ctx, sx, sy, selected);
      this.drawCard(ctx, city, sx, sy, selected, now);
    }
    if (lit || selected) {
      this.drawNamePill(ctx, city.place, sx, sy, selected);
    }
  },

  drawPad(ctx, sx, sy, selected, now, seed, lit) {
    const pulse = 0.5 + 0.5 * Math.sin(now / 700 + (seed % 100));
    const radius = 26 + pulse * 6;
    const sprite = lit ? this.glowLitSprite : this.glowDarkSprite;
    if (sprite) {
      ctx.drawImage(sprite, sx - radius, sy - radius, radius * 2, radius * 2);
    } else {
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
      if (lit) {
        glow.addColorStop(0, 'rgba(255,150,40,0.35)');
        glow.addColorStop(1, 'rgba(255,107,26,0)');
      } else {
        glow.addColorStop(0, 'rgba(90,120,220,0.16)');
        glow.addColorStop(1, 'rgba(90,120,220,0)');
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(1, 0.4);
    ctx.beginPath();
    ctx.arc(0, 0, lit ? 18 : 15, 0, Math.PI * 2);
    ctx.fillStyle = selected ? 'rgba(255,150,40,0.35)' : lit ? 'rgba(255,122,24,0.2)' : 'rgba(90,120,220,0.10)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#FFE066' : lit ? 'rgba(255,174,60,0.7)' : 'rgba(120,150,230,0.35)';
    ctx.lineWidth = selected ? 1.5 : 1;
    if (!lit) ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.restore();
  },

  drawBuildings(ctx, sx, sy, city, lit) {
    let list = this.buildings[city.place];
    if (!list) {
      list = makeBuildings(city.seed);
      this.buildings[city.place] = list;
    }
    const front = lit ? (CITY_FRONT) : '#141B36';
    const side = lit ? CITY_SIDE : '#0E1428';
    const top = lit ? CITY_TOP : '#1E2744';
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const x = sx + b.dx;
      const y = sy + b.dy;
      const w = b.w;
      const h = b.h;
      const sd = b.side;

      ctx.fillStyle = front;
      ctx.fillRect(x - w / 2, y - h, w, h);

      ctx.beginPath();
      ctx.moveTo(x + w / 2, y - h);
      ctx.lineTo(x + w / 2 + sd, y - h - sd * 0.55);
      ctx.lineTo(x + w / 2 + sd, y - sd * 0.55);
      ctx.lineTo(x + w / 2, y);
      ctx.closePath();
      ctx.fillStyle = side;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x - w / 2, y - h);
      ctx.lineTo(x - w / 2 + sd, y - h - sd * 0.55);
      ctx.lineTo(x + w / 2 + sd, y - h - sd * 0.55);
      ctx.lineTo(x + w / 2, y - h);
      ctx.closePath();
      ctx.fillStyle = top;
      ctx.fill();

      if (lit && w >= 4 && h >= 7) {
        ctx.fillStyle = 'rgba(255,217,138,0.75)';
        const cols = Math.max(1, Math.floor(w / 2.4));
        const rows = Math.max(1, Math.floor(h / 4));
        for (let cx = 0; cx < cols; cx++) {
          for (let ry = 0; ry < rows; ry++) {
            if (((cx + ry + city.seed) & 3) === 0) {
              ctx.fillRect(x - w / 2 + 1 + cx * 2.4, y - h + 2 + ry * 4, 1, 1.4);
            }
          }
        }
      }
    }
  },

  drawLandmark(ctx, sx, sy, city, lit, selected, now) {
    const type = city.landmark && city.landmark.t ? city.landmark.t : 'generic';
    if (type === 'generic') return;
    const P = Object.assign({}, lit ? LM_LIT : LM_DIM);
    if (lit) {
      if (type === 'pagoda' || type === 'palace') {
        P.front = '#B23A2E'; P.side = '#7A241C'; P.top = '#D9543E'; P.accent = '#FFD24A';
      } else if (type === 'bridge') {
        P.front = '#C8442E'; P.accent = '#FFD24A';
      } else if (type === 'statue') {
        P.front = '#4FBFA8'; P.top = '#8FF7E8'; P.accent = '#FFD24A';
      } else if (type === 'opera') {
        P.front = '#D9E0F4'; P.top = '#F7F4EA'; P.accent = '#FFD24A';
      } else if (type === 'colosseum') {
        P.front = '#B08A5C'; P.side = '#7A5A3A'; P.top = '#D8B98A';
      } else if (type === 'castle') {
        P.front = '#5A6FA8'; P.side = '#3A4A78'; P.top = '#8FA6E0';
      } else if (type === 'dome' || type === 'temple') {
        P.front = '#D8D2C4'; P.side = '#8A8578'; P.top = '#F4EFE3'; P.accent = '#FFD24A';
      } else if (type === 'modern') {
        P.front = '#3DB8A8'; P.side = '#207A72'; P.top = '#8FF7E8';
      } else if (type === 'sign') {
        P.front = '#C8442E'; P.top = '#FFD24A'; P.accent = '#3A2A10';
      } else if (type === 'pyramid') {
        P.front = '#C9A25C'; P.side = '#8A6A34'; P.top = '#E8C888';
      } else if (type === 'obelisk' || type === 'arch') {
        P.front = '#D8D2C4'; P.side = '#8A8578'; P.top = '#F4EFE3';
      } else if (type === 'forbidden') {
        P.front = '#B23A2E'; P.side = '#7A241C'; P.top = '#E0A63A'; P.accent = '#FFD24A';
      } else if (type === 'pearl') {
        P.front = '#D65A8A'; P.side = '#8A2F52'; P.top = '#F2A6C4'; P.accent = '#FFD24A';
      } else if (type === 'canton') {
        P.front = '#6FD8E8'; P.side = '#2F7F9A'; P.top = '#D8FBFF'; P.accent = '#FFD24A';
      } else if (type === 'panda') {
        P.front = '#4FBFA8'; P.side = '#207A72'; P.top = '#F4EFE3'; P.accent = '#FFD24A';
      } else if (type === 'hongyadong') {
        P.front = '#B84A2C'; P.side = '#6E2A1A'; P.top = '#E0A63A'; P.accent = '#FFD24A';
      } else if (type === 'yellowcrane') {
        P.front = '#C8442E'; P.side = '#7A241C'; P.top = '#E8B84A'; P.accent = '#FFD24A';
      } else if (type === 'ferris') {
        P.front = '#6FD8E8'; P.side = '#2F7F9A'; P.top = '#D8FBFF'; P.accent = '#FFD24A';
      } else if (type === 'gate_of_orient') {
        P.front = '#5A78C8'; P.side = '#2F447A'; P.top = '#A8C4FF'; P.accent = '#FFD24A';
      } else if (type === 'shell') {
        P.front = '#D9E0F4'; P.side = '#8A96B8'; P.top = '#F7F4EA'; P.accent = '#FFD24A';
      } else if (type === 'buddha') {
        P.front = '#C9A25C'; P.side = '#8A6A34'; P.top = '#E8C888'; P.accent = '#FFD24A';
      } else if (type === 'cave') {
        P.front = '#B08A5C'; P.side = '#7A5A3A'; P.top = '#D8B98A'; P.accent = '#FFD24A';
      } else if (type === 'mountain') {
        P.front = '#4F8A6A'; P.side = '#2F5A46'; P.top = '#8FC4A0'; P.accent = '#E8F4E8';
      } else if (type === 'waterfall') {
        P.front = '#4FBFA8'; P.side = '#2F7A6A'; P.top = '#B8F4EC'; P.accent = '#FFFFFF';
      } else if (type === 'pine') {
        P.front = '#2F7A50'; P.side = '#1A4A30'; P.top = '#7FC49A'; P.accent = '#FFD24A';
      } else if (type === 'tulou') {
        P.front = '#B08A5C'; P.side = '#7A5A3A'; P.top = '#D8B98A'; P.accent = '#FFD24A';
      } else if (type === 'waterwheel') {
        P.front = '#A87848'; P.side = '#6E4A2A'; P.top = '#D8B98A'; P.accent = '#FFD24A';
      } else if (type === 'elephant') {
        P.front = '#4F8A6A'; P.side = '#2F5A46'; P.top = '#8FC4A0'; P.accent = '#D8FBFF';
      } else if (type === 'three_pagodas') {
        P.front = '#C9A25C'; P.side = '#8A6A34'; P.top = '#E8C888'; P.accent = '#FFD24A';
      } else if (type === 'academy') {
        P.front = '#B23A2E'; P.side = '#7A241C'; P.top = '#D8D2C4'; P.accent = '#FFD24A';
      } else if (type === 'pavilion') {
        P.front = '#B23A2E'; P.side = '#7A241C'; P.top = '#E8B84A'; P.accent = '#FFD24A';
      } else if (type === 'potala') {
        P.front = '#E8E2D4'; P.side = '#A8A090'; P.top = '#B23A2E'; P.accent = '#FFD24A';
      }
    }
    const seed = city.seed || 0;
    const H = 30 + (seed % 8);
    const hScale = 0.94 + ((seed >> 3) % 5) * 0.03;
    const b = sy;
    if (lit) {
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 30);
      glow.addColorStop(0, 'rgba(255,150,40,0.16)');
      glow.addColorStop(1, 'rgba(255,150,40,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = 'rgba(255,150,40,0.45)';
      ctx.shadowBlur = 12;
    }

    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(hScale, 1);
    ctx.translate(-sx, -sy);
    switch (type) {
      case 'tower': {
        const topY = b - H;
        fillPoly(ctx, [[sx - 9, b], [sx - 5, b - 12], [sx - 2, topY + 6], [sx - 0.5, topY + 6], [sx - 3, b - 12], [sx - 2.5, b]], P.side);
        fillPoly(ctx, [[sx + 9, b], [sx + 5, b - 12], [sx + 2, topY + 6], [sx + 0.5, topY + 6], [sx + 3, b - 12], [sx + 2.5, b]], P.side);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 7, b - 11, 14, 2);
        ctx.fillRect(sx - 5, b - 19, 10, 2);
        ctx.fillRect(sx - 3, b - 26, 6, 2);
        fillPoly(ctx, [[sx - 2, topY + 6], [sx + 2, topY + 6], [sx, topY - 2]], P.top);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 0.7, topY - 10, 1.4, 8);
        break;
      }
      case 'skyscraper': {
        const w = 9;
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - w / 2, b - H, w, H);
        ctx.fillStyle = P.side;
        ctx.fillRect(sx + w / 2, b - H + 2, 3, H - 2);
        ctx.fillStyle = P.top;
        ctx.fillRect(sx - w / 2, b - H - 5, w + 3, 5);
        ctx.fillRect(sx - w / 2 + 2, b - H - 9, w - 1, 4);
        ctx.fillRect(sx - 1, b - H - 14, 2, 5);
        ctx.fillStyle = P.accent;
        for (let ry = 6; ry < H - 2; ry += 5) {
          ctx.fillRect(sx - 3, b - H + ry, 1.4, 1.6);
          ctx.fillRect(sx + 1, b - H + ry, 1.4, 1.6);
        }
        break;
      }
      case 'pagoda': {
        const tiers = 3 + (seed % 3);
        let yy = b;
        for (let i = 0; i < tiers; i++) {
          const w = 22 - i * (8 / tiers);
          fillPoly(ctx, [[sx - w / 2, yy], [sx + w / 2, yy], [sx + w / 2 - 4, yy - 6], [sx - w / 2 + 4, yy - 6]], P.front);
          ctx.fillStyle = P.accent;
          ctx.fillRect(sx - w / 2 - 2, yy - 3, 3, 2);
          ctx.fillRect(sx + w / 2 - 1, yy - 3, 3, 2);
          ctx.fillStyle = P.side;
          ctx.fillRect(sx - w / 5, yy - 12, w * 0.4, 6);
          yy -= 10;
        }
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 1, yy - 7, 2, 9);
        break;
      }
      case 'palace': {
        const half = 16 + (seed % 3) * 3;
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - half, b - 9, half * 2, 9);
        ctx.fillStyle = P.front;
        for (let i = -half + 4; i <= half - 4; i += 5) ctx.fillRect(sx + i - 1, b - 9, 2.2, 7);
        fillPoly(ctx, [[sx - half - 4, b - 9], [sx + half + 4, b - 9], [sx + half - 2, b - 20], [sx - half + 2, b - 20]], P.front);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - half + 2, b - 21, half * 2 - 4, 2);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - half - 6, b - 11, 4, 2);
        ctx.fillRect(sx + half + 2, b - 11, 4, 2);
        break;
      }
      case 'dome': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 11, b - 11, 22, 11);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 9, b - 15, 18, 4);
        ctx.beginPath();
        ctx.arc(sx, b - 15, 9, Math.PI, 0);
        ctx.fillStyle = P.top;
        ctx.fill();
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 1, b - 27, 2, 5);
        ctx.beginPath();
        ctx.arc(sx, b - 28, 1.6, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'castle': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 16, b - 11, 32, 11);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 6, b - 21, 12, 21);
        fillPoly(ctx, [[sx - 8, b - 21], [sx + 8, b - 21], [sx, b - 29]], P.top);
        for (let i = -16; i <= 14; i += 5) ctx.fillRect(sx + i, b - 14, 3, 3);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 2, b - 17, 1.6, 2.4);
        ctx.fillRect(sx + 1, b - 11, 1.6, 2.4);
        break;
      }
      case 'colosseum': {
        ctx.fillStyle = P.side;
        ctx.save();
        ctx.translate(sx, b - 8);
        ctx.scale(1, 0.55);
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = P.front;
        ctx.save();
        ctx.translate(sx, b - 11);
        ctx.scale(1, 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = P.accent;
        for (let i = -10; i <= 10; i += 6) {
          ctx.beginPath();
          ctx.arc(sx + i, b - 11, 2.2, Math.PI, 0);
          ctx.fill();
        }
        break;
      }
      case 'clocktower': {
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 5, b - 30, 10, 30);
        ctx.fillStyle = P.side;
        ctx.fillRect(sx + 5, b - 30, 3, 30);
        ctx.fillStyle = P.top;
        ctx.beginPath();
        ctx.arc(sx, b - 23, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = P.accent;
        ctx.beginPath();
        ctx.arc(sx, b - 23, 2.2, 0, Math.PI * 2);
        ctx.fill();
        fillPoly(ctx, [[sx - 7, b - 30], [sx + 7, b - 30], [sx, b - 38]], P.top);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 0.7, b - 42, 1.4, 4);
        break;
      }
      case 'arch': {
        const half = 11 + (seed % 3);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - half - 2, b - 22, 5, 22);
        ctx.fillRect(sx + half - 3, b - 22, 5, 22);
        ctx.strokeStyle = P.front;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(sx, b - 22, half, Math.PI, 0);
        ctx.stroke();
        ctx.fillStyle = P.top;
        ctx.fillRect(sx - half - 3, b - 24, (half + 3) * 2, 4);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - half - 3, b - 20, (half + 3) * 2, 1.4);
        break;
      }
      case 'opera': {
        const shells = 2 + (seed % 2);
        const start = -((shells - 1) * 9) / 2;
        for (let i = 0; i < shells; i++) {
          const x = sx + start + i * 9;
          ctx.beginPath();
          ctx.moveTo(x, b);
          ctx.quadraticCurveTo(x + 2, b - 26 - i * 2, x + 12, b - 9);
          ctx.quadraticCurveTo(x + 7, b - 2, x, b);
          ctx.closePath();
          ctx.fillStyle = i === Math.floor(shells / 2) ? P.top : P.front;
          ctx.fill();
        }
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - (shells * 9 + 6) / 2, b - 3, shells * 9 + 6, 3);
        break;
      }
      case 'statue': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 7, b - 6, 14, 6);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 2.5, b - 23, 5, 17);
        ctx.beginPath();
        ctx.arc(sx, b - 26, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = P.top;
        ctx.fill();
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx + 1.6, b - 27, 2, 9);
        ctx.beginPath();
        ctx.arc(sx + 2.6, b - 28, 1.6, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'bridge': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 15, b - 6, 30, 2);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 12, b - 21, 3, 15);
        ctx.fillRect(sx + 9, b - 21, 3, 15);
        ctx.strokeStyle = P.accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - 12, b - 21);
        ctx.quadraticCurveTo(sx, b - 5, sx + 12, b - 21);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx - 12, b - 21);
        ctx.quadraticCurveTo(sx, b - 2, sx + 12, b - 21);
        ctx.stroke();
        for (let i = -9; i <= 9; i += 3) {
          ctx.beginPath();
          ctx.moveTo(sx + i, b - 10);
          ctx.lineTo(sx + i, b - 6);
          ctx.stroke();
        }
        break;
      }
      case 'pyramid': {
        fillPoly(ctx, [[sx - 17, b], [sx + 17, b], [sx, b - 28]], P.front);
        ctx.strokeStyle = P.side;
        ctx.lineWidth = 1;
        for (let k = 1; k < 4; k++) {
          const y = b - k * 7;
          const w = 17 * (1 - k / 4);
          ctx.beginPath();
          ctx.moveTo(sx - w, y);
          ctx.lineTo(sx + w, y);
          ctx.stroke();
        }
        break;
      }
      case 'obelisk': {
        fillPoly(ctx, [[sx - 4, b], [sx + 4, b], [sx + 1, b - 29], [sx - 1, b - 29]], P.front);
        fillPoly(ctx, [[sx - 1, b - 29], [sx + 1, b - 29], [sx, b - 34]], P.top);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 4, b - 2, 8, 2);
        break;
      }
      case 'temple': {
        const half = 14 + (seed % 3) * 2;
        const step = 5 + (seed % 2);
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - half - 3, b - 4, (half + 3) * 2, 4);
        ctx.fillStyle = P.front;
        for (let i = -half + 2; i <= half - 2; i += step) ctx.fillRect(sx + i - 1, b - 15, 2, 11);
        ctx.fillStyle = P.top;
        ctx.fillRect(sx - half, b - 18, half * 2, 3);
        fillPoly(ctx, [[sx - half, b - 18], [sx + half, b - 18], [sx, b - 26]], P.front);
        break;
      }
      case 'modern': {
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 11, b - 24, 4, 24);
        ctx.fillRect(sx - 2, b - 24, 4, 24);
        ctx.fillRect(sx + 7, b - 24, 4, 24);
        ctx.fillStyle = P.top;
        ctx.fillRect(sx - 14, b - 29, 28, 5);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 14, b - 25, 28, 1.2);
        break;
      }
      case 'sign': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 10, b - 16, 2, 16);
        ctx.fillRect(sx + 8, b - 16, 2, 16);
        ctx.fillStyle = P.top;
        ctx.fillRect(sx - 14, b - 25, 28, 12);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 12, b - 23, 24, 2);
        ctx.fillRect(sx - 12, b - 20, 24, 2);
        ctx.beginPath();
        ctx.arc(sx, b - 16, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = P.top;
        ctx.fill();
        break;
      }
      case 'wall': {
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 18, b - 11, 36, 11);
        for (let i = -18; i <= 18; i += 6) ctx.fillRect(sx + i, b - 15, 4, 4);
        break;
      }
      case 'forbidden': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 22, b - 7, 44, 7);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 19, b - 20, 38, 13);
        for (let x = -16; x <= 16; x += 6) ctx.fillRect(sx + x - 1, b - 19, 2, 11);
        fillPoly(ctx, [[sx - 24, b - 20], [sx + 24, b - 20], [sx + 16, b - 29], [sx - 16, b - 29]], P.top);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 16, b - 30, 32, 2);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 10, b - 35, 20, 5);
        fillPoly(ctx, [[sx - 14, b - 35], [sx + 14, b - 35], [sx + 8, b - 42], [sx - 8, b - 42]], P.top);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 2, b - 16, 4, 7);
        break;
      }
      case 'pearl': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 2, b - 38, 4, 38);
        ctx.fillStyle = P.front;
        ctx.beginPath();
        ctx.arc(sx, b - 9, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(sx, b - 23, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(sx, b - 34, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 0.7, b - 44, 1.4, 8);
        break;
      }
      case 'canton': {
        ctx.strokeStyle = P.front;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx - 11, b);
        ctx.quadraticCurveTo(sx - 3, b - 18, sx - 6, b - 36);
        ctx.moveTo(sx + 11, b);
        ctx.quadraticCurveTo(sx + 3, b - 18, sx + 6, b - 36);
        ctx.stroke();
        ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
          const y = b - 7 - i * 8;
          const w = 10 - i * 1.2;
          ctx.beginPath();
          ctx.moveTo(sx - w, y);
          ctx.lineTo(sx + w, y);
          ctx.stroke();
        }
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 0.7, b - 43, 1.4, 7);
        break;
      }
      case 'panda': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 5, b - 24, 10, 24);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 9, b - 27, 18, 4);
        ctx.beginPath();
        ctx.arc(sx, b - 33, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(sx - 4.5, b - 37, 2.3, 0, Math.PI * 2);
        ctx.arc(sx + 4.5, b - 37, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 3, b - 33.5, 1.6, 1.6);
        ctx.fillRect(sx + 1.4, b - 33.5, 1.6, 1.6);
        ctx.fillStyle = P.accent;
        for (let ry = b - 22; ry < b - 4; ry += 4) ctx.fillRect(sx - 3, ry, 6, 1);
        break;
      }
      case 'hongyadong': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 20, b - 5, 40, 5);
        for (let i = 0; i < 3; i++) {
          const y = b - 6 - i * 8;
          const w = 38 - i * 8;
          ctx.fillStyle = P.front;
          ctx.fillRect(sx - w / 2, y - 7, w, 7);
          fillPoly(ctx, [[sx - w / 2 - 3, y - 7], [sx + w / 2 + 3, y - 7], [sx + w / 2 - 3, y - 12], [sx - w / 2 + 3, y - 12]], P.top);
          ctx.fillStyle = P.accent;
          for (let x = -w / 2 + 4; x < w / 2 - 2; x += 6) ctx.fillRect(sx + x, y - 5, 2, 2);
        }
        break;
      }
      case 'yellowcrane': {
        for (let i = 0; i < 3; i++) {
          const y = b - 8 - i * 9;
          const w = 34 - i * 7;
          ctx.fillStyle = P.front;
          ctx.fillRect(sx - w / 2 + 4, y - 6, w - 8, 6);
          fillPoly(ctx, [[sx - w / 2, y], [sx + w / 2, y], [sx + w / 2 - 6, y - 6], [sx - w / 2 + 6, y - 6]], P.top);
          ctx.fillStyle = P.accent;
          ctx.fillRect(sx - w / 2 - 2, y - 2, 3, 2);
          ctx.fillRect(sx + w / 2 - 1, y - 2, 3, 2);
        }
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 1, b - 39, 2, 8);
        break;
      }
      case 'ferris': {
        const cx = sx;
        const cy = b - 22;
        const r = 16;
        ctx.strokeStyle = P.front;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          ctx.stroke();
          ctx.fillStyle = P.accent;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = P.side;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 8, b);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + 8, b);
        ctx.stroke();
        break;
      }
      case 'gate_of_orient': {
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 14, b - 33, 8, 33);
        ctx.fillRect(sx + 6, b - 33, 8, 33);
        fillPoly(ctx, [[sx - 14, b - 33], [sx + 14, b - 33], [sx + 10, b - 39], [sx - 10, b - 39]], P.top);
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 5, b - 22, 10, 22);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 14, b - 22, 28, 1.6);
        break;
      }
      case 'shell': {
        for (let i = 0; i < 3; i++) {
          const x = sx - 13 + i * 9;
          ctx.beginPath();
          ctx.moveTo(x, b);
          ctx.quadraticCurveTo(x + 2, b - 30 - i * 2, x + 12, b - 8);
          ctx.quadraticCurveTo(x + 7, b - 2, x, b);
          ctx.closePath();
          ctx.fillStyle = i === 1 ? P.top : P.front;
          ctx.fill();
        }
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 15, b - 3, 30, 3);
        break;
      }
      case 'buddha': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 14, b - 4, 28, 4);
        fillPoly(ctx, [[sx - 12, b - 4], [sx + 12, b - 4], [sx + 7, b - 7], [sx - 7, b - 7]], P.front);
        fillPoly(ctx, [[sx - 7, b - 7], [sx + 7, b - 7], [sx + 4, b - 25], [sx - 4, b - 25]], P.front);
        ctx.beginPath();
        ctx.arc(sx, b - 28, 4, 0, Math.PI * 2);
        ctx.fillStyle = P.top;
        ctx.fill();
        ctx.strokeStyle = P.accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, b - 28, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 1, b - 24, 2, 2);
        break;
      }
      case 'cave': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 21, b - 24, 42, 24);
        ctx.fillStyle = P.front;
        fillPoly(ctx, [[sx - 22, b - 24], [sx + 22, b - 24], [sx + 14, b - 30], [sx - 14, b - 30]], P.top);
        for (let i = -1; i <= 1; i++) {
          const x = sx + i * 12;
          ctx.fillStyle = 'rgba(12,10,8,0.55)';
          ctx.beginPath();
          ctx.arc(x, b - 10, 4.5, Math.PI, 0);
          ctx.fill();
          ctx.fillRect(x - 4.5, b - 10, 9, 10);
        }
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 2, b - 14, 4, 4);
        break;
      }
      case 'mountain': {
        fillPoly(ctx, [[sx - 22, b], [sx - 10, b - 28], [sx + 2, b]], P.front);
        fillPoly(ctx, [[sx - 2, b], [sx + 10, b - 38], [sx + 23, b]], P.front);
        fillPoly(ctx, [[sx - 12, b], [sx - 2, b], [sx + 6, b - 22], [sx - 3, b - 22]], P.side);
        fillPoly(ctx, [[sx - 10, b - 28], [sx - 4, b - 20], [sx + 2, b]], P.top);
        ctx.fillStyle = P.accent;
        fillPoly(ctx, [[sx + 7, b - 32], [sx + 10, b - 38], [sx + 13, b - 32]], P.accent);
        break;
      }
      case 'waterfall': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 21, b - 28, 42, 22);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 21, b - 28, 14, 22);
        ctx.fillRect(sx + 7, b - 28, 14, 22);
        ctx.strokeStyle = P.accent;
        ctx.lineWidth = 1.4;
        for (let x = -7; x <= 7; x += 3.5) {
          ctx.beginPath();
          ctx.moveTo(sx + x, b - 27);
          ctx.lineTo(sx + x, b - 4);
          ctx.stroke();
        }
        fillEllipse(ctx, sx, b - 3, 11, 3, P.top);
        break;
      }
      case 'pine': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 1.5, b - 8, 3, 8);
        for (let i = 0; i < 3; i++) {
          const y = b - 8 - i * 8;
          const w = 10 - i * 2.4;
          fillPoly(ctx, [[sx - w, y], [sx + w, y], [sx, y - 12]], P.front);
          ctx.fillStyle = P.top;
          fillPoly(ctx, [[sx - w * 0.55, y - 6], [sx + w * 0.55, y - 6], [sx, y - 12]], P.top);
        }
        break;
      }
      case 'tulou': {
        fillEllipse(ctx, sx, b - 10, 20, 12, P.side);
        fillEllipse(ctx, sx, b - 12, 18, 10, P.front);
        fillEllipse(ctx, sx, b - 12, 11, 6, P.top);
        fillEllipse(ctx, sx, b - 12, 5, 3, P.side);
        ctx.fillStyle = P.accent;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.arc(sx + i * 6, b - 10, 1, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'waterwheel': {
        ctx.strokeStyle = P.front;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, b - 14, 10, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(sx, b - 14);
          ctx.lineTo(sx + Math.cos(a) * 10, b - 14 + Math.sin(a) * 10);
          ctx.stroke();
        }
        ctx.strokeStyle = P.side;
        ctx.beginPath();
        ctx.moveTo(sx - 6, b);
        ctx.lineTo(sx, b - 14);
        ctx.lineTo(sx + 6, b);
        ctx.stroke();
        ctx.strokeStyle = P.accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - 18, b - 2);
        ctx.lineTo(sx + 18, b - 2);
        ctx.stroke();
        break;
      }
      case 'three_pagodas': {
        const heights = [18, 26, 20];
        const offsets = [-12, 0, 12];
        for (let k = 0; k < 3; k++) {
          const x = sx + offsets[k];
          let yy = b;
          const tiers = 2 + (k === 1 ? 1 : 0);
          for (let i = 0; i < tiers; i++) {
            const w = 10 - i * 2;
            fillPoly(ctx, [[x - w, yy], [x + w, yy], [x + w - 2, yy - 4], [x - w + 2, yy - 4]], P.front);
            yy -= heights[k] / tiers;
          }
          ctx.fillStyle = P.accent;
          ctx.fillRect(x - 0.7, yy - 3, 1.4, 4);
        }
        break;
      }
      case 'elephant': {
        fillEllipse(ctx, sx - 1, b - 17, 13, 10, P.front);
        ctx.fillStyle = P.front;
        ctx.beginPath();
        ctx.arc(sx + 11, b - 22, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = P.front;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(sx + 14, b - 18);
        ctx.quadraticCurveTo(sx + 18, b - 8, sx + 14, b - 2);
        ctx.stroke();
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 10, b - 9, 4, 9);
        ctx.fillRect(sx + 2, b - 9, 4, 9);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx + 13, b - 24, 1.5, 1.5);
        break;
      }
      case 'academy': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 20, b - 8, 40, 8);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 16, b - 20, 32, 12);
        for (let x = -13; x <= 13; x += 6) ctx.fillRect(sx + x - 1, b - 19, 2, 11);
        fillPoly(ctx, [[sx - 22, b - 20], [sx + 22, b - 20], [sx + 14, b - 28], [sx - 14, b - 28]], P.top);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 8, b - 26, 16, 3);
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 3, b - 12, 6, 12);
        break;
      }
      case 'pavilion': {
        ctx.fillStyle = P.side;
        ctx.fillRect(sx - 16, b - 4, 32, 4);
        ctx.fillStyle = P.front;
        for (let x = -12; x <= 12; x += 6) ctx.fillRect(sx + x - 1, b - 18, 2, 14);
        fillPoly(ctx, [[sx - 20, b - 18], [sx + 20, b - 18], [sx + 13, b - 24], [sx - 13, b - 24]], P.top);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 20, b - 19, 4, 2);
        ctx.fillRect(sx + 16, b - 19, 4, 2);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 9, b - 28, 18, 4);
        fillPoly(ctx, [[sx - 12, b - 28], [sx + 12, b - 28], [sx + 6, b - 34], [sx - 6, b - 34]], P.top);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 1, b - 38, 2, 4);
        break;
      }
      case 'potala': {
        ctx.fillStyle = P.side;
        fillPoly(ctx, [[sx - 24, b], [sx + 24, b], [sx + 16, b - 8], [sx - 16, b - 8]], P.side);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - 18, b - 22, 36, 14);
        ctx.fillStyle = P.top;
        ctx.fillRect(sx - 6, b - 30, 12, 22);
        ctx.fillStyle = P.accent;
        for (let x = -14; x <= 14; x += 5) ctx.fillRect(sx + x, b - 20, 2, 2);
        fillPoly(ctx, [[sx - 9, b - 30], [sx + 9, b - 30], [sx + 5, b - 35], [sx - 5, b - 35]], P.accent);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 1, b - 39, 2, 5);
        break;
      }
      default: {
        const w = 8 + (seed % 3);
        ctx.fillStyle = P.front;
        ctx.fillRect(sx - w / 2, b - H, w, H);
        ctx.fillStyle = P.side;
        ctx.fillRect(sx + w / 2, b - H + 2, 3, H - 2);
        ctx.fillStyle = P.accent;
        ctx.fillRect(sx - 1, b - H - 5, 2, 5);
        break;
      }
    }
    ctx.restore();
    ctx.shadowBlur = 0;
  },

  drawBeam(ctx, sx, sy, selected) {
    ctx.save();
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = selected ? 'rgba(255,224,120,0.8)' : 'rgba(255,174,60,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 4);
    ctx.lineTo(sx, sy - 46);
    ctx.stroke();
    ctx.restore();
  },

  drawCard(ctx, city, sx, sy, selected, now) {
    const w = selected ? 94 : 76;
    const h = selected ? 114 : 94;
    const bob = Math.sin(now / 900 + (city.seed % 360)) * 2.5;
    const cardX = sx - w / 2;
    const cardY = Math.max(sy - 48 - h + bob, 96);
    const cardBottom = cardY + h;
    this.cardRects[city.place] = { x: cardX, y: cardY, w: w, h: h };

    ctx.beginPath();
    ctx.moveTo(sx, sy - 46);
    ctx.lineTo(sx, cardBottom);
    ctx.strokeStyle = selected ? 'rgba(255,224,120,0.55)' : 'rgba(255,174,60,0.28)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    roundRectPath(ctx, cardX, cardY, w, h, 7);
    ctx.fillStyle = '#FFFDF7';
    ctx.fill();
    ctx.restore();

    const pad = 6;
    const capH = 20;
    const px = cardX + pad;
    const py = cardY + pad;
    const pw = w - pad * 2;
    const ph = h - pad * 2 - capH;

    const photoSrc = photoUtil.resolvePhotoPath(city.photo);
    const img = photoSrc ? this.imageCache[photoSrc] : null;
    if (img && img.width) {
      this.drawCover(ctx, img, px, py, pw, ph, 3);
    } else {
      const g = ctx.createLinearGradient(px, py, px + pw, py + ph);
      g.addColorStop(0, '#2A3566');
      g.addColorStop(0.6, '#1A2450');
      g.addColorStop(1, '#FF7A18');
      ctx.save();
      roundRectPath(ctx, px, py, pw, ph, 3);
      ctx.clip();
      ctx.fillStyle = g;
      ctx.fillRect(px, py, pw, ph);
      ctx.fillStyle = 'rgba(255,217,138,0.9)';
      ctx.font = '600 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✺', px + pw / 2, py + ph / 2 - 4);
      ctx.font = '8px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillText(city.videos && city.videos.length ? '视频' : '等待照片', px + pw / 2, py + ph / 2 + 12);
      ctx.restore();
    }

    if (city.videos && city.videos.length) {
      const vx = px + pw / 2;
      const vy = py + ph / 2;
      ctx.beginPath();
      ctx.arc(vx, vy, 11, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8,12,34,0.68)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,217,138,0.85)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(vx - 3, vy - 5);
      ctx.lineTo(vx + 5, vy);
      ctx.lineTo(vx - 3, vy + 5);
      ctx.closePath();
      ctx.fillStyle = '#FFD98A';
      ctx.fill();
    }

    ctx.fillStyle = '#3A352C';
    ctx.font = '600 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(city.place, cardX + w / 2, cardY + h - 7);

    ctx.save();
    ctx.translate(cardX + w / 2, cardY + 2);
    ctx.rotate(-0.08);
    ctx.fillStyle = 'rgba(255,212,0,0.72)';
    ctx.fillRect(-16, -4, 32, 9);
    ctx.restore();

    if (selected) {
      roundRectPath(ctx, cardX - 3, cardY - 3, w + 6, h + 6, 9);
      ctx.strokeStyle = '#FFE066';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  },

  drawCover(ctx, img, x, y, w, h, r) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, r);
    ctx.clip();
    const iw = img.width;
    const ih = img.height;
    const s = Math.max(w / iw, h / ih);
    const dw = iw * s;
    const dh = ih * s;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
  },

  drawNamePill(ctx, place, sx, sy, selected) {
    ctx.font = '600 9px sans-serif';
    const tw = ctx.measureText(place).width;
    const w = tw + 18;
    const h = 18;
    const x = sx - w / 2;
    const y = sy + 10;
    roundRectPath(ctx, x, y, w, h, 9);
    ctx.fillStyle = 'rgba(8,12,34,0.82)';
    ctx.fill();
    ctx.strokeStyle = selected ? 'rgba(255,224,102,0.9)' : 'rgba(255,174,60,0.45)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = selected ? '#FFE066' : '#FFD98A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(place, sx, y + h / 2 + 0.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  },

  drawEmpty(ctx, view, now) {
    const c = sceneUtil.projectPoint(0, 0, 0, view);
    const pulse = 0.5 + 0.5 * Math.sin(now / 700);
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(255,174,60,' + (0.35 + pulse * 0.25).toFixed(2) + ')';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(c[0], c[1], 26 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(255,217,138,0.85)';
    ctx.font = '600 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('＋', c[0], c[1] - 1);
    ctx.font = '9px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillText('点亮第一座城市', c[0], c[1] + 40);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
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
    return { x: x, y: y };
  },

  touchDist(touches) {
    if (!touches || touches.length < 2) return 0;
    const a = touches[0];
    const b = touches[1];
    const x1 = a.x === undefined ? a.clientX : a.x;
    const y1 = a.y === undefined ? a.clientY : a.y;
    const x2 = b.x === undefined ? b.clientX : b.x;
    const y2 = b.y === undefined ? b.clientY : b.y;
    return Math.sqrt((x1 - x2) * (x1 - x2) + (y1 - y2) * (y1 - y2));
  },

  onTouchStart(e) {
    const st = this.state;
    if (e.touches.length >= 2) {
      st.pinch = true;
      st.dragging = false;
      st.startDist = this.touchDist(e.touches);
      st.startZoom = st.zoom;
      st.moved = true;
      return;
    }
    st.pinch = false;
    st.dragging = true;
    st.moved = false;
    const p = this.touchPoint(e, false);
    st.startX = p.x;
    st.startY = p.y;
    st.startYaw = st.yaw;
    st.startPitch = st.pitch;
    st.startTime = Date.now();
  },

  onTouchMove(e) {
    const st = this.state;
    if (st.pinch && e.touches.length >= 2) {
      const d = this.touchDist(e.touches);
      if (st.startDist > 0) {
        st.zoom = Math.min(2.2, Math.max(0.7, st.startZoom * (d / st.startDist)));
      }
      return;
    }
    if (!st.dragging) return;
    const p = this.touchPoint(e, false);
    const dx = p.x - st.startX;
    const dy = p.y - st.startY;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) st.moved = true;
    st.yaw = st.startYaw + dx * 0.006;
    st.pitch = Math.min(68 * sceneUtil.DEG, Math.max(30 * sceneUtil.DEG, st.startPitch - dy * 0.002));
  },

  onTouchEnd(e) {
    const st = this.state;
    if (st.pinch) {
      st.pinch = false;
      return;
    }
    st.dragging = false;
    if (!st.moved && Date.now() - st.startTime < 450) {
      const p = this.touchPoint(e, true);
      this.handleTap(p.x, p.y);
    }
  },

  handleTap(x, y) {
    const list = this.screenCities || [];
    let picked = null;
    for (let i = list.length - 1; i >= 0; i--) {
      const rect = this.cardRects[list[i].city.place];
      if (rect && x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h) {
        picked = list[i];
        break;
      }
    }
    if (!picked) {
      const density = this.densityScale || 1;
      picked = sceneUtil.hitCity(list, x, y, Math.max(14, Math.min(26, 28 * density)));
    }
    if (picked) this.selectCity(picked.city);
    else this.clearCity();
  },

  selectCity(city) {
    this.selectedPlace = city.place;
    const landmarkName = city.landmark && city.landmark.z ? city.landmark.z : '城市地标';
    const rawPhotos = city.photos || [];
    const photos = [];
    const previews = [];
    for (let i = 0; i < rawPhotos.length; i++) {
      const src = photoUtil.resolvePhotoPath(rawPhotos[i]);
      if (!src) continue;
      photos.push(src);
      previews.push(photoUtil.resolvePhotoPath((city.previews && city.previews[i]) || rawPhotos[i]) || src);
    }
    const videos = (city.videos || []).map((v) => ({
      src: v.src,
      thumb: v.thumb ? photoUtil.resolvePhotoPath(v.thumb) : '',
      durationText: photoUtil.formatDuration(v.duration)
    }));
    const subParts = [city.visits + ' 次旅程'];
    if (photos.length) subParts.push(photos.length + ' 张照片');
    if (videos.length) subParts.push(videos.length + ' 段视频');
    if (city.date) subParts.push(monthText(city.date));
    subParts.push('地标：' + landmarkName);
    this.setData({
      selectedCity: {
        place: city.place,
        lit: city.lit,
        photos: photos,
        previews: previews.slice(0, 12),
        videos: videos,
        landmarkName: landmarkName,
        lon: city.lon,
        lat: city.lat,
        sub: city.lit ? subParts.join(' · ') : '还没点亮 · 地标：' + landmarkName
      },
      addLabel: city.lit ? '＋ 添加旅程' : '＋ 点亮 ' + city.place
    }, () => {
      setTimeout(() => {
        this.resizeCanvas();
        this.startFocus(city);
      }, 80);
    });
    try {
      wx.vibrateShort({ type: 'light' });
    } catch (e) {}
  },

  startFocus(city) {
    if (!this.canvas || !this.baseScale) return;
    const st = this.state;
    if (st.zoom !== 1) st.zoom = 1;
    const baseView = {
      yaw: st.yaw,
      pitch: st.pitch,
      scale: this.baseScale,
      cx: this.cx,
      cy: this.baseCy
    };
    const p = sceneUtil.projectPoint(city.x, city.y, 0, baseView);
    const K = 2.2;
    const toX = this.width / 2 - (p[0] - this.cx) * K - this.cx;
    const toY = this.height * 0.42 - (p[1] - this.baseCy) * K - this.baseCy;
    this.focusAnim = {
      start: Date.now(),
      dur: 480,
      fromK: this.focusK || 1,
      toK: K,
      fromX: this.focusPanX || 0,
      toX: toX,
      fromY: this.focusPanY || 0,
      toY: toY
    };
  },

  clearCity() {
    this.selectedPlace = '';
    this.setData({ selectedCity: null, addLabel: '＋ 添加旅程' }, () => {
      setTimeout(() => this.resizeCanvas(), 80);
    });
    this.focusAnim = {
      start: Date.now(),
      dur: 420,
      fromK: this.focusK || 1,
      toK: 1,
      fromX: this.focusPanX || 0,
      toX: 0,
      fromY: this.focusPanY || 0,
      toY: 0
    };
  },

  previewVideo(e) {
    const index = Number(e.currentTarget.dataset.index);
    const list = this.data.selectedCity ? this.data.selectedCity.videos : [];
    if (!list || !list.length) return;
    const sources = list.map((v) => ({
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

  previewPhoto(e) {
    const index = Number(e.currentTarget.dataset.index);
    const raw = this.data.selectedCity ? this.data.selectedCity.photos : [];
    const urls = raw.map(photoUtil.resolvePhotoPath).filter(Boolean);
    if (!urls.length) return;
    const current = photoUtil.resolvePhotoPath(raw[index]) || urls[0];
    wx.previewImage({
      urls: urls,
      current: current,
      fail: () => wx.showToast({ title: '照片暂时无法预览', icon: 'none' })
    });
  },

  goBack() {
    wx.navigateBack({
      fail: () => wx.switchTab({ url: '/pages/planet/index' })
    });
  },

  onShareAppMessage() {
    const zh = this.data.countryZh || '世界';
    return {
      title: zh + ' 3D 城市 · 看看城市地标',
      path: '/packageScene/pages/country3d/index?countryId=' + encodeURIComponent(this.countryId || '')
    };
  },

  onShareTimeline() {
    const zh = this.data.countryZh || '世界';
    return {
      title: zh + ' 3D 城市 · 看看城市地标',
      query: 'countryId=' + encodeURIComponent(this.countryId || '')
    };
  },

  goAdd() {
    let url = '/pages/add/index?countryId=' + this.countryId;
    const sel = this.data.selectedCity;
    if (sel) {
      url += '&place=' + encodeURIComponent(sel.place);
      if (sel.lon != null && sel.lat != null) {
        url += '&lon=' + sel.lon + '&lat=' + sel.lat;
      }
    }
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '打开失败，请重试', icon: 'none' })
    });
  },

  openCityAlbum() {
    const sel = this.data.selectedCity;
    if (!sel) return;
    let url = '/pages/city/index?countryId=' + encodeURIComponent(this.countryId) +
      '&place=' + encodeURIComponent(sel.place) +
      '&countryZh=' + encodeURIComponent(this.data.countryZh || '');
    if (sel.lon != null && sel.lat != null) {
      url += '&lon=' + sel.lon + '&lat=' + sel.lat;
    }
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '打开相册失败', icon: 'none' })
    });
  }
});
