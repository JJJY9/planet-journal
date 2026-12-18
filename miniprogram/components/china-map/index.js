const mapUtil = require('../../utils/map');

const MAP = mapUtil.MAP;
const MAP_FEATURES = MAP.features;
const MAP_LINES = MAP.lines || [];
const TINY_HIT = { HK: 8, MO: 7 };

// 左下角南海诸岛示意图框：绘制与点按排除共用同一份位置，点示意图不触发主图省份/城市选中
const INSET_BOX = { x: 12, bottom: 8, w: 58, h: 68 };
function insetBox(height) {
  return { x: INSET_BOX.x, y: height - INSET_BOX.h - INSET_BOX.bottom, w: INSET_BOX.w, h: INSET_BOX.h };
}
function inInset(point, height) {
  if (!point || !(height > 0)) return false;
  const box = insetBox(height);
  return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
}

function tracePaths(ctx, paths) {
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i];
    if (!path.length) continue;
    ctx.moveTo(path[0][0], path[0][1]);
    for (let j = 1; j < path.length; j++) ctx.lineTo(path[j][0], path[j][1]);
    ctx.closePath();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function overlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function seeded(seed) {
  let state = seed;
  return function () {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
}

function luminance(hex) {
  const value = String(hex || '').replace('#', '');
  if (value.length !== 6) return 0;
  const channel = (start) => {
    const c = parseInt(value.slice(start, start + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function textOn(hex) {
  return luminance(hex) > 0.3 ? '#171A2E' : '#FFFDF8';
}

Component({
  properties: {
    provinces: { type: Array, value: [] },
    cities: { type: Array, value: [] },
    route: { type: Array, value: [] },
    visitedCount: { type: Number, value: 0 },
    total: { type: Number, value: 34 },
    reviewNumber: { type: String, value: '' },
    source: { type: String, value: '天地图' }
  },

  data: {
    ready: false
  },

  lifetimes: {
    ready() {
      this.initCanvas();
    },
    detached() {
      // 组件销毁后不再执行挂起的重试/导出定时器与异步回调
      this.disposed = true;
      if (this.exportTimer) clearTimeout(this.exportTimer);
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.exportTimer = null;
      this.retryTimer = null;
      this.tapStart = null;
    }
  },

  observers: {
    'provinces, cities, route'() {
      this.draw();
    }
  },

  methods: {
    initCanvas() {
      if (this.ctx || this.disposed) return;
      this.createSelectorQuery()
        .select('#china-map')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (this.disposed) return;
          const info = res && res[0];
          if (!info || !info.node || !info.width || !info.height) {
            this.initRetry = (this.initRetry || 0) + 1;
            if (this.initRetry < 4) this.retryTimer = setTimeout(() => this.initCanvas(), 120);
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
            .select('#china-map')
            .boundingClientRect((rect) => {
              this.rect = rect;
            })
            .exec();
          this.setData({ ready: true });
          this.draw();
        });
    },

    draw() {
      if (this.disposed) return;
      const ctx = this.ctx;
      if (!ctx || !this.width || !this.height) return;
      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);

      const base = ctx.createLinearGradient(0, 0, w * 0.7, h);
      base.addColorStop(0, '#0B1230');
      base.addColorStop(0.55, '#141D46');
      base.addColorStop(1, '#0C2036');
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.18, 0, 0, w * 0.18, 0, w * 0.8);
      glow.addColorStop(0, 'rgba(255, 210, 74, 0.16)');
      glow.addColorStop(1, 'rgba(255, 210, 74, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const cool = ctx.createRadialGradient(w * 0.92, h * 0.86, 0, w * 0.92, h * 0.86, w * 0.7);
      cool.addColorStop(0, 'rgba(61, 107, 255, 0.18)');
      cool.addColorStop(1, 'rgba(61, 107, 255, 0)');
      ctx.fillStyle = cool;
      ctx.fillRect(0, 0, w, h);

      const rand = seeded(20261106);
      for (let i = 0; i < 46; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const radius = 0.4 + rand() * 1.1;
        ctx.globalAlpha = 0.18 + rand() * 0.5;
        ctx.fillStyle = i % 6 === 0 ? '#FFD24A' : '#DCE4FF';
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const view = mapUtil.makeView(mapUtil.BOUNDS, w, h, 8);
      const visited = {};
      const provinces = this.data.provinces || [];
      for (let i = 0; i < provinces.length; i++) {
        if (provinces[i] && (provinces[i].visited || provinces[i].lit)) visited[provinces[i].code] = provinces[i];
      }

      const items = [];
      for (let i = 0; i < MAP_FEATURES.length; i++) {
        const feature = MAP_FEATURES[i];
        const paths = mapUtil.pathsFor(feature, view);
        if (!paths.length) continue;
        items.push({
          feature: feature,
          paths: paths,
          visited: !!visited[feature.code],
          color: visited[feature.code] ? visited[feature.code].color : ''
        });
      }

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        ctx.beginPath();
        tracePaths(ctx, item.paths);
        if (item.visited) {
          ctx.save();
          ctx.shadowColor = 'rgba(255, 107, 26, 0.45)';
          ctx.shadowBlur = 10;
          ctx.fillStyle = item.color || '#FF7A18';
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = '#22305A';
          ctx.fill();
        }
      }

      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        ctx.beginPath();
        tracePaths(ctx, item.paths);
        ctx.strokeStyle = item.visited ? 'rgba(255, 253, 247, 0.52)' : '#3A4B7C';
        ctx.lineWidth = item.visited ? 1.15 : 0.9;
        ctx.stroke();
      }

      this.drawBoundaryLines(ctx, view);
      this.drawRoute(ctx, view);
      this.drawCities(ctx, view);
      this.drawLabels(ctx, items, view);
      this.drawInset(ctx, w, h);
      this.drawReview(ctx, w, h);

      const areas = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const center = item.feature.center ? mapUtil.project(item.feature.center[0], item.feature.center[1], view) : null;
        areas.push({
          code: item.feature.code,
          paths: item.paths,
          center: center,
          tiny: TINY_HIT[item.feature.code] || 0
        });
      }
      this.hitAreas = areas;
      this.scheduleExport();
    },

    scheduleExport() {
      if (this.disposed) return;
      if (!this.canvas || typeof wx.canvasToTempFilePath !== 'function') return;
      const signature = this.exportSignature();
      // 首页每次 onShow 都会 setData 新数组触发重绘：地图内容与上次成功导出的一致时保留分享图，
      // 不再清空后等 300ms 重新导出，避免切回首页/返回首页后短暂没有分享卡片图片
      if (this.mapImage && signature === this.exportedSignature) return;
      // 地图内容已经变化，旧分享图立即失效，避免分享到上一版。
      this.mapImage = '';
      this.scheduleSignature = signature;
      this.drawSeq = (this.drawSeq || 0) + 1;
      this.exportTries = 0;
      if (this.exportTimer) clearTimeout(this.exportTimer);
      this.exportTimer = setTimeout(() => this.exportMapImage(), 300);
    },

    exportSignature() {
      const d = this.data || {};
      return JSON.stringify([d.reviewNumber || '', d.source || '', d.provinces || [], d.cities || [], d.route || []]);
    },

    exportMapImage() {
      if (this.disposed || !this.canvas) return;
      if (this.exporting) {
        this.exportPending = true;
        return;
      }
      this.exporting = true;
      const seq = this.drawSeq || 0;
      const signature = this.scheduleSignature;
      try {
        wx.canvasToTempFilePath({
          canvas: this.canvas,
          fileType: 'jpg',
          quality: 0.9,
          success: (res) => {
            this.exporting = false;
            if (this.disposed) return;
            // 导出期间地图又重绘过：这是旧画面的快照，不能写回分享图，改为针对最新画面再导一次
            if ((this.drawSeq || 0) !== seq) this.exportPending = true;
            else {
              this.mapImage = res.tempFilePath;
              this.exportedSignature = signature;
            }
            if (this.exportPending) {
              this.exportPending = false;
              if (this.exportTimer) clearTimeout(this.exportTimer);
              this.exportTimer = setTimeout(() => this.exportMapImage(), 0);
            }
          },
          fail: () => {
            this.exporting = false;
            if (this.disposed) return;
            this.exportTries = (this.exportTries || 0) + 1;
            if (this.exportTries <= 2) {
              // 导出期间地图重绘排过的 300ms 导出定时器还在：先清掉再排 600ms 重试，
              // 否则两个定时器先后触发对同一画面重复导出
              if (this.exportTimer) clearTimeout(this.exportTimer);
              this.exportTimer = setTimeout(() => this.exportMapImage(), 600);
            }
          }
        });
      } catch (e) {
        this.exporting = false;
      }
    },

    drawRoute(ctx, view) {
      const route = this.data.route || [];
      if (route.length < 2) return;
      const points = [];
      for (let i = 0; i < route.length; i++) {
        const item = route[i];
        if (!item || item.lon == null || item.lat == null) continue;
        const point = mapUtil.project(item.lon, item.lat, view);
        if (point) points.push(point);
      }
      if (points.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (ctx.setLineDash) ctx.setLineDash([3, 4]);
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1;
        const bend = Math.min(26, len * 0.18);
        const cx = (a[0] + b[0]) / 2 - dy / len * bend;
        const cy = (a[1] + b[1]) / 2 + dx / len * bend;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.quadraticCurveTo(cx, cy, b[0], b[1]);
        ctx.strokeStyle = 'rgba(255, 210, 74, 0.42)';
        ctx.lineWidth = 1.35;
        ctx.stroke();
      }
      if (ctx.setLineDash) ctx.setLineDash([]);
      ctx.restore();
    },

    drawCities(ctx, view) {
      const cities = this.data.cities || [];
      this.cityPoints = [];
      if (!cities.length) return;
      const rawPoints = [];
      for (let i = 0; i < cities.length; i++) {
        const city = cities[i];
        if (!city || city.lon == null || city.lat == null) continue;
        const point = mapUtil.project(city.lon, city.lat, view);
        if (!point) continue;
        if (point[0] < 4 || point[1] < 4 || point[0] > this.width - 4 || point[1] > this.height - 4) continue;
        rawPoints.push({
          x: point[0],
          y: point[1],
          color: city.color || '#FFD24A',
          name: city.name,
          lon: city.lon,
          lat: city.lat,
          code: city.code,
          countryId: city.countryId || '156',
          countryZh: city.countryZh || '中国'
        });
      }
      // 官方中心坐标相同的城市（双河 / 博尔塔拉）完全重叠，点按只会命中排在前面那个，轻微微调错开
      const points = mapUtil.spreadOverlap(rawPoints);
      this.cityPoints = points;
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        ctx.save();
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        ctx.save();
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 6;
        ctx.fillStyle = '#FFFDF8';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    },

    drawLabels(ctx, items, view) {
      const candidates = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item.feature.name || !item.feature.center) continue;
        const point = mapUtil.project(item.feature.center[0], item.feature.center[1], view);
        candidates.push({
          name: item.feature.name,
          x: point[0],
          y: point[1],
          visited: item.visited,
          color: item.color
        });
      }
      candidates.sort((a, b) => (b.visited ? 1 : 0) - (a.visited ? 1 : 0));

      const placed = [];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        ctx.font = c.visited ? '700 10px sans-serif' : '400 8px sans-serif';
        const width = ctx.measureText(c.name).width;
        const rect = {
          x: c.x - width / 2 - 1,
          y: c.y - (c.visited ? 6 : 5),
          w: width + 2,
          h: c.visited ? 12 : 10
        };
        let conflict = false;
        for (let j = 0; j < placed.length; j++) {
          if (overlap(rect, placed[j])) {
            conflict = true;
            break;
          }
        }
        if (conflict) continue;
        placed.push(rect);
        ctx.save();
        if (c.visited) {
          const ink = textOn(c.color);
          ctx.shadowColor = ink === '#171A2E' ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 0, 0, 0.45)';
          ctx.shadowBlur = 2;
          ctx.fillStyle = ink;
        } else {
          ctx.fillStyle = '#7E8AB3';
        }
        ctx.fillText(c.name, c.x, c.y);
        ctx.restore();
      }
    },

    drawBoundaryLines(ctx, view) {
      if (!MAP_LINES.length) return;
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (let i = 0; i < MAP_LINES.length; i++) {
        const feature = MAP_LINES[i];
        const dash = String(feature.code) === '990000';
        const lines = feature.lines || [];
        ctx.beginPath();
        for (let l = 0; l < lines.length; l++) {
          const line = lines[l];
          if (!line || line.length < 2) continue;
          const first = mapUtil.project(line[0][0], line[0][1], view);
          ctx.moveTo(first[0], first[1]);
          for (let j = 1; j < line.length; j++) {
            const point = mapUtil.project(line[j][0], line[j][1], view);
            ctx.lineTo(point[0], point[1]);
          }
        }
        if (ctx.setLineDash) ctx.setLineDash(dash ? [2, 3] : []);
        ctx.strokeStyle = dash ? 'rgba(255, 253, 247, 0.42)' : 'rgba(255, 253, 247, 0.16)';
        ctx.lineWidth = dash ? 0.9 : 0.55;
        ctx.stroke();
      }
      if (ctx.setLineDash) ctx.setLineDash([]);
      ctx.restore();
    },

    drawInset(ctx, w, h) {
      const sea = MAP.sea;
      if (!sea || !sea.rings || !sea.rings.length) return;
      const box = insetBox(h);
      const boxW = box.w;
      const boxH = box.h;
      const boxX = box.x;
      const boxY = box.y;
      const insetView = mapUtil.makeView(mapUtil.INSET_BOUNDS, boxW, boxH, 4);
      ctx.save();
      roundRect(ctx, boxX, boxY, boxW, boxH, 7);
      ctx.fillStyle = '#0A1A2B';
      ctx.fill();
      ctx.strokeStyle = 'rgba(100, 190, 190, 0.28)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.clip();
      ctx.save();
      ctx.translate(boxX, boxY);

      // 官方十段线
      const dashFeature = MAP_LINES.find((f) => String(f.code) === '990000');
      if (dashFeature) {
        ctx.beginPath();
        for (let l = 0; l < dashFeature.lines.length; l++) {
          const line = dashFeature.lines[l];
          if (!line || line.length < 2) continue;
          const first = mapUtil.project(line[0][0], line[0][1], insetView);
          ctx.moveTo(first[0], first[1]);
          for (let j = 1; j < line.length; j++) {
            const point = mapUtil.project(line[j][0], line[j][1], insetView);
            ctx.lineTo(point[0], point[1]);
          }
        }
        if (ctx.setLineDash) ctx.setLineDash([1.5, 1.5]);
        ctx.strokeStyle = '#C9A36A';
        ctx.lineWidth = 0.7;
        ctx.stroke();
        if (ctx.setLineDash) ctx.setLineDash([]);
      }

      // 南海诸岛礁点
      for (let i = 0; i < sea.rings.length; i++) {
        const ring = sea.rings[i];
        let cx = 0;
        let cy = 0;
        let count = 0;
        for (let j = 0; j < ring.length; j += 2) {
          const point = mapUtil.project(ring[j], ring[j + 1], insetView);
          cx += point[0];
          cy += point[1];
          count++;
        }
        if (!count) continue;
        cx /= count;
        cy /= count;
        if (cx < 0 || cy < 0 || cx > boxW || cy > boxH) continue;
        ctx.beginPath();
        ctx.arc(cx, cy, 1.1, 0, Math.PI * 2);
        ctx.fillStyle = '#E7C58C';
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();

      ctx.save();
      ctx.font = '400 6.5px sans-serif';
      ctx.fillStyle = '#7F9CA6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('南海诸岛', boxX + boxW / 2, boxY + boxH - 4);
      ctx.restore();
    },

    drawReview(ctx, w, h) {
      const review = this.data.reviewNumber;
      if (!review) return;
      ctx.save();
      ctx.font = '400 7px sans-serif';
      ctx.fillStyle = 'rgba(230, 236, 255, 0.55)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('审图号 ' + review + ' · ' + (this.data.source || '天地图'), w - 8, h - 6);
      ctx.restore();
    },

    onTouchStart(e) {
      if (e && e.touches && e.touches.length > 1) {
        // 双指手势同样要让尚未返回的异步 rect 回调作废，不能只清 tapStart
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
      const points = mapUtil.resolveTap(this, '#china-map', startTouch, e, (start, point) => {
        if ((this.tapSeq || 0) !== seq) return;
        this.finishTap(start, point);
      });
      if (points) this.finishTap(points.start, points.end);
    },

    finishTap(start, point) {
      if (!point || !mapUtil.isTap(start, point)) return;
      // 南海诸岛示意图框覆盖在主图之上（小屏时会压住西藏/日喀则），框内点按不能命中主图
      if (inInset(point, this.height)) return;
      const x = point.x;
      const y = point.y;
      const code = mapUtil.hitArea(this.hitAreas || [], x, y);
      let tinyDist = null;
      if (code === 'HK' || code === 'MO') {
        const areas = this.hitAreas || [];
        for (let i = 0; i < areas.length; i++) {
          if (areas[i].code !== code || !areas[i].center) continue;
          const dx = areas[i].center[0] - x;
          const dy = areas[i].center[1] - y;
          tinyDist = dx * dx + dy * dy;
          break;
        }
      }
      // 光点落在省界外（厦门、东方、三沙等海岛城市）时 code 为空，仍可点中光点打开城市
      const city = mapUtil.pickCityOnTap(this.cityPoints || [], code, x, y, tinyDist);
      if (city) {
        try {
          wx.vibrateShort({ type: 'light', fail() {} });
        } catch (e) {}
        this.triggerEvent('selectcity', city);
        return;
      }
      if (!code) return;
      this.pick(code);
    },

    pick(code) {
      try {
        wx.vibrateShort({ type: 'light', fail() {} });
      } catch (e) {}
      this.triggerEvent('select', { code: code });
    }
  }
});
