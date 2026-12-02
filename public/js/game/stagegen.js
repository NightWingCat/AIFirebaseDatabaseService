// 시드 기반 절차적 스테이지 생성 (docs/DESIGN.md §6)
// 결과는 순수 데이터 — engine.js 가 물리 바디로 만든다.
import { mulberry32, hash32 } from './rng.js';
import { MATERIALS, ALIENS } from './data.js';
import { stageParams } from './difficulty.js';

export const WORLD = { w: 1600, h: 800, groundY: 720, zoneL: 760, zoneR: 1560 };

// ── 랜드마크 레지스트리: (s, P) => 패턴 이름 | null ─────
// 항목만 추가하면 특정 스테이지에 손으로 만든 패턴을 끼울 수 있다
export const LANDMARKS = [
  (s) => (s === 1 ? 'tutorial' : null),
  (s, P) => (P.boss ? 'mothershipCore' : null),
];

export function generateStage(seed, s, D) {
  const P = stageParams(s, D);
  const rng = mulberry32(hash32(seed, s));
  const out = {
    seed, stage: s, params: P, blocks: [], aliens: [], platforms: [],
    hill: P.chapter >= 2 ? rng.int(0, 50) : 0,
  };
  out.sling = { x: 230, y: WORLD.groundY - 150 - out.hill };

  const landmark = LANDMARKS.map((f) => f(s, P)).find(Boolean);
  const slots = [];
  if (landmark && BUILDERS[landmark]) BUILDERS[landmark](out, rng, P, slots);
  else buildProcedural(out, rng, P, slots);

  placeAliens(out, rng, P, slots);
  return out;
}

// ── 재질 고르기: 해금된 재질 중 후반 재질일수록 스테이지가 오를수록 가중 ─────
function pickMaterial(rng, P, s) {
  const unlock = { wood: 1, ice: 4, iron: 11, alloy: 21 };
  return rng.weighted(P.materials, (m) => (m === 'wood' ? 3 : 1.2 + Math.min(2.5, (s - unlock[m]) * 0.12)));
}

const block = (out, x, y, w, h, mat, P) => {
  out.blocks.push({ x, y, w, h, mat, hp: Math.round(MATERIALS[mat].hp * P.blockHp * (w * h) / (20 * 90)) });
};

// ── 구조물 패턴 ───────────────────────────────────
// 각 빌더는 (out, rng, P, x0, slots) → 사용한 폭. slots 엔 외계인이 설 자리 {x, y(발 위치)} 추가
const PATTERNS = {
  tower(out, rng, P, x0, slots) {
    const floors = rng.int(1, Math.min(4, 1 + Math.floor(P.stage / 4)));
    const span = rng.int(90, 130);
    const mat = pickMaterial(rng, P, P.stage);
    let base = WORLD.groundY;
    const cx = x0 + span / 2 + 10;
    for (let i = 0; i < floors; i++) {
      const ch = rng.int(70, 95);
      const colMat = rng.chance(0.25) ? pickMaterial(rng, P, P.stage) : mat;
      block(out, cx - span / 2, base - ch / 2, 20, ch, colMat, P);
      block(out, cx + span / 2, base - ch / 2, 20, ch, colMat, P);
      slots.push({ x: cx, y: base, inside: true });
      block(out, cx, base - ch - 9, span + 34, 18, mat, P);
      base -= ch + 18;
    }
    slots.push({ x: cx, y: base, top: true });
    return span + 20;
  },
  pyramid(out, rng, P, x0, slots) {
    const rows = rng.int(3, Math.min(5, 3 + Math.floor(P.stage / 8)));
    const sz = 48; // 가운데 빈칸에 외계인(지름 최대 44)이 들어가는 크기
    const mat = pickMaterial(rng, P, P.stage);
    const width = rows * sz;
    for (let r = 0; r < rows; r++) {
      const n = rows - r;
      const startX = x0 + (width - n * sz) / 2 + sz / 2;
      for (let i = 0; i < n; i++) {
        const y = WORLD.groundY - sz / 2 - r * sz;
        // 가운데를 비워 외계인 자리를 만든다 (맨 아래 줄 제외)
        if (r === 1 && n >= 3 && i === Math.floor(n / 2)) { slots.push({ x: startX + i * sz, y: y + sz / 2, inside: true }); continue; }
        block(out, startX + i * sz, y, sz, sz, mat, P);
      }
    }
    slots.push({ x: x0 + width / 2, y: WORLD.groundY - rows * sz, top: true });
    return width;
  },
  bunker(out, rng, P, x0, slots) {
    const span = rng.int(70, 90);
    const ch = rng.int(60, 75);
    const mat = pickMaterial(rng, P, P.stage);
    const base = WORLD.groundY;
    for (let i = 0; i < 3; i++) block(out, x0 + 10 + i * span, base - ch / 2, 20, ch, mat, P);
    block(out, x0 + 10 + span / 2, base - ch - 9, span + 30, 18, mat, P);
    block(out, x0 + 10 + span * 1.5, base - ch - 9, span + 30, 18, mat, P);
    slots.push({ x: x0 + 10 + span / 2, y: base, inside: true });
    slots.push({ x: x0 + 10 + span * 1.5, y: base, inside: true });
    // 지붕 위 작은 상자
    const roofY = base - ch - 18;
    for (let i = 0; i < rng.int(1, 3); i++) block(out, x0 + 40 + i * 50, roofY - 18, 36, 36, mat, P);
    slots.push({ x: x0 + 10 + span, y: roofY - 36, top: true });
    return span * 2 + 20;
  },
  pillar(out, rng, P, x0, slots) {
    const n = rng.int(2, 3);
    const mat = pickMaterial(rng, P, P.stage);
    let base = WORLD.groundY;
    for (let i = 0; i < n; i++) {
      const h = rng.int(80, 100);
      block(out, x0 + 20, base - h / 2, 28, h, mat, P);
      base -= h;
    }
    block(out, x0 + 20, base - 8, 70, 16, mat, P);
    slots.push({ x: x0 + 20, y: base - 16, top: true });
    return 50;
  },
  bridge(out, rng, P, x0, slots) {
    const mat = pickMaterial(rng, P, P.stage);
    const h = rng.int(90, 120);
    const gap = rng.int(110, 150);
    const base = WORLD.groundY;
    block(out, x0 + 15, base - h / 2, 30, h, mat, P);
    block(out, x0 + 45 + gap, base - h / 2, 30, h, mat, P);
    block(out, x0 + 30 + gap / 2, base - h - 9, gap + 70, 18, mat, P);
    slots.push({ x: x0 + 30 + gap / 2, y: base, inside: true });
    slots.push({ x: x0 + 30 + gap / 2, y: base - h - 18, top: true });
    return gap + 60;
  },
};
const PATTERN_WEIGHTS = { tower: 4, pyramid: 2, bunker: 2, pillar: 1.5, bridge: 1.5 };

function buildProcedural(out, rng, P, slots) {
  const names = Object.keys(PATTERNS);
  let count = P.structures;
  // 구조물을 좌→우로 배치, 구역을 넘으면 개수를 줄인다
  let x = WORLD.zoneL + rng.int(0, 60);
  for (let i = 0; i < count; i++) {
    const name = rng.weighted(names, (n) => PATTERN_WEIGHTS[n]);
    if (x > WORLD.zoneR - 120) break;
    const before = out.blocks.length;
    const used = PATTERNS[name](out, rng, P, x, slots);
    if (x + used > WORLD.zoneR) { // 넘치면 되돌림
      out.blocks.length = before;
      while (slots.length && slots[slots.length - 1].x > WORLD.zoneR - 20) slots.pop();
      break;
    }
    x += used + rng.int(30, 80);
  }
  // 챕터 3+: 부유 플랫폼
  if (P.chapter >= 3 && rng.chance(0.6)) {
    const px = rng.int(WORLD.zoneL + 40, WORLD.zoneR - 160), py = rng.int(340, 470), pw = rng.int(120, 180);
    out.platforms.push({ x: px + pw / 2, y: py, w: pw, h: 16 });
    const mat = pickMaterial(rng, P, P.stage);
    block(out, px + 20, py - 8 - 30, 20, 60, mat, P);
    block(out, px + pw - 20, py - 8 - 30, 20, 60, mat, P);
    block(out, px + pw / 2, py - 8 - 69, pw - 10, 18, mat, P);
    slots.push({ x: px + pw / 2, y: py - 8, inside: true });
  }
}

// ── 랜드마크 패턴 ─────────────────────────────────
const BUILDERS = {
  tutorial(out, rng, P, slots) {
    const base = WORLD.groundY;
    block(out, 1100, base - 40, 20, 80, 'wood', P);
    block(out, 1200, base - 40, 20, 80, 'wood', P);
    block(out, 1150, base - 89, 140, 18, 'wood', P);
    slots.push({ x: 1150, y: base, inside: true });
    slots.push({ x: 1150, y: base - 98, top: true });
  },
  mothershipCore(out, rng, P, slots) {
    const base = WORLD.groundY;
    const mat = P.materials.includes('alloy') ? 'alloy' : P.materials.includes('iron') ? 'iron' : 'wood';
    const cx = 1250;
    // 코어를 감싼 요새: 좌우 탑 + 지붕
    block(out, cx - 110, base - 75, 30, 150, mat, P);
    block(out, cx + 110, base - 75, 30, 150, mat, P);
    block(out, cx, base - 159, 270, 18, mat, P);
    block(out, cx - 70, base - 168 - 30, 24, 60, mat, P);
    block(out, cx + 70, base - 168 - 30, 24, 60, mat, P);
    block(out, cx, base - 168 - 69, 180, 18, mat, P);
    out.aliens.push({ x: cx, y: base - ALIENS.boss.r, kind: 'boss', hp: Math.round(ALIENS.boss.hp * P.enemyHp) });
    slots.push({ x: cx, y: base - 168, inside: true });
    slots.push({ x: cx, y: base - 168 - 78, top: true });
    // 바깥 경비 탑
    PATTERNS.tower(out, rng, P, 840, slots);
    PATTERNS.pillar(out, rng, P, 1480, slots);
  },
};

// ── 외계인 배치 ───────────────────────────────────
function alienKind(rng, P) {
  const kinds = ['slime', ...(P.chapter >= 2 ? ['drone'] : []), ...(P.chapter >= 3 ? ['robot'] : [])];
  return rng.weighted(kinds, (k) => ({ slime: 3, drone: 1.2, robot: 1 + P.chapter * 0.2 }[k]));
}

function placeAliens(out, rng, P, slots) {
  let need = P.aliens - out.aliens.length;
  const free = [...slots];
  // 슬롯을 섞는다 (top 우선은 아님)
  for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
  while (need > 0) {
    let kind = alienKind(rng, P);
    const A = ALIENS[kind];
    let x, y;
    if (kind === 'drone') {
      x = rng.int(WORLD.zoneL + 40, WORLD.zoneR - 40);
      y = rng.int(220, 420);
    } else if (free.length) {
      const sl = free.pop();
      x = sl.x + rng.range(-6, 6);
      y = sl.y - A.r - 1;
    } else {
      // 슬롯이 모자라면 땅 위 빈 곳 (블록·다른 외계인과 겹치지 않는 자리, 없으면 공중 드론)
      y = WORLD.groundY - A.r - 1;
      x = null;
      for (let t = 0; t < 14 && x === null; t++) {
        const cx = rng.int(WORLD.zoneL + 20, WORLD.zoneR - 20);
        const hitBlock = out.blocks.some((b) => Math.abs(b.x - cx) < b.w / 2 + A.r + 4 && b.y + b.h / 2 > y - A.r);
        const hitAlien = out.aliens.some((a) => Math.hypot(a.x - cx, a.y - y) < A.r + ALIENS[a.kind].r + 6);
        if (!hitBlock && !hitAlien) x = cx;
      }
      if (x === null) { kind = 'drone'; x = rng.int(WORLD.zoneL + 40, WORLD.zoneR - 40); y = rng.int(220, 420); }
    }
    out.aliens.push({ x, y, kind, hp: Math.round(ALIENS[kind].hp * P.enemyHp) });
    need--;
  }
}
