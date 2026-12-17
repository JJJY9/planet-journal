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
check('action text for save photo and video', privacy.actionFor('saveMediaToPhotosAlbum') === '把照片和视频保存到相册');
check('description for mixed album save', privacy.descriptionFor('saveMediaToPhotosAlbum').indexOf('照片和视频写入手机相册') >= 0);
check(
  'album hint picks photo, video or mixed',
  privacy.albumHint(2, 0) === 'saveImageToPhotosAlbum' &&
    privacy.albumHint(0, 1) === 'saveVideoToPhotosAlbum' &&
    privacy.albumHint(2, 1) === 'saveMediaToPhotosAlbum' &&
    privacy.albumHint(0, 0) === 'saveImageToPhotosAlbum',
  JSON.stringify([privacy.albumHint(2, 0), privacy.albumHint(0, 1), privacy.albumHint(2, 1), privacy.albumHint(0, 0)])
);
check(
  'denied copy for mixed album save names photos and videos',
  privacy.deniedContent('saveMediaToPhotosAlbum', { errno: 104 }).indexOf('把照片和视频保存到相册') >= 0,
  privacy.deniedContent('saveMediaToPhotosAlbum', { errno: 104 })
);
check('action text for chooseMessageFile', privacy.actionFor('chooseMessageFile') === '选择备份文件');
check('action text for chooseAvatar', privacy.actionFor('button.chooseAvatar') === '选择头像');
check('action text fallback', privacy.actionFor('somethingElse') === '使用相册和媒体');
check(
  'prototype-key referrer falls back to generic text',
  privacy.actionFor('constructor') === '使用相册和媒体' && privacy.descriptionFor('toString').indexOf('不会上传云端') >= 0,
  privacy.actionFor('constructor') + ' / ' + privacy.descriptionFor('toString')
);

check('description for chooseMedia', privacy.descriptionFor('chooseMedia').indexOf('照片和视频只保存在本机') >= 0);
check('description for saveImage', privacy.descriptionFor('saveImageToPhotosAlbum').indexOf('写入手机相册') >= 0);
check(
  'saveImage description covers both trip photos and generated posters',
  privacy.descriptionFor('saveImageToPhotosAlbum').indexOf('旅程照片') >= 0 &&
    privacy.descriptionFor('saveImageToPhotosAlbum').indexOf('生成的图片') >= 0,
  privacy.descriptionFor('saveImageToPhotosAlbum')
);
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

// 拒绝后的说明文案按实际触发动作来写，不再一律说「相册、相机或保存到相册」
check(
  'explain copy for save image names the action',
  privacy.deniedContent('', { errMsg: 'saveImageToPhotosAlbum:fail privacy permission is not authorized', errno: 104 }).indexOf('把图片保存到相册') >= 0
);
check(
  'explain copy for backup file names the action',
  privacy.deniedContent('', { errMsg: 'chooseMessageFile:fail privacy permission is not authorized' }).indexOf('选择备份文件') >= 0
);
check(
  'explain copy uses hint when error has no api name',
  privacy.deniedContent('nickname', { errno: 104 }).indexOf('填写昵称') >= 0 &&
    privacy.deniedContent('nickname', { errno: 104 }).indexOf('相册、相机或保存到相册前') < 0
);
check(
  'explain copy uses hint for avatar',
  privacy.deniedContent('chooseAvatar', { errno: 104 }).indexOf('选择头像') >= 0
);
check(
  'explain copy falls back to generic list',
  privacy.deniedContent('', { errno: 104 }).indexOf('选择照片或视频、保存到相册') >= 0
);
calls.modal = null;
privacy.explain({ errno: 104 }, 'input.nickname');
check(
  'explain modal content uses passed hint',
  !!calls.modal && calls.modal.content.indexOf('填写昵称') >= 0 && calls.modal.content.indexOf('相册、相机或保存到相册前') < 0,
  calls.modal && calls.modal.content
);
calls.modal = null;
privacy.explain({ errMsg: 'saveImageToPhotosAlbum:fail privacy permission is not authorized', errno: 104 });
check(
  'explain modal content infers action from api error',
  !!calls.modal && calls.modal.content.indexOf('把图片保存到相册') >= 0,
  calls.modal && calls.modal.content
);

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
calls.modal = null;
check(
  'ensureAuthorized denial keeps hint for copy',
  (await privacy.ensureAuthorized('nickname')) === false &&
    !!calls.modal &&
    calls.modal.content.indexOf('填写昵称') >= 0,
  calls.modal && calls.modal.content
);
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

// 页面离开时取消挂起的隐私授权：接口随即以隐私未授权失败时静默收尾，不在目标页弹同意弹窗。
let appConfig = null;
global.App = (config) => {
  appConfig = config;
};
const gate = {
  shown: null,
  hidden: 0,
  showPrivacy(referrer) {
    this.shown = referrer;
  },
  hidePrivacy() {
    this.hidden++;
  }
};
global.getCurrentPages = () => [{ route: 'pages/me/index', selectComponent: () => gate }];
require('../miniprogram/app.js');
check(
  'app privacy handlers registered',
  !!appConfig && typeof appConfig.handlePrivacyNeed === 'function' && typeof appConfig.cancelPrivacyForGate === 'function'
);

const settled = [];
appConfig.handlePrivacyNeed((res) => settled.push(res), { referrer: 'saveImageToPhotosAlbum' });
check('privacy gate shown for pending request', gate.shown === 'saveImageToPhotosAlbum');
const cancelled = appConfig.cancelPrivacyForGate(gate);
check(
  'leaving page cancels pending request as disagree',
  cancelled === 1 && settled.length === 2 && settled[settled.length - 1].event === 'disagree' && gate.hidden === 1
);
calls.modal = null;
const handledCancel = privacy.explain({ errMsg: 'saveImageToPhotosAlbum:fail privacy permission is not authorized', errno: 104 });
check('cancelled request failure handled silently', handledCancel === true && calls.modal === null);

calls.modal = null;
const nextDenial = privacy.explain({ errMsg: 'saveImageToPhotosAlbum:fail privacy permission is not authorized', errno: 104 });
check('next real privacy denial explains again', nextDenial === true && !!calls.modal && calls.modal.title === '需要同意隐私保护');

// 用户主动点「暂不使用」不是离页取消，仍要弹说明。
const rejected = [];
appConfig.handlePrivacyNeed((res) => rejected.push(res), { referrer: 'chooseMedia' });
appConfig.settlePrivacy('disagree');
check('explicit reject settled as disagree', rejected.length === 2 && rejected[rejected.length - 1].event === 'disagree');
calls.modal = null;
check(
  'explicit reject still explains',
  privacy.explain({ errMsg: 'chooseMedia:fail privacy permission is not authorized', errno: 104 }) === true &&
    !!calls.modal &&
    calls.modal.title === '需要同意隐私保护'
);

// 多个挂起请求一并取消时，只静默对应次数。
const multi = [];
const gate2 = { hidden: 0, showPrivacy() {}, hidePrivacy() { this.hidden++; } };
global.getCurrentPages = () => [{ route: 'pages/me/index', selectComponent: () => gate2 }];
appConfig.handlePrivacyNeed((res) => multi.push(res), { referrer: 'saveImageToPhotosAlbum' });
appConfig.handlePrivacyNeed((res) => multi.push(res), { referrer: 'chooseMedia' });
appConfig.cancelPrivacyForGate(gate2);
const disagreed = multi.filter((res) => res.event === 'disagree');
check('two pending requests both cancelled', disagreed.length === 2 && gate2.hidden === 1);
calls.modal = null;
privacy.explain({ errno: 104 });
privacy.explain({ errno: 104 });
check('two cancellations swallow two failures', calls.modal === null);
calls.modal = null;
privacy.explain({ errno: 104 });
check('third failure after cancellations shows modal', !!calls.modal && calls.modal.title === '需要同意隐私保护');

// 离页取消留下的静默名额遇到新的授权请求即作废，紧接着的真实拒绝仍要弹说明
privacy.noteGateCancelled(1);
global.getCurrentPages = () => [{ route: 'pages/me/index', selectComponent: () => gate }];
appConfig.handlePrivacyNeed(() => {}, { referrer: 'chooseMedia' });
calls.modal = null;
check(
  'new privacy request clears stale cancel tokens',
  privacy.explain({ errMsg: 'chooseMedia:fail privacy permission is not authorized', errno: 104 }) === true &&
    !!calls.modal &&
    calls.modal.title === '需要同意隐私保护'
);
appConfig.settlePrivacy('agree');
privacy.noteGateCancelled(1);
wx.requirePrivacyAuthorize = (opts) => {
  if (opts.fail) opts.fail({ errMsg: 'privacy permission is not authorized', errno: 104 });
};
calls.modal = null;
check(
  'new ensureAuthorized clears stale cancel tokens',
  (await privacy.ensureAuthorized('chooseMedia')) === false &&
    !!calls.modal &&
    calls.modal.title === '需要同意隐私保护'
);

global.getCurrentPages = () => [{ route: 'pages/add/index' }];

// 隐私门点「暂不使用」不再额外弹 toast：说明弹窗已按动作给出文案
let gateDef = null;
global.Component = (options) => {
  gateDef = options;
};
require('../miniprogram/components/privacy-gate/index.js');
delete global.Component;
const gateSettled = [];
global.getApp = () => ({
  settlePrivacy(event) {
    gateSettled.push(event);
  }
});
const makeGate = () => {
  const inst = {
    data: Object.assign({}, gateDef.data),
    setData(patch) {
      Object.assign(this.data, patch);
    },
    triggerEvent() {}
  };
  Object.keys(gateDef.methods).forEach((name) => {
    inst[name] = gateDef.methods[name];
  });
  return inst;
};
const nicknameGate = makeGate();
calls.toast = null;
nicknameGate.showPrivacy('nickname');
nicknameGate.handleReject();
check(
  'gate reject settles disagree without duplicate toast',
  gateSettled[0] === 'disagree' && calls.toast === null && !!gateDef,
  JSON.stringify({ settled: gateSettled, toast: calls.toast })
);
const avatarGate = makeGate();
calls.toast = null;
avatarGate.showPrivacy('chooseAvatar');
avatarGate.handleReject();
check(
  'avatar gate reject also skips toast',
  gateSettled[1] === 'disagree' && calls.toast === null,
  JSON.stringify({ settled: gateSettled, toast: calls.toast })
);

// 弹窗显示期间又有新的隐私请求：文案刷新为最新动作，但不重复派发打开事件
const refreshGate = makeGate();
let refreshEvents = 0;
refreshGate.triggerEvent = function (name, detail) {
  if (name === 'change' && detail && detail.open === true) refreshEvents++;
};
refreshGate.showPrivacy('chooseMedia');
const firstActionText = refreshGate.data.actionText;
refreshGate.showPrivacy('saveImageToPhotosAlbum');
check(
  'gate refreshes action copy when a newer privacy request arrives while visible',
  firstActionText === '选择照片或视频' && refreshGate.data.actionText === '把图片保存到相册' &&
    refreshGate.data.visible === true && refreshEvents === 1,
  JSON.stringify({ first: firstActionText, next: refreshGate.data.actionText, events: refreshEvents })
);

// 隐私门销毁后，隐私设置查询回调不再 setData。
let pendingContract = null;
global.wx.getPrivacySetting = (opts) => {
  pendingContract = opts;
};
const contractGate = makeGate();
let contractSetData = 0;
contractGate.setData = function (patch) {
  contractSetData++;
  Object.assign(this.data, patch);
};
contractGate.showPrivacy('chooseMedia');
check('gate requests privacy contract name', !!pendingContract && gateDef.lifetimes && typeof gateDef.lifetimes.detached === 'function');
contractSetData = 0;
gateDef.lifetimes.detached.call(contractGate);
pendingContract.success({ privacyContractName: '星球手账隐私保护指引' });
check(
  'gate ignores privacy setting callback after detach',
  contractSetData === 0 && contractGate.data.contractName === '用户隐私保护指引',
  JSON.stringify({ calls: contractSetData, name: contractGate.data.contractName })
);

// 遮罩显示期间页面被销毁：detached 里 cancelPrivacyForGate 会调 hidePrivacy，已销毁的组件不能再 setData/triggerEvent
const detachGate = makeGate();
let detachEvents = 0;
detachGate.triggerEvent = function () { detachEvents++; };
detachGate.showPrivacy('chooseMedia');
detachEvents = 0;
let detachSetData = 0;
detachGate.setData = function (patch) {
  detachSetData++;
  Object.assign(this.data, patch);
};
global.getApp = () => ({
  cancelPrivacyForGate(gate) {
    gate.hidePrivacy();
  }
});
gateDef.lifetimes.detached.call(detachGate);
check(
  'gate detach with visible overlay does not setData or emit change',
  detachSetData === 0 && detachEvents === 0,
  JSON.stringify({ setData: detachSetData, events: detachEvents })
);

// check-privacy 扫描器：识别敏感 API 的各种别名写法，防止守卫被绕过。
const { scanWxAccess, intersectApis } = await import('../scripts/lib/privacy-scan.mjs');
const hasApi = (src, name) => scanWxAccess(src).members.has(name);
const SENSITIVE = ['saveImageToPhotosAlbum', 'chooseMedia', 'setClipboardData', 'getUserProfile'];

check('scanner finds direct call', hasApi('wx.chooseMedia({ count: 1 })', 'chooseMedia'));
check('scanner finds optional call', hasApi('wx.chooseMedia?.({ count: 1 })', 'chooseMedia'));
check('scanner finds ternary alias reference', hasApi('const api = job.kind === "video" ? wx.saveVideoToPhotosAlbum : wx.saveImageToPhotosAlbum;', 'saveImageToPhotosAlbum'));
check('scanner finds existence check', hasApi('if (!wx.saveImageToPhotosAlbum) return;', 'saveImageToPhotosAlbum'));
check('scanner finds single-quote bracket access', hasApi("wx['chooseMedia']({})", 'chooseMedia'));
check('scanner finds double-quote bracket access', hasApi('wx["setClipboardData"]({ data: "x" })', 'setClipboardData'));
check('scanner finds template bracket access', hasApi('wx[`getUserProfile`]({})', 'getUserProfile'));
check('scanner finds destructuring', (() => {
  const access = scanWxAccess('const { chooseMedia, setClipboardData: copy } = wx;');
  return access.members.has('chooseMedia') && access.members.has('setClipboardData');
})());
check('scanner finds wx object alias', hasApi('const w = wx;\nw.getUserProfile({});', 'getUserProfile'));
check('scanner flags dynamic bracket access', scanWxAccess('wx[name]({})').dynamic.length === 1);
check('scanner ignores literal bracket in dynamic check', scanWxAccess("wx['chooseMedia']({})").dynamic.length === 0);
check('scanner ignores comments', !hasApi('// wx.request({ url: "x" })', 'request') && !hasApi('/* wx.chooseMedia() */', 'chooseMedia'));
check('scanner keeps non-sensitive apis out of hits', intersectApis(scanWxAccess('wx.showToast({}); wx.navigateTo({});'), SENSITIVE).length === 0);
check('scanner intersects sensitive apis', intersectApis(scanWxAccess('const api = wx.saveImageToPhotosAlbum; api({});'), SENSITIVE).join(',') === 'saveImageToPhotosAlbum');

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
