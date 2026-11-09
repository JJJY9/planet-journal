// 生成示例旅程用的原创抽象插画，替换第三方占位照片，避免版权风险。
// 用法：node scripts/build-seed-art.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'miniprogram', 'images', 'seed');
const W = 480;
const H = 600;

function svg(defs, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs>${body}</svg>`;
}
function vignette() {
  return '<rect width="480" height="600" fill="url(#vig)"/>';
}
const defsVig = '<radialGradient id="vig" cx="50%" cy="45%" r="75%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".28"/></radialGradient>';

const arts = {
  bamboo: svg(
    '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#123B36"/><stop offset="1" stop-color="#071E24"/></linearGradient>' + defsVig,
    `<rect width="480" height="600" fill="url(#sky)"/>
     <circle cx="356" cy="128" r="64" fill="#F2E3B6" opacity=".92"/>
     <circle cx="356" cy="128" r="78" fill="none" stroke="#F2E3B6" stroke-opacity=".2" stroke-width="10"/>
     <g fill="#2E7D5B" opacity=".9">
       <rect x="58" y="150" width="26" height="450" rx="13"/><rect x="122" y="86" width="20" height="514" rx="10"/>
       <rect x="186" y="196" width="30" height="404" rx="15"/><rect x="262" y="118" width="18" height="482" rx="9"/>
     </g>
     <g stroke="#8FD6A8" stroke-width="4" opacity=".7">
       <path d="M71 240 L120 226"/><path d="M132 300 L176 286"/><path d="M201 268 L248 250"/><path d="M271 326 L310 312"/>
     </g>
     <g fill="#0B2E28" opacity=".85">
       <path d="M0 520 Q120 470 240 506 T480 486 V600 H0 Z"/>
     </g>${vignette}`
  ),
  coast: svg(
    '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6C7A4"/><stop offset=".55" stop-color="#E88C7A"/><stop offset="1" stop-color="#2F6F7E"/></linearGradient>' +
    '<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2E7F8C"/><stop offset="1" stop-color="#0B2A3A"/></linearGradient>' + defsVig,
    `<rect width="480" height="600" fill="url(#sky)"/>
     <circle cx="150" cy="210" r="58" fill="#FFE3B3"/>
     <path d="M0 300 Q90 270 180 296 T480 288 V600 H0 Z" fill="url(#sea)"/>
     <path d="M0 300 Q90 270 180 296 T480 288" fill="none" stroke="#FFE9C4" stroke-width="5" opacity=".65"/>
     <g stroke="#BFE8E4" stroke-opacity=".55" stroke-width="3">
       <path d="M40 360 H200"/><path d="M280 392 H440"/><path d="M90 436 H300"/><path d="M210 480 H420"/><path d="M30 520 H240"/>
     </g>
     <path d="M0 600 L0 470 Q60 430 130 470 L150 600 Z" fill="#0A1F2B"/>
     <path d="M330 600 L350 430 Q410 400 480 430 L480 600 Z" fill="#0A1F2B"/>${vignette}`
  ),
  fields: svg(
    '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE2A8"/><stop offset="1" stop-color="#F2A65A"/></linearGradient>' + defsVig,
    `<rect width="480" height="600" fill="url(#sky)"/>
     <circle cx="368" cy="150" r="52" fill="#FFF3D6"/>
     <path d="M0 300 Q120 250 240 290 T480 270 V600 H0 Z" fill="#7FA650"/>
     <path d="M0 370 Q140 320 280 360 T480 340 V600 H0 Z" fill="#5C8A3C"/>
     <path d="M0 450 Q120 410 250 440 T480 420 V600 H0 Z" fill="#C98B3A"/>
     <g stroke="#F6D08A" stroke-width="4" opacity=".6">
       <path d="M0 420 Q120 380 250 410 T480 388"/><path d="M0 500 Q130 465 260 490 T480 470"/>
     </g>
     <g fill="#4A2F1B"><rect x="96" y="360" width="70" height="46"/><path d="M88 360 L131 330 L174 360 Z"/><rect x="118" y="382" width="16" height="24" fill="#F4D08A"/></g>
     <g stroke="#3F6B2A" stroke-width="3" opacity=".55">
       <path d="M320 470 L336 440"/><path d="M360 500 L378 468"/><path d="M250 540 L266 508"/>
     </g>${vignette}`
  ),
  leaf: svg(
    '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#173B2E"/><stop offset="1" stop-color="#08211D"/></linearGradient>' + defsVig,
    `<rect width="480" height="600" fill="url(#bg)"/>
     <g transform="translate(240 300)">
       <g fill="#3E8E63" opacity=".95">
         <ellipse cx="0" cy="-100" rx="70" ry="150" transform="rotate(-18)"/>
         <ellipse cx="0" cy="-100" rx="70" ry="150" transform="rotate(42)" opacity=".8"/>
         <ellipse cx="0" cy="-100" rx="70" ry="150" transform="rotate(102)" opacity=".65"/>
       </g>
       <g stroke="#BFE8C8" stroke-width="4" opacity=".55">
         <path d="M0 130 L-30 -220"/><path d="M-12 60 L-70 -80"/><path d="M-8 10 L50 -60"/><path d="M-14 90 L-60 20"/>
       </g>
     </g>
     <circle cx="96" cy="120" r="34" fill="#F2C94C" opacity=".85"/>
     <circle cx="386" cy="500" r="22" fill="#F2994A" opacity=".7"/>${vignette}`
  ),
  nyc: svg(
    '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#241B4A"/><stop offset=".6" stop-color="#3B2A63"/><stop offset="1" stop-color="#0E1733"/></linearGradient>' + defsVig,
    `<rect width="480" height="600" fill="url(#sky)"/>
     <circle cx="110" cy="120" r="46" fill="#FFE1A8"/>
     <g fill="#0C1730">
       <rect x="20" y="330" width="74" height="270"/><rect x="110" y="280" width="58" height="320"/>
       <rect x="184" y="360" width="86" height="240"/><rect x="286" y="240" width="62" height="360"/>
       <rect x="364" y="320" width="96" height="280"/>
     </g>
     <g fill="#F2C94C" opacity=".8">
       <rect x="34" y="350" width="10" height="14"/><rect x="58" y="350" width="10" height="14"/><rect x="34" y="382" width="10" height="14"/>
       <rect x="124" y="300" width="8" height="12"/><rect x="146" y="300" width="8" height="12"/><rect x="124" y="330" width="8" height="12"/>
       <rect x="300" y="262" width="8" height="12"/><rect x="322" y="262" width="8" height="12"/><rect x="300" y="294" width="8" height="12"/>
       <rect x="386" y="340" width="10" height="14"/><rect x="412" y="340" width="10" height="14"/><rect x="438" y="370" width="10" height="14"/>
     </g>
     <g stroke="#8A7BD6" stroke-width="3" opacity=".5"><path d="M0 470 H480"/><path d="M0 520 H480"/></g>${vignette}`
  )
};

fs.mkdirSync(DIR, { recursive: true });
for (const key of Object.keys(arts)) {
  await sharp(Buffer.from(arts[key])).jpeg({ quality: 84 }).toFile(path.join(DIR, key + '.jpg'));
  console.log(key, fs.statSync(path.join(DIR, key + '.jpg')).size);
}
