// 精选照片纯逻辑测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const favorites = require('../miniprogram/utils/favorites.js');
const photo = require('../miniprogram/utils/photo.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const visit = {
  id: 'v1',
  photos: ['local://photos/a.jpg', 'local://photos/b.jpg', 'local://photos/c.jpg'],
  favorites: ['local://photos/b.jpg', 'local://photos/gone.jpg', 42, '']
};

check('lists only valid favorite paths', favorites.list(visit).length === 2, JSON.stringify(favorites.list(visit)));
check('detects favorite', favorites.has(visit, 'local://photos/b.jpg'));
check('ignores missing favorite', !favorites.has(visit, 'local://photos/a.jpg'));
check('empty visit is safe', favorites.list(null).length === 0 && favorites.count(null) === 0);

const added = favorites.toggle(visit, 'local://photos/c.jpg');
check('toggle adds favorite', added.length === 3 && added.indexOf('local://photos/c.jpg') >= 0, JSON.stringify(added));
check('toggle does not mutate source', visit.favorites.length === 4 && visit.favorites.indexOf('local://photos/c.jpg') < 0);

const removed = favorites.toggle(visit, 'local://photos/b.jpg');
check('toggle removes existing favorite', removed.indexOf('local://photos/b.jpg') < 0, JSON.stringify(removed));
check('toggle with empty path is a no-op', favorites.toggle(visit, '').length === favorites.list(visit).length);

const pruned = favorites.prune(visit);
check('prune drops missing photo', pruned.length === 1 && pruned[0] === 'local://photos/b.jpg', JSON.stringify(pruned));

check('count sums existing favorites', favorites.count([visit, { photos: ['x'], favorites: ['x'] }]) === 2);
check('pick respects visit order and limit', favorites.pick([visit, { photos: ['x'], favorites: ['x'] }], 2).join(',') === 'local://photos/b.jpg,x');
check('pick dedupes repeated favorites', favorites.pick([visit, visit], 3).length === 1);
check('pick with zero limit is empty', favorites.pick([visit], 0).length === 0);

const ordered = favorites.order(visit);
check(
  'order moves favorites first but keeps relative order',
  ordered.join(',') === 'local://photos/b.jpg,local://photos/a.jpg,local://photos/c.jpg',
  ordered.join(',')
);
const untouched = { photos: ['x', 'y'] };
check('order without favorites keeps photo order', favorites.order(untouched).join(',') === 'x,y');
check('order returns a copy', favorites.order(untouched) !== untouched.photos);
check('order ignores missing favorites', favorites.order({ photos: ['x'], favorites: ['gone', 'x'] }).join(',') === 'x');
check(
  'explicit cover beats favorites',
  favorites.order({ photos: ['a', 'b', 'c'], favorites: ['b'], cover: 'c' }).join(',') === 'c,b,a'
);
check(
  'invalid explicit cover is ignored',
  favorites.order({ photos: ['a', 'b', 'c'], favorites: ['b'], cover: 'gone' }).join(',') === 'b,a,c'
);
check(
  'cover only keeps remaining order',
  favorites.order({ photos: ['a', 'b', 'c'], cover: 'c' }).join(',') === 'c,a,b'
);
const protoVisit = { photos: ['toString', 'constructor', '__proto__'], favorites: ['__proto__', 'toString'] };
check(
  'order keeps paths matching Object prototype keys',
  favorites.order(protoVisit).join(',') === '__proto__,toString,constructor',
  favorites.order(protoVisit).join(',')
);
check(
  'pick keeps favorites matching Object prototype keys',
  favorites.pick([protoVisit], 2).join(',') === '__proto__,toString',
  favorites.pick([protoVisit], 2).join(',')
);
// 恢复备份带来的重复精选路径：取消时一次全部移除，统计与排序只算一次
const dupVisit = { photos: ['a', 'b', 'c'], favorites: ['a', 'a', 'b', 'b'] };
check(
  'toggle removes every duplicate copy',
  favorites.toggle(dupVisit, 'a').join(',') === 'b,b' && !favorites.has({ photos: ['a'], favorites: favorites.toggle(dupVisit, 'a') }, 'a'),
  favorites.toggle(dupVisit, 'a').join(',')
);
check(
  'prune and count dedupe repeated favorites',
  favorites.prune(dupVisit).join(',') === 'a,b' && favorites.count([dupVisit]) === 2,
  favorites.prune(dupVisit).join(',')
);
// 异常存储里 photos 不是数组（对象/字符串）时不能抛错，也不能把字符串按字符当成照片
let badPhotosOk = true;
try {
  const badPhotos = { photos: { a: 1 }, favorites: ['a'] };
  badPhotosOk = favorites.prune(badPhotos).length === 0 && favorites.order(badPhotos).length === 0 &&
    favorites.count([badPhotos]) === 0 && favorites.pick([badPhotos], 5).length === 0;
} catch (e) {
  badPhotosOk = false;
}
check('non-array photos does not crash favorites', badPhotosOk);
const stringPhotos = { photos: 'abc', favorites: ['a'] };
check(
  'string photos is not treated as photo list',
  favorites.order(stringPhotos).length === 0 && favorites.prune(stringPhotos).length === 0,
  favorites.order(stringPhotos).join(',')
);
// 我的页精选数与精选页同口径：本机文件已丢失或解析不出地址的 local:// 照片不计入，重复路径只算一次
const origPathExistsFav = photo.pathExists;
const origResolveFav = photo.resolvePhotoPath;
photo.pathExists = (p) => p !== 'local://photos/missing.jpg';
photo.resolvePhotoPath = (p) => (p.indexOf('local://') === 0 ? '/userdata/' + p.slice(8) : p);
const existingVisit = {
  photos: ['local://photos/a.jpg', 'local://photos/missing.jpg', 'local://photos/a.jpg'],
  favorites: ['local://photos/a.jpg', 'local://photos/a.jpg', 'local://photos/missing.jpg', 'local://photos/not-in-photos.jpg']
};
check(
  'countExisting skips missing local files and repeated favorites',
  favorites.count([existingVisit]) === 2 && favorites.countExisting([existingVisit]) === 1 &&
    favorites.countExisting([null, { photos: { a: 1 }, favorites: ['a'] }]) === 0 &&
    favorites.countExisting(null) === 0,
  String(favorites.countExisting([existingVisit]))
);
check(
  'existing returns only present favorites',
  JSON.stringify(favorites.existing(existingVisit)) === JSON.stringify(['local://photos/a.jpg']) &&
    favorites.existing(null).length === 0 &&
    favorites.existing({ photos: { a: 1 }, favorites: ['a'] }).length === 0,
  JSON.stringify(favorites.existing(existingVisit))
);
photo.pathExists = origPathExistsFav;
photo.resolvePhotoPath = origResolveFav;

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
