// 翻页手账纯逻辑测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const flipbook = require('../miniprogram/utils/flipbook.js');
const theme = require('../miniprogram/utils/flipbooktheme.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

check('date label', flipbook.dateLabel('2025-08-12') === '2025.08.12');
check('date range same day', flipbook.dateRange(['2025-08-12', '2025-08-12']) === '2025.08.12');
check('date range across months', flipbook.dateRange(['2024-10-03', '2025-08-12']) === '2024.10.03 — 2025.08.12');
check('empty date range', flipbook.dateRange([]) === '');

const empty = flipbook.buildPages([], '成都', '');
check('empty book', empty.pages.length === 0 && empty.photoCount === 0);

const photos = [
  { src: 'local://a.jpg', place: '成都', date: '2024-02-11', note: '火锅' },
  { src: 'local://b.jpg', place: '成都', date: '2024-02-12', note: '' }
];
const book = flipbook.buildPages(photos, '成都', flipbook.dateRange(['2024-02-11', '2024-02-12']));
check('book page count', book.pages.length === 4 && book.photoCount === 2, book.pages.length);
check('book cover', book.pages[0].type === 'cover' && book.pages[0].cover === 'local://a.jpg' && book.pages[0].count === 2);
check('book photo pages', book.pages[1].type === 'photo' && book.pages[1].index === 1 && book.pages[1].total === 2 && book.pages[1].note === '火锅');
check('book end page', book.pages[3].type === 'end' && book.pages[3].count === 2);
check('book range', book.dateRange === '2024.02.11 — 2024.02.12', book.dateRange);
const customCover = flipbook.buildPages(photos, '成都', '', 'custom.jpg');
check('explicit cover wins', customCover.pages[0].cover === 'custom.jpg', customCover.pages[0].cover);
const withVideo = flipbook.buildPages([
  { type: 'photo', src: 'p.jpg', place: '成都', date: '2024-02-11' },
  { type: 'video', src: 'v.mp4', thumb: 'v.jpg', durationText: '0:36', place: '成都', date: '2024-02-11' }
], '成都', '2024.02.11');
check('video page built', withVideo.pages.length === 4 && withVideo.pages[2].type === 'video' && withVideo.pages[2].src === 'v.mp4' && withVideo.pages[2].durationText === '0:36', JSON.stringify(withVideo.pages.map((p) => p.type)));
check('video counts', withVideo.photoCount === 1 && withVideo.videoCount === 1, withVideo.photoCount + '/' + withVideo.videoCount);
check('duration format', flipbook.formatDuration(66) === '1:06');
const photoCover = flipbook.buildPages([
  { type: 'video', src: 'v.mp4', thumb: 'v.jpg' },
  { type: 'photo', src: 'p.jpg' }
], '北京', '');
check('cover prefers photo', photoCover.pages[0].cover === 'p.jpg', photoCover.pages[0].cover);
const noThumb = flipbook.buildPages([{ type: 'video', src: 'v.mp4', thumb: '' }], '北京', '');
check('video without thumb kept', noThumb.pages.length === 3 && noThumb.pages[1].type === 'video', JSON.stringify(noThumb.pages.map((p) => p.type)));
check('video-only without thumb has fallback cover', noThumb.pages[0].cover === '');
// 书封与结束页的媒体数量只列实际存在的类别，只有视频时不写成「0 张照片 · 1 段视频」
check('photo-only book media text lists only photos',
  book.mediaText === '2 张照片' && book.pages[0].mediaText === '2 张照片' && book.pages[3].mediaText === '2 张照片',
  book.pages[0].mediaText + '/' + book.pages[3].mediaText);
check('video-only book media text lists only videos',
  noThumb.mediaText === '1 段视频' && noThumb.pages[0].mediaText === '1 段视频' && noThumb.pages[2].mediaText === '1 段视频',
  noThumb.pages[0].mediaText + '/' + noThumb.pages[2].mediaText);
check('mixed book media text lists both kinds',
  withVideo.mediaText === '1 张照片、1 段视频' && withVideo.pages[0].mediaText === '1 张照片、1 段视频',
  withVideo.mediaText);
check('empty book has empty media text', empty.mediaText === '' && empty.pages.length === 0, empty.mediaText);
const thumbBook = flipbook.buildPages([{ type: 'photo', src: 'p.jpg', thumb: 'pt.jpg' }], '北京', '');
check('photo strip uses thumbnail', flipbook.thumbnailList(thumbBook.pages)[1].thumb === 'pt.jpg');
const yearVisits = flipbook.visitsInYear([
  { date: '2024-12-31', photos: ['a'] },
  { date: '2025-01-01', photos: ['b'] },
  { date: '2025-08-12', photos: ['c'] },
  { date: '', photos: ['d'] }
], '2025');
check('year filter keeps matching dates', yearVisits.length === 2 && yearVisits[0].date === '2025-01-01', JSON.stringify(yearVisits));
check('year filter rejects bad year', flipbook.visitsInYear([{ date: '2025-01-01' }], '25').length === 0);
const monthVisits = flipbook.visitsInMonth([
  { date: '2025-07-31' },
  { date: '2025-08-01' },
  { date: '2025-08-31' },
  { date: '2025-09-01' }
], '2025-08');
check('month filter keeps matching dates', monthVisits.length === 2, JSON.stringify(monthVisits));
check('month filter rejects bad month', flipbook.visitsInMonth([{ date: '2025-08-01' }], '2025-8').length === 0);
check('date range ignores invalid dates', flipbook.dateRange(['abcd', '2025-08-12', '202x-01-01']) === '2025.08.12', flipbook.dateRange(['abcd', '2025-08-12', '202x-01-01']));
check('year filter rejects malformed dates', flipbook.visitsInYear([{ date: '2025x-01-01' }, { date: '2025-08-12' }], '2025').length === 1);
check('month filter rejects malformed dates', flipbook.visitsInMonth([{ date: '2025-08-xx' }, { date: '2025-08-12' }], '2025-08').length === 1);
check('theme normalize', theme.normalize('night') === 'night' && theme.normalize('bad') === 'paper');
check('theme cycles', theme.next('paper') === 'kraft' && theme.next('kraft') === 'night' && theme.next('night') === 'paper');
check('theme labels', theme.label('paper') === '米白' && theme.label('kraft') === '牛皮' && theme.label('night') === '夜色');
const thumbs = flipbook.thumbnailList(book.pages);
check('thumbnail strip excludes end page', thumbs.length === 3 && thumbs[0].type === 'cover' && thumbs[2].thumb === 'local://b.jpg', JSON.stringify(thumbs));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
