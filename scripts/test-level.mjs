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

check('0 countries is level I', travelerLevel(0) === '环球探索者 I');
check('4 countries stays level I', travelerLevel(4) === '环球探索者 I');
check('5 countries is level II', travelerLevel(5) === '环球探索者 II');
check('9 countries stays level II', travelerLevel(9) === '环球探索者 II');
check('10 countries is level III', travelerLevel(10) === '环球探索者 III');
check('19 countries stays level III', travelerLevel(19) === '环球探索者 III');
check('20 countries is level IV', travelerLevel(20) === '环球探索者 IV');
check('49 countries stays level IV', travelerLevel(49) === '环球探索者 IV');
check('50 countries is level V', travelerLevel(50) === '环球探索者 V');
check('invalid value falls back', travelerLevel('x') === '环球探索者 I');

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
