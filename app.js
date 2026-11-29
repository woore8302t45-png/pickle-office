/* ============================================================================
   합동 비서실 · Pickle Office  —  app.js
   ----------------------------------------------------------------------------
   · 오피스 맵(로비 / 회의실 / 작업실) 위에서 자음 캐릭터가 걸어 다닙니다.
   · 실시간 동기화는 Firebase Realtime Database(선택) 또는 내장 데모 모드로 동작합니다.
   · Firebase 설정은 firebase-config.js 한 곳에만 있으면 됩니다. (README 참고)
   ============================================================================ */

import { FIREBASE_CONFIG } from './firebase-config.js';

/* ---------------------------------------------------------------- 1. 기본값 */

const CW = 1000;               // 맵 논리 좌표 폭
const CH = 700;                // 맵 논리 좌표 높이
const SPEED = 200;             // 이동 속도 (초당 논리 px)
const BUBBLE_MS = 4200;        // 말풍선 노출 시간
const SYNC_MS = 110;           // 위치 동기화 주기
const SDK_VERSION = '10.12.2';
const SDK_APP = `https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-app.js`;
const SDK_DB = `https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-database.js`;
const DB_ROOT = 'pickleOffice/v1';

const KEY_PROFILE = 'pickleOffice.profile.v1';
const KEY_DB = 'pickleOffice.db.v1';
const KEY_UID = 'pickleOffice.uid.v1';

const GLYPHS = [
  { id: 'ㅇ', name: '이응' },
  { id: 'ㄱ', name: '기역' },
  { id: 'ㄴ', name: '니은' },
  { id: 'ㅁ', name: '미음' },
  { id: 'ㅅ', name: '시옷' },
  { id: 'ㅈ', name: '지읒' },
  { id: 'ㅎ', name: '히읗' }
];

const COLORS = [
  '#C8A2FF', '#7ED9BB', '#FF9C8A', '#87BEFF', '#FFCD6E',
  '#F79BC4', '#A8C482', '#9AD9E8', '#FFB98A', '#C3C8EC'
];

const STATUSES = [
  { id: 'work', label: '작업 중' },
  { id: 'idle', label: '대기' },
  { id: 'meet', label: '회의 중' }
];

const ROOMS = [
  { id: 'lobby', name: '로비 · 라운지', short: '로비' },
  { id: 'meeting', name: '회의실', short: '회의실' },
  { id: 'work', name: '작업실', short: '작업실' }
];

const CREAM = '#FFFDF6';
const INK = '#2D2638';

/* ---------------------------------------------------------------- 2. 유틸 */

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function nowMs() { return Date.now(); }

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16)
  ];
}
function rgbToHex(rgb) {
  return '#' + rgb.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
}
function shade(hex, factor) {
  return rgbToHex(hexToRgb(hex).map(v => v * factor));
}
function tint(hex, amount) {
  const c = hexToRgb(hex);
  return rgbToHex(c.map(v => v + (255 - v) * amount));
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function timeLabel(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return hh + ':' + mm;
}

function makeUid() {
  const bytes = new Uint8Array(8);
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return 'u' + Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

function roomById(id) {
  for (let i = 0; i < ROOMS.length; i++) if (ROOMS[i].id === id) return ROOMS[i];
  return ROOMS[0];
}
function statusById(id) {
  for (let i = 0; i < STATUSES.length; i++) if (STATUSES[i].id === id) return STATUSES[i];
  return STATUSES[0];
}

/* ---------------------------------------------------------------- 3. 캐릭터 그림 */

function eyeSVG(x, y, r) {
  const pr = (r * 0.66).toFixed(2);
  return `<g>
    <circle cx="${x}" cy="${y}" r="${r}" fill="#FFFFFF"/>
    <circle cx="${x + 1}" cy="${y + 0.2}" r="${pr}" fill="${INK}"/>
    <circle cx="${x + 1.7}" cy="${(y - r * 0.42).toFixed(2)}" r="${(r * 0.26).toFixed(2)}" fill="#FFFFFF"/>
  </g>`;
}
function eyesSVG(a, b, c, d, r) { return eyeSVG(a, b, r) + eyeSVG(c, d, r); }
function smileSVG(x, y, w, h) {
  return `<path d="M${x - w / 2} ${y} Q${x} ${y + h} ${x + w / 2} ${y}" fill="none"
    stroke="${INK}" stroke-width="2.3" stroke-linecap="round" opacity="0.92"/>`;
}
function blushSVG(x, y) {
  return `<ellipse cx="${x}" cy="${y}" rx="6.4" ry="3.7" fill="#FF8F9C" opacity="0.5"/>`;
}
function feetSVG(color, y, xs) {
  return xs.map(x => `<ellipse cx="${x}" cy="${y}" rx="9.5" ry="5" fill="${color}"/>`).join('');
}
function shadowSVG(y, ry) {
  return `<ellipse cx="70" cy="${y}" rx="35" ry="${ry || 7}" fill="#4B3A63" opacity="0.12"/>`;
}

/** 자음 몸통 SVG (viewBox 140x150). color: 몸통 색 */
function glyphArt(glyph, color) {
  const deep = shade(color, 0.76);
  const light = tint(color, 0.42);
  const round = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';

  switch (glyph) {
    case 'ㄱ':
      return shadowSVG(136) + feetSVG(deep, 128, [84, 104]) + `
        <path d="M40 48 H82 Q94 48 94 60 V108" ${round} stroke="${deep}" stroke-width="32" transform="translate(0,3)"/>
        <path d="M40 48 H82 Q94 48 94 60 V108" ${round} stroke="${color}" stroke-width="28"/>
        <path d="M40 40.5 H82" ${round} stroke="${light}" stroke-width="4" opacity="0.5"/>
        ${eyesSVG(56, 47, 78, 47, 6.2)}
        ${smileSVG(67, 56, 11, 5)}`;

    case 'ㄴ':
      return shadowSVG(134) + feetSVG(deep, 126, [52, 92]) + `
        <path d="M44 38 V100 Q44 104 48 104 H104" ${round} stroke="${deep}" stroke-width="32" transform="translate(2,3)"/>
        <path d="M44 38 V100 Q44 104 48 104 H104" ${round} stroke="${color}" stroke-width="28"/>
        <path d="M38 44 V100" ${round} stroke="${light}" stroke-width="4" opacity="0.5"/>
        ${eyesSVG(33, 54, 53, 54, 6)}
        ${smileSVG(43, 66, 11, 5)}`;

    case 'ㄷ':
      return shadowSVG(134) + feetSVG(deep, 126, [44, 96]) + `
        <path d="M98 44 H52 Q40 44 40 56 V100 Q40 112 52 112 H98" ${round} stroke="${deep}" stroke-width="30" transform="translate(0,3)"/>
        <path d="M98 44 H52 Q40 44 40 56 V100 Q40 112 52 112 H98" ${round} stroke="${color}" stroke-width="26"/>
        ${eyesSVG(60, 62, 80, 62, 6.2)}
        ${smileSVG(70, 76, 12, 5)}`;

    case 'ㅁ':
      return shadowSVG(138) + feetSVG(deep, 128, [58, 82]) + `
        <rect x="38" y="42" width="64" height="66" rx="12" fill="${CREAM}"/>
        <rect x="38" y="42" width="64" height="66" rx="12" ${round.replace('fill="none" ', 'fill="none" ')} stroke="${deep}" stroke-width="28" transform="translate(0,3)"/>
        <rect x="38" y="42" width="64" height="66" rx="12" fill="none" stroke="${color}" stroke-width="24"/>
        ${eyesSVG(61, 70, 79, 70, 6.3)}
        ${smileSVG(70, 83, 12, 5)}
        ${blushSVG(55, 82)}${blushSVG(85, 82)}`;

    case 'ㅅ':
      return shadowSVG(128) + feetSVG(deep, 120, [36, 104]) + `
        <path d="M70 38 L36 106" ${round} stroke="${deep}" stroke-width="32" transform="translate(0,3)"/>
        <path d="M70 38 L104 106" ${round} stroke="${deep}" stroke-width="32" transform="translate(0,3)"/>
        <path d="M70 38 L36 106" ${round} stroke="${color}" stroke-width="28"/>
        <path d="M70 38 L104 106" ${round} stroke="${color}" stroke-width="28"/>
        ${eyesSVG(62, 60, 78, 60, 6.2)}`;

    case 'ㅈ':
      return shadowSVG(124) + feetSVG(deep, 116, [40, 100]) + `
        <path d="M36 38 H104" ${round} stroke="${deep}" stroke-width="26" transform="translate(0,3)"/>
        <path d="M70 50 L38 104" ${round} stroke="${deep}" stroke-width="30" transform="translate(0,3)"/>
        <path d="M70 50 L102 104" ${round} stroke="${deep}" stroke-width="30" transform="translate(0,3)"/>
        <path d="M36 38 H104" ${round} stroke="${color}" stroke-width="22"/>
        <path d="M70 50 L38 104" ${round} stroke="${color}" stroke-width="26"/>
        <path d="M70 50 L102 104" ${round} stroke="${color}" stroke-width="26"/>
        ${eyesSVG(60, 72, 80, 72, 6)}`;

    case 'ㅎ':
      return shadowSVG(145, 4.5) + feetSVG(deep, 141, [58, 82]) + `
        <rect x="52" y="26" width="36" height="12" rx="6" fill="${deep}" transform="translate(0,2.5)"/>
        <rect x="44" y="48" width="52" height="13" rx="6.5" fill="${deep}" transform="translate(0,2.5)"/>
        <circle cx="70" cy="100" r="30" fill="${CREAM}"/>
        <circle cx="70" cy="100" r="30" fill="none" stroke="${deep}" stroke-width="24"/>
        <rect x="52" y="24" width="36" height="12" rx="6" fill="${color}"/>
        <rect x="44" y="46" width="52" height="13" rx="6.5" fill="${color}"/>
        <circle cx="70" cy="98" r="30" fill="none" stroke="${color}" stroke-width="20"/>
        ${eyesSVG(62, 96, 79, 96, 5.4)}
        ${smileSVG(70, 107, 10, 4.2)}`;

    case 'ㅇ':
    default:
      return shadowSVG(140) + feetSVG(deep, 132, [58, 82]) + `
        <circle cx="70" cy="76" r="34" fill="${CREAM}"/>
        <circle cx="70" cy="78" r="34" fill="none" stroke="${deep}" stroke-width="30"/>
        <circle cx="70" cy="76" r="34" fill="none" stroke="${color}" stroke-width="26"/>
        ${eyesSVG(61, 70, 79, 70, 6.5)}
        ${smileSVG(70, 84, 13, 5)}
        ${blushSVG(55, 85)}${blushSVG(85, 85)}`;
  }
}

function spriteSVG(glyph, color) {
  return `<svg viewBox="0 0 140 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${glyphArt(glyph, color)}</svg>`;
}

/* ---------------------------------------------------------------- 4. 맵 · 이동 */

const WALLS = [
  { x: 408, y: 28, w: 30, h: 264 },
  { x: 408, y: 398, w: 30, h: 272 },
  { x: 436, y: 324, w: 170, h: 30 },
  { x: 714, y: 324, w: 258, h: 30 }
];

const OBSTACLES = [
  // 로비
  { x: 40, y: 94, w: 228, h: 110 },     // 소파
  { x: 140, y: 334, w: 148, h: 74 },    // 커피 테이블
  { x: 56, y: 546, w: 202, h: 88 },     // 안내 데스크
  { x: 332, y: 52, w: 42, h: 72 },      // 화분(위)
  { x: 332, y: 578, w: 42, h: 72 },     // 화분(아래)
  // 회의실
  { x: 560, y: 34, w: 260, h: 63 },     // 화이트보드
  { x: 550, y: 136, w: 300, h: 152 },   // 회의 테이블 + 의자
  { x: 896, y: 34, w: 64, h: 116 },     // 캐비닛
  { x: 932, y: 286, w: 28, h: 28 },     // 화분
  // 작업실
  { x: 484, y: 392, w: 150, h: 73 },    // 데스크 A
  { x: 690, y: 392, w: 150, h: 73 },    // 데스크 B
  { x: 484, y: 540, w: 150, h: 73 },    // 데스크 C
  { x: 690, y: 540, w: 150, h: 73 },    // 데스크 D
  { x: 900, y: 380, w: 44, h: 220 },    // 책장
  { x: 866, y: 616, w: 72, h: 46 },     // 복합기
  { x: 448, y: 626, w: 28, h: 28 }      // 화분
];

const CELL = 14;
const COLS = Math.ceil(CW / CELL);
const ROWS = Math.ceil(CH / CELL);
const PAD = 12;
const walkGrid = new Uint8Array(COLS * ROWS);

function buildWalkGrid() {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cx = c * CELL + CELL / 2;
      const cy = r * CELL + CELL / 2;
      let ok = cx > 32 && cx < CW - 32 && cy > 32 && cy < CH - 32;
      if (ok) {
        for (let i = 0; i < WALLS.length; i++) {
          const w = WALLS[i];
          if (cx > w.x && cx < w.x + w.w && cy > w.y && cy < w.y + w.h) { ok = false; break; }
        }
      }
      if (ok) {
        for (let i = 0; i < OBSTACLES.length; i++) {
          const o = OBSTACLES[i];
          if (cx > o.x - PAD && cx < o.x + o.w + PAD && cy > o.y - PAD && cy < o.y + o.h + PAD) {
            ok = false; break;
          }
        }
      }
      walkGrid[r * COLS + c] = ok ? 1 : 0;
    }
  }
}

function cellIndex(x, y) {
  const c = clamp(Math.floor(x / CELL), 0, COLS - 1);
  const r = clamp(Math.floor(y / CELL), 0, ROWS - 1);
  return r * COLS + c;
}
function canStand(x, y) {
  if (x < 30 || x > CW - 30 || y < 30 || y > CH - 30) return false;
  return walkGrid[cellIndex(x, y)] === 1;
}
function nearestOpenCell(x, y) {
  const r0 = clamp(Math.floor(y / CELL), 0, ROWS - 1);
  const c0 = clamp(Math.floor(x / CELL), 0, COLS - 1);
  for (let radius = 0; radius < 14; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue;
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || c < 0 || r >= ROWS || c >= COLS) continue;
        if (walkGrid[r * COLS + c] === 1) return { r: r, c: c };
      }
    }
  }
  return null;
}

function findPath(sx, sy, tx, ty) {
  const goal = nearestOpenCell(tx, ty);
  if (!goal) return null;
  const start = nearestOpenCell(sx, sy);
  if (!start) return null;

  const total = COLS * ROWS;
  const prev = new Int32Array(total).fill(-1);
  const startIdx = start.r * COLS + start.c;
  const goalIdx = goal.r * COLS + goal.c;
  if (startIdx === goalIdx) {
    return [{ x: tx, y: ty }];
  }

  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  queue[tail++] = startIdx;
  prev[startIdx] = startIdx;

  const dirs = [1, -1, COLS, -COLS];
  while (head < tail) {
    const idx = queue[head++];
    if (idx === goalIdx) break;
    for (let d = 0; d < 4; d++) {
      const n = idx + dirs[d];
      if (n < 0 || n >= total) continue;
      if (walkGrid[n] !== 1 || prev[n] !== -1) continue;
      prev[n] = idx;
      queue[tail++] = n;
    }
  }
  if (prev[goalIdx] === -1) return null;

  // 되짚어 좌표 목록 만들기
  const cells = [];
  let cur = goalIdx;
  let guard = 0;
  while (cur !== startIdx && guard++ < total) {
    cells.push(cur);
    cur = prev[cur];
  }
  cells.push(startIdx);
  cells.reverse();

  const pts = cells.map(i => ({
    x: (i % COLS) * CELL + CELL / 2,
    y: Math.floor(i / COLS) * CELL + CELL / 2
  }));
  if (canStand(tx, ty)) pts.push({ x: tx, y: ty });

  // 직선 구간 압축
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    if (i > 0 && i < pts.length - 1) {
      const a = out[out.length - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(cross) < 0.5) continue;
    }
    out.push(pts[i]);
  }
  return out;
}

function roomAt(x, y) {
  if (x < 424) return 'lobby';
  if (y < 340) return 'meeting';
  return 'work';
}

function randomOpenPoint(roomId) {
  const room = ROOMS.filter(r => r.id === roomId)[0] || ROOMS[0];
  const box = room.id === 'lobby' ? { x1: 60, y1: 220, x2: 395, y2: 520 }
    : room.id === 'meeting' ? { x1: 452, y1: 60, x2: 960, y2: 320 }
      : { x1: 452, y1: 360, x2: 900, y2: 660 };
  for (let i = 0; i < 80; i++) {
    const x = box.x1 + Math.random() * (box.x2 - box.x1);
    const y = box.y1 + Math.random() * (box.y2 - box.y1);
    if (canStand(x, y)) return { x: x, y: y };
  }
  return { x: 205, y: 470 };
}

/* ---------------------------------------------------------------- 5. 상태 */

const state = {
  me: null,                 // { uid, name, glyph, color, status }
  players: new Map(),       // uid -> player
  store: null,
  kind: 'demo',
  dbValue: '',              // 저장된 db URL 또는 config JSON
  chat: [],
  agenda: [],
  tab: 'people',
  scale: 1,
  peopleSig: '',
  presenceReady: false,
  bubbleTimers: new Map(),
  renderedChat: {},
  renderedAgenda: ''
};

const el = {
  mapWrap: null, charLayer: null, rippleLayer: null,
  peopleList: null, roomSummary: null, chatLog: null, agendaList: null,
  myRoom: null, roomCounts: null, meGlyph: null, meName: null, meDot: null,
  connChip: null, connChipText: null, connLabel: null, mapFootNote: null
};

/* ---------------------------------------------------------------- 6. 캐릭터 DOM */

function createPlayerObject(uid, raw) {
  return {
    uid: uid,
    name: raw.name || '피클',
    glyph: raw.glyph || 'ㅇ',
    color: raw.color || COLORS[0],
    status: raw.status || 'work',
    x: raw.x || 205,
    y: raw.y || 470,
    tx: raw.x || 205,
    ty: raw.y || 470,
    room: raw.room || roomAt(raw.x || 205, raw.y || 470),
    facing: 'right',
    walking: false,
    local: false,
    path: null,
    pathIdx: 0,
    lastSync: 0,
    bubble: '',
    bubbleUntil: 0,
    el: null, spriteEl: null, bubbleEl: null, tagEl: null, dotEl: null, faceKey: ''
  };
}

function mountPlayer(p) {
  const node = document.createElement('div');
  node.className = 'char' + (p.local ? ' is-me' : '');
  node.dataset.uid = p.uid;
  node.dataset.facing = p.facing;
  node.innerHTML =
    '<div class="char-inner">' +
    '<div class="char-sprite"></div>' +
    '<div class="char-tag"><span class="status-dot"></span><span class="tag-name"></span></div>' +
    '<div class="char-bubble"></div>' +
    '</div>';
  p.el = node;
  p.spriteEl = $('.char-sprite', node);
  p.tagEl = $('.char-tag', node);
  p.bubbleEl = $('.char-bubble', node);
  p.dotEl = $('.status-dot', node);
  paintPlayer(p);
  el.charLayer.appendChild(node);
  placePlayer(p);
}

function paintPlayer(p) {
  const faceKey = p.glyph + p.color;
  if (p.faceKey === faceKey) {
    updateTag(p);
    return;
  }
  p.faceKey = faceKey;
  p.spriteEl.innerHTML = spriteSVG(p.glyph, p.color);
  updateTag(p);
}

function updateTag(p) {
  if (!p.tagEl) return;
  $('.tag-name', p.tagEl).textContent = p.name;
  p.dotEl.dataset.status = p.status;
  p.dotEl.title = statusById(p.status).label;
  p.el.classList.toggle('is-me', !!p.local);
}

function unmountPlayer(p) {
  if (p.el && p.el.parentNode) p.el.parentNode.removeChild(p.el);
}

function placePlayer(p) {
  if (!p.el) return;
  const s = state.scale;
  p.el.style.transform = 'translate3d(' + (p.x * s).toFixed(2) + 'px,' + (p.y * s).toFixed(2) + 'px,0)';
  p.el.dataset.facing = p.facing;
  p.el.classList.toggle('is-walking', !!p.walking);
}

function showBubble(p, text) {
  if (!p.bubbleEl || !text) return;
  p.bubble = text;
  p.bubbleUntil = nowMs() + BUBBLE_MS;
  p.bubbleEl.textContent = text;
  p.bubbleEl.classList.add('is-on');
}


/* ---------------------------------------------------------------- 7. 저장소 (데모) */

const BOT_NAMES = [
  { name: '모카', glyph: 'ㅁ', color: '#7ED9BB', status: 'meet', room: 'meeting' },
  { name: '루비', glyph: 'ㄱ', color: '#FF9C8A', status: 'work', room: 'work' },
  { name: '코코', glyph: 'ㅅ', color: '#87BEFF', status: 'idle', room: 'lobby' }
];

const BOT_LINES = [
  '화이트보드 정리해뒀어요 ✍️',
  '회의실 3시에 잡아둘게요',
  '작업실 프린터 토너 갈았습니다',
  '로비에 커피 새로 내렸어요 ☕',
  '이번 주 안건은 안건 탭에 올려뒀어요',
  '문서 초안 공유드렸습니다 📄',
  '잠깐 회의실에서 볼까요?',
  '작업실 조명 좀 어둡네요 💡',
  '오늘 업무 마무리하고 갑니다',
  '회의록은 제가 정리할게요'
];

function createDemoStore() {
  const presence = {};
  const chat = [];
  const agenda = [];
  let handlers = null;
  let tickTimer = null;
  let chatTimer = null;
  let lastTick = 0;
  let agendaSeq = 0;
  let chatSeq = 0;

  const bots = [];

  function seedAgenda() {
    const seed = [
      { text: '주간 업무 리포트 초안 공유', done: true, by: '모카' },
      { text: '새 프로젝트 일정 조율', done: false, by: '루비' },
      { text: '회의실 화이트보드 정리', done: false, by: '코코' }
    ];
    seed.forEach(s => {
      const id = 'seed' + (++agendaSeq);
      agenda.push({ id: id, text: s.text, done: s.done, by: s.by, at: nowMs() - 3600000 + agendaSeq * 1000 });
    });
  }

  function emitPresence() {
    if (handlers) handlers.presence(Object.assign({}, presence));
  }
  function emitChat() {
    if (handlers) handlers.chat(chat.slice());
  }
  function emitAgenda() {
    if (handlers) handlers.agenda(agenda.slice());
  }

  function botMove(bot, dt) {
    if (!bot.path || bot.pathIdx >= bot.path.length) {
      bot.walking = false;
      if (Math.random() < 0.012) {
        const target = randomOpenPoint(ROOMS[Math.floor(Math.random() * ROOMS.length)].id);
        bot.path = findPath(bot.x, bot.y, target.x, target.y) || null;
        bot.pathIdx = 0;
      }
      return;
    }
    const t = bot.path[bot.pathIdx];
    const dx = t.x - bot.x;
    const dy = t.y - bot.y;
    const d = Math.hypot(dx, dy);
    const stepLen = 92 * dt;
    if (d <= stepLen) {
      bot.x = t.x;
      bot.y = t.y;
      bot.pathIdx++;
    } else {
      bot.x += (dx / d) * stepLen;
      bot.y += (dy / d) * stepLen;
      bot.facing = dx >= 0 ? 'right' : 'left';
    }
    bot.walking = true;
    bot.room = roomAt(bot.x, bot.y);
  }

  function tick() {
    const t = nowMs();
    const dt = lastTick ? Math.min(0.4, (t - lastTick) / 1000) : 0.1;
    lastTick = t;
    bots.forEach(bot => {
      botMove(bot, dt);
      presence[bot.uid] = {
        name: bot.name, glyph: bot.glyph, color: bot.color, status: bot.status,
        x: Math.round(bot.x), y: Math.round(bot.y), room: bot.room, t: t
      };
    });
    emitPresence();
  }

  function scheduleChat() {
    const delay = 11000 + Math.random() * 12000;
    chatTimer = setTimeout(() => {
      const bot = bots[Math.floor(Math.random() * bots.length)];
      const text = BOT_LINES[Math.floor(Math.random() * BOT_LINES.length)];
      chat.push({ id: 'c' + (++chatSeq), uid: bot.uid, name: bot.name, glyph: bot.glyph, color: bot.color, text: text, at: nowMs() });
      if (chat.length > 80) chat.shift();
      emitChat();
      if (handlers) handlers.bubble(bot.uid, text);
      scheduleChat();
    }, delay);
  }

  return {
    kind: 'demo',
    start: function (h) {
      handlers = h;
      buildWalkGrid0();
      bots.length = 0;
      BOT_NAMES.forEach((cfg, i) => {
        const spot = randomOpenPoint(cfg.room);
        bots.push({
          uid: 'bot' + i, name: cfg.name, glyph: cfg.glyph, color: cfg.color,
          status: cfg.status, room: cfg.room, x: spot.x, y: spot.y,
          facing: 'right', walking: false, path: null, pathIdx: 0
        });
      });
      if (!agenda.length) seedAgenda();
      emitAgenda();
      emitChat();
      tick();
      tickTimer = setInterval(tick, 120);
      scheduleChat();
      h.status('demo');
    },
    stop: function () {
      if (tickTimer) clearInterval(tickTimer);
      if (chatTimer) clearTimeout(chatTimer);
      tickTimer = null;
      chatTimer = null;
      handlers = null;
      Object.keys(presence).forEach(k => delete presence[k]);
    },
    setMe: function (me) {
      presence[me.uid] = {
        name: me.name, glyph: me.glyph, color: me.color, status: me.status,
        x: Math.round(me.x || 205), y: Math.round(me.y || 470),
        room: me.room || 'lobby', t: nowMs()
      };
      emitPresence();
    },
    moveMe: function (pos) {
      const me = state.me;
      if (!me) return;
      const node = presence[me.uid];
      if (!node) return;
      node.x = Math.round(pos.x);
      node.y = Math.round(pos.y);
      node.room = pos.room;
      node.t = nowMs();
    },
    say: function (text) {
      const me = state.me;
      if (me && presence[me.uid]) presence[me.uid].bubble = text;
    },
    removeMe: function () {
      if (state.me && presence[state.me.uid]) delete presence[state.me.uid];
      emitPresence();
    },
    sendChat: function (text) {
      const me = state.me;
      if (!me) return;
      chat.push({ id: 'c' + (++chatSeq), uid: me.uid, name: me.name, glyph: me.glyph, color: me.color, text: text, at: nowMs() });
      if (chat.length > 80) chat.shift();
      emitChat();
    },
    addAgenda: function (text, by) {
      agenda.unshift({ id: 'a' + (++agendaSeq), text: text, done: false, by: by, at: nowMs() });
      emitAgenda();
    },
    toggleAgenda: function (id, done) {
      const item = agenda.filter(a => a.id === id)[0];
      if (item) item.done = done;
      emitAgenda();
    },
    removeAgenda: function (id) {
      const i = agenda.findIndex(a => a.id === id);
      if (i >= 0) agenda.splice(i, 1);
      emitAgenda();
    }
  };
}

let gridReady = false;
function buildWalkGrid0() {
  if (gridReady) return;
  buildWalkGrid();
  gridReady = true;
}

/* ---------------------------------------------------------------- 8. 저장소 (Firebase) */

function reportDbError(store, err) {
  const code = (err && (err.code || err.name) || '') + '';
  if (store && store.handlers) store.handlers.status('error', code);
}

async function createFirebaseStore(config) {
  const appMod = await import(SDK_APP);
  const dbMod = await import(SDK_DB);
  const app = appMod.initializeApp(config);
  const db = dbMod.getDatabase(app);

  let handlers = null;
  let me = null;
  let unsubs = [];
  let heartbeat = null;

  const base = DB_ROOT;
  const meRef = () => dbMod.ref(db, base + '/presence/' + me.uid);

  function pack() {
    return {
      name: me.name, glyph: me.glyph, color: me.color, status: me.status,
      x: Math.round(me.x || 205), y: Math.round(me.y || 470), room: me.room || 'lobby',
      t: Date.now()
    };
  }

  function safe(promise) {
    if (promise && typeof promise.catch === 'function') {
      promise.catch(err => reportDbError({ handlers: handlers }, err));
    }
    return promise;
  }

  const store = {
    kind: 'firebase',
    handlers: null,
    start: function (h) {
      handlers = h;
      store.handlers = h;

      unsubs.push(dbMod.onValue(dbMod.ref(db, '.info/connected'), snap => {
        const online = snap.val() === true;
        if (online) {
          if (me) {
            safe(dbMod.onDisconnect(meRef()).remove());
            safe(dbMod.update(meRef(), pack()));
          }
          h.status('live');
        } else {
          h.status('wait');
        }
      }));

      unsubs.push(dbMod.onValue(dbMod.ref(db, base + '/presence'), snap => {
        h.presence(snap.val() || {});
      }, err => reportDbError(store, err)));

      unsubs.push(dbMod.onValue(dbMod.query(dbMod.ref(db, base + '/chat'), dbMod.orderByKey(), dbMod.limitToLast(100)), snap => {
        const list = [];
        snap.forEach(child => {
          const v = child.val() || {};
          list.push({
            id: child.key, uid: v.uid, name: v.name, glyph: v.glyph, color: v.color,
            text: v.text, at: typeof v.at === 'number' ? v.at : Date.now()
          });
        });
        h.chat(list);
      }, err => reportDbError(store, err)));

      unsubs.push(dbMod.onValue(dbMod.ref(db, base + '/agenda'), snap => {
        const list = [];
        snap.forEach(child => {
          const v = child.val() || {};
          list.push({
            id: child.key, text: v.text, done: !!v.done, by: v.by || '피클',
            at: typeof v.at === 'number' ? v.at : 0
          });
        });
        list.sort((a, b) => (b.at || 0) - (a.at || 0));
        h.agenda(list);
      }, err => reportDbError(store, err)));

      heartbeat = setInterval(() => {
        if (me) safe(dbMod.update(meRef(), { t: Date.now() }));
      }, 45000);
    },
    stop: function () {
      unsubs.forEach(u => { try { u(); } catch (e) { /* noop */ } });
      unsubs = [];
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = null;
      if (me) {
        try { dbMod.onDisconnect(meRef()).cancel(); } catch (e) { /* noop */ }
        try { dbMod.remove(meRef()); } catch (e) { /* noop */ }
      }
      try { appMod.deleteApp(app); } catch (e) { /* noop */ }
      handlers = null;
      store.handlers = null;
    },
    setMe: function (next) {
      if (!next) return;
      me = next;
      // 접속이 끊기면 내 접속자 정보를 자동으로 지운다
      safe(dbMod.onDisconnect(meRef()).remove());
      safe(dbMod.set(meRef(), pack()));
    },
    moveMe: function (pos) {
      if (!me) return;
      safe(dbMod.update(meRef(), {
        x: Math.round(pos.x), y: Math.round(pos.y), room: pos.room, t: Date.now()
      }));
    },
    say: function (text) {
      if (!me) return;
      safe(dbMod.update(meRef(), { bubble: text, bubbleAt: Date.now() }));
    },
    removeMe: function () {
      if (me) safe(dbMod.remove(meRef()));
    },
    sendChat: function (text) {
      if (!me) return;
      safe(dbMod.push(dbMod.ref(db, base + '/chat'), {
        uid: me.uid, name: me.name, glyph: me.glyph, color: me.color,
        text: text, at: dbMod.serverTimestamp()
      }));
    },
    addAgenda: function (text, by) {
      safe(dbMod.push(dbMod.ref(db, base + '/agenda'), {
        text: text, done: false, by: by, at: dbMod.serverTimestamp()
      }));
    },
    toggleAgenda: function (id, done) {
      safe(dbMod.update(dbMod.ref(db, base + '/agenda/' + id), { done: !!done }));
    },
    removeAgenda: function (id) {
      safe(dbMod.remove(dbMod.ref(db, base + '/agenda/' + id)));
    }
  };

  // 연결 확인: 잠깐 기다려 실제로 읽히는지 본다
  await new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve();
    }, 4000);
    try {
      dbMod.onValue(dbMod.ref(db, '.info/connected'), snap => {
        if (snap.val() === true && !done) {
          done = true;
          clearTimeout(timer);
          resolve();
        }
      }, err => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(err);
      });
    } catch (err) {
      if (!done) { done = true; clearTimeout(timer); reject(err); }
    }
  });

  return store;
}

/* ---------------------------------------------------------------- 9. 렌더링 */

function layoutMap() {
  const wrap = el.mapWrap;
  if (!wrap) return;
  const w = wrap.clientWidth || 800;
  state.scale = w / CW;
  const sprite = clamp(62 * state.scale, 36, 76);
  document.documentElement.style.setProperty('--sprite', sprite.toFixed(1) + 'px');
  state.players.forEach(placePlayer);
}

function frame(ts) {
  const now = performance.now();
  if (!frame.last) frame.last = now;
  let dt = (now - frame.last) / 1000;
  frame.last = now;
  if (!(dt > 0)) dt = 0.016;
  dt = Math.min(dt, 0.06);

  const me = localPlayer();
  if (me) {
    updateLocalMe(me, dt);
    renderTag(me);
  }
  state.players.forEach(p => {
    if (p.local) return;
    if (p.x !== p.tx || p.y !== p.ty) {
      const k = Math.min(1, dt * 7.5);
      const nx = p.x + (p.tx - p.x) * k;
      const ny = p.y + (p.ty - p.y) * k;
      p.walking = dist(nx, ny, p.x, p.y) > 0.6;
      if (Math.abs(p.tx - p.x) > 0.8) p.facing = p.tx > p.x ? 'right' : 'left';
      p.x = nx; p.y = ny;
      placePlayer(p);
    } else if (p.walking) {
      p.walking = false;
      placePlayer(p);
    }
    if (p.bubbleEl && p.bubbleEl.classList.contains('is-on') && nowMs() > p.bubbleUntil) {
      p.bubbleEl.classList.remove('is-on');
    }
  });

  if (me && me.bubbleEl && me.bubbleEl.classList.contains('is-on') && nowMs() > me.bubbleUntil) {
    me.bubbleEl.classList.remove('is-on');
  }

  requestAnimationFrame(frame);
}

function localPlayer() {
  if (!state.me) return null;
  return state.players.get(state.me.uid) || null;
}

const keys = Object.create(null);

function updateLocalMe(p, dt) {
  let dx = 0;
  let dy = 0;
  if (keys['w'] || keys['arrowup']) dy -= 1;
  if (keys['s'] || keys['arrowdown']) dy += 1;
  if (keys['a'] || keys['arrowleft']) dx -= 1;
  if (keys['d'] || keys['arrowright']) dx += 1;

  if (dx || dy) {
    p.path = null;
    const len = Math.hypot(dx, dy) || 1;
    const vx = (dx / len) * SPEED * dt;
    const vy = (dy / len) * SPEED * dt;
    let moved = false;
    if (canStand(p.x + vx, p.y + vy)) {
      p.x += vx; p.y += vy; moved = true;
    } else if (canStand(p.x + vx, p.y)) {
      p.x += vx; moved = true;
    } else if (canStand(p.x, p.y + vy)) {
      p.y += vy; moved = true;
    }
    p.walking = moved;
    if (moved) {
      if (Math.abs(vx) > 0.01) p.facing = vx > 0 ? 'right' : 'left';
      placePlayer(p);
      syncLocal(p, false);
    }
  } else if (p.path && p.pathIdx < p.path.length) {
    const target = p.path[p.pathIdx];
    const ddx = target.x - p.x;
    const ddy = target.y - p.y;
    const d = Math.hypot(ddx, ddy);
    const stepLen = SPEED * dt;
    if (d <= stepLen) {
      p.x = target.x; p.y = target.y; p.pathIdx++;
      if (p.pathIdx >= p.path.length) { p.path = null; p.walking = false; }
    } else {
      p.x += (ddx / d) * stepLen;
      p.y += (ddy / d) * stepLen;
      if (Math.abs(ddx) > 0.5) p.facing = ddx > 0 ? 'right' : 'left';
      p.walking = true;
    }
    placePlayer(p);
    syncLocal(p, false);
  } else if (p.walking) {
    p.walking = false;
    placePlayer(p);
    syncLocal(p, true);
  }
}

function syncLocal(p, force) {
  const now = nowMs();
  if (!force && now - p.lastSync < SYNC_MS) return;
  p.lastSync = now;
  const room = roomAt(p.x, p.y);
  if (room !== p.room) {
    p.room = room;
    renderRoomUI();
    state.peopleSig = '';
    renderPeople();
  }
  if (state.store) state.store.moveMe({ x: p.x, y: p.y, room: room });
}

function renderTag(p) {
  if (!p.el) return;
  const room = p.room;
  if (p.el.dataset.room !== room) {
    p.el.dataset.room = room;
  }
}

function renderRoomUI() {
  const p = localPlayer();
  const room = p ? roomAt(p.x, p.y) : 'lobby';
  document.body.dataset.room = room;
  if (el.myRoom) el.myRoom.textContent = roomById(room).name;
  const counts = { lobby: 0, meeting: 0, work: 0 };
  state.players.forEach(pl => { if (counts[pl.room] !== undefined) counts[pl.room]++; });
  if (el.roomCounts) {
    el.roomCounts.innerHTML = ROOMS.map(r => {
      const n = counts[r.id] || 0;
      const hot = n > 0 ? ' is-hot' : '';
      return '<span class="room-count' + hot + '">' + r.short + ' <b>' + n + '</b></span>';
    }).join('');
  }
}

function renderPeople() {
  if (!el.peopleList) return;
  const list = Array.from(state.players.values()).sort((a, b) => {
    if (a.local !== b.local) return a.local ? -1 : 1;
    const order = { lobby: 0, meeting: 1, work: 2 };
    if (order[a.room] !== order[b.room]) return order[a.room] - order[b.room];
    return a.name.localeCompare(b.name, 'ko');
  });

  const counts = { lobby: 0, meeting: 0, work: 0 };
  list.forEach(p => { counts[p.room] = (counts[p.room] || 0) + 1; });
  const myRoom = state.me ? (localPlayer() ? localPlayer().room : 'lobby') : 'lobby';

  if (el.roomSummary) {
    el.roomSummary.innerHTML = ROOMS.map(r => {
      const mine = r.id === myRoom ? ' is-mine' : '';
      return '<div class="sum-cell' + mine + '"><span>' + r.short + '</span><b>' + (counts[r.id] || 0) + '</b><em>명</em></div>';
    }).join('');
  }

  el.peopleList.innerHTML = list.length ? list.map(p => {
    const st = statusById(p.status);
    return '<div class="person' + (p.local ? ' is-me' : '') + '">' +
      '<div class="person-face">' + spriteSVG(p.glyph, p.color) + '</div>' +
      '<div class="person-main">' +
      '<div class="person-name">' + escapeHtml(p.name) + (p.local ? ' <span class="chip">나</span>' : '') + '</div>' +
      '<div class="person-sub">' + escapeHtml(roomById(p.room).name) + '</div>' +
      '</div>' +
      '<div class="person-tags"><span class="chip" data-status="' + st.id + '">' + st.label + '</span></div>' +
      '</div>';
  }).join('') : '<p class="agenda-empty">아직 아무도 없어요.</p>';

  const peopleBadge = $('#tabPeople');
  if (peopleBadge) peopleBadge.textContent = String(list.length);
  renderRoomUI();
}

function renderChat() {
  if (!el.chatLog) return;
  const log = el.chatLog;
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  const items = state.chat;
  el.chatLog.innerHTML = items.length ? items.map(m => {
    if (state.renderedChat[m.id]) return state.renderedChat[m.id].html;
    const mine = state.me && m.uid === state.me.uid;
    const html = '<div class="msg' + (mine ? ' is-me' : '') + '">' +
      '<div class="msg-face">' + spriteSVG(m.glyph || 'ㅇ', m.color || COLORS[0]) + '</div>' +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="msg-name">' + escapeHtml(m.name || '피클') + '</span>' +
      '<span class="msg-time">' + timeLabel(m.at) + '</span></div>' +
      '<div class="msg-text">' + escapeHtml(m.text || '') + '</div>' +
      '</div></div>';
    state.renderedChat[m.id] = { html: html };
    return html;
  }).join('') : '<p class="chat-empty">아직 대화가 없어요.<br/>첫 메시지를 보내보세요.</p>';

  const chatBadge = $('#tabChat');
  if (chatBadge) chatBadge.textContent = String(items.length);

  if (nearBottom) log.scrollTop = log.scrollHeight;
}

function renderAgenda() {
  if (!el.agendaList) return;
  const items = state.agenda;
  const doneCount = items.filter(a => a.done).length;
  const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;

  if (el.agendaCount) el.agendaCount.textContent = doneCount + ' / ' + items.length;
  if (el.agendaBar) el.agendaBar.style.width = pct + '%';

  const badge = $('#tabAgenda');
  if (badge) badge.textContent = String(items.length - doneCount);

  el.agendaList.innerHTML = items.length ? items.map(a => (
    '<li class="agenda-item' + (a.done ? ' is-done' : '') + '" data-id="' + escapeHtml(a.id) + '">' +
    '<input type="checkbox" ' + (a.done ? 'checked' : '') + ' aria-label="완료" />' +
    '<div class="agenda-text">' + escapeHtml(a.text) +
    '<div class="agenda-meta">' + escapeHtml(a.by || '피클') + (a.at ? ' · ' + timeLabel(a.at) : '') + '</div></div>' +
    '<button class="agenda-del" type="button" aria-label="삭제">✕</button>' +
    '</li>'
  )).join('') : '<li class="agenda-empty">아직 안건이 없어요.<br/>회의에서 나온 할 일을 적어보세요.</li>';
}

/* ---------------------------------------------------------------- 10. 접속자 처리 */

function applyPresence(snapshot) {
  const me = state.me;
  const seen = {};
  const now = nowMs();

  Object.keys(snapshot || {}).forEach(uid => {
    const raw = snapshot[uid];
    if (!raw || typeof raw !== 'object') return;
    if (me && uid === me.uid) { seen[uid] = true; return; }
    if (raw.t && now - raw.t > 240000) return; // 4분 이상 신호 없으면 제외
    seen[uid] = true;

    let p = state.players.get(uid);
    const isNew = !p;
    if (!p) {
      p = createPlayerObject(uid, raw);
      state.players.set(uid, p);
      mountPlayer(p);
    }
    if (isNew && state.presenceReady) toast(p.name + ' 님이 들어왔어요');
    p.name = raw.name || p.name;
    p.glyph = raw.glyph || p.glyph;
    p.color = raw.color || p.color;
    p.status = raw.status || p.status;
    if (typeof raw.x === 'number' && typeof raw.y === 'number') {
      if (dist(p.x, p.y, raw.x, raw.y) > 260) {
        p.x = raw.x; p.y = raw.y;
        placePlayer(p);
      }
      p.tx = raw.x; p.ty = raw.y;
      p.room = raw.room || roomAt(raw.x, raw.y);
    }
    paintPlayer(p);
    if (raw.bubble && raw.bubbleAt) {
      const key = uid + '|' + raw.bubbleAt;
      if (state.bubbleTimers.get(uid) !== key) {
        state.bubbleTimers.set(uid, key);
        p.bubbleUntil = raw.bubbleAt + BUBBLE_MS;
        p.bubbleEl.textContent = raw.bubble;
        p.bubbleEl.classList.add('is-on');
      }
    }
  });

  state.players.forEach((p, uid) => {
    if (p.local) return;
    if (!seen[uid]) {
      unmountPlayer(p);
      state.players.delete(uid);
    }
  });

  // 위치 이동만으로는 목록을 다시 그리지 않는다 (이름·상태·방이 바뀔 때만)
  const sig = Array.from(state.players.values())
    .map(p => p.uid + '|' + p.name + '|' + p.glyph + '|' + p.color + '|' + p.status + '|' + p.room + '|' + (p.local ? 1 : 0))
    .sort().join('~');
  if (sig !== state.peopleSig) {
    state.peopleSig = sig;
    renderPeople();
  } else {
    renderRoomUI();
  }
  state.presenceReady = true;
}

function onBubble(uid, text) {
  const p = state.players.get(uid);
  if (p) showBubble(p, text);
}

function onChat(list) {
  state.chat = list;
  renderChat();
}

function onAgenda(list) {
  state.agenda = list;
  renderAgenda();
}

let connKind = '';

function setConnStatus(kind, detail) {
  const chip = el.connChip;
  const text = el.connChipText;
  if (!chip || !text) return;
  const changed = connKind !== kind;
  connKind = kind;
  chip.className = 'conn-chip';
  if (kind === 'live') {
    chip.classList.add('is-live');
    text.textContent = '실시간 연결됨';
    el.connLabel.textContent = '실시간 동기화';
    if (el.mapFootNote) el.mapFootNote.textContent = '지금 모든 피클의 위치·채팅이 실시간으로 동기화됩니다';
  } else if (kind === 'wait') {
    chip.classList.add('is-wait');
    text.textContent = '연결 중…';
    el.connLabel.textContent = '연결 중';
  } else if (kind === 'error') {
    chip.classList.add('is-error');
    text.textContent = 'DB 오류';
    el.connLabel.textContent = 'DB 오류';
    if (el.mapFootNote) el.mapFootNote.textContent = 'DB 규칙(읽기/쓰기)을 확인해주세요';
    if (detail && changed) toast('DB 접근이 거부되었습니다. Firebase 규칙을 확인해주세요.', 'error');
  } else {
    chip.classList.add('is-demo');
    text.textContent = '데모 모드';
    el.connLabel.textContent = '데모 미리보기';
    if (el.mapFootNote) el.mapFootNote.textContent = '데모 모드 · 게스트 피클이 돌아다니고 있어요';
  }
}

/* ---------------------------------------------------------------- 11. 저장소 연결 */

function clearRemotePlayers() {
  state.players.forEach((p, uid) => {
    if (!p.local) { unmountPlayer(p); state.players.delete(uid); }
  });
  renderPeople();
}

async function useStore(config) {
  if (state.store) {
    try { state.store.stop(); } catch (e) { /* noop */ }
    state.store = null;
    clearRemotePlayers();
  }
  state.chat = [];
  state.agenda = [];
  state.renderedChat = {};
  state.presenceReady = false;
  renderChat();
  renderAgenda();

  const handlers = {
    presence: applyPresence,
    chat: onChat,
    agenda: onAgenda,
    bubble: onBubble,
    status: setConnStatus
  };

  if (config) {
    try {
      const store = await createFirebaseStore(config);
      state.store = store;
      state.kind = 'firebase';
      store.start(handlers);
      setConnStatus('wait');
      if (state.me) store.setMe(profileWithPosition());
      return true;
    } catch (err) {
      console.warn('[office] Firebase 연결 실패', err);
      toast('DB에 연결하지 못했습니다. 데모 모드로 계속합니다.', 'warn');
    }
  }

  const demo = createDemoStore();
  state.store = demo;
  state.kind = 'demo';
  demo.start(handlers);
  if (state.me) demo.setMe(profileWithPosition());
  return false;
}

function profileWithPosition() {
  const p = localPlayer();
  return Object.assign({}, state.me, {
    x: p ? p.x : 205,
    y: p ? p.y : 470,
    room: p ? p.room : 'lobby'
  });
}

/* ---------------------------------------------------------------- 12. 입장 · 프로필 */

function loadProfile() {
  try {
    const raw = localStorage.getItem(KEY_PROFILE);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || !p.name) return null;
    return p;
  } catch (e) { return null; }
}

function saveProfile() {
  if (!state.me) return;
  try { localStorage.setItem(KEY_PROFILE, JSON.stringify(state.me)); } catch (e) { /* noop */ }
}

function ensureUid() {
  let uid = '';
  try { uid = localStorage.getItem(KEY_UID) || ''; } catch (e) { uid = ''; }
  if (!uid) {
    uid = makeUid();
    try { localStorage.setItem(KEY_UID, uid); } catch (e) { /* noop */ }
  }
  return uid;
}

function enterOffice() {
  const glyph = pickerValue('joinGlyphs');
  const color = pickerValue('joinColors');
  const status = pickerValue('joinStatus');
  const nameInput = $('#joinName');
  const name = (nameInput && nameInput.value.trim()) || '오이';

  state.me = {
    uid: ensureUid(),
    name: name.slice(0, 14),
    glyph: glyph,
    color: color,
    status: status
  };
  saveProfile();
  closeModal($('#joinScrim'));
  spawnLocalPlayer(true);
  renderHeaderMe();
}

function spawnLocalPlayer(announce) {
  if (!state.me) return;
  const uid = state.me.uid;
  let p = state.players.get(uid);
  if (!p) {
    const spot = randomOpenPoint('lobby');
    p = createPlayerObject(uid, {
      name: state.me.name, glyph: state.me.glyph, color: state.me.color,
      status: state.me.status, x: spot.x, y: spot.y, room: 'lobby'
    });
    p.local = true;
    state.players.set(uid, p);
    mountPlayer(p);
  }
  p.local = true;
  p.name = state.me.name;
  p.glyph = state.me.glyph;
  p.color = state.me.color;
  p.status = state.me.status;
  p.room = roomAt(p.x, p.y);
  paintPlayer(p);
  renderPeople();
  renderRoomUI();
  if (state.store) state.store.setMe(profileWithPosition());
  if (announce) {
    showBubble(p, '들어왔어요! 👋');
    if (state.store) state.store.say('들어왔어요! 👋');
  }
}

function renderHeaderMe() {
  if (!state.me) return;
  if (el.meGlyph) el.meGlyph.innerHTML = spriteSVG(state.me.glyph, state.me.color);
  if (el.meName) el.meName.textContent = state.me.name;
  if (el.meDot) el.meDot.dataset.status = state.me.status;
}

/* ---------------------------------------------------------------- 13. 픽커 */

function pickerValue(containerId) {
  const box = document.getElementById(containerId);
  if (!box) return null;
  const on = box.querySelector('.is-on');
  return on ? on.dataset.value : null;
}

function setPicker(containerId, value) {
  const box = document.getElementById(containerId);
  if (!box) return;
  $$('.glyph-opt, .color-opt, .status-opt', box).forEach(node => {
    node.classList.toggle('is-on', node.dataset.value === value);
  });
}

function buildPickers(rootId, prefix) {
  const glyphBox = document.getElementById(prefix);
  const colorBox = document.getElementById(prefix === 'joinGlyphs' ? 'joinColors' : 'meColors');
  const statusBox = document.getElementById(prefix === 'joinGlyphs' ? 'joinStatus' : 'meStatus');
  const bind = (box) => {
    if (!box || box.dataset.bound === '1') return;
    box.dataset.bound = '1';
    box.addEventListener('click', onPickerClick);
  };

  if (glyphBox && glyphBox.dataset.built !== '1') {
    glyphBox.dataset.built = '1';
    glyphBox.innerHTML = GLYPHS.map(g => (
      '<button class="glyph-opt" type="button" data-value="' + g.id + '" title="' + g.name + '">' +
      spriteSVG(g.id, COLORS[0]) + '<span class="glyph-label">' + g.id + '</span></button>'
    )).join('');
  }
  if (colorBox && colorBox.dataset.built !== '1') {
    colorBox.dataset.built = '1';
    colorBox.innerHTML = COLORS.map(c => (
      '<button class="color-opt" type="button" data-value="' + c + '" style="background:' + c + '" aria-label="색상 ' + c + '"></button>'
    )).join('');
  }
  if (statusBox && statusBox.dataset.built !== '1') {
    statusBox.dataset.built = '1';
    statusBox.innerHTML = STATUSES.map(s => (
      '<button class="status-opt" type="button" data-value="' + s.id + '">' +
      '<span class="status-dot" data-status="' + s.id + '"></span>' + s.label + '</button>'
    )).join('');
  }
  bind(glyphBox);
  bind(colorBox);
  bind(statusBox);
}

function onPickerClick(ev) {
  const btn = ev.target.closest('.glyph-opt, .color-opt, .status-opt');
  if (!btn) return;
  const parent = btn.parentNode;
  $$('.glyph-opt, .color-opt, .status-opt', parent).forEach(n => n.classList.remove('is-on'));
  btn.classList.add('is-on');

  // 자음 선택 시 미리보기 색으로 다시 칠하기
  if (parent.id === 'joinGlyphs' || parent.id === 'meGlyphs') {
    const color = pickerValue(parent.id === 'joinGlyphs' ? 'joinColors' : 'meColors') || COLORS[0];
    $$('.glyph-opt', parent).forEach(n => {
      n.innerHTML = spriteSVG(n.dataset.value, n.dataset.value === btn.dataset.value ? color : COLORS[0]) +
        '<span class="glyph-label">' + n.dataset.value + '</span>';
    });
    btn.classList.add('is-on');
  }
}

/* ---------------------------------------------------------------- 14. 토스트 · 모달 */

function toast(message, kind) {
  const wrap = $('#toastWrap');
  if (!wrap) return;
  const node = document.createElement('div');
  node.className = 'toast' + (kind ? ' is-' + kind : '');
  node.textContent = message;
  wrap.appendChild(node);
  setTimeout(() => {
    node.style.transition = 'opacity .25s ease, transform .25s ease';
    node.style.opacity = '0';
    node.style.transform = 'translateY(6px)';
    setTimeout(() => { if (node.parentNode) node.parentNode.removeChild(node); }, 280);
  }, 2600);
}

let lastModal = null;
function openModal(node) {
  if (!node) return;
  lastModal = node;
  node.hidden = false;
}
function closeModal(node) {
  if (!node) return;
  node.hidden = true;
}

/* ---------------------------------------------------------------- 15. 탭 */

function switchTab(tab) {
  state.tab = tab;
  $$('.tab').forEach(t => t.classList.toggle('is-active', t.dataset.tab === tab));
  $$('.panel').forEach(p => { p.hidden = p.dataset.panel !== tab; });
  if (tab === 'chat') {
    const log = el.chatLog;
    if (log) log.scrollTop = log.scrollHeight;
    const input = $('#chatInput');
    if (input && window.innerWidth > 720) input.focus();
  }
}

/* ---------------------------------------------------------------- 16. DB 설정 */

function parseDbValue(value) {
  const v = String(value || '').trim();
  if (!v) return null;
  if (v.charAt(0) === '{') {
    let cfg = null;
    try { cfg = JSON.parse(v); } catch (e) { throw new Error('firebaseConfig JSON 형식이 올바르지 않습니다.'); }
    if (!cfg || !cfg.databaseURL) throw new Error('JSON에 databaseURL 항목이 없습니다.');
    return cfg;
  }
  if (!/^https?:\/\//i.test(v)) throw new Error('https:// 로 시작하는 Database URL을 넣어주세요.');
  return { databaseURL: v.replace(/\/+$/, '') };
}

function dbValueFromConfig(config) {
  if (!config) return '';
  if (config.apiKey || config.projectId || config.storageBucket) return JSON.stringify(config);
  return config.databaseURL || '';
}

function inviteLink() {
  const base = location.origin + location.pathname;
  const params = new URLSearchParams(location.search);
  params.delete('db');
  if (state.dbValue) {
    let value = state.dbValue;
    try {
      const cfg = JSON.parse(value);
      if (cfg && cfg.databaseURL) value = cfg.databaseURL;
    } catch (e) { /* URL 그대로 */ }
    params.set('db', value);
  }
  const qs = params.toString();
  return base + (qs ? '?' + qs : '');
}

async function connectFromModal() {
  const urlInput = $('#dbUrl');
  const jsonInput = $('#dbJson');
  const errBox = $('#dbError');
  const urlVal = (urlInput && urlInput.value.trim()) || '';
  const jsonVal = (jsonInput && jsonInput.value.trim()) || '';
  const raw = jsonVal.charAt(0) === '{' ? (jsonVal || urlVal) : (urlVal || jsonVal);

  if (errBox) { errBox.hidden = true; errBox.textContent = ''; }

  if (!raw) {
    if (errBox) { errBox.hidden = false; errBox.textContent = 'Database URL을 입력해주세요.'; }
    return;
  }

  let config = null;
  try {
    config = parseDbValue(raw);
  } catch (err) {
    if (errBox) { errBox.hidden = false; errBox.textContent = err.message; }
    return;
  }

  const btn = $('#dbConnect');
  if (btn) { btn.disabled = true; btn.textContent = '연결 중…'; }

  const ok = await useStore(config);
  if (btn) { btn.disabled = false; btn.textContent = '연결'; }

  if (ok) {
    state.dbValue = dbValueFromConfig(config);
    try { localStorage.setItem(KEY_DB, state.dbValue); } catch (e) { /* noop */ }
    closeModal($('#dbScrim'));
    toast('실시간 DB에 연결되었습니다', 'ok');
    if (state.me && state.store) state.store.setMe(profileWithPosition());
  } else if (errBox) {
    errBox.hidden = false;
    errBox.textContent = '연결에 실패했습니다. URL과 DB 규칙(읽기/쓰기 허용)을 확인해주세요.';
  }
}

async function goDemo() {
  try { localStorage.removeItem(KEY_DB); } catch (e) { /* noop */ }
  state.dbValue = '';
  await useStore(null);
  closeModal($('#dbScrim'));
  toast('데모 모드로 전환했습니다');
}

/* ---------------------------------------------------------------- 17. 초기화 */

function bindEvents() {
  el.mapWrap.addEventListener('pointerdown', ev => {
    if (ev.target.closest('.char')) return;
    const me = localPlayer();
    if (!me) return;
    const rect = el.mapWrap.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * CW;
    const y = ((ev.clientY - rect.top) / rect.height) * CH;
    addRipple(ev.clientX - rect.left, ev.clientY - rect.top);
    const path = findPath(me.x, me.y, x, y);
    if (!path || !path.length) {
      toast('그 자리로는 걸어갈 수 없어요', 'warn');
      return;
    }
    me.path = path;
    me.pathIdx = 0;
  });

  window.addEventListener('keydown', ev => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const key = ev.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].indexOf(key) >= 0) {
      ev.preventDefault();
      keys[key] = true;
    }
    if (key === 'escape') {
      const scrim = $('.scrim:not([hidden])');
      if (scrim) closeModal(scrim);
    }
  });
  window.addEventListener('keyup', ev => {
    keys[ev.key.toLowerCase()] = false;
  });
  window.addEventListener('blur', () => {
    Object.keys(keys).forEach(k => { keys[k] = false; });
  });

  window.addEventListener('resize', layoutMap);
  if (window.ResizeObserver) {
    try { new ResizeObserver(layoutMap).observe(el.mapWrap); } catch (e) { /* noop */ }
  }

  $$('.tab').forEach(t => {
    t.addEventListener('click', () => switchTab(t.dataset.tab));
  });

  const chatForm = $('#chatForm');
  if (chatForm) {
    chatForm.addEventListener('submit', ev => {
      ev.preventDefault();
      const input = $('#chatInput');
      const text = (input.value || '').trim();
      if (!text || !state.me) return;
      input.value = '';
      state.store.sendChat(text);
      state.store.say(text);
      const me = localPlayer();
      if (me) showBubble(me, text);
      switchTab('chat');
    });
  }

  const agendaForm = $('#agendaForm');
  if (agendaForm) {
    agendaForm.addEventListener('submit', ev => {
      ev.preventDefault();
      const input = $('#agendaInput');
      const text = (input.value || '').trim();
      if (!text) return;
      input.value = '';
      state.store.addAgenda(text, state.me ? state.me.name : '피클');
    });
  }

  if (el.agendaList) {
    el.agendaList.addEventListener('click', ev => {
      const item = ev.target.closest('.agenda-item');
      if (!item) return;
      const id = item.dataset.id;
      if (ev.target.classList.contains('agenda-del')) {
        state.store.removeAgenda(id);
        return;
      }
      if (ev.target.type === 'checkbox') {
        state.store.toggleAgenda(id, ev.target.checked);
      }
    });
  }

  // 모달 열기
  const meBtn = $('#meBtn');
  if (meBtn) {
    meBtn.addEventListener('click', () => {
      if (!state.me) { openModal($('#joinScrim')); return; }
      openProfileModal();
    });
  }
  const dbBtn = $('#dbBtn');
  if (dbBtn) dbBtn.addEventListener('click', openDbModal);
  const joinDbBtn = $('#joinDbBtn');
  if (joinDbBtn) joinDbBtn.addEventListener('click', openDbModal);
  const inviteBtn = $('#inviteBtn');
  if (inviteBtn) inviteBtn.addEventListener('click', openInviteModal);
  const meDbBtn = $('#meDbBtn');
  if (meDbBtn) meDbBtn.addEventListener('click', () => { closeModal($('#meScrim')); openDbModal(); });
  const meInviteBtn = $('#meInviteBtn');
  if (meInviteBtn) meInviteBtn.addEventListener('click', () => { closeModal($('#meScrim')); openInviteModal(); });

  const joinEnter = $('#joinEnter');
  if (joinEnter) joinEnter.addEventListener('click', enterOffice);

  const meSave = $('#meSave');
  if (meSave) {
    meSave.addEventListener('click', () => {
      if (!state.me) return;
      const name = ($('#meNameInput').value || '').trim() || state.me.name;
      state.me.name = name.slice(0, 14);
      state.me.glyph = pickerValue('meGlyphs') || state.me.glyph;
      state.me.color = pickerValue('meColors') || state.me.color;
      state.me.status = pickerValue('meStatus') || state.me.status;
      saveProfile();
      renderHeaderMe();
      const p = localPlayer();
      if (p) {
        p.name = state.me.name; p.glyph = state.me.glyph; p.color = state.me.color; p.status = state.me.status;
        p.faceKey = '';
        paintPlayer(p);
      }
      renderPeople();
      if (state.store) state.store.setMe(profileWithPosition());
      closeModal($('#meScrim'));
      toast('캐릭터를 저장했습니다');
    });
  }

  const dbConnect = $('#dbConnect');
  if (dbConnect) dbConnect.addEventListener('click', connectFromModal);
  const dbOff = $('#dbOff');
  if (dbOff) dbOff.addEventListener('click', goDemo);

  const inviteCopy = $('#inviteCopy');
  if (inviteCopy) {
    inviteCopy.addEventListener('click', async () => {
      const input = $('#inviteUrl');
      input.select();
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(input.value);
        } else {
          document.execCommand('copy');
        }
        toast('초대 링크를 복사했습니다');
      } catch (e) {
        toast('복사하지 못했습니다. 링크를 직접 선택해 복사해주세요.', 'warn');
      }
    });
  }

  // 모달 공통 닫기
  $$('.scrim').forEach(scrim => {
    scrim.addEventListener('mousedown', ev => {
      if (ev.target !== scrim) return;
      if (scrim.id === 'joinScrim') return; // 입장 전에는 캐릭터를 골라야 합니다
      closeModal(scrim);
    });
  });
  $$('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const scrim = btn.closest('.scrim');
      if (scrim) closeModal(scrim);
    });
  });
}

function openProfileModal() {
  if (!state.me) return;
  $('#meNameInput').value = state.me.name;
  buildPickers('me', 'meGlyphs');
  setPicker('meGlyphs', state.me.glyph);
  setPicker('meColors', state.me.color);
  setPicker('meStatus', state.me.status);
  // 선택된 자음은 지금 색으로 미리보기
  $$('.glyph-opt', $('#meGlyphs')).forEach(n => {
    n.innerHTML = spriteSVG(n.dataset.value, n.dataset.value === state.me.glyph ? state.me.color : COLORS[0]) +
      '<span class="glyph-label">' + n.dataset.value + '</span>';
  });
  setPicker('meGlyphs', state.me.glyph);
  openModal($('#meScrim'));
}

function openDbModal() {
  const url = $('#dbUrl');
  const json = $('#dbJson');
  const err = $('#dbError');
  if (err) { err.hidden = true; err.textContent = ''; }
  if (state.dbValue) {
    if (state.dbValue.charAt(0) === '{') {
      if (json) json.value = state.dbValue;
    } else if (url) {
      url.value = state.dbValue;
    }
  }
  openModal($('#dbScrim'));
}

function openInviteModal() {
  const input = $('#inviteUrl');
  if (input) input.value = inviteLink();
  const note = $('#inviteNote');
  if (note) {
    note.textContent = state.dbValue
      ? '이 링크에는 DB 주소가 포함되어 있습니다. 받는 사람은 별도 설정 없이 바로 접속합니다.'
      : '아직 데모 모드입니다. 실시간 DB를 연결하면 링크만으로 같은 오피스에 접속할 수 있습니다.';
  }
  openModal($('#inviteScrim'));
}

function addRipple(px, py) {
  if (!el.rippleLayer) return;
  const node = document.createElement('div');
  node.className = 'click-ripple';
  node.style.left = px + 'px';
  node.style.top = py + 'px';
  el.rippleLayer.appendChild(node);
  setTimeout(() => { if (node.parentNode) node.parentNode.removeChild(node); }, 640);
}

function setupJoinModal() {
  buildPickers('join', 'joinGlyphs');

  const saved = loadProfile();
  const nameInput = $('#joinName');
  if (nameInput && saved && saved.name) nameInput.value = saved.name;
  else if (nameInput) nameInput.value = '오이';

  const glyph = (saved && saved.glyph) || 'ㅇ';
  const color = (saved && saved.color) || COLORS[0];
  const status = (saved && saved.status) || 'work';

  setPicker('joinGlyphs', glyph);
  setPicker('joinColors', color);
  setPicker('joinStatus', status);
  $$('.glyph-opt', $('#joinGlyphs')).forEach(n => {
    n.innerHTML = spriteSVG(n.dataset.value, n.dataset.value === glyph ? color : COLORS[0]) +
      '<span class="glyph-label">' + n.dataset.value + '</span>';
  });
  setPicker('joinGlyphs', glyph);

  const art = $('#joinArt');
  if (art) {
    art.innerHTML =
      '<div class="art-sprite">' + spriteSVG('ㅇ', '#C8A2FF') + '</div>' +
      '<div class="art-sprite">' + spriteSVG('ㅁ', '#7ED9BB') + '</div>' +
      '<div class="art-sprite">' + spriteSVG('ㅅ', '#87BEFF') + '</div>' +
      '<p class="art-caption">자음 몸통을 골라<br/>나만의 피클로 입장</p>';
  }

  const brand = $('#brandMark');
  if (brand) brand.innerHTML = spriteSVG('ㅇ', '#C8A2FF');
}

async function boot() {
  el.mapWrap = $('#mapWrap');
  el.charLayer = $('#charLayer');
  el.rippleLayer = $('#rippleLayer');
  el.peopleList = $('#peopleList');
  el.roomSummary = $('#roomSummary');
  el.chatLog = $('#chatLog');
  el.agendaList = $('#agendaList');
  el.myRoom = $('#myRoom');
  el.roomCounts = $('#roomCounts');
  el.meGlyph = $('#meGlyph');
  el.meName = $('#meName');
  el.meDot = $('#meDot');
  el.connChip = $('#connChip');
  el.connChipText = $('#connChipText');
  el.connLabel = $('#connLabel');
  el.mapFootNote = $('#mapFootNote');

  buildWalkGrid0();
  setupJoinModal();
  bindEvents();
  layoutMap();
  requestAnimationFrame(frame);
  renderRoomUI();

  // DB 설정 우선순위: ?db= → 저장값 → firebase-config.js
  const params = new URLSearchParams(location.search);
  const fromUrl = params.get('db');
  let dbValue = '';
  if (fromUrl) dbValue = fromUrl;
  else {
    try { dbValue = localStorage.getItem(KEY_DB) || ''; } catch (e) { dbValue = ''; }
  }
  if (!dbValue && FIREBASE_CONFIG) {
    dbValue = dbValueFromConfig(FIREBASE_CONFIG);
  }

  let config = null;
  if (dbValue) {
    try { config = parseDbValue(dbValue); } catch (e) { config = null; }
  }
  state.dbValue = dbValue && config ? dbValue : '';
  if (fromUrl && !config) toast('링크의 DB 주소를 읽지 못해 데모 모드로 시작합니다.', 'warn');

  const saved = loadProfile();
  if (saved) {
    state.me = {
      uid: ensureUid(),
      name: saved.name,
      glyph: saved.glyph || 'ㅇ',
      color: saved.color || COLORS[0],
      status: saved.status || 'work'
    };
    renderHeaderMe();
  }

  await useStore(config);

  if (state.me) {
    spawnLocalPlayer(false);
  } else {
    openModal($('#joinScrim'));
  }

  if (state.dbValue && state.kind === 'firebase' && fromUrl) {
    try { localStorage.setItem(KEY_DB, state.dbValue); } catch (e) { /* noop */ }
  }
}

boot();
