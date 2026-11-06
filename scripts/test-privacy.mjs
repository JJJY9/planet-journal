// 隐私授权辅助逻辑测试
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

const calls = {};
global.getCurrentPages = () => [{ route: 'pages/add/index' }];
global.wx = {
  showModal(opts) {
    calls.modal = opts;
  },
  openPrivacyContract(opts) {
    calls.contract = opts;
  },
  navigateTo(opts) {
    calls.navigate = opts;
  },
  showToast(opts) {
    calls.toast = opts;
  }
};

const privacy = require('../miniprogram/utils/privacy.js');

check('action text for chooseMedia', privacy.actionFor('chooseMedia') === '选择照片或视频');
check('action text for save image', privacy.actionFor('saveImageToPhotosAlbum') === '把图片保存到相册');
check('action text for save video', privacy.actionFor('saveVideoToPhotosAlbum') === '把视频保存到相册');
check('action text for chooseMessageFile', privacy.actionFor('chooseMessageFile') === '选择备份文件');
check('action text for chooseAvatar', privacy.actionFor('button.chooseAvatar') === '选择头像');
check('action text fallback', privacy.actionFor('somethingElse') === '使用相册和媒体');

check('description for chooseMedia', privacy.descriptionFor('chooseMedia').indexOf('照片和视频只保存在本机') >= 0);
check('description for saveImage', privacy.descriptionFor('saveImageToPhotosAlbum').indexOf('写入手机相册') >= 0);
check('description for chooseMessageFile', privacy.descriptionFor('chooseMessageFile').indexOf('备份文件') >= 0);
check('description for chooseAvatar', privacy.descriptionFor('button.chooseAvatar').indexOf('头像') >= 0);
check('description fallback', privacy.descriptionFor('unknown').indexOf('不会上传云端') >= 0);
check('description for nickname', privacy.descriptionFor('input.nickname').indexOf('昵称') >= 0);
check('description for clipboard', privacy.descriptionFor('setClipboardData').indexOf('剪贴板') >= 0);
check('contract title strips book quotes', privacy.contractTitle('《用户隐私保护指引》') === '用户隐私保护指引');
check('contract title fallback', privacy.contractTitle('') === '用户隐私保护指引');

wx.onNeedPrivacyAuthorization = () => {};
wx.getAppBaseInfo = () => ({ SDKVersion: '3.17.6' });
check('custom gate supported on 3.x', privacy.customGateSupported() === true);
wx.getAppBaseInfo = () => ({ SDKVersion: '2.32.3' });
check('custom gate disabled on 2.32.3', privacy.customGateSupported() === false);
wx.getAppBaseInfo = () => ({ SDKVersion: '2.33.0' });
check('custom gate enabled on 2.33.0', privacy.customGateSupported() === true);
delete wx.onNeedPrivacyAuthorization;
check('custom gate disabled without api', privacy.customGateSupported() === false);

check('privacy message detected', privacy.isPrivacyDenied({ errMsg: 'chooseMedia:fail privacy permission is not authorized', errno: 104 }));
check('privacy errno 104 detected', privacy.isPrivacyDenied({ errno: 104 }));
check('privacy errno 103 detected', privacy.isPrivacyDenied({ errno: 103 }));
check('privacy errno 112 is missing declaration', privacy.isPrivacyMissing({ errno: 112 }) && !privacy.isPrivacyDenied({ errno: 112 }));
check('missing declaration message detected', privacy.isPrivacyMissing({ errMsg: 'api scope is not declared in the privacy agreement' }));
check('banned app privacy api detected', privacy.isPrivacyMissing({ errMsg: 'appid privacy api banned' }));
check('chinese privacy message detected', privacy.isPrivacyDenied({ errMsg: '用户未同意隐私保护指引' }));
check('normal auth deny is not privacy', !privacy.isPrivacyDenied({ errMsg: 'saveImageToPhotosAlbum:fail auth deny' }));
check('cancel is not privacy', !privacy.isPrivacyDenied({ errMsg: 'chooseMedia:fail cancel' }));
check('empty error is not privacy', !privacy.isPrivacyDenied(null));

check('explain handles privacy error', privacy.explain({ errno: 104 }) === true);
check('explain modal title', calls.modal && calls.modal.title === '需要同意隐私保护');
check('explain handles missing declaration', privacy.explain({ errno: 112 }) === true);
check('missing declaration modal title', calls.modal && calls.modal.title === '功能暂不可用');
check('explain does not touch modal for cancel', (() => {
  calls.modal = null;
  return privacy.explain({ errMsg: 'chooseMedia:fail cancel' }) === false && calls.modal === null;
})());

delete wx.requirePrivacyAuthorize;
calls.modal = null;
check('ensureAuthorized without api resolves true', (await privacy.ensureAuthorized()) === true);
wx.requirePrivacyAuthorize = (opts) => {
  if (opts.success) opts.success({});
};
check('ensureAuthorized success resolves true', (await privacy.ensureAuthorized()) === true);
wx.requirePrivacyAuthorize = (opts) => {
  if (opts.fail) opts.fail({ errMsg: 'privacy permission is not authorized', errno: 104 });
};
calls.modal = null;
check('ensureAuthorized denial resolves false', (await privacy.ensureAuthorized()) === false);
check('ensureAuthorized denial explains', calls.modal && calls.modal.title === '需要同意隐私保护');
wx.requirePrivacyAuthorize = (opts) => {
  if (opts.fail) opts.fail({ errno: 112 });
};
calls.modal = null;
check('ensureAuthorized missing declaration resolves false', (await privacy.ensureAuthorized()) === false);
check('ensureAuthorized missing declaration explains', calls.modal && calls.modal.title === '功能暂不可用');

privacy.openContract();
check('official contract opened', !!calls.contract);
calls.contract.fail();
check('contract failure falls back to privacy page', calls.navigate && calls.navigate.url === '/pages/privacy/index');

delete wx.openPrivacyContract;
calls.navigate = null;
privacy.openContract();
check('missing contract api falls back to privacy page', calls.navigate && calls.navigate.url === '/pages/privacy/index');

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
