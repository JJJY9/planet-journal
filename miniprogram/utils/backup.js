// 旅程记录备份：只包含元数据与媒体路径；照片/视频本体请用「导出全部媒体」
const chinaUtil = require('./china');
const photoUtil = require('./photo');
const APP_ID = 'planet-journal';
const BACKUP_VERSION = 1;
const LAST_BACKUP_KEY = 'pj_last_backup';

// 去重并丢弃非字符串/空串：备份里重复的照片路径会让精选、日历和海报把同一张照片数两次
function stringList(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = Object.create(null);
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (typeof item !== 'string' || !item || seen[item]) continue;
    seen[item] = true;
    out.push(item);
  }
  return out;
}

function own(map, key) {
  return map && typeof map === 'object' && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

function text(value) {
  return typeof value === 'string' ? value : '';
}

// 坐标只认有限数值或裁剪后非空的有限数值字符串，其余（空白串、数组、布尔、对象）按没有坐标处理
function coordValue(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return isFinite(n) ? n : null;
  }
  return null;
}

// 异常存储里旅程 id 可能是数字 0：不能被 || '' 当成空串丢掉（否则导出备份后恢复时整条旅程被判无效）
function visitIdText(value) {
  if (typeof value === 'string') return value.trim() ? value : '';
  if (typeof value === 'number' && isFinite(value)) return String(value);
  return '';
}

// 缺失国家编码的旧旅程统一按国内（156）口径导出/恢复，与 store.countryKey / lastbook.countryKey 一致；
// 数组/对象等脏值不当编码（原 String([]) 会变成空串、String({}) 会变成 "[object Object]"），同样归入 156
function countryIdText(value) {
  // 数值 0/NaN、字符串 '0'、空串与数组/对象等脏值都不是合法国家编码，统一归入国内 156
  return chinaUtil.countryCode(value) || '156';
}

function normalizeVisit(visit) {
  const photos = stringList(visit.photos);
  const favorites = stringList(visit.favorites).filter((path) => photos.indexOf(path) >= 0);
  const cover = typeof visit.cover === 'string' && photos.indexOf(visit.cover) >= 0 ? visit.cover : '';
  // 照片路径可能是 __proto__ 等原型键，用无原型对象承接备注与缩略图
  const notes = Object.create(null);
  const rawNotes = visit.photoNotes || {};
  const thumbs = Object.create(null);
  const rawThumbs = visit.photoThumbs || {};
  for (let i = 0; i < photos.length; i++) {
    const note = own(rawNotes, photos[i]);
    if (typeof note === 'string' && note) notes[photos[i]] = note;
    const thumb = own(rawThumbs, photos[i]);
    if (typeof thumb === 'string' && thumb) thumbs[photos[i]] = thumb;
  }
  const videos = [];
  const rawVideos = Array.isArray(visit.videos) ? visit.videos : [];
  const seenVideos = Object.create(null);
  for (let i = 0; i < rawVideos.length; i++) {
    const item = rawVideos[i];
    if (!item || typeof item.src !== 'string' || !item.src) continue;
    // 同一旅程里重复的视频条目只保留一条（与 stringList 对照片去重口径一致），不再双计、双展示同一段视频
    if (seenVideos[item.src]) continue;
    seenVideos[item.src] = true;
    videos.push({
      src: item.src,
      thumb: typeof item.thumb === 'string' ? item.thumb : '',
      duration: Number(item.duration) || 0,
      size: Number(item.size) || 0
    });
  }
  let dateStamp = 0;
  const valid = chinaUtil.validDate(visit.date);
  if (valid) {
    const parsed = new Date(valid + 'T00:00:00').getTime();
    if (isFinite(parsed)) dateStamp = parsed;
  }
  const createdAt = Number(visit.createdAt) || dateStamp;
  const normalized = {
    id: visitIdText(visit.id),
    countryId: countryIdText(visit.countryId),
    countryZh: text(visit.countryZh),
    countryEn: text(visit.countryEn),
    place: text(visit.place).trim(),
    // 异常存储里省份编码可能是数值（如 33）：与 china.provinceForVisit 的 String(...) 口径一致转成字符串保留，不再丢成空串
    provinceCode: typeof visit.provinceCode === 'string'
      ? visit.provinceCode.slice(0, 4)
      : (typeof visit.provinceCode === 'number' && isFinite(visit.provinceCode) && visit.provinceCode !== 0
        ? String(visit.provinceCode).slice(0, 4)
        : ''),
    prefecture: typeof visit.prefecture === 'string' ? visit.prefecture.slice(0, 40) : '',
    date: text(visit.date),
    note: text(visit.note),
    // 与 china.resolveVisitAttribution 的坐标口径一致：有限数值或裁剪后非空的有限数值字符串（旧数据/手改备份），
    // 空白串、数组、布尔、对象仍归为 null，不因 Number() 变成 0/1 写回存储
    lon: coordValue(visit.lon),
    lat: coordValue(visit.lat),
    photos: photos,
    videos: videos,
    cover: cover,
    photoNotes: notes,
    photoThumbs: thumbs,
    createdAt: createdAt || 0
  };
  // 早于「精选」功能的旧备份没有 favorites 字段：保持缺省，不凭空补出空数组，
  // 否则未改动的旧世界版示例会被当成「清空过精选」改动而误转成用户自己的旅程
  if (Object.prototype.hasOwnProperty.call(visit, 'favorites')) normalized.favorites = favorites;
  // 迁移/清除示例时转换来的旅程记着原示例 id：备份往返保留，恢复旧世界版备份时才不会重复恢复同一条示例
  if (typeof visit.convertedFromId === 'string' && visit.convertedFromId.trim()) {
    normalized.convertedFromId = visit.convertedFromId.trim().slice(0, 60);
  }
  return normalized;
}

function normalizeProfile(profile) {
  if (!profile || typeof profile !== 'object') return null;
  if (profile.saved === false) return null;
  // 与 profile.normalizeName 一致按字符截断，避免把 emoji 截成半个代理对；
  // 昵称只认字符串，对象/数字等脏值不能变成 "[object Object]" 覆盖现有昵称
  const rawName = typeof profile.name === 'string' ? profile.name.trim() : '';
  const name = Array.from(rawName).slice(0, 12).join('');
  const avatar = typeof profile.avatar === 'string' ? profile.avatar : '';
  if (!name && !avatar) return null;
  return { name: name, avatar: avatar };
}

function buildBackup(visits, now, profile) {
  const list = Array.isArray(visits) ? visits : [];
  const data = {
    app: APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date(now || Date.now()).toISOString(),
    visits: list.map(normalizeVisit)
  };
  const normalizedProfile = normalizeProfile(profile);
  if (normalizedProfile) data.profile = normalizedProfile;
  return data;
}

function parseBackup(text) {
  let data;
  try {
    // 记事本等编辑器保存 UTF-8 可能带 BOM，JSON.parse 会把 BOM 当非法字符
    data = JSON.parse(String(text == null ? '' : text).replace(/^\uFEFF/, ''));
  } catch (e) {
    return { ok: false, error: '不是有效的 JSON 备份文件' };
  }
  if (!data || data.app !== APP_ID) {
    return { ok: false, error: '不是星球手账的备份文件' };
  }
  if (!Array.isArray(data.visits)) {
    return { ok: false, error: '备份里没有旅程数据' };
  }
  const seen = Object.create(null);
  const visits = [];
  let invalid = 0;
  for (let i = 0; i < data.visits.length; i++) {
    const raw = data.visits[i];
    // 空地点（空串或纯空白）是本应用支持的「空地点旅程」（小书、翻页手账、城市页都能打开），
    // 导出时 place 被 trim 成 ''，恢复时不能再当无效记录丢掉，否则自己导出的备份无法原样恢复
    if (!raw || !visitIdText(raw.id) || typeof raw.place !== 'string') {
      invalid++;
      continue;
    }
    const visit = normalizeVisit(raw);
    if (seen[visit.id]) {
      invalid++;
      continue;
    }
    seen[visit.id] = true;
    visits.push(visit);
  }
  return {
    ok: true,
    version: Number(data.version) || 0,
    exportedAt: data.exportedAt || '',
    visits: visits,
    profile: normalizeProfile(data.profile),
    invalid: invalid,
    newer: Number(data.version) > BACKUP_VERSION
  };
}

// 本地照片/视频路径必须落在用户目录的固定子目录里，且不能带 .. 或反斜杠穿越；
// 恢复后删除媒体时按路径 unlink，越界路径（如指向头像目录的「照片」）会误删别的文件。
function safeLocalMediaPath(path) {
  if (typeof path !== 'string' || path.indexOf('local://') !== 0) return false;
  const rel = path.slice('local://'.length);
  if (!rel || rel.indexOf('..') >= 0 || rel.indexOf('\\') >= 0) return false;
  const prefix = rel.indexOf('photos/') === 0 ? 'photos/' : (rel.indexOf('videos/') === 0 ? 'videos/' : '');
  if (!prefix) return false;
  // 目录本身或尾斜杠（local://photos/）不是媒体文件
  const rest = rel.slice(prefix.length);
  return rest.length > 0 && rest.charAt(rest.length - 1) !== '/';
}

// 头像只认用户目录 avatar/ 下的本地文件，防止手改/损坏的备份把某张旅程照片写成头像，
// 之后更换头像时把照片文件删掉；展示头像同样用 photoUtil.isAvatarPath 校验。
function isAvatarPath(path) {
  return photoUtil.isAvatarPath(path);
}

// 备份是在别的设备上生成时，local:// 文件不会跟过来；恢复前剔除，避免出现裂图。
// 照片/视频路径只接受小程序用户目录（local://photos/、local://videos/）与包内示例图（/images/…）：
// 远程地址、临时路径、原型键或其他任意字符串不是本机媒体，不能留在记录里让页面加载。
function restorablePath(path, check) {
  if (typeof path !== 'string' || !path) return false;
  if (path.indexOf('local://') === 0) {
    if (!safeLocalMediaPath(path)) return false;
  } else if (path.indexOf('/images/') !== 0 || path.indexOf('..') >= 0 || path.indexOf('\\') >= 0) {
    return false;
  }
  return check(path);
}

function stripMissingMedia(visits, exists) {
  const check = typeof exists === 'function' ? exists : () => true;
  let missingPhotos = 0;
  let missingVideos = 0;
  const missingByVisit = Object.create(null);
  const cleaned = [];
  for (let i = 0; i < visits.length; i++) {
    const visit = Object.assign({}, visits[i]);
    const notes = visit.photoNotes || {};
    const thumbs = visit.photoThumbs || {};
    const keptNotes = Object.create(null);
    const keptThumbs = Object.create(null);
    const seenPhotos = Object.create(null);
    let visitMissingPhotos = 0;
    let visitMissingVideos = 0;
    visit.photos = (visit.photos || []).filter((path) => {
      if (seenPhotos[path]) return false;
      if (restorablePath(path, check)) {
        seenPhotos[path] = true;
        const note = own(notes, path);
        const thumb = own(thumbs, path);
        if (typeof note === 'string' && note) keptNotes[path] = note;
        if (typeof thumb === 'string' && thumb && restorablePath(thumb, check)) keptThumbs[path] = thumb;
        return true;
      }
      visitMissingPhotos++;
      return false;
    });
    if (Object.prototype.hasOwnProperty.call(visit, 'favorites')) {
      visit.favorites = stringList(visit.favorites).filter((path) => visit.photos.indexOf(path) >= 0);
    }
    visit.cover = typeof visit.cover === 'string' && visit.photos.indexOf(visit.cover) >= 0 ? visit.cover : '';
    // 视频封面同样只保留本机可用的路径：无效封面清空，视频本身仍保留；同一 src 只保留第一条
    const seenVideos = Object.create(null);
    visit.videos = (visit.videos || []).filter((video) => {
      if (video && restorablePath(video.src, check) && !seenVideos[video.src]) {
        seenVideos[video.src] = true;
        return true;
      }
      if (!video || !seenVideos[video.src]) visitMissingVideos++;
      return false;
    }).map((video) => ({
      src: video.src,
      thumb: restorablePath(video.thumb, check) ? video.thumb : '',
      duration: Number(video.duration) || 0,
      size: Number(video.size) || 0
    }));
    visit.photoNotes = keptNotes;
    visit.photoThumbs = keptThumbs;
    missingPhotos += visitMissingPhotos;
    missingVideos += visitMissingVideos;
    // 按旅程记录缺失数量：恢复时只对实际新增/替换的旅程提示，重复导入被跳过的旅程不该再报「已从记录中移除」
    if (visit.id !== undefined && visit.id !== null && visit.id !== '') {
      missingByVisit[String(visit.id)] = { photos: visitMissingPhotos, videos: visitMissingVideos };
    }
    cleaned.push(visit);
  }
  return {
    visits: cleaned,
    missingPhotos: missingPhotos,
    missingVideos: missingVideos,
    missingByVisit: missingByVisit
  };
}

module.exports = {
  APP_ID,
  BACKUP_VERSION,
  LAST_BACKUP_KEY,
  buildBackup,
  parseBackup,
  stripMissingMedia,
  restorablePath,
  isAvatarPath
};
