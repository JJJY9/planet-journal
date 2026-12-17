// 备份/恢复纯逻辑测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const backup = require('../miniprogram/utils/backup.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const payload = backup.buildBackup([
  {
    id: 'v1',
    countryId: '392',
    countryZh: '日本',
    place: '京都',
    date: '2025-08-12',
    note: '岚山',
    lon: 135.7681,
    lat: 35.0116,
    photos: ['local://photos/v1/a.jpg', 42, ''],
    favorites: ['local://photos/v1/a.jpg', 'local://photos/v1/gone.jpg', 7],
    cover: 'local://photos/v1/a.jpg',
    videos: [
      { src: 'local://videos/v1/a.mp4', thumb: 'local://videos/v1/a.jpg', duration: 8 },
      { thumb: 'local://videos/v1/no-src.jpg' }
    ],
    photoNotes: {
      'local://photos/v1/a.jpg': '竹林',
      'local://photos/v1/gone.jpg': '已经没有这张'
    },
    photoThumbs: {
      'local://photos/v1/a.jpg': 'local://photos/thumbs/v1/a.jpg',
      'local://photos/v1/gone.jpg': 'local://photos/thumbs/v1/gone.jpg'
    },
    createdAt: 1754966400000
  }
], 1760000000000);

check('backup identity', payload.app === 'planet-journal' && payload.version === backup.BACKUP_VERSION);
check('backup timestamp', payload.exportedAt === new Date(1760000000000).toISOString(), payload.exportedAt);
check('invalid photo paths removed', payload.visits[0].photos.length === 1, JSON.stringify(payload.visits[0].photos));
check('favorites kept only for existing photos', payload.visits[0].favorites.length === 1 &&
  payload.visits[0].favorites[0] === 'local://photos/v1/a.jpg', JSON.stringify(payload.visits[0].favorites));
check('cover kept when photo exists', payload.visits[0].cover === 'local://photos/v1/a.jpg', payload.visits[0].cover);
const invalidCover = backup.buildBackup([{ id: 'vc', countryId: '392', place: '京都', photos: ['a.jpg'], cover: 'gone.jpg' }], 0);
check('missing cover dropped', invalidCover.visits[0].cover === '', invalidCover.visits[0].cover);
const attributed = backup.buildBackup([{ id: 'va', countryId: '156', place: '市中区', provinceCode: '32', prefecture: '内江' }], 0);
check('province and prefecture kept', attributed.visits[0].provinceCode === '32' && attributed.visits[0].prefecture === '内江', JSON.stringify(attributed.visits[0]));
check('video without src removed', payload.visits[0].videos.length === 1, JSON.stringify(payload.visits[0].videos));
check('notes kept only for existing photos', payload.visits[0].photoNotes['local://photos/v1/a.jpg'] === '竹林' &&
  !payload.visits[0].photoNotes['local://photos/v1/gone.jpg']);
check('thumbs kept only for existing photos', payload.visits[0].photoThumbs['local://photos/v1/a.jpg'] === 'local://photos/thumbs/v1/a.jpg' &&
  !payload.visits[0].photoThumbs['local://photos/v1/gone.jpg']);

const fromDate = backup.buildBackup([{ id: 'v2', countryId: '250', place: '巴黎', date: '2024-10-03' }], 0);
check('createdAt falls back to date', fromDate.visits[0].createdAt > 0, fromDate.visits[0].createdAt);
const badDateStamp = backup.buildBackup([{ id: 'v3', countryId: '156', place: '杭州', date: '2025-02-30' }], 0);
check('impossible date does not fill createdAt', badDateStamp.visits[0].createdAt === 0, badDateStamp.visits[0].createdAt);
const textDateStamp = backup.buildBackup([{ id: 'v4', countryId: '156', place: '杭州', date: 'abcd' }], 0);
check('malformed date text does not fill createdAt', textDateStamp.visits[0].createdAt === 0, textDateStamp.visits[0].createdAt);

const badJson = backup.parseBackup('not json');
check('invalid json rejected', !badJson.ok && badJson.error);
const wrongApp = backup.parseBackup(JSON.stringify({ app: 'other', visits: [] }));
check('other app rejected', !wrongApp.ok);
const noVisits = backup.parseBackup(JSON.stringify({ app: 'planet-journal' }));
check('missing visits rejected', !noVisits.ok);

const parsed = backup.parseBackup(JSON.stringify(payload));
check('valid backup parsed', parsed.ok && parsed.visits.length === 1 && parsed.invalid === 0, JSON.stringify(parsed));

const dup = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [payload.visits[0], payload.visits[0], { id: 'bad' }]
}));
check('duplicate and invalid rows counted', dup.ok && dup.visits.length === 1 && dup.invalid === 2, JSON.stringify(dup));

const newer = backup.parseBackup(JSON.stringify({ app: 'planet-journal', version: 99, visits: [] }));
check('newer backup flagged', newer.ok && newer.newer === true);

// 原型键照片路径（__proto__）的备注与缩略图不能在备份归一化时丢失
const protoNotesSource = {
  id: 'vp',
  countryId: '156',
  place: '杭州',
  photos: ['__proto__'],
  favorites: ['__proto__'],
  photoNotes: JSON.parse('{"__proto__":"原型备注"}'),
  photoThumbs: JSON.parse('{"__proto__":"local://photos/thumbs/vp.jpg"}')
};
const protoNotesPayload = backup.buildBackup([protoNotesSource], 0);
const protoNotesVisit = protoNotesPayload.visits[0];
check('proto photo notes/thumbs kept in backup',
  Object.prototype.hasOwnProperty.call(protoNotesVisit.photoNotes, '__proto__') &&
    protoNotesVisit.photoNotes['__proto__'] === '原型备注' &&
    protoNotesVisit.photoThumbs['__proto__'] === 'local://photos/thumbs/vp.jpg',
  JSON.stringify(protoNotesVisit.photoNotes) + '|' + JSON.stringify(protoNotesVisit.photoThumbs));
const protoNotesParsed = backup.parseBackup(JSON.stringify(protoNotesPayload));
const protoNotesRestored = protoNotesParsed.visits && protoNotesParsed.visits[0];
check('proto photo notes/thumbs survive backup parse',
  protoNotesParsed.ok && protoNotesRestored &&
    Object.prototype.hasOwnProperty.call(protoNotesRestored.photoNotes, '__proto__') &&
    protoNotesRestored.photoNotes['__proto__'] === '原型备注' &&
    protoNotesRestored.photoThumbs['__proto__'] === 'local://photos/thumbs/vp.jpg',
  JSON.stringify(protoNotesRestored && protoNotesRestored.photoNotes));

const protoBackup = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [
    { id: 'constructor', countryId: '250', place: '原型城甲' },
    { id: 'toString', countryId: '250', place: '原型城乙' },
    { id: '__proto__', countryId: '250', place: '原型城丙' },
    { id: '__proto__', countryId: '250', place: '原型城丙重复' }
  ]
}));
check(
  'prototype-key ids are kept and duplicates still detected',
  protoBackup.ok && protoBackup.visits.length === 3 && protoBackup.invalid === 1,
  JSON.stringify({ len: protoBackup.visits.length, invalid: protoBackup.invalid })
);

const withProfile = backup.buildBackup([], 0, { name: '  小明  ', avatar: 'local://avatar/profile/a.jpg' });
check('profile included in backup', withProfile.profile.name === '小明' && withProfile.profile.avatar === 'local://avatar/profile/a.jpg');
const defaultProfile = backup.buildBackup([], 0, { name: '旅行者', avatar: '', saved: false });
check('untouched default profile omitted', !defaultProfile.profile);
const parsedProfile = backup.parseBackup(JSON.stringify(withProfile));
check('profile parsed', parsedProfile.profile && parsedProfile.profile.name === '小明');
const invalidProfile = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: '', avatar: 42 }
}));
check('invalid profile ignored', invalidProfile.ok && invalidProfile.profile === null);
const dirtyNameProfile = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: { bad: true }, avatar: 'local://avatar/profile/a.jpg' }
}));
check('non-string profile name is ignored instead of becoming [object Object]',
  dirtyNameProfile.ok && dirtyNameProfile.profile && dirtyNameProfile.profile.name === '' &&
    dirtyNameProfile.profile.avatar === 'local://avatar/profile/a.jpg',
  JSON.stringify(dirtyNameProfile.profile));
const blankNameProfile = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [],
  profile: { name: '   ', avatar: 'local://avatar/profile/a.jpg' }
}));
check('whitespace-only profile name is parsed as empty',
  blankNameProfile.ok && blankNameProfile.profile && blankNameProfile.profile.name === '',
  JSON.stringify(blankNameProfile.profile));

const cleaned = backup.stripMissingMedia([
  {
    id: 'v3',
    countryId: '392',
    place: '京都',
    photos: ['local://photos/v3/here.jpg', 'local://photos/v3/gone.jpg'],
    favorites: ['local://photos/v3/here.jpg', 'local://photos/v3/gone.jpg'],
    cover: 'local://photos/v3/gone.jpg',
    videos: [
      { src: 'local://videos/v3/here.mp4', thumb: '' },
      { src: 'local://videos/v3/gone.mp4', thumb: '' }
    ],
    photoNotes: {
      'local://photos/v3/here.jpg': '还在',
      'local://photos/v3/gone.jpg': '不在了'
    },
    photoThumbs: {
      'local://photos/v3/here.jpg': 'local://photos/thumbs/v3/here.jpg',
      'local://photos/v3/gone.jpg': 'local://photos/thumbs/v3/gone.jpg'
    }
  }
], (path) => path.indexOf('here') >= 0);

check('missing photo stripped', cleaned.visits[0].photos.length === 1 && cleaned.missingPhotos === 1, JSON.stringify(cleaned));
check('favorites for missing photo stripped', cleaned.visits[0].favorites.length === 1 &&
  cleaned.visits[0].favorites[0] === 'local://photos/v3/here.jpg', JSON.stringify(cleaned.visits[0].favorites));
check('cover for missing photo cleared', cleaned.visits[0].cover === '', cleaned.visits[0].cover);
check('missing video stripped', cleaned.visits[0].videos.length === 1 && cleaned.missingVideos === 1, JSON.stringify(cleaned));
check('notes for missing photo removed', cleaned.visits[0].photoNotes['local://photos/v3/here.jpg'] === '还在' &&
  !cleaned.visits[0].photoNotes['local://photos/v3/gone.jpg']);
check('thumbs for missing photo removed', cleaned.visits[0].photoThumbs['local://photos/v3/here.jpg'] === 'local://photos/thumbs/v3/here.jpg' &&
  !cleaned.visits[0].photoThumbs['local://photos/v3/gone.jpg']);
check('stripMissingMedia records missing counts per visit',
  cleaned.missingByVisit.v3 && cleaned.missingByVisit.v3.photos === 1 && cleaned.missingByVisit.v3.videos === 1,
  JSON.stringify(cleaned.missingByVisit));
const perVisitCleaned = backup.stripMissingMedia([
  { id: 'pv-a', photos: ['local://photos/pv/gone.jpg'], videos: [] },
  { id: 'pv-b', photos: ['local://photos/pv/here.jpg'], videos: [{ src: 'local://videos/pv/gone.mp4', thumb: '' }] }
], (path) => String(path).indexOf('here') >= 0);
check('per-visit missing counts stay separate between visits',
  perVisitCleaned.missingPhotos === 1 && perVisitCleaned.missingVideos === 1 &&
    perVisitCleaned.missingByVisit['pv-a'].photos === 1 && perVisitCleaned.missingByVisit['pv-a'].videos === 0 &&
    perVisitCleaned.missingByVisit['pv-b'].photos === 0 && perVisitCleaned.missingByVisit['pv-b'].videos === 1,
  JSON.stringify(perVisitCleaned.missingByVisit));

// 异常字段类型：非字符串的 place 视为无效记录；空/纯空白 place 是合法的空地点旅程（导出会 trim 成 ''），恢复时保留。
const dirty = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [
    { id: 'v-num', countryId: '156', place: 123 },
    { id: 'v-blank', countryId: '156', place: '   ' },
    { id: 'v-ok', countryId: '156', place: '杭州', note: 42, date: 20240101, countryZh: { x: 1 }, countryEn: ['Hangzhou'] }
  ]
}));
check('non-string place rejected while blank place kept as empty-place journey',
  dirty.ok && dirty.visits.length === 2 && dirty.invalid === 1 &&
    dirty.visits[0].id === 'v-blank' && dirty.visits[0].place === '',
  JSON.stringify({ len: dirty.visits.length, invalid: dirty.invalid, first: dirty.visits[0] }));
check('non-string optional fields normalized to empty strings',
  dirty.visits[1].note === '' && dirty.visits[1].date === '' && dirty.visits[1].countryZh === '' && dirty.visits[1].countryEn === '',
  JSON.stringify(dirty.visits[1]));
check('valid place kept as string', dirty.visits[1].place === '杭州', dirty.visits[1].place);
const blankRoundTrip = backup.parseBackup(JSON.stringify(backup.buildBackup([
  { id: 'v-empty', countryId: '156', place: '', date: '2025-08-12', photos: [], videos: [] }
])));
check('exported empty-place journey survives backup round-trip',
  blankRoundTrip.ok && blankRoundTrip.visits.length === 1 && blankRoundTrip.invalid === 0 && blankRoundTrip.visits[0].place === '',
  JSON.stringify(blankRoundTrip));
const dirtyExport = backup.buildBackup([{ id: 'v-x', countryId: '156', place: '杭州', note: 99, date: 2024 }], 0);
check('export coerces non-string fields', dirtyExport.visits[0].note === '' && dirtyExport.visits[0].date === '', JSON.stringify(dirtyExport.visits[0]));

// 照片路径本身是原型键时，恢复时当作无效路径剔除，也不把 Object 原型上的属性当作备注/缩略图。
const protoClean = backup.stripMissingMedia([{
  id: 'vp',
  countryId: '156',
  place: '杭州',
  photos: ['constructor', '__proto__', 'local://photos/vp/ok.jpg'],
  favorites: ['constructor', '__proto__', 'local://photos/vp/ok.jpg'],
  photoNotes: {},
  photoThumbs: {}
}], () => true);
check('prototype-key photo paths dropped on restore without inherited notes',
  JSON.stringify(protoClean.visits[0].photos) === JSON.stringify(['local://photos/vp/ok.jpg']) &&
  JSON.stringify(protoClean.visits[0].favorites) === JSON.stringify(['local://photos/vp/ok.jpg']) &&
  protoClean.missingPhotos === 2 &&
  Object.keys(protoClean.visits[0].photoNotes).length === 0 &&
  Object.keys(protoClean.visits[0].photoThumbs).length === 0,
  JSON.stringify(protoClean));

// 昵称截断按字符而不是 UTF-16 码元，不能把 emoji 截成半个代理对
const emojiName = 'a' + '😀'.repeat(6);
const emojiBackup = backup.buildBackup([], 0, { name: emojiName, avatar: '' });
check('profile name keeps emoji intact in backup',
  emojiBackup.profile && emojiBackup.profile.name === emojiName,
  JSON.stringify(emojiBackup.profile && emojiBackup.profile.name));
const longEmojiBackup = backup.buildBackup([], 0, { name: '😀'.repeat(14), avatar: '' });
check('profile name truncates to 12 characters without splitting pairs',
  longEmojiBackup.profile && Array.from(longEmojiBackup.profile.name).length === 12 &&
  !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(longEmojiBackup.profile.name),
  JSON.stringify(longEmojiBackup.profile && longEmojiBackup.profile.name));

// 恢复备份时用真实的 pathExists 校验媒体路径：远程图片地址、临时路径、原型键不再是「本机媒体」，
// 视频封面也同样校验，避免恢复后在页面里加载远程资源
global.wx = {
  env: { USER_DATA_PATH: 'wxfile://usr' },
  getFileSystemManager: () => ({
    accessSync(path) {
      if (path.indexOf('here') < 0) throw new Error('no such file');
    }
  })
};
const photoUtil = require('../miniprogram/utils/photo.js');
const remoteCleaned = backup.stripMissingMedia([
  {
    id: 'vr',
    countryId: '156',
    place: '杭州',
    photos: ['https://example.com/remote.jpg', 'http://tmp/tmp.jpg', 'constructor', '/images/seed/coast.jpg', 'local://photos/vr/here.jpg'],
    favorites: ['https://example.com/remote.jpg', '/images/seed/coast.jpg'],
    cover: 'https://example.com/remote.jpg',
    photoNotes: { '/images/seed/coast.jpg': '西湖' },
    photoThumbs: {
      '/images/seed/coast.jpg': 'https://example.com/thumb.jpg',
      'local://photos/vr/here.jpg': 'local://photos/thumbs/vr/here_thumb.jpg'
    },
    videos: [
      { src: 'https://example.com/clip.mp4', thumb: '/images/seed/leaf.jpg' },
      { src: 'local://videos/vr/here.mp4', thumb: 'https://example.com/clip.jpg', duration: 5, size: 100 }
    ]
  }
], photoUtil.pathExists);
const remoteVisit = remoteCleaned.visits[0];
check(
  'remote, temp and prototype photo paths dropped on restore',
  JSON.stringify(remoteVisit.photos) === JSON.stringify(['/images/seed/coast.jpg', 'local://photos/vr/here.jpg']) &&
    remoteCleaned.missingPhotos === 3,
  JSON.stringify({ photos: remoteVisit.photos, missing: remoteCleaned.missingPhotos })
);
check(
  'remote cover and favorites dropped on restore',
  remoteVisit.cover === '' &&
    JSON.stringify(remoteVisit.favorites) === JSON.stringify(['/images/seed/coast.jpg']),
  JSON.stringify({ cover: remoteVisit.cover, favorites: remoteVisit.favorites })
);
check(
  'remote photo thumbnail dropped while local thumbnail kept',
  !Object.prototype.hasOwnProperty.call(remoteVisit.photoThumbs, '/images/seed/coast.jpg') &&
    remoteVisit.photoThumbs['local://photos/vr/here.jpg'] === 'local://photos/thumbs/vr/here_thumb.jpg' &&
    remoteVisit.photoNotes['/images/seed/coast.jpg'] === '西湖',
  JSON.stringify(remoteVisit.photoThumbs)
);
check(
  'remote video dropped and remote video thumb cleared',
  remoteCleaned.missingVideos === 1 &&
    remoteVisit.videos.length === 1 &&
    remoteVisit.videos[0].src === 'local://videos/vr/here.mp4' &&
    remoteVisit.videos[0].thumb === '' &&
    remoteVisit.videos[0].duration === 5,
  JSON.stringify({ missing: remoteCleaned.missingVideos, videos: remoteVisit.videos })
);
// 早于「精选」功能的旧备份没有 favorites 字段：归一化与剔除缺失媒体后都保持缺省，
// 不凭空补出空数组，避免未改动的旧世界版示例被当成「清空过精选」改动
const oldParsed = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [{ id: 'seed-jp-kyoto', countryId: '392', place: '京都', date: '2025-08-12', photos: ['/images/seed/bamboo.jpg'] }]
}));
const oldCleaned = backup.stripMissingMedia(oldParsed.visits, photoUtil.pathExists);
check(
  'old backup without favorites keeps the field absent',
  oldParsed.ok && oldParsed.visits.length === 1 &&
    !Object.prototype.hasOwnProperty.call(oldParsed.visits[0], 'favorites') &&
    !Object.prototype.hasOwnProperty.call(oldCleaned.visits[0], 'favorites'),
  JSON.stringify({ parsed: oldParsed.visits[0].favorites, cleaned: oldCleaned.visits[0].favorites })
);
const clearedFavParsed = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [{ id: 'seed-jp-kyoto', countryId: '392', place: '京都', date: '2025-08-12', photos: ['/images/seed/bamboo.jpg'], favorites: [] }]
}));
check(
  'explicitly cleared favorites stays an empty array',
  Object.prototype.hasOwnProperty.call(clearedFavParsed.visits[0], 'favorites') &&
    Array.isArray(clearedFavParsed.visits[0].favorites) && clearedFavParsed.visits[0].favorites.length === 0,
  JSON.stringify(clearedFavParsed.visits[0].favorites)
);
// 备份里地名带首尾空白：导入时统一去掉，书架建书与翻页手账按同一地名匹配
const spacedPlaceParsed = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [{ id: 'spaced', countryId: '392', place: ' 京都 ', date: '2025-08-12' }]
}));
check(
  'parsed backup trims surrounding whitespace in place',
  spacedPlaceParsed.ok && spacedPlaceParsed.visits.length === 1 && spacedPlaceParsed.visits[0].place === '京都',
  JSON.stringify(spacedPlaceParsed.visits && spacedPlaceParsed.visits[0] && spacedPlaceParsed.visits[0].place)
);

// —— 恢复备份：媒体路径限定在本机媒体目录、头像限定在 avatar/ 目录、重复路径去重、BOM 兼容 ——
const scopedCleaned = backup.stripMissingMedia([{
  id: 'scope',
  countryId: '156',
  place: '杭州',
  photos: [
    'local://avatar/profile/here.jpg',
    'local://photos/../avatar/profile/here.jpg',
    'local://photos/vr/here.jpg',
    'local://photos/vr/here.jpg'
  ],
  favorites: ['local://photos/vr/here.jpg', 'local://photos/vr/here.jpg'],
  videos: [
    { src: 'local://avatar/profile/here.mp4' },
    { src: 'local://videos/vr/here.mp4', thumb: 'local://photos/../here.jpg' }
  ]
}], photoUtil.pathExists);
const scopedVisit = scopedCleaned.visits[0];
check(
  'restore keeps only local photo/video paths inside photos/ or videos/ without traversal',
  JSON.stringify(scopedVisit.photos) === JSON.stringify(['local://photos/vr/here.jpg']) &&
    scopedCleaned.missingPhotos === 2 &&
    scopedVisit.videos.length === 1 && scopedVisit.videos[0].src === 'local://videos/vr/here.mp4' &&
    scopedVisit.videos[0].thumb === '' && scopedCleaned.missingVideos === 1,
  JSON.stringify({ photos: scopedVisit.photos, videos: scopedVisit.videos, missingPhotos: scopedCleaned.missingPhotos })
);
check(
  'restore dedupes duplicate favorite paths',
  JSON.stringify(scopedVisit.favorites) === JSON.stringify(['local://photos/vr/here.jpg']),
  JSON.stringify(scopedVisit.favorites)
);
check(
  'avatar restore only accepts local://avatar/ paths',
  backup.isAvatarPath('local://avatar/profile/here.jpg') &&
    !backup.isAvatarPath('local://photos/vr/here.jpg') &&
    !backup.isAvatarPath('local://avatar/../photos/vr/here.jpg') &&
    !backup.isAvatarPath('https://example.com/a.png') &&
    !backup.isAvatarPath('local://avatar/') &&
    !backup.isAvatarPath('__proto__'),
  JSON.stringify({ good: backup.isAvatarPath('local://avatar/profile/here.jpg'), bad: backup.isAvatarPath('local://photos/vr/here.jpg') })
);
const dupParsed = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [{
    id: 'dup',
    countryId: '156',
    place: '杭州',
    photos: ['/images/seed/here.jpg', '/images/seed/here.jpg', 'local://photos/vr/here.jpg'],
    favorites: ['/images/seed/here.jpg', '/images/seed/here.jpg']
  }]
}));
check(
  'parsed backup dedupes duplicate photo and favorite paths',
  dupParsed.ok && JSON.stringify(dupParsed.visits[0].photos) === JSON.stringify(['/images/seed/here.jpg', 'local://photos/vr/here.jpg']) &&
    JSON.stringify(dupParsed.visits[0].favorites) === JSON.stringify(['/images/seed/here.jpg']),
  JSON.stringify({ photos: dupParsed.visits[0].photos, favorites: dupParsed.visits[0].favorites })
);
const bomParsed = backup.parseBackup('﻿' + JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [{ id: 'bom', countryId: '156', place: '杭州', date: '2025-08-12' }]
}));
check(
  'parseBackup accepts JSON saved with UTF-8 BOM',
  bomParsed.ok && bomParsed.visits.length === 1 && bomParsed.visits[0].id === 'bom',
  JSON.stringify(bomParsed.error || bomParsed.visits.length)
);
// —— 异常存储里 id 是数字 0：导出备份保留 '0'，恢复导入不把它当无效旅程丢弃 ——
const zeroBuild = backup.buildBackup([{ id: 0, countryId: '156', place: '苏州', note: '零号', photos: [], videos: [], createdAt: 1 }], 0);
check(
  'buildBackup keeps numeric id 0 as string',
  zeroBuild.visits.length === 1 && zeroBuild.visits[0].id === '0' && zeroBuild.visits[0].note === '零号',
  JSON.stringify(zeroBuild.visits[0] && zeroBuild.visits[0].id)
);
const zeroParsed = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [
    { id: 0, countryId: '156', place: '苏州', photos: [] },
    { id: '   ', countryId: '156', place: '杭州' },
    { countryId: '156', place: '北京' }
  ]
}));
check(
  'parseBackup accepts raw numeric id 0 and rejects blank or missing ids',
  zeroParsed.ok && zeroParsed.visits.length === 1 && zeroParsed.visits[0].id === '0' && zeroParsed.invalid === 2,
  JSON.stringify({ ok: zeroParsed.ok, ids: zeroParsed.visits.map((v) => v.id), invalid: zeroParsed.invalid })
);

// —— 缺失国家编码的旧旅程按国内 156 口径导出/恢复，不再被当成无效记录丢弃 ——
const noCountryBuild = backup.buildBackup([
  { id: 'legacy-1', place: '杭州', date: '2025-08-01', photos: [] },
  { id: 'legacy-2', countryId: '', place: '苏州' },
  { id: 'legacy-3', countryId: [], place: '南京' },
  { id: 'legacy-4', countryId: {}, place: '成都' },
  { id: 'legacy-5', countryId: 392, place: '京都' }
], 0);
check(
  'buildBackup normalizes missing or dirty countryId to domestic 156',
  noCountryBuild.visits.map((v) => v.countryId).join(',') === '156,156,156,156,392',
  JSON.stringify(noCountryBuild.visits.map((v) => v.countryId))
);
const noCountryParsed = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: noCountryBuild.visits
}));
check(
  'parseBackup keeps journeys without countryId as domestic instead of dropping them',
  noCountryParsed.ok && noCountryParsed.visits.length === 5 && noCountryParsed.invalid === 0 &&
    noCountryParsed.visits[0].id === 'legacy-1' && noCountryParsed.visits[0].countryId === '156' &&
    noCountryParsed.visits[4].countryId === '392',
  JSON.stringify({ len: noCountryParsed.visits.length, invalid: noCountryParsed.invalid, ids: noCountryParsed.visits.map((v) => v.id + ':' + v.countryId) })
);
const dirtyCountryRaw = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [{
    id: 'dirty-c',
    countryId: { bad: true },
    countryZh: '中国',
    place: '杭州',
    photos: ['local://photos/dc/ok.jpg'],
    photoNotes: { 'local://photos/dc/ok.jpg': '备注' }
  }]
}));
check(
  'parseBackup keeps journey with object countryId as domestic 156',
  dirtyCountryRaw.ok && dirtyCountryRaw.visits.length === 1 && dirtyCountryRaw.invalid === 0 &&
    dirtyCountryRaw.visits[0].countryId === '156' && dirtyCountryRaw.visits[0].place === '杭州' &&
    dirtyCountryRaw.visits[0].photoNotes['local://photos/dc/ok.jpg'] === '备注',
  JSON.stringify(dirtyCountryRaw.visits)
);
// —— 异常国家/省份编码：数值 0、NaN、'0' 按国内 156；数值省份编码转成字符串保留 ——
const zeroCountryBuild = backup.buildBackup([
  { id: 'zc-0', countryId: 0, countryZh: '中国', place: '杭州', provinceCode: 33, date: '2025-05-01', photos: ['local://photos/z.jpg'] },
  { id: 'zc-nan', countryId: NaN, place: '苏州', date: '2025-05-02', photos: [] },
  { id: 'zc-str', countryId: '0', place: '南京', date: '2025-05-03', photos: [] }
], 0);
check(
  'buildBackup maps numeric 0/NaN and string 0 countryId to 156 and keeps numeric provinceCode',
  zeroCountryBuild.visits.map((v) => v.countryId).join(',') === '156,156,156' &&
    zeroCountryBuild.visits[0].provinceCode === '33' && zeroCountryBuild.visits[1].provinceCode === '',
  JSON.stringify(zeroCountryBuild.visits.map((v) => [v.id, v.countryId, v.provinceCode]))
);
const zeroCountryRestored = backup.parseBackup(JSON.stringify({
  app: 'planet-journal',
  version: 1,
  visits: [
    { id: 'zr-num', countryId: 0, place: '杭州', date: '2025-05-01' },
    { id: 'zr-str', countryId: '0', place: '苏州', date: '2025-05-02' },
    { id: 'zr-nan', countryId: null, place: '南京', provinceCode: 0, date: '2025-05-03' },
    { id: 'zr-prov', countryId: '156', place: '某某镇', provinceCode: 33, date: '2025-05-04' }
  ]
}));
check(
  'parseBackup treats numeric 0/string 0 countryId as domestic 156 and keeps numeric provinceCode',
  zeroCountryRestored.ok && zeroCountryRestored.visits.length === 4 &&
    zeroCountryRestored.visits.map((v) => v.countryId).join(',') === '156,156,156,156' &&
    zeroCountryRestored.visits[2].provinceCode === '' && zeroCountryRestored.visits[3].provinceCode === '33',
  JSON.stringify(zeroCountryRestored.visits.map((v) => [v.id, v.countryId, v.provinceCode]))
);
// —— 字符串坐标保留、脏坐标归 null；重复视频去重；目录/尾斜杠媒体路径拒绝；头像路径拒绝双斜杠与目录 ——
const coordsBackup = backup.buildBackup([
  { id: 'cv-1', countryId: '156', place: '杭州', date: '2025-05-01', lon: '116.4', lat: ' 39.9 ', photos: [], videos: [] },
  { id: 'cv-2', countryId: '156', place: '苏州', date: '2025-05-02', lon: '  ', lat: [], photos: [], videos: [] },
  { id: 'cv-3', countryId: '156', place: '南京', date: '2025-05-03', lon: true, lat: { a: 1 }, photos: [], videos: [] }
], 0);
check(
  'buildBackup keeps finite numeric string coords and drops blank/array/boolean coords',
  coordsBackup.visits[0].lon === 116.4 && coordsBackup.visits[0].lat === 39.9 &&
    coordsBackup.visits[1].lon === null && coordsBackup.visits[1].lat === null &&
    coordsBackup.visits[2].lon === null && coordsBackup.visits[2].lat === null,
  JSON.stringify(coordsBackup.visits.map((v) => [v.id, v.lon, v.lat]))
);
const dupVideoBackup = backup.buildBackup([
  { id: 'dv-1', countryId: '156', place: '杭州', date: '2025-05-01', photos: [],
    videos: [{ src: 'local://videos/dv/v.mp4', thumb: 'local://videos/dv/t1.jpg' }, { src: 'local://videos/dv/v.mp4', thumb: 'local://videos/dv/t2.jpg' }] }
], 0);
check(
  'buildBackup deduplicates repeated video src within a visit',
  dupVideoBackup.visits[0].videos.length === 1 && dupVideoBackup.visits[0].videos[0].thumb === 'local://videos/dv/t1.jpg',
  JSON.stringify(dupVideoBackup.visits[0].videos)
);
const dupVideoStrip = backup.stripMissingMedia([
  { id: 'dv-2', countryId: '156', place: '杭州', date: '2025-05-01', photos: [],
    videos: [{ src: 'local://videos/dv/v.mp4' }, { src: 'local://videos/dv/v.mp4' }] }
], () => true);
check(
  'stripMissingMedia deduplicates repeated video src without counting as missing',
  dupVideoStrip.visits[0].videos.length === 1 && dupVideoStrip.missingVideos === 0,
  JSON.stringify({ videos: dupVideoStrip.visits[0].videos.length, missing: dupVideoStrip.missingVideos })
);
check(
  'backup path validation rejects directory and trailing-slash media paths',
  backup.restorablePath('local://photos/a.jpg', () => true) === true &&
    backup.restorablePath('local://videos/a/v.mp4', () => true) === true &&
    backup.restorablePath('local://photos/', () => true) === false &&
    backup.restorablePath('local://photos/a/', () => true) === false &&
    backup.restorablePath('local://videos/', () => true) === false,
  JSON.stringify(['local://photos/', 'local://photos/a/', 'local://videos/'].map((p) => backup.restorablePath(p, () => true)))
);
check(
  'avatar path validation rejects double slashes and directory paths',
  backup.isAvatarPath('local://avatar/profile/old.jpg') === true &&
    backup.isAvatarPath('local://avatar//x.jpg') === false &&
    backup.isAvatarPath('local://avatar/profile/') === false &&
    backup.isAvatarPath('local://avatar/profile') === false,
  JSON.stringify(['local://avatar//x.jpg', 'local://avatar/profile/', 'local://avatar/profile'].map((p) => backup.isAvatarPath(p)))
);
// 旧示例迁移转换来的旅程带着原示例 id：备份往返保留该字段，恢复旧世界版备份时才不会重复恢复
const convertedPayload = backup.buildBackup([
  { id: 'visit-conv-1', countryId: '156', place: '北京', date: '2024-01-01', photos: [], convertedFromSeed: true, convertedFromId: ' seed-cn-beijing ' },
  { id: 'visit-conv-2', countryId: '156', place: '杭州', date: '2024-01-02', photos: [], convertedFromId: { bad: 1 } }
], 0);
const convertedRoundTrip = backup.parseBackup(JSON.stringify(convertedPayload));
check(
  'backup round-trip keeps string convertedFromId and drops dirty values',
  convertedRoundTrip.ok && convertedRoundTrip.visits.length === 2 &&
    convertedRoundTrip.visits.find((v) => v.id === 'visit-conv-1').convertedFromId === 'seed-cn-beijing' &&
    !Object.prototype.hasOwnProperty.call(convertedRoundTrip.visits.find((v) => v.id === 'visit-conv-2'), 'convertedFromId'),
  JSON.stringify(convertedRoundTrip.visits.map((v) => [v.id, v.convertedFromId]))
);
delete global.wx;

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
