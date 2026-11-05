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
let sdkVersion = '3.17.6';
global.wx = {
  env: { USER_DATA_PATH: 'wxfile://usr' },
  getSystemInfoSync: () => ({ SDKVersion: sdkVersion }),
  getFileSystemManager: () => ({
    mkdirSync() {},
    copyFile(opts) {
      fakeFiles[opts.destPath] = opts.srcPath;
      if (opts.success) opts.success({});
    },
    saveFile(opts) {
      if (opts.fail) opts.fail(new Error('not supported'));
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

(async () => {
  const rel = await photoUtil.savePhoto('http://tmp/photo.jpg', '392-123', 0);
  check('saved path uses local marker', /^local:\/\/photos\/392-123\/0_[a-z0-9]+\.jpg$/.test(rel), rel);
  check(
    'photo copied into persistent user dir',
    Object.keys(fakeFiles).some((p) => p.indexOf('wxfile://usr/photos/392-123/') === 0),
    Object.keys(fakeFiles).join(',')
  );
  photoUtil.removePhoto(rel);
  check('remove local photo does not throw', true);

  const video = await photoUtil.saveVideo('http://tmp/clip.mp4', 'http://tmp/clip.jpg', '392-123', 0);
  check('saved video uses local marker', /^local:\/\/videos\/392-123\/0_[a-z0-9]+\.mp4$/.test(video.src), video.src);
  check('saved video thumb uses local marker', /^local:\/\/videos\/392-123\/0_thumb_[a-z0-9]+\.jpg$/.test(video.thumb), video.thumb);
  photoUtil.removeVideo(video);
  check('remove local video does not throw', true);

  const albumTemp = await photoUtil.prepareForAlbum('/images/seed/coast.jpg', 'image');
  check('package photo copied for album export', albumTemp.temp && albumTemp.path.indexOf('wxfile://usr/album-tmp/') === 0, albumTemp.path);
  photoUtil.cleanupAlbumFile(albumTemp);
  const albumLocal = await photoUtil.prepareForAlbum('local://photos/392-123/0.jpg', 'image');
  check('user photo used directly for album export', albumLocal.temp === false && albumLocal.path === 'wxfile://usr/photos/392-123/0.jpg');

  console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
