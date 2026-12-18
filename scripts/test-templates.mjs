// 模板守卫：WXML 事件处理函数必须在同名 JS 中定义；纯图标可点控件必须有读屏标签；
// 成功图标的 Toast 标题不超过微信 7 字截断上限。
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('miniprogram');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else {
    console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
    failed++;
  }
}

function listFiles(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) listFiles(full, out);
    else out.push(full);
  }
  return out;
}

const wxmlFiles = listFiles(ROOT, []).filter((file) => file.endsWith('.wxml'));

// —— 1. 模板里绑定的事件处理函数在对应页面 / 组件 JS 中存在 ——
const missingHandlers = [];
const handlerRe = /\b(?:bind|catch|capture-bind|capture-catch)[:]?([a-z]+)\s*=\s*"([^"]*)"/g;
for (const wxml of wxmlFiles) {
  const jsFile = wxml.replace(/\.wxml$/, '.js');
  if (!fs.existsSync(jsFile)) continue;
  const tpl = fs.readFileSync(wxml, 'utf8');
  const src = fs.readFileSync(jsFile, 'utf8');
  handlerRe.lastIndex = 0;
  let match;
  while ((match = handlerRe.exec(tpl))) {
    const handler = match[2].trim();
    if (!handler || handler.indexOf('{{') >= 0) continue;
    if (!/^[A-Za-z_$][\w$]*$/.test(handler)) continue;
    const defined = new RegExp('(?:^|[^\\w$])' + handler + '\\s*(?:\\(|:\\s*(?:function\\b|\\())').test(src);
    if (!defined) missingHandlers.push(path.relative(ROOT, wxml) + ':' + handler);
  }
}
check('every wxml event handler resolves to a js function', missingHandlers.length === 0, missingHandlers.join(', '));

// —— 2. 纯图标可点的控件（删除 / 清除 / 翻页按钮、可点的图片）必须有 aria-label ——
const ICON_ONLY_CLASS_RE = /(?:^|-)(?:del|clear|close)$/;
const unlabeled = [];
const tagRe = /<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*)\/?>/g;
for (const wxml of wxmlFiles) {
  const tpl = fs.readFileSync(wxml, 'utf8');
  tagRe.lastIndex = 0;
  let match;
  while ((match = tagRe.exec(tpl))) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] || '';
    const tappable = /\b(?:bindtap|catchtap)\s*=/.test(attrs);
    if (!tappable) continue;
    const classMatch = /\bclass="([^"]*)"/.exec(attrs);
    const tokens = classMatch ? classMatch[1].split(/\s+/).filter((token) => token && token.indexOf('{{') < 0 && token.indexOf('}}') < 0) : [];
    const iconOnly = tag === 'image' || tokens.some((token) => ICON_ONLY_CLASS_RE.test(token) || token === 'hud-btn');
    if (!iconOnly) continue;
    const label = /\baria-label\s*=\s*"([^"]*)"/.exec(attrs);
    if (!label || !label[1].trim()) {
      const cls = tokens.join('.') || tag;
      unlabeled.push(path.relative(ROOT, wxml) + ':' + cls);
    }
  }
}
check('icon-only tap targets declare aria-label', unlabeled.length === 0, unlabeled.join(', '));

// —— 2b. view / text 模拟的文字按钮（bindtap / catchtap）必须有按钮角色或读屏标签，
//       否则读屏只会读成普通文字，不会提示可点按 ——
const plainTextButtons = [];
for (const wxml of wxmlFiles) {
  const tpl = fs.readFileSync(wxml, 'utf8');
  tagRe.lastIndex = 0;
  let match;
  while ((match = tagRe.exec(tpl))) {
    const tag = match[1].toLowerCase();
    if (tag !== 'view' && tag !== 'text') continue;
    const attrs = match[2] || '';
    if (!/\b(?:bindtap|catchtap)\s*=/.test(attrs)) continue;
    const role = /\baria-role\s*=\s*"([^"]*)"/.exec(attrs);
    const label = /\baria-label\s*=\s*"([^"]*)"/.exec(attrs);
    if ((role && role[1].trim()) || (label && label[1].trim())) continue;
    const handlerPath = /\b(?:bindtap|catchtap)\s*=\s*"([^"]*)"/.exec(attrs);
    plainTextButtons.push(path.relative(ROOT, wxml) + ':' + (handlerPath ? handlerPath[1] : tag));
  }
}
check('view/text tap targets declare aria-role="button" or aria-label', plainTextButtons.length === 0, plainTextButtons.join(', '));

// —— 2c. 带 active 选中态的标签 / 胶囊 / 缩略图切换项，读屏标签必须播报当前选中 ——
const silentActive = [];
for (const wxml of wxmlFiles) {
  const tpl = fs.readFileSync(wxml, 'utf8');
  tagRe.lastIndex = 0;
  let match;
  while ((match = tagRe.exec(tpl))) {
    const attrs = match[2] || '';
    if (!/\b(?:bindtap|catchtap)\s*=/.test(attrs)) continue;
    const classMatch = /\bclass="([^"]*)"/.exec(attrs);
    if (!classMatch || !/\?\s*'active'\s*:/.test(classMatch[1])) continue;
    const label = /\baria-label\s*=\s*"([^"]*)"/.exec(attrs);
    if (label && /已选|当前/.test(label[1])) continue;
    const handlerPath = /\b(?:bindtap|catchtap)\s*=\s*"([^"]*)"/.exec(attrs);
    silentActive.push(path.relative(ROOT, wxml) + ':' + (handlerPath ? handlerPath[1] : match[1]));
  }
}
check('active-state tap targets announce selection in aria-label', silentActive.length === 0, silentActive.join(', '));

// —— 2d. 模板花括号必须成对：漏写的 {{ 或多余的 }} 会把表达式源码原样渲染到页面上 ——
const unbalancedTpl = [];
for (const wxml of wxmlFiles) {
  const tpl = fs.readFileSync(wxml, 'utf8');
  const open = (tpl.match(/\{\{/g) || []).length;
  const close = (tpl.match(/\}\}/g) || []).length;
  if (open !== close) unbalancedTpl.push(path.relative(ROOT, wxml) + ' (' + open + '/' + close + ')');
}
check('wxml mustache braces are balanced', unbalancedTpl.length === 0, unbalancedTpl.join(', '));

// —— 3. 关键读屏标签覆盖：日历日期格、照片卡片、旅程卡片、小书卡片带上动态朗读文本 ——
const requiredLabels = [
  ['pages/add/index.wxml', 'aria-label="移除第 {{index + 1}} 张照片"'],
  ['packageCity/pages/city/index.wxml', 'aria-label="删除第 {{pi + 1}} 张照片"'],
  ['packageCity/pages/city/index.wxml', 'aria-label="{{selectMode ? (photo.selected ?'],
  ['pages/journeys/index.wxml', 'aria-label="清除搜索"'],
  ['pages/journeys/index.wxml', 'aria-label="{{trip.place}}'],
  ['pages/highlights/index.wxml', 'aria-label="{{photo.place}}'],
  ['pages/books/index.wxml', 'aria-label="{{item.name}}'],
  ['pages/calendar/index.wxml', "aria-label=\"{{day.day ? day.date + (day.count ?"],
  ['pages/province/index.wxml', "aria-label=\"{{item.name}}，{{item.visited ? '去过' + (item.mediaText ? '，' + item.mediaText : '') : '未去过'}}\""],
  ['pages/insights/index.wxml', 'aria-label="{{year.year}} 年'],
  ['pages/profile/index.wxml', 'aria-label="更换头像"'],
  ['pages/add/index.wxml', 'aria-label="城市或地点"'],
  ['pages/add/index.wxml', 'aria-label="日期"'],
  ['pages/add/index.wxml', 'aria-label="一句话备注（可选）"'],
  ['pages/edit/index.wxml', 'aria-label="城市或地点"'],
  ['pages/edit/index.wxml', 'aria-label="日期"'],
  ['pages/edit/index.wxml', 'aria-label="一句话备注（可选）"'],
  // 年份 / 筛选标签向读屏播报当前选中状态
  ['pages/journeys/index.wxml', "aria-label=\"{{item === '未标日期' ? item : item + ' 年'}}{{activeYear === item ? '，当前已选' : ''}}\""],
  ['packageCity/pages/city/index.wxml', "aria-label=\"精选 {{favoriteCount}} 张照片{{activeFilter === 'favorites' ? '，当前已选' : ''}}\""],
  ['pages/calendar/index.wxml', "aria-label=\"{{item}} 年{{activeYear === item ? '，当前已选' : ''}}\""],
  ['pages/calendar/index.wxml', 'aria-label="翻看 {{activeYear}} 年手账"'],
  ['pages/calendar/index.wxml', 'aria-label="生成 {{activeYear}} 年海报"'],
  ['packageCity/pages/city/index.wxml', "aria-label=\"显示全部{{townLike ? '镇街' : '区县'}}{{!activeDistrict ? '，当前已选' : ''}}\""],
  ['packageCity/pages/city/index.wxml', "aria-label=\"{{activeDistrict === item ? '正在只看' + (townLike ? '镇街' : '区县') + ' ' + item + '，当前已选，点按取消筛选' : (townLike ? '筛选镇街 ' : '筛选区县 ') + item}}\""],
  ['pages/books/index.wxml', "aria-label=\"全部 {{allCount}} 本{{filterProvince === 'all' ? '，当前已选' : ''}}\""],
  ['pages/books/index.wxml', "aria-label=\"筛选 {{item.name}}，{{item.count}} 本{{filterProvince === item.code ? '，当前已选' : ''}}\""],
  ['pages/books/index.wxml', "aria-label=\"按省份{{sortMode === 'province' ? '，当前已选' : ''}}\""],
  ['pages/province/index.wxml', "aria-label=\"筛选{{item.name}}，{{item.count}} 个城市{{activeDirection === item.id ? '，当前已选' : ''}}\""],
  ['pages/flipbook/index.wxml', "aria-label=\"跳转到第 {{item.pageIndex + 1}} 页{{index === item.pageIndex ? '，当前页' : ''}}\""],
  // 翻页手账：照片页长按入口可读且示例图不宣称可保存/分享；纸色胶囊播报当前主题；
  // 无缩略图兜底图标按页型区分且视频不叠两个播放三角
  ['pages/flipbook/index.wxml', 'class="photo-frame" bindlongpress="onLongPress" aria-role="button" aria-label="{{page.seed ? \'示例照片，长按查看更多操作\' : \'照片，长按可查看大图、保存或分享\'}}"'],
  ['pages/flipbook/index.wxml', 'class="video-frame" catchtap="playVideo" catchtouchstart="onVideoTouchStart" bindlongpress="onLongPress" aria-role="button" aria-label="播放视频，长按可保存到相册"'],
  ['pages/flipbook/index.wxml', "aria-label=\"{{index === 0 ? '上一页，已是第一页' : '上一页'}}\""],
  ['pages/flipbook/index.wxml', "aria-label=\"{{index === pages.length - 1 ? '下一页，已是最后一页' : '下一页'}}\""],
  ['packageCity/pages/city/index.wxml', "aria-label=\"{{selectionCount ? '删除已选的 ' + selectionCount + ' 张照片' : '删除已选照片，尚未选择照片'}}\""],
  ['pages/flipbook/index.wxml', 'aria-label="切换纸张主题，当前{{themeLabel}}"'],
  ['pages/flipbook/index.wxml', "{{item.type === 'cover' ? '✦' : (item.type === 'video' ? '▶' : '▤')}}"],
  ['pages/flipbook/index.wxml', "wx:if=\"{{item.type === 'video' && item.thumb}}\">▶"],
  // 首页与我的页的文字按钮读屏角色
  ['pages/china/index.wxml', 'class="add-cta" bindtap="goAdd" aria-role="button"'],
  ['pages/me/index.wxml', 'bindtap="exportAllMedia" aria-role="button"'],
  ['pages/me/index.wxml', 'aria-label="编辑个人资料，当前昵称 {{profileName}}，{{level}}"'],
  // 我的页占用排行：缺 id / 重复 id 的旅程用 wx:key="id" 会键冲突，改按列表项自带的唯一 key 渲染
  ['pages/me/index.wxml', 'wx:for="{{topStorage}}" wx:key="key"'],
  ['pages/welcome/index.wxml', 'class="skip" bindtap="skip" aria-role="button"'],
  // 护照印章与幽灵章点按直达对应省份足迹页，读屏标签与实际去向一致
  ['pages/passport/index.wxml', 'data-code="{{item.code}}" bindtap="openStamp" aria-role="button"'],
  ['pages/passport/index.wxml', 'aria-label="{{item.zh}}印章，{{item.year}}，点按查看省份足迹"'],
  ['pages/passport/index.wxml', 'aria-label="{{item.zh}}，未点亮，点按查看省份足迹"'],
  // 首页地图页脚与画布左下角一致，同时标注审图号与数据来源
  ['components/china-map/index.wxml', "审图号 ' + reviewNumber + ' · ' + (source || '天地图')"],
  // 省份页、城市页地图来源文字必须是完整的模板表达式，读屏标签之外还要有可见的审图号标注
  ['pages/province/index.wxml', "aria-label=\"{{mapReviewNumber ? '审图号 ' + mapReviewNumber + ' · ' + mapSource : '地图边界 · 审图号待填'}}，查看地图数据说明\""],
  ['packageCity/pages/city/index.wxml', "审图号 ' + mapReviewNumber + ' · ' + mapSource : '城市/区县边界 · 非标准地图'}}"],
  // 海报内容全画在画布上：画布要有图片角色与包含地点/日期/统计/备注的读屏说明
  ['pages/poster/index.wxml', 'aria-role="img"'],
  ['pages/poster/index.wxml', "aria-label=\"旅行海报：{{place || '旅行手账'}}{{countryZh ? '，' + countryZh : ''}}{{dateText ? '，' + dateText : ''}}，{{photoCount}} 张照片，{{videoCount}} 段视频，{{tripCount}} 次旅程{{note ? '，' + note : ''}}\""]
];
for (const pair of requiredLabels) {
  const file = path.join(ROOT, pair[0]);
  const src = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  check('aria label present: ' + pair[0] + ' (' + pair[1].slice(0, 28) + ')', src.indexOf(pair[1]) >= 0);
}

// 海报访客态：「这张海报由朋友的本地照片生成」只在从朋友分享进入时显示；本机没有旅程时不能冒充朋友分享
const posterTpl = fs.readFileSync(path.join(ROOT, 'pages/poster/index.wxml'), 'utf8');
check('poster guest card only shows for shared links',
  posterTpl.indexOf('<view class="guest-card" wx:if="{{!invalidLink && guestFromShare}}">') >= 0);

// 读取 showToast 对象字面量里某个属性的表达式（到顶层逗号或右花括号为止）
function propertyExpr(body, name) {
  const re = new RegExp('\\b' + name + '\\s*:');
  const m = re.exec(body);
  if (!m) return '';
  let out = '';
  let quote = '';
  let depth = 0;
  for (let i = m.index + m[0].length; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < body.length) {
        i++;
        out += body[i];
      } else if (ch === quote) {
        quote = '';
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    if (ch === ')' || ch === ']' || ch === '}') {
      if (depth === 0) break;
      depth--;
    }
    if (ch === ',' && depth === 0) break;
    out += ch;
  }
  return out.trim();
}

// 标题是字符串字面量或两个字面量分支的三元表达式时长度可静态确定；含拼接/变量返回 null
function staticTitleLiterals(expr) {
  const direct = /^'([^']*)'$/.exec(expr);
  if (direct) return [direct[1]];
  const ternary = /^[\s\S]*\?\s*'([^']*)'\s*:\s*'([^']*)'$/.exec(expr);
  if (ternary) return [ternary[1], ternary[2]];
  return null;
}

// —— 3c. 日期选择器范围与 china.validDate 口径一致（1900–2100），pick 不到超界日期 ——
const datePickerIssues = [];
for (const wxml of wxmlFiles) {
  const tpl = fs.readFileSync(wxml, 'utf8');
  const pickerRe = /<picker[^>]*\bmode="date"[^>]*>/g;
  let pickerMatch;
  while ((pickerMatch = pickerRe.exec(tpl))) {
    const tag = pickerMatch[0];
    if (!/\bstart="1900-01-01"/.test(tag) || !/\bend="2100-12-31"/.test(tag)) {
      datePickerIssues.push(path.relative(ROOT, wxml));
    }
  }
}
check('date pickers limit range to 1900-01-01..2100-12-31', datePickerIssues.length === 0, datePickerIssues.join(', '));

// —— 4. showToast 使用 success 图标时标题最多 7 个汉字，超长会被微信省略；
//       标题是动态拼接的也无法保证长度，这类提示要改走 utils/toast 生成 ——
const longToasts = [];
const toastRe = /showToast\(\{([\s\S]*?)\}\)/g;
for (const jsFile of listFiles(ROOT, []).filter((file) => file.endsWith('.js'))) {
  const src = fs.readFileSync(jsFile, 'utf8');
  toastRe.lastIndex = 0;
  let match;
  while ((match = toastRe.exec(src))) {
    const body = match[1];
    const iconExpr = propertyExpr(body, 'icon');
    if (iconExpr.indexOf("'success'") < 0) continue;
    const literals = staticTitleLiterals(propertyExpr(body, 'title'));
    if (!literals) {
      longToasts.push(path.relative(ROOT, jsFile) + ':dynamic(' + propertyExpr(body, 'title').slice(0, 30) + ')');
      continue;
    }
    for (const literal of literals) {
      const length = Array.from(literal).length;
      if (length > 7) longToasts.push(path.relative(ROOT, jsFile) + ':' + literal + '(' + length + ')');
    }
  }
}
check('success toast titles are short literals', longToasts.length === 0, longToasts.join(', '));

// —— 4b. showModal 的确认 / 取消按钮文案最多 4 个字符，超过会被微信截断 ——
// 按钮文案可能是普通字面量或三元表达式，逐个检查表达式里的每个字符串字面量；
// 没有任何字面量（全靠变量/模板字符串拼接）的写法无法静态保证长度，也要报出来。
const longModalButtons = [];
for (const jsFile of listFiles(ROOT, []).filter((file) => file.endsWith('.js'))) {
  const src = fs.readFileSync(jsFile, 'utf8');
  const propRe = /\b(confirmText|cancelText)\s*:/g;
  let match;
  while ((match = propRe.exec(src))) {
    let expr = '';
    let quote = '';
    let depth = 0;
    for (let i = propRe.lastIndex; i < src.length; i++) {
      const ch = src[i];
      if (quote) {
        expr += ch;
        if (ch === '\\' && i + 1 < src.length) {
          i++;
          expr += src[i];
        } else if (ch === quote) {
          quote = '';
        }
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        expr += ch;
        continue;
      }
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      if (ch === ')' || ch === ']' || ch === '}') {
        if (depth === 0) break;
        depth--;
      }
      if ((ch === ',' || ch === '\n') && depth === 0) break;
      expr += ch;
    }
    expr = expr.trim();
    const literals = expr.match(/'[^']*'/g) || [];
    const where = path.relative(ROOT, jsFile) + ':' + match[1];
    if (!literals.length || expr.indexOf('`') >= 0) {
      longModalButtons.push(where + ':dynamic(' + expr.slice(0, 30) + ')');
      continue;
    }
    for (let i = 0; i < literals.length; i++) {
      const literal = literals[i].slice(1, -1);
      const length = Array.from(literal).length;
      if (length > 4) longModalButtons.push(where + ':' + literal + '(' + length + ')');
    }
  }
}
check('showModal button labels are at most 4 characters', longModalButtons.length === 0, longModalButtons.join(', '));

// —— 4c. showLoading 标题单行展示，超过 7 个字会被截断：字面量 ≤7 字，动态进度文案必须走 utils/toast 的 loadingTitle ——
const longLoadings = [];
const loadingRe = /showLoading\(\{([\s\S]*?)\}\)/g;
for (const jsFile of listFiles(ROOT, []).filter((file) => file.endsWith('.js'))) {
  const src = fs.readFileSync(jsFile, 'utf8');
  loadingRe.lastIndex = 0;
  let match;
  while ((match = loadingRe.exec(src))) {
    const titleExpr = propertyExpr(match[1], 'title');
    if (titleExpr.indexOf('loadingTitle(') >= 0) continue;
    const literals = staticTitleLiterals(titleExpr);
    const where = path.relative(ROOT, jsFile) + ':showLoading';
    if (!literals) {
      longLoadings.push(where + ':dynamic(' + titleExpr.slice(0, 30) + ')');
      continue;
    }
    for (const literal of literals) {
      const length = Array.from(literal).length;
      if (length > 7) longLoadings.push(where + ':' + literal + '(' + length + ')');
    }
  }
}
check('showLoading titles fit 7 characters or use loadingTitle()', longLoadings.length === 0, longLoadings.join(', '));

// —— 5. e2e 烟测的关键流程缺元素不得静默跳过：默认算失败，只有 --allow-skip 才降级为跳过 ——
const smokeSrc = fs.readFileSync(path.resolve('scripts/e2e-smoke.mjs'), 'utf8');
check('e2e smoke supports --allow-skip', /const ALLOW_SKIP = args\.indexOf\('--allow-skip'\) >= 0/.test(smokeSrc));
check('e2e smoke has no bare skip console.log', (smokeSrc.match(/console\.log\('skip /g) || []).length === 1 && /function skipFlow\(name, reason\) \{[\s\S]*?console\.log\('skip ' \+ name/.test(smokeSrc));
check('e2e smoke routes all three flow skips through skipFlow', (smokeSrc.match(/skipFlow\(/g) || []).length >= 4);

// 帮助页 FAQ 不得出现与分享说明矛盾的绝对表述；护照完成态不再提示「点亮下一个省份 / 还有 0 枚」
const helpTpl = fs.readFileSync(path.join(ROOT, 'pages/help/index.wxml'), 'utf8');
check('help FAQ does not claim media never leaves the phone absolutely',
  helpTpl.indexOf('不需要账号，照片和视频不会离开你的手机') < 0 && helpTpl.indexOf('不会上传服务器') >= 0);
const passportTpl = fs.readFileSync(path.join(ROOT, 'pages/passport/index.wxml'), 'utf8');
check('passport copy switches to completion state',
  passportTpl.indexOf("complete ? '全部省份已点亮'") >= 0 &&
    passportTpl.indexOf("complete ? '已点亮全部省份'") >= 0 &&
    passportTpl.indexOf("{{complete ? '✓' : '＋'}}") >= 0);

// 旅行统计模板：省份数只用国内省份数（不含境外国家），境外国家单独成数；榜单标题取自页面数据，不写死「省份」
const insightsTpl = fs.readFileSync(path.join(ROOT, 'pages/insights/index.wxml'), 'utf8');
check('insights template splits province and foreign country counts',
  insightsTpl.indexOf('点亮 {{stats.countries}}') < 0 &&
    insightsTpl.indexOf('{{stats.provinces}}') >= 0 &&
    insightsTpl.indexOf('stats.foreignCountries') >= 0 &&
    insightsTpl.indexOf('{{year.countryCount}}') < 0 &&
    insightsTpl.indexOf('year.provinceCount') >= 0 &&
    insightsTpl.indexOf('year.foreignCount') >= 0 &&
    insightsTpl.indexOf('{{topCountriesTitle}}') >= 0 &&
    insightsTpl.indexOf('<view class="section-title">去得最多的省份</view>') < 0);

// 日历页年度手账/年度海报入口：只在当年确有照片或视频时出现，避免点进去是空手账
const calendarTpl = fs.readFileSync(path.join(ROOT, 'pages/calendar/index.wxml'), 'utf8');
check('calendar year links only show with media',
  calendarTpl.indexOf('class="year-links" wx:if="{{calendar.photos || calendar.videos}}"') >= 0 &&
    calendarTpl.indexOf('bindtap="openYearBook"') >= 0 &&
    calendarTpl.indexOf('bindtap="openYearPoster"') >= 0);

// 统计页年度行里的手账/海报入口：同样只在有媒体时显示，且用 catchtap 阻止冒泡触发行本身的年度手账跳转
check('insights year links only show with media and stop propagation',
  insightsTpl.indexOf('class="year-link-row" wx:if="{{year.photos || year.videos}}"') >= 0 &&
    insightsTpl.indexOf('catchtap="openYearPoster"') >= 0 &&
    insightsTpl.indexOf('catchtap="openYearBook"') >= 0);

// 全部旅程与城市页的旅程列表：缺 id / 重复 id 的异常旅程用 wx:key="id" 会键冲突，改按列表项自带的唯一 key 渲染
const journeysTpl = fs.readFileSync(path.join(ROOT, 'pages/journeys/index.wxml'), 'utf8');
check('journeys trip list uses unique item key', journeysTpl.indexOf('wx:for-item="trip" wx:key="key"') >= 0);
const cityTpl = fs.readFileSync(path.join(ROOT, 'packageCity/pages/city/index.wxml'), 'utf8');
check('city visit list uses unique item key', cityTpl.indexOf('wx:for-item="visit" wx:for-index="vi" wx:key="key"') >= 0);

// 媒体数量文案只列实际存在的类别：补充横幅 / 编辑页副标题 / 翻页手账书封与结束页 / 城市页摘要与翻页手账入口 /
// 全部旅程摘要 / 小书读屏标签不再固定输出「0 张照片」「0 段视频」
const addTpl = fs.readFileSync(path.join(ROOT, 'pages/add/index.wxml'), 'utf8');
check('add append banner uses media text with empty fallback',
  addTpl.indexOf("existingMediaText ? '原旅程已有 ' + existingMediaText + '，本次添加会追加到原旅程。' : '原旅程还没有照片或视频，本次添加会追加到原旅程。'") >= 0 &&
    addTpl.indexOf('原旅程已有 {{existingPhotoCount}} 张照片、{{existingVideoCount}} 段视频') < 0 &&
    addTpl.indexOf("existingPhotoCount ? '已有 ' + existingPhotoCount + ' 张照片 · ' : ''") >= 0 &&
    addTpl.indexOf("existingVideoCount ? '已有 ' + existingVideoCount + ' 段视频 · ' : ''") >= 0);
const editTpl = fs.readFileSync(path.join(ROOT, 'pages/edit/index.wxml'), 'utf8');
check('edit subtitle uses media text with empty fallback',
  editTpl.indexOf("{{mediaText || '还没有照片或视频'}}") >= 0 &&
    editTpl.indexOf('{{photoCount}} 张照片 · {{videoCount}} 段视频') < 0);
const flipTpl = fs.readFileSync(path.join(ROOT, 'pages/flipbook/index.wxml'), 'utf8');
check('flipbook cover and end pages use media text',
  flipTpl.indexOf('<view class="cover-meta">{{page.mediaText}}</view>') >= 0 &&
    flipTpl.indexOf('{{page.dateRange}} · </text>{{page.mediaText}}</view>') >= 0 &&
    flipTpl.indexOf('{{page.photoCount}} 张照片') < 0);
check('city summary and flipbook entry use media text',
  cityTpl.indexOf("{{visits.length}} 段旅程{{shownMediaText ? ' · ' + shownMediaText : ''}}") >= 0 &&
    cityTpl.indexOf('aria-label="打开 {{place}} 的翻页手账，{{mediaText}}"') >= 0 &&
    cityTpl.indexOf('<view class="flip-sub">把 {{place}} 的 {{mediaText}}，翻成一本小书</view>') >= 0 &&
    cityTpl.indexOf('{{shownPhotos}} 张照片') < 0);
check('journeys summary omits zero media kinds',
  journeysTpl.indexOf("{{total}} 段旅程{{totalPhotos ? ' · ' + totalPhotos + ' 张照片' : ''}}{{totalVideos ? ' · ' + totalVideos + ' 段视频' : ''}}") >= 0);
const booksTpl = fs.readFileSync(path.join(ROOT, 'pages/books/index.wxml'), 'utf8');
check('books aria label omits zero media kinds',
  booksTpl.indexOf("{{item.photoCount ? '，' + item.photoCount + ' 张照片' : ''}}{{item.videoCount ? '，' + item.videoCount + ' 段视频' : ''}}") >= 0 &&
    booksTpl.indexOf('，{{item.photoCount}} 张照片，{{item.videoCount}} 段视频') < 0);
check('books summary omits zero media kinds',
  booksTpl.indexOf("本翻页手账{{mediaText ? ' · ' + mediaText : ''}}") >= 0 &&
    booksTpl.indexOf('{{totalPhotos}} 张照片') < 0);

// 全部旅程最近搜索：只在搜索框为空且确有历史时显示，标签与清空按钮带读屏标签
check('journeys recent searches only show when query is empty and have aria labels',
  journeysTpl.indexOf('class="recent" wx:if="{{!query && recentSearches.length}}"') >= 0 &&
    journeysTpl.indexOf('bindconfirm="onConfirm"') >= 0 &&
    journeysTpl.indexOf('bindtap="useRecent"') >= 0 &&
    journeysTpl.indexOf('aria-label="搜索 {{item}}"') >= 0 &&
    journeysTpl.indexOf('bindtap="clearRecent"') >= 0 &&
    journeysTpl.indexOf('aria-label="清空最近搜索"') >= 0);

// 省份页城市卡片与省直辖县级单位、旅行统计年度行与榜单行：媒体数量文案只列实际存在的类别，
// 只有视频或没有媒体时不再固定输出「0 张照片」
const provinceTpl = fs.readFileSync(path.join(ROOT, 'pages/province/index.wxml'), 'utf8');
check('province city cards only list existing media kinds',
  provinceTpl.indexOf("{{item.tripCount}} 段旅程{{item.mediaText ? ' · ' + item.mediaText : ''}}") >= 0 &&
    provinceTpl.indexOf('{{item.tripCount}} 段旅程 · {{item.photoCount}} 张照片') < 0);
check('province direct chips use media text with lit fallback',
  provinceTpl.indexOf("{{item.visited ? '去过' + (item.mediaText ? '，' + item.mediaText : '') : '未去过'}}") >= 0 &&
    provinceTpl.indexOf("{{item.visited ? (item.mediaText || '已点亮') : '未点亮'}}") >= 0 &&
    provinceTpl.indexOf("item.visited ? item.photoCount + ' 张照片'") < 0);
check('insights year rows only list existing media kinds',
  insightsTpl.indexOf("{{year.mediaText ? ' · ' + year.mediaText : ''}}") >= 0 &&
    insightsTpl.indexOf('· {{year.photos}} 张照片') < 0 &&
    insightsTpl.indexOf("{{year.mediaText ? '，' + year.mediaText : ''}}") >= 0 &&
    insightsTpl.indexOf('，{{year.photos}} 张照片') < 0);
check('insights rank rows only list existing media kinds',
  insightsTpl.indexOf("{{item.journeys}} 段{{item.mediaText ? ' · ' + item.mediaText : ''}}") >= 0 &&
    insightsTpl.indexOf('{{item.journeys}} 段 · {{item.photos}} 张照片') < 0 &&
    insightsTpl.indexOf("item.journeys}} 段旅程{{item.mediaText ? '，' + item.mediaText : ''}}") >= 0 &&
    insightsTpl.indexOf('段旅程，{{item.photos}} 张照片') < 0);

// 不设区地级市（东莞、中山、儋州、嘉峪关）：城市地图与区划筛选把镇/街道称作「镇街」，不再误报「区县」
const cityMapTpl = fs.readFileSync(path.join(ROOT, 'components/city-map/index.wxml'), 'utf8');
check('city page passes townLike to city-map and switches district wording',
  cityTpl.indexOf('town-like="{{townLike}}"') >= 0 &&
    cityTpl.indexOf("点{{townLike ? '镇街' : '区县'}}筛选") >= 0);
check('city-map labels town-level divisions as 镇街 instead of 区县',
  cityMapTpl.indexOf("共 {{districts.length}} 个{{townLike ? '镇街' : '区县'}}") >= 0 &&
    cityMapTpl.indexOf("{{townLike ? '镇街位置' : ") >= 0 &&
    cityMapTpl.indexOf("townLike ? districts.length + ' 个镇街'") >= 0);

// 省份地图按方位筛选：画布读屏标签和底部提示反映当前只看哪个方位的可点城市数
const provinceMapTpl = fs.readFileSync(path.join(ROOT, 'components/province-map/index.wxml'), 'utf8');
check('province page passes focus name and map hint reflects direction filter',
  provinceTpl.indexOf('focus-name="{{activeDirectionName}}"') >= 0 &&
    provinceMapTpl.indexOf("focusDirection !== 'all' ? '省份地图，当前只看' + (focusName || '所选方位') + '，共 ' + focusCount + ' 个城市可点'") >= 0 &&
    provinceMapTpl.indexOf("focusDirection !== 'all' ? '当前只看' + (focusName || '所选方位') + ' · ' + focusCount + ' 个城市可点'") >= 0);

console.log(failed ? '\n' + failed + ' failed' : '\nall passed');
process.exit(failed ? 1 : 0);
