// 照片本地持久化：复制到小程序用户目录，元数据里只存 local:// 相对路径
const LOCAL_PREFIX = 'local://';
const PHOTO_DIR = 'photos';
const COMPRESS_THRESHOLD = 500 * 1024;
const COMPRESS_QUALITY = 80;
const COMPRESS_MAX_WIDTH = 1600;
const COMPRESS_ESTIMATE = 600 * 1024;
const COMPRESS_SAVED_KEY = 'pj_compress_saved';
const THUMB_WIDTH = 480;
const THUMB_QUALITY = 70;
const VIDEO_COMPRESS_THRESHOLD = 8 * 1024 * 1024;
const VIDEO_COMPRESS_ESTIMATE = 100 * 1024 * 1024;
let mediaVersion = 0;
let usageCache = null;
const sizeCache = {};

function bumpMediaVersion() {
  mediaVersion++;
  usageCache = null;
}

function resolvePhotoPath(path) {
  if (!path || typeof path !== 'string') return '';
  if (path.indexOf(LOCAL_PREFIX) !== 0) return path;
  try {
    const base = wx.env && wx.env.USER_DATA_PATH;
    if (!base) return '';
    return base + '/' + path.slice(LOCAL_PREFIX.length);
  } catch (e) {
    return '';
  }
}

function photoExt(path) {
  const m = /\.([a-zA-Z0-9]+)(?:[?#].*)?$/.exec(String(path || ''));
  if (!m) return 'jpg';
  const ext = m[1].toLowerCase();
  if (ext === 'jpeg') return 'jpg';
  return ['jpg', 'png', 'webp', 'gif', 'bmp', 'heic', 'heif'].indexOf(ext) >= 0 ? ext : 'jpg';
}

function videoExt(path) {
  const m = /\.([a-zA-Z0-9]+)(?:[?#].*)?$/.exec(String(path || ''));
  if (!m) return 'mp4';
  const ext = m[1].toLowerCase();
  return ['mp4', 'mov', 'm4v', '3gp', 'webm'].indexOf(ext) >= 0 ? ext : 'mp4';
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m + ':' + String(s).padStart(2, '0');
}

function sdkVersion() {
  try {
    if (typeof wx.getAppBaseInfo === 'function') {
      const info = wx.getAppBaseInfo();
      if (info && info.SDKVersion) return info.SDKVersion;
    }
  } catch (e) {}
  try {
    return wx.getSystemInfoSync().SDKVersion || '0';
  } catch (e) {
    return '0';
  }
}

function chooseBatchLimit() {
  try {
    const parts = String(sdkVersion()).split('.').map(Number);
    if (parts[0] > 2 || (parts[0] === 2 && parts[1] >= 25)) return 20;
  } catch (e) {}
  return 9;
}

function ensureDir(fs, dir) {
  try {
    fs.mkdirSync(dir, true);
    return;
  } catch (e) {}
  try {
    fs.mkdirSync(wx.env.USER_DATA_PATH + '/' + PHOTO_DIR, true);
  } catch (e) {}
  try {
    fs.mkdirSync(dir, true);
  } catch (e) {}
}

function copyFile(fs, srcPath, destPath) {
  return new Promise((resolve, reject) => {
    fs.copyFile({
      srcPath,
      destPath,
      success: resolve,
      fail: reject
    });
  });
}

function saveFile(fs, tempFilePath) {
  return new Promise((resolve, reject) => {
    fs.saveFile({
      tempFilePath,
      success: (res) => resolve(res.savedFilePath),
      fail: reject
    });
  });
}

function unlink(fs, filePath) {
  try {
    fs.unlink({ filePath, success() {}, fail() {} });
  } catch (e) {}
}

function sdkAtLeast(major, minor) {
  try {
    const parts = String(sdkVersion()).split('.').map(Number);
    return parts[0] > major || (parts[0] === major && parts[1] >= minor);
  } catch (e) {
    return false;
  }
}

function fileSize(path) {
  if (!path) return 0;
  if (Object.prototype.hasOwnProperty.call(sizeCache, path)) return sizeCache[path];
  try {
    const stat = wx.getFileSystemManager().statSync(path);
    const size = (stat && stat.size) || 0;
    sizeCache[path] = size;
    return size;
  } catch (e) {
    sizeCache[path] = 0;
    return 0;
  }
}

function shouldCompress(path, size) {
  if (!path || typeof wx.compressImage !== 'function') return false;
  // GIF 压缩后会丢失动图，直接保留原文件
  if (photoExt(path) === 'gif') return false;
  return !size || size > COMPRESS_THRESHOLD;
}

// 拍照/相册原图通常有几 MB，保存前压到长边 1600px，200MB 本地空间能放更多旅程
function compressPhoto(src) {
  return new Promise((resolve) => {
    if (!shouldCompress(src, fileSize(src))) {
      resolve({ path: src, temp: false, compressed: false });
      return;
    }
    const done = (result) => resolve(result || { path: src, temp: false, compressed: false });
    const fallback = () => done({ path: src, temp: false, compressed: false });
    const options = {
      src,
      quality: COMPRESS_QUALITY,
      success: (res) => {
        const out = res && res.tempFilePath;
        if (!out) {
          fallback();
          return;
        }
        if (out === src) {
          fallback();
          return;
        }
        const before = fileSize(src);
        const after = fileSize(out);
        if (before && after && after >= before) {
          cleanupTemp(out);
          fallback();
          return;
        }
        done({ path: out, temp: true, compressed: true, before: before, after: after });
      },
      fail: fallback
    };
    if (sdkAtLeast(2, 26)) options.compressedWidth = COMPRESS_MAX_WIDTH;
    try {
      wx.compressImage(options);
    } catch (e) {
      fallback();
    }
  });
}

function cleanupTemp(path) {
  if (!path) return;
  try {
    unlink(wx.getFileSystemManager(), path);
  } catch (e) {}
}

// 大视频保存前压到中等质量；小视频和压缩失败时保留原文件
function compressVideo(src) {
  return new Promise((resolve) => {
    const before = fileSize(src);
    if (!src || typeof wx.compressVideo !== 'function' || before <= VIDEO_COMPRESS_THRESHOLD) {
      resolve({ path: src, temp: false, compressed: false, before: before, after: before });
      return;
    }
    const fallback = () => resolve({ path: src, temp: false, compressed: false, before: before, after: before });
    try {
      wx.compressVideo({
        src,
        quality: 'medium',
        success: (res) => {
          const out = res && res.tempFilePath;
          if (!out) {
            fallback();
            return;
          }
          if (out === src) {
            fallback();
            return;
          }
          let after = fileSize(out);
          if (!after && res.size) after = Number(res.size) * 1024;
          if (before && after && after >= before) {
            cleanupTemp(out);
            fallback();
            return;
          }
          resolve({ path: out, temp: true, compressed: true, before: before, after: after || 0 });
        },
        fail: fallback
      });
    } catch (e) {
      fallback();
    }
  });
}

// 保存前的容量预估：大图按长边 1600px 压缩后的经验体积估算
function estimatePhotoBytes(path, compress) {
  const size = fileSize(path);
  if (!size) return 0;
  if (compress === false) return size;
  if (!shouldCompress(path, size)) return size;
  return Math.min(size, COMPRESS_ESTIMATE);
}

function estimateVideoBytes(size) {
  const n = Number(size) || 0;
  if (!n) return 0;
  if (n <= VIDEO_COMPRESS_THRESHOLD) return n;
  return Math.min(n, VIDEO_COMPRESS_ESTIMATE);
}

function recordCompressionSaving(bytes) {
  if (!bytes || bytes <= 0) return;
  try {
    const prev = Number(wx.getStorageSync(COMPRESS_SAVED_KEY)) || 0;
    wx.setStorageSync(COMPRESS_SAVED_KEY, prev + bytes);
  } catch (e) {}
}

function compressionSavedBytes() {
  try {
    return Number(wx.getStorageSync(COMPRESS_SAVED_KEY)) || 0;
  } catch (e) {
    return 0;
  }
}

// 备份恢复时用于判断 local:// 文件是否还在本机
function pathExists(path) {
  if (!path || typeof path !== 'string') return false;
  if (path.indexOf(LOCAL_PREFIX) !== 0) return true;
  const full = resolvePhotoPath(path);
  if (!full) return false;
  try {
    const fs = wx.getFileSystemManager();
    if (typeof fs.accessSync === 'function') {
      fs.accessSync(full);
      return true;
    }
    if (typeof fs.statSync === 'function') {
      fs.statSync(full);
      return true;
    }
  } catch (e) {
    return false;
  }
  return true;
}

// 头像只认用户目录 avatar/ 下的本地文件：远程地址、包内示例图、旅程照片或目录路径都不是头像，
// 个人资料/「我的」/护照页展示头像与备份恢复共用这一口径，也避免保存时把异常路径写回资料
function isAvatarPath(path) {
  if (typeof path !== 'string' || path.indexOf('local://avatar/') !== 0) return false;
  const rel = path.slice(LOCAL_PREFIX.length);
  if (rel.length <= 'avatar/'.length || rel.indexOf('..') >= 0 || rel.indexOf('\\') >= 0 || rel.indexOf('//') >= 0) return false;
  if (rel.charAt(rel.length - 1) === '/') return false;
  // 头像文件在 avatar/<子目录>/<文件名> 下：只有容器目录（local://avatar/profile）不是文件
  return rel.slice('avatar/'.length).indexOf('/') >= 0;
}

function mediaBytes(path) {
  if (!path || typeof path !== 'string' || path.indexOf(LOCAL_PREFIX) !== 0) return 0;
  const full = resolvePhotoPath(path);
  if (!full) return 0;
  return fileSize(full);
}

// 有效媒体元素：只有非空字符串照片路径、带非空字符串 src 的视频对象才算一份媒体。
// 异常存储的数组里可能混入 null/数字/字符串等脏条目，展示与统计统一按这里过滤，各处口径一致；
// 同段旅程重复的照片路径只计一次（与精选瞬间/翻页手账/备份导出的去重口径一致），
// 字段本身不是数组时按空列表计（与此前全链路兜底口径一致）。
function effectivePhotos(value) {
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

function effectiveVideos(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = Object.create(null);
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (item && typeof item === 'object' && typeof item.src === 'string' && item.src && !seen[item.src]) {
      seen[item.src] = true;
      out.push(item);
    }
  }
  return out;
}

function visitBytes(visit) {
  if (!visit) return 0;
  let bytes = 0;
  const thumbs = visit.photoThumbs || {};
  const photos = effectivePhotos(visit.photos);
  for (let i = 0; i < photos.length; i++) {
    bytes += mediaBytes(photos[i]);
    bytes += mediaBytes(thumbs[photos[i]]);
  }
  const videos = effectiveVideos(visit.videos);
  for (let i = 0; i < videos.length; i++) {
    bytes += mediaBytes(videos[i].src);
    bytes += mediaBytes(videos[i].thumb);
  }
  return bytes;
}

// 把选择器返回的临时文件复制到用户目录，返回可长期保存的 local:// 路径
function saveToDir(tempFilePath, visitId, index, kind, extFn, suffix) {
  return new Promise((resolve, reject) => {
    let fs;
    let base;
    try {
      fs = wx.getFileSystemManager();
      base = wx.env && wx.env.USER_DATA_PATH;
      if (!fs || !base) throw new Error('file system unavailable');
    } catch (e) {
      reject(e);
      return;
    }
    // 非 ASCII/纯符号的旅程 id（恢复备份带来）清理后可能为空串：回退到 visit，
    // 不能生成 photos//文件名 这种带双斜杠的路径（removeFile 会拒绝删除，媒体泄漏）
    const cleanedVisit = String(visitId == null ? '' : visitId).replace(/[^a-zA-Z0-9_-]/g, '');
    const safeVisit = cleanedVisit || 'visit';
    const dirRel = kind + '/' + safeVisit;
    const dir = base + '/' + dirRel;
    ensureDir(fs, dir);
    const ext = extFn(tempFilePath);
    const name = index + (suffix || '') + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    const rel = dirRel + '/' + name;
    const dest = base + '/' + rel;

    copyFile(fs, tempFilePath, dest)
      .catch(() =>
        // 某些基础库只允许先 saveFile 到缓存目录，再复制到用户目录
        saveFile(fs, tempFilePath).then((savedPath) =>
          copyFile(fs, savedPath, dest).then(
            () => unlink(fs, savedPath),
            (err) => {
              unlink(fs, savedPath);
              throw err;
            }
          )
        )
      )
      .then(() => {
        fileSize(dest);
        bumpMediaVersion();
        resolve(LOCAL_PREFIX + rel);
      })
      .catch((err) => {
        unlink(fs, dest);
        delete sizeCache[dest];
        reject(err);
      });
  });
}

function savePhoto(tempFilePath, visitId, index) {
  return compressPhoto(tempFilePath).then((prepared) =>
    saveToDir(prepared.path, visitId, index, PHOTO_DIR, photoExt, '')
      .then((rel) => {
        if (prepared.temp) cleanupTemp(prepared.path);
        if (prepared.compressed && prepared.after > 0 && prepared.after < prepared.before) {
          recordCompressionSaving(prepared.before - prepared.after);
        }
        return rel;
      })
      .catch((err) => {
        if (prepared.temp) cleanupTemp(prepared.path);
        throw err;
      })
  );
}

function makeThumb(src) {
  return new Promise((resolve) => {
    const fallback = () => resolve('');
    if (!src || typeof wx.compressImage !== 'function' || !sdkAtLeast(2, 26)) {
      fallback();
      return;
    }
    try {
      wx.compressImage({
        src: src,
        quality: THUMB_QUALITY,
        compressedWidth: THUMB_WIDTH,
        success: (res) => {
          const out = res && res.tempFilePath;
          if (!out || out === src) {
            fallback();
            return;
          }
          const before = fileSize(src);
          const after = fileSize(out);
          if (before && after && after >= before) {
            cleanupTemp(out);
            fallback();
            return;
          }
          resolve(out);
        },
        fail: fallback
      });
    } catch (e) {
      fallback();
    }
  });
}

// 保存照片并生成相册缩略图；缩略图失败时退回原图显示
function savePhotoSet(tempFilePath, visitId, index, compress) {
  const prepared = compress === false
    ? Promise.resolve({ path: tempFilePath, temp: false, compressed: false, before: 0, after: 0 })
    : compressPhoto(tempFilePath);
  return prepared.then((preparedPhoto) => {
    const cleanupPrepared = () => {
      if (preparedPhoto.temp) cleanupTemp(preparedPhoto.path);
    };
    return saveToDir(preparedPhoto.path, visitId, index, PHOTO_DIR, photoExt, '')
      .then((src) => {
        if (preparedPhoto.compressed && preparedPhoto.after > 0 && preparedPhoto.after < preparedPhoto.before) {
          recordCompressionSaving(preparedPhoto.before - preparedPhoto.after);
        }
        return makeThumb(preparedPhoto.path).then((thumbTemp) => {
          if (!thumbTemp) {
            cleanupPrepared();
            return { src: src, thumb: '' };
          }
          return saveToDir(thumbTemp, visitId, index, PHOTO_DIR + '/thumbs', photoExt, '_thumb')
            .then((thumb) => {
              cleanupTemp(thumbTemp);
              cleanupPrepared();
              return { src: src, thumb: thumb };
            })
            .catch(() => {
              cleanupTemp(thumbTemp);
              cleanupPrepared();
              return { src: src, thumb: '' };
            });
        });
      })
      .catch((err) => {
        cleanupPrepared();
        throw err;
      });
  });
}

function saveAvatar(tempFilePath) {
  return saveToDir(tempFilePath, 'profile', 0, 'avatar', photoExt, '');
}

function saveVideo(tempFilePath, thumbFilePath, visitId, index, compress) {
  const prepared = compress === false
    ? Promise.resolve({ path: tempFilePath, temp: false, compressed: false, before: 0, after: 0 })
    : compressVideo(tempFilePath);
  return prepared.then((preparedVideo) =>
    saveToDir(preparedVideo.path, visitId, index, 'videos', videoExt, '')
      .then((src) => {
        const size = mediaBytes(src);
        if (preparedVideo.temp) cleanupTemp(preparedVideo.path);
        if (preparedVideo.compressed && preparedVideo.after > 0 && preparedVideo.after < preparedVideo.before) {
          recordCompressionSaving(preparedVideo.before - preparedVideo.after);
        }
        if (!thumbFilePath) return { src: src, thumb: '', size: size };
        return saveToDir(thumbFilePath, visitId, index, 'videos', photoExt, '_thumb')
          .then((thumb) => ({ src: src, thumb: thumb, size: size }))
          .catch(() => ({ src: src, thumb: '', size: size }));
      })
      .catch((err) => {
        if (preparedVideo.temp) cleanupTemp(preparedVideo.path);
        throw err;
      })
  );
}

// 异常存储里 photos/videos 可能不是数组（单个字符串、数字键对象等）：清理本地文件时尽量把路径取出来，避免文件泄漏
function mediaPaths(value) {
  if (Array.isArray(value)) return value.filter((item) => typeof item === 'string' && item);
  if (typeof value === 'string' && value) return [value];
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    const out = [];
    for (let i = 0; i < keys.length; i++) {
      if (typeof value[keys[i]] === 'string' && value[keys[i]]) out.push(value[keys[i]]);
    }
    return out;
  }
  return [];
}

function videoItems(value) {
  if (Array.isArray(value)) return value.filter((item) => item && typeof item === 'object');
  if (value && typeof value === 'object') {
    if (typeof value.src === 'string' || typeof value.thumb === 'string') return [value];
    const keys = Object.keys(value);
    const out = [];
    for (let i = 0; i < keys.length; i++) {
      const item = value[keys[i]];
      if (item && typeof item === 'object' && (typeof item.src === 'string' || typeof item.thumb === 'string')) out.push(item);
    }
    return out;
  }
  return [];
}

// 同一 local:// 文件可能被多段旅程共用（恢复备份后常见）：删文件前确认没有别的记录还在引用它。
// 旧数据里的 photos//… 重复斜杠路径与归一化路径指向同一文件，两种写法都登记，避免别的记录仍以另一种写法引用时误删
function addReference(refs, path) {
  if (!path || typeof path !== 'string') return;
  refs[path] = true;
  if (path.indexOf(LOCAL_PREFIX) === 0) {
    refs[LOCAL_PREFIX + path.slice(LOCAL_PREFIX.length).replace(/\/{2,}/g, '/')] = true;
  }
}

function collectReferences(visits) {
  const refs = Object.create(null);
  const list = Array.isArray(visits) ? visits : [];
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    if (!v || typeof v !== 'object') continue;
    const photos = mediaPaths(v.photos);
    for (let j = 0; j < photos.length; j++) addReference(refs, photos[j]);
    const thumbs = v.photoThumbs;
    if (thumbs && typeof thumbs === 'object') {
      const keys = Object.keys(thumbs);
      for (let j = 0; j < keys.length; j++) addReference(refs, thumbs[keys[j]]);
    }
    const videos = videoItems(v.videos);
    for (let j = 0; j < videos.length; j++) {
      addReference(refs, videos[j].src);
      addReference(refs, videos[j].thumb);
    }
  }
  return refs;
}

// 读取当前存储里的引用表；存储不可用（如纯逻辑测试）时返回 null，按旧行为直接删除
function lookupReferences() {
  try {
    const store = require('./store');
    return collectReferences(store.storedVisits());
  } catch (e) {
    return null;
  }
}

function removeFile(path, refs) {
  if (!path || typeof path !== 'string' || path.indexOf(LOCAL_PREFIX) !== 0) return;
  let rel = path.slice(LOCAL_PREFIX.length);
  // 只删除用户目录下媒体与头像子目录里的文件：异常存储里的 local://../ 或指向别的子目录的「照片」路径
  // 不能把媒体目录外的文件删掉（与备份恢复的路径校验口径一致）。
  // 旧版本曾写入 photos//… 这类重复斜杠路径：删除前归一化斜杠，不再因守卫拦 // 导致文件永远删不掉
  if (rel.indexOf('..') >= 0 || rel.indexOf('\\') >= 0) return;
  rel = rel.replace(/\/{2,}/g, '/');
  const inPhotos = rel.indexOf('photos/') === 0 && rel.length > 'photos/'.length;
  const inVideos = rel.indexOf('videos/') === 0 && rel.length > 'videos/'.length;
  const inAvatar = rel.indexOf('avatar/') === 0 && rel.length > 'avatar/'.length;
  if ((!inPhotos && !inVideos && !inAvatar) || rel.charAt(rel.length - 1) === '/') return;
  let references = refs;
  if (references === undefined) references = lookupReferences();
  // 同一文件可能分别以原路径和归一化路径被引用：任一形式仍被引用都不删
  if (references && (references[path] || (rel !== path.slice(LOCAL_PREFIX.length) && references[LOCAL_PREFIX + rel]))) return;
  try {
    const base = wx.env && wx.env.USER_DATA_PATH;
    if (!base) return;
    const fs = wx.getFileSystemManager();
    const full = base + '/' + rel;
    // 容量缓存只在文件真正删掉后才失效：若在异步 unlink 发出前就失效，
    // 同一同步栈里紧接着调用的 storageUsage() 会把还没删掉的文件重新算进新版本缓存，之后一直偏大
    const dropCache = () => {
      delete sizeCache[full];
      bumpMediaVersion();
    };
    if (typeof fs.unlinkSync === 'function') {
      try {
        fs.unlinkSync(full);
      } catch (e) {}
      dropCache();
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      dropCache();
    };
    fs.unlink({ filePath: full, success: done, fail: done });
  } catch (e) {}
}

function removePhoto(path, refs) {
  removeFile(path, refs);
}

// 复制照片备注 / 缩略图映射：键是照片路径，可能是 __proto__ 等原型键。
// 不能用 Object.assign({}, map) 复制（赋值 __proto__ 会改原型而不是建自有属性，键被悄悄丢掉），
// 统一用无原型对象承接；多个来源按顺序后者覆盖前者。
function copyMediaMap() {
  const out = Object.create(null);
  for (let i = 0; i < arguments.length; i++) {
    const source = arguments[i];
    if (!source || typeof source !== 'object') continue;
    const keys = Object.keys(source);
    for (let j = 0; j < keys.length; j++) {
      const value = source[keys[j]];
      if (typeof value === 'string' && value) out[keys[j]] = value;
    }
  }
  return out;
}

function removeVideo(video, refs) {
  if (!video || typeof video !== 'object') return;
  removeFile(video.src, refs);
  removeFile(video.thumb, refs);
}

// 删除整段旅程的本地媒体（示例旅程被用户补充过照片/视频时使用）。
// 引用表只取一次；仍在其他旅程里出现的文件保留，非数组的异常字段也尽量清理，避免文件泄漏。
function cleanupVisitMedia(visit) {
  if (!visit) return;
  const refs = lookupReferences();
  const photos = mediaPaths(visit.photos);
  for (let i = 0; i < photos.length; i++) removePhoto(photos[i], refs);
  const thumbs = visit.photoThumbs && typeof visit.photoThumbs === 'object' ? visit.photoThumbs : {};
  const keys = Object.keys(thumbs);
  for (let i = 0; i < keys.length; i++) removePhoto(thumbs[keys[i]], refs);
  const videos = videoItems(visit.videos);
  for (let i = 0; i < videos.length; i++) removeVideo(videos[i], refs);
}

function dirBytes(fs, dir) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir) || [];
  } catch (e) {
    return 0;
  }
  let total = 0;
  for (let i = 0; i < entries.length; i++) {
    const full = dir + '/' + entries[i];
    try {
      const stat = fs.statSync(full);
      const isDir = stat && (typeof stat.isDirectory === 'function' ? stat.isDirectory() : stat.isDirectory);
      if (isDir) total += dirBytes(fs, full);
      else total += (stat && stat.size) || 0;
    } catch (e) {}
  }
  return total;
}

function storageUsage() {
  if (usageCache && usageCache.version === mediaVersion) return usageCache;
  try {
    const fs = wx.getFileSystemManager();
    const base = wx.env && wx.env.USER_DATA_PATH;
    if (!fs || !base) return { bytes: 0, photoBytes: 0, videoBytes: 0 };
    const photoBytes = dirBytes(fs, base + '/' + PHOTO_DIR);
    const videoBytes = dirBytes(fs, base + '/videos');
    usageCache = {
      version: mediaVersion,
      bytes: photoBytes + videoBytes,
      photoBytes: photoBytes,
      videoBytes: videoBytes
    };
    return usageCache;
  } catch (e) {
    return { bytes: 0, photoBytes: 0, videoBytes: 0 };
  }
}

function removeDir(fs, dir) {
  try {
    fs.rmdirSync(dir, true);
    return;
  } catch (e) {}
  let entries = [];
  try {
    entries = fs.readdirSync(dir) || [];
  } catch (e) {
    return;
  }
  for (let i = 0; i < entries.length; i++) {
    const full = dir + '/' + entries[i];
    try {
      const stat = fs.statSync(full);
      const isDir = stat && (typeof stat.isDirectory === 'function' ? stat.isDirectory() : stat.isDirectory);
      if (isDir) removeDir(fs, full);
      else if (typeof fs.unlinkSync === 'function') fs.unlinkSync(full);
      else unlink(fs, full);
    } catch (e) {}
  }
  try {
    fs.rmdirSync(dir);
  } catch (e) {}
}

function clearAllMedia() {
  try {
    const fs = wx.getFileSystemManager();
    const base = wx.env && wx.env.USER_DATA_PATH;
    if (!fs || !base) return;
    removeDir(fs, base + '/' + PHOTO_DIR);
    removeDir(fs, base + '/videos');
    removeDir(fs, base + '/album-tmp');
  } catch (e) {}
  for (const key of Object.keys(sizeCache)) delete sizeCache[key];
  bumpMediaVersion();
  try {
    wx.removeStorageSync(COMPRESS_SAVED_KEY);
  } catch (e) {}
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + 'B';
  if (n < 1024 * 1024) {
    // 1023.5KB 起四舍五入会得到「1024KB」：进位到「1.0MB」，不出现 1024KB
    const kb = Math.round(n / 1024);
    if (kb < 1024) return kb + 'KB';
  }
  return (n / (1024 * 1024)).toFixed(1) + 'MB';
}

// 媒体计数文案：「N 张照片、M 段视频」，数量为 0 的类别省略、都为 0 时返回空串
function mediaCountText(photos, videos) {
  const parts = [];
  const p = Math.max(0, Math.floor(Number(photos) || 0));
  const v = Math.max(0, Math.floor(Number(videos) || 0));
  if (p) parts.push(p + ' 张照片');
  if (v) parts.push(v + ' 段视频');
  return parts.join('、');
}

// 本机文件已丢失的媒体计数文案：与 mediaCountText 同格式（保留旧名调用方）
function missingMediaText(photos, videos) {
  return mediaCountText(photos, videos);
}

// 手机相册只接受本地文件；包内图片先复制到用户目录再导出
function prepareForAlbum(path, kind) {
  return new Promise((resolve, reject) => {
    if (!path) {
      reject(new Error('empty path'));
      return;
    }
    let fs;
    let base;
    try {
      fs = wx.getFileSystemManager();
      base = wx.env && wx.env.USER_DATA_PATH;
      if (!fs || !base) throw new Error('file system unavailable');
    } catch (e) {
      reject(e);
      return;
    }
    const full = path.indexOf(LOCAL_PREFIX) === 0 ? base + '/' + path.slice(LOCAL_PREFIX.length) : path;
    if (full.indexOf(base) === 0) {
      resolve({ path: full, temp: false });
      return;
    }
    const extFn = kind === 'video' ? videoExt : photoExt;
    const ext = extFn(full);
    const dir = base + '/album-tmp';
    ensureDir(fs, dir);
    const dest = dir + '/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    copyFile(fs, full, dest)
      .then(() => resolve({ path: dest, temp: true }))
      .catch(reject);
  });
}

function cleanupAlbumFile(file) {
  if (!file || !file.temp) return;
  try {
    const fs = wx.getFileSystemManager();
    unlink(fs, file.path);
  } catch (e) {}
}

module.exports = {
  LOCAL_PREFIX,
  COMPRESS_THRESHOLD,
  COMPRESS_QUALITY,
  COMPRESS_MAX_WIDTH,
  COMPRESS_ESTIMATE,
  COMPRESS_SAVED_KEY,
  THUMB_WIDTH,
  THUMB_QUALITY,
  VIDEO_COMPRESS_THRESHOLD,
  VIDEO_COMPRESS_ESTIMATE,
  resolvePhotoPath,
  chooseBatchLimit,
  formatDuration,
  formatBytes,
  mediaCountText,
  missingMediaText,
  storageUsage,
  clearAllMedia,
  prepareForAlbum,
  cleanupAlbumFile,
  compressPhoto,
  compressVideo,
  estimatePhotoBytes,
  estimateVideoBytes,
  savePhotoSet,
  compressionSavedBytes,
  pathExists,
  isAvatarPath,
  mediaBytes,
  visitBytes,
  effectivePhotos,
  effectiveVideos,
  savePhoto,
  saveAvatar,
  saveVideo,
  removePhoto,
  removeVideo,
  copyMediaMap,
  cleanupVisitMedia,
  currentReferences: lookupReferences
};
