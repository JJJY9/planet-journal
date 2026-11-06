const mapUtil = require('../../utils/map');

const MAP = mapUtil.MAP;
const MAP_FEATURES = MAP.features;
const TINY_HIT = { HK: 8, MO: 7 };
const SEA_CODE = 'JD';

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

Component({
  properties: {
    provinces: { type: Array, value: [] },
    visitedCount: { type: Number, value: 0 },
    total: { type: Number, value: 34 },
    reviewNumber: { type: String, value: '' }
  },

  data: {
    ready: false
  },

  lifetimes: {
    ready() {
      this.initCanvas();
    }
  },

  observers: {
    provinces() {
      this.draw();
    }
  },

  methods: {
    initCanvas() {
      if (this.ctx) return;
      this.createSelectorQuery()
        .select('#china-map')
        .fields({ node: true, size: true })
        .exec((res) => {
          const info = res && res[0];
          if (!info || !info.node || !info.width || !info.height) {
            this.initRetry = (this.initRetry || 0) + 1;
            if (this.initRetry < 4) setTimeout(() => this.initCanvas(), 120);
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
      const ctx = this.ctx;
      if (!ctx || !this.width || !this.height) return;
      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.28, 0, 0, w * 0.28, 0, w * 0.8);
      glow.addColorStop(0, 'rgba(255, 210, 74, 0.12)');
      glow.addColorStop(1, 'rgba(255, 253, 247, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const view = mapUtil.makeView(mapUtil.BOUNDS, w, h, 8);
      const visited = {};
      const provinces = this.data.provinces || [];
      for (let i = 0; i < provinces.length; i++) {
        if (provinces[i] && provinces[i].visited) visited[provinces[i].code] = true;
      }

      const items = [];
      for (let i = 0; i < MAP_FEATURES.length; i++) {
        const feature = MAP_FEATURES[i];
        if (feature.code === SEA_CODE) continue;
        const paths = mapUtil.pathsFor(feature, view);
        if (!paths.length) continue;
        items.push({
          feature: feature,
          paths: paths,
          visited: !!visited[feature.code]
        });
      }

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        ctx.beginPath();
        tracePaths(ctx, item.paths);
        if (item.visited) {
          ctx.save();
          ctx.shadowColor = 'rgba(255, 107, 26, 0.5)';
          ctx.shadowBlur = 9;
          ctx.fillStyle = '#FF7A1A';
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = '#EFE3D0';
          ctx.fill();
        }
      }

      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        ctx.beginPath();
        tracePaths(ctx, item.paths);
        ctx.strokeStyle = item.visited ? '#E85A12' : '#D9C8AC';
        ctx.lineWidth = item.visited ? 1.1 : 0.9;
        ctx.stroke();
      }

      this.drawLabels(ctx, items, view);
      this.drawInset(ctx, w, h);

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
          visited: item.visited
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
          ctx.shadowColor = 'rgba(90, 30, 0, 0.35)';
          ctx.shadowBlur = 2;
          ctx.fillStyle = '#FFFDF7';
        } else {
          ctx.fillStyle = '#9A8F7C';
        }
        ctx.fillText(c.name, c.x, c.y);
        ctx.restore();
      }
    },

    drawInset(ctx, w, h) {
      const inset = MAP_FEATURES.find((f) => f.code === SEA_CODE);
      if (!inset) return;
      const boxW = 58;
      const boxH = 68;
      const boxX = 12;
      const boxY = h - boxH - 8;
      ctx.save();
      roundRect(ctx, boxX, boxY, boxW, boxH, 7);
      ctx.fillStyle = '#F0F6F3';
      ctx.fill();
      ctx.strokeStyle = 'rgba(90, 120, 130, 0.2)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.clip();
      ctx.save();
      ctx.translate(boxX, boxY);
      const insetView = mapUtil.makeView(mapUtil.INSET_BOUNDS, boxW, boxH, 4);
      const paths = mapUtil.pathsFor(inset, insetView);
      ctx.beginPath();
      tracePaths(ctx, paths);
      ctx.fillStyle = '#C9B7A0';
      ctx.fill();
      ctx.strokeStyle = '#B39C80';
      ctx.lineWidth = 0.5;
      ctx.stroke();
      for (let i = 0; i < paths.length; i++) {
        const ring = paths[i];
        let cx = 0;
        let cy = 0;
        for (let j = 0; j < ring.length; j++) {
          cx += ring[j][0];
          cy += ring[j][1];
        }
        cx /= ring.length;
        cy /= ring.length;
        ctx.beginPath();
        ctx.arc(cx, cy, 1.1, 0, Math.PI * 2);
        ctx.fillStyle = '#A87C4F';
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();

      ctx.save();
      ctx.font = '400 6.5px sans-serif';
      ctx.fillStyle = '#7E8A86';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('南海诸岛', boxX + boxW / 2, boxY + boxH - 4);
      ctx.restore();
    },

    onTouch(e) {
      const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!touch) return;
      let x = touch.x;
      let y = touch.y;
      if ((x == null || y == null) && this.rect) {
        const clientX = touch.clientX != null ? touch.clientX : touch.pageX;
        const clientY = touch.clientY != null ? touch.clientY : touch.pageY;
        if (clientX != null && clientY != null) {
          x = clientX - this.rect.left;
          y = clientY - this.rect.top;
        }
      }
      if (x == null || y == null) return;
      const code = mapUtil.hitArea(this.hitAreas || [], x, y);
      if (code) this.pick(code);
    },

    pick(code) {
      try {
        wx.vibrateShort({ type: 'light', fail() {} });
      } catch (e) {}
      this.triggerEvent('select', { code: code });
    }
  }
});
