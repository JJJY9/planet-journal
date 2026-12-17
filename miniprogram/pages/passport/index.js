const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const profileUtil = require('../../utils/profile');
const levelUtil = require('../../utils/level');
const achievementsUtil = require('../../utils/achievements');
const chinaUtil = require('../../utils/china');

const COLORS = ['#D92B14', '#1D4ED8', '#0B9E63', '#E8890C', '#C21E6B', '#7C3AED'];

function formatNum(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

Page({
  data: {
    stats: { countries: 0, cities: 0, photos: 0 },
    badges: [],
    unlockedBadges: 0,
    sinceYear: String(new Date().getFullYear()),
    level: '中国探索者 I',
    profileName: '旅行者',
    profileInitial: '旅',
    profileAvatar: '',
    mrzName: 'TRAVELER',
    stamps: [],
    ghosts: [],
    percent: '0.0',
    remain: chinaUtil.PROVINCE_TOTAL,
    complete: false,
    countryTotal: chinaUtil.PROVINCE_TOTAL,
    guest: false
  },

  onLoad(options) {
    options = options || {};
    this.fromShare = options.from === 'share';
  },

  onShow() {
    // 访客在本机记录自己的旅程后退出访客视图（tab 常驻实例，不能一直停在分享口径）
    this.fromShare = store.guestShareActive(this);
    // 访客从分享打开时只读本机已存数据，不能用 store.all() 触发示例播种、改动对方本地存储
    const allVisits = this.fromShare ? store.storedVisits() : store.all();
    // 访客只读本机已存数据且不把未改动的示例算进来；在示例上补过照片/改过备注的属于用户数据，照常显示
    const visits = this.fromShare ? store.ownVisits(allVisits) : allVisits;
    const china = chinaUtil.buildStats(visits);
    const prefStats = chinaUtil.prefectureStats(visits);
    const base = store.stats(visits);
    const stats = {
      countries: china.visitedProvinceCount,
      cities: prefStats.visitedCityCount,
      photos: base.photos,
      videos: base.videos
    };
    const stamps = chinaUtil.stampList(visits).map((s, i) => ({
      code: s.code,
      zh: s.name,
      year: s.year || '—',
      color: COLORS[i % COLORS.length],
      rot: ((i * 37) % 19) - 9
    }));
    const ghosts = chinaUtil.unvisitedProvinces(china).slice(0, 6).map((g, i) => ({
      code: g.code,
      zh: g.name,
      rot: ((i * 53) % 17) - 8
    }));
    const percent = ((stats.countries / chinaUtil.PROVINCE_TOTAL) * 100).toFixed(1);
    const years = chinaUtil.visitYears(visits);
    const sinceYear = years.length ? years[years.length - 1] : '';
    const level = levelUtil.travelerLevel(stats.countries);
    const badges = achievementsUtil.buildBadges(stats, visits);
    const profile = profileUtil.getProfile();
    const latinName = profile.name.replace(/[^A-Za-z]/g, '').toUpperCase();
    const validAvatar = profileUtil.validAvatar(profile.avatar);
    const profileAvatar = validAvatar ? photoUtil.resolvePhotoPath(validAvatar) : '';
    this.setData({
      stats: {
        countries: stats.countries,
        cities: stats.cities,
        photos: formatNum(stats.photos)
      },
      profileName: profile.name,
      profileInitial: profileUtil.initialOf(profile.name),
      profileAvatar: profileAvatar,
      mrzName: latinName || 'TRAVELER',
      badges: badges,
      unlockedBadges: badges.filter((b) => b.unlocked).length,
      sinceYear: sinceYear || String(new Date().getFullYear()),
      level: level,
      stamps,
      ghosts,
      percent,
      remain: Math.max(0, chinaUtil.PROVINCE_TOTAL - stats.countries),
      complete: stats.countries >= chinaUtil.PROVINCE_TOTAL,
      guest: !!this.fromShare && visits.length === 0
    });
  },

  openChina() {
    this.goChina();
  },

  // 印章与幽灵章直接进入对应省份的足迹页（与统计榜单跳转到省份页同一口径）；
  // 离开访客视图后同样清掉分享标记，跳转失败时恢复访客态并提示；缺编码的异常数据回退首页
  openStamp(e) {
    const code = e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.code : '';
    if (typeof code !== 'string' || !code) {
      this.openChina();
      return;
    }
    const prevShare = this.fromShare;
    this.fromShare = false;
    wx.navigateTo({
      url: '/pages/province/index?code=' + encodeURIComponent(code) + (prevShare ? '&from=share' : ''),
      fail: () => {
        this.fromShare = prevShare;
        wx.showToast({ title: '省份页暂时不可用', icon: 'none' });
      }
    });
  },

  goChina() {
    // 离开访客视图后，护照 tab 常驻实例不再停留在「朋友分享了旅行护照」；跳转失败时恢复访客态
    const prevShare = this.fromShare;
    this.fromShare = false;
    wx.switchTab({
      url: '/pages/china/index',
      fail: () => {
        this.fromShare = prevShare;
        wx.showToast({ title: '首页暂时不可用', icon: 'none' });
      }
    });
  },

  openHelp() {
    wx.navigateTo({
      url: '/pages/help/index',
      fail: () => wx.showToast({ title: '使用说明暂时不可用', icon: 'none' })
    });
  },

  onShareAppMessage() {
    return {
      title: '旅行护照 · 收集你的省份印章',
      path: '/pages/passport/index?from=share'
    };
  },

  onShareTimeline() {
    return {
      title: '旅行护照 · 收集你的省份印章',
      query: 'from=share'
    };
  }
});
