// 비행 물리 — 엔진(실제 비행 · 궤적 미리보기)과 스테이지 생성기(코스 검증 · 아이템 배치)가 같이 쓴다
//  약한 아래 중력 + 행성 인력, 빠른 총알은 잘게 나눠 이동(터널링 방지)
//  벽: shield(행성을 감싼 방어막 호, 닿으면 소멸) · wall(우주 방벽 선분, 소멸) · cushion(당구 쿠션 선분, 튕김)
export const MAX_PULL = 150;
export const LAUNCH_SPEED = 36;
export const MAX_SPEED = 66;
export const GRAV = 0.2;
export const PLANET_G = 0.34;
export const PLANET_REACH = 3.2;
export const CUSHION_E = 1.06;   // 쿠션에 튕기면 살짝 빨라진다
export const HIT_UNIT = 125;     // 아이템 없이 기본 능력치로 행성에 한 발 맞혔을 때 핵 피해 (대략)

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// 하늘 천장: 아무리 세게 · 높이 쏴도 포물선 꼭대기가 이 높이를 넘지 않는다 (화면 밖으로 사라져 안 내려오는 일 방지)
//  가장 높은 행성 꼭대기보다 넉넉히 위, 그리고 새총에서 최대 2100px 위
export function skyCeil(world) {
  let top = Infinity;
  for (const q of planetsOf(world)) top = Math.min(top, q.y - q.R);
  return Math.min(world.sling.y - 2100, top - 700);
}
// 위로 향한 속도를 줄여 꼭대기가 천장에 닿게 (옆 속도는 그대로)
export function capLaunch(v, world) {
  const h = world.sling.y - skyCeil(world), vmax = Math.sqrt(2 * GRAV * h) - GRAV / 2;
  if (v.vy < -vmax) v.vy = -vmax;
  return v;
}
// 발사 각도(도, 위쪽 +) · 당김 비율 → 속도 (world 를 주면 천장까지 반영)
export function launchVel(deg, f, speedMult = 1, world = null) {
  const a = (deg * Math.PI) / 180, s = LAUNCH_SPEED * f * speedMult;
  const v = { vx: Math.cos(a) * s, vy: -Math.sin(a) * s };
  return world ? capLaunch(v, world) : v;
}

// 행성 여러 개 — world.planets 배열 (예전 world.planet 하나도 받는다)
export const planetsOf = (w) => w.planets || (w.planet ? [w.planet] : []);
const plOf = (pl, w) => (Array.isArray(pl) ? pl[w.pi || 0] : pl);
// 총알이 노릴 행성: 앞쪽에 있는 살아 있는 행성 중 가장 가까운 것 (없으면 그냥 가장 가까운 것)
export function aimPlanet(pls, o) {
  if (!Array.isArray(pls)) return pls && !pls.gone ? pls : null;
  let best = null, bd = Infinity, back = null, bk = Infinity;
  for (const pl of pls) {
    if (pl.gone) continue;
    const dx = pl.x - o.x, dy = pl.y - o.y, d = Math.hypot(dx, dy) - pl.R;
    if (dx * (o.vx || 0) + dy * (o.vy || 0) > 0) { if (d < bd) { bd = d; best = pl; } }
    else if (d < bk) { bk = d; back = pl; }
  }
  return best || back;
}

export function applyGravity(o, pl, gk = 1, pk = 1) {
  o.vy += GRAV * gk;
  if (Array.isArray(pl)) { for (const q of pl) pullTo(o, q, pk); return; }
  pullTo(o, pl, pk);
}
function pullTo(o, pl, pk) {
  if (!pl || pl.gone) return;
  const dx = pl.x - o.x, dy = pl.y - o.y, d = Math.hypot(dx, dy), reach = pl.R * PLANET_REACH;
  if (d >= reach || d < 1) return;
  const a = PLANET_G * (pl.R / Math.max(d, pl.R)) ** 2 * clamp((reach - d) / (pl.R * 0.6), 0, 1) * pk;
  o.vx += (dx / d) * a; o.vy += (dy / d) * a;
}

const inArc = (a, a0, a1) => (((a - a0) % TAU) + TAU) % TAU <= a1 - a0;

// 반지름 r 원이 닿은 벽 { w, nx, ny(바깥 방향 법선), depth } 또는 null
export function wallContact(x, y, r, walls, pl) {
  for (const w of walls) {
    if (w.type === 'shield') {
      const P = plOf(pl, w);
      if (!P || P.gone) continue;
      const dx = x - P.x, dy = y - P.y, d = Math.hypot(dx, dy) || 1;
      const gap = Math.abs(d - w.r);
      if (gap > r + w.th / 2) continue;
      const pad = (r + w.th / 2) / w.r;
      if (!inArc(Math.atan2(dy, dx), w.a0 - pad, w.a1 + pad)) continue;
      const s = d > w.r ? 1 : -1;
      return { w, nx: (dx / d) * s, ny: (dy / d) * s, depth: r + w.th / 2 - gap };
    }
    const ex = w.x2 - w.x1, ey = w.y2 - w.y1;
    const t = clamp(((x - w.x1) * ex + (y - w.y1) * ey) / (ex * ex + ey * ey), 0, 1);
    const dx = x - (w.x1 + ex * t), dy = y - (w.y1 + ey * t), d = Math.hypot(dx, dy);
    if (d > r + w.th / 2) continue;
    return { w, nx: dx / (d || 1), ny: dy / (d || 1), depth: r + w.th / 2 - d };
  }
  return null;
}

// 쿠션 반사 (o: {x, y, vx, vy})
export const BUBBLE_E = 0.9;      // 비눗방울 방패로 튕길 때
export function reflect(o, c, e = CUSHION_E) {
  const vn = o.vx * c.nx + o.vy * c.ny;
  if (vn < 0) {
    o.vx = (o.vx - 2 * vn * c.nx) * e;
    o.vy = (o.vy - 2 * vn * c.ny) * e;
  }
  o.x += c.nx * (c.depth + 0.5); o.y += c.ny * (c.depth + 0.5);
}

// 두 점 사이 직선이 벽에 막히지 않았나 (자동 유도용)
export function pathClear(x0, y0, x1, y1, r, walls, pl) {
  const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(L / 20));
  for (let i = 1; i <= n; i++) if (wallContact(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, r, walls, pl)) return false;
  return true;
}

// 부스터: 1.45배 가속 + (행성까지 막힌 데가 없으면) 행성 쪽으로 방향을 튼다. 엔진 · 생성기 공용
export const BOOST_STEPS = 66;   // 1100ms
export const ITEM_R = { star: 22, boost: 30, grow: 30, magnet: 30, bomb: 32 };
export function boostKick(o, pls, walls, r) {
  const sp = Math.hypot(o.vx, o.vy) || 1, s = Math.min(MAX_SPEED * 1.15, Math.max(sp * 1.45, 32));
  let ux = o.vx / sp, uy = o.vy / sp;
  const pl = aimPlanet(pls, o);
  if (pl) {
    const dx = pl.x - o.x, dy = pl.y - o.y, d = Math.hypot(dx, dy) || 1;
    if ((dx * ux + dy * uy) / d > 0 && pathClear(o.x, o.y, pl.x - (dx / d) * pl.R, pl.y - (dy / d) * pl.R, r * 1.15, walls, pls)) {
      ux = ux * 0.35 + (dx / d) * 0.65; uy = uy * 0.35 + (dy / d) * 0.65;
      const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
    }
  }
  o.vx = ux * s; o.vy = uy * s;
}

export function outOfBounds(b, pl) {
  const L = Array.isArray(pl) ? pl : [pl];
  let maxX = -Infinity, minY = Infinity;
  for (const q of L) { maxX = Math.max(maxX, q.x + q.R); minY = Math.min(minY, q.y); }
  return b.x < -1600 || b.x > maxX + 1400 || b.y > 1400 || b.y < minY - 3000;
}

// 발사 시뮬레이션. world: { sling, home, planet: {x, y, R}, walls }
// o: { r, every(점 기록 간격, 0 = 안 남김), maxSteps, surfR(a) 깎인 행성 표면, items(부스터 · 커지기 효과를 반영),
//      from {x, y}(시작점, 없으면 새총), onStep(b, i) → true 면 그 자리에서 멈춤(end 'skill'),
//      b.gk / b.pk / b.cap 을 onStep 에서 바꾸면 중력 · 최고 속도를 덮어쓴다 (스킬 미리보기용),
//      body.gm 중력 배율(활강 스킨), shield 방어막·방벽에 튕기는 횟수(비눗방울 스킨) }
//  surfR(a, k): k 번째 행성의 깎인 표면. hit.pi = 맞은 행성 번호
// 유도 비행 한 스텝 (엔진 · 미리보기 공용) — 오래 날수록 · 가까울수록 더 급하게 꺾는다
// h: { tx, ty, speed, turn, acc, delay }, age: 발사 후 ms
export function steerStep(b, h, tx, ty, age) {
  const cur = Math.atan2(b.vy, b.vx), want = Math.atan2(ty - b.y, tx - b.x);
  let da = ((want - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const a = age - (h.delay || 0), dist = Math.hypot(tx - b.x, ty - b.y);
  const turn = a < 0 ? 0 : Math.min(0.7, h.turn * (1 + a / 500) + (dist < 600 ? 0.25 * (1 - dist / 600) : 0));
  da = clamp(da, -turn, turn);
  const sp = Math.min(h.speed, Math.hypot(b.vx, b.vy) + (h.acc || 1));
  b.vx = Math.cos(cur + da) * sp; b.vy = Math.sin(cur + da) * sp;
}

export function simulate(world, vx, vy, o = {}) {
  let r = o.r ?? 24;
  const r0 = r, its = o.items ? o.items.filter((q) => q.type === 'boost' || q.type === 'grow') : null, picked = [];
  let boostLeft = 0, shieldLeft = o.shield || 0;
  const every = o.every ?? 3, maxSteps = o.maxSteps ?? 800;
  const pl = planetsOf(world), h = world.home;
  let walls = world.walls || [];
  const breaks = []; // 필살기: 부수거나(breakWalls) 뚫고(ghost) 지나간 벽 자리
  const st0 = o.from || world.sling;
  const b = { x: st0.x, y: st0.y, vx, vy, r: 0 };
  if (o.body) Object.assign(b, o.body);
  const pts = [], bounces = [];
  let hit = null, end = 'out', blockAt = null;
  let minX = b.x, maxX = b.x, minY = b.y, maxY = b.y;
  outer: for (let i = 1; i <= maxSteps; i++) {
    if (o.steer) o.steer(b, i); // 유도 필살기: 중력 대신 목표로 꺾는다
    else applyGravity(b, pl, (b.gk ?? (boostLeft > 0 ? 0.3 : 1)) * (b.gm ?? 1), b.pk ?? 1);
    if (boostLeft > 0) boostLeft--;
    const sp = Math.hypot(b.vx, b.vy), cap = b.cap ?? MAX_SPEED * (boostLeft > 0 ? 1.15 : 1);
    if (sp > cap) { b.vx *= cap / sp; b.vy *= cap / sp; }
    const n = clamp(Math.ceil(Math.min(sp, cap) / 7), 1, 14);
    for (let k = 0; k < n; k++) {
      b.x += b.vx / n; b.y += b.vy / n;
      if (its) {
        for (const q of its) {
          if (picked.includes(q) || Math.hypot(q.x - b.x, q.y - b.y) >= r + ITEM_R[q.type] * 1.4) continue;
          picked.push(q);
          if (q.type === 'grow') r = Math.min(r0 * 3, r * 1.3);
          else { boostKick(b, pl, walls, r); boostLeft = BOOST_STEPS; }
        }
      }
      const c = wallContact(b.x, b.y, r, walls, pl);
      if (c && o.breakWalls && c.w.type !== 'cushion' && (o.breakWalls === 'all' || o.breakWalls.includes(c.w.type))) {
        breaks.push({ x: b.x, y: b.y, type: c.w.type, ghost: !!o.ghost });
        walls = walls.filter((w) => w !== c.w);
      } else if (c) {
        if (c.w.type === 'cushion') { reflect(b, c); bounces.push({ x: b.x, y: b.y, i: pts.length / 2, w: walls.indexOf(c.w) }); }
        else if (shieldLeft > 0) { shieldLeft--; reflect(b, c, BUBBLE_E); bounces.push({ x: b.x, y: b.y, i: pts.length / 2, w: walls.indexOf(c.w), bubble: true }); }
        else { end = 'blocked'; blockAt = { x: b.x, y: b.y }; break outer; }
      }
      for (let k = 0; k < pl.length; k++) {
        const q = pl[k];
        if (q.gone) continue;
        const dx = b.x - q.x, dy = b.y - q.y, d = Math.hypot(dx, dy);
        if (d - r > q.R) continue;
        if (o.phase) { if (d - r * 0.6 < q.coreR) { hit = { x: b.x, y: b.y, pi: k, core: true }; end = 'hit'; break outer; } continue; } // 지층을 뚫고 핵까지
        // 엔진(_cellAt)과 같은 기준: 총알 반지름의 3/4 만큼 파고들어야 맞은 것 (스치기만 하면 지나간다)
        if (d - r * 0.75 < (o.surfR ? o.surfR(Math.atan2(dy, dx), k) : q.R)) { hit = { x: b.x, y: b.y, pi: k }; end = 'hit'; break outer; }
      }
    }
    minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x); minY = Math.min(minY, b.y); maxY = Math.max(maxY, b.y);
    if (every && i % every === 0) pts.push(b.x, b.y);
    b.r = r;
    if (o.onStep && o.onStep(b, i)) { end = 'skill'; break; }
    if (!o.steer && i > 12 && Math.hypot(b.x - h.cx, b.y - h.cy) < h.r + r * 0.6) { end = 'ground'; break; }
    if (outOfBounds(b, pl)) break;
  }
  if (every) pts.push(b.x, b.y);
  minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x); minY = Math.min(minY, b.y); maxY = Math.max(maxY, b.y);
  return { pts, hit, bounces, breaks, walls, end, blockAt, picked, apex: minY, box: [minX, minY, maxX, maxY], at: { x: b.x, y: b.y, vx: b.vx, vy: b.vy, r } };
}
