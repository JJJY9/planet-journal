// 正交球面投影 / 反投影 / 国家点击命中（纯函数，可在 Node 中测试）
const DEG = Math.PI / 180;

function project(lon, lat, p) {
  const lam = lon * DEG - p.rot;
  const phi = lat * DEG;
  const cp = Math.cos(phi);
  const x = cp * Math.sin(lam);
  const y = Math.sin(phi);
  const z = cp * Math.cos(lam);
  const ct = Math.cos(p.tilt), st = Math.sin(p.tilt);
  const y2 = y * ct - z * st;
  const z2 = y * st + z * ct;
  return [p.cx + x * p.R, p.cy - y2 * p.R, z2];
}

function unproject(x, y, p) {
  const X = (x - p.cx) / p.R;
  const Y = (p.cy - y) / p.R;
  const rr = X * X + Y * Y;
  if (rr > 1) return null;
  const z2 = Math.sqrt(Math.max(0, 1 - rr));
  const ct = Math.cos(p.tilt), st = Math.sin(p.tilt);
  const sinPhi = Y * ct + z2 * st;
  const phi = Math.asin(Math.max(-1, Math.min(1, sinPhi)));
  const cosPhiCosLam = z2 * ct - Y * st;
  const lam = Math.atan2(X, cosPhiCosLam);
  let lon = (lam + p.rot) / DEG;
  while (lon > 180) lon -= 360;
  while (lon < -180) lon += 360;
  return { lon, lat: phi / DEG };
}

function pointInRing(lon, lat, flat) {
  let inside = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const xi = flat[i], yi = flat[i + 1];
    const xj = flat[j], yj = flat[j + 1];
    const intersect =
      (yi > lat) !== (yj > lat) &&
      lon < (xj - xi) * (lat - yi) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function countryContains(country, lon, lat) {
  const bb = country.bb;
  if (bb && (lon < bb[0] || lon > bb[2] || lat < bb[1] || lat > bb[3])) return false;
  const rings = country.p;
  for (let i = 0; i < rings.length; i++) {
    if (pointInRing(lon, lat, rings[i])) return true;
  }
  return false;
}

function hitCountry(countries, lon, lat) {
  let best = null;
  let bestArea = Infinity;
  for (let i = 0; i < countries.length; i++) {
    const c = countries[i];
    if (!countryContains(c, lon, lat)) continue;
    const bb = c.bb || [0, 0, 0, 0];
    const area = Math.abs(bb[2] - bb[0]) * Math.abs(bb[3] - bb[1]);
    if (area < bestArea) { best = c; bestArea = area; }
  }
  return best;
}

function nearestPin(pins, x, y, p, maxDist) {
  let best = null;
  let bestD = maxDist || 18;
  for (let i = 0; i < pins.length; i++) {
    const pin = pins[i];
    const q = project(pin.lon, pin.lat, p);
    if (q[2] <= 0.03) continue;
    const d = Math.sqrt((q[0] - x) * (q[0] - x) + (q[1] - y) * (q[1] - y));
    if (d < bestD) { bestD = d; best = pin; }
  }
  return best;
}

module.exports = {
  DEG,
  project,
  unproject,
  pointInRing,
  countryContains,
  hitCountry,
  nearestPin
};
