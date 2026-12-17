// 中国省级足迹统计：纯函数，供省级页面和测试复用
function own(map, key) {
  if (!map || key === null || key === undefined) return undefined;
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

function uniquePlaces(visits, countryId, aliases) {
  const set = Object.create(null);
  for (let i = 0; i < visits.length; i++) {
    const v = visits[i];
    if (!v) continue;
    // 缺失国家编码的旧旅程与数值 0/NaN、字符串 '0'、对象/布尔/数组等异常编码按国内（156）口径处理，
    // 与 china.countryCode / provinceForVisit 一致（对象不能 String 成 '[object Object]' 被当成境外）
    const cid = v.countryId;
    let raw = '';
    if (typeof cid === 'string') raw = cid.trim();
    else if (typeof cid === 'number' && isFinite(cid) && cid !== 0) raw = String(cid);
    const effective = raw === '' || raw === '0' || raw === 'NaN' ? '156' : raw;
    if (effective !== countryId) continue;
    // 异常存储里地点可能是对象/数字：只认字符串，不把 [object Object] 计入未归类城市
    if (typeof v.place !== 'string') continue;
    const place = v.place.trim();
    if (!place) continue;
    if (aliases && aliases.indexOf(place) < 0) continue;
    set[place] = true;
  }
  return set;
}

// 只保留能归到该省的旅程地点：与 provinceForVisit 的省份口径一致，
// 跨省同名简称（平山、开平…）在 provinceForVisit 里是未归类，不能经旧城市表点亮某个省
function placesForProvince(names, code, provinceByPlace, placeProvinces) {
  const set = Object.create(null);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const resolved = own(placeProvinces, name);
    if (resolved) {
      if (resolved[code]) set[name] = true;
    } else if (own(provinceByPlace, name) === code) {
      set[name] = true;
    }
  }
  return set;
}

function toCity(city, visitedSet, countryId, countryZh, provinceCode, provinceByPlace, placeProvinces) {
  let visited = false;
  const names = [city.name];
  if (city.aliases) {
    for (let i = 0; i < city.aliases.length; i++) names.push(city.aliases[i]);
  }
  for (let i = 0; i < names.length; i++) {
    if (!visitedSet[names[i]]) continue;
    const resolved = placeProvinces && own(placeProvinces, names[i]);
    if (resolved && provinceCode) {
      if (!resolved[provinceCode]) continue;
    } else {
      const fallback = own(provinceByPlace, names[i]);
      if (fallback && provinceCode && fallback !== provinceCode) continue;
    }
    visited = true;
    break;
  }
  return {
    name: city.name,
    lon: city.lon,
    lat: city.lat,
    visited: visited,
    countryId: countryId,
    countryZh: countryZh
  };
}

function buildStats(visits, options) {
  const list = visits || [];
  const opts = options || {};
  const order = opts.order || [];
  const names = opts.names || {};
  const cityProvince = opts.cityProvince || {};
  const citiesByProvince = opts.citiesByProvince || {};
  const municipalities = opts.municipalities || {};
  const specials = opts.specials || [];
  const provinceByPlace = opts.provinceByPlace || {};
  const placeProvinces = opts.placeProvinces || {};
  const provinceByVisit = opts.provinceByVisit || null;
  const cnPlaces = uniquePlaces(list, '156');
  const cnNames = Object.keys(cnPlaces);
  const touchedProvince = Object.create(null);
  if (provinceByVisit) {
    for (let i = 0; i < provinceByVisit.length; i++) {
      if (provinceByVisit[i]) touchedProvince[provinceByVisit[i]] = true;
    }
  } else {
    for (let i = 0; i < cnNames.length; i++) {
      const code = own(provinceByPlace, cnNames[i]) || own(cityProvince, cnNames[i]);
      if (code) touchedProvince[code] = true;
    }
  }
  const provinces = [];
  const unknown = Object.create(null);
  let visitedProvinceCount = 0;
  let visitedCityCount = 0;

  for (let i = 0; i < order.length; i++) {
    const code = order[i];
    const cities = own(citiesByProvince, code) || [];
    // 调用方逐条给出归属结果时，只用归到该省的地点参与城市点亮，与 touchedProvince / 护照印章口径一致
    const provincePlaces = provinceByVisit
      ? placesForProvince(cnNames, code, provinceByPlace, placeProvinces)
      : cnPlaces;
    const stats = cities.map((city) => toCity(city, provincePlaces, '156', '中国', code, provinceByPlace, placeProvinces));
    let visited = 0;
    for (let j = 0; j < stats.length; j++) if (stats[j].visited) visited++;
    // 直辖市的主城可能没有被直接访问，但访问过它的区县也应点亮
    if (own(municipalities, code) && touchedProvince[code] && visited === 0 && stats.length) {
      stats[0].visited = true;
      visited = 1;
    }
    const touched = touchedProvince[code] || visited > 0;
    visitedCityCount += visited;
    if (touched) visitedProvinceCount++;
    provinces.push({
      code: code,
      name: own(names, code) || code,
      total: stats.length,
      visited: visited,
      touched: touched,
      progress: stats.length ? visited / stats.length : 0,
      cities: stats
    });
  }

  for (let i = 0; i < specials.length; i++) {
    const special = specials[i];
    const countryId = String(special.countryId || '');
    const places = uniquePlaces(list, countryId, special.aliases);
    // 台湾旅程可能以 156 或 158 保存，统一按解析结果归入台湾。
    // 地点为空的港澳台旅程仍算到过该省（与 stampList / 旅行统计口径一致），只是不点亮任何城市。
    let matched = false;
    if (provinceByVisit) {
      for (let j = 0; j < list.length; j++) {
        if (provinceByVisit[j] !== special.code) continue;
        matched = true;
        // 异常存储里地点可能是对象/数字：只认字符串，不把 [object Object] 当成地名计入
        const rawPlace = list[j] && list[j].place;
        const place = typeof rawPlace === 'string' ? rawPlace.trim() : '';
        if (place) places[place] = true;
      }
    } else {
      const extraPlaces = Object.keys(provinceByPlace);
      for (let j = 0; j < extraPlaces.length; j++) {
        if (own(provinceByPlace, extraPlaces[j]) === special.code) places[extraPlaces[j]] = true;
      }
    }
    const cities = special.cities || [];
    const stats = cities.map((city) => toCity(city, places, countryId, special.countryZh || '', special.code, provinceByPlace, placeProvinces));
    let visited = 0;
    for (let j = 0; j < stats.length; j++) if (stats[j].visited) visited++;
    const placeList = Object.keys(places);
    const touched = matched || visited > 0 || placeList.some((place) => {
      const set = own(placeProvinces, place);
      return set ? !!set[special.code] : own(provinceByPlace, place) === special.code;
    });
    // 只填「台湾」「台湾省」这类省级名称的旅程只点亮省份，不能借主城兜底把台北点亮；
    // 空地点旅程同样只点亮省份
    const generic = special.provinceAliases || [];
    const provinceOnly = generic.length > 0 && placeList.length > 0 &&
      placeList.every((place) => generic.indexOf(place) >= 0);
    if (!visited && touched && stats.length && placeList.length > 0 && !provinceOnly) {
      // 区县名/旧别名没有直接命中城市表时，按解析出的地级市点亮对应城市（如台北中正区）；
      // 只有单一城市的港澳才退回用主城兜底，台湾未识别的县市（如花莲县）不能凭空点亮台北
      const prefList = opts.prefectureByVisit || [];
      for (let j = 0; j < stats.length && !visited; j++) {
        for (let k = 0; k < prefList.length; k++) {
          const pref = prefList[k];
          if (pref && pref.code === special.code && pref.name === stats[j].name) {
            stats[j].visited = true;
            visited = 1;
            break;
          }
        }
      }
      if (!visited && stats.length === 1) {
        stats[0].visited = true;
        visited = 1;
      }
    }
    visitedCityCount += visited;
    if (touched) visitedProvinceCount++;
    provinces.push({
      code: special.code,
      name: special.name,
      total: stats.length,
      visited: visited,
      touched: touched,
      progress: stats.length ? visited / stats.length : 0,
      cities: stats
    });
  }

  // 只把中国大陆里无法归到省份的城市列为未归类，港澳别名不算未归类
  const specialAliases = Object.create(null);
  for (let i = 0; i < specials.length; i++) {
    if (String(specials[i].countryId) !== '156') continue;
    const aliases = specials[i].aliases || [];
    for (let j = 0; j < aliases.length; j++) specialAliases[aliases[j]] = true;
  }
  for (let i = 0; i < cnNames.length; i++) {
    const key = cnNames[i];
    const resolved = own(placeProvinces, key);
    if (resolved && Object.keys(resolved).length) continue;
    // 调用方逐条给出归属结果（china.buildStats）时以它为准：歧义区县简称（西湖、江北）
    // 已被 provinceForVisit 判为未归类，不能再被旧的省市映射表挡在未归类名单外
    if (provinceByVisit) {
      unknown[key] = true;
      continue;
    }
    if (!own(cityProvince, key) && !own(provinceByPlace, key) && !own(specialAliases, key)) unknown[key] = true;
  }

  return {
    provinces: provinces,
    visitedProvinceCount: visitedProvinceCount,
    visitedCityCount: visitedCityCount,
    unknownCities: Object.keys(unknown)
  };
}

module.exports = {
  buildStats
};
