const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const chinaUtil = require('../../utils/china');
const config = require('../../utils/config');
const onboarding = require('../../utils/onboarding');
const favoritesUtil = require('../../utils/favorites');
const memoryUtil = require('../../utils/memory');
const booksUtil = require('../../utils/books');

// 异常存储里地点/国家名称可能是对象或数字：只认字符串，回忆卡片与跳转参数不出现 [object Object]
function textOf(value) {
  return typeof value === 'string' ? value : '';
}

function idText(value) {
  // 数值 0/NaN 与 '0' 不是合法国家编码：留空串，跳转时与 store.countryKey 的国内 156 口径一致
  return chinaUtil.countryCode(value);
}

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

Page({
  data: {
    provinces: [],
    visitedCities: [],
    route: [],
    visitedProvinceCount: 0,
    visitedCityCount: 0,
    provincePercent: 0,
    totalProvinces: chinaUtil.PROVINCE_TOTAL,
    regions: chinaUtil.REGIONS,
    unknownCount: 0,
    demoCount: 0,
    demoOnly: false,
    mapEnabled: config.MAP_ENABLED,
    mapReviewNumber: config.MAP_REVIEW_NUMBER,
    mapSource: config.MAP_SOURCE,
    guestMap: false,
    memory: null,
    loaded: false
  },

  onLoad(options) {
    this.fromShare = !!(options && options.from === 'share');
    wx.setNavigationBarTitle({ title: '中国足迹' });
  },

  onShareAppMessage() {
    const map = this.selectComponent ? this.selectComponent('#china-map-card') : null;
    return {
      title: '我的中国足迹 · 已点亮 ' + this.data.visitedProvinceCount + ' / ' + this.data.totalProvinces,
      path: '/pages/china/index?from=share',
      imageUrl: map && map.mapImage ? map.mapImage : undefined
    };
  },

  onShareTimeline() {
    const map = this.selectComponent ? this.selectComponent('#china-map-card') : null;
    return {
      title: '我的中国足迹 · 已点亮 ' + this.data.visitedProvinceCount + ' / ' + this.data.totalProvinces,
      query: 'from=share',
      imageUrl: map && map.mapImage ? map.mapImage : undefined
    };
  },

  onShow() {
    if (!this.welcomeChecked) {
      this.welcomeChecked = true;
      if (!this.fromShare && !onboarding.hasWelcomed()) {
        setTimeout(() => {
          wx.navigateTo({ url: '/pages/welcome/index', fail: () => {} });
        }, 0);
      }
    }
    this.load();
  },

  load() {
    // 访客从分享进入后若在本机记录了自己的旅程（如点了「记录第一段旅程」并保存），
    // 不再停留在访客视图：按普通首页展示示例与统计，与护照/我的页口径一致
    this.fromShare = store.guestShareActive(this);
    // 访客只读本机已存数据（不播种示例）；未改动的示例不算，改过的示例旅程属于用户数据
    const allVisits = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    const stats = chinaUtil.buildStats(allVisits);
    const prefStats = chinaUtil.prefectureStats(allVisits);
    const visitedCities = chinaUtil.visitedPrefectures(allVisits);
    const route = chinaUtil.visitedRoute(allVisits);
    this.provinceData = stats.provinces;
    const provinces = stats.provinces.map((item) => {
      const region = chinaUtil.regionOf(item.code);
      const pref = prefStats.byProvince[item.code] || { total: item.total, visited: item.visited };
      const visited = pref.visited;
      const total = pref.total;
      const isVisited = visited > 0 || item.touched;
      return {
        code: item.code,
        name: item.name,
        total: total,
        visited: visited,
        lit: isVisited,
        percent: total ? Math.round((visited / total) * 100) : 0,
        color: region.color,
        soft: region.soft,
        glow: region.glow,
        regionName: region.name,
        cardStyle: isVisited
          ? 'border-top: 6rpx solid ' + region.color + '; border-color: ' + region.color +
            '; background: linear-gradient(160deg, #FFFDF8 35%, ' + region.soft + '); box-shadow: 0 12rpx 30rpx ' + region.glow + ';'
          : '',
        stateStyle: isVisited ? 'color: ' + region.color + '; background: ' + region.soft + ';' : '',
        barFill: 'linear-gradient(90deg, ' + region.soft + ', ' + region.color + ')'
      };
    });
    let demoCount = 0;
    for (let i = 0; i < allVisits.length; i++) {
      if (store.isUntouchedSeed(allVisits[i])) demoCount++;
    }
    const memory = this.buildMemory(allVisits);
    this.setData({
      provinces: provinces,
      memory: memory,
      visitedProvinceCount: stats.visitedProvinceCount,
      visitedCityCount: prefStats.visitedCityCount,
      provincePercent: Math.round((stats.visitedProvinceCount / chinaUtil.PROVINCE_TOTAL) * 100),
      unknownCount: stats.unknownCities.length,
      visitedCities: visitedCities,
      route: route,
      demoCount: demoCount,
      guestMap: !!this.fromShare && allVisits.length === 0,
      demoOnly: demoCount > 0 && demoCount === allVisits.length,
      loaded: true
    });
  },

  // 那年今日：找出与今天同月同日、往年的旅程，做成首页回忆卡片
  buildMemory(visits) {
    this.memoryVisit = null;
    const match = memoryUtil.findOnThisDay(visits, new Date());
    if (!match || !match.visit) return null;
    const v = match.visit;
    const province = chinaUtil.provinceForVisit(v);
    const place = textOf(v.place).trim() || (province ? province.name : '那天的旅程');
    let region = '';
    if (province) region = chinaUtil.isProvinceSelfPlace(province, place) ? '' : province.name;
    else {
      const country = textOf(v.countryZh).trim();
      region = chinaUtil.sameRegionName(country, place) ? '' : country;
    }
    let cover = '';
    const ordered = favoritesUtil.order(v);
    const thumbs = v.photoThumbs || {};
    for (let i = 0; i < ordered.length; i++) {
      // 照片路径可能是 constructor / __proto__ 等原型键，缩略图只认自有属性
      const thumb = Object.prototype.hasOwnProperty.call(thumbs, ordered[i]) && typeof thumbs[ordered[i]] === 'string'
        ? thumbs[ordered[i]]
        : '';
      // 本机文件已丢失（恢复备份、清理缓存后）的照片/缩略图不参与回忆卡片封面，由后面的可用照片补位，
      // 不显示裂图；缩略图丢失时退回原图
      let src = '';
      if (thumb && photoUtil.pathExists(thumb)) src = photoUtil.resolvePhotoPath(thumb);
      if (!src && photoUtil.pathExists(ordered[i])) src = photoUtil.resolvePhotoPath(ordered[i]);
      if (src) {
        cover = src;
        break;
      }
    }
    if (!cover) {
      // 异常存储里 photos/videos 可能不是数组或混入脏条目：按有效视频元素回退封面与统计数量
      const videos = photoUtil.effectiveVideos(v.videos);
      for (let i = 0; i < videos.length; i++) {
        const thumb = videos[i].thumb;
        const src = thumb && photoUtil.pathExists(thumb) ? photoUtil.resolvePhotoPath(thumb) : '';
        if (src) {
          cover = src;
          break;
        }
      }
    }
    const photoCount = photoUtil.effectivePhotos(v.photos).length;
    const videoCount = photoUtil.effectiveVideos(v.videos).length;
    const parts = [];
    if (photoCount) parts.push(photoCount + ' 张照片');
    if (videoCount) parts.push(videoCount + ' 段视频');
    this.memoryVisit = v;
    return {
      yearsAgo: match.yearsAgo,
      dateText: match.dateText,
      place: place,
      region: region,
      cover: cover,
      note: textOf(v.note).trim(),
      meta: parts.length ? parts.join(' · ') : '这天记下了一段旅程'
    };
  },

  openMemory() {
    const visit = this.memoryVisit;
    if (!visit) return;
    const lon = numOrNull(visit.lon);
    const lat = numOrNull(visit.lat);
    let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(idText(visit.countryId)) +
      '&place=' + encodeURIComponent(textOf(visit.place)) +
      '&countryZh=' + encodeURIComponent(textOf(visit.countryZh)) +
      '&provinceCode=' + encodeURIComponent(chinaUtil.codeText(visit.provinceCode)) +
      '&prefecture=' + encodeURIComponent(chinaUtil.codeText(visit.prefecture));
    // 空地点旅程不传坐标，避免城市页按坐标兜底把附近有名字的旅程并进来（与精选/小书口径一致）
    if (textOf(visit.place).trim() && lon !== null && lat !== null) url += '&lon=' + lon + '&lat=' + lat;
    if (this.fromShare) url += '&from=share';
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '城市页暂时不可用', icon: 'none' })
    });
  },

  clearDemo() {
    if (this.clearingDemo) return;
    const demoCount = this.data.demoCount;
    if (!demoCount) return;
    const demoOnly = this.data.demoOnly;
    wx.showModal({
      title: demoOnly ? '开始我的星球' : '清除示例旅程',
      content: demoOnly
        ? '会清除 ' + demoCount + ' 段示例旅程；之后可以在「我的」里恢复示例。'
        : '只会清除 ' + demoCount + ' 段示例旅程；你自己添加的旅程、备注和媒体都会保留。',
      confirmText: demoOnly ? '开始' : '清除示例',
      success: (res) => {
        if (!res.confirm) return;
        this.clearingDemo = true;
        const removed = store.removeSeeds();
        if (!store.lastWriteOk()) {
          this.clearingDemo = false;
          wx.showModal({
            title: '操作未保存',
            content: '本地存储写入失败，示例未清除。请清理微信存储空间后重试。',
            showCancel: false
          });
          return;
        }
        for (let i = 0; i < removed.length; i++) photoUtil.cleanupVisitMedia(removed[i]);
        // 被清除示例对应的小书自定义封面一并清掉，与「我的」页/欢迎页清除示例口径一致：
        // 否则之后「恢复示例」时示例书会带着旧封面，长按菜单也会多出「恢复默认封面」
        booksUtil.pruneCoversForRemoved(removed, store.storedVisits());
        this.clearingDemo = false;
        this.load();
        wx.showToast({ title: demoOnly ? '开始记录吧' : '示例已清除', icon: 'success' });
      }
    });
  },

  openProvince(e) {
    const index = Number(e.currentTarget.dataset.index);
    const province = this.provinceData && this.provinceData[index];
    if (!province) return;
    wx.navigateTo({
      url: '/pages/province/index?code=' + encodeURIComponent(province.code) + (this.fromShare ? '&from=share' : ''),
      fail: () => wx.showToast({ title: '省份页暂时不可用', icon: 'none' })
    });
  },

  onMapSelect(e) {
    const code = e && e.detail && e.detail.code;
    const list = this.provinceData || [];
    for (let i = 0; i < list.length; i++) {
      if (list[i].code === code) {
        this.openProvince({ currentTarget: { dataset: { index: i } } });
        return;
      }
    }
  },

  onCityDotSelect(e) {
    const city = e && e.detail;
    if (!city || !city.name) return;
    let url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(city.countryId || '156') +
      '&place=' + encodeURIComponent(city.name) +
      '&countryZh=' + encodeURIComponent(city.countryZh || '中国') +
      '&provinceCode=' + encodeURIComponent(city.code || '');
    if (city.lon != null && city.lat != null) url += '&lon=' + city.lon + '&lat=' + city.lat;
    if (this.fromShare) url += '&from=share';
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '城市页暂时不可用', icon: 'none' })
    });
  },

  goAdd() {
    wx.navigateTo({
      url: '/pages/add/index?countryId=156&countryZh=' + encodeURIComponent('中国'),
      fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
    });
  }
});
