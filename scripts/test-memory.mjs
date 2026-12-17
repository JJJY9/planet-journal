// 首页「那年今日」匹配测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const memory = require('../miniprogram/utils/memory.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const now = new Date(2026, 10, 5);

const visits = [
  { id: 'current', date: '2026-11-05', photos: ['a', 'b'] },
  { id: 'paris', date: '2025-11-05', place: '巴黎', photos: [], videos: [] },
  { id: 'kyoto', date: '2024-11-05', place: '京都', photos: ['a', 'b', 'c', 'd', 'e'] },
  { id: 'other-day', date: '2025-11-06', place: '东京', photos: ['a'] }
];

const match = memory.findOnThisDay(visits, now);
check('matches same month and day', match && match.visit.id === 'paris', match && match.visit.id);
check('excludes current year', match && match.visit.id !== 'current');
check('years ago from date', match && match.yearsAgo === 1, match && match.yearsAgo);
check('formatted date', match && match.dateText === '2025.11.05', match && match.dateText);
check('media count', match && match.mediaCount === 0, match && match.mediaCount);

const tie = memory.findOnThisDay([
  { id: 'plain', date: '2024-11-05', photos: [] },
  { id: 'rich', date: '2024-11-05', photos: ['a', 'b'], videos: [{ src: 'v' }] }
], now);
check('same year prefers more media', tie && tie.visit.id === 'rich', tie && tie.visit.id);

check('no matching day', memory.findOnThisDay([{ id: 'x', date: '2025-11-04' }], now) === null);
check('empty list', memory.findOnThisDay([], now) === null);
check('malformed dates ignored', memory.findOnThisDay([{ id: 'bad', date: 'not-a-date' }], now) === null);
check('malformed dates that look like month-day ignored', memory.findOnThisDay([
  { id: 'bad-year', date: '2025x-11-05', photos: [] },
  { id: 'feb30', date: '2024-02-30', photos: [] }
], now) === null);
const isoMatch = memory.findOnThisDay([{ id: 'iso', date: '2024-11-05T08:00:00', photos: [] }], now);
check('ISO datetime still matches on this day', isoMatch && isoMatch.visit.id === 'iso' && isoMatch.dateText === '2024.11.05', isoMatch && isoMatch.dateText);
check('missing date ignored', memory.findOnThisDay([{ id: 'nodate' }], now) === null);
const dirtyMediaMatch = memory.findOnThisDay([
  { id: 'dirty', date: '2025-11-05', photos: 'abc', videos: { length: 2 } }
], now);
check('non-array media counts as zero instead of NaN',
  dirtyMediaMatch && dirtyMediaMatch.mediaCount === 0 && Number.isFinite(dirtyMediaMatch.mediaCount),
  JSON.stringify(dirtyMediaMatch && { media: dirtyMediaMatch.mediaCount }));
const dirtyElementTie = memory.findOnThisDay([
  { id: 'noisy', date: '2024-11-05', photos: [null, '', 5], videos: [{ thumb: 't' }, null, 'bad'] },
  { id: 'real', date: '2024-11-05', photos: ['a'], videos: [] }
], now);
check('dirty media elements do not beat real media in tie-break',
  dirtyElementTie && dirtyElementTie.visit.id === 'real' && dirtyElementTie.mediaCount === 1,
  JSON.stringify(dirtyElementTie && { id: dirtyElementTie.visit.id, media: dirtyElementTie.mediaCount }));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
