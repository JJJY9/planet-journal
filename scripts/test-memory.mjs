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
check('invalid dates ignored', memory.findOnThisDay([{ id: 'bad', date: 'not-a-date' }], now) === null);
check('missing date ignored', memory.findOnThisDay([{ id: 'nodate' }], now) === null);

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
