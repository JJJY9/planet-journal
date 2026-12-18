const store = require('../../../utils/store');
const photoUtil = require('../../../utils/photo');
const favoriteUtil = require('../../../utils/favorites');
const privacyUtil = require('../../../utils/privacy');
const chinaUtil = require('../../../utils/china');
const mapUtil = require('../../../utils/map');
const prefectureData = require('../../../data/cn-prefectures');
const districtUtil = require('../../../utils/districts');
const config = require('../../../utils/config');
const districtBoundsData = require('../../data/district-bounds');
const toastUtil = require('../../../utils/toast');

const DEG = Math.PI / 180;

// 城市页可以反复进出：新开页面重新导出时，旧页面链上晚到的回调不能再收起新导出的全局加载框
let exportGeneration = 0;

function dateText(date) {
  const valid = chinaUtil.validDate(date);
  return valid ? valid.replace(/-/g, '.') : '';
}

// 照片路径可能是 constructor / __proto__ 等原型键（恢复备份带来），读备注与缩略图只认自有属性。
function own(map, key) {
  if (!map || typeof map !== 'object' || key === null || key === undefined) return undefined;
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

function ownText(map, key) {
  const value = own(map, key);
  return typeof value === 'string' ? value : '';
}

// 异常存储/旧数据里旅程可能缺少可用 id：只认非空字符串或有限数值（数字 0 也是合法 id），
// 缺编号的旅程不能拿 undefined 去匹配 store.get/update/remove，否则会误报操作成功或打开新建表单
function hasVisitId(visit) {
  const id = visit && visit.id;
  return (typeof id === 'string' && id !== '') || (typeof id === 'number' && isFinite(id));
}

function decode(value) {
  if (value == null) return '';
  try {
    return decodeURIComponent(value);
  } catch (e) {
    return String(value);
  }
}

// 分享标题：countryZh 可能为空（旧分享链接、未归类地点），不要拼出「杭州 ·  的旅程手账」这种双空格标题；
// 地点与国家同名（日本 · 日本）时省略国家名，避免「日本 · 日本 的旅程手账」
function shareTitle(d) {
  if (!d.place) return '我的旅行手账';
  const country = String(d.countryZh || '').trim();
  const region = country && !chinaUtil.sameRegionName(country, d.place) ? ' · ' + country : '';
  return d.place + region + ' 的旅程手账';
}

// 导航标题：空地点旅程没有地名，不能拼出「 · 中国」这种带孤立分隔符的标题；地点与国家同名时不再重复
function navTitle(d) {
  const place = String(d.place || '').trim();
  const countryZh = String(d.countryZh || '').trim();
  if (place && countryZh && !chinaUtil.sameRegionName(countryZh, place)) return place + ' · ' + countryZh;
  return place || countryZh || '旅程';
}

Page({
  data: {
    countryId: '',
    countryZh: '',
    provinceCode: '',
    region: '',
    districts: [],
    districtNote: '',
    districtColor: '#FF6B1A',
    activeDistrict: '',
    districtBounds: [],
    visitedDistricts: [],
    mapPoints: [],
    mapPointCount: 0,
    mapBoundary: [],
    mapContext: null,
    place: '',
    lon: null,
    lat: null,
    visits: [],
    years: [],
    activeYear: 'all',
    activeFilter: 'all',
    favoriteCount: 0,
    totalPhotos: 0,
    totalVideos: 0,
    mediaText: '',
    shownPhotos: 0,
    shownVideos: 0,
    shownMediaText: '',
    storageText: '',
    shareImage: '',
    selectMode: false,
    selectionCount: 0,
    allSelected: false,
    loaded: false,
    guest: false,
    mapEnabled: config.MAP_ENABLED,
    mapReviewNumber: config.MAP_REVIEW_NUMBER,
    mapSource: config.MAP_SOURCE,
    townLike: false
  },

  onLoad(options) {
    options = options || {};
    this.fromShare = options.from === 'share';
    let countryZh = decode(options.countryZh);
    // 与翻页手账/海报一致：分享/旧链接里带首尾空白的地点名按去空白后的名字匹配、展示与重新分享；
    // 纯空白地点按空地点口径处理（分享标题不再拼出「    · 中国 的旅程手账」）
    const place = decode(options.place).trim();
    // 分享/旧链接里可能带数值 0/NaN 或 '0' 的国家编码：按缺失编码留空串，与 store.countryKey 的国内 156 口径一致
    const countryId = chinaUtil.countryCode(options.countryId);
    // 境外编码的链接即使残留省份编码也不回退：境外旅程解析不到国内省份，沿用会把整页过滤成空相册
    const domestic = !countryId || countryId === '156' || countryId === '158';
    const explicitProvince = domestic ? chinaUtil.validProvinceCode(decode(options.provinceCode)) : '';
    const province = chinaUtil.provinceForVisit({
      countryId: countryId,
      place: place,
      provinceCode: explicitProvince
    });
    // 台湾旅程统一按「中国台湾省」口径展示与分享：旧数据或旧链接里的 countryZh 可能还是「中国」或空，
    // 从全部旅程/日历/那年今日/存储排行/精选进入时导航标题与分享标题要和省份页、统计榜单一致
    if (province && province.code === 'TW') countryZh = province.countryZh || '中国台湾省';
    let provinceCode = province ? province.code : explicitProvince;
    const storedPref = decode(options.prefecture);
    // 境外编码没有国内地级市：地点恰好与某个中国地级市同名（丽水市、太原市）时也不能回退到国内省份
    if (domestic && !provinceCode) {
      const fallback = chinaUtil.prefectureForPlace(place) ||
        (storedPref ? chinaUtil.prefectureForPlace(storedPref) : null);
      if (fallback) provinceCode = fallback.code;
    }
    const region = province ? chinaUtil.regionOf(province.code) : (provinceCode ? chinaUtil.regionOf(provinceCode) : null);
    const prefectures = provinceCode && prefectureData[provinceCode] ? prefectureData[provinceCode] : [];
    // 数据里存“杭州”，旅程里常是“杭州市”或区县全名，统一按全称归一。
    // 只填省名的旅程（浙江、台湾省）即使旧记录残留地级市字段也不能按那座城市打开，
    // 否则 load() 里 visitInPrefecture 会把这段旅程过滤掉，页面落进空相册。
    const provinceOnly = !!(province && chinaUtil.isProvinceOnlyPlace(province, place));
    // 地名优先、旧地级市字段兜底（与 china.prefectureForVisit 口径一致）：旧记录残留的 prefecture
    // 不能把「苏州」的旅程打开成南京相册，否则被点的旅程会被 visitInPrefecture 过滤掉、露出别的城市
    const matchedPrefecture = provinceOnly ? null : chinaUtil.prefectureByName(provinceCode, place);
    const storedPrefecture = (!provinceOnly && storedPref) ? chinaUtil.prefectureByName(provinceCode, storedPref) : null;
    const prefecture = matchedPrefecture || storedPrefecture || null;
    const cityPlace = prefecture ? prefecture.name : place;
    let initialDistrict = '';
    if (prefecture && place && place !== prefecture.name) {
      const cityDistricts = prefecture.districts || [];
      const tail = place.slice(prefecture.name.length).replace(/^.*?(市|地区|盟|自治州)/, '');
      initialDistrict = cityDistricts.find((name) =>
        districtUtil.matchesDistrict(place, name, prefecture.name) ||
        districtUtil.matchesDistrict(tail, name, prefecture.name)) || '';
    }
    this.prefecture = prefecture;
    const cityDistricts = prefecture ? prefecture.districts : [];
    const districtBounds = prefecture && districtBoundsData[provinceCode]
      ? (districtBoundsData[provinceCode][prefecture.name] || [])
      : [];
    // 不设区市（东莞、中山等）下辖镇/街道，官方数据没有区县边界；部分城市也有个别功能区缺边界。
    const boundNames = {};
    for (let i = 0; i < districtBounds.length; i++) {
      const region = districtBounds[i];
      if (region && region.name) boundNames[districtUtil.baseDistrict(region.name)] = true;
    }
    let matchedDistricts = 0;
    for (let i = 0; i < cityDistricts.length; i++) {
      if (boundNames[districtUtil.baseDistrict(cityDistricts[i])]) matchedDistricts++;
    }
    let districtNote = '';
    let townCount = 0;
    for (let i = 0; i < cityDistricts.length; i++) {
      if (/(街道|镇)$/.test(String(cityDistricts[i]))) townCount++;
    }
    const townLike = cityDistricts.length > 0 && townCount / cityDistricts.length >= 0.6;
    if (cityDistricts.length && !matchedDistricts) {
      districtNote = townLike ? '该市区划为镇/街道，暂无区县边界' : '区县边界待补充 · 仍可筛选';
    } else if (cityDistricts.length && matchedDistricts < cityDistricts.length) {
      districtNote = '部分区划暂无边界 · 仍可筛选';
    }
    // 旧链接/手写链接里的区县简称（?district=西湖）归一到全称：筛选胶囊高亮、再点取消与地图高亮按同一口径
    let activeDistrict = decode(options.district) || initialDistrict;
    if (activeDistrict && cityDistricts.indexOf(activeDistrict) < 0) {
      const matchedActive = cityDistricts.filter((name) =>
        districtUtil.matchesDistrict(activeDistrict, name, prefecture ? prefecture.name : ''));
      if (matchedActive.length === 1) activeDistrict = matchedActive[0];
    }
    // 异常存储/分享参数里的坐标可能不是数字（如 "abc"）：非有限值按没有坐标处理，
    // 否则坐标兜底匹配和分享链接会带上 NaN 或原始脏字符串
    const numOrNull = (value) => {
      // 只认有限数值或裁剪后非空的有限数值字符串：空白串、布尔、数组不当坐标
      if (typeof value === 'number') return isFinite(value) ? value : null;
      if (typeof value === 'string' && value.trim() !== '') {
        const n = Number(value.trim());
        return isFinite(n) ? n : null;
      }
      return null;
    };
    const lon = numOrNull(options.lon);
    const lat = numOrNull(options.lat);
    const prefPoints = prefecture ? (prefecture.points || []).filter((p) => p && p.length >= 2) : [];
    const hasShape = !!(prefecture && ((prefecture.boundary || []).length || prefPoints.length >= 2));
    // 台湾城市与新疆新星/白杨没有单独边界数据：用省域轮廓 + 城市点做位置示意。
    let mapContext = null;
    if (prefecture && !hasShape && prefecture.lon != null && prefecture.lat != null && provinceCode) {
      const feature = mapUtil.MAP.features.find((f) => f.code === provinceCode);
      if (feature) {
        mapContext = {
          rings: feature.rings,
          lon: prefecture.lon,
          lat: prefecture.lat,
          name: cityPlace,
          span: provinceCode === 'TW' ? 1.2 : 1.6
        };
      }
    }
    this.setData({
      countryId: countryId,
      countryZh: countryZh,
      provinceCode: provinceCode,
      region: chinaUtil.regionLabel(province, cityPlace, countryZh),
      districts: cityDistricts,
      districtNote: districtNote,
      districtColor: region ? region.color : '#FF6B1A',
      mapPoints: prefecture ? prefecture.points || [] : [],
      mapPointCount: prefPoints.length,
      mapBoundary: prefecture ? prefecture.boundary || [] : [],
      mapContext: mapContext,
      districtBounds: districtBounds,
      townLike: townLike,
      place: cityPlace,
      activeDistrict: activeDistrict,
      activeYear: chinaUtil.validYear(decode(options.filterYear)) || 'all',
      activeFilter: decode(options.filter) === 'favorites' ? 'favorites' : 'all',
      lon: lon,
      lat: lat
    });
  },

  onShow() {
    this.load();
  },

  onUnload() {
    this.unloaded = true;
  },

  load(force) {
    const d = this.data;
    this.fromShare = store.guestShareActive(this);
    const loadKey = store.dataVersion() + '|' + d.activeYear + '|' + d.activeFilter + '|' + d.activeDistrict;
    if (!force && this.loadedOnce && this.lastLoadKey === loadKey) {
      if (d.selectMode) this.clearPhotoSelection({ selectMode: false });
      return;
    }
    // 访客从分享打开时只读本机已存数据，不能用 store.all() 触发示例播种、改动对方本地存储；
    // 未改动的示例不算，在示例上补过内容/改过的属于用户数据照常显示
    const source = this.fromShare ? store.ownVisits(store.storedVisits()) : store.all();
    let allRaw;
    if (this.prefecture) {
      allRaw = store.byDateDesc(source.filter((visit) => {
        if (store.countryKey(visit.countryId) !== store.countryKey(d.countryId)) return false;
        return chinaUtil.visitInPrefecture(visit, d.provinceCode, this.prefecture.name);
      }));
    } else {
      let matches = store.byPlace(source, d.countryId, d.place, d.lon, d.lat);
      // 与翻页手账/海报/我的小书分组口径一致：带省份编码的小书只收能归到该省的旅程；
      // 无省份编码的空地点小书只收同样归不到省的旅程，台湾与大陆的空地点相册不再互相混入
      if (d.provinceCode) {
        matches = matches.filter((visit) => {
          const province = chinaUtil.provinceForVisit(visit);
          return !!province && province.code === d.provinceCode;
        });
      } else {
        // 无省份编码的相册（空地点或未归类地点）只收同样归不到省的旅程：
        // 跨省同名地点（鼓楼区）里能归到省的旅程不能混进未归类的那一本
        matches = matches.filter((visit) => !chinaUtil.provinceForVisit(visit));
      }
      allRaw = store.byDateDesc(matches);
    }
    if (this.fromShare && !allRaw.length) {
      this.loadedOnce = true;
      this.lastLoadKey = loadKey;
      this.setData({
        visits: [],
        years: [],
        activeYear: 'all',
        activeFilter: 'all',
        favoriteCount: 0,
        totalPhotos: 0,
        totalVideos: 0,
        mediaText: '',
        shownPhotos: 0,
        shownVideos: 0,
        shownMediaText: '',
        visitedDistricts: [],
        countryZh: d.countryZh,
        storageText: '',
        shareImage: '',
        selectMode: false,
        selectionCount: 0,
        allSelected: false,
        loaded: true,
        guest: true
      });
      wx.setNavigationBarTitle({ title: navTitle(d) });
      return;
    }
    const cityName = this.prefecture ? this.prefecture.name : '';
    const visitedDistricts = districtUtil.visitedDistrictsFor(
      allRaw.map((visit) => visit && visit.place),
      d.districts || [],
      cityName
    );
    const scoped = d.activeDistrict
      ? allRaw.filter((visit) => districtUtil.matchesDistrict(visit.place, d.activeDistrict, cityName))
      : allRaw;
    const years = chinaUtil.visitYears(scoped);
    const activeYear = d.activeYear === 'all' || years.indexOf(d.activeYear) >= 0 ? d.activeYear : 'all';
    const yearRaw = activeYear === 'all'
      ? scoped
      : scoped.filter((v) => chinaUtil.validDate(v && v.date).slice(0, 4) === activeYear);
    let favoriteCount = 0;
    let totalPhotos = 0;
    let totalVideos = 0;
    for (let i = 0; i < yearRaw.length; i++) {
      // 与精选页/我的页精选数同口径：本机文件已丢失的精选不计入，精选筛选不会显示打不开的图片
      favoriteCount += favoriteUtil.existing(yearRaw[i]).length;
      totalPhotos += photoUtil.effectivePhotos(yearRaw[i].photos).filter((path) => photoUtil.resolvePhotoPath(path)).length;
      totalVideos += photoUtil.effectiveVideos(yearRaw[i].videos).length;
    }
    const activeFilter = d.activeFilter === 'favorites' && favoriteCount ? 'favorites' : 'all';
    const raw = activeFilter === 'favorites'
      ? yearRaw.filter((v) => favoriteUtil.existing(v).length > 0)
      : yearRaw;
    const visits = [];
    for (let i = 0; i < raw.length; i++) {
      const v = raw[i];
      const notes = v.photoNotes || {};
      const photoThumbs = v.photoThumbs || {};
      const favoriteSet = Object.create(null);
      const favoritePaths = favoriteUtil.prune(v);
      for (let j = 0; j < favoritePaths.length; j++) favoriteSet[favoritePaths[j]] = true;
      // 异常存储里 photos/videos 可能不是数组（字符串/对象）：按空列表处理，页面不再在 .map 上崩溃
      const rawPhotos = Array.isArray(v.photos) ? v.photos : [];
      const rawVideos = Array.isArray(v.videos) ? v.videos : [];
      // 同段旅程重复的照片路径只展示一次（与 effectivePhotos/精选/翻页手账/备份导出口径一致），
      // rawIndex 仍保留首次出现的原始下标，删除/排序能对准存储里的真实位置
      const seenPhotoPaths = Object.create(null);
      const photos = rawPhotos
        .map((path, rawIndex) => {
          if (typeof path !== 'string' || !path || seenPhotoPaths[path]) return null;
          const src = photoUtil.resolvePhotoPath(path);
          if (!src) return null;
          // 精选筛选与精选页同口径：本机文件已丢失的精选不展示，避免筛选出打不开的图片
          if (activeFilter === 'favorites' && !photoUtil.pathExists(path)) return null;
          seenPhotoPaths[path] = true;
          const thumbPath = ownText(photoThumbs, path);
          return {
            src: src,
            // 缩略图文件已丢失时退回原图，不让列表出现裂图（原图也不在的条目仍照常展示，可在批量选择里删除）
            thumb: thumbPath && photoUtil.pathExists(thumbPath) ? photoUtil.resolvePhotoPath(thumbPath) : '',
            path: path,
            rawIndex: rawIndex,
            note: ownText(notes, path),
            favorite: !!favoriteSet[path],
            selected: false
          };
        })
        .filter(Boolean)
        .filter((photo) => activeFilter !== 'favorites' || photo.favorite);
      // 视频同样记下原始下标：raw.videos 里混入脏条目被过滤后，删除时仍能对准存储里的真实位置；
      // 同段旅程重复登记同一 src 只展示一次（与 effectiveVideos/翻页手账/统计口径一致）
      const videos = [];
      if (activeFilter !== 'favorites') {
        const seenVideoSrc = Object.create(null);
        for (let j = 0; j < rawVideos.length; j++) {
          const item = rawVideos[j];
          if (!item || typeof item !== 'object' || typeof item.src !== 'string' || !item.src || seenVideoSrc[item.src]) continue;
          seenVideoSrc[item.src] = true;
          videos.push({
            src: item.src,
            thumb: item.thumb && photoUtil.pathExists(item.thumb) ? photoUtil.resolvePhotoPath(item.thumb) : '',
            durationText: Math.round(Number(item.duration) || 0) > 0 ? photoUtil.formatDuration(item.duration) : '',
            rawIndex: j
          });
        }
      }
      visits.push({
        // 列表键带原始下标：异常存储里缺 id 或重复 id 的旅程用 wx:key="id" 会键冲突
        key: '@' + i + '|' + (hasVisitId(v) ? String(v.id) : ''),
        id: v.id,
        idMissing: !hasVisitId(v),
        date: dateText(v.date),
        note: typeof v.note === 'string' ? v.note : '',
        photos: photos,
        videos: videos,
        photoCount: photos.length,
        videoCount: videos.length
      });
    }
    const usage = photoUtil.storageUsage();
    const storedZh = yearRaw[0] && typeof yearRaw[0].countryZh === 'string' ? yearRaw[0].countryZh : '';
    const countryZh = d.countryZh || storedZh || '';
    // 精选筛选下卡片只展示精选照片：分享卡片图也只从筛选后的旅程与精选照片里取，
    // 不拿未展示的普通照片/无精选旅程的封面，和「保存到相册/整段保存只导出精选」口径一致
    const favoritesFilter = activeFilter === 'favorites';
    const shareVisits = favoritesFilter ? raw : yearRaw;
    let shareImage = '';
    for (let i = 0; i < shareVisits.length && !shareImage; i++) {
      const ordered = favoritesFilter ? favoriteUtil.prune(shareVisits[i]) : favoriteUtil.order(shareVisits[i]);
      for (let j = 0; j < ordered.length; j++) {
        // 示例占位图是包内演示插画，不作为分享卡片图片（与整段保存/批量选择/翻页手账/精选同口径）
        if (store.isSeedPhoto(ordered[j])) continue;
        if (!photoUtil.pathExists(ordered[j])) continue;
        const src = photoUtil.resolvePhotoPath(ordered[j]);
        if (src) {
          shareImage = src;
          break;
        }
      }
    }
    for (let i = 0; i < yearRaw.length && !shareImage && !favoritesFilter; i++) {
      const videos = photoUtil.effectiveVideos(yearRaw[i].videos);
      for (let j = 0; j < videos.length; j++) {
        const thumb = videos[j].thumb;
        if (!thumb || store.isSeedPhoto(thumb) || !photoUtil.pathExists(thumb)) continue;
        shareImage = photoUtil.resolvePhotoPath(thumb);
        if (shareImage) break;
      }
    }
    let shownPhotos = 0;
    let shownVideos = 0;
    for (let i = 0; i < visits.length; i++) {
      shownPhotos += (visits[i].photos || []).length;
      shownVideos += (visits[i].videos || []).length;
    }
    this.loadedOnce = true;
    this.lastLoadKey = store.dataVersion() + '|' + activeYear + '|' + activeFilter + '|' + d.activeDistrict;
    this.setData({
      visits: visits,
      visitedDistricts: visitedDistricts,
      years: years,
      activeYear: activeYear,
      activeFilter: activeFilter,
      favoriteCount: favoriteCount,
      totalPhotos: totalPhotos,
      totalVideos: totalVideos,
      // 头部摘要与翻页手账入口只列实际存在的媒体类别（只有视频时不显示「0 张照片」）
      mediaText: photoUtil.mediaCountText(totalPhotos, totalVideos),
      shownPhotos: shownPhotos,
      shownVideos: shownVideos,
      shownMediaText: photoUtil.mediaCountText(shownPhotos, shownVideos),
      countryZh: countryZh,
      storageText: photoUtil.formatBytes(usage.bytes),
      shareImage: shareImage,
      selectMode: false,
      selectionCount: 0,
      allSelected: false,
      loaded: true,
      guest: false
    });
    wx.setNavigationBarTitle({ title: navTitle(d) });
  },

  persistError() {
    wx.showModal({
      title: '操作未保存',
      content: '本地存储写入失败，本次修改没有生效，照片和视频文件也未删除。请清理微信存储空间后重试。',
      showCancel: false
    });
  },

  missingIdToast() {
    wx.showToast({ title: '这条旅程缺少编号，无法操作', icon: 'none' });
  },

  previewPhoto(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit || !visit.photos.length) return;
    const urls = visit.photos.map((p) => p.src);
    wx.previewImage({
      urls: urls,
      current: (visit.photos[index] && visit.photos[index].src) || urls[0]
    });
  },

  enterSelectMode() {
    if (!this.data.totalPhotos) return;
    this.clearPhotoSelection({ selectMode: true });
  },

  // 结束或重新进入批量选择时清掉照片上的 selected 标记，避免上次残留的勾选被当成已选
  clearPhotoSelection(extra) {
    const visits = (this.data.visits || []).map((visit) => Object.assign({}, visit, {
      photos: (visit.photos || []).map((photo) => (photo.selected ? Object.assign({}, photo, { selected: false }) : photo))
    }));
    this.setData(Object.assign({ visits: visits, selectionCount: 0, allSelected: false }, extra || {}));
  },

  selectYear(e) {
    const year = e.currentTarget.dataset.year || 'all';
    if (year === this.data.activeYear) return;
    this.setData({ activeYear: year }, () => this.load(true));
  },

  selectFilter(e) {
    const filter = e.currentTarget.dataset.filter === 'favorites' ? 'favorites' : 'all';
    if (filter === this.data.activeFilter) return;
    this.setData({ activeFilter: filter }, () => this.load(true));
  },

  cancelSelect() {
    this.load(true);
  },

  onPhotoTap(e) {
    if (!this.data.selectMode) {
      this.previewPhoto(e);
      return;
    }
    const vi = Number(e.currentTarget.dataset.vindex);
    const pi = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit || !visit.photos[pi]) return;
    const selected = !visit.photos[pi].selected;
    const patch = {};
    patch['visits[' + vi + '].photos[' + pi + '].selected'] = selected;
    this.setData(patch, () => this.refreshSelection());
  },

  refreshSelection() {
    let count = 0;
    let total = 0;
    const visits = this.data.visits || [];
    for (let i = 0; i < visits.length; i++) {
      const photos = visits[i].photos || [];
      for (let j = 0; j < photos.length; j++) {
        total++;
        if (photos[j].selected) count++;
      }
    }
    this.setData({
      selectionCount: count,
      allSelected: total > 0 && count === total
    });
  },

  toggleSelectAll() {
    const select = !this.data.allSelected;
    const visits = this.data.visits.map((visit) =>
      Object.assign({}, visit, {
        photos: visit.photos.map((photo) => Object.assign({}, photo, { selected: select }))
      })
    );
    this.setData({ visits: visits }, () => this.refreshSelection());
  },

  saveSelected() {
    if (this.batchSelecting || this.exportingPhotos) return;
    const paths = [];
    // 多段旅程可能共用同一张照片（恢复备份后的同一文件）：按路径去重，确认数量与实际保存一致
    const seenPaths = Object.create(null);
    let seedCount = 0;
    let missingCount = 0;
    const visits = this.data.visits || [];
    for (let i = 0; i < visits.length; i++) {
      const photos = visits[i].photos || [];
      for (let j = 0; j < photos.length; j++) {
        if (!photos[j].selected) continue;
        // 示例占位图是包内演示插画，不是用户媒体，不写进手机相册（与「我的」页导出全部媒体同口径）
        if (store.isSeedPhoto(photos[j].path)) {
          seedCount++;
          continue;
        }
        if (seenPaths[photos[j].path]) continue;
        seenPaths[photos[j].path] = true;
        // 本机文件已丢失（恢复备份或清理缓存后）的照片不排进导出任务：确认数量与实际保存一致
        if (!photoUtil.pathExists(photos[j].path)) {
          missingCount++;
          continue;
        }
        paths.push(photos[j].path);
      }
    }
    if (!paths.length) {
      if (missingCount) {
        wx.showModal({
          title: '媒体文件不在本机',
          content: '选中的 ' + missingCount + ' 张照片文件不在本机，无法保存到手机相册。文件可能在恢复备份或清理缓存后丢失，可以在批量选择里删除这些记录。',
          showCancel: false,
          confirmText: '知道了'
        });
        return;
      }
      wx.showToast({ title: seedCount ? '选中的都是示例图片' : '先选择要保存的照片', icon: 'none' });
      return;
    }
    // 隐私授权与确认弹窗返回前是异步窗口，连点会同时进入两次导出
    this.batchSelecting = true;
    const release = () => { this.batchSelecting = false; };
    privacyUtil.ensureAuthorized('saveImageToPhotosAlbum').then((ok) => {
      if (!ok || this.unloaded) {
        release();
        return;
      }
      wx.showModal({
        title: '保存到手机相册',
        content: '将保存选中的 ' + paths.length + ' 张照片。' +
          (missingCount ? '另有 ' + missingCount + ' 张照片的文件不在本机，将跳过。' : ''),
        confirmText: '保存',
        success: (res) => {
          if (res.confirm && !this.unloaded) this.exportPhotos(paths);
          release();
        },
        fail: release
      });
    });
  },

  exportPhotos(paths) {
    if (this.exportingPhotos) return;
    this.exportingPhotos = true;
    let index = 0;
    let saved = 0;
    let failed = 0;
    const generation = ++exportGeneration;
    const hideOwnLoading = () => {
      if (generation === exportGeneration) wx.hideLoading();
    };
    wx.showLoading({ title: '保存到相册', mask: true });
    const finish = () => {
      hideOwnLoading();
      this.exportingPhotos = false;
      if (this.unloaded) return;
      wx.showToast(toastUtil.batchResult(saved, failed, '张'));
    };
    const next = () => {
      // 离开页面后停掉剩余照片的保存并收起本页加载框，不再在别的页面弹提示
      if (this.unloaded) {
        this.exportingPhotos = false;
        hideOwnLoading();
        return;
      }
      if (index >= paths.length) {
        finish();
        return;
      }
      const path = paths[index++];
      photoUtil.prepareForAlbum(path, 'image')
        .then((file) => {
          // 准备相册临时文件期间离开页面：不再调用保存，清理临时文件并收起加载框
          if (this.unloaded) {
            this.exportingPhotos = false;
            photoUtil.cleanupAlbumFile(file);
            hideOwnLoading();
            return;
          }
          if (!wx.saveImageToPhotosAlbum) {
            photoUtil.cleanupAlbumFile(file);
            failed++;
            next();
            return;
          }
          wx.saveImageToPhotosAlbum({
            filePath: file.path,
            success: () => {
              photoUtil.cleanupAlbumFile(file);
              saved++;
              next();
            },
            fail: (err) => {
              photoUtil.cleanupAlbumFile(file);
              if (this.unloaded) {
                this.exportingPhotos = false;
                hideOwnLoading();
                return;
              }
              if (privacyUtil.explain(err)) {
                this.exportingPhotos = false;
                hideOwnLoading();
                return;
              }
              const msg = (err && err.errMsg) || '';
              if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
                this.exportingPhotos = false;
                hideOwnLoading();
                wx.showModal({
                  title: '需要相册权限',
                  content: '请在设置中允许保存图片到相册。',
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
  },

  deleteSelected() {
    const selected = [];
    let missingId = false;
    const visits = this.data.visits || [];
    for (let i = 0; i < visits.length; i++) {
      const photos = visits[i].photos || [];
      for (let j = 0; j < photos.length; j++) {
        if (photos[j].selected) {
          // 缺少可用 id 的异常旅程无法按 id 定位写回，与照片长按删除同一口径如实提示
          if (visits[i].idMissing) missingId = true;
          selected.push({ visitId: visits[i].id, path: photos[j].path });
        }
      }
    }
    if (!selected.length) {
      wx.showToast({ title: '先选择要删除的照片', icon: 'none' });
      return;
    }
    if (missingId) {
      this.missingIdToast();
      return;
    }
    wx.showModal({
      title: '删除选中的照片？',
      content: '将删除 ' + selected.length + ' 张照片和对应本地文件，无法恢复。',
      confirmText: '删除',
      confirmColor: '#D92B14',
      success: (res) => {
        if (this.unloaded || !res.confirm) return;
        // 恢复备份后 id 可能是 constructor / __proto__ 等原型键，用无原型对象做分组。
        const byVisit = Object.create(null);
        for (let i = 0; i < selected.length; i++) {
          const item = selected[i];
          if (!byVisit[item.visitId]) byVisit[item.visitId] = [];
          byVisit[item.visitId].push(item.path);
        }
        const ids = Object.keys(byVisit);
        let persistFailed = false;
        let removedCount = 0;
        let failedCount = 0;
        for (let i = 0; i < ids.length; i++) {
          const raw = store.get(ids[i]);
          if (!raw) continue;
          const remove = Object.create(null);
          const paths = byVisit[ids[i]];
          for (let j = 0; j < paths.length; j++) remove[paths[j]] = true;
          const rawPhotos = Array.isArray(raw.photos) ? raw.photos : [];
          // 同段旅程重复登记的同一路径在展示列表里已去重，只算选中的一张；删除时仍一次移除全部重复条目
          const existing = paths.filter((path) => rawPhotos.indexOf(path) >= 0).length;
          if (!existing) continue;
          const photos = rawPhotos.filter((path) => !remove[path]);
          const notes = photoUtil.copyMediaMap(raw.photoNotes);
          const thumbs = photoUtil.copyMediaMap(raw.photoThumbs);
          const favorites = favoriteUtil.prune({ photos: photos, favorites: raw.favorites });
          const cover = raw.cover && photos.indexOf(raw.cover) >= 0 ? raw.cover : '';
          const removedThumbs = [];
          for (let j = 0; j < paths.length; j++) {
            delete notes[paths[j]];
            const thumbPath = ownText(thumbs, paths[j]);
            if (thumbPath) {
              removedThumbs.push(thumbPath);
              delete thumbs[paths[j]];
            }
          }
          store.update(ids[i], { photos: photos, photoNotes: notes, photoThumbs: thumbs, favorites: favorites, cover: cover });
          if (!store.lastWriteOk()) {
            persistFailed = true;
            failedCount += existing;
            continue;
          }
          removedCount += existing;
          // 批量删除只读一次引用表：仍被其他旅程共用的文件保留
          const refs = photoUtil.currentReferences();
          for (let j = 0; j < paths.length; j++) photoUtil.removePhoto(paths[j], refs);
          for (let j = 0; j < removedThumbs.length; j++) photoUtil.removePhoto(removedThumbs[j], refs);
        }
        this.load();
        if (persistFailed) {
          if (removedCount) {
            wx.showModal({
              title: '部分照片未删除',
              content: '已删除 ' + removedCount + ' 张；其余 ' + failedCount + ' 张因本地存储写入失败没有生效，照片文件也已保留。请清理微信存储空间后重试。',
              showCancel: false
            });
          } else {
            this.persistError();
          }
          return;
        }
        if (!removedCount) {
          wx.showToast({ title: '照片已不存在', icon: 'none' });
          return;
        }
        wx.showToast(toastUtil.success('已删除 ' + removedCount + ' 张'));
      }
    });
  },

  photoActions(e) {
    if (this.data.selectMode) return;
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    const photo = visit.photos[index];
    if (!photo || photo.rawIndex == null) return;
    const rawIndex = photo.rawIndex;
    const raw = store.get(visit.id);
    if (!raw || !raw.photos || !raw.photos[rawIndex]) return;
    const isFavorite = favoriteUtil.has(raw, raw.photos[rawIndex]);
    // 示例占位图是包内演示插画，不作为分享图片（与翻页手账/精选/我的页同一口径）
    const isSeed = store.isSeedPhoto(raw.photos[rawIndex]);
    // wx.showActionSheet 最多 6 项：排序/封面收进二级菜单
    const actions = [isFavorite ? '取消精选' : '加入精选', '排序与封面', '写备注'];
    if (wx.showShareImageMenu && !isSeed) actions.push('分享照片');
    actions.push('删除照片');
    wx.showActionSheet({
      itemList: actions,
      success: (res) => {
        const action = actions[res.tapIndex];
        if (action === '加入精选' || action === '取消精选') {
          this.toggleFavorite(e);
        } else if (action === '排序与封面') {
          this.photoOrderActions(e);
        } else if (action === '写备注') {
          this.editPhotoNote(e);
        } else if (action === '分享照片') {
          if (store.isSeedPhoto(raw.photos[rawIndex])) {
            wx.showToast({ title: '示例图片不能分享', icon: 'none' });
            return;
          }
          photoUtil.prepareForAlbum(raw.photos[rawIndex], 'image').then((file) => {
            if (this.unloaded) {
              photoUtil.cleanupAlbumFile(file);
              return;
            }
            wx.showShareImageMenu({
              path: file.path,
              complete: () => photoUtil.cleanupAlbumFile(file)
            });
          }).catch(() => {
            if (!this.unloaded) wx.showToast({ title: '照片暂时无法分享', icon: 'none' });
          });
        } else if (action === '删除照片') {
          this.removeMedia(e);
        }
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('cancel') < 0) wx.showToast({ title: '操作菜单暂时不可用', icon: 'none' });
      }
    });
  },

  photoOrderActions(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    const photo = visit.photos[index];
    if (!photo || photo.rawIndex == null) return;
    const rawIndex = photo.rawIndex;
    const raw = store.get(visit.id);
    if (!raw || !raw.photos || !raw.photos[rawIndex]) return;
    // 前移/后移按当前列表里可见的相邻照片判断与交换（精选筛选下会跳过未精选的照片）
    const prev = visit.photos[index - 1];
    const next = visit.photos[index + 1];
    const actions = [];
    if (prev && prev.rawIndex != null) actions.push('前移一张');
    if (next && next.rawIndex != null) actions.push('后移一张');
    // 封面已被改到别的位置时，排在第一位的照片也要能设为封面
    if (rawIndex > 0 || raw.cover !== raw.photos[rawIndex]) actions.push('设为封面');
    if (!actions.length) {
      wx.showToast({ title: '这张已经是第一张', icon: 'none' });
      return;
    }
    wx.showActionSheet({
      itemList: actions,
      success: (res) => {
        const action = actions[res.tapIndex];
        if (action === '设为封面') this.setPhotoCover(e);
        else this.movePhoto(e, action);
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('cancel') < 0) wx.showToast({ title: '操作菜单暂时不可用', icon: 'none' });
      }
    });
  },

  movePhoto(e, action) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    const photo = visit.photos[index];
    if (!photo || photo.rawIndex == null) return;
    const rawIndex = photo.rawIndex;
    const raw = store.get(visit.id);
    if (!raw || !raw.photos || !raw.photos[rawIndex]) return;
    const neighbor = action === '前移一张' ? visit.photos[index - 1] : visit.photos[index + 1];
    if (!neighbor || neighbor.rawIndex == null) return;
    const target = neighbor.rawIndex;
    const photos = raw.photos.slice();
    if (target < 0 || target >= photos.length || target === rawIndex) return;
    const tmp = photos[target];
    photos[target] = photos[rawIndex];
    photos[rawIndex] = tmp;
    store.update(raw.id, { photos: photos });
    if (!store.lastWriteOk()) {
      this.persistError();
      return;
    }
    this.load();
    wx.showToast({ title: '顺序已调整', icon: 'success' });
  },

  setPhotoCover(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    const photo = visit.photos[index];
    if (!photo || photo.rawIndex == null) return;
    const raw = store.get(visit.id);
    if (!raw || !raw.photos || !raw.photos[photo.rawIndex]) return;
    const cover = raw.photos[photo.rawIndex];
    // 同段旅程重复的同一路径一起去重只留封面那一份，不再 splice 一个副本留下重复项
    const photos = raw.photos.filter((path) => path !== cover);
    photos.unshift(cover);
    store.update(raw.id, { photos: photos, cover: cover });
    if (!store.lastWriteOk()) {
      this.persistError();
      return;
    }
    this.load();
    wx.showToast({ title: '已设为封面', icon: 'success' });
  },

  toggleFavorite(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    const photo = visit.photos[index];
    if (!photo || photo.rawIndex == null) return;
    const raw = store.get(visit.id);
    if (!raw || !raw.photos || !raw.photos[photo.rawIndex]) return;
    const path = raw.photos[photo.rawIndex];
    const added = !favoriteUtil.has(raw, path);
    const favorites = favoriteUtil.toggle(raw, path);
    store.update(raw.id, { favorites: favorites });
    if (!store.lastWriteOk()) {
      this.persistError();
      return;
    }
    this.load();
    wx.showToast({ title: added ? '已加入精选' : '已取消精选', icon: 'success' });
  },

  editPhotoNote(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    const photo = visit.photos[index];
    if (!photo || photo.rawIndex == null) return;
    const raw = store.get(visit.id);
    if (!raw || !raw.photos || !raw.photos[photo.rawIndex]) return;
    const path = raw.photos[photo.rawIndex];
    const notes = photoUtil.copyMediaMap(raw.photoNotes);
    wx.showModal({
      title: '照片备注',
      editable: true,
      content: ownText(notes, path),
      placeholderText: '这一张，想记住什么？',
      confirmText: '保存',
      success: (res) => {
        if (this.unloaded || !res.confirm) return;
        const text = String(res.content || '').trim();
        if (text) notes[path] = text;
        else delete notes[path];
        store.update(raw.id, { photoNotes: notes });
        if (!store.lastWriteOk()) {
          this.persistError();
          return;
        }
        this.load();
        wx.showToast({ title: text ? '备注已保存' : '备注已清除', icon: 'success' });
      }
    });
  },

  previewVideo(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const visit = this.data.visits[vi];
    if (!visit || !visit.videos.length) return;
    const sources = visit.videos.map((v) => ({
      url: photoUtil.resolvePhotoPath(v.src),
      type: 'video',
      poster: v.thumb || undefined
    }));
    if (wx.previewMedia) {
      wx.previewMedia({
        sources: sources,
        current: index,
        fail: () => wx.showToast({ title: '视频暂时无法预览', icon: 'none' })
      });
    } else {
      wx.showToast({ title: '当前微信版本不支持预览视频', icon: 'none' });
    }
  },

  removeMedia(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const index = Number(e.currentTarget.dataset.index);
    const kind = e.currentTarget.dataset.kind;
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    const raw = store.get(visit.id);
    if (!raw) return;
    const isVideo = kind === 'video';
    let rawIndex = index;
    if (isVideo) {
      // 展示列表过滤掉了脏条目并重新编号，删除位置要按视频自带的原始下标取，不能直接用展示下标
      const video = visit.videos[index];
      if (!video || video.rawIndex == null) return;
      rawIndex = video.rawIndex;
      if (!Array.isArray(raw.videos) || rawIndex < 0 || rawIndex >= raw.videos.length) return;
    } else {
      const photo = visit.photos[index];
      if (!photo || photo.rawIndex == null) return;
      rawIndex = photo.rawIndex;
      if (!Array.isArray(raw.photos) || rawIndex < 0 || rawIndex >= raw.photos.length) return;
    }
    wx.showModal({
      title: isVideo ? '删除这段视频？' : '删除这张照片？',
      content: '会同时删除小程序本地保存的文件，无法恢复。',
      confirmText: '删除',
      confirmColor: '#D92B14',
      success: (res) => {
        if (this.unloaded || !res.confirm) return;
        if (isVideo) {
          const rawVideos = Array.isArray(raw.videos) ? raw.videos : [];
          const removed = rawVideos[rawIndex];
          const removedSrc = removed && typeof removed === 'object' && typeof removed.src === 'string' ? removed.src : '';
          // 同段旅程重复登记同一 src 的视频一起移除：只删一条会让视频刷新后仍在、文件因仍被引用而不删
          const videos = rawVideos.filter((item, i) => {
            if (i === rawIndex) return false;
            if (!removedSrc) return true;
            return !(item && typeof item === 'object' && item.src === removedSrc);
          });
          store.update(raw.id, { videos: videos });
          if (!store.lastWriteOk()) {
            this.persistError();
            return;
          }
          // 重复条目可能各自带不同的缩略图文件：一并清理，避免文件泄漏
          if (removed) photoUtil.removeVideo(removed);
          if (removedSrc) {
            for (let i = 0; i < rawVideos.length; i++) {
              const item = rawVideos[i];
              if (i !== rawIndex && item && typeof item === 'object' && item.src === removedSrc) photoUtil.removeVideo(item);
            }
          }
        } else {
          const rawPhotos = Array.isArray(raw.photos) ? raw.photos : [];
          const removed = rawPhotos[rawIndex];
          // 同段旅程重复的同一路径一起移除：只删一个副本会让照片刷新后仍在、文件因仍被引用而不删，备注却已清掉
          const photos = rawPhotos.filter((path) => path !== removed);
          const notes = photoUtil.copyMediaMap(raw.photoNotes);
          const thumbs = photoUtil.copyMediaMap(raw.photoThumbs);
          const favorites = favoriteUtil.prune({ photos: photos, favorites: raw.favorites });
          const cover = raw.cover && photos.indexOf(raw.cover) >= 0 ? raw.cover : '';
          const removedThumb = ownText(thumbs, removed);
          delete notes[removed];
          delete thumbs[removed];
          store.update(raw.id, { photos: photos, photoNotes: notes, photoThumbs: thumbs, favorites: favorites, cover: cover });
          if (!store.lastWriteOk()) {
            this.persistError();
            return;
          }
          photoUtil.removePhoto(removed);
          if (removedThumb) photoUtil.removePhoto(removedThumb);
        }
        this.load();
        wx.showToast({ title: '已删除', icon: 'success' });
      }
    });
  },

  deleteVisit(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    const rawVisit = store.get(visit.id);
    const photoTotal = rawVisit ? photoUtil.effectivePhotos(rawVisit.photos).length : visit.photoCount;
    const videoTotal = rawVisit ? photoUtil.effectiveVideos(rawVisit.videos).length : visit.videoCount;
    const mediaText = photoUtil.mediaCountText(photoTotal, videoTotal);
    wx.showModal({
      title: '删除这段旅程？',
      content: mediaText ? '会同时删除 ' + mediaText + '，无法恢复。' : '会同时删除这段旅程，无法恢复。',
      confirmText: '删除',
      confirmColor: '#D92B14',
      success: (res) => {
        if (this.unloaded || !res.confirm) return;
        const raw = store.get(visit.id);
        const removed = store.remove(visit.id);
        // 确认弹窗期间记录已不在存储里：remove 找不到记录时不会写存储，lastWriteOk 还是此前某次操作的结果，
        // 先判断是否真的删到了记录，再判断写入结果，避免旧的写入失败状态盖住「旅程已不存在」
        if (!removed) {
          // 确认弹窗期间记录已不在存储里：不能当作删除成功
          this.load();
          wx.showToast({ title: '旅程已不存在', icon: 'none' });
          return;
        }
        if (!store.lastWriteOk()) {
          this.persistError();
          return;
        }
        // 清理整段旅程的本地媒体：仍被其他旅程共用的文件会保留，非数组的异常字段也尽量回收
        if (raw) photoUtil.cleanupVisitMedia(raw);
        this.load();
        wx.showToast({ title: '旅程已删除', icon: 'success' });
      }
    });
  },

  editVisitInfo(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    wx.navigateTo({
      url: '/pages/edit/index?visitId=' + encodeURIComponent(visit.id),
      fail: () => wx.showToast({ title: '编辑页暂时不可用', icon: 'none' })
    });
  },

  editVisit(e) {
    const vi = Number(e.currentTarget.dataset.vindex);
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    wx.navigateTo({
      url: '/pages/add/index?visitId=' + encodeURIComponent(visit.id),
      fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
    });
  },

  saveVisitMedia(e) {
    if (this.batchVisitMedia) return;
    const vi = Number(e.currentTarget.dataset.vindex);
    const visit = this.data.visits[vi];
    if (!visit) return;
    if (visit.idMissing) {
      this.missingIdToast();
      return;
    }
    const raw = store.get(visit.id);
    if (!raw) return;
    const jobs = [];
    let photoJobs = 0;
    let videoJobs = 0;
    let missingPhotos = 0;
    let missingVideos = 0;
    // 「精选」筛选下卡片只显示本段旅程里仍在的精选照片（丢失文件与视频都不展示）：保存到相册也只导出这些，
    // 与精选页/批量选择「看到什么导出什么」的口径一致，不把筛选下隐藏的丢失精选算进「将跳过」
    const favoritesOnly = this.data.activeFilter === 'favorites';
    const favoritePaths = favoritesOnly ? favoriteUtil.existing(raw) : [];
    const rawPhotos = photoUtil.effectivePhotos(raw.photos)
      .filter((path) => !favoritesOnly || favoritePaths.indexOf(path) >= 0);
    const rawVideos = favoritesOnly ? [] : photoUtil.effectiveVideos(raw.videos);
    for (let i = 0; i < rawPhotos.length; i++) {
      // 示例占位图是包内演示插画，不是用户媒体，不写进手机相册（与「我的」页导出全部媒体同口径）
      if (store.isSeedPhoto(rawPhotos[i])) continue;
      // 本机文件已丢失（恢复备份或清理缓存后）的照片不排进导出任务：与封面/手账的 pathExists 口径一致
      if (!photoUtil.pathExists(rawPhotos[i])) {
        missingPhotos++;
        continue;
      }
      jobs.push({ path: rawPhotos[i], kind: 'image' });
      photoJobs++;
    }
    for (let i = 0; i < rawVideos.length; i++) {
      if (!photoUtil.pathExists(rawVideos[i].src)) {
        missingVideos++;
        continue;
      }
      jobs.push({ path: rawVideos[i].src, kind: 'video' });
      videoJobs++;
    }
    const missingText = photoUtil.missingMediaText(missingPhotos, missingVideos);
    if (!jobs.length) {
      if (missingText) {
        wx.showModal({
          title: '媒体文件不在本机',
          content: '这段旅程的 ' + missingText + '文件不在本机，无法导出到手机相册。文件可能在恢复备份或清理缓存后丢失，可以在城市相册里删除这些记录。',
          showCancel: false,
          confirmText: '知道了'
        });
      } else {
        wx.showToast({ title: '这段旅程没有可保存的媒体', icon: 'none' });
      }
      return;
    }
    // 隐私授权、确认弹窗与逐项保存期间都持有锁，连点不会同时跑两份导出
    this.batchVisitMedia = true;
    const release = () => { this.batchVisitMedia = false; };
    privacyUtil.ensureAuthorized(privacyUtil.albumHint(photoJobs, videoJobs)).then((ok) => {
      if (!ok || this.unloaded) {
        release();
        return;
      }
      wx.showModal({
        title: '保存到手机相册',
        content: '将保存 ' + photoUtil.mediaCountText(photoJobs, videoJobs) + '。' +
          (missingText ? '另有 ' + missingText + '的文件不在本机，将跳过。' : ''),
      confirmText: '保存',
      success: (res) => {
        if (!res.confirm || this.unloaded) {
          release();
          return;
        }
        let index = 0;
        let saved = 0;
        let failed = 0;
        const generation = ++exportGeneration;
        const hideOwnLoading = () => {
          if (generation === exportGeneration) wx.hideLoading();
        };
        wx.showLoading({ title: '保存到相册', mask: true });
        const finish = () => {
          hideOwnLoading();
          release();
          if (this.unloaded) return;
          wx.showToast(toastUtil.batchResult(saved, failed, '项'));
        };
        const next = () => {
          if (this.unloaded) {
            release();
            hideOwnLoading();
            return;
          }
          if (index >= jobs.length) {
            finish();
            return;
          }
          const job = jobs[index++];
          photoUtil.prepareForAlbum(job.path, job.kind)
            .then((file) => {
              if (this.unloaded) {
                release();
                photoUtil.cleanupAlbumFile(file);
                hideOwnLoading();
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
                  if (this.unloaded) {
                    release();
                    hideOwnLoading();
                    return;
                  }
                  if (privacyUtil.explain(err, job.kind === 'video' ? 'saveVideoToPhotosAlbum' : 'saveImageToPhotosAlbum')) {
                    release();
                    hideOwnLoading();
                    return;
                  }
                  const msg = (err && err.errMsg) || '';
                  if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
                    release();
                    hideOwnLoading();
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
      },
      fail: release
      });
    });
  },

  goFlipbook() {
    const d = this.data;
    let url = '/pages/flipbook/index?countryId=' + encodeURIComponent(d.countryId) +
      '&place=' + encodeURIComponent(d.place) +
      '&countryZh=' + encodeURIComponent(d.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(d.provinceCode || '');
    if (d.activeYear && d.activeYear !== 'all') url += '&filterYear=' + encodeURIComponent(d.activeYear);
    if (d.activeDistrict) url += '&district=' + encodeURIComponent(d.activeDistrict);
    if (d.lon != null && d.lat != null) url += '&lon=' + d.lon + '&lat=' + d.lat;
    if (this.fromShare) url += '&from=share';
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '翻页手账暂时不可用', icon: 'none' })
    });
  },

  setDistrict(name) {
    if (this.data.selectMode) return;
    const next = this.data.activeDistrict === name ? '' : name;
    this.setData({ activeDistrict: next, activeYear: 'all', activeFilter: 'all' });
    this.load(true);
  },

  selectDistrict(e) {
    this.setDistrict(String((e.currentTarget.dataset && e.currentTarget.dataset.name) || ''));
  },

  showMapInfo() {
    wx.showModal({
      title: '地图数据说明',
      content: '行政边界与十段线来自国家地理信息公共服务平台（天地图）官方行政区划数据，审图号 ' + config.MAP_REVIEW_NUMBER + '；背景为本地生成的装饰底纹，不含地理数据。地图仅用于旅行足迹展示，不作为导航、测绘或行政区划依据。部分区划官方数据未提供独立边界。',
      showCancel: false,
      confirmText: '知道了'
    });
  },

  onMapDistrict(e) {
    this.setDistrict(String((e.detail && e.detail.name) || ''));
  },

  goAdd() {
    const d = this.data;
    const cid = chinaUtil.countryCode(d.countryId);
    if (cid && cid !== '156' && cid !== '158') {
      wx.showToast({ title: '当前版本只记录中国旅程', icon: 'none' });
      return;
    }
    const place = d.activeDistrict || d.place;
    let url = '/pages/add/index?countryId=' + encodeURIComponent(d.countryId) +
      '&place=' + encodeURIComponent(place) +
      '&provinceCode=' + encodeURIComponent(d.provinceCode || '') +
      '&prefecture=' + encodeURIComponent(this.prefecture ? this.prefecture.name : d.place);
    if (d.lon != null && d.lat != null) url += '&lon=' + d.lon + '&lat=' + d.lat;
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '添加页暂时不可用', icon: 'none' })
    });
  },

  goPoster() {
    const d = this.data;
    let url = '/pages/poster/index?countryId=' + encodeURIComponent(d.countryId) +
      '&place=' + encodeURIComponent(d.place) +
      '&countryZh=' + encodeURIComponent(d.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(d.provinceCode || '');
    if (d.activeYear && d.activeYear !== 'all') url += '&filterYear=' + encodeURIComponent(d.activeYear);
    if (d.activeDistrict) url += '&district=' + encodeURIComponent(d.activeDistrict);
    if (d.lon != null && d.lat != null) url += '&lon=' + d.lon + '&lat=' + d.lat;
    if (this.fromShare) url += '&from=share';
    wx.navigateTo({
      url: url,
      fail: () => wx.showToast({ title: '海报暂时不可用', icon: 'none' })
    });
  },

  goBack() {
    wx.navigateBack({
      fail: () => wx.switchTab({ url: '/pages/china/index' })
    });
  },

  onShareAppMessage() {
    const d = this.data;
    let path = '/packageCity/pages/city/index?countryId=' + encodeURIComponent(d.countryId) +
      '&place=' + encodeURIComponent(d.place) +
      '&countryZh=' + encodeURIComponent(d.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(d.provinceCode || '');
    if (d.lon != null && d.lat != null) path += '&lon=' + d.lon + '&lat=' + d.lat;
    if (d.activeYear && d.activeYear !== 'all') path += '&filterYear=' + encodeURIComponent(d.activeYear);
    if (d.activeDistrict) path += '&district=' + encodeURIComponent(d.activeDistrict);
    if (d.activeFilter === 'favorites') path += '&filter=favorites';
    path += '&from=share';
    return {
      title: shareTitle(d),
      path: path,
      imageUrl: d.shareImage || undefined
    };
  },

  onShareTimeline() {
    const d = this.data;
    let query = 'countryId=' + encodeURIComponent(d.countryId) +
      '&place=' + encodeURIComponent(d.place) +
      '&countryZh=' + encodeURIComponent(d.countryZh || '') +
      '&provinceCode=' + encodeURIComponent(d.provinceCode || '');
    if (d.lon != null && d.lat != null) query += '&lon=' + d.lon + '&lat=' + d.lat;
    if (d.activeYear && d.activeYear !== 'all') query += '&filterYear=' + encodeURIComponent(d.activeYear);
    if (d.activeDistrict) query += '&district=' + encodeURIComponent(d.activeDistrict);
    if (d.activeFilter === 'favorites') query += '&filter=favorites';
    query += '&from=share';
    return {
      title: shareTitle(d),
      query: query,
      imageUrl: d.shareImage || undefined
    };
  }
});
