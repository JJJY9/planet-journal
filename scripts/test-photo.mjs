// 照片路径与本地保存的纯逻辑测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const fakeFiles = {};
const fakeSizes = {};
const fakeStorage = {};
let sdkVersion = '3.17.6';
let compressCalls = 0;
let lastCompressOptions = null;
let compressedPath = 'http://tmp/compressed.jpg';
let compressedSize = 400 * 1024;
let thumbPath = 'http://tmp/thumb.jpg';
let thumbSize = 50 * 1024;
let videoCompressCalls = 0;
let compressedVideoPath = 'http://tmp/clip-small.mp4';
let compressedVideoSize = 8 * 1024 * 1024;
global.wx = {
  env: { USER_DATA_PATH: 'wxfile://usr' },
  getSystemInfoSync: () => ({ SDKVersion: sdkVersion }),
  getStorageSync(key) {
    return fakeStorage[key] === undefined ? '' : fakeStorage[key];
  },
  setStorageSync(key, value) {
    fakeStorage[key] = value;
  },
  removeStorageSync(key) {
    delete fakeStorage[key];
  },
  compressImage(opts) {
    compressCalls++;
    lastCompressOptions = opts;
    if (opts.compressedWidth === photoUtil.THUMB_WIDTH) {
      fakeSizes[thumbPath] = thumbSize;
      if (opts.success) opts.success({ tempFilePath: thumbPath });
      return;
    }
    fakeSizes[compressedPath] = compressedSize;
    if (opts.success) opts.success({ tempFilePath: compressedPath });
  },
  compressVideo(opts) {
    videoCompressCalls++;
    fakeSizes[compressedVideoPath] = compressedVideoSize;
    if (opts.success) opts.success({ tempFilePath: compressedVideoPath, size: compressedVideoSize / 1024 });
  },
  getFileSystemManager: () => ({
    mkdirSync() {},
    copyFile(opts) {
      fakeFiles[opts.destPath] = opts.srcPath;
      if (Object.prototype.hasOwnProperty.call(fakeSizes, opts.srcPath)) fakeSizes[opts.destPath] = fakeSizes[opts.srcPath];
      if (opts.success) opts.success({});
    },
    saveFile(opts) {
      if (opts.fail) opts.fail(new Error('not supported'));
    },
    statSync(path) {
      if (Object.prototype.hasOwnProperty.call(fakeSizes, path)) return { size: fakeSizes[path] };
      throw new Error('no such file');
    },
    accessSync(path) {
      if (!Object.prototype.hasOwnProperty.call(fakeSizes, path)) throw new Error('no such file');
    },
    unlink() {}
  })
};

const photoUtil = require('../miniprogram/utils/photo.js');

check('seed/package path unchanged', photoUtil.resolvePhotoPath('/images/seed/coast.jpg') === '/images/seed/coast.jpg');
check('empty path', photoUtil.resolvePhotoPath('') === '' && photoUtil.resolvePhotoPath(null) === '');
check(
  'local path resolves into USER_DATA_PATH',
  photoUtil.resolvePhotoPath('local://photos/392-1/0_abc.jpg') === 'wxfile://usr/photos/392-1/0_abc.jpg'
);
check('base library 3.x allows 20 per pick', photoUtil.chooseBatchLimit() === 20);
sdkVersion = '2.24.9';
check('older base library falls back to 9', photoUtil.chooseBatchLimit() === 9);
sdkVersion = '2.25.0';
check('2.25.0 allows 20 per pick', photoUtil.chooseBatchLimit() === 20);
check('video duration formatting', photoUtil.formatDuration(75) === '1:15' && photoUtil.formatDuration(5) === '0:05');
check('formatBytes carries 1024KB into MB instead of showing 1024KB',
  photoUtil.formatBytes(1023) === '1023B' && photoUtil.formatBytes(1024) === '1KB' &&
    photoUtil.formatBytes(1048000) === '1023KB' && photoUtil.formatBytes(1048575) === '1.0MB' &&
    photoUtil.formatBytes(1048576) === '1.0MB',
  JSON.stringify([photoUtil.formatBytes(1023), photoUtil.formatBytes(1024), photoUtil.formatBytes(1048000), photoUtil.formatBytes(1048575), photoUtil.formatBytes(1048576)]));
check('missingMediaText lists only non-zero media kinds',
  photoUtil.missingMediaText(0, 0) === '' &&
    photoUtil.missingMediaText(2, 0) === '2 张照片' &&
    photoUtil.missingMediaText(0, 1) === '1 段视频' &&
    photoUtil.missingMediaText(3, 4) === '3 张照片、4 段视频' &&
    photoUtil.missingMediaText(-1, 'x') === '',
  JSON.stringify([photoUtil.missingMediaText(0, 0), photoUtil.missingMediaText(2, 0),
    photoUtil.missingMediaText(0, 1), photoUtil.missingMediaText(3, 4), photoUtil.missingMediaText(-1, 'x')]));
check('mediaCountText shares the non-zero-only media wording',
  photoUtil.mediaCountText(0, 0) === '' &&
    photoUtil.mediaCountText(1, 0) === '1 张照片' &&
    photoUtil.mediaCountText(0, 2) === '2 段视频' &&
    photoUtil.mediaCountText(3, 4) === '3 张照片、4 段视频' &&
    photoUtil.mediaCountText(2.9, 1.2) === '2 张照片、1 段视频',
  JSON.stringify([photoUtil.mediaCountText(0, 0), photoUtil.mediaCountText(1, 0),
    photoUtil.mediaCountText(0, 2), photoUtil.mediaCountText(3, 4), photoUtil.mediaCountText(2.9, 1.2)]));
const dupVideos = photoUtil.effectiveVideos([
  { src: 'local://videos/a.mp4', thumb: 't1' },
  { src: 'local://videos/a.mp4', thumb: 't2' },
  { src: '', thumb: 'x' },
  null,
  { src: 'local://videos/b.mp4', thumb: 't3' }
]);
check('effectiveVideos deduplicates repeated video src and keeps the first entry',
  dupVideos.length === 2 && dupVideos[0].thumb === 't1' && dupVideos[1].src === 'local://videos/b.mp4',
  JSON.stringify(dupVideos));
check('effectiveVideos and effectivePhotos treat non-arrays as empty',
  photoUtil.effectiveVideos('x').length === 0 && photoUtil.effectivePhotos(null).length === 0);

(async () => {
  sdkVersion = '3.17.6';
  fakeSizes['http://tmp/photo.jpg'] = 3 * 1024 * 1024;
  const compressed = await photoUtil.compressPhoto('http://tmp/photo.jpg');
  check('large photo is compressed', compressed.compressed && compressed.path === compressedPath);
  check(
    'compression uses quality and max width',
    lastCompressOptions &&
      lastCompressOptions.quality === photoUtil.COMPRESS_QUALITY &&
      lastCompressOptions.compressedWidth === photoUtil.COMPRESS_MAX_WIDTH
  );

  fakeSizes['http://tmp/small.jpg'] = 200 * 1024;
  const smallCalls = compressCalls;
  const small = await photoUtil.compressPhoto('http://tmp/small.jpg');
  check(
    'small photo keeps original',
    !small.compressed && small.path === 'http://tmp/small.jpg' && compressCalls === smallCalls
  );

  fakeSizes['http://tmp/anim.gif'] = 2 * 1024 * 1024;
  const gifCalls = compressCalls;
  const gif = await photoUtil.compressPhoto('http://tmp/anim.gif');
  check('gif is not compressed', !gif.compressed && compressCalls === gifCalls);

  fakeSizes['http://tmp/huge.jpg'] = 1024 * 1024;
  const originalPath = compressedPath;
  compressedPath = 'http://tmp/larger.jpg';
  compressedSize = 2 * 1024 * 1024;
  const larger = await photoUtil.compressPhoto('http://tmp/huge.jpg');
  check('larger output keeps original', !larger.compressed && larger.path === 'http://tmp/huge.jpg');
  compressedPath = originalPath;
  compressedSize = 400 * 1024;

  const samePathSrc = 'http://tmp/same.jpg';
  fakeSizes[samePathSrc] = 3 * 1024 * 1024;
  const previousPath = compressedPath;
  compressedPath = samePathSrc;
  const samePath = await photoUtil.compressPhoto(samePathSrc);
  check('same output path keeps original', !samePath.compressed && samePath.path === samePathSrc);
  compressedPath = previousPath;

  check(
    'large photo estimated at compressed size',
    photoUtil.estimatePhotoBytes('http://tmp/photo.jpg') === photoUtil.COMPRESS_ESTIMATE,
    photoUtil.estimatePhotoBytes('http://tmp/photo.jpg')
  );
  check(
    'original photo estimate stays exact',
    photoUtil.estimatePhotoBytes('http://tmp/photo.jpg', false) === 3 * 1024 * 1024
  );
  check(
    'small photo estimate stays exact',
    photoUtil.estimatePhotoBytes('http://tmp/small.jpg') === 200 * 1024
  );
  check(
    'gif estimate stays exact',
    photoUtil.estimatePhotoBytes('http://tmp/anim.gif') === 2 * 1024 * 1024
  );
  check(
    'small video estimate stays exact',
    photoUtil.estimateVideoBytes(5 * 1024 * 1024) === 5 * 1024 * 1024
  );
  check(
    'large video estimate uses compressed size',
    photoUtil.estimateVideoBytes(180 * 1024 * 1024) === photoUtil.VIDEO_COMPRESS_ESTIMATE
  );

  const rel = await photoUtil.savePhoto('http://tmp/photo.jpg', '392-123', 0);
  check('saved path uses local marker', /^local:\/\/photos\/392-123\/0_[a-z0-9]+\.jpg$/.test(rel), rel);
  check(
    'photo copied into persistent user dir',
    Object.keys(fakeFiles).some((p) => p.indexOf('wxfile://usr/photos/392-123/') === 0),
    Object.keys(fakeFiles).join(',')
  );
  check(
    'compressed temp file is what gets saved',
    Object.keys(fakeFiles).some(
      (p) => p.indexOf('wxfile://usr/photos/392-123/') === 0 && fakeFiles[p] === compressedPath
    )
  );
  check(
    'compression saving recorded',
    photoUtil.compressionSavedBytes() === 3 * 1024 * 1024 - 400 * 1024,
    photoUtil.compressionSavedBytes()
  );
  photoUtil.removePhoto(rel);
  check('remove local photo does not throw', true);

  const photoSet = await photoUtil.savePhotoSet('http://tmp/photo.jpg', '392-123', 0);
  check('photo set saves source', /^local:\/\/photos\/392-123\/0_[a-z0-9]+\.jpg$/.test(photoSet.src), photoSet.src);
  check(
    'photo set saves thumbnail',
    /^local:\/\/photos\/thumbs\/392-123\/0_thumb_[a-z0-9]+\.jpg$/.test(photoSet.thumb),
    photoSet.thumb
  );
  check(
    'thumbnail copied from thumb output',
    Object.keys(fakeFiles).some(
      (p) => p.indexOf('wxfile://usr/photos/thumbs/392-123/') === 0 && fakeFiles[p] === thumbPath
    )
  );
  photoUtil.removePhoto(photoSet.src);
  photoUtil.removePhoto(photoSet.thumb);

  fakeSizes['http://tmp/original-photo.jpg'] = 3 * 1024 * 1024;
  const callsBeforeOriginal = compressCalls;
  const originalSet = await photoUtil.savePhotoSet('http://tmp/original-photo.jpg', '392-123', 1, false);
  check('original photo skips full compression', compressCalls === callsBeforeOriginal + 1, compressCalls - callsBeforeOriginal);
  check(
    'original photo is what gets saved',
    Object.keys(fakeFiles).some(
      (p) => p.indexOf('wxfile://usr/photos/392-123/') === 0 && fakeFiles[p] === 'http://tmp/original-photo.jpg'
    )
  );
  check('original photo still gets thumbnail', /^local:\/\/photos\/thumbs\/392-123\/1_thumb_[a-z0-9]+\.jpg$/.test(originalSet.thumb), originalSet.thumb);
  photoUtil.removePhoto(originalSet.src);
  photoUtil.removePhoto(originalSet.thumb);

  // 恢复备份带来的非 ASCII/纯符号旅程 id：清理后不能是空串（photos// 路径会被 removeFile 守卫拒绝删除）
  const nonAsciiSet = await photoUtil.savePhotoSet('http://tmp/original-photo.jpg', '旅行·', 0, false);
  check(
    'non-ASCII visit id falls back to visit directory',
    /^local:\/\/photos\/visit\/0_[a-z0-9]+\.jpg$/.test(nonAsciiSet.src) &&
      /^local:\/\/photos\/thumbs\/visit\/0_thumb_[a-z0-9]+\.jpg$/.test(nonAsciiSet.thumb),
    JSON.stringify({ src: nonAsciiSet.src, thumb: nonAsciiSet.thumb })
  );
  check(
    'non-ASCII visit id path has no empty directory segment',
    nonAsciiSet.src.slice('local://'.length).indexOf('//') < 0 &&
      nonAsciiSet.thumb.slice('local://'.length).indexOf('//') < 0,
    JSON.stringify({ src: nonAsciiSet.src, thumb: nonAsciiSet.thumb })
  );
  photoUtil.removePhoto(nonAsciiSet.src);
  photoUtil.removePhoto(nonAsciiSet.thumb);

  const avatar = await photoUtil.saveAvatar('http://tmp/avatar.png');
  check('avatar saved under local avatar dir', /^local:\/\/avatar\/profile\/0_[a-z0-9]+\.png$/.test(avatar), avatar);
  photoUtil.removePhoto(avatar);

  fakeSizes['wxfile://usr/photos/392-123/0.jpg'] = 123;
  check('existing local media is found', photoUtil.pathExists('local://photos/392-123/0.jpg'));
  check('missing local media is reported', !photoUtil.pathExists('local://photos/392-123/gone.jpg'));
  check('package media is treated as available', photoUtil.pathExists('/images/seed/coast.jpg'));
  fakeSizes['wxfile://usr/photos/rank/0.jpg'] = 1000;
  fakeSizes['wxfile://usr/photos/thumbs/rank/0_thumb.jpg'] = 50;
  fakeSizes['wxfile://usr/videos/rank/0.mp4'] = 5000;
  fakeSizes['wxfile://usr/videos/rank/0_thumb.jpg'] = 100;
  check('media bytes for local file', photoUtil.mediaBytes('local://photos/rank/0.jpg') === 1000);
  check('package media bytes are zero', photoUtil.mediaBytes('/images/seed/coast.jpg') === 0);
  check(
    'visit bytes sum photos, thumbnails and videos',
    photoUtil.visitBytes({
      photos: ['local://photos/rank/0.jpg'],
      photoThumbs: { 'local://photos/rank/0.jpg': 'local://photos/thumbs/rank/0_thumb.jpg' },
      videos: [{ src: 'local://videos/rank/0.mp4', thumb: 'local://videos/rank/0_thumb.jpg' }]
    }) === 6150
  );
  photoUtil.clearAllMedia();
  check('clearing media resets compression saving', photoUtil.compressionSavedBytes() === 0);

  fakeSizes['http://tmp/small.mp4'] = 2 * 1024 * 1024;
  const smallVideoCalls = videoCompressCalls;
  const smallVideo = await photoUtil.compressVideo('http://tmp/small.mp4');
  check(
    'small video keeps original',
    !smallVideo.compressed && smallVideo.path === 'http://tmp/small.mp4' && videoCompressCalls === smallVideoCalls
  );

  fakeSizes['http://tmp/clip.mp4'] = 20 * 1024 * 1024;
  const video = await photoUtil.saveVideo('http://tmp/clip.mp4', 'http://tmp/clip.jpg', '392-123', 0);
  check('saved video uses local marker', /^local:\/\/videos\/392-123\/0_[a-z0-9]+\.mp4$/.test(video.src), video.src);
  check(
    'compressed video is what gets saved',
    Object.keys(fakeFiles).some(
      (p) => p.indexOf('wxfile://usr/videos/392-123/') === 0 && fakeFiles[p] === compressedVideoPath
    )
  );
  check(
    'video compression saving recorded',
    photoUtil.compressionSavedBytes() === 12 * 1024 * 1024,
    photoUtil.compressionSavedBytes()
  );
  check('saved video thumb uses local marker', /^local:\/\/videos\/392-123\/0_thumb_[a-z0-9]+\.jpg$/.test(video.thumb), video.thumb);
  check(
    'saved video reports compressed size instead of source size',
    video.size === compressedVideoSize,
    video.size
  );
  photoUtil.removeVideo(video);
  check('remove local video does not throw', true);

  const videoCallsBefore = videoCompressCalls;
  fakeSizes['http://tmp/original.mp4'] = 20 * 1024 * 1024;
  const originalVideo = await photoUtil.saveVideo('http://tmp/original.mp4', 'http://tmp/original.jpg', '392-123', 1, false);
  check('original video bypasses compression', videoCompressCalls === videoCallsBefore, videoCompressCalls);
  check(
    'original video reports its saved size',
    originalVideo.size === 20 * 1024 * 1024,
    originalVideo.size
  );
  check(
    'original video is what gets saved',
    Object.keys(fakeFiles).some(
      (p) => p.indexOf('wxfile://usr/videos/392-123/') === 0 && fakeFiles[p] === 'http://tmp/original.mp4'
    )
  );
  photoUtil.removeVideo(originalVideo);

  const albumTemp = await photoUtil.prepareForAlbum('/images/seed/coast.jpg', 'image');
  check('package photo copied for album export', albumTemp.temp && albumTemp.path.indexOf('wxfile://usr/album-tmp/') === 0, albumTemp.path);
  photoUtil.cleanupAlbumFile(albumTemp);
  const albumLocal = await photoUtil.prepareForAlbum('local://photos/392-123/0.jpg', 'image');
  check('user photo used directly for album export', albumLocal.temp === false && albumLocal.path === 'wxfile://usr/photos/392-123/0.jpg');

  // —— copyMediaMap：照片路径是 __proto__ 等原型键时复制不能丢键 ——
  const protoSource = JSON.parse('{"__proto__":"旧备注","local://photos/a.jpg":"备注","empty":""}');
  const copied = photoUtil.copyMediaMap(protoSource, { 'local://photos/b.jpg': '后加' });
  check('copyMediaMap keeps prototype-key entries as own properties',
    Object.prototype.hasOwnProperty.call(copied, '__proto__') && copied['__proto__'] === '旧备注' &&
      copied['local://photos/a.jpg'] === '备注' && copied['local://photos/b.jpg'] === '后加' &&
      Object.getPrototypeOf(copied) === null,
    JSON.stringify({ keys: Object.keys(copied) }));
  check('copyMediaMap drops empty values and ignores invalid sources',
    !Object.prototype.hasOwnProperty.call(copied, 'empty') &&
      Object.keys(photoUtil.copyMediaMap(null, 'x', { a: 1 })).length === 0,
    JSON.stringify(Object.keys(copied)));
  const merged = photoUtil.copyMediaMap(copied, { 'local://photos/a.jpg': '新备注' });
  check('copyMediaMap later source overrides without losing __proto__ key',
    merged['local://photos/a.jpg'] === '新备注' && merged['__proto__'] === '旧备注',
    JSON.stringify(merged));

  // —— 删除媒体后紧接着统计容量：异步 unlink 还没完成时不能把将删的文件缓存成新用量 ——
  const baseFsFactory = wx.getFileSystemManager;
  const raceFiles = { 'wxfile://usr/photos/race/0.jpg': 1000 };
  let pendingUnlink = null;
  const raceFs = (overrides) => Object.assign({
    readdirSync(dir) {
      if (dir === 'wxfile://usr/photos') return Object.keys(raceFiles).length ? ['race'] : [];
      if (dir === 'wxfile://usr/photos/race') {
        return Object.keys(raceFiles).filter((p) => p.indexOf(dir + '/') === 0).map((p) => p.slice(dir.length + 1));
      }
      return [];
    },
    statSync(p) {
      if (p === 'wxfile://usr/photos/race') return { size: 0, isDirectory: () => true };
      if (Object.prototype.hasOwnProperty.call(raceFiles, p)) return { size: raceFiles[p] };
      throw new Error('no such file');
    },
    unlink(opts) {
      pendingUnlink = opts;
    }
  }, overrides || {});

  const syncUnlinked = [];
  wx.getFileSystemManager = () => raceFs({
    unlinkSync(p) {
      syncUnlinked.push(p);
      delete raceFiles[p];
    }
  });
  photoUtil.clearAllMedia();
  syncUnlinked.length = 0;
  raceFiles['wxfile://usr/photos/race/0.jpg'] = 1000;
  const syncBefore = photoUtil.storageUsage();
  photoUtil.removePhoto('local://photos/race/0.jpg');
  const syncAfter = photoUtil.storageUsage();
  check('sync unlink removes file and invalidates usage cache in the same tick',
    syncBefore.bytes === 1000 && syncAfter.bytes === 0 && syncUnlinked.length === 1 &&
      syncUnlinked[0] === 'wxfile://usr/photos/race/0.jpg',
    JSON.stringify({ before: syncBefore.bytes, after: syncAfter.bytes, unlinked: syncUnlinked }));

  wx.getFileSystemManager = () => raceFs();
  photoUtil.clearAllMedia();
  pendingUnlink = null;
  raceFiles['wxfile://usr/photos/race/0.jpg'] = 1000;
  const raceBefore = photoUtil.storageUsage();
  photoUtil.removePhoto('local://photos/race/0.jpg');
  const raceDuring = photoUtil.storageUsage();
  delete raceFiles['wxfile://usr/photos/race/0.jpg'];
  if (pendingUnlink && pendingUnlink.success) pendingUnlink.success({});
  const raceAfter = photoUtil.storageUsage();
  check('async unlink keeps old usage until file is gone, then recomputes',
    raceBefore.bytes === 1000 && raceDuring.bytes === 1000 && raceAfter.bytes === 0,
    JSON.stringify({ before: raceBefore.bytes, during: raceDuring.bytes, after: raceAfter.bytes }));
  wx.getFileSystemManager = () => raceFs({
    unlinkSync(p) {
      syncUnlinked.push(p);
      delete raceFiles[p];
    }
  });
  // —— 多段旅程共用同一 local:// 文件：删一段时不能把另一段仍在引用的文件删掉 ——
  const storeUtil = require('../miniprogram/utils/store.js');
  fakeStorage[storeUtil.KEY] = [
    { id: 'v1', photos: [], videos: [] },
    { id: 'v2', photos: ['local://photos/race/0.jpg'], videos: [] }
  ];
  raceFiles['wxfile://usr/photos/race/0.jpg'] = 1000;
  syncUnlinked.length = 0;
  photoUtil.removePhoto('local://photos/race/0.jpg');
  check('shared local photo is kept while another visit still references it',
    syncUnlinked.length === 0 && Object.prototype.hasOwnProperty.call(raceFiles, 'wxfile://usr/photos/race/0.jpg'),
    JSON.stringify(syncUnlinked));
  raceFiles['wxfile://usr/photos/thumbs/race/0_thumb.jpg'] = 50;
  raceFiles['wxfile://usr/videos/race/0.mp4'] = 5000;
  raceFiles['wxfile://usr/videos/race/0_thumb.jpg'] = 100;
  syncUnlinked.length = 0;
  photoUtil.cleanupVisitMedia({
    id: 'v1',
    photos: ['local://photos/race/0.jpg'],
    photoThumbs: { 'local://photos/race/0.jpg': 'local://photos/thumbs/race/0_thumb.jpg' },
    videos: [{ src: 'local://videos/race/0.mp4', thumb: 'local://videos/race/0_thumb.jpg' }]
  });
  check('cleanupVisitMedia keeps shared files but removes the visit’s own media',
    Object.prototype.hasOwnProperty.call(raceFiles, 'wxfile://usr/photos/race/0.jpg') &&
      !Object.prototype.hasOwnProperty.call(raceFiles, 'wxfile://usr/photos/thumbs/race/0_thumb.jpg') &&
      !Object.prototype.hasOwnProperty.call(raceFiles, 'wxfile://usr/videos/race/0.mp4') &&
      !Object.prototype.hasOwnProperty.call(raceFiles, 'wxfile://usr/videos/race/0_thumb.jpg'),
    JSON.stringify(syncUnlinked));
  fakeStorage[storeUtil.KEY] = [];
  raceFiles['wxfile://usr/photos/race/0.jpg'] = 1000;
  syncUnlinked.length = 0;
  photoUtil.removePhoto('local://photos/race/0.jpg');
  check('unreferenced local photo is still removed',
    syncUnlinked.length === 1 && !Object.prototype.hasOwnProperty.call(raceFiles, 'wxfile://usr/photos/race/0.jpg'),
    JSON.stringify(syncUnlinked));
  // 旧版本 photos//… 重复斜杠路径与归一化路径指向同一文件：任一写法仍被引用都不能删
  fakeStorage[storeUtil.KEY] = [
    { id: 'v1', photos: ['local://photos//race/0.jpg'], videos: [] },
    { id: 'v2', photos: ['local://photos/race/0.jpg'], videos: [] }
  ];
  raceFiles['wxfile://usr/photos/race/0.jpg'] = 1000;
  syncUnlinked.length = 0;
  photoUtil.removePhoto('local://photos/race/0.jpg');
  const keptAgainstDirtyRef = syncUnlinked.length === 0 && Object.prototype.hasOwnProperty.call(raceFiles, 'wxfile://usr/photos/race/0.jpg');
  syncUnlinked.length = 0;
  photoUtil.removePhoto('local://photos//race/0.jpg');
  check('double-slash legacy reference keeps the shared file in both directions',
    keptAgainstDirtyRef && syncUnlinked.length === 0 && Object.prototype.hasOwnProperty.call(raceFiles, 'wxfile://usr/photos/race/0.jpg'),
    JSON.stringify({ kept: keptAgainstDirtyRef, unlinked: syncUnlinked }));
  fakeStorage[storeUtil.KEY] = [];
  // 异常存储里非数组的 photos/videos（单个字符串、数字键对象）清理时也要回收文件
  raceFiles['wxfile://usr/photos/race/1.jpg'] = 100;
  raceFiles['wxfile://usr/videos/race/1.mp4'] = 200;
  syncUnlinked.length = 0;
  photoUtil.cleanupVisitMedia({
    photos: 'local://photos/race/1.jpg',
    videos: { a: { src: 'local://videos/race/1.mp4', thumb: '' } }
  });
  check('cleanupVisitMedia reclaims files behind non-array media fields',
    !Object.prototype.hasOwnProperty.call(raceFiles, 'wxfile://usr/photos/race/1.jpg') &&
      !Object.prototype.hasOwnProperty.call(raceFiles, 'wxfile://usr/videos/race/1.mp4'),
    JSON.stringify(syncUnlinked));
  // 异常存储里的 local:// 路径带 .. 或指向别的子目录：不能把媒体/头像目录外的文件删掉
  syncUnlinked.length = 0;
  photoUtil.removePhoto('local://photos/../avatar/profile/0_x.png');
  photoUtil.removePhoto('local://avatar/../photos/race/0.jpg');
  photoUtil.removePhoto('local://other/secret.txt');
  photoUtil.removePhoto('local://photos/race/../race/0.jpg');
  const blockedUnlinks = syncUnlinked.slice();
  photoUtil.removePhoto('local://avatar/profile/0_old.png');
  check('removePhoto only deletes files inside media/avatar subdirectories',
    blockedUnlinks.length === 0 && syncUnlinked.length === 1 && syncUnlinked[0] === 'wxfile://usr/avatar/profile/0_old.png',
    JSON.stringify({ blocked: blockedUnlinks, after: syncUnlinked }));
  // 旧版本写入的 photos//… 路径归一化后可以正常删除，不再永久残留；目录/尾斜杠路径不删
  syncUnlinked.length = 0;
  photoUtil.removePhoto('local://photos//race/2.jpg');
  photoUtil.removePhoto('local://photos/race/');
  check('removePhoto normalizes double slashes and skips directory paths',
    syncUnlinked.length === 1 && syncUnlinked[0] === 'wxfile://usr/photos/race/2.jpg',
    JSON.stringify(syncUnlinked));
  delete fakeStorage[storeUtil.KEY];
  wx.getFileSystemManager = baseFsFactory;

  console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
