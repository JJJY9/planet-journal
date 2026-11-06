const store = require('../../utils/store');
const photoUtil = require('../../utils/photo');
const favoriteUtil = require('../../utils/favorites');
const chinaUtil = require('../../utils/china');
const terrainData = require('../../data/terrain');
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

function coverOf(visits) {
  for (let i = 0; i < visits.length; i++) {
    const v = visits[i];
    const ordered = favoriteUtil.order(v);
    const thumbs = v.photoThumbs || {};
    for (let j = 0; j < ordered.length; j++) {
      const src = photoUtil.resolvePhotoPath(thumbs[ordered[j]] || ordered[j]);
      if (src) return src;
    }
    const videos = v.videos || [];
    for (let j = 0; j < videos.length; j++) {
      if (videos[j] && videos[j].thumb) {
        const src = photoUtil.resolvePhotoPath(videos[j].thumb);
        if (src) return src;
      }
    }
  }
  return '';
}

Page({
  data: {
    ready: false,
    mapEnabled: config.MAP_ENABLED,
    mapReviewNumber: config.MAP_REVIEW_NUMBER,
    code: '',
    province: { name: '', code: '' },
    region: { name: '', color: '#F0523D', soft: '#FFE5DF', wash: 'rgba(240,82,61,.16)', textColor: '#FFFDF8' },
    terrain: { tags: [], desc: '' },
    cityTotal: 0,
    visitedCityCount: 0,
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
    this.code = decode(options && options.code);
    wx.setNavigationBarTitle({ title: '省份足迹' });
  },

  onShow() {
    if (this.code) this.load();
  },

  load(showAllOverride) {
    const stats = chinaUtil.buildStats(store.all());
    const province = stats.provinces.find((p) => p.code === this.code);
    if (!province) {
      wx.showToast({ title: '省份不存在', icon: 'none' });
      setTimeout(() => wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/china/index' }) }), 600);
      return;
    }
    const region = chinaUtil.regionOf(province.code);
    const terrain = terrainData.terrainFor(province.code);
    const feature = mapUtil.MAP.features.find((f) => f.code === province.code);
    let center = feature && feature.center ? feature.center : null;
    if (!center && province.cities.length) {
      let lon = 0;
      let lat = 0;
      for (let i = 0; i < province.cities.length; i++) {
        lon += province.cities[i].lon || 0;
        lat += province.cities[i].lat || 0;
      }
      center = [lon / province.cities.length, lat / province.cities.length];
    }
    const centerLon = center ? center[0] : 104.35;
    const centerLat = center ? center[1] : 36.9;
    const allVisits = store.all();
    const cities = province.cities.map((city) => {
      const visits = store.byDateDesc(store.byPlace(allVisits, city.countryId, city.name, city.lon, city.lat));
      let photoCount = 0;
      let videoCount = 0;
      for (let i = 0; i < visits.length; i++) {
        photoCount += (visits[i].photos || []).length;
        videoCount += (visits[i].videos || []).length;
      }
      const direction = mapUtil.directionOf(city.lon, city.lat, centerLon, centerLat);
      return {
        name: city.name,
        lon: city.lon,
        lat: city.lat,
        countryId: city.countryId,
        countryZh: city.countryZh,
        visited: !!city.visited,
        tripCount: visits.length,
        photoCount: photoCount,
        videoCount: videoCount,
        cover: coverOf(visits),
        bars: skylineBars(city.name, region.color),
        direction: direction.id,
        directionName: direction.name,
        directionShort: direction.short
      };
    });
    cities.sort((a, b) => {
      if (a.visited !== b.visited) return a.visited ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh');
    });
    const counts = {};
    for (let i = 0; i < cities.length; i++) {
      counts[cities[i].direction] = (counts[cities[i].direction] || 0) + 1;
    }
    const directionOptions = [{ id: 'all', name: '全部', short: '全', count: cities.length }];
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
    this.allCities = cities;
    this.setData({
      ready: true,
      code: province.code,
      province: { name: province.name, code: province.code },
      region: {
        name: region.name,
        color: region.color,
        soft: region.soft,
        wash: hexToRgba(region.color, 0.16),
        textColor: textOn(region.color)
      },
      terrain: terrain,
      cityTotal: province.cities.length,
      visitedCityCount: province.visited,
      progress: Math.round((province.progress || 0) * 100),
      directionOptions: directionOptions,
      activeDirection: activeDirection,
      activeDirectionName: activeOption.name,
      filteredCount: filtered.length,
      mapCities: cities.map((city) => ({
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

  openCityFor(city) {
    const url = '/pages/city/index?countryId=' + encodeURIComponent(city.countryId || '156') +
      '&place=' + encodeURIComponent(city.name) +
      '&countryZh=' + encodeURIComponent(city.countryZh || '中国') +
      '&provinceCode=' + encodeURIComponent(this.code) +
      '&lon=' + city.lon + '&lat=' + city.lat;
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
    const active = activeOverride || this.data.activeDirection || 'all';
    const option = (this.data.directionOptions || []).find((d) => d.id === active) || { name: '全部' };
    const filtered = active === 'all' ? cities : cities.filter((c) => c.direction === active);
    const showAll = active === 'all'
      ? (typeof showAllOverride === 'boolean' ? showAllOverride : this.data.showAll)
      : false;
    const visibleCities = active === 'all'
      ? (showAll ? filtered : filtered.slice(0, PREVIEW_COUNT))
      : filtered;
    this.setData({
      activeDirection: active,
      activeDirectionName: option.name,
      filteredCount: filtered.length,
      visibleCities: visibleCities,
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
    wx.navigateTo({
      url: '/pages/add/index?countryId=156&countryZh=' + encodeURIComponent('中国'),
      fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
    });
  },

  onShareAppMessage() {
    return {
      title: (this.data.province.name || '中国') + ' · 我的足迹',
      path: '/pages/province/index?code=' + encodeURIComponent(this.data.code)
    };
  },

  onShareTimeline() {
    return {
      title: (this.data.province.name || '中国') + ' · 我的足迹'
    };
  }
});
