// 本地个人资料测试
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

const profile = require('../miniprogram/utils/profile.js');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

let current = profile.getProfile();
check('default profile', current.name === '旅行者' && current.avatar === '' && current.saved === false);
check('default initial', profile.initialOf(current.name) === '旅');

current = profile.saveProfile({ name: '  小 星  ', avatar: 'local://avatar/profile/a.jpg' });
check('name trimmed', current.name === '小 星', current.name);
check('avatar saved', current.avatar === 'local://avatar/profile/a.jpg');
check('saved flag set', current.saved === true && profile.getProfile().saved === true);
check('profile persisted', profile.getProfile().name === '小 星');

current = profile.saveProfile({ name: '', avatar: 42 });
check('empty name falls back', current.name === '旅行者', current.name);
check('invalid avatar cleared', current.avatar === '');

const longName = '一二三四五六七八九十十一十二十三';
current = profile.saveProfile({ name: longName });
check('name truncated to 12', current.name.length === 12, current.name);
check('latin initial', profile.initialOf('alice') === 'A');
check('emoji name preserved', profile.saveProfile({ name: '🌍旅行者' }).name === '🌍旅行者');
check('emoji initial is whole', profile.initialOf('🌍旅行者') === '🌍');
check('dirty non-string name in storage falls back to default',
  profile.saveProfile({ name: { bad: true } }).name === '旅行者' &&
    profile.saveProfile({ name: 42 }).name === '旅行者' &&
    profile.saveProfile({ name: ['a'] }).name === '旅行者',
  profile.saveProfile({ name: { bad: true } }).name);
wx.setStorageSync('pj_profile', { name: { bad: true }, avatar: 'local://avatar/profile/a.jpg' });
check('stored dirty name does not become [object Object]',
  profile.getProfile().name === '旅行者', profile.getProfile().name);

// 异常头像路径（远程地址、旅程照片、包内示例图、目录）按没有头像处理，只有本机存在的 avatar/ 文件才是头像
wx.env = { USER_DATA_PATH: '/userdata' };
wx.getFileSystemManager = () => ({
  accessSync(path) {
    if (path !== '/userdata/avatar/profile/ok.jpg') throw new Error('missing');
  }
});
check('validAvatar accepts only existing local avatar files',
  profile.validAvatar('local://avatar/profile/ok.jpg') === 'local://avatar/profile/ok.jpg' &&
    profile.validAvatar('local://avatar/profile/gone.jpg') === '' &&
    profile.validAvatar('https://example.com/a.png') === '' &&
    profile.validAvatar('/images/seed/bamboo.jpg') === '' &&
    profile.validAvatar('local://photos/visit-x/0.jpg') === '' &&
    profile.validAvatar('local://avatar/profile/') === '' &&
    profile.validAvatar('') === '',
  JSON.stringify(['local://avatar/profile/ok.jpg', 'local://avatar/profile/gone.jpg', 'https://example.com/a.png'].map((p) => profile.validAvatar(p))));

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
