const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const backupUtil = require('../../utils/backup');
const profileUtil = require('../../utils/profile');
const privacyUtil = require('../../utils/privacy');

const LAST_BACKUP_KEY = backupUtil.LAST_BACKUP_KEY;
const BACKUP_DIR = 'backup';
// 正常备份是几十 KB 的 JSON；同步整文件读取前先挡住误选的大文件，避免卡死 JS 线程
const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

function pad(n) {
  return String(n).padStart(2, '0');
}

function stamp(date) {
  return date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate()) + '-' +
    pad(date.getHours()) + pad(date.getMinutes());
}

function formatTime(ms) {
  if (!ms) return '';
  const n = Number(ms);
  if (!isFinite(n)) return '';
  // 早于 2000 年的时间戳（如布尔值 true 当作 1ms、秒级时间戳）是脏数据，按从未备份展示
  if (n < 946684800000) return '';
  const d = new Date(n);
  if (isNaN(d.getTime())) return '';
  return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' +
    pad(d.getHours()) + ':' + pad(d.getMinutes());
}

Page({
  data: {
    visitCount: 0,
    photoCount: 0,
    videoCount: 0,
    lastBackupText: '还没有备份过',
    exporting: false,
    importing: false
  },

  onShow() {
    const visits = store.all();
    const stats = store.stats(visits);
    let lastBackup = '';
    try {
      lastBackup = wx.getStorageSync(LAST_BACKUP_KEY);
    } catch (e) {}
    this.setData({
      visitCount: visits.length,
      photoCount: stats.photos,
      videoCount: stats.videos,
      lastBackupText: formatTime(lastBackup) || '还没有备份过'
    });
  },

  onUnload() {
    this.unloaded = true;
  },

  exportBackup() {
    if (this.data.exporting) return;
    const visits = store.all();
    if (!visits.length) {
      wx.showToast({ title: '还没有旅程可备份', icon: 'none' });
      return;
    }
    const payload = backupUtil.buildBackup(visits, Date.now(), profileUtil.getProfile());
    const json = JSON.stringify(payload, null, 2);
    const name = '星球手账备份-' + stamp(new Date()) + '.json';

    let filePath = '';
    try {
      const fs = wx.getFileSystemManager();
      const base = wx.env.USER_DATA_PATH;
      const dir = base + '/' + BACKUP_DIR;
      try {
        fs.mkdirSync(dir, true);
      } catch (e) {}
      // 先写入新备份并校验，成功后再清理旧文件，避免写失败时连旧备份也丢失
      filePath = dir + '/' + name;
      fs.writeFileSync(filePath, json, 'utf8');
      const written = fs.statSync(filePath);
      if (!written || !written.size) throw new Error('empty backup');
      try {
        const old = fs.readdirSync(dir) || [];
        for (let i = 0; i < old.length; i++) {
          const oldPath = dir + '/' + old[i];
          if (oldPath !== filePath && String(old[i]).indexOf('.json') >= 0) {
            try {
              fs.unlinkSync(oldPath);
            } catch (e) {}
          }
        }
      } catch (e) {}
    } catch (e) {
      wx.showToast({ title: '备份文件写入失败', icon: 'none' });
      return;
    }

    const remember = () => {
      try {
        wx.setStorageSync(LAST_BACKUP_KEY, Date.now());
      } catch (e) {}
      if (!this.unloaded) this.onShow();
    };

    const fallback = () => {
      if (this.unloaded) return;
      wx.showModal({
        title: '分享不可用',
        content: '可以复制备份内容，粘贴保存到备忘录或电脑。',
        confirmText: '复制',
        cancelText: '取消',
        success: (res) => {
          if (!res.confirm || this.unloaded) return;
          wx.setClipboardData({
            data: json,
            success: () => {
              remember();
              if (this.unloaded) return;
              wx.showModal({
                title: '已复制备份',
                content: '备份内容已复制到剪贴板，可以粘贴保存到备忘录或电脑。',
                showCancel: false
              });
            },
            fail: (err) => {
              if (this.unloaded) return;
              if (privacyUtil.explain(err)) return;
              wx.showModal({
                title: '备份已生成',
                content: '当前环境无法发送文件，可以稍后在真机上再试。',
                showCancel: false
              });
            }
          });
        }
      });
    };

    this.setData({ exporting: true });
    if (!wx.shareFileMessage) {
      this.setData({ exporting: false });
      fallback();
      return;
    }
    wx.shareFileMessage({
      filePath: filePath,
      fileName: name,
      success: () => {
        remember();
        if (this.unloaded) return;
        this.setData({ exporting: false });
        wx.showToast({ title: '备份已发送', icon: 'success' });
      },
      fail: (err) => {
        if (this.unloaded) return;
        this.setData({ exporting: false });
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('cancel') >= 0) return;
        fallback();
      }
    });
  },

  importBackup() {
    if (this.data.importing) return;
    if (!wx.chooseMessageFile) {
      wx.showToast({ title: '当前微信版本不支持选择文件', icon: 'none' });
      return;
    }
    this.setData({ importing: true });
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['json'],
      success: (res) => {
        if (this.unloaded) return;
        const file = res.tempFiles && res.tempFiles[0];
        if (!file || !file.path) {
          this.setData({ importing: false });
          return;
        }
        this.readBackup(file.path, file.size);
      },
      fail: (err) => {
        if (this.unloaded) return;
        this.setData({ importing: false });
        if (privacyUtil.explain(err)) return;
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('cancel') < 0) {
          wx.showToast({ title: '没有选中备份文件', icon: 'none' });
        }
      }
    });
  },

  readBackup(path, size) {
    if (this.unloaded) return;
    let bytes = Number(size);
    if (!(bytes > 0)) {
      try {
        const fs = wx.getFileSystemManager();
        if (typeof fs.statSync === 'function') bytes = Number((fs.statSync(path) || {}).size) || 0;
      } catch (e) {
        bytes = 0;
      }
    }
    if (bytes > MAX_BACKUP_BYTES) {
      this.setData({ importing: false });
      wx.showModal({
        title: '文件过大',
        content: '备份文件超过 10MB，不像是星球手账的备份，未做任何恢复。',
        showCancel: false
      });
      return;
    }
    let text = '';
    try {
      text = wx.getFileSystemManager().readFileSync(path, 'utf8');
    } catch (e) {
      this.setData({ importing: false });
      wx.showModal({ title: '读取失败', content: '无法读取这个文件，请确认它是星球手账的 JSON 备份。', showCancel: false });
      return;
    }
    if (typeof text !== 'string') {
      this.setData({ importing: false });
      wx.showModal({ title: '读取失败', content: '备份文件编码不正确。', showCancel: false });
      return;
    }
    const parsed = backupUtil.parseBackup(text);
    if (!parsed.ok) {
      this.setData({ importing: false });
      wx.showModal({ title: '无法恢复', content: parsed.error, showCancel: false });
      return;
    }
    const cleaned = backupUtil.stripMissingMedia(parsed.visits, photoUtil.pathExists);
    const result = store.merge(cleaned.visits, { replaceUntouchedSeeds: true });
    if (!result.persisted) {
      this.setData({ importing: false });
      wx.showModal({
        title: '恢复失败',
        content: '旅程记录写入本地存储失败，未做任何恢复。请清理微信存储空间后重试。',
        showCancel: false
      });
      return;
    }
    let profileNotice = '';
    // 本次是否真的恢复了个人资料（昵称或头像）：只恢复资料、没有新增旅程时弹窗标题也要如实显示「备份已恢复」
    let profileRestored = false;
    if (parsed.profile) {
      const oldProfile = profileUtil.getProfile();
      const backupName = parsed.profile.name || '';
      const backupAvatar = parsed.profile.avatar || '';
      const legacyDefault = backupName === profileUtil.DEFAULT_NAME && !backupAvatar;
      if (legacyDefault) {
        // 默认「旅行者」且没有头像不是自定义资料：本机已自定义时保持不动；
        // 本机还没保存过资料时也不写入、不提示「已恢复」，不凭一份默认资料谎报恢复了个人资料
        if (oldProfile.saved) profileNotice = '备份没有自定义资料，已保留当前昵称与头像';
      } else {
        // 头像只认本机用户目录 avatar/ 下的文件：包内图片、远程地址、其他目录或任意字符串都不是能恢复的头像，
        // 当作存在会写入裂图路径，之后更换头像还会把那个文件删掉
        const avatarExists = backupUtil.isAvatarPath(backupAvatar) && photoUtil.pathExists(backupAvatar);
        // 备份昵称仍是默认「旅行者」而本机已自定义昵称：备份方没改过昵称（可能只换了头像），
        // 视为没有自定义昵称，保留当前昵称，不要把本机昵称改回「旅行者」
        const defaultBackupName = backupName === profileUtil.DEFAULT_NAME &&
          oldProfile.saved && oldProfile.name !== profileUtil.DEFAULT_NAME;
        const nameRestored = !!backupName && !defaultBackupName;
        // 备份里没有昵称（只带头像或脏数据）时保留当前昵称，不用默认「旅行者」覆盖
        const restoreName = nameRestored ? backupName : oldProfile.name;
        let nextAvatar = '';
        let nextNotice = '';
        if (avatarExists) {
          nextAvatar = backupAvatar;
          if (nameRestored) nextNotice = '个人资料已恢复';
          else if (defaultBackupName) nextNotice = '备份昵称未修改，已保留当前昵称；头像已恢复';
          else nextNotice = '头像已恢复；备份没有昵称，已保留当前昵称';
        } else if (backupAvatar) {
          // 备份头像文件不在这台设备上，保留当前头像，避免误删
          nextAvatar = oldProfile.avatar || '';
          if (nameRestored) {
            nextNotice = nextAvatar
              ? '昵称已恢复；备份头像不在本机，已保留当前头像'
              : '昵称已恢复；备份头像不在本机，需要重新选择';
          } else if (defaultBackupName) {
            nextNotice = nextAvatar
              ? '备份昵称未修改，已保留当前昵称与头像；备份头像不在本机'
              : '备份昵称未修改，已保留当前昵称；备份头像不在本机，需要重新选择头像';
          } else {
            nextNotice = nextAvatar
              ? '备份头像不在本机，已保留当前昵称与头像'
              : '备份头像不在本机，已保留当前昵称，需要重新选择头像';
          }
        } else {
          // 旧备份可能没有头像字段；保留当前头像，避免误删
          nextAvatar = oldProfile.avatar || '';
          if (nameRestored) nextNotice = nextAvatar ? '昵称已恢复；备份没有头像，已保留当前头像' : '个人资料已恢复';
          else nextNotice = '备份没有自定义资料，已保留当前昵称与头像';
        }
        const savedProfile = profileUtil.saveProfile({ name: restoreName, avatar: nextAvatar });
        if (!savedProfile.saved) {
          // 资料写入失败时如实提示，也不删除旧头像文件
          profileNotice = '个人资料写入失败，昵称与头像未恢复';
        } else {
          profileNotice = nextNotice;
          profileRestored = !!(nameRestored || avatarExists);
          // 旧头像只在确实位于 avatar/ 目录时才删：旧版本恢复或损坏数据可能留下照片路径，
          // 直接 removePhoto 会把某段旅程的照片文件删掉
          if (oldProfile.avatar && oldProfile.avatar !== nextAvatar && backupUtil.isAvatarPath(oldProfile.avatar)) {
            photoUtil.removePhoto(oldProfile.avatar);
          }
        }
      }
    }
    this.setData({ importing: false });
    this.onShow();

    const parts = [];
    // 未改动的示例旅程被忽略不是「本机已有的旅程」：分开计数，避免清过示例的设备恢复旧备份时提示跳过 10 段本机已有旅程
    const skippedSeeds = Number(result.skippedSeeds) || 0;
    const skippedExisting = Math.max(0, (Number(result.skipped) || 0) - skippedSeeds);
    if (result.added) parts.push('新增 ' + result.added + ' 段旅程');
    if (result.replaced) parts.push('恢复了 ' + result.replaced + ' 段改过的示例旅程');
    if (skippedExisting) parts.push('跳过 ' + skippedExisting + ' 段本机已有的旅程');
    if (skippedSeeds) parts.push('忽略 ' + skippedSeeds + ' 段未改动的示例旅程');
    let content = parts.join('，');
    if (!content) content = '备份里没有可恢复的旅程。';
    if (profileNotice) content += (content ? '\n\n' : '') + profileNotice;
    if (parsed.newer) content += (content ? '\n\n' : '') + '备份来自更新版本的小程序，部分新内容可能无法恢复。';
    // 只统计本次真正新增/替换的旅程：重复导入同一个备份时旅程全被跳过，不能提示「已从记录中移除」
    let missingPhotos = 0;
    let missingVideos = 0;
    const missingByVisit = cleaned.missingByVisit || {};
    const adopted = Array.isArray(result.adopted) ? result.adopted : [];
    for (let i = 0; i < adopted.length; i++) {
      const id = String(adopted[i]);
      if (!Object.prototype.hasOwnProperty.call(missingByVisit, id)) continue;
      missingPhotos += missingByVisit[id].photos;
      missingVideos += missingByVisit[id].videos;
    }
    if (missingPhotos || missingVideos) {
      content += '\n\n有 ' + photoUtil.mediaCountText(missingPhotos, missingVideos) +
        '的文件不在本机，已从记录中移除。照片和视频需要通过「导出全部媒体到手机相册」单独保存。';
    }
    if (parsed.invalid) content += '\n\n另有 ' + parsed.invalid + ' 条无法识别的记录已忽略。';
    wx.showModal({
      title: result.added || result.replaced || profileRestored ? '备份已恢复' : '没有新的旅程',
      content: content,
      showCancel: false,
      confirmText: '知道了'
    });
  }
});
