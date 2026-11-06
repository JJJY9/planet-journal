// 旅行等级阈值测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { travelerLevel } = require('../miniprogram/utils/level.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

check('0 provinces is level I', travelerLevel(0) === '中国探索者 I');
check('2 provinces stays level I', travelerLevel(2) === '中国探索者 I');
check('3 provinces is level II', travelerLevel(3) === '中国探索者 II');
check('7 provinces stays level II', travelerLevel(7) === '中国探索者 II');
check('8 provinces is level III', travelerLevel(8) === '中国探索者 III');
check('15 provinces stays level III', travelerLevel(15) === '中国探索者 III');
check('16 provinces is level IV', travelerLevel(16) === '中国探索者 IV');
check('25 provinces stays level IV', travelerLevel(25) === '中国探索者 IV');
check('26 provinces is level V', travelerLevel(26) === '中国探索者 V');
check('34 provinces is level V', travelerLevel(34) === '中国探索者 V');
check('invalid value falls back', travelerLevel('x') === '中国探索者 I');

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
