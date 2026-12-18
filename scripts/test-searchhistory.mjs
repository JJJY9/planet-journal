// 最近搜索纯逻辑测试：去重置顶、上限、空白归一、脏存储容错
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const storage = {};
let writeFails = false;
globalThis.wx = {
  getStorageSync(key) {
    if (storage[key] === undefined) return '';
    return JSON.parse(JSON.stringify(storage[key]));
  },
  setStorageSync(key, value) {
    if (writeFails) throw new Error('quota');
    storage[key] = JSON.parse(JSON.stringify(value));
  },
  removeStorageSync(key) {
    delete storage[key];
  }
};

const history = require('../miniprogram/utils/searchhistory.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

check('empty storage returns empty history', Array.isArray(history.all()) && history.all().length === 0);

history.add('杭州');
history.add('西湖 日落');
check('add keeps newest first', JSON.stringify(history.all()) === JSON.stringify(['西湖 日落', '杭州']), JSON.stringify(history.all()));
history.add('杭州');
check('repeat search moves to front without duplicate', JSON.stringify(history.all()) === JSON.stringify(['杭州', '西湖 日落']), JSON.stringify(history.all()));

history.add('  苏州   园林  ');
check('whitespace is trimmed and collapsed', JSON.stringify(history.all()[0]) === JSON.stringify('苏州 园林'), JSON.stringify(history.all()));
check('blank or non-string input is ignored',
  JSON.stringify(history.add('   ')) === JSON.stringify(history.all()) &&
    history.add(null).length === 3 && history.add(123).length === 3,
  JSON.stringify(history.all()));

for (let i = 0; i < 12; i++) history.add('关键词' + i);
const capped = history.all();
check('history is capped at newest 8 entries', capped.length === 8 && capped[0] === '关键词11' && capped[7] === '关键词4', JSON.stringify(capped));

history.clear();
check('clear removes stored history', history.all().length === 0 && storage[history.KEY] === undefined);

const longText = '长'.repeat(80);
history.add(longText);
check('overlong query is truncated by characters', Array.from(history.all()[0]).length === history.MAX_LENGTH);

storage[history.KEY] = 'not-an-array';
check('dirty non-array storage falls back to empty', history.all().length === 0);
storage[history.KEY] = ['', '  杭州 ', 42, '杭州', { bad: 1 }, '西湖'];
check('dirty entries are filtered and deduped on read', JSON.stringify(history.all()) === JSON.stringify(['杭州', '西湖']), JSON.stringify(history.all()));

writeFails = true;
const before = history.all();
const after = history.add('写入失败');
check('returns next order even when storage write fails',
  after[0] === '写入失败' && after.length === before.length + 1 && JSON.stringify(history.all()) === JSON.stringify(before),
  JSON.stringify({ after: after, stored: history.all() }));
writeFails = false;

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
