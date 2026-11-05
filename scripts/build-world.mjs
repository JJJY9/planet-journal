// 将 world-atlas TopoJSON 转成紧凑的扁平淡化数组，供视觉稿渲染使用
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const topo = require('world-atlas/countries-110m.json');
const { feature } = require('topojson-client');

const fc = feature(topo, topo.objects.countries);
const out = [];

for (const f of fc.features) {
  const geom = f.geometry;
  if (!geom) continue;
  const id = String(f.id || '');
  const name = (f.properties && f.properties.name) || '';
  const polygons =
    geom.type === 'Polygon' ? [geom.coordinates]
    : geom.type === 'MultiPolygon' ? geom.coordinates
    : [];

  const rings = [];
  for (const poly of polygons) {
    for (const ring of poly) {
      const flat = [];
      let lastX = null, lastY = null;
      for (const [x, y] of ring) {
        const rx = Math.round(x * 100) / 100;
        const ry = Math.round(y * 100) / 100;
        if (rx === lastX && ry === lastY) continue;
        flat.push(rx, ry);
        lastX = rx; lastY = ry;
      }
      if (flat.length >= 6) rings.push(flat);
    }
  }
  if (rings.length) out.push({ id, n: name, p: rings });
}

const js = 'window.WORLD=' + JSON.stringify(out) + ';';
fs.writeFileSync(new URL('../prototype/assets/world.js', import.meta.url), js);
console.log('countries:', out.length, 'sizeKB:', Math.round(js.length / 1024));
console.log('sample:', out.slice(0, 5).map(c => c.n + '#' + c.id).join(', '));
