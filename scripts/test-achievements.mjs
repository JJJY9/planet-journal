// 成就计算测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const achievements = require('../miniprogram/utils/achievements.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const visits = [];
for (let i = 0; i < 10; i++) {
  visits.push({
    id: 'v' + i,
    note: i < 5 ? '旅程备注' : '',
    photoNotes: i < 5 ? { ['/p' + i + '.jpg']: '照片备注' } : {}
  });
}
check('notes count journey and photo notes', achievements.countNotes(visits) === 10, achievements.countNotes(visits));

const badges = achievements.buildBadges(
  { countries: 1, cities: 10, photos: 100, videos: 1 },
  visits
);
check('nine badges', badges.length === 9, badges.length);
check('badge names', badges.map((b) => b.name).join(',') === '初次出发,五省旅人,城市漫游,百城旅人,百张照片,影音手账,十段旅程,手账作者,走遍中国');
check(
  'unlocked by stats',
  badges.filter((b) => b.unlocked).map((b) => b.name).join(',') === '初次出发,城市漫游,百张照片,影音手账,十段旅程,手账作者',
  JSON.stringify(badges.map((b) => b.name + (b.unlocked ? '✓' : '')))
);
check('locked hint', badges.find((b) => b.name === '五省旅人').hint === '1 / 5 省');

const empty = achievements.buildBadges({}, []);
check('empty stats no unlocks', empty.every((b) => !b.unlocked));
check('empty notes', achievements.countNotes([]) === 0);
check('null visit entries are ignored', achievements.countNotes([null, { note: '有备注' }, undefined]) === 1);
check('non-string notes and non-object photoNotes are ignored',
  achievements.countNotes([
    { note: { text: 'x' }, photoNotes: 'abc' },
    { note: 12, photoNotes: ['a'] },
    { note: 'ok', photoNotes: { a: 'x', b: 5, c: '' } }
  ]) === 2,
  String(achievements.countNotes([
    { note: { text: 'x' }, photoNotes: 'abc' },
    { note: 12, photoNotes: ['a'] },
    { note: 'ok', photoNotes: { a: 'x', b: 5, c: '' } }
  ])));

check('whitespace-only notes are not counted', achievements.countNotes([
  { note: '   ', photoNotes: { a: '  ', b: ' \t ', c: '真备注' } },
  { note: '\t' }
]) === 1, String(achievements.countNotes([{ note: '   ', photoNotes: { a: '  ', b: ' \t ', c: '真备注' } }, { note: '\t' }])));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
