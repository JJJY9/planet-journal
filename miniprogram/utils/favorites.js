// 精选照片：按照片路径记录在旅程上，排序、设封面和补充照片都不会打乱
const photoUtil = require('./photo');

function list(visit) {
  if (!visit || !Array.isArray(visit.favorites)) return [];
  return visit.favorites.filter((path) => typeof path === 'string' && path);
}

function has(visit, path) {
  return !!path && list(visit).indexOf(path) >= 0;
}

function toggle(visit, path) {
  const next = list(visit).slice();
  if (!path) return next;
  if (next.indexOf(path) >= 0) return next.filter((item) => item !== path);
  next.push(path);
  return next;
}

function photoList(visit) {
  if (!visit || !Array.isArray(visit.photos)) return [];
  return visit.photos.filter((path) => typeof path === 'string' && path);
}

// 只保留仍然存在的照片，删除照片或恢复备份后调用；重复路径只保留一次
function prune(visit) {
  const photos = photoList(visit);
  const favorites = list(visit);
  const out = [];
  const seen = Object.create(null);
  for (let i = 0; i < favorites.length; i++) {
    const path = favorites[i];
    if (seen[path] || photos.indexOf(path) < 0) continue;
    seen[path] = true;
    out.push(path);
  }
  return out;
}

function count(visits) {
  const items = visits || [];
  let total = 0;
  for (let i = 0; i < items.length; i++) total += prune(items[i]).length;
  return total;
}

// 本机文件仍存在（且能解析出地址）的精选路径：精选页、我的页精选数与城市页精选筛选共用这一口径，
// 重复路径只保留一次（prune 已去重）
function existing(visit) {
  const favorites = prune(visit);
  const out = [];
  for (let i = 0; i < favorites.length; i++) {
    const path = favorites[i];
    if (!photoUtil.pathExists(path) || !photoUtil.resolvePhotoPath(path)) continue;
    out.push(path);
  }
  return out;
}

// 与精选页展示口径一致的现有精选数：本机文件已丢失（或解析不出地址）的 local:// 照片不计入，
// 同一段旅程内重复登记的路径只算一次
function countExisting(visits) {
  const items = visits || [];
  let total = 0;
  for (let i = 0; i < items.length; i++) total += existing(items[i]).length;
  return total;
}

// 手动封面优先，其次是精选，最后保持原有顺序；用于旅程封面与首页缩略图
function order(visit) {
  const photos = photoList(visit);
  const out = [];
  const seen = Object.create(null);
  const push = (path) => {
    if (!path || seen[path] || photos.indexOf(path) < 0) return;
    seen[path] = true;
    out.push(path);
  };
  if (visit && typeof visit.cover === 'string') push(visit.cover);
  const favorites = prune(visit);
  for (let i = 0; i < favorites.length; i++) push(favorites[i]);
  for (let i = 0; i < photos.length; i++) push(photos[i]);
  return out;
}

// 按旅程顺序收集精选照片路径，去重，最多 limit 张
function pick(visits, limit) {
  const items = visits || [];
  const max = Number(limit) || 0;
  const out = [];
  const seen = Object.create(null);
  for (let i = 0; i < items.length && out.length < max; i++) {
    const favorites = prune(items[i]);
    for (let j = 0; j < favorites.length && out.length < max; j++) {
      const path = favorites[j];
      if (seen[path]) continue;
      seen[path] = true;
      out.push(path);
    }
  }
  return out;
}

module.exports = {
  list,
  has,
  toggle,
  prune,
  count,
  existing,
  countExisting,
  pick,
  order
};
