// 微信隐私授权辅助：识别隐私拒绝、打开官方指引、给出可操作的提示
const CONTRACT_PAGE = '/pages/privacy/index';

const ACTION_TEXT = {
  chooseMedia: '选择照片或视频',
  saveImageToPhotosAlbum: '把图片保存到相册',
  saveVideoToPhotosAlbum: '把视频保存到相册',
  saveMediaToPhotosAlbum: '把照片和视频保存到相册',
  chooseMessageFile: '选择备份文件',
  chooseAvatar: '选择头像',
  'button.chooseAvatar': '选择头像',
  nickname: '填写昵称',
  'input.nickname': '填写昵称',
  setClipboardData: '复制备份内容'
};

const DESC_TEXT = {
  chooseMedia: '需要读取你选择的照片或视频。照片和视频只保存在本机，不会上传云端。',
  saveImageToPhotosAlbum: '需要把旅程照片或生成的图片写入手机相册。图片只在本机保存或生成，不会上传云端。',
  saveVideoToPhotosAlbum: '需要把视频写入手机相册。视频只在本机保存，不会上传云端。',
  saveMediaToPhotosAlbum: '需要把照片和视频写入手机相册。照片和视频只在本机生成或保存，不会上传云端。',
  chooseMessageFile: '需要读取你选择的备份文件。备份只在本机解析，不会上传云端。',
  chooseAvatar: '需要读取你选择的头像图片。头像只保存在本机，不会上传云端。',
  'button.chooseAvatar': '需要读取你选择的头像图片。头像只保存在本机，不会上传云端。',
  nickname: '需要使用你填写的昵称。昵称只保存在本机，不会上传云端。',
  'input.nickname': '需要使用你填写的昵称。昵称只保存在本机，不会上传云端。',
  setClipboardData: '需要把备份内容写入剪贴板。内容只在本机生成，不会上传云端。'
};

// 查表只认自有属性，避免 constructor/toString 之类的引用名命中 Object 原型
function knownText(map, key) {
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : '';
}

function actionFor(referrer) {
  const key = String(referrer || '');
  const exact = knownText(ACTION_TEXT, key);
  if (exact) return exact;
  if (key.indexOf('chooseAvatar') >= 0) return ACTION_TEXT.chooseAvatar;
  if (key.indexOf('chooseMedia') >= 0) return ACTION_TEXT.chooseMedia;
  if (key.indexOf('saveImage') >= 0) return ACTION_TEXT.saveImageToPhotosAlbum;
  if (key.indexOf('saveVideo') >= 0) return ACTION_TEXT.saveVideoToPhotosAlbum;
  if (key.indexOf('chooseMessageFile') >= 0) return ACTION_TEXT.chooseMessageFile;
  if (key.indexOf('nickname') >= 0) return ACTION_TEXT.nickname;
  if (key.indexOf('setClipboardData') >= 0) return ACTION_TEXT.setClipboardData;
  return '使用相册和媒体';
}

function descriptionFor(referrer) {
  const key = String(referrer || '');
  const exact = knownText(DESC_TEXT, key);
  if (exact) return exact;
  if (key.indexOf('chooseAvatar') >= 0) return DESC_TEXT.chooseAvatar;
  if (key.indexOf('chooseMedia') >= 0) return DESC_TEXT.chooseMedia;
  if (key.indexOf('saveImage') >= 0) return DESC_TEXT.saveImageToPhotosAlbum;
  if (key.indexOf('saveVideo') >= 0) return DESC_TEXT.saveVideoToPhotosAlbum;
  if (key.indexOf('chooseMessageFile') >= 0) return DESC_TEXT.chooseMessageFile;
  if (key.indexOf('nickname') >= 0) return DESC_TEXT.nickname;
  if (key.indexOf('setClipboardData') >= 0) return DESC_TEXT.setClipboardData;
  return '需要使用相册与媒体能力。相关文件只保存在本机，不会上传云端。';
}

// 触发动作：优先用页面传入的 hint，其次从接口错误信息（xxx:fail ...）里推断
function referrerFor(hint, err) {
  if (hint) return String(hint);
  const msg = messageOf(err);
  if (!msg) return '';
  const names = [
    'saveImageToPhotosAlbum',
    'saveVideoToPhotosAlbum',
    'chooseMessageFile',
    'chooseMedia',
    'chooseAvatar',
    'setClipboardData',
    'nickname'
  ];
  for (let i = 0; i < names.length; i++) {
    if (msg.indexOf(names[i]) >= 0) return names[i];
  }
  return '';
}

// 拒绝后的说明文案按实际触发动作来写，不再一律说「相册、相机或保存到相册」
function deniedContent(hint, err) {
  const referrer = referrerFor(hint, err);
  const tail = '可以点「查看指引」了解数据处理方式；之后再次操作并选择「同意并继续」即可继续。';
  if (referrer) {
    return '使用「' + actionFor(referrer) + '」前，需要先同意《用户隐私保护指引》。' + tail;
  }
  return '选择照片或视频、保存到相册、选择头像、导入备份或复制备份内容前，需要先同意《用户隐私保护指引》。' + tail;
}

// 批量保存到相册前按本次实际媒体选择 hint：只有照片或只有视频时沿用对应接口文案，
// 两者都有时用混合文案，避免含视频的导出仍提示「把图片保存到相册」
function albumHint(photos, videos) {
  const hasPhotos = Number(photos) > 0;
  const hasVideos = Number(videos) > 0;
  if (hasPhotos && hasVideos) return 'saveMediaToPhotosAlbum';
  if (hasVideos) return 'saveVideoToPhotosAlbum';
  return 'saveImageToPhotosAlbum';
}

function contractTitle(name) {
  const value = String(name || '')
    .trim()
    .replace(/^《/, '')
    .replace(/》$/, '')
    .trim();
  return value || '用户隐私保护指引';
}

function sdkAtLeast(major, minor) {
  let info = null;
  try {
    info = typeof wx.getAppBaseInfo === 'function' ? wx.getAppBaseInfo() : null;
  } catch (e) {}
  if (!info || !info.SDKVersion) {
    try {
      info = typeof wx.getSystemInfoSync === 'function' ? wx.getSystemInfoSync() : null;
    } catch (e) {}
  }
  if (!info || !info.SDKVersion) return true;
  const parts = String(info.SDKVersion).split('.').map(Number);
  return parts[0] > major || (parts[0] === major && parts[1] >= minor);
}

// 2.32.3 的同意事件在社区反馈中仍有差异；2.33.0 起启用自定义弹窗，旧版本交给官方弹窗
function customGateSupported() {
  if (typeof wx.onNeedPrivacyAuthorization !== 'function') return false;
  return sdkAtLeast(2, 33);
}

function messageOf(err) {
  if (!err) return '';
  return String(err.errMsg || err.message || err.msg || '');
}

function codeOf(err) {
  if (!err) return 0;
  return Number(err.errno != null ? err.errno : err.errCode) || 0;
}

// errno 112：后台隐私指引未声明该接口，用户同意也无法恢复
function isPrivacyMissing(err) {
  if (!err) return false;
  const msg = messageOf(err);
  if (/not declared|api scope|banned|not allowed|未声明|未配置|not configured/i.test(msg)) return true;
  return codeOf(err) === 112;
}

function isPrivacyDenied(err) {
  if (!err) return false;
  if (isPrivacyMissing(err)) return false;
  const msg = messageOf(err);
  if (/privacy permission is not authorized|privacy/i.test(msg)) return true;
  if (msg.indexOf('隐私') >= 0) return true;
  const code = codeOf(err);
  return code === 103 || code === 104;
}

function fallbackPrivacyPage() {
  let current = null;
  try {
    if (typeof getCurrentPages === 'function') {
      const pages = getCurrentPages();
      current = pages && pages[pages.length - 1];
    }
  } catch (e) {}
  if (current && current.route === 'pages/privacy/index') return;
  wx.navigateTo({
    url: CONTRACT_PAGE,
    fail: () => wx.showToast({ title: '隐私说明暂时不可用', icon: 'none' })
  });
}

function openContract() {
  if (typeof wx.openPrivacyContract === 'function') {
    wx.openPrivacyContract({
      fail: fallbackPrivacyPage
    });
    return;
  }
  fallbackPrivacyPage();
}

// 页面离开导致挂起的授权被取消时，相关接口会立刻以「隐私未授权」失败；
// 记下取消次数，让 explain 静默消费一次，避免在用户已经离开的页面弹提示。
const CANCEL_GRACE_MS = 2000;
let cancelledAt = [];

function pruneCancelled(now) {
  cancelledAt = cancelledAt.filter((ts) => now - ts <= CANCEL_GRACE_MS);
}

function noteGateCancelled(count) {
  const n = Number(count) || 0;
  if (n <= 0) return;
  const now = Date.now();
  pruneCancelled(now);
  for (let i = 0; i < n; i++) cancelledAt.push(now);
}

function consumeCancelled() {
  const now = Date.now();
  pruneCancelled(now);
  if (!cancelledAt.length) return false;
  cancelledAt.shift();
  return true;
}

// 新的隐私授权请求开始后，之前离页取消留下的静默名额已经过期；
// 不清掉的话，紧接着的真实拒绝会被当成离页取消静默吞掉。
function clearCancelled() {
  cancelledAt = [];
}

// 返回 true 表示已处理隐私拒绝，调用方不要再弹普通权限提示
function explain(err, hint) {
  if (isPrivacyMissing(err)) {
    wx.showModal({
      title: '功能暂不可用',
      content: '该功能尚未在《用户隐私保护指引》中声明，暂时无法使用。请稍后再试。',
      showCancel: false,
      confirmText: '知道了'
    });
    return true;
  }
  if (!isPrivacyDenied(err)) return false;
  if (consumeCancelled()) return true;
  wx.showModal({
    title: '需要同意隐私保护',
    content: deniedContent(hint, err),
    confirmText: '查看指引',
    cancelText: '知道了',
    success: (res) => {
      if (res.confirm) openContract();
    }
  });
  return true;
}

// 批量保存前先完成隐私授权，避免 showLoading 的原生蒙层挡住自定义弹窗。
// wx.requirePrivacyAuthorize 不会带回触发动作，用队列把页面语义传给弹窗文案。
let pendingHints = [];

function ensureAuthorized(hint) {
  return new Promise((resolve) => {
    if (typeof wx.requirePrivacyAuthorize !== 'function') {
      resolve(true);
      return;
    }
    clearCancelled();
    const token = { hint: String(hint || '') };
    pendingHints.push(token);
    const drop = () => {
      const index = pendingHints.indexOf(token);
      if (index >= 0) pendingHints.splice(index, 1);
    };
    wx.requirePrivacyAuthorize({
      success: () => {
        drop();
        resolve(true);
      },
      fail: (err) => {
        drop();
        if (!explain(err, token.hint)) wx.showToast({ title: '暂时无法使用该功能', icon: 'none' });
        resolve(false);
      }
    });
  });
}

function consumePendingHint() {
  const token = pendingHints.shift();
  return token ? token.hint : '';
}

function clearPendingHints() {
  pendingHints = [];
}

module.exports = {
  CONTRACT_PAGE,
  actionFor,
  descriptionFor,
  albumHint,
  contractTitle,
  deniedContent,
  customGateSupported,
  messageOf,
  isPrivacyMissing,
  isPrivacyDenied,
  ensureAuthorized,
  consumePendingHint,
  clearPendingHints,
  noteGateCancelled,
  clearCancelled,
  openContract,
  explain
};
