const privacyUtil = require('../../utils/privacy');

Component({
  data: {
    visible: false,
    actionText: '使用相册和媒体',
    description: '需要使用相册与媒体能力。相关文件只保存在本机，不会上传云端。',
    contractName: '用户隐私保护指引'
  },

  lifetimes: {
    detached() {
      // 页面销毁时只拒绝属于本组件的挂起请求，避免接口永久 pending
      try {
        const app = getApp();
        if (app && typeof app.cancelPrivacyForGate === 'function') app.cancelPrivacyForGate(this);
      } catch (e) {}
    }
  },

  methods: {
    // 由 app.js 的全局隐私回调调用，组件只负责展示
    showPrivacy(referrer) {
      this.lastReferrer = referrer || '';
      if (this.data.visible) return;
      const actionText = privacyUtil.actionFor(this.lastReferrer);
      const description = privacyUtil.descriptionFor(this.lastReferrer);
      this.triggerEvent('change', { open: true });
      this.setData({ visible: true, actionText: actionText, description: description });
      this.loadContractName();
    },

    hidePrivacy() {
      if (!this.data.visible) return;
      this.setData({ visible: false });
      this.triggerEvent('change', { open: false });
    },

    loadContractName() {
      if (this.contractLoaded) return;
      this.contractLoaded = true;
      if (typeof wx.getPrivacySetting !== 'function') return;
      wx.getPrivacySetting({
        success: (res) => {
          if (res && res.privacyContractName) {
            this.setData({ contractName: privacyUtil.contractTitle(res.privacyContractName) });
          }
        }
      });
    },

    handleAgree() {
      const app = getApp();
      if (app && typeof app.settlePrivacy === 'function') app.settlePrivacy('agree', 'agree-btn');
      else this.hidePrivacy();
    },

    handleReject() {
      const referrer = this.lastReferrer || '';
      const app = getApp();
      if (app && typeof app.settlePrivacy === 'function') app.settlePrivacy('disagree');
      else this.hidePrivacy();
      if (referrer.indexOf('nickname') >= 0) {
        wx.showToast({ title: '同意隐私保护后才能填写昵称', icon: 'none' });
      } else if (referrer.indexOf('chooseAvatar') >= 0) {
        wx.showToast({ title: '同意隐私保护后才能更换头像', icon: 'none' });
      }
    },

    openContract() {
      privacyUtil.openContract();
    },

    noop() {}
  }
});
