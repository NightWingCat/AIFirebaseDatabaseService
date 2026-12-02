// 시드 기반 절차적 스테이지 생성 — 우주 새총
//  코코비 행성(왼쪽 아래 발사대)에서 멀리 떠 있는 침공군 행성을 향해 쏜다.
//  · 스테이지가 오를수록 방어막(행성을 감싼 호) · 우주 방벽이 직선 코스를 막고,
//    대신 당구 쿠션이 놓여 튕겨서(뱅크샷) 행성에 넣을 수 있다 — 실제 비행 시뮬레이션으로 길이 있는지 검증
//  · 아이템/별은 "행성에 닿는 실제 궤적" 위에 일정 간격으로 놓는다
//  · 핵 체력은 이 스테이지에 필요한 명중 수(초반 1~2발 → 후반 전부 + 아이템)로 정한다
//  결과는 순수 데이터 — engine.js 가 셀/아이템 상태로 만든다.
import { mulberry32, hash32 } from './rng.js';
import { MATERIALS, ALIENS } from './data.js';
import { stageParams } from './difficulty.js';
import { simulate, launchVel, wallContact, HIT_UNIT } from './flight.js';

// 좌표계: 발사대(새총 받침) 바닥이 (0, 0), 위쪽이 -y. 카메라가 따라다니므로 월드 크기는 스테이지마다 다르다
export const WORLD = { viewH: 900, homeR: 2600, slingH: 150 };

const PLANET_TEX = ['mars', 'neptune', 'mercury', 'jupiter', 'saturn', 'uranus', 'venus', 'earth'];
export const planetTexOf = (chapter) => PLANET_TEX[(chapter - 1) % PLANET_TEX.length];

const matHp = (m) => MATERIALS[m].hp / 60;
const DEG = Math.PI / 180;

// 이 스테이지를 깨려면 몇 발을 맞혀야 하나 (아이템 없이 기본 능력치 기준)
export function hitsNeeded(P) {
  const s = P.stage;
  let n = s <= 2 ? 1 : s <= 6 ? 2 : s <= 12 ? 3 : 4;
  if (P.boss) n++;
  return Math.max(1, Math.min(P.shots, n));
}
// 코스마다 놓인 아이템 꾸러미(커지기 · 별 · 부스터)를 먹고 맞혔을 때 한 발이 대략 1.6~1.8배 —
//  초반엔 아이템 없이도 깨지고, 3스테이지부터 조금씩, 8스테이지부터는 아이템을 먹고 맞혀야 필요 발 수 안에 깨진다
export function itemNeed(P) {
  const s = P.stage;
  return (s <= 2 ? 1 : s < 8 ? 1.2 : 1.3 + Math.min(0.2, 0.02 * (s - 8))) * (P.boss ? 1.05 : 1);
}
// 장애물 단계: 0 없음 · 1 앞쪽 방어막 + 쿠션 1 · 2 넓은 방어막 + 방벽 + 쿠션 2 · 3 뒤쪽만 열림 + 쿠션 2~3
export function obstacleTier(P) {
  const s = P.stage;
  return Math.min(3, (s < 4 ? 0 : s < 8 ? 1 : s < 15 ? 2 : 3) + (P.boss && s >= 4 ? 1 : 0));
}

export function generateStage(seed, s, D) {
  const P = stageParams(s, D);
  const P1 = stageParams(1, D);
  const rng = mulberry32(hash32(seed, s, 'space'));
  const lane = Math.min(5200, 2500 + 95 * (s - 1)) + (P.boss ? 500 : 0);

  // ── 침공군 행성 ──
  let R = Math.min(520, 225 + 5 * (s - 1) + 14 * P.structures);
  if (P.boss) R = Math.min(640, R * 1.28);
  const coreR = Math.max(58, Math.round(R * 0.26));
  const planet = {
    x: lane, y: -Math.round(rng.range(260, 680)), R, coreR,
    tex: planetTexOf(P.chapter), ring: planetTexOf(P.chapter) === 'saturn' || (P.boss && rng.chance(0.5)),
    boss: P.boss, rings: [],
  };
  const thick = 54;
  const n = Math.max(2, Math.floor((R - coreR) / thick));
  const step = (R - coreR) / n;
  for (let i = 0; i < n; i++) {
    const r1 = R - i * step, r0 = r1 - step;
    const depth = i / Math.max(1, n - 1);
    const mats = P.materials;
    const mat = i === 0 ? mats[0] : mats[Math.min(mats.length - 1, Math.floor(depth * mats.length + rng.range(-0.3, 0.6)))] || mats[0];
    const sectors = Math.max(8, Math.round((2 * Math.PI * (r0 + r1) / 2) / 62));
    const hp = Math.round(34 * P.blockHp * matHp(mat) * (1 + depth * 0.5) * (P.boss ? 1.25 : 1));
    planet.rings.push({ r0, r1, sectors, mat, hp });
  }
  // 핵: 필요한 명중 수 × 한 발 피해 × 아이템 요구 × 성장(런 카드로 강해지는 만큼)
  const need = hitsNeeded(P);
  const growth = Math.sqrt(Math.max(1, P.blockHp / Math.max(0.01, P1.blockHp)));
  planet.coreHp = Math.round(HIT_UNIT * (need - 0.35) * itemNeed(P) * growth);

  const sling = { x: 0, y: -WORLD.slingH };
  const home = { cx: -260, cy: WORLD.homeR - 6, r: WORLD.homeR };
  const world = { sling, home, planet: { x: planet.x, y: planet.y, R }, walls: [] };

  // ── 장애물 + 쿠션: 실제로 쏴 보며 "직선은 막히고 뱅크샷은 들어가는" 배치를 찾는다 ──
  const tier = obstacleTier(P);
  if (tier > 0) {
    let best = null, shrink = 0;
    for (let k = 0; k < 14; k++) {
      const walls = buildWalls(tier, mulberry32(hash32(seed, s, 'walls', k)), planet, lane, shrink);
      world.walls = walls;
      const res = sweep(world, 3, 0.06);
      const bank = res.filter((q) => q.hit && q.bounces > 0).length;
      const direct = res.filter((q) => q.hit && !q.bounces).length;
      const ok = bank >= 3 && (tier === 1 ? direct > 0 : direct <= Math.max(1, res.length * 0.03));
      if (!best || bank > best.bank) best = { walls, bank };
      if (ok) { best = { walls, bank }; break; }
      if (k >= 5) shrink += 10 * DEG;
    }
    // 끝내 뱅크샷 길이 없으면 막는 벽은 빼고 쿠션만 남긴다 (깰 수 없는 스테이지 방지)
    world.walls = best.bank > 0 ? best.walls : best.walls.filter((w) => w.type === 'cushion');
  }

  // ── 코스(lane): 행성에 닿는 궤적 중 대표 2~3개 ──
  const lanes = pickLanes(sweep(world, 2, 0.03), tier).map((l) => {
    const v = launchVel(l.a, l.f);
    const sim = simulate(world, v.vx, v.vy, { every: 1, maxSteps: 900 });
    const pts = [];
    for (let i = 0; i < sim.pts.length; i += 2) pts.push({ x: sim.pts[i], y: sim.pts[i + 1] });
    return { ...l, pts, bounceIdx: sim.bounces.map((b) => b.i) };
  });

  // ── 아이템: 코스 위에 일정 간격 ──
  const items = [];
  const put = (type, x, y, min = 60) => {
    if (items.some((q) => Math.hypot(q.x - x, q.y - y) < min)) return false;
    if (wallContact(x, y, 34, world.walls, world.planet)) return false;
    if (Math.hypot(x - planet.x, y - planet.y) < R + 70 || Math.hypot(x - home.cx, y - home.cy) < home.r + 40) return false;
    items.push({ type, x: Math.round(x), y: Math.round(y) });
    return true;
  };
  const bombOk = P.chapter >= 2 || s >= 4;
  const starRows = [];
  // 코스마다 다른 꾸러미 — 어느 길로 쏠지 고르는 재미
  const kits = [
    [['grow', 0.4], ['boost', 0.74]],
    [['magnet', 0.28], ['grow', 0.56]],
    [[bombOk ? 'bomb' : 'grow', 0.48], ['boost', 0.78]],
  ];
  const kitOrder = rng.chance(0.5) ? [0, 1, 2] : [1, 0, 2];
  lanes.forEach((ln, li) => {
    const pts = ln.pts;
    if (pts.length < 10) return;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = cum[cum.length - 1];
    const atLen = (L) => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < L) i++;
      const u = (L - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u, i };
    };
    const bounceFrac = ln.bounceIdx.length ? cum[Math.min(cum.length - 1, ln.bounceIdx[ln.bounceIdx.length - 1])] / total : 0;
    // 파워업 (부스터는 마지막 쿠션 뒤에 — 먹으면 행성 쪽으로 틀기 때문)
    for (const [type, frac] of kits[kitOrder[li % 3]]) {
      let fr = type === 'boost' ? Math.max(frac, bounceFrac + 0.08) : frac;
      fr = Math.min(fr, 0.86);
      const p = atLen(fr * total);
      if (!put(type, p.x, p.y, 90)) continue;
      // 자석 뒤엔 코스 옆으로 나란한 별 줄 하나 — 자석으로 빨아들이는 맛
      if (type === 'magnet') starRows.push({ atLen, total, c: Math.min(0.88, fr + 0.1) * total, off: (rng.chance(0.5) ? 1 : -1) * 150 });
    }
    // 별 줄: 코스를 따라 4줄 × 5개 — 줄 위치는 코스 길이를 4등분한 가운데
    for (let r = 0; r < 4; r++) starRows.push({ atLen, total, c: total * (0.16 + (0.74 * (r + 0.5)) / 4), off: 0 });
  });
  // 별은 파워업을 다 놓은 뒤에 — 줄 단위로 '5개가 전부 고른 간격으로 들어갈 때만' 놓는다
  //  (겹치면 줄을 코스를 따라 조금씩 밀어 보고, 그래도 안 되면 줄째로 뺀다 → 들쭉날쭉한 빈칸이 없다)
  const STAR_STEP = 80, STAR_GAP = 74;
  const free = (x, y) => !items.some((q) => Math.hypot(q.x - x, q.y - y) < (q.type === 'star' ? STAR_GAP : 95))
    && !wallContact(x, y, 34, world.walls, world.planet)
    && Math.hypot(x - planet.x, y - planet.y) >= R + 70 && Math.hypot(x - home.cx, y - home.cy) >= home.r + 40;
  for (const row of starRows) {
    for (const sh of [0, 60, -60, 120, -120, 180, -180]) {
      const pts = [];
      for (let k = 0; k < 5; k++) {
        const L = row.c + sh + (k - 2) * STAR_STEP;
        if (L < row.total * 0.1 || L > row.total * 0.93) break;
        const p = row.atLen(L);
        if (row.off) { const q = row.atLen(L + 12), dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1; p.x += (-dy / l) * row.off; p.y += (dx / l) * row.off; }
        if (!free(p.x, p.y) || pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < STAR_GAP)) break; // 쿠션에서 접히는 곳은 피한다
        pts.push(p);
      }
      if (pts.length < 5) continue;
      for (const p of pts) items.push({ type: 'star', x: Math.round(p.x), y: Math.round(p.y) });
      break;
    }
  }

  // 아이템을 먹은 뒤에도(부스터로 꺾이고 · 커져도) 코스가 행성에 닿는지 확인 — 어긋나게 만드는 부스터/커지기는 코스 뒤쪽으로 옮기거나 뺀다
  for (let it = 0; it < 8; it++) {
    let bad = null, badLane = null;
    for (const ln of lanes) {
      const v = launchVel(ln.a, ln.f);
      const sim = simulate(world, v.vx, v.vy, { every: 0, maxSteps: 900, items });
      if (sim.end === 'hit') continue;
      bad = sim.picked.filter((q) => q.type === 'boost').pop() || sim.picked.pop();
      if (bad) { badLane = ln; break; }
    }
    if (!bad) break;
    items.splice(items.indexOf(bad), 1);
    // 같은 코스의 더 뒤쪽(행성 가까이)에서 다시 시도
    if (!bad.moved && badLane.pts.length > 10) {
      const pts = badLane.pts;
      for (const fr of [0.8, 0.86, 0.7, 0.92]) {
        const q = pts[Math.floor(pts.length * fr)];
        if (Math.hypot(q.x - bad.x, q.y - bad.y) < 120 || !put(bad.type, q.x, q.y, 90)) continue;
        const cand = items[items.length - 1];
        cand.moved = true;
        const v = launchVel(badLane.a, badLane.f);
        if (simulate(world, v.vx, v.vy, { every: 0, maxSteps: 900, items }).end === 'hit') break;
        items.pop();
      }
    }
  }
  for (const q of items) delete q.moved;

  // ── 운석: 코스에서 조금 벗어난 곳 (빗나가면 부딪혀 느려진다) ──
  const meteors = [];
  const nMet = s < 2 ? 0 : Math.min(9, 1 + Math.floor(s / 3));
  const lanePts = lanes.flatMap((l) => l.pts.filter((_, i) => i % 4 === 0));
  for (let t = 0; t < 300 && meteors.length < nMet; t++) {
    const x = rng.range(600, planet.x - R - 250), y = rng.range(planet.y - 900, 0);
    const dl = lanePts.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.y - y)), 1e9);
    if (dl < 150 || dl > 520) continue;
    if (items.some((q) => Math.hypot(q.x - x, q.y - y) < 110) || meteors.some((q) => Math.hypot(q.x - x, q.y - y) < 120)) continue;
    if (wallContact(x, y, 60, world.walls, world.planet) || Math.hypot(x - home.cx, y - home.cy) < home.r + 60) continue;
    meteors.push({ x: Math.round(x), y: Math.round(y), size: rng.pick(['s', 's', 'm', 'l']), spin: rng.range(-0.6, 0.6) });
  }

  // ── 수비대: 표면에 선 외계인 + 궤도를 도는 UFO (+ 보스 스테이지엔 대장) ──
  const defenders = [];
  const ufos = [];
  const used = [];
  const freeAngle = () => {
    for (let t = 0; t < 30; t++) {
      const a = rng.chance(0.75) ? rng.range(Math.PI * 0.55, Math.PI * 1.45) : rng.range(-Math.PI, Math.PI);
      if (used.every((u) => Math.abs(Math.atan2(Math.sin(a - u), Math.cos(a - u))) > 0.22)) { used.push(a); return a; }
    }
    return rng.range(-Math.PI, Math.PI);
  };
  if (P.boss) { const a = -Math.PI / 2 - 0.35; used.push(a); defenders.push({ kind: 'boss', ang: a, hp: Math.round(ALIENS.boss.hp * P.enemyHp) }); }
  const nUfo = P.chapter >= 2 || s >= 3 ? Math.min(5, 1 + Math.floor(P.aliens / 4)) : 0;
  const nGround = Math.max(1, P.aliens - nUfo - (P.boss ? 1 : 0));
  for (let i = 0; i < nGround; i++) {
    const kind = P.chapter >= 3 && rng.chance(0.4) ? 'robot' : 'slime';
    defenders.push({ kind, ang: freeAngle(), hp: Math.round(ALIENS[kind].hp * P.enemyHp) });
  }
  const shielded = world.walls.some((w) => w.type === 'shield');
  for (let i = 0; i < nUfo; i++) {
    ufos.push({ kind: 'drone', orbit: R + (shielded ? rng.range(150, 185) : rng.range(110, 230)), phase: rng.range(0, Math.PI * 2), speed: rng.range(0.25, 0.5) * (rng.chance(0.5) ? 1 : -1), hp: Math.round(ALIENS.drone.hp * P.enemyHp) });
  }

  return {
    seed, stage: s, params: P, lane, sling, planet, defenders, ufos, items, meteors, home,
    walls: world.walls, need, tier,
    lanes: lanes.map((l) => ({ a: l.a, f: l.f, bounces: l.bounces })),
  };
}

// 각도(도) × 당김 비율 격자로 쏴 본다
function sweep(world, da, df) {
  const out = [];
  let ia = 0;
  for (let a = 6; a <= 84; a += da, ia++) {
    let jf = 0;
    for (let f = 0.36; f <= 1.0001; f += df, jf++) {
      const v = launchVel(a, f);
      const r = simulate(world, v.vx, v.vy, { every: 0, maxSteps: 650 });
      out.push({ a, f, ia, jf, hit: !!r.hit, bounces: r.bounces.length, apex: r.apex });
    }
  }
  return out;
}

// 행성에 닿는 조준 중, 조금 빗나가도 들어가는(이웃도 맞는) 대표 코스를 고른다
function pickLanes(res, tier) {
  const key = (ia, jf) => `${ia},${jf}`;
  const map = new Map(res.map((q) => [key(q.ia, q.jf), q]));
  const robust = (q) => {
    let n = 0;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) {
      const o = map.get(key(q.ia + x, q.jf + y));
      if (o && o.hit && (o.bounces > 0) === (q.bounces > 0)) n++;
    }
    return n;
  };
  const hits = res.filter((q) => q.hit).map((q) => ({ ...q, rb: robust(q) }));
  const lanes = [];
  const distinct = (q) => lanes.every((l) => Math.abs(l.apex - q.apex) > 260 || l.bounces !== q.bounces);
  const best = (list) => list.sort((a, b) => b.rb - a.rb || a.f - b.f)[0];
  const bank = hits.filter((q) => q.bounces > 0);
  const direct = hits.filter((q) => !q.bounces).sort((a, b) => b.apex - a.apex); // 낮은 궤적부터
  if (bank.length) lanes.push(best([...bank]));
  // 장애물이 본격적인 단계에선 쿠션 코스를 우선 (직선은 아주 좁은 틈일 때가 많다)
  if (tier >= 2) {
    for (let k = 0; k < 2 && lanes.length < 3; k++) { const more = bank.filter(distinct); if (more.length) lanes.push(best(more)); }
    if (lanes.length >= 2 || !direct.length) return lanes;
  }
  if (direct.length) {
    const third = Math.max(1, Math.floor(direct.length / 3));
    const low = best(direct.slice(0, third));
    if (low && distinct(low)) lanes.push(low);
    const high = best(direct.slice(-third));
    if (high && lanes.length < 3 && distinct(high)) lanes.push(high);
  }
  if (tier >= 2 && lanes.length < 3) {
    const more = bank.filter(distinct);
    if (more.length) lanes.push(best(more));
  }
  return lanes.slice(0, 3);
}

// 장애물 배치 (단계별)
function buildWalls(tier, r, pl, lane, shrink) {
  const W = [];
  const hw = Math.max(18 * DEG, [0, 38, 64, 90][tier] * DEG - shrink);
  const c = Math.PI + r.range(-10, 10) * DEG;
  W.push({ type: 'shield', r: pl.R + 110, th: 22, a0: c - hw, a1: c + hw });
  const seg = (type, cx, cy, L, ang, th) => ({ type, th, x1: cx - (Math.cos(ang) * L) / 2, y1: cy - (Math.sin(ang) * L) / 2, x2: cx + (Math.cos(ang) * L) / 2, y2: cy + (Math.sin(ang) * L) / 2 });
  const cushion = {
    // 행성 뒤 벽 쿠션: 넘겨 쏘고 되튕겨 뒤쪽(열린 쪽)에 꽂는다
    back: () => seg('cushion', pl.x + pl.R + r.range(280, 420), pl.y + r.range(-0.4, 0.2) * pl.R, 2 * pl.R + r.range(200, 400), Math.PI / 2 + r.range(-18, 18) * DEG, 26),
    // 천장 쿠션: 높이 쏘아 맞히면 아래로 꺾여 떨어진다
    ceiling: () => seg('cushion', pl.x - r.range(0, 450), pl.y - pl.R - r.range(420, 700), r.range(520, 800), r.range(-14, 14) * DEG, 26),
    // 바닥 쿠션: 낮게 깔아 쏘면 위로 튀어 오른다
    floor: () => seg('cushion', pl.x - pl.R - r.range(350, 800), pl.y + pl.R + r.range(200, 380), r.range(450, 700), r.range(-20, 8) * DEG, 26),
  };
  const kinds = ['back', 'ceiling', 'floor'];
  for (let i = kinds.length - 1; i > 0; i--) { const j = r.int(0, i); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  const nC = tier === 1 ? 1 : tier === 2 ? 2 : r.int(2, 3);
  for (let i = 0; i < nC; i++) W.push(cushion[kinds[i]]());
  // 가운데 우주 방벽: 낮은·중간 궤적을 막는다
  if (tier >= 2) {
    const x = lane * r.range(0.38, 0.58), bottom = r.range(-260, -60), L = r.range(450, 800);
    W.push(seg('wall', x, bottom - L / 2, L, Math.PI / 2 + r.range(-10, 10) * DEG, 20));
  }
  if (tier >= 3 && r.chance(0.5)) {
    const x = lane * r.range(0.62, 0.75), top = pl.y - pl.R - r.range(700, 1000), L = r.range(380, 600);
    W.push(seg('wall', x, top + L / 2, L, Math.PI / 2 + r.range(-12, 12) * DEG, 20));
  }
  return W;
}
