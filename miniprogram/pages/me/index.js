const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const backupUtil = require('../../utils/backup');
const profileUtil = require('../../utils/profile');
const levelUtil = require('../../utils/level');
const favoriteUtil = require('../../utils/favorites');
const privacyUtil = require('../../utils/privacy');
const chinaUtil = require('../../utils/china');
const booksUtil = require('../../utils/books');
const lastBook = require('../../utils/lastbook');
const bookCover = require('../../utils/bookcover');
const toastUtil = require('../../utils/toast');

const STORAGE_LIMIT = 200 * 1024 * 1024;

function formatNum(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// 异常存储里地点/国家名称可能是对象或数字：只认字符串，占用排行与跳转参数不出现 [object Object]
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

function idText(value) {
  // 数值 0/NaN 与 '0' 不是合法国家编码：留空串，跳转时与 store.countryKey 的国内 156 口径一致
  return chinaUtil.countryCode(value);
}

// 异常存储里省码/地级市可能是数值：与 china.provinceForVisit 口径一致，数值省码也带给城市页
const codeText = chinaUtil.codeText;

// 异常存储里的坐标可能是 NaN 或脏字符串：非有限值按没有坐标处理
function numOrNull(value) {
  // 只认有限数值或裁剪后非空的有限数值字符串：空白串、布尔、数组经 Number() 会悄悄变成 0/1/数值
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return isFinite(n) ? n : null;
  }
  return null;
}

// 早于 2000 年的时间戳不可能是真实备份（秒级时间戳、布尔值等脏数据），按无效记录处理
const MIN_BACKUP_TIME = 946684800000;

function backupHint(lastBackup) {
  if (!lastBackup) return { text: '还没备份', warn: true };
  const ts = Number(lastBackup);
  const days = Math.floor((Date.now() - ts) / 86400000);
  if (!isFinite(ts) || ts < MIN_BACKUP_TIME || !isFinite(days) || days < 0) {
    return { text: '该备份了', warn: true };
  }
  if (days >= 30) {
    return { text: days >= 365 ? '很久没备份了' : days + ' 天前备份', warn: true };
  }
  if (days <= 0) return { text: '今天已备份', warn: false };
  return { text: days + ' 天前备份', warn: false };
}

Page({
  data: {
    stats: { countries: 0, cities: 0, photos: 0, videos: 0 },
    profileName: '旅行者',
    profileInitial: '旅',
    profileAvatar: '',
    level: '中国探索者 I',
    storage: { usedText: '0B', photoText: '0B', videoText: '0B', percent: 0 },
    compressSavedText: '',
    topStorage: [],
    backupHint: '还没备份',
    backupWarn: true,
    reportYear: String(new Date().getFullYear()),
    reportYears: [],
    tripCount: 0,
    demoCount: 0,
    missingDemoCount: 0,
    highlightCount: 0,
    bookCount: 0
  },

  onHide() {
    // 「我的」是 tab 页，切走时不会触发 onUnload：批量导出要在页面隐藏时停下，
    // 不能带着全局加载遮罩和后续保存跑到别的 tab，回来看时还接着弹提示
    this.exportAborted = true;
    this.exportToken = (this.exportToken || 0) + 1;
    // 旧导出链就此作废：立即释放导出锁并收起它的加载框，回到「我的」后可以重新导出；
    // 旧链晚到的回调因 token 不匹配，不再动新导出的锁与加载框
    if (this.exporting) {
      this.exporting = false;
      wx.hideLoading();
    }
    // 切换 tab 时取消本页挂起的隐私授权，避免在别的页面被一并结算。
    const gate = this.selectComponent ? this.selectComponent('#privacy-gate') : null;
    if (gate) getApp().cancelPrivacyForGate(gate);
  },

  onUnload() {
    this.unloaded = true;
  },

  onShow() {
    const visits = store.all();
    const reportYears = chinaUtil.visitYears(visits);
    const latestYear = reportYears[0] || '';
    const base = store.stats(visits);
    const china = chinaUtil.buildStats(visits);
    const prefStats = chinaUtil.prefectureStats(visits);
    const stats = {
      countries: china.visitedProvinceCount,
      cities: prefStats.visitedCityCount,
      photos: base.photos,
      videos: base.videos
    };
    const usage = photoUtil.storageUsage();
    const savedBytes = photoUtil.compressionSavedBytes();
    let lastBackup = '';
    try {
      lastBackup = wx.getStorageSync(backupUtil.LAST_BACKUP_KEY);
    } catch (e) {}
    const hint = backupHint(lastBackup);
    const books = booksUtil.buildBooks(visits, () => '');
    let demoCount = 0;
    for (let i = 0; i < visits.length; i++) {
      if (store.isUntouchedSeed(visits[i])) demoCount++;
    }
    const storageRank = [];
    for (let i = 0; i < visits.length; i++) {
      const bytes = photoUtil.visitBytes(visits[i]);
      if (bytes <= 0) continue;
      const v = visits[i];
      // 显示用「旅行足迹」兜底，跳转城市页仍按原始地点匹配；异常字段只认字符串/有限数值
      const rawPlace = textOf(v.place);
      const displayPlace = rawPlace.trim() || '旅行足迹';
      // 国家名与地点同名（日本 · 日本）时省略国家后缀，占用排行与读屏标签不再重复
      const countryZhText = textOf(v.countryZh).trim();
      const title = countryZhText && !chinaUtil.sameRegionName(countryZhText, displayPlace)
        ? displayPlace + ' · ' + countryZhText
        : displayPlace;
      // 列表键带原始下标：异常存储里缺 id 或重复 id 的旅程用 wx:key="id" 会键冲突
      const usableId = (typeof v.id === 'string' && v.id.trim() !== '') ||
        (typeof v.id === 'number' && isFinite(v.id));
      storageRank.push({
        key: '@' + i + '|' + (usableId ? String(v.id) : ''),
        id: v.id,
        // 异常存储里旧旅程可能没有 countryId：留空串，跳转城市页才不会拼出 countryId=undefined
        countryId: idText(v.countryId),
        countryZh: textOf(v.countryZh),
        provinceCode: codeText(v.provinceCode),
        prefecture: codeText(v.prefecture),
        place: displayPlace,
        title: title,
        rawPlace: rawPlace,
        lon: numOrNull(v.lon),
        lat: numOrNull(v.lat),
        bytes: bytes,
        sizeText: photoUtil.formatBytes(bytes)
      });
    }
    storageRank.sort((a, b) => b.bytes - a.bytes);
    const profile = profileUtil.getProfile();
    const validAvatar = profileUtil.validAvatar(profile.avatar);
    const profileAvatar = validAvatar ? photoUtil.resolvePhotoPath(validAvatar) : '';
    this.setData({
      profileName: profile.name,
      profileInitial: profileUtil.initialOf(profile.name),
      profileAvatar: profileAvatar,
      level: levelUtil.travelerLevel(stats.countries),
      stats: {
        countries: stats.countries,
        cities: stats.cities,
        photos: formatNum(stats.photos),
        videos: formatNum(stats.videos || 0)
      },
      storage: {
        usedText: photoUtil.formatBytes(usage.bytes),
        photoText: photoUtil.formatBytes(usage.photoBytes),
        videoText: photoUtil.formatBytes(usage.videoBytes),
        percent: Math.min(100, Math.round((usage.bytes / STORAGE_LIMIT) * 1000) / 10)
      },
      compressSavedText: savedBytes > 0 ? photoUtil.formatBytes(savedBytes) : '',
      topStorage: storageRank.slice(0, 3),
      backupHint: hint.text,
      backupWarn: hint.warn,
      reportYear: latestYear || String(new Date().getFullYear()),
      reportYears: reportYears,
      tripCount: visits.length,
      demoCount: demoCount,
      missingDemoCount: store.missingSeeds(visits).length,
      highlightCount: favoriteUtil.countExisting(visits),
      bookCount: books.length
    });
  },

  openYearReport() {
    if (!this.data.tripCount) {
      this.promptAddTrip();
      return;
    }
    const allYears = this.data.reportYears.slice();
    const open = (year) => {
      wx.navigateTo({
        url: '/pages/poster/index?year=' + encodeURIComponent(year),
        fail: () => wx.showToast({ title: '报告暂时不可用', icon: 'none' })
      });
    };
    if (!allYears.length) {
      // 已有旅程但都没有合法日期（如恢复备份带来的异常日期）：不生成 0 省份 0 城市的空白海报
      wx.showModal({
        title: '还没有年度报告',
        content: '现有旅程都没有有效日期，给旅程补上日期后再来生成年度报告。',
        confirmText: '去旅程',
        success: (res) => {
          if (res.confirm) this.openJourneys();
        }
      });
      return;
    }
    if (allYears.length === 1) {
      open(allYears[0]);
      return;
    }
    // 微信 showActionSheet 最多 6 个选项：年份多于 6 个时前 5 项是年份，最后一项进入更早年份，
    // 否则最早的年份在界面上永远选不到
    const showSheet = (remaining) => {
      const hasMore = remaining.length > 6;
      const shown = hasMore ? remaining.slice(0, 5) : remaining;
      const itemList = shown.map((year) => year + ' 年');
      if (hasMore) itemList.push('更早的年份');
      wx.showActionSheet({
        itemList: itemList,
        success: (res) => {
          if (hasMore && res.tapIndex === shown.length) showSheet(remaining.slice(5));
          else if (shown[res.tapIndex]) open(shown[res.tapIndex]);
        }
      });
    };
    showSheet(allYears);
  },

  openJourneys() {
    wx.navigateTo({
      url: '/pages/journeys/index',
      fail: () => wx.showToast({ title: '旅程列表暂时不可用', icon: 'none' })
    });
  },

  openBooks() {
    wx.navigateTo({
      url: '/pages/books/index',
      fail: () => wx.showToast({ title: '小书书架暂时不可用', icon: 'none' })
    });
  },

  openHighlights() {
    wx.navigateTo({
      url: '/pages/highlights/index',
      fail: () => wx.showToast({ title: '精选瞬间暂时不可用', icon: 'none' })
    });
  },

  promptAddTrip() {
    wx.showModal({
      title: '还没有旅程',
      content: '先点亮一段旅程，再来生成旅行回忆。',
      confirmText: '去中国',
      success: (res) => {
        if (res.confirm) {
          wx.switchTab({
            url: '/pages/china/index',
            fail: () => wx.showToast({ title: '首页暂时不可用', icon: 'none' })
          });
        }
      }
    });
  },

  openProfile() {
    wx.navigateTo({
      url: '/pages/profile/index',
      fail: () => wx.showToast({ title: '个人资料暂时不可用', icon: 'none' })
    });
  },

  openStorageCity(e) {
    const index = Number(e.currentTarget.dataset.index);
    const item = this.data.topStorage[index];
    if (!item) return;
    const place = item.rawPlace != null ? item.rawPlace : item.place;
    let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(item.countryId || '') +
      '&place=' + encodeURIComponent(place) +
      '&countryZh=' + encodeURIComponent(item.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(item.provinceCode || '') +
      '&prefecture=' + encodeURIComponent(item.prefecture || '');
    // 空地点旅程不传坐标，避免城市页按坐标兜底把附近有名字的旅程并进来（与精选/小书口径一致）
    if (String(place == null ? '' : place).trim() && item.lon != null && item.lat != null) url += '&lon=' + item.lon + '&lat=' + item.lat;
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '城市相册暂时不可用', icon: 'none' })
    });
  },

  openInsights() {
    wx.navigateTo({
      url: '/pages/insights/index',
      fail: () => wx.showToast({ title: '统计暂时不可用', icon: 'none' })
    });
  },

  openCalendar() {
    wx.navigateTo({
      url: '/pages/calendar/index',
      fail: () => wx.showToast({ title: '日历暂时不可用', icon: 'none' })
    });
  },

  openBackup() {
    wx.navigateTo({
      url: '/pages/backup/index',
      fail: () => wx.showToast({ title: '备份页暂时不可用', icon: 'none' })
    });
  },

  clearDemo() {
    if (this.clearingDemo || !this.data.demoCount) return;
    wx.showModal({
      title: '清除示例旅程',
      content: '只会删除 ' + this.data.demoCount + ' 段示例旅程；你自己添加的旅程、备注和媒体都会保留。',
      confirmText: '清除示例',
      success: (res) => {
        if (!res.confirm) return;
        this.clearingDemo = true;
        const removed = store.removeSeeds();
        if (!store.lastWriteOk()) {
          this.clearingDemo = false;
          wx.showModal({
            title: '操作未保存',
            content: '本地存储写入失败，示例数据未清除。请清理微信存储空间后重试。',
            showCancel: false
          });
          return;
        }
        for (let i = 0; i < removed.length; i++) photoUtil.cleanupVisitMedia(removed[i]);
        // 被清除示例对应的小书自定义封面一并清掉，之后恢复示例时不会带着旧封面
        booksUtil.pruneCoversForRemoved(removed, store.storedVisits());
        this.clearingDemo = false;
        this.onShow();
        wx.showToast({ title: '示例已清除', icon: 'success' });
      }
    });
  },

  restoreDemo() {
    if (!this.data.missingDemoCount) return;
    const result = store.restoreSeeds();
    if (!result.ok) {
      wx.showModal({
        title: '操作未保存',
        content: '本地存储写入失败，示例旅程未恢复。请清理微信存储空间后重试。',
        showCancel: false
      });
      return;
    }
    this.onShow();
    wx.showToast({ title: '已恢复示例旅程', icon: 'success' });
  },

  resetDemo() {
    // 与「清除示例」口径一致：编辑过的示例旅程属于用户数据，重置会一并删除，要如实提示
    const own = store.ownVisits(store.all());
    let photos = 0;
    let videos = 0;
    for (let i = 0; i < own.length; i++) {
      // 异常存储里 photos/videos 可能不是数组或混入脏条目：只计有效媒体元素，避免出现 NaN 或虚计
      const list = photoUtil.effectivePhotos(own[i].photos);
      for (let j = 0; j < list.length; j++) {
        if (!store.isSeedPhoto(list[j])) photos++;
      }
      videos += photoUtil.effectiveVideos(own[i].videos).length;
    }
    const hasOwn = own.length > 0;
    const mediaText = photoUtil.mediaCountText(photos, videos);
    wx.showModal({
      title: hasOwn ? '重置会删除你的旅程' : '重置演示数据',
      content: hasOwn
        ? '将删除你添加或编辑过的 ' + own.length + ' 段旅程（含备注）' + (mediaText ? '、' + mediaText : '') + '，并恢复示例数据，无法恢复。建议先到「备份与恢复」导出备份。'
        : '会恢复 10 段示例旅程，并清理本地媒体。',
      confirmText: hasOwn ? '仍要重置' : '重置',
      confirmColor: '#D92B14',
      success: (res) => {
        if (!res.confirm) return;
        if (!store.reset()) {
          wx.showModal({
            title: '重置失败',
            content: '本地存储写入失败，示例数据未恢复，媒体文件未删除。请清理微信存储空间后重试。',
            showCancel: false
          });
          return;
        }
        photoUtil.clearAllMedia();
        lastBook.clear();
        // 小书自定义封面也随示例一起清掉，重置后恢复出的示例书不能还带着旧封面
        bookCover.clear();
        this.onShow();
        wx.showToast({ title: '已恢复示例数据', icon: 'success' });
      }
    });
  },

  openPrivacy() {
    wx.navigateTo({
      url: '/pages/privacy/index',
      fail: () => wx.showToast({ title: '隐私说明暂时不可用', icon: 'none' })
    });
  },

  openHelp() {
    wx.navigateTo({
      url: '/pages/help/index',
      fail: () => wx.showToast({ title: '使用说明暂时不可用', icon: 'none' })
    });
  },

  openWelcome() {
    wx.navigateTo({
      url: '/pages/welcome/index',
      fail: () => wx.showToast({ title: '引导暂时不可用', icon: 'none' })
    });
  },

  exportAllMedia() {
    if (this.exporting) return;
    this.exportAborted = false;
    this.exportToken = (this.exportToken || 0) + 1;
    const token = this.exportToken;
    const stopped = () => this.unloaded || this.exportAborted || token !== this.exportToken;
    this.exporting = true;
    // 只有本次导出仍是当前导出时才释放锁、收起加载框：切走又回来重新导出后，
    // 旧链晚到的回调不能把新导出的锁解开（导致并发导出）或提前收起新导出的加载框
    const release = () => {
      if (token === this.exportToken) this.exporting = false;
    };
    const stopLoading = () => {
      if (token === this.exportToken) wx.hideLoading();
    };
    // 示例旅程的图片是包内占位图，不导出到用户相册；在示例里补充的照片/视频属于用户媒体，照常导出
    const visits = store.ownVisits(store.all());
    const jobs = [];
    // 多段旅程可能共用同一媒体路径（恢复备份后的同一文件）：按类型+路径去重，相册里不重复写入同一文件
    const seenMedia = Object.create(null);
    let photoCount = 0;
    let videoCount = 0;
    let missingPhotos = 0;
    let missingVideos = 0;
    for (let i = 0; i < visits.length; i++) {
      const v = visits[i];
      // 异常存储里 photos/videos 可能不是数组或混入脏条目：只导出有效媒体元素，不再逐字符生成无效任务
      const photos = photoUtil.effectivePhotos(v.photos);
      for (let j = 0; j < photos.length; j++) {
        if (store.isSeedPhoto(photos[j])) continue;
        const key = 'image|' + photos[j];
        if (seenMedia[key]) continue;
        seenMedia[key] = true;
        // 本机文件已丢失（恢复备份或清理缓存后）的照片不排进导出任务：与封面/手账的 pathExists 口径一致，
        // 否则确认框按全部登记数量计数，逐张保存却全部失败
        if (!photoUtil.pathExists(photos[j])) {
          missingPhotos++;
          continue;
        }
        jobs.push({ path: photos[j], kind: 'image' });
        photoCount++;
      }
      const videos = photoUtil.effectiveVideos(v.videos);
      for (let j = 0; j < videos.length; j++) {
        const key = 'video|' + videos[j].src;
        if (seenMedia[key]) continue;
        seenMedia[key] = true;
        if (!photoUtil.pathExists(videos[j].src)) {
          missingVideos++;
          continue;
        }
        jobs.push({ path: videos[j].src, kind: 'video' });
        videoCount++;
      }
    }
    const missingText = photoUtil.missingMediaText(missingPhotos, missingVideos);
    if (!jobs.length) {
      release();
      if (missingText) {
        wx.showModal({
          title: '媒体文件不在本机',
          content: missingText + '的文件不在本机，无法导出到手机相册。文件可能在恢复备份或清理缓存后丢失，可以在城市相册里删除这些记录。',
          showCancel: false,
          confirmText: '知道了'
        });
      } else {
        wx.showToast({ title: '还没有可导出的媒体', icon: 'none' });
      }
      return;
    }
    privacyUtil.ensureAuthorized(privacyUtil.albumHint(photoCount, videoCount)).then((ok) => {
      if (!ok || stopped()) {
        release();
        return;
      }
      wx.showModal({
        title: '导出到手机相册',
        content: '将保存全部 ' + photoUtil.mediaCountText(photoCount, videoCount) + '，数量较多时需要一些时间。' +
          (missingText ? '另有 ' + missingText + '的文件不在本机，将跳过。' : ''),
        confirmText: '导出',
        fail: release,
      success: (res) => {
        if (!res.confirm || stopped()) {
          release();
          return;
        }
        let index = 0;
        let saved = 0;
        let failed = 0;
        wx.showLoading({ title: '保存到相册', mask: true });
        const finish = () => {
          release();
          stopLoading();
          if (stopped()) return;
          wx.showToast(toastUtil.batchResult(saved, failed, '项'));
        };
        const next = () => {
          // 离开页面后停掉剩余媒体的保存并收起全局加载框，不再在别的页面弹提示
          if (stopped()) {
            release();
            stopLoading();
            return;
          }
          if (index >= jobs.length) {
            finish();
            return;
          }
          const job = jobs[index++];
          photoUtil.prepareForAlbum(job.path, job.kind)
            .then((file) => {
              if (stopped()) {
                photoUtil.cleanupAlbumFile(file);
                release();
                stopLoading();
                return;
              }
              const api = job.kind === 'video' ? wx.saveVideoToPhotosAlbum : wx.saveImageToPhotosAlbum;
              if (!api) {
                photoUtil.cleanupAlbumFile(file);
                failed++;
                next();
                return;
              }
              api({
                filePath: file.path,
                success: () => {
                  photoUtil.cleanupAlbumFile(file);
                  saved++;
                  next();
                },
                fail: (err) => {
                  photoUtil.cleanupAlbumFile(file);
                  if (stopped()) {
                    release();
                    stopLoading();
                    return;
                  }
                  if (privacyUtil.explain(err, job.kind === 'video' ? 'saveVideoToPhotosAlbum' : 'saveImageToPhotosAlbum')) {
                    release();
                    stopLoading();
                    return;
                  }
                  const msg = (err && err.errMsg) || '';
                  if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
                    release();
                    stopLoading();
                    wx.showModal({
                      title: '需要相册权限',
                      content: '请在设置中允许保存图片/视频到相册。',
                      confirmText: '去设置',
                      success: (r) => {
                        if (r.confirm && !this.unloaded) wx.openSetting();
                      }
                    });
                    return;
                  }
                  failed++;
                  next();
                }
              });
            })
            .catch(() => {
              failed++;
              next();
            });
        };
        next();
      }
      });
    });
  },

  about() {
    wx.showModal({
      title: '星球手账 · v0.13',
      content: '把去过的地方收进一本会发光的手账。照片和视频保存在本机的小程序用户目录，照片会自动压缩；旅程记录可以导出备份，不会上传云端。',
      showCancel: false,
      confirmText: '知道了'
    });
  }
});
