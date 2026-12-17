// 海报画布布局：以 375pt 屏宽（画布 702×1100rpx ≈ 351×550px）为设计基准，
// 纵向坐标与字号随画布高度等比缩放，小屏上照片、备注与页脚不再重叠。
const DESIGN_HEIGHT = 550;

function r2(value) {
  return Math.round(value * 100) / 100;
}

function digits(value) {
  return String(Math.max(0, Math.floor(Number(value) || 0))).length;
}

// 统计行三段（照片/视频/旅程）的横向位置：数字位数变多时标签与后面的列依次右移，
// 三位数及以上的照片/视频/旅程数不再与右侧文字重叠；1~2 位数保持基准版面不变。
function statsColumns(counts, scale) {
  const s = Number(scale) > 0 ? Number(scale) : 1;
  const px = (value) => r2(value * s);
  const c = counts || {};
  const valueWidth = (n) => px(digits(n) <= 2 ? 20 : digits(n) * 10.5 + 6);
  const labelWidth = px(34);
  const photoLabel = Math.max(px(30), valueWidth(c.photo));
  const videoValue = Math.max(px(92), r2(photoLabel + labelWidth + px(16)));
  const videoLabel = r2(videoValue + Math.max(px(20), valueWidth(c.video)));
  const tripValue = Math.max(px(186), r2(videoLabel + labelWidth + px(18)));
  const tripLabel = r2(tripValue + Math.max(px(20), valueWidth(c.trip)));
  return {
    photoLabel: photoLabel,
    videoValue: videoValue,
    videoLabel: videoLabel,
    tripValue: tripValue,
    tripLabel: tripLabel
  };
}

// 画布单行文字按可用宽度截断加省略号：按码点截断不拆开代理对/表情，
// measure 传 (value) => 宽度；未超宽或宽度不可用时原样返回
function fitText(text, maxWidth, measure) {
  const chars = Array.from(String(text == null ? '' : text));
  const full = chars.join('');
  const limit = Number(maxWidth) > 0 ? Number(maxWidth) : 0;
  if (!chars.length || !limit || typeof measure !== 'function' || measure(full) <= limit) return full;
  while (chars.length > 1 && measure(chars.join('') + '…') > limit) chars.pop();
  return chars.join('') + '…';
}

function layout(W, H, opts) {
  opts = opts || {};
  const extras = Math.max(0, Math.min(2, Math.floor(Number(opts.extras) || 0)));
  const hasNote = !!opts.hasNote;
  const height = Number(H) > 0 ? Number(H) : DESIGN_HEIGHT;
  const s = height / DESIGN_HEIGHT;
  const px = (value) => r2(value * s);

  const pad = px(34);
  const maxTextWidth = Math.max(0, r2(W - pad * 2));

  const brandSize = px(10);
  const brandY = px(42);
  const titleSize = px(34);
  const titleY = px(86);
  const subSize = px(13);
  const subY = px(108);
  const accentY = px(126);
  const accentW = px(36);
  const accentH = px(3);
  const statsY = px(158);
  const statsSize = px(18);
  const statsSubSize = px(11);
  const statOffsets = statsColumns({}, s);

  const photoX = pad;
  const photoY = px(196);
  const photoW = Math.max(0, r2(W - pad * 2));
  const frameRadius = px(12);
  const frameInset = px(9);
  const frameShadowBlur = px(22);
  const frameShadowY = px(12);
  const innerRadius = px(7);
  const placeholderMarkSize = px(42);

  const smallH = px(70);
  const smallGap = px(9);
  const smallInset = px(5);
  const smallRadius = px(7);
  const smallImgRadius = px(4);
  const smallW = Math.max(0, r2((photoW - smallGap * 2) / 3));

  const footerSize = px(12);
  const footerY = px(506);
  const footerSubSize = px(9);
  const footerSubY = px(526);
  const footerMarkY = px(524);
  // 页脚右下角有「✦」角标：署名行右侧让出约两个字号宽度，长地名/长昵称截断后不压住角标
  const footerSubMaxWidth = Math.max(0, r2(maxTextWidth - footerSubSize * 2));
  const noteSize = px(13);

  // 页脚第一行文字顶部之上留出空白，作为内容区下边界。
  const contentLimit = px(506 - 12 - 6);
  const noteAscent = px(13);
  const noteGap = px(8);
  const mainGap = px(16);

  let smallY = 0;
  let mainH;
  let noteY = contentLimit;
  if (extras > 0) {
    const smallBottom = hasNote ? contentLimit - noteAscent - noteGap : contentLimit;
    smallY = r2(smallBottom - smallH);
    mainH = Math.min(height * 0.34, smallY - mainGap - photoY);
  } else {
    const mainBottomLimit = hasNote ? contentLimit - noteAscent - px(10) : contentLimit;
    mainH = Math.min(height * 0.34, mainBottomLimit - photoY);
  }
  mainH = Math.max(px(40), r2(mainH));
  if (hasNote) {
    noteY = extras > 0 ? contentLimit : Math.min(photoY + mainH + px(34), contentLimit);
  }

  return {
    scale: r2(s),
    pad: pad,
    maxTextWidth: maxTextWidth,
    brandSize: brandSize,
    brandY: brandY,
    titleSize: titleSize,
    titleY: titleY,
    subSize: subSize,
    subY: subY,
    accentY: accentY,
    accentW: accentW,
    accentH: accentH,
    statsY: statsY,
    statsSize: statsSize,
    statsSubSize: statsSubSize,
    statOffsets: statOffsets,
    photoX: photoX,
    photoY: photoY,
    photoW: photoW,
    photoH: mainH,
    frameRadius: frameRadius,
    frameInset: frameInset,
    frameShadowBlur: frameShadowBlur,
    frameShadowY: frameShadowY,
    innerRadius: innerRadius,
    placeholderMarkSize: placeholderMarkSize,
    smallW: smallW,
    smallH: smallH,
    smallY: smallY,
    smallGap: smallGap,
    smallInset: smallInset,
    smallRadius: smallRadius,
    smallImgRadius: smallImgRadius,
    noteSize: noteSize,
    noteY: noteY,
    footerSize: footerSize,
    footerY: footerY,
    footerSubSize: footerSubSize,
    footerSubY: footerSubY,
    footerSubMaxWidth: footerSubMaxWidth,
    footerMarkY: footerMarkY,
    extras: extras
  };
}

module.exports = { layout: layout, statsColumns: statsColumns, fitText: fitText, DESIGN_HEIGHT: DESIGN_HEIGHT };
