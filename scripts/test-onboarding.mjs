// 首次引导与权限预说明状态测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const storage = {};
global.wx = {
  getStorageSync(key) {
    return storage[key] === undefined ? '' : storage[key];
  },
  setStorageSync(key, value) {
    storage[key] = value;
  }
};

const onboarding = require('../miniprogram/utils/onboarding.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

check('welcome not seen by default', onboarding.hasWelcomed() === false);
check('media primer not done by default', onboarding.hasMediaPrimer() === false);
onboarding.markWelcomed();
check('welcome marked', onboarding.hasWelcomed() === true && storage[onboarding.WELCOME_KEY] === true);
onboarding.markMediaPrimer();
check('media primer marked', onboarding.hasMediaPrimer() === true && storage[onboarding.MEDIA_PRIMER_KEY] === true);

global.wx.getStorageSync = () => {
  throw new Error('storage unavailable');
};
check('unavailable storage falls back to false', onboarding.hasWelcomed() === false && onboarding.hasMediaPrimer() === false);
global.wx.setStorageSync = () => {
  throw new Error('quota');
};
onboarding.markWelcomed();
onboarding.markMediaPrimer();
check('failed writes do not throw', true);
check('welcome and media primer stay seen for this session when write fails',
  onboarding.hasWelcomed() === true && onboarding.hasMediaPrimer() === true,
  JSON.stringify({ welcomed: onboarding.hasWelcomed(), media: onboarding.hasMediaPrimer() }));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
