const mapUtil = require('../../utils/map');

const MAP = mapUtil.MAP;
const PREFECTURES = require('../../data/cn-prefectures');
const SPECIAL_DISTRICTS = require('../../data/special-districts');
const SEA_CODE = 'JD';
const IMG_W = 1080;
const IMG_H = 777;
const NATIONAL = mapUtil.BOUNDS;

function tracePaths(ctx, paths) {
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i];
    if (!path.length) continue;
    ctx.moveTo(path[0][0], path[0][1]);
    for (let j = 1; j < path.length; j++) ctx.lineTo(path[j][0], path[j][1]);
    ctx.closePath();
  }
}

function hexToRgba(hex, alpha) {
  const value = String(hex || '').replace('#', '');
  if (value.length !== 6) return 'rgba(255, 122, 24, ' + alpha + ')';
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
}

function isHainanMainland(point) {
  return point[0] < 112 && point[1] > 17.6;
}

function featureBounds(feature, code) {
  let minLon = 999;
  let maxLon = -999;
  let minLat = 999;
  let maxLat = -999;
  for (let i = 0; i < feature.rings.length; i++) {
    const ring = feature.rings[i];
    for (let j = 0; j < ring.length; j += 2) {
      const lon = ring[j];
      const lat = ring[j + 1];
      // 海南三沙群岛远离本岛，纳入取景会把本岛压缩成小图；本岛视图只按本岛范围取景。
      if (code === '31' && !isHainanMainland([lon, lat])) continue;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  // 港澳面积很小，按大陆省份的取景会缩成一个点，单独放大。
  let pad = 0.35;
  let minSpan = 2.4;
  if (code === 'HK') {
    pad = 0.05;
    minSpan = 0.85;
  } else if (code === 'MO') {
    pad = 0.02;
    minSpan = 0.2;
  }
  minLon -= pad;
  maxLon += pad;
  minLat -= pad;
  maxLat += pad;
  const cx = (minLon + maxLon) / 2;
  const cy = (minLat + maxLat) / 2;
  if (maxLon - minLon < minSpan) {
    minLon = cx - minSpan / 2;
    maxLon = cx + minSpan / 2;
  }
  if (maxLat - minLat < minSpan) {
    minLat = cy - minSpan / 2;
    maxLat = cy + minSpan / 2;
  }
  return {
    lonMin: Math.max(NATIONAL.lonMin, minLon),
    lonMax: Math.min(NATIONAL.lonMax, maxLon),
    latMin: Math.max(NATIONAL.latMin, minLat),
    latMax: Math.min(NATIONAL.latMax, maxLat)
  };
}

Component({
  properties: {
    code: { type: String, value: '' },
    cities: { type: Array, value: [] },
    color: { type: String, value: '#FF7A18' },
    focusDirection: { type: String, value: 'all' },
    focusName: { type: String, value: '' },
    reviewNumber: { type: String, value: '' },
    source: { type: String, value: '天地图' }
  },

  data: {
    ready: false,
    focusCount: 0
  },

  lifetimes: {
    ready() {
      this.initCanvas();
    },
    detached() {
      // 组件销毁后不再执行挂起的重试、延迟重绘与纹理加载定时器
      this.disposed = true;
      if (this.retryTimer) clearTimeout(this.retryTimer);
      if (this.redrawTimer) clearTimeout(this.redrawTimer);
      if (this.textureTimer) clearTimeout(this.textureTimer);
      this.retryTimer = null;
      this.redrawTimer = null;
      this.textureTimer = null;
      this.tapStart = null;
    }
  },

  observers: {
    'code, cities, focusDirection'() {
      // 按方位筛选时只有当前方向的城市可点可标注：给模板读屏标签与底部提示提供可点城市数
      const list = this.data.cities || [];
      const focus = this.data.focusDirection || 'all';
      let focusCount = list.length;
      if (focus !== 'all') {
        focusCount = 0;
        for (let i = 0; i < list.length; i++) {
          if (list[i] && list[i].direction === focus) focusCount++;
        }
      }
      if (this.data.focusCount !== focusCount) this.setData({ focusCount: focusCount });
      this.draw();
    }
  },

  pageLifetimes: {
    show() {
      if (this.ctx) this.draw();
      else this.initCanvas();
    }
  },

  methods: {
    initCanvas() {
      if (this.ctx || this.disposed || this.initing) return;
      this.initing = true;
      this.createSelectorQuery()
        .select('#province-canvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          this.initing = false;
          if (this.disposed) return;
          const info = res && res[0];
          if (!info || !info.node || !info.width || !info.height) {
            this.retry = (this.retry || 0) + 1;
            if (this.retry < 4) this.retryTimer = setTimeout(() => this.initCanvas(), 120);
            return;
          }
          const dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
          const canvas = info.node;
          canvas.width = Math.round(info.width * dpr);
          canvas.height = Math.round(info.height * dpr);
          const ctx = canvas.getContext('2d');
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          this.canvas = canvas;
          this.ctx = ctx;
          this.width = info.width;
          this.height = info.height;
          this.createSelectorQuery()
            .select('#province-canvas')
            .boundingClientRect((rect) => {
              this.rect = rect;
            })
            .exec();
          this.setData({ ready: true });
          this.loadTexture(canvas, '/images/cn-texture-low.jpg', true);
          this.draw();
          this.redrawTimer = setTimeout(() => {
            if (this.ctx) this.draw();
          }, 120);
        });
    },

    loadTexture(canvas, src, isLow) {
      if (this.disposed) return;
      const img = canvas.createImage();
      img.onload = () => {
        if (this.disposed) return;
        if (isLow) {
          this.lowTexture = img;
          this.draw();
          this.textureTimer = setTimeout(() => this.loadTexture(canvas, '/images/cn-texture.jpg', false), 220);
        } else {
          this.highTexture = img;
          this.draw();
        }
      };
      img.onerror = () => {
        if (this.disposed) return;
        if (isLow) this.lowTexture = null;
        else this.highTexture = null;
        this.draw();
        if (isLow) this.textureTimer = setTimeout(() => this.loadTexture(canvas, '/images/cn-texture.jpg', false), 220);
      };
      img.src = src;
    },

    draw() {
      if (this.disposed) return;
      const ctx = this.ctx;
      if (!ctx || !this.width || !this.height) return;
      const w = this.width;
      const h = this.height;
      const code = this.data.code;
      const feature = MAP.features.find((f) => f.code === code);
      if (!feature || code === SEA_CODE) return;
      ctx.clearRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.7);
      glow.addColorStop(0, hexToRgba(this.data.color, 0.2));
      glow.addColorStop(1, hexToRgba(this.data.color, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const specialDistricts = SPECIAL_DISTRICTS[code] && SPECIAL_DISTRICTS[code][feature.name];
      const hasSpecial = !!(specialDistricts && specialDistricts.length);
      // 港澳的省级轮廓过于概括，用区界拼出海岸线；直辖市仍用省界，只叠一层区界。
      const cellShape = hasSpecial && (code === 'HK' || code === 'MO');
      let drawFeature = feature;
      if (cellShape) {
        const mergedRings = [];
        for (let i = 0; i < specialDistricts.length; i++) {
          const rings = specialDistricts[i].rings || [];
          for (let r = 0; r < rings.length; r++) {
            if (rings[r] && rings[r].length >= 6) mergedRings.push(rings[r]);
          }
        }
        if (mergedRings.length) drawFeature = { rings: mergedRings, center: feature.center };
      }

      const bounds = featureBounds(drawFeature, code);
      const view = mapUtil.makeView(bounds, w, h, 16);
      const rectX = view.offsetX;
      const rectY = view.offsetY;
      const rectW = (bounds.lonMax - bounds.lonMin) * view.cosLat * view.scale;
      const rectH = (bounds.latMax - bounds.latMin) * view.scale;
      const paths = mapUtil.pathsFor(drawFeature, view);

      ctx.save();
      ctx.beginPath();
      tracePaths(ctx, paths);
      ctx.clip();
      const texture = this.highTexture || this.lowTexture;
      if (texture) {
        const imageW = texture.width || IMG_W;
        const imageH = texture.height || IMG_H;
        const sx = (bounds.lonMin - NATIONAL.lonMin) / (NATIONAL.lonMax - NATIONAL.lonMin) * imageW;
        const sy = (NATIONAL.latMax - bounds.latMax) / (NATIONAL.latMax - NATIONAL.latMin) * imageH;
        const sw = (bounds.lonMax - bounds.lonMin) / (NATIONAL.lonMax - NATIONAL.lonMin) * imageW;
        const sh = (bounds.latMax - bounds.latMin) / (NATIONAL.latMax - NATIONAL.latMin) * imageH;
        ctx.drawImage(texture, sx, sy, sw, sh, rectX, rectY, rectW, rectH);
        const shade = ctx.createLinearGradient(0, rectY, 0, rectY + rectH);
        shade.addColorStop(0, 'rgba(7, 12, 30, 0.18)');
        shade.addColorStop(0.5, 'rgba(7, 12, 30, 0)');
        shade.addColorStop(1, 'rgba(7, 12, 30, 0.55)');
        ctx.fillStyle = shade;
        ctx.fillRect(rectX, rectY, rectW, rectH);
      } else {
        const fallback = ctx.createLinearGradient(rectX, rectY, rectX + rectW, rectY + rectH);
        fallback.addColorStop(0, hexToRgba(this.data.color, 0.55));
        fallback.addColorStop(1, 'rgba(34, 48, 90, 0.95)');
        ctx.fillStyle = fallback;
        ctx.fillRect(rectX, rectY, rectW, rectH);
      }
      ctx.restore();

      const cities = this.data.cities || [];
      const cityEntries = {};
      const prefectureList = PREFECTURES[code] || [];
      for (let i = 0; i < prefectureList.length; i++) {
        cityEntries[prefectureList[i].name] = prefectureList[i];
      }
      const focus = this.data.focusDirection || 'all';
      if (!cellShape) {
        ctx.save();
        ctx.beginPath();
        tracePaths(ctx, paths);
        ctx.clip();
        for (let i = 0; i < cities.length; i++) {
          const city = cities[i];
          const entry = cityEntries[city.name];
          const rings = entry && entry.boundary;
          if (!rings || !rings.length) continue;
          const dim = focus !== 'all' && city.direction !== focus;
          ctx.beginPath();
          for (let r = 0; r < rings.length; r++) {
            const ring = rings[r];
            if (!ring || ring.length < 6) continue;
            const first = mapUtil.project(ring[0], ring[1], view);
            ctx.moveTo(first[0], first[1]);
            for (let j = 2; j < ring.length; j += 2) {
              const point = mapUtil.project(ring[j], ring[j + 1], view);
              ctx.lineTo(point[0], point[1]);
            }
            ctx.closePath();
          }
          if (city.visited && !dim) {
            ctx.fillStyle = hexToRgba(this.data.color, 0.11);
            ctx.fill();
          }
          ctx.strokeStyle = dim ? 'rgba(255, 253, 247, 0.12)' : (city.visited ? 'rgba(255, 253, 247, 0.58)' : 'rgba(255, 253, 247, 0.28)');
          ctx.lineWidth = dim ? 0.6 : (city.visited ? 1.1 : 0.8);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (hasSpecial) {
        // 港澳：区界拼图；直辖市：省界内叠区界。奇偶格微差填色，边境与岛屿更清楚。
        const visited = !!(cities[0] && cities[0].visited);
        const cells = [];
        for (let i = 0; i < specialDistricts.length; i++) {
          const rings = specialDistricts[i].rings || [];
          const path = [];
          for (let r = 0; r < rings.length; r++) {
            const ring = rings[r];
            if (!ring || ring.length < 6) continue;
            const projected = [];
            for (let j = 0; j < ring.length; j += 2) projected.push(mapUtil.project(ring[j], ring[j + 1], view));
            path.push(projected);
          }
          if (path.length) cells.push(path);
        }
        if (cellShape) {
          for (let i = 0; i < cells.length; i++) {
            ctx.beginPath();
            tracePaths(ctx, cells[i]);
            ctx.fillStyle = i % 2 ? 'rgba(255, 253, 247, 0.04)' : hexToRgba(this.data.color, visited ? 0.15 : 0.07);
            ctx.fill();
          }
        } else {
          ctx.save();
          ctx.beginPath();
          tracePaths(ctx, paths);
          ctx.clip();
          for (let i = 0; i < cells.length; i++) {
            ctx.beginPath();
            tracePaths(ctx, cells[i]);
            ctx.fillStyle = i % 2 ? 'rgba(255, 253, 247, 0.02)' : hexToRgba(this.data.color, 0.045);
            ctx.fill();
          }
          ctx.restore();
        }
        ctx.strokeStyle = 'rgba(255, 253, 247, 0.32)';
        ctx.lineWidth = 0.8;
        for (let i = 0; i < cells.length; i++) {
          ctx.beginPath();
          tracePaths(ctx, cells[i]);
          ctx.stroke();
        }
      }

      ctx.save();
      ctx.beginPath();
      tracePaths(ctx, paths);
      ctx.strokeStyle = this.data.color;
      ctx.lineWidth = cellShape ? 1.1 : 2;
      ctx.shadowColor = this.data.color;
      ctx.shadowBlur = cellShape ? 5 : 12;
      ctx.stroke();
      ctx.restore();

      const cityFocus = focus;
      const hitAreas = [];
      const labels = [];
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const projected = [];
      for (let i = 0; i < cities.length; i++) {
        const city = cities[i];
        if (city.lon == null || city.lat == null) continue;
        const p = mapUtil.project(city.lon, city.lat, view);
        if (p[0] < 4 || p[0] > w - 4 || p[1] < 4 || p[1] > h - 4) continue;
        projected.push({ city: city, x: p[0], y: p[1] });
      }
      // 官方中心坐标相同的城市（如新疆的博尔塔拉与双河）完全重叠，光点错开一点才能分别点中
      const placedCities = mapUtil.spreadOverlap(projected);
      for (let i = 0; i < placedCities.length; i++) {
        const city = placedCities[i].city;
        const p = [placedCities[i].x, placedCities[i].y];
        const inFocus = cityFocus === 'all' || city.direction === cityFocus;
        const dim = cityFocus !== 'all' && !inFocus;
        if (!dim && (city.visited || (focus !== 'all' && inFocus))) {
          ctx.beginPath();
          ctx.arc(p[0], p[1], city.visited ? 4 : 3.4, 0, Math.PI * 2);
          ctx.fillStyle = this.data.color;
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 253, 247, 0.95)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(p[0], p[1], dim ? 1.6 : 2.2, 0, Math.PI * 2);
          ctx.fillStyle = dim ? 'rgba(255, 253, 247, 0.25)' : 'rgba(255, 253, 247, 0.5)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(7, 12, 30, 0.55)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
        // 按方位筛选时只命中当前方向的城市，与列表一致；被淡化的其他方向光点不响应点按
        if (focus === 'all' || inFocus) hitAreas.push({ city: city, x: p[0], y: p[1], radius: 14 });
        if (focus === 'all' || inFocus) {
          labels.push({ name: city.name, x: p[0] + 7, y: p[1] - 1, visited: city.visited });
        }
      }

      labels.sort((a, b) => (b.visited ? 1 : 0) - (a.visited ? 1 : 0));
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const placed = [];
      for (let i = 0; i < labels.length; i++) {
        const label = labels[i];
        ctx.font = label.visited ? '700 10px sans-serif' : '600 9px sans-serif';
        const width = ctx.measureText(label.name).width;
        let labelX = label.x;
        if (labelX + width > w - 4) labelX = Math.max(4, labelX - width - 12);
        let labelY = label.y;
        if (labelY < 8) labelY = 8;
        if (labelY > h - 8) labelY = h - 8;
        const rect = {
          x: labelX - 1,
          y: labelY - (label.visited ? 6 : 5),
          w: width + 2,
          h: label.visited ? 12 : 11
        };
        let conflict = false;
        for (let j = 0; j < placed.length; j++) {
          if (rect.x < placed[j].x + placed[j].w && rect.x + rect.w > placed[j].x &&
              rect.y < placed[j].y + placed[j].h && rect.y + rect.h > placed[j].y) {
            conflict = true;
            break;
          }
        }
        if (conflict) continue;
        placed.push(rect);
        ctx.save();
        ctx.shadowColor = 'rgba(7, 12, 30, 0.8)';
        ctx.shadowBlur = 3;
        ctx.fillStyle = label.visited ? '#FFFDF8' : 'rgba(230, 236, 255, 0.86)';
        ctx.fillText(label.name, labelX, labelY);
        ctx.restore();
      }

      this.hitAreas = hitAreas;

      if (this.data.reviewNumber) {
        ctx.save();
        ctx.font = '400 8px sans-serif';
        ctx.fillStyle = 'rgba(230, 236, 255, 0.6)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText('审图号 ' + this.data.reviewNumber + ' · ' + (this.data.source || '天地图'), 8, h - 6);
        ctx.restore();
      }
    },

    onTouchStart(e) {
      if (e && e.touches && e.touches.length > 1) {
        this.tapSeq = (this.tapSeq || 0) + 1;
        this.tapStart = null;
        return;
      }
      this.tapSeq = (this.tapSeq || 0) + 1;
      this.tapStart = mapUtil.snapshotTouch(e);
    },

    onTouchCancel() {
      this.tapSeq = (this.tapSeq || 0) + 1;
      this.tapStart = null;
    },

    onTouch(e) {
      const startTouch = this.tapStart;
      this.tapStart = null;
      if (!mapUtil.snapshotTouch(e)) return;
      const seq = this.tapSeq || 0;
      const points = mapUtil.resolveTap(this, '#province-canvas', startTouch, e, (start, point) => {
        if ((this.tapSeq || 0) !== seq) return;
        this.finishTap(start, point);
      });
      if (points) this.finishTap(points.start, points.end);
    },

    finishTap(start, point) {
      if (!point || !mapUtil.isTap(start, point)) return;
      const city = mapUtil.hitCity(this.hitAreas || [], point.x, point.y);
      if (city) {
        try {
          wx.vibrateShort({ type: 'light', fail() {} });
        } catch (err) {}
        this.triggerEvent('select', { city: city });
      }
    }
  }
});
