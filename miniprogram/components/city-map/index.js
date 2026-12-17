const mapUtil = require('../../utils/map');
const districtUtil = require('../../utils/districts');

const NATIONAL = mapUtil.BOUNDS;
// 位置示意画布左下角的两行文字：审图号标注贴底（合规标注须清晰可读），坐标角标画在它上方留出一行字高
const REVIEW_BASELINE = 6;
const COORD_BASELINE = 18;

function hullOf(points) {
  const list = points
    .filter((point) => point && point.length >= 2)
    .map((point) => [point[0], point[1]])
    .sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  if (list.length <= 2) return list;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const point of list) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const point = list[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function shortName(name) {
  return districtUtil.baseDistrict(name);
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

Component({
  properties: {
    districts: { type: Array, value: [] },
    points: { type: Array, value: [] },
    pointCount: { type: Number, value: 0 },
    boundary: { type: Array, value: [] },
    districtBounds: { type: Array, value: [] },
    visitedDistricts: { type: Array, value: [] },
    context: { type: Object, value: null },
    place: { type: String, value: '' },
    activeDistrict: { type: String, value: '' },
    color: { type: String, value: '#FF7A18' },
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
      // 组件销毁后不再执行挂起的重试与纹理加载定时器
      this.disposed = true;
      if (this.retryTimer) clearTimeout(this.retryTimer);
      if (this.textureTimer) clearTimeout(this.textureTimer);
      this.retryTimer = null;
      this.textureTimer = null;
      this.tapStart = null;
    }
  },

  observers: {
    'districts, points, boundary, districtBounds, context, visitedDistricts, activeDistrict, color'() {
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
        .select('#city-canvas')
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
            .select('#city-canvas')
            .boundingClientRect((rect) => {
              this.rect = rect;
            })
            .exec();
          this.setData({ ready: true });
          const loadTexture = (src, isHigh) => {
            if (this.disposed) return;
            const img = canvas.createImage();
            img.onload = () => {
              if (this.disposed) return;
              if (isHigh) {
                this.textureHigh = img;
                this.draw();
              } else {
                this.texture = img;
                this.draw();
                this.textureTimer = setTimeout(() => loadTexture('/images/cn-texture.jpg', true), 180);
              }
            };
            img.onerror = () => {
              if (this.disposed) return;
              if (isHigh) {
                this.textureHigh = null;
                this.draw();
              } else {
                this.texture = null;
                this.draw();
                this.textureTimer = setTimeout(() => loadTexture('/images/cn-texture.jpg', true), 300);
              }
            };
            img.src = src;
          };
          loadTexture('/images/cn-texture-low.jpg', false);
          this.draw();
        });
    },

    draw() {
      if (this.disposed) return;
      const ctx = this.ctx;
      if (!ctx || !this.width || !this.height) return;
      const w = this.width;
      const h = this.height;
      const points = (this.data.points || []).filter((p) => p && p.length >= 2);
      const boundary = this.data.boundary || [];
      const context = this.data.context;
      const districtBounds = this.data.districtBounds || [];

      // 区县边界通常比城市轮廓更细，港澳等粗轮廓城市要用它取景和裁剪。
      const districtRegions = [];
      const districtRings = [];
      const districtPoints = [];
      for (let d = 0; d < districtBounds.length; d++) {
        const region = districtBounds[d];
        const rings = region && region.rings ? region.rings : [];
        const raw = [];
        for (let r = 0; r < rings.length; r++) {
          const ring = rings[r];
          if (!ring || ring.length < 6) continue;
          const path = [];
          for (let j = 0; j < ring.length; j += 2) {
            path.push([ring[j], ring[j + 1]]);
            districtPoints.push([ring[j], ring[j + 1]]);
          }
          districtRings.push(ring);
          raw.push(path);
        }
        districtRegions.push(raw);
      }

      if (points.length < 2 && !boundary.length && !districtRings.length) {
        if (context) this.drawContextMap(ctx, w, h, context);
        return;
      }
      const boundaryPoints = [];
      for (let i = 0; i < boundary.length; i++) {
        const ring = boundary[i];
        for (let j = 0; j < ring.length; j += 2) boundaryPoints.push([ring[j], ring[j + 1]]);
      }
      const boundsInput = boundaryPoints.length ? boundaryPoints.concat(points) : points.slice();
      for (let i = 0; i < districtPoints.length; i++) boundsInput.push(districtPoints[i]);
      const bounds = mapUtil.cityBoundsOf(boundsInput);
      if (!bounds) return;
      const view = mapUtil.makeView(bounds, w, h, 14);
      const boundaryPaths = boundary.map((ring) => {
        const path = [];
        for (let j = 0; j < ring.length; j += 2) path.push(mapUtil.project(ring[j], ring[j + 1], view));
        return path;
      });
      const hull = hullOf(points);
      const hullPath = hull.map((p) => mapUtil.project(p[0], p[1], view));
      const shapePaths = boundaryPaths.length ? boundaryPaths : [hullPath];
      const districtPaths = [];
      for (let d = 0; d < districtRegions.length; d++) {
        const projected = districtRegions[d].map((path) => path.map((p) => mapUtil.project(p[0], p[1], view)));
        districtRegions[d] = projected;
        for (let r = 0; r < projected.length; r++) districtPaths.push(projected[r]);
      }
      const clipPaths = districtPaths.length ? districtPaths : shapePaths;
      // 区县多边形明显超出城市轮廓时（港澳等粗轮廓），改用区界拼图作为地图外形。
      let districtInside = 0;
      let districtTotal = 0;
      if (districtPaths.length && shapePaths.length) {
        for (let i = 0; i < districtPaths.length; i++) {
          const path = districtPaths[i];
          for (let j = 0; j < path.length; j++) {
            districtTotal++;
            if (mapUtil.pointInPaths(path[j][0], path[j][1], shapePaths)) districtInside++;
          }
        }
      }
      const mosaicShape = districtTotal > 0 && districtInside / districtTotal < 0.6;
      const mapW = (bounds.lonMax - bounds.lonMin) * view.cosLat * view.scale;
      const mapH = (bounds.latMax - bounds.latMin) * view.scale;
      const rectX = view.offsetX;
      const rectY = view.offsetY;

      ctx.clearRect(0, 0, w, h);
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#0B1230');
      bg.addColorStop(0.55, '#141D46');
      bg.addColorStop(1, '#0C2036');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.65);
      glow.addColorStop(0, this.hexToRgba(this.data.color, 0.18));
      glow.addColorStop(1, this.hexToRgba(this.data.color, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.beginPath();
      if (clipPaths.length) {
        for (let r = 0; r < clipPaths.length; r++) {
          const path = clipPaths[r];
          if (path.length < 3) continue;
          ctx.moveTo(path[0][0], path[0][1]);
          for (let i = 1; i < path.length; i++) ctx.lineTo(path[i][0], path[i][1]);
          ctx.closePath();
        }
      } else {
        roundRect(ctx, rectX, rectY, mapW, mapH, 10);
      }
      ctx.clip();
      const texture = this.textureHigh || this.texture;
      if (texture) {
        const imageW = texture.width;
        const imageH = texture.height;
        // 装饰底纹只覆盖全国主图范围（NATIONAL）；取景向南超出 17.5°N（三沙）时只采样重叠部分，
        // 超出部分保留背景渐变，不能把越界的源矩形整块交给 drawImage。
        const texLonMin = Math.max(bounds.lonMin, NATIONAL.lonMin);
        const texLonMax = Math.min(bounds.lonMax, NATIONAL.lonMax);
        const texLatMin = Math.max(bounds.latMin, NATIONAL.latMin);
        const texLatMax = Math.min(bounds.latMax, NATIONAL.latMax);
        if (texLonMax > texLonMin && texLatMax > texLatMin) {
          const sx = (texLonMin - NATIONAL.lonMin) / (NATIONAL.lonMax - NATIONAL.lonMin) * imageW;
          const sy = (NATIONAL.latMax - texLatMax) / (NATIONAL.latMax - NATIONAL.latMin) * imageH;
          const sw = (texLonMax - texLonMin) / (NATIONAL.lonMax - NATIONAL.lonMin) * imageW;
          const sh = (texLatMax - texLatMin) / (NATIONAL.latMax - NATIONAL.latMin) * imageH;
          const dx = rectX + (texLonMin - bounds.lonMin) / (bounds.lonMax - bounds.lonMin) * mapW;
          const dy = rectY + (bounds.latMax - texLatMax) / (bounds.latMax - bounds.latMin) * mapH;
          const dw = (texLonMax - texLonMin) / (bounds.lonMax - bounds.lonMin) * mapW;
          const dh = (texLatMax - texLatMin) / (bounds.latMax - bounds.latMin) * mapH;
          ctx.drawImage(texture, sx, sy, sw, sh, dx, dy, dw, dh);
        }
        const shade = ctx.createLinearGradient(0, rectY, 0, rectY + mapH);
        shade.addColorStop(0, 'rgba(7, 12, 30, 0.18)');
        shade.addColorStop(0.55, 'rgba(7, 12, 30, 0)');
        shade.addColorStop(1, 'rgba(7, 12, 30, 0.5)');
        ctx.fillStyle = shade;
        ctx.fillRect(rectX, rectY, mapW, mapH);
      } else {
        const fallback = ctx.createLinearGradient(rectX, rectY, rectX + mapW, rectY + mapH);
        fallback.addColorStop(0, this.hexToRgba(this.data.color, 0.6));
        fallback.addColorStop(1, 'rgba(34, 48, 90, 0.95)');
        ctx.fillStyle = fallback;
        ctx.fillRect(rectX, rectY, mapW, mapH);
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      if (mosaicShape) {
        for (let r = 0; r < districtPaths.length; r++) {
          const path = districtPaths[r];
          if (path.length < 3) continue;
          ctx.moveTo(path[0][0], path[0][1]);
          for (let i = 1; i < path.length; i++) ctx.lineTo(path[i][0], path[i][1]);
          ctx.closePath();
        }
      } else if (shapePaths.length) {
        for (let r = 0; r < shapePaths.length; r++) {
          const path = shapePaths[r];
          if (path.length < 3) continue;
          ctx.moveTo(path[0][0], path[0][1]);
          for (let i = 1; i < path.length; i++) ctx.lineTo(path[i][0], path[i][1]);
          ctx.closePath();
        }
      } else {
        roundRect(ctx, rectX, rectY, mapW, mapH, 10);
      }
      ctx.strokeStyle = this.data.color;
      ctx.lineWidth = mosaicShape ? 1.4 : 2;
      ctx.shadowColor = this.data.color;
      ctx.shadowBlur = mosaicShape ? 7 : 10;
      ctx.stroke();
      ctx.restore();

      if (districtBounds.length) {
        ctx.save();
        ctx.beginPath();
        for (let r = 0; r < clipPaths.length; r++) {
          const path = clipPaths[r];
          if (path.length < 3) continue;
          ctx.moveTo(path[0][0], path[0][1]);
          for (let i = 1; i < path.length; i++) ctx.lineTo(path[i][0], path[i][1]);
          ctx.closePath();
        }
        ctx.clip();
        const visitedSet = {};
        for (let i = 0; i < (this.data.visitedDistricts || []).length; i++) {
          visitedSet[this.data.visitedDistricts[i]] = true;
        }
        for (let d = 0; d < districtBounds.length; d++) {
          const region = districtBounds[d];
          const paths = districtRegions[d];
          if (!region || !paths || !paths.length) continue;
          const active = !!this.data.activeDistrict && region.name === this.data.activeDistrict;
          const visited = !active && visitedSet[region.name];
          ctx.beginPath();
          for (let r = 0; r < paths.length; r++) {
            const path = paths[r];
            if (path.length < 3) continue;
            ctx.moveTo(path[0][0], path[0][1]);
            for (let i = 1; i < path.length; i++) ctx.lineTo(path[i][0], path[i][1]);
            ctx.closePath();
          }
          if (active) {
            ctx.fillStyle = this.hexToRgba(this.data.color, 0.22);
            ctx.fill();
          } else if (visited) {
            ctx.fillStyle = this.hexToRgba(this.data.color, 0.13);
            ctx.fill();
          }
          ctx.strokeStyle = active ? this.data.color : (visited ? 'rgba(255, 253, 247, 0.78)' : 'rgba(255, 253, 247, 0.52)');
          ctx.lineWidth = active ? 2 : (visited ? 1.1 : 0.9);
          ctx.stroke();
        }
        ctx.restore();
      }

      const labels = [];
      const hitAreas = [];
      // 个别区县没有官方中心点：用区县多边形的包围盒中心补一个，保证地图上有简称可点。
      const labelPoints = (this.data.points || []).slice();
      for (let i = 0; i < labelPoints.length; i++) {
        const point = labelPoints[i];
        if (point && point.length >= 2) continue;
        const name = shortName((this.data.districts || [])[i] || '');
        if (!name) continue;
        let best = null;
        let bestArea = -1;
        for (let d = 0; d < districtBounds.length; d++) {
          const region = districtBounds[d];
          if (!region || shortName(region.name) !== name) continue;
          for (let r = 0; r < region.rings.length; r++) {
            const ring = region.rings[r];
            if (!ring || ring.length < 6) continue;
            let mnx = 999;
            let mxx = -999;
            let mny = 999;
            let mxy = -999;
            for (let j = 0; j < ring.length; j += 2) {
              if (ring[j] < mnx) mnx = ring[j];
              if (ring[j] > mxx) mxx = ring[j];
              if (ring[j + 1] < mny) mny = ring[j + 1];
              if (ring[j + 1] > mxy) mxy = ring[j + 1];
            }
            const area = (mxx - mnx) * (mxy - mny);
            if (area > bestArea) {
              bestArea = area;
              best = [(mnx + mxx) / 2, (mny + mxy) / 2];
            }
          }
        }
        if (best) labelPoints[i] = best;
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < labelPoints.length; i++) {
        const point = labelPoints[i];
        if (!point || point.length < 2) continue;
        const p = mapUtil.project(point[0], point[1], view);
        const fullName = this.data.districts[i] || '';
        const active = this.data.activeDistrict;
        const selected = !!active && (fullName === active || shortName(fullName) === active);
        ctx.beginPath();
        ctx.arc(p[0], p[1], selected ? 5 : 3, 0, Math.PI * 2);
        ctx.fillStyle = this.data.color;
        ctx.fill();
        ctx.strokeStyle = selected ? '#FFFDF8' : 'rgba(255, 253, 247, 0.9)';
        ctx.lineWidth = selected ? 2 : 1.2;
        ctx.stroke();
        hitAreas.push({ name: fullName, x: p[0], y: p[1], radius: 18 });
        labels.push({
          name: shortName(fullName),
          x: p[0] + 6,
          y: p[1] - 1,
          selected: selected
        });
      }

      ctx.font = '700 10px sans-serif';
      const placed = [];
      for (let i = 0; i < labels.length; i++) {
        const label = labels[i];
        if (!label.name) continue;
        const width = ctx.measureText(label.name).width;
        let labelX = label.x;
        if (labelX + width > w - 4) labelX = Math.max(4, labelX - width - 12);
        let labelY = label.y;
        if (labelY < 8) labelY = 8;
        if (labelY > h - 8) labelY = h - 8;
        const rect = { x: labelX - 1, y: labelY - 6, w: width + 2, h: 12 };
        let conflict = false;
        for (let j = 0; j < placed.length; j++) {
          if (rect.x < placed[j].x + placed[j].w && rect.x + rect.w > placed[j].x && rect.y < placed[j].y + placed[j].h && rect.y + rect.h > placed[j].y) {
            conflict = true;
            break;
          }
        }
        if (conflict) continue;
        placed.push(rect);
        ctx.save();
        ctx.shadowColor = 'rgba(7, 12, 30, 0.8)';
        ctx.shadowBlur = 3;
        ctx.fillStyle = '#FFFDF8';
        ctx.fillText(label.name, labelX, labelY);
        ctx.restore();
      }
      this.drawReview(ctx, w, h);
      this.hitAreas = hitAreas;
    },

    // 没有城市边界数据的城市：以城市点为中心，叠加省域海岸线做位置示意。
    drawContextMap(ctx, w, h, context) {
      const lon = Number(context.lon);
      const lat = Number(context.lat);
      if (!isFinite(lon) || !isFinite(lat)) return;
      const latSpan = Math.max(0.4, Number(context.span) || 1.5);
      const midLat = lat * Math.PI / 180;
      const cosLat = Math.max(0.3, Math.cos(midLat));
      const lonSpan = (w / h) * latSpan / cosLat;
      const bounds = {
        lonMin: Math.max(NATIONAL.lonMin, lon - lonSpan / 2),
        lonMax: Math.min(NATIONAL.lonMax, lon + lonSpan / 2),
        latMin: Math.max(NATIONAL.latMin, lat - latSpan / 2),
        latMax: Math.min(NATIONAL.latMax, lat + latSpan / 2)
      };
      const view = mapUtil.makeView(bounds, w, h, 0);
      const rectX = view.offsetX;
      const rectY = view.offsetY;
      const rectW = (bounds.lonMax - bounds.lonMin) * view.cosLat * view.scale;
      const rectH = (bounds.latMax - bounds.latMin) * view.scale;

      ctx.clearRect(0, 0, w, h);
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#0B1230');
      bg.addColorStop(0.55, '#141D46');
      bg.addColorStop(1, '#0C2036');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const glow = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.65);
      glow.addColorStop(0, this.hexToRgba(this.data.color, 0.18));
      glow.addColorStop(1, this.hexToRgba(this.data.color, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      if (this.textureHigh || this.texture) {
        const texture = this.textureHigh || this.texture;
        const imageW = texture.width;
        const imageH = texture.height;
        const sx = (bounds.lonMin - NATIONAL.lonMin) / (NATIONAL.lonMax - NATIONAL.lonMin) * imageW;
        const sy = (NATIONAL.latMax - bounds.latMax) / (NATIONAL.latMax - NATIONAL.latMin) * imageH;
        const sw = (bounds.lonMax - bounds.lonMin) / (NATIONAL.lonMax - NATIONAL.lonMin) * imageW;
        const sh = (bounds.latMax - bounds.latMin) / (NATIONAL.latMax - NATIONAL.latMin) * imageH;
        ctx.drawImage(texture, sx, sy, sw, sh, rectX, rectY, rectW, rectH);
        const shade = ctx.createLinearGradient(0, rectY, 0, rectY + rectH);
        shade.addColorStop(0, 'rgba(7, 12, 30, 0.22)');
        shade.addColorStop(0.55, 'rgba(7, 12, 30, 0.05)');
        shade.addColorStop(1, 'rgba(7, 12, 30, 0.5)');
        ctx.fillStyle = shade;
        ctx.fillRect(rectX, rectY, rectW, rectH);
      } else {
        const fallback = ctx.createLinearGradient(rectX, rectY, rectX + rectW, rectY + rectH);
        fallback.addColorStop(0, this.hexToRgba(this.data.color, 0.45));
        fallback.addColorStop(1, 'rgba(34, 48, 90, 0.95)');
        ctx.fillStyle = fallback;
        ctx.fillRect(rectX, rectY, rectW, rectH);
      }

      const rings = (context.rings || []).filter((ring) => ring && ring.length >= 6);
      if (rings.length) {
        ctx.save();
        ctx.beginPath();
        for (let r = 0; r < rings.length; r++) {
          const ring = rings[r];
          const first = mapUtil.project(ring[0], ring[1], view);
          ctx.moveTo(first[0], first[1]);
          for (let i = 2; i < ring.length; i += 2) {
            const point = mapUtil.project(ring[i], ring[i + 1], view);
            ctx.lineTo(point[0], point[1]);
          }
          ctx.closePath();
        }
        ctx.fillStyle = 'rgba(255, 253, 247, 0.05)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 253, 247, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }

      // 经纬网与坐标角标：内陆城市没有海岸线时，位置示意依然清楚。
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 253, 247, 0.08)';
      ctx.lineWidth = 0.6;
      const step = latSpan > 2 ? 1 : (latSpan > 0.8 ? 0.5 : 0.1);
      for (let lonLine = Math.ceil(bounds.lonMin / step) * step; lonLine < bounds.lonMax; lonLine += step) {
        const a = mapUtil.project(lonLine, bounds.latMin, view);
        const b = mapUtil.project(lonLine, bounds.latMax, view);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
      for (let latLine = Math.ceil(bounds.latMin / step) * step; latLine < bounds.latMax; latLine += step) {
        const a = mapUtil.project(bounds.lonMin, latLine, view);
        const b = mapUtil.project(bounds.lonMax, latLine, view);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
      ctx.font = '600 8px sans-serif';
      ctx.fillStyle = 'rgba(230, 236, 255, 0.5)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      const coordText = Math.abs(lat).toFixed(1) + '°' + (lat >= 0 ? 'N' : 'S') + ' · ' +
        Math.abs(lon).toFixed(1) + '°' + (lon >= 0 ? 'E' : 'W');
      ctx.fillText(coordText, 8, h - COORD_BASELINE);
      ctx.restore();

      const p = mapUtil.project(lon, lat, view);
      ctx.beginPath();
      ctx.arc(p[0], p[1], 15, 0, Math.PI * 2);
      ctx.strokeStyle = this.hexToRgba(this.data.color, 0.5);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p[0], p[1], 5.5, 0, Math.PI * 2);
      ctx.fillStyle = this.data.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 253, 247, 0.95)';
      ctx.lineWidth = 2;
      ctx.stroke();

      const name = String(context.name || '');
      if (name) {
        ctx.font = '700 11px sans-serif';
        const textWidth = ctx.measureText(name).width;
        const pillW = textWidth + 18;
        const pillX = Math.max(4, Math.min(w - pillW - 4, p[0] - pillW / 2));
        const pillY = Math.min(h - 26, p[1] + 14);
        roundRect(ctx, pillX, pillY, pillW, 20, 10);
        ctx.fillStyle = 'rgba(7, 12, 30, 0.74)';
        ctx.fill();
        ctx.strokeStyle = this.hexToRgba(this.data.color, 0.45);
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.fillStyle = '#FFFDF8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(name, pillX + pillW / 2, pillY + 10);
      }
      this.drawReview(ctx, w, h);
      this.hitAreas = [];
    },

    drawReview(ctx, w, h) {
      if (!this.data.reviewNumber) return;
      ctx.save();
      ctx.font = '400 8px sans-serif';
      ctx.fillStyle = 'rgba(230, 236, 255, 0.6)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('审图号 ' + this.data.reviewNumber + ' · ' + (this.data.source || '天地图'), 8, h - REVIEW_BASELINE);
      ctx.restore();
    },

    onTouchStart(e) {
      if (e && e.touches && e.touches.length > 1) {
        this.tapStart = null;
        return;
      }
      this.tapSeq = (this.tapSeq || 0) + 1;
      this.tapStart = mapUtil.snapshotTouch(e);
    },

    onTouchCancel() {
      this.tapStart = null;
    },

    onTouch(e) {
      const startTouch = this.tapStart;
      this.tapStart = null;
      if (!mapUtil.snapshotTouch(e)) return;
      const seq = this.tapSeq || 0;
      const points = mapUtil.resolveTap(this, '#city-canvas', startTouch, e, (start, point) => {
        if ((this.tapSeq || 0) !== seq) return;
        this.finishTap(start, point);
      });
      if (points) this.finishTap(points.start, points.end);
    },

    finishTap(start, point) {
      if (!point || !mapUtil.isTap(start, point)) return;
      const areas = this.hitAreas || [];
      let best = null;
      let bestDistance = Infinity;
      for (let i = 0; i < areas.length; i++) {
        const dx = point.x - areas[i].x;
        const dy = point.y - areas[i].y;
        const distance = dx * dx + dy * dy;
        if (distance < areas[i].radius * areas[i].radius && distance < bestDistance) {
          best = areas[i];
          bestDistance = distance;
        }
      }
      if (best) {
        try {
          wx.vibrateShort({ type: 'light', fail() {} });
        } catch (err) {}
        this.triggerEvent('select', { name: best.name });
      }
    },

    hexToRgba(hex, alpha) {
      const value = String(hex || '').replace('#', '');
      if (value.length !== 6) return 'rgba(255, 122, 24, ' + alpha + ')';
      const r = parseInt(value.slice(0, 2), 16);
      const g = parseInt(value.slice(2, 4), 16);
      const b = parseInt(value.slice(4, 6), 16);
      return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
    }
  }
});
