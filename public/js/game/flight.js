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

// 발사 각도(도, 위쪽 +) · 당김 비율 → 속도
export function launchVel(deg, f, speedMult = 1) {
  const a = (deg * Math.PI) / 180, s = LAUNCH_SPEED * f * speedMult;
  return { vx: Math.cos(a) * s, vy: -Math.sin(a) * s };
}

export function applyGravity(o, pl, gk = 1, pk = 1) {
  o.vy += GRAV * gk;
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
      if (!pl || pl.gone) continue;
      const dx = x - pl.x, dy = y - pl.y, d = Math.hypot(dx, dy) || 1;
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
export function reflect(o, c) {
  const vn = o.vx * c.nx + o.vy * c.ny;
  if (vn < 0) {
    o.vx = (o.vx - 2 * vn * c.nx) * CUSHION_E;
    o.vy = (o.vy - 2 * vn * c.ny) * CUSHION_E;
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
export function boostKick(o, pl, walls, r) {
  const sp = Math.hypot(o.vx, o.vy) || 1, s = Math.min(MAX_SPEED * 1.15, Math.max(sp * 1.45, 32));
  let ux = o.vx / sp, uy = o.vy / sp;
  if (pl && !pl.gone) {
    const dx = pl.x - o.x, dy = pl.y - o.y, d = Math.hypot(dx, dy) || 1;
    if ((dx * ux + dy * uy) / d > 0 && pathClear(o.x, o.y, pl.x - (dx / d) * pl.R, pl.y - (dy / d) * pl.R, r * 1.15, walls, pl)) {
      ux = ux * 0.35 + (dx / d) * 0.65; uy = uy * 0.35 + (dy / d) * 0.65;
      const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
    }
  }
  o.vx = ux * s; o.vy = uy * s;
}

export const outOfBounds = (b, pl) => b.x < -1600 || b.x > pl.x + pl.R + 1400 || b.y > 1400 || b.y < pl.y - 3000;

// 발사 시뮬레이션. world: { sling, home, planet: {x, y, R}, walls }
// o: { r, every(점 기록 간격, 0 = 안 남김), maxSteps, surfR(a) 깎인 행성 표면, items(부스터 · 커지기 효과를 반영),
//      from {x, y}(시작점, 없으면 새총), onStep(b, i) → true 면 그 자리에서 멈춤(end 'skill'),
//      b.gk / b.pk / b.cap 을 onStep 에서 바꾸면 중력 · 최고 속도를 덮어쓴다 (스킬 미리보기용) }
export function simulate(world, vx, vy, o = {}) {
  let r = o.r ?? 24;
  const r0 = r, its = o.items ? o.items.filter((q) => q.type === 'boost' || q.type === 'grow') : null, picked = [];
  let boostLeft = 0;
  const every = o.every ?? 3, maxSteps = o.maxSteps ?? 800;
  const pl = world.planet, h = world.home, walls = world.walls || [];
  const st0 = o.from || world.sling;
  const b = { x: st0.x, y: st0.y, vx, vy, r: 0 };
  if (o.body) Object.assign(b, o.body);
  const pts = [], bounces = [];
  let hit = null, end = 'out', blockAt = null;
  let minX = b.x, maxX = b.x, minY = b.y, maxY = b.y;
  outer: for (let i = 1; i <= maxSteps; i++) {
    applyGravity(b, pl, b.gk ?? (boostLeft > 0 ? 0.3 : 1), b.pk ?? 1);
    if (boostLeft > 0) boostLeft--;
    const sp = Math.hypot(b.vx, b.vy), cap = b.cap ?? MAX_SPEED * (boostLeft > 0 ? 1.15 : 1);
    if (sp > cap) { b.vx *= cap / sp; b.vy *= cap / sp; }
    const n = clamp(Math.ceil(Math.min(sp, cap) / 7), 1, 14);
    for (let k = 0; k < n; k++) {
      b.x += b.vx / n; b.y += b.vy / n;
      if (its) {
        for (const q of its) {
          if (picked.includes(q) || Math.hypot(q.x - b.x, q.y - b.y) >= r + ITEM_R[q.type] * 0.9) continue;
          picked.push(q);
          if (q.type === 'grow') r = Math.min(r0 * 3, r * 1.3);
          else { boostKick(b, pl, walls, r); boostLeft = BOOST_STEPS; }
        }
      }
      const c = wallContact(b.x, b.y, r, walls, pl);
      if (c) {
        if (c.w.type === 'cushion') { reflect(b, c); bounces.push({ x: b.x, y: b.y, i: pts.length / 2, w: walls.indexOf(c.w) }); }
        else { end = 'blocked'; blockAt = { x: b.x, y: b.y }; break outer; }
      }
      const dx = b.x - pl.x, dy = b.y - pl.y;
      if (Math.hypot(dx, dy) - r < (o.surfR ? o.surfR(Math.atan2(dy, dx)) : pl.R)) { hit = { x: b.x, y: b.y }; end = 'hit'; break outer; }
    }
    minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x); minY = Math.min(minY, b.y); maxY = Math.max(maxY, b.y);
    if (every && i % every === 0) pts.push(b.x, b.y);
    b.r = r;
    if (o.onStep && o.onStep(b, i)) { end = 'skill'; break; }
    if (i > 12 && Math.hypot(b.x - h.cx, b.y - h.cy) < h.r + r * 0.6) { end = 'ground'; break; }
    if (outOfBounds(b, pl)) break;
  }
  if (every) pts.push(b.x, b.y);
  minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x); minY = Math.min(minY, b.y); maxY = Math.max(maxY, b.y);
  return { pts, hit, bounces, end, blockAt, picked, apex: minY, box: [minX, minY, maxX, maxY], at: { x: b.x, y: b.y, vx: b.vx, vy: b.vy, r } };
}
