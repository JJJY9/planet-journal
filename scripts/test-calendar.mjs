// 旅行日历纯逻辑测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const calendar = require('../miniprogram/utils/calendar.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const visits = [
  { id: 'a', date: '2025-08-12', place: '京都', photos: ['1', '2'], videos: [] },
  { id: 'b', date: '2024-10-03', place: '巴黎', photos: ['3'] },
  { id: 'c', date: '2024-02-11', place: '悉尼', photos: [] },
  { id: 'd', date: '2023-12-01', place: '北京', photos: [] },
  { id: 'e', date: '2019-06-15', place: '巴塞罗那', photos: [] },
  { id: 'bad', date: 'not-a-date' }
];

check('available years sorted desc', calendar.availableYears(visits).join(',') === '2025,2024,2023,2019');
check('invalid dates ignored in years', calendar.availableYears([{ date: 'bad' }]).length === 0);

const y2024 = calendar.buildYearCalendar(visits, 2024);
check('twelve months', y2024.months.length === 12, y2024.months.length);
check('2024 february has 29 days', calendar.daysInMonth(2024, 2) === 29);
check('2023 february has 28 days', calendar.daysInMonth(2023, 2) === 28);
check('jan 2024 starts on monday', y2024.months[0].weeks[0].days[0].day === 1);
check('sep 2024 starts on sunday', y2024.months[8].weeks[0].days[0].day === 0 && y2024.months[8].weeks[0].days[6].day === 1);
check(
  'every week has seven cells',
  y2024.months.every((month) => month.weeks.every((week) => week.days.length === 7))
);
check(
  'month cells include leap day',
  y2024.months[1].weeks.some((week) => week.days.some((day) => day.day === 29))
);
check('days traveled', y2024.daysTraveled === 2, y2024.daysTraveled);
check('journeys and photos', y2024.journeys === 2 && y2024.photos === 1, JSON.stringify(y2024));
check('max count per day', y2024.maxCount === 1, y2024.maxCount);
check(
  'active day marked',
  y2024.months[9].weeks.some((week) => week.days.some((day) => day.date === '2024-10-03' && day.level === 1))
);
check('month active days', y2024.months[9].activeDays === 1, y2024.months[9].activeDays);
check('month media counts', y2024.months[9].photos === 1 && y2024.months[1].photos === 0 && y2024.months[1].videos === 0, JSON.stringify([y2024.months[9].photos, y2024.months[1].photos]));

const sameDay = calendar.buildYearCalendar([
  { date: '2024-10-03', photos: ['a'] },
  { date: '2024-10-03', photos: ['b', 'c'] }
], 2024);
const oct3 = sameDay.months[9].weeks
  .reduce((all, week) => all.concat(week.days), [])
  .filter((day) => day.date === '2024-10-03')[0];
check('same-day journeys aggregate', sameDay.daysTraveled === 1 && sameDay.journeys === 2 && sameDay.photos === 3);
check('same-day level', oct3.level === 2 && oct3.count === 2, JSON.stringify(oct3));

const empty = calendar.buildYearCalendar([], 2022);
check('empty year safe', empty.months.length === 12 && empty.daysTraveled === 0 && empty.journeys === 0);

const onDate = calendar.visitsOnDate(visits, '2024-10-03');
check('visits on date', onDate.length === 1 && onDate[0].id === 'b');
check('visits on empty date', calendar.visitsOnDate(visits, '2024-10-04').length === 0);
check('visitsOnDate ignores malformed dates',
  calendar.visitsOnDate([{ id: 'bad', date: '2024-10-03xyz' }, { id: 'iso', date: '2024-10-03T10:00:00' }], '2024-10-03').map((v) => v.id).join(',') === 'iso');
check('visitsOnDate rejects malformed target', calendar.visitsOnDate(visits, 'not-a-date').length === 0);

check('malformed dates ignored in years', calendar.availableYears([
  { date: '2025-08-12' },
  { date: '2025x-01-01' },
  { date: '2025-13-01' },
  { date: '2025-02-30' }
]).join(',') === '2025', calendar.availableYears([{ date: '2025-08-12' }, { date: '2025x-01-01' }]).join(','));
check('malformed dates do not inflate calendar totals', calendar.buildYearCalendar([{ date: '2025x-01-01' }, { date: '2025-08-12' }], 2025).journeys === 1);
const dirtyMediaCal = calendar.buildYearCalendar([
  { date: '2025-05-01', photos: { length: 5 }, videos: 'abc' }
], 2025);
check('non-array media counts as zero instead of NaN',
  dirtyMediaCal.photos === 0 && dirtyMediaCal.videos === 0 && dirtyMediaCal.months[4].photos === 0 && Number.isFinite(dirtyMediaCal.months[4].photos),
  JSON.stringify({ photos: dirtyMediaCal.photos, videos: dirtyMediaCal.videos, may: dirtyMediaCal.months[4].photos }));
const dirtyElementCal = calendar.buildYearCalendar([
  { date: '2025-06-02', photos: [null, '', 'a', 7], videos: [{ src: 'v' }, { thumb: 'x' }, null, 'bad'] }
], 2025);
check('dirty media elements ignored in calendar counts',
  dirtyElementCal.photos === 1 && dirtyElementCal.videos === 1 &&
    dirtyElementCal.months[5].photos === 1 && dirtyElementCal.months[5].videos === 1,
  JSON.stringify({ photos: dirtyElementCal.photos, videos: dirtyElementCal.videos, june: dirtyElementCal.months[5] }));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
