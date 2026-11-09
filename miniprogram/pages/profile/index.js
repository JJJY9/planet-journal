const profileUtil = require('../../utils/profile');
const photoUtil = require('../../utils/photo');
const privacyUtil = require('../../utils/privacy');

Page({
  data: {
    name: '',
    avatar: '',
    avatarRaw: '',
    initial: '旅',
    saving: false
  },

  onLoad() {
    const profile = profileUtil.getProfile();
    const avatar = profile.avatar && photoUtil.pathExists(profile.avatar) ? profile.avatar : '';
    this.setData({
      name: profile.name,
      avatar: avatar ? photoUtil.resolvePhotoPath(avatar) : '',
      avatarRaw: avatar,
      initial: profileUtil.initialOf(profile.name)
    });
    wx.setNavigationBarTitle({ title: '个人资料' });
  },

  onChooseAvatar(e) {
    const url = e.detail && e.detail.avatarUrl;
    if (!url) return;
    this.setData({ avatar: url, avatarTemp: url });
  },

  onChooseAvatarError(e) {
    const err = (e && e.detail) || {};
    if (privacyUtil.explain(err)) return;
    wx.showToast({ title: '头像选择失败，请重试', icon: 'none' });
  },

  removeAvatar() {
    this.setData({ avatar: '', avatarTemp: '', avatarRemoved: true });
  },

  onName(e) {
    const name = e.detail.value;
    this.setData({ name: name, initial: profileUtil.initialOf(name) });
  },

  onNameFocus() {
    if (this.nameAuthorized) return;
    privacyUtil.ensureAuthorized('nickname').then((ok) => {
      this.nameAuthorized = ok;
    });
  },

  save() {
    if (this.data.saving) return;
    privacyUtil.ensureAuthorized('nickname').then((ok) => {
      if (!ok) return;
      this.doSave();
    });
  },

  doSave() {
    if (this.data.saving) return;
    const name = String(this.data.name || '').trim() || profileUtil.DEFAULT_NAME;
    this.setData({ saving: true });
    const finish = (avatar, oldAvatar) => {
      const saved = profileUtil.saveProfile({ name: name, avatar: avatar });
      this.setData({ saving: false });
      if (!saved.saved) {
        // 资料没写成功时不要留下新头像文件或删掉旧头像。
        if (oldAvatar && avatar && avatar !== oldAvatar) photoUtil.removePhoto(avatar);
        wx.showModal({
          title: '保存失败',
          content: '本地存储写入失败，资料未保存。请清理微信存储空间后重试。',
          showCancel: false
        });
        return;
      }
      if (oldAvatar && oldAvatar !== avatar) photoUtil.removePhoto(oldAvatar);
      wx.showToast({ title: '资料已保存', icon: 'success', duration: 600 });
      setTimeout(() => {
        wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/me/index' }) });
      }, 600);
    };
    if (this.data.avatarTemp) {
      photoUtil.saveAvatar(this.data.avatarTemp)
        .then((rel) => {
          finish(rel, this.data.avatarRaw);
        })
        .catch(() => {
          this.setData({ saving: false });
          wx.showToast({ title: '头像保存失败，请重试', icon: 'none' });
        });
      return;
    }
    if (this.data.avatarRemoved && this.data.avatarRaw) {
      finish('', this.data.avatarRaw);
      return;
    }
    finish(this.data.avatarRaw || '', '');
  }
});
