// 翻页手账纯逻辑测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const flipbook = require('../miniprogram/utils/flipbook.js');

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

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
