const profileUtil = require('../../utils/profile');
const photoUtil = require('../../utils/photo');
const privacyUtil = require('../../utils/privacy');
const backupUtil = require('../../utils/backup');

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
    // 异常存储里的头像路径（远程地址、旅程照片等）按没有头像处理，保存时也不会再写回资料
    const avatar = profileUtil.validAvatar(profile.avatar);
    this.setData({
      name: profile.name,
      avatar: avatar ? photoUtil.resolvePhotoPath(avatar) : '',
      avatarRaw: avatar,
      initial: profileUtil.initialOf(profile.name)
    });
    wx.setNavigationBarTitle({ title: '个人资料' });
  },

  onUnload() {
    this.unloaded = true;
    if (this.backTimer) {
      clearTimeout(this.backTimer);
      this.backTimer = null;
    }
  },

  onChooseAvatar(e) {
    // 保存进行中（头像复制尚未完成）或已保存待返回：忽略新的头像选择，避免本次保存结束后把刚选的头像清掉
    if (this.saving || this.submitted) return;
    const url = e.detail && e.detail.avatarUrl;
    if (!url) return;
    this.setData({ avatar: url, avatarTemp: url });
  },

  onChooseAvatarError(e) {
    const err = (e && e.detail) || {};
    if (privacyUtil.explain(err, 'chooseAvatar')) return;
    wx.showToast({ title: '头像选择失败，请重试', icon: 'none' });
  },

  removeAvatar() {
    if (this.saving || this.submitted) return;
    this.setData({ avatar: '', avatarTemp: '', avatarRemoved: true });
  },

  onName(e) {
    if (this.saving || this.submitted) return;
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
    // 隐私授权返回前 this.saving 还是 false，连点会发起两次授权、拒绝时弹两次说明
    if (this.saving || this.submitted || this.authPending) return;
    this.authPending = true;
    privacyUtil.ensureAuthorized('nickname').then((ok) => {
      this.authPending = false;
      if (!ok || this.unloaded) return;
      this.doSave();
    }, () => {
      this.authPending = false;
    });
  },

  doSave() {
    if (this.saving || this.submitted || this.unloaded) return;
    const name = String(this.data.name || '').trim() || profileUtil.DEFAULT_NAME;
    this.saving = true;
    this.setData({ saving: true });
    const finish = (avatar, oldAvatar, freshAvatar) => {
      // 复制头像期间离开页面：与本页其他离页守卫一致，不再写资料、不删旧头像，只清理这次刚复制的新头像
      if (this.unloaded) {
        if (freshAvatar && avatar) photoUtil.removePhoto(avatar);
        return;
      }
      const saved = profileUtil.saveProfile({ name: name, avatar: avatar });
      if (!saved.saved) {
        // 资料没写成功时只清理这次刚复制进来的新头像，旧头像保持不动。
        if (freshAvatar && avatar) photoUtil.removePhoto(avatar);
        if (this.unloaded) return;
        this.saving = false;
        this.setData({ saving: false });
        wx.showModal({
          title: '保存失败',
          content: '本地存储写入失败，资料未保存。请清理微信存储空间后重试。',
          showCancel: false
        });
        return;
      }
      // 旧头像路径可能是旧版本/损坏数据留下的照片路径，只有 avatar/ 目录里的文件才能删
      if (oldAvatar && oldAvatar !== avatar && backupUtil.isAvatarPath(oldAvatar)) photoUtil.removePhoto(oldAvatar);
      // 成功到返回上一页之间不允许再次提交
      this.submitted = true;
      if (this.unloaded) return;
      this.setData({
        saving: false,
        avatar: avatar ? photoUtil.resolvePhotoPath(avatar) : '',
        avatarRaw: avatar,
        avatarTemp: '',
        avatarRemoved: false,
        initial: profileUtil.initialOf(saved.name)
      });
      wx.showToast({ title: '资料已保存', icon: 'success', duration: 600 });
      this.backTimer = setTimeout(() => {
        this.backTimer = null;
        if (this.unloaded) return;
        wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/me/index' }) });
      }, 600);
    };
    if (this.data.avatarTemp) {
      photoUtil.saveAvatar(this.data.avatarTemp)
        .then((rel) => {
          finish(rel, this.data.avatarRaw, true);
        })
        .catch(() => {
          if (this.unloaded) return;
          this.saving = false;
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
