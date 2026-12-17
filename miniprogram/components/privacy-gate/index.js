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
      this.disposed = true;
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
      const actionText = privacyUtil.actionFor(this.lastReferrer);
      const description = privacyUtil.descriptionFor(this.lastReferrer);
      // 弹窗已显示时又有新的隐私请求进来：刷新成最新动作的文案，但不再重复派发打开事件
      if (!this.data.visible) this.triggerEvent('change', { open: true });
      this.setData({ visible: true, actionText: actionText, description: description });
      this.loadContractName();
    },

    hidePrivacy() {
      // 页面销毁时 cancelPrivacyForGate 也会调到这里：组件已销毁就不能再 setData/triggerEvent
      if (this.disposed || !this.data.visible) return;
      this.setData({ visible: false });
      this.triggerEvent('change', { open: false });
    },

    loadContractName() {
      if (this.contractLoaded) return;
      this.contractLoaded = true;
      if (typeof wx.getPrivacySetting !== 'function') return;
      wx.getPrivacySetting({
        success: (res) => {
          if (this.disposed) return;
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

    // 拒绝后不再额外弹 toast：接口会以隐私未授权失败，由 privacyUtil.explain 按动作弹出说明
    handleReject() {
      const app = getApp();
      if (app && typeof app.settlePrivacy === 'function') app.settlePrivacy('disagree');
      else this.hidePrivacy();
    },

    openContract() {
      privacyUtil.openContract();
    },

    noop() {}
  }
});
