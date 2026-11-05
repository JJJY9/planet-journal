const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const profileUtil = require('../../utils/profile');

const COLORS = ['#D92B14', '#1D4ED8', '#0B9E63', '#E8890C', '#C21E6B', '#7C3AED'];
const GHOSTS = [
  { zh: '新西兰', id: '554' },
  { zh: '巴西', id: '076' },
  { zh: '挪威', id: '578' },
  { zh: '埃及', id: '818' }
];

function formatNum(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

Page({
  data: {
    stats: { countries: 0, cities: 0, photos: 0 },
    badges: [],
    unlockedBadges: 0,
    sinceYear: String(new Date().getFullYear()),
    level: '环球探索者 I',
    profileName: '旅行者',
    profileInitial: '旅',
    profileAvatar: '',
    mrzName: 'TRAVELER',
    stamps: [],
    ghosts: [],
    percent: '0.0',
    remain: 195
  },

  onShow() {
    const visits = store.all();
    const stats = store.stats(visits);
    let notes = 0;
    for (let i = 0; i < visits.length; i++) {
      if (visits[i].note) notes++;
      const photoNotes = visits[i].photoNotes || {};
      const keys = Object.keys(photoNotes);
      for (let j = 0; j < keys.length; j++) {
        if (photoNotes[keys[j]]) notes++;
      }
    }
    const by = {};
    for (let i = 0; i < visits.length; i++) {
      const v = visits[i];
      if (!by[v.countryId]) {
        by[v.countryId] = { zh: v.countryZh, en: v.countryEn, year: '' };
      }
      const year = (v.date || '').slice(0, 4);
      if (year > by[v.countryId].year) by[v.countryId].year = year;
    }
    const ids = Object.keys(by);
    const stamps = ids.map((id, i) => ({
      id: id,
      zh: by[id].zh,
      en: by[id].en,
      year: by[id].year || '—',
      color: COLORS[i % COLORS.length],
      rot: ((i * 37) % 19) - 9
    }));
    const ghosts = GHOSTS
      .filter((g) => !by[g.id])
      .map((g, i) => ({
        id: g.id,
        zh: g.zh,
        rot: ((i * 53) % 17) - 8
      }));
    const percent = ((stats.countries / 195) * 100).toFixed(1);
    let sinceYear = '';
    for (let i = 0; i < visits.length; i++) {
      const y = String(visits[i].date || '').slice(0, 4);
      if (y && (!sinceYear || y < sinceYear)) sinceYear = y;
    }
    let level = '环球探索者 I';
    if (stats.countries >= 50) level = '环球探索者 V';
    else if (stats.countries >= 20) level = '环球探索者 IV';
    else if (stats.countries >= 10) level = '环球探索者 III';
    else if (stats.countries >= 5) level = '环球探索者 II';
    const makeBadge = (name, icon, current, target, unit) => ({
      name: name,
      icon: icon,
      hint: current >= target ? '已解锁' : current + ' / ' + target + ' ' + unit,
      unlocked: current >= target
    });
    const badges = [
      makeBadge('初次出发', '✈', stats.countries, 1, '国'),
      makeBadge('十国旅人', '10', stats.countries, 10, '国'),
      makeBadge('城市漫游', '◈', stats.cities, 10, '城'),
      makeBadge('百城旅人', '100', stats.cities, 100, '城'),
      makeBadge('百张照片', '▣', stats.photos, 100, '张'),
      makeBadge('影音手账', '▶', stats.videos || 0, 1, '段'),
      makeBadge('十段旅程', '✦', visits.length, 10, '段'),
      makeBadge('手账作者', '✎', notes, 10, '条'),
      makeBadge('环球探索', '50', stats.countries, 50, '国')
    ];
    const profile = profileUtil.getProfile();
    const latinName = profile.name.replace(/[^A-Za-z]/g, '').toUpperCase();
    const profileAvatar = profile.avatar && photoUtil.pathExists(profile.avatar)
      ? photoUtil.resolvePhotoPath(profile.avatar)
      : '';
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
      remain: Math.max(0, 195 - stats.countries)
    });
  },

  goPlanet() {
    wx.switchTab({ url: '/pages/planet/index' });
  },

  openCountry(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({
      url: '/packageScene/pages/country3d/index?countryId=' + id,
      fail: (err) => {
        wx.showModal({
          title: '进入失败',
          content: (err && err.errMsg) || '未知错误，请重新编译后再试',
          showCancel: false
        });
      }
    });
  },

  onShareAppMessage() {
    return {
      title: '我的旅行护照 · 已点亮 ' + this.data.stats.countries + ' 个国家',
      path: '/pages/passport/index'
    };
  },

  onShareTimeline() {
    return {
      title: '我的旅行护照 · 已点亮 ' + this.data.stats.countries + ' 个国家'
    };
  }
});
