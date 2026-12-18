const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const favoriteUtil = require('../../utils/favorites');
const chinaUtil = require('../../utils/china');
const terrainData = require('../../data/terrain');
const prefectureData = require('../../data/cn-prefectures');
const config = require('../../utils/config');
const mapUtil = require('../../utils/map');

const PREVIEW_COUNT = 12;

function decode(value) {
  if (value == null) return '';
  try {
    return decodeURIComponent(value);
  } catch (e) {
    return String(value);
  }
}

function hexToRgba(hex, alpha) {
  const value = String(hex || '').replace('#', '');
  if (value.length !== 6) return 'rgba(255, 122, 24, ' + alpha + ')';
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
}

function textOn(hex) {
  const value = String(hex || '').replace('#', '');
  if (value.length !== 6) return '#FFFDF8';
  const channel = (start) => {
    const c = parseInt(value.slice(start, start + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return luminance > 0.3 ? '#171A2E' : '#FFFDF8';
}

function hashOf(text) {
  let hash = 7;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) % 100000;
  }
  return hash || 11;
}

function skylineBars(name, color) {
  let state = hashOf(name);
  const bars = [];
  for (let i = 0; i < 5; i++) {
    state = (state * 9301 + 49297) % 233280;
    const h = 18 + Math.floor((state / 233280) * 46);
    state = (state * 9301 + 49297) % 233280;
    const w = 9 + Math.floor((state / 233280) * 10);
    bars.push({
      id: i,
      h: h,
      w: w,
      color: i === 2 ? color : (i % 2 === 0 ? '#2C3556' : '#4A5578')
    });
  }
  return bars;
}

function exists(text) {
  return typeof text === 'string' && text !== '' && photoUtil.pathExists(text);
}

function coverOf(visits) {
  for (let i = 0; i < visits.length; i++) {
    const v = visits[i];
    const ordered = favoriteUtil.order(v);
    const thumbs = v.photoThumbs || {};
    for (let j = 0; j < ordered.length; j++) {
      // 照片路径可能是 constructor / __proto__ 等原型键，缩略图只认自有属性
      const thumb = Object.prototype.hasOwnProperty.call(thumbs, ordered[j]) && typeof thumbs[ordered[j]] === 'string'
        ? thumbs[ordered[j]]
        : '';
      // 本机文件已丢失（恢复备份、清理缓存后）的照片不参与城市卡封面，由后面的可用照片补位，
      // 不显示裂图；缩略图丢失时退回原图
      if (exists(thumb)) {
        const src = photoUtil.resolvePhotoPath(thumb);
        if (src) return src;
      }
      if (exists(ordered[j])) {
        const src = photoUtil.resolvePhotoPath(ordered[j]);
        if (src) return src;
      }
    }
    const videos = photoUtil.effectiveVideos(v.videos);
    for (let j = 0; j < videos.length; j++) {
      if (!exists(videos[j].thumb)) continue;
      const src = photoUtil.resolvePhotoPath(videos[j].thumb);
      if (src) return src;
    }
  }
  return '';
}

Page({
  data: {
    ready: false,
    mapEnabled: config.MAP_ENABLED,
    mapReviewNumber: config.MAP_REVIEW_NUMBER,
    mapSource: config.MAP_SOURCE,
    code: '',
    province: { name: '', code: '' },
    region: { name: '', color: '#F0523D', soft: '#FFE5DF', wash: 'rgba(240,82,61,.16)', glow: 'rgba(240, 82, 61, 0.28)', textColor: '#FFFDF8' },
    terrain: { tags: [], desc: '' },
    cityTotal: 0,
    visitedCityCount: 0,
    directCities: [],
    visibleDirectCities: [],
    directVisited: 0,
    visibleDirectVisited: 0,
    unknownCount: 0,
    progress: 0,
    directionOptions: [],
    activeDirection: 'all',
    activeDirectionName: '全部',
    filteredCount: 0,
    mapCities: [],
    visibleCities: [],
    remaining: 0,
    showAll: false
  },

  onLoad(options) {
    options = options || {};
    this.fromShare = options.from === 'share';
    this.code = decode(options.code);
    wx.setNavigationBarTitle({ title: '省份足迹' });
  },

  onShow() {
    // 缺少 code 时也走 load()，由它提示「省份不存在」并自动返回，不再留下空白页
    this.load();
  },

  onUnload() {
    this.unloaded = true;
    if (this.backTimer) {
      clearTimeout(this.backTimer);
      this.backTimer = null;
    }
  },

  load(showAllOverride) {
    this.fromShare = store.guestShareActive(this);
    // 访客从分享打开时只读本机已存数据，不能用 store.all() 触发示例播种、把示例显示成已点亮；
    // 未改动的示例不算，改过的示例旅程属于用户数据照常显示
    const allVisits = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    const stats = chinaUtil.buildStats(allVisits);
    const province = stats.provinces.find((p) => p.code === this.code);
    if (!province) {
      wx.showToast({ title: '省份不存在', icon: 'none' });
      if (!this.backTimer) {
        this.backTimer = setTimeout(() => {
          this.backTimer = null;
          if (this.unloaded) return;
          wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) });
        }, 600);
      }
      return;
    }
    const region = chinaUtil.regionOf(province.code);
    const terrain = terrainData.terrainFor(province.code);
    const allPrefectures = prefectureData[province.code] || [];
    const prefectures = allPrefectures.filter((p) => !p.direct);
    const directPrefs = allPrefectures.filter((p) => p.direct);
    const feature = mapUtil.MAP.features.find((f) => f.code === province.code);
    const center = feature && feature.center ? feature.center : [104.35, 36.9];
    const centerLon = center[0];
    const centerLat = center[1];
    const visitsByPref = {};
    const prefNames = {};
    for (let i = 0; i < allPrefectures.length; i++) prefNames[allPrefectures[i].name] = true;
    let unmapped = 0;
    for (let i = 0; i < allVisits.length; i++) {
      const visit = allVisits[i];
      const pref = chinaUtil.prefectureForVisit(visit);
      if (!pref || pref.code !== province.code || !prefNames[pref.name]) {
        const p = chinaUtil.provinceForVisit(visit);
        if (p && p.code === province.code) unmapped++;
        continue;
      }
      if (!visitsByPref[pref.name]) visitsByPref[pref.name] = [];
      visitsByPref[pref.name].push(visit);
    }
    const countryId = province.code === 'TW' ? '158' : '156';
    const countryZh = province.code === 'TW' ? '中国台湾省' : '中国';
    const makeCity = (pref) => {
      const visits = store.byDateDesc(visitsByPref[pref.name] || []);
      let photoCount = 0;
      let videoCount = 0;
      for (let i = 0; i < visits.length; i++) {
        photoCount += photoUtil.effectivePhotos(visits[i].photos).length;
        videoCount += photoUtil.effectiveVideos(visits[i].videos).length;
      }
      const direction = mapUtil.directionOf(pref.lon, pref.lat, centerLon, centerLat);
      return {
        name: pref.name,
        seat: pref.seat || '',
        lon: pref.lon,
        lat: pref.lat,
        countryId: countryId,
        countryZh: countryZh,
        districtCount: (pref.districts || []).length,
        visited: visits.length > 0,
        tripCount: visits.length,
        photoCount: photoCount,
        videoCount: videoCount,
        // 城市卡片副标题与读屏标签只列实际存在的媒体类别（只有视频或纯文字旅程不显示「0 张照片」）
        mediaText: photoUtil.mediaCountText(photoCount, videoCount),
        cover: coverOf(visits),
        bars: skylineBars(pref.name, region.color),
        direction: direction.id,
        directionName: direction.name,
        directionShort: direction.short
      };
    };
    const cities = prefectures.map(makeCity);
    const directCities = directPrefs.map(makeCity);
    directCities.sort((a, b) => {
      if (a.visited !== b.visited) return a.visited ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh');
    });
    cities.sort((a, b) => {
      if (a.visited !== b.visited) return a.visited ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh');
    });
    const counts = {};
    const countedCities = cities.concat(directCities);
    for (let i = 0; i < countedCities.length; i++) {
      counts[countedCities[i].direction] = (counts[countedCities[i].direction] || 0) + 1;
    }
    const directionOptions = [{ id: 'all', name: '全部', short: '全', count: prefectures.length + directPrefs.length }];
    const allDirections = mapUtil.DIRECTIONS.concat([mapUtil.DIRECTION_CENTER]);
    for (let i = 0; i < allDirections.length; i++) {
      const dir = allDirections[i];
      if (counts[dir.id]) {
        directionOptions.push({ id: dir.id, name: dir.name, short: dir.short, count: counts[dir.id] });
      }
    }
    const savedDirection = this.data.activeDirection;
    const activeDirection = directionOptions.some((d) => d.id === savedDirection) ? savedDirection : 'all';
    const activeOption = directionOptions.find((d) => d.id === activeDirection) || directionOptions[0];
    const filtered = activeDirection === 'all' ? cities : cities.filter((c) => c.direction === activeDirection);
    const showAll = typeof showAllOverride === 'boolean' ? showAllOverride : this.data.showAll;
    const visibleCities = activeDirection === 'all'
      ? (showAll ? filtered : filtered.slice(0, PREVIEW_COUNT))
      : filtered;
    const visibleDirectCities = activeDirection === 'all'
      ? directCities
      : directCities.filter((c) => c.direction === activeDirection);
    const visitedCityCount = cities.filter((c) => c.visited).length + directCities.filter((c) => c.visited).length;
    const totalCityCount = prefectures.length + directPrefs.length;
    this.allCities = cities;
    this.allDirectCities = directCities;
    this.setData({
      ready: true,
      code: province.code,
      province: { name: province.name, code: province.code },
      region: {
        name: region.name,
        color: region.color,
        soft: region.soft,
        wash: hexToRgba(region.color, 0.16),
        // 省直辖县级单位卡片的 box-shadow 光晕在模板里用 region.glow，漏了会拼出无效样式
        glow: region.glow,
        textColor: textOn(region.color)
      },
      terrain: terrain,
      cityTotal: totalCityCount,
      visitedCityCount: visitedCityCount,
      progress: totalCityCount ? Math.round((visitedCityCount / totalCityCount) * 100) : 0,
      directCities: directCities,
      visibleDirectCities: visibleDirectCities,
      visibleDirectVisited: visibleDirectCities.filter((c) => c.visited).length,
      directVisited: directCities.filter((c) => c.visited).length,
      unknownCount: unmapped,
      directionOptions: directionOptions,
      activeDirection: activeDirection,
      activeDirectionName: activeOption.name,
      filteredCount: filtered.length + visibleDirectCities.length,
      mapCities: cities.concat(directCities).map((city) => ({
        name: city.name,
        lon: city.lon,
        lat: city.lat,
        countryId: city.countryId,
        countryZh: city.countryZh,
        visited: city.visited,
        direction: city.direction
      })),
      visibleCities: visibleCities,
      remaining: activeDirection === 'all' ? filtered.length - visibleCities.length : 0,
      showAll: activeDirection === 'all' ? showAll : false
    });
    wx.setNavigationBarTitle({ title: province.name + ' · 足迹' });
  },

  showMapInfo() {
    wx.showModal({
      title: '地图数据说明',
      content: '行政边界与十段线来自国家地理信息公共服务平台（天地图）官方行政区划数据，审图号 ' + config.MAP_REVIEW_NUMBER + '；背景为本地生成的装饰底纹，不含地理数据。地图仅用于旅行足迹展示，不作为导航、测绘或行政区划依据。部分区划官方数据未提供独立边界。',
      showCancel: false,
      confirmText: '知道了'
    });
  },

  onCitySelect(e) {
    const city = e && e.detail && e.detail.city;
    if (!city) return;
    this.openCityFor(city);
  },

  openCity(e) {
    const index = Number(e.currentTarget.dataset.index);
    const city = this.data.visibleCities[index];
    if (!city) return;
    this.openCityFor(city);
  },

  openDirectCity(e) {
    const index = Number(e.currentTarget.dataset.index);
    const city = this.data.visibleDirectCities[index];
    if (!city) return;
    this.openCityFor(city);
  },

  openCityFor(city) {
    const url = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(city.countryId || '156') +
      '&place=' + encodeURIComponent(city.name) +
      '&countryZh=' + encodeURIComponent(city.countryZh || '中国') +
      '&provinceCode=' + encodeURIComponent(this.code) +
      '&lon=' + city.lon + '&lat=' + city.lat +
      (this.fromShare ? '&from=share' : '');
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '城市页暂时不可用', icon: 'none' })
    });
  },

  selectDirection(e) {
    const id = String((e.currentTarget.dataset && e.currentTarget.dataset.id) || '');
    if (!id || id === this.data.activeDirection) return;
    this.setData({ activeDirection: id, showAll: false });
    this.applyCityFilter(id, false);
  },

  applyCityFilter(activeOverride, showAllOverride) {
    const cities = this.allCities || [];
    const directCities = this.allDirectCities || [];
    const active = activeOverride || this.data.activeDirection || 'all';
    const option = (this.data.directionOptions || []).find((d) => d.id === active) || { name: '全部' };
    const filtered = active === 'all' ? cities : cities.filter((c) => c.direction === active);
    const filteredDirect = active === 'all' ? directCities : directCities.filter((c) => c.direction === active);
    const showAll = active === 'all'
      ? (typeof showAllOverride === 'boolean' ? showAllOverride : this.data.showAll)
      : false;
    const visibleCities = active === 'all'
      ? (showAll ? filtered : filtered.slice(0, PREVIEW_COUNT))
      : filtered;
    this.setData({
      activeDirection: active,
      activeDirectionName: option.name,
      filteredCount: filtered.length + filteredDirect.length,
      visibleCities: visibleCities,
      visibleDirectCities: filteredDirect,
      visibleDirectVisited: filteredDirect.filter((c) => c.visited).length,
      remaining: active === 'all' ? filtered.length - visibleCities.length : 0,
      showAll: showAll
    });
  },

  toggleAll() {
    const showAll = !this.data.showAll;
    this.setData({ showAll: showAll });
    this.applyCityFilter(this.data.activeDirection, showAll);
  },

  goAdd() {
    const taiwan = this.code === 'TW';
    const url = '/pages/add/index?countryId=' + (taiwan ? '158' : '156') +
      '&countryZh=' + encodeURIComponent(taiwan ? '中国台湾省' : '中国') +
      '&provinceCode=' + encodeURIComponent(this.code || '');
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
    });
  },

  onShareAppMessage() {
    return {
      title: (this.data.province.name || '中国') + ' · 我的足迹',
      path: '/pages/province/index?code=' + encodeURIComponent(this.data.code) + '&from=share'
    };
  },

  onShareTimeline() {
    return {
      title: (this.data.province.name || '中国') + ' · 我的足迹',
      query: 'code=' + encodeURIComponent(this.data.code) + '&from=share'
    };
  }
});
