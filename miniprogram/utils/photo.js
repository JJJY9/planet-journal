// 照片本地持久化：复制到小程序用户目录，元数据里只存 local:// 相对路径
const LOCAL_PREFIX = 'local://';
const PHOTO_DIR = 'photos';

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

function chooseBatchLimit() {
  try {
    const info = wx.getSystemInfoSync();
    const parts = String(info.SDKVersion || '0').split('.').map(Number);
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
    const safeVisit = String(visitId || 'visit').replace(/[^a-zA-Z0-9_-]/g, '');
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
          copyFile(fs, savedPath, dest).then(() => unlink(fs, savedPath))
        )
      )
      .then(() => resolve(LOCAL_PREFIX + rel))
      .catch((err) => {
        unlink(fs, dest);
        reject(err);
      });
  });
}

function savePhoto(tempFilePath, visitId, index) {
  return saveToDir(tempFilePath, visitId, index, PHOTO_DIR, photoExt, '');
}

function saveVideo(tempFilePath, thumbFilePath, visitId, index) {
  return saveToDir(tempFilePath, visitId, index, 'videos', videoExt, '').then((src) => {
    if (!thumbFilePath) return { src: src, thumb: '' };
    return saveToDir(thumbFilePath, visitId, index, 'videos', photoExt, '_thumb')
      .then((thumb) => ({ src: src, thumb: thumb }))
      .catch(() => ({ src: src, thumb: '' }));
  });
}

function removeFile(path) {
  if (!path || typeof path !== 'string' || path.indexOf(LOCAL_PREFIX) !== 0) return;
  try {
    const base = wx.env && wx.env.USER_DATA_PATH;
    if (!base) return;
    const fs = wx.getFileSystemManager();
    unlink(fs, base + '/' + path.slice(LOCAL_PREFIX.length));
  } catch (e) {}
}

function removePhoto(path) {
  removeFile(path);
}

function removeVideo(video) {
  if (!video) return;
  removeFile(video.src);
  removeFile(video.thumb);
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
  try {
    const fs = wx.getFileSystemManager();
    const base = wx.env && wx.env.USER_DATA_PATH;
    if (!fs || !base) return { bytes: 0, photoBytes: 0, videoBytes: 0 };
    const photoBytes = dirBytes(fs, base + '/' + PHOTO_DIR);
    const videoBytes = dirBytes(fs, base + '/videos');
    return { bytes: photoBytes + videoBytes, photoBytes: photoBytes, videoBytes: videoBytes };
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
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + 'B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(0) + 'KB';
  return (n / (1024 * 1024)).toFixed(1) + 'MB';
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
  resolvePhotoPath,
  chooseBatchLimit,
  formatDuration,
  formatBytes,
  storageUsage,
  clearAllMedia,
  prepareForAlbum,
  cleanupAlbumFile,
  savePhoto,
  saveVideo,
  removePhoto,
  removeVideo
};
