// 우주 무대 그리기 — 배경(별·성운·태양) · 코코비 행성 · 부서지는 침공군 행성 · 하늘길 아이템 · 이펙트
import { mulberry32, hash32 } from './rng.js';
import { drawSprite } from './sprites.js';
import { BASE_DT, roundRect } from './draw.js';

const TAU = Math.PI * 2;

// ── 이미지 (assets/kigle/space/*.png — 회사 리소스, 배포에만 포함) ──
const IMG = {};
export function spaceImg(name) {
  let im = IMG[name];
  if (!im) {
    im = IMG[name] = new Image();
    im.src = new URL(`../../assets/kigle/space/${name}.png`, import.meta.url).href;
  }
  return im.complete && im.naturalWidth ? im : null;
}
export function preloadSpace(extra = []) {
  ['item_star', 'item_grow', 'item_bomb', 'fire', 'fire_cone', 'meteor_l', 'meteor_m', 'meteor_s', 'chunk_0', 'chunk_1', 'chunk_2', 'chunk_3', 'chunk_4',
    'launch_pad', 'sun', 'back_meteor_0', 'back_meteor_1', 'sparkle_0', 'sparkle_1', ...extra].forEach(spaceImg);
}

// ── 배경 ──
export function makeSpaceDeco(stage) {
  const r = mulberry32(hash32('space-deco', stage.seed, stage.stage));
  const layer = (n, depth, s0, s1) => Array.from({ length: n }, () => ({ x: r(), y: r(), s: r.range(s0, s1), t: r.range(0, 6), depth }));
  const hue = (stage.params.chapter * 47 + 230) % 360;
  return {
    hue,
    stars: [...layer(120, 0.04, 0.6, 1.4), ...layer(70, 0.1, 1, 2), ...layer(30, 0.22, 1.6, 2.8)],
    nebula: Array.from({ length: 4 }, (_, i) => ({ x: r(), y: r(), rad: r.range(0.35, 0.6), hue: (hue + i * 40 + r.int(-20, 20)) % 360 })),
    sun: { x: r.range(0.55, 0.9), y: r.range(0.04, 0.16), s: r.range(0.09, 0.14) },
    far: Array.from({ length: 2 }, () => ({ x: r(), y: r.range(0.08, 0.6), s: r.range(0.025, 0.045), hue: r.int(0, 360) })),
    rocks: Array.from({ length: 2 }, (_, i) => ({ img: `back_meteor_${i}`, x: r(), y: r.range(0.2, 0.7) })),
  };
}

// 화면 좌표로 그린다. cam: {x, y}, S: 월드→화면 배율
export function drawSpaceBg(ctx, W, H, cam, S, deco, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `hsl(${deco.hue}, 55%, 9%)`);
  g.addColorStop(0.6, `hsl(${(deco.hue + 25) % 360}, 50%, 14%)`);
  g.addColorStop(1, `hsl(${(deco.hue + 50) % 360}, 45%, 20%)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const span = Math.max(W, H);
  // 성운 (아주 느리게 움직임)
  for (const n of deco.nebula) {
    const x = mod(n.x * span * 2 - cam.x * 0.02 * S, span * 2) - span * 0.5, y = n.y * H - cam.y * 0.02 * S;
    const R = n.rad * span;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, R);
    rg.addColorStop(0, `hsla(${n.hue}, 80%, 55%, .16)`); rg.addColorStop(1, `hsla(${n.hue}, 80%, 55%, 0)`);
    ctx.fillStyle = rg; ctx.fillRect(x - R, y - R, R * 2, R * 2);
  }
  // 먼 태양 · 행성
  const sun = spaceImg('sun');
  if (sun) {
    const s = deco.sun.s * H, x = mod(deco.sun.x * W - cam.x * 0.012 * S, W + s * 2) - s, y = deco.sun.y * H - cam.y * 0.012 * S;
    ctx.globalAlpha = 0.5; ctx.drawImage(sun, x - s / 2, y - s / 2, s, s); ctx.globalAlpha = 1;
  }
  for (const f of deco.far) {
    const s = f.s * H, x = mod(f.x * W * 1.5 - cam.x * 0.025 * S, W + s * 4) - s * 2, y = f.y * H - cam.y * 0.025 * S;
    const pg = ctx.createRadialGradient(x - s * 0.3, y - s * 0.3, s * 0.1, x, y, s);
    pg.addColorStop(0, `hsl(${f.hue}, 60%, 70%)`); pg.addColorStop(1, `hsl(${f.hue}, 50%, 30%)`);
    ctx.globalAlpha = 0.55; ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  }
  // 운석 띠 (원경)
  for (const rk of deco.rocks) {
    const im = spaceImg(rk.img);
    if (!im) continue;
    const w = W * 0.9, h = (im.naturalHeight / im.naturalWidth) * w;
    const x = mod(rk.x * W * 3 - cam.x * 0.06 * S, W * 3) - W, y = rk.y * H - cam.y * 0.06 * S - h / 2;
    ctx.globalAlpha = 0.35; ctx.drawImage(im, x, y, w, h); ctx.globalAlpha = 1;
  }
  // 별 (깊이별 시차)
  ctx.fillStyle = '#FFFFFF';
  for (const s of deco.stars) {
    const x = mod(s.x * span * 2 - cam.x * s.depth * S, span * 2) - span * 0.5;
    const y = mod(s.y * H * 1.6 - cam.y * s.depth * S, H * 1.6) - H * 0.3;
    if (x < -4 || x > W + 4 || y < -4 || y > H + 4) continue;
    ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(t / 700 + s.t));
    ctx.fillRect(x, y, s.s, s.s);
  }
  ctx.globalAlpha = 1;
}
const mod = (a, n) => ((a % n) + n) % n;

// ── 코코비 행성 (발사대가 있는 거대한 행성의 윗부분) ──
export function drawHomePlanet(ctx, home, t) {
  const { cx, cy, r } = home;
  const glow = ctx.createRadialGradient(cx, cy, r * 0.98, cx, cy, r * 1.06);
  glow.addColorStop(0, 'rgba(140, 220, 255, .55)'); glow.addColorStop(1, 'rgba(140, 220, 255, 0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, r * 1.06, 0, TAU); ctx.fill();
  const g = ctx.createRadialGradient(cx, cy - r, 0, cx, cy - r, r * 0.6);
  g.addColorStop(0, '#7ED36B'); g.addColorStop(0.08, '#4FAE5C'); g.addColorStop(0.35, '#2F6F7A'); g.addColorStop(1, '#1D2F5C');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
  // 잔디 띠 + 분화구
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.strokeStyle = '#A6EB7A'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(cx, cy, r - 5, 0, TAU); ctx.stroke();
  const rng = mulberry32(77);
  ctx.fillStyle = 'rgba(20, 40, 60, .25)';
  for (let i = 0; i < 26; i++) {
    const a = -Math.PI / 2 + rng.range(-0.28, 0.28), d = r - rng.range(30, 260);
    ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rng.range(14, 40), rng.range(6, 14), a + Math.PI / 2, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

export function drawLaunchPad(ctx, sl, groundY) {
  const im = spaceImg('launch_pad');
  if (!im) return;
  const w = 250, h = (im.naturalHeight / im.naturalWidth) * w;
  ctx.drawImage(im, sl.x - w / 2, groundY - h + 10, w, h);
}

// ── 침공군 행성: 지층 셀이 부서지는 원판 ──
// 월드 좌표의 행성 상태(pl)를 오프스크린 캔버스에 구워 두고, 셀이 바뀔 때만 다시 굽는다
const RING_COLOR = {
  wood: ['#A0694A', '#6E4130'], ice: ['#AEE0F8', '#5FA6D6'], iron: ['#8E98A5', '#525C68'], alloy: ['#8466D6', '#3E2A80'],
};
export class PlanetGfx {
  constructor(pl) {
    this.pl = pl;
    this.size = Math.ceil(2 * (pl.R + 24));
    this.k = Math.min(1, 1300 / this.size);
    this.cv = document.createElement('canvas');
    this.cv.width = this.cv.height = Math.ceil(this.size * this.k);
    this.ctx = this.cv.getContext('2d');
    this.dirty = true;
    // 지층 경계마다 다른 울퉁불퉁함 (이웃 셀이 같은 함수를 써서 틈이 생기지 않는다)
    const r = mulberry32(hash32('planet', pl.R, pl.x));
    this.bound = [pl.R, ...pl.rings.map((g) => g.r0)];
    this.wob = this.bound.map((_, i) => (i === 0 ? null : [r.range(0, TAU), r.range(0, TAU), r.range(0, TAU)]));
    this.texOff = r.range(0.1, 0.5);
  }
  edge(b, a) {
    const w = this.wob[b], R0 = this.bound[b];
    if (!w) return R0;
    return R0 + 4 * Math.sin(5 * a + w[0]) + 3 * Math.sin(11 * a + w[1]) + 2 * Math.sin(23 * a + w[2]);
  }
  cellPath(ctx, i, j) {
    const ring = this.pl.rings[i], n = ring.n;
    const a0 = (j / n) * TAU, a1 = ((j + 1) / n) * TAU, m = 5;
    const jit = (jj) => 0.18 * (TAU / n) * Math.sin(hash32(i, jj % n) % 1000);
    const ro = (a) => this.edge(i, a), ri = (a) => (i + 1 < this.bound.length ? this.edge(i + 1, a) : this.pl.coreR);
    ctx.moveTo(Math.cos(a0) * ro(a0), Math.sin(a0) * ro(a0));
    for (let s = 1; s <= m; s++) { const a = a0 + ((a1 - a0) * s) / m; ctx.lineTo(Math.cos(a) * ro(a), Math.sin(a) * ro(a)); }
    const midR1 = (ro(a1) + ri(a1)) / 2, am1 = a1 + jit(j + 1);
    ctx.lineTo(Math.cos(am1) * midR1, Math.sin(am1) * midR1);
    for (let s = m; s >= 0; s--) { const a = a0 + ((a1 - a0) * s) / m; ctx.lineTo(Math.cos(a) * ri(a), Math.sin(a) * ri(a)); }
    const midR0 = (ro(a0) + ri(a0)) / 2, am0 = a0 + jit(j);
    ctx.lineTo(Math.cos(am0) * midR0, Math.sin(am0) * midR0);
    ctx.closePath();
  }
  render() {
    const pl = this.pl, ctx = this.ctx, S = this.size;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    ctx.setTransform(this.k, 0, 0, this.k, (S / 2) * this.k, (S / 2) * this.k);
    // 살아 있는 셀(+ 핵) 전체에 행성 표면을 입힌다 — 부서진 셀은 구멍(우주가 보임)
    ctx.beginPath();
    for (let i = 0; i < pl.rings.length; i++) { const g = pl.rings[i]; for (let j = 0; j < g.n; j++) if (g.hp[j] > 0) this.cellPath(ctx, i, j); }
    if (pl.core.hp > 0) { ctx.moveTo(pl.coreR + 2, 0); ctx.arc(0, 0, pl.coreR + 2, 0, TAU); }
    ctx.save(); ctx.clip();
    const tex = spaceImg(pl.tex);
    this.texReady = !!tex;
    if (tex) {
      const h = 2 * pl.R + 8, w = (tex.naturalWidth / tex.naturalHeight) * h;
      ctx.drawImage(tex, -pl.R - (w - 2 * pl.R) * this.texOff, -h / 2, w, h);
    } else { ctx.fillStyle = '#C0603A'; ctx.fillRect(-pl.R, -pl.R, pl.R * 2, pl.R * 2); }
    // 생태(바이옴) 색 입히기 — 같은 텍스처라도 용암 · 얼음 · 독가스 · 보석 … 으로 확 달라 보이게
    if (pl.tint) {
      const [h, sa, l, a] = pl.tint;
      ctx.globalCompositeOperation = 'color'; ctx.globalAlpha = Math.min(0.85, a * 2.2);
      ctx.fillStyle = `hsl(${h}, ${sa}%, ${l}%)`; ctx.fillRect(-pl.R - 10, -pl.R - 10, pl.R * 2 + 20, pl.R * 2 + 20);
      ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.55;
      const lg = ctx.createRadialGradient(-pl.R * 0.3, -pl.R * 0.35, 0, 0, 0, pl.R);
      lg.addColorStop(0, `hsl(${h}, 100%, 85%)`); lg.addColorStop(1, `hsl(${(h + 30) % 360}, 90%, 35%)`);
      ctx.fillStyle = lg; ctx.fillRect(-pl.R - 10, -pl.R - 10, pl.R * 2 + 20, pl.R * 2 + 20);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      // 표면 무늬: 띠 · 반점 (바이옴마다 시드가 달라서 행성마다 다르다)
      const r = mulberry32(hash32('biome', pl.x, pl.y));
      ctx.globalAlpha = 0.16;
      for (let k = 0; k < 6; k++) {
        ctx.fillStyle = k % 2 ? `hsl(${(h + 20) % 360}, ${sa}%, ${Math.min(90, l + 20)}%)` : `hsl(${(h + 340) % 360}, ${sa}%, ${Math.max(15, l - 25)}%)`;
        ctx.beginPath(); ctx.ellipse(r.range(-0.7, 0.7) * pl.R, r.range(-0.8, 0.8) * pl.R, r.range(0.15, 0.4) * pl.R, r.range(0.05, 0.12) * pl.R, r.range(-0.3, 0.3), 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // 깊은 지층일수록 단단한 재질 빛깔이 살짝 비친다
    for (let i = 1; i < pl.rings.length; i++) {
      const g = pl.rings[i];
      if (g.mat === 'wood') continue;
      ctx.beginPath();
      for (let j = 0; j < g.n; j++) if (g.hp[j] > 0) this.cellPath(ctx, i, j);
      ctx.globalAlpha = 0.22; ctx.fillStyle = (RING_COLOR[g.mat] || RING_COLOR.wood)[0]; ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.restore();
    // 금: 체력이 깎인 셀
    ctx.lineCap = 'round';
    for (let i = 0; i < pl.rings.length; i++) {
      const ring = pl.rings[i];
      for (let j = 0; j < ring.n; j++) {
        const hp = ring.hp[j];
        if (hp <= 0 || hp > ring.max * 0.7) continue;
        const rr = mulberry32(hash32('crack', i, j));
        const am = ((j + 0.5) / ring.n) * TAU, rm = (ring.r0 + ring.r1) / 2;
        ctx.strokeStyle = 'rgba(30, 14, 8, .75)'; ctx.lineWidth = hp < ring.max * 0.35 ? 3.2 : 2;
        const lines = hp < ring.max * 0.35 ? 3 : 2;
        for (let k = 0; k < lines; k++) {
          let a = am + rr.range(-0.4, 0.4) * (TAU / ring.n), d = rm + rr.range(-0.3, 0.3) * (ring.r1 - ring.r0);
          ctx.beginPath(); ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
          for (let s = 0; s < 3; s++) { a += rr.range(-0.3, 0.3) * (TAU / ring.n); d += rr.range(-14, 14); ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
          ctx.stroke();
        }
      }
    }
    // 부서진 자리 가장자리: 이웃 셀 위에만 짙은 테두리 (source-atop)
    ctx.globalCompositeOperation = 'source-atop';
    ctx.strokeStyle = 'rgba(40, 18, 10, .85)'; ctx.lineWidth = 7; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < pl.rings.length; i++) { const ring = pl.rings[i]; for (let j = 0; j < ring.n; j++) if (ring.hp[j] <= 0) this.cellPath(ctx, i, j); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 150, 60, .45)'; ctx.lineWidth = 2.5; ctx.stroke(); // 달궈진 단면
    // 입체감: 왼쪽 위에서 빛
    const sh = ctx.createRadialGradient(-pl.R * 0.4, -pl.R * 0.45, pl.R * 0.1, 0, 0, pl.R * 1.05);
    sh.addColorStop(0, 'rgba(255,255,255,.24)'); sh.addColorStop(0.55, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,20,.4)');
    ctx.fillStyle = sh; ctx.fillRect(-pl.R - 10, -pl.R - 10, pl.R * 2 + 20, pl.R * 2 + 20);
    ctx.globalCompositeOperation = 'source-over';
    this.dirty = false;
  }
  draw(ctx) {
    if (!this.texReady && spaceImg(this.pl.tex)) this.dirty = true; // 텍스처가 늦게 오면 다시 굽는다
    if (this.dirty) this.render();
    const pl = this.pl;
    ctx.drawImage(this.cv, pl.x - this.size / 2, pl.y - this.size / 2, this.size, this.size);
  }
}

// 행성 뒤 대기 + 핵 (핵은 셀 아래에 그려서, 껍질이 깨지면 드러난다)
export function drawPlanetBack(ctx, pl, t, deco) {
  // 대기: 행성 생태 색으로 은은하게 일렁인다
  const hue = pl.atm ?? (deco.hue + 180) % 360, wob = 1 + 0.03 * Math.sin(t / 500 + pl.x);
  const Ro = pl.R * 1.32 * wob;
  const atm = ctx.createRadialGradient(pl.x, pl.y, pl.R * 0.9, pl.x, pl.y, Ro);
  atm.addColorStop(0, `hsla(${hue}, 95%, 72%, .55)`); atm.addColorStop(0.45, `hsla(${hue}, 95%, 65%, .18)`); atm.addColorStop(1, `hsla(${hue}, 95%, 65%, 0)`);
  ctx.fillStyle = atm; ctx.beginPath(); ctx.arc(pl.x, pl.y, Ro, 0, TAU); ctx.fill();
  if (pl.ring) drawSaturnRing(ctx, pl, 'saturn_ring_back');
}
// 핵: 껍질 위로 열기가 비친다. 체력이 줄수록 밝고 빠르게 맥동 — 주변이 파이면 그대로 드러난다
export function drawPlanetCore(ctx, pl, t) {
  if (pl.core.hp > 0) {
    const crit = 1 - pl.core.hp / pl.core.max;
    const pulse = 1 + (0.05 + crit * 0.12) * Math.sin(t / (180 - crit * 110));
    const R = pl.coreR * 1.12 * pulse;
    const g = ctx.createRadialGradient(pl.x, pl.y, 0, pl.x, pl.y, R * 1.6);
    g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.3, '#FFE45C'); g.addColorStop(0.6, crit > 0.6 ? '#FF4A2A' : '#FF9A2E'); g.addColorStop(1, 'rgba(255,80,30,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.28 + 0.5 * crit;
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(pl.x, pl.y, R * 1.6, 0, TAU); ctx.fill();
    ctx.restore();
  }
}
export function drawPlanetFront(ctx, pl) {
  if (pl.ring) drawSaturnRing(ctx, pl, 'saturn_ring_front');
}
function drawSaturnRing(ctx, pl, name) {
  const back = spaceImg('saturn_ring_back'), im = spaceImg(name);
  if (!back || !im) return;
  const w = pl.R * 3.1, k = w / back.naturalWidth, hb = back.naturalHeight * k;
  ctx.save(); ctx.translate(pl.x, pl.y); ctx.rotate(-0.22);
  if (name === 'saturn_ring_back') ctx.drawImage(im, -w / 2, -hb / 2, w, hb);
  else { const h = im.naturalHeight * k; ctx.drawImage(im, -w / 2, hb / 2 - h, w, h); }
  ctx.restore();
}

// ── 하늘길 아이템 ──
export const ITEM_INFO = {
  star: { r: 22, label: '' },
  boost: { r: 30, label: '부스터!', color: '#5BE0FF' },
  grow: { r: 30, label: '커져라!', color: '#FF8FE0' },
  magnet: { r: 30, label: '자석!', color: '#FF5A5A' },
  bomb: { r: 32, label: '폭탄 장착!', color: '#FF7A2E' },
};
export function drawItem(ctx, it, t) {
  const bob = Math.sin(t / 380 + it.phase) * 6;
  const x = it.x, y = it.y + (it.pulled ? 0 : bob);
  const R = ITEM_INFO[it.type].r;
  if (it.type !== 'star') {
    // 파워업 후광 — 크게 숨 쉬듯 (별과 확실히 다르게)
    const col = ITEM_INFO[it.type].color, br = 0.75 + 0.25 * Math.sin(t / 260 + it.phase);
    const glow = ctx.createRadialGradient(x, y, R * 0.6, x, y, R * 3.1);
    glow.addColorStop(0, col + 'AA'); glow.addColorStop(0.5, col + '44'); glow.addColorStop(1, col + '00');
    ctx.globalAlpha = br;
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, R * 3.1, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
  const pop = 1 + 0.06 * Math.sin(t / 200 + it.phase);
  ctx.save(); ctx.translate(x, y); ctx.scale(pop, pop);
  switch (it.type) {
    case 'star': {
      const im = spaceImg('item_star');
      ctx.rotate(Math.sin(t / 500 + it.phase) * 0.25);
      if (im) ctx.drawImage(im, -R, -R, R * 2, R * 2);
      else starShape(ctx, 0, 0, R, '#FFD34A');
      break;
    }
    case 'grow': {
      const im = spaceImg('item_grow');
      ctx.rotate(t / 900);
      if (im) ctx.drawImage(im, -R, -R, R * 2, R * 2);
      else { ctx.fillStyle = '#FF8FE0'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill(); }
      ctx.rotate(-t / 900);
      arrowsOut(ctx, R);
      break;
    }
    case 'bomb': {
      const im = spaceImg('item_bomb');
      ctx.rotate(Math.sin(t / 300 + it.phase) * 0.2);
      if (im) { const h = R * 2.3, w = h * (im.naturalWidth / im.naturalHeight); ctx.drawImage(im, -w / 2, -h / 2, w, h); }
      else { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill(); }
      break;
    }
    case 'boost': drawBoostItem(ctx, R, t); break;
    case 'magnet': drawMagnet(ctx, R); break;
  }
  ctx.restore();
  if (it.type !== 'star') drawItemBubble(ctx, x, y, R * 1.6, t, it.phase, ITEM_INFO[it.type].color);
}
// 아이템을 가둔 비눗방울: 출렁이는 투명 막 + 무지갯빛 테두리 + 하이라이트 + 둘레를 도는 반짝이
export function drawItemBubble(ctx, x, y, r, t, ph, col) {
  const wx = 1 + 0.045 * Math.sin(t / 230 + ph), wy = 1 + 0.045 * Math.sin(t / 230 + ph + Math.PI);
  ctx.save();
  ctx.translate(x, y); ctx.scale(wx, wy);
  const film = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, r);
  film.addColorStop(0, 'rgba(255,255,255,0)'); film.addColorStop(0.8, col + '30'); film.addColorStop(1, 'rgba(255,255,255,.45)');
  ctx.fillStyle = film; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  ctx.lineWidth = r * 0.07; ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
  // 무지갯빛 (테두리를 따라 천천히 돈다)
  ctx.lineWidth = r * 0.06;
  const rot = t / 1400 + ph;
  for (const [c, a0] of [['rgba(127,227,255,.9)', 0], ['rgba(255,143,224,.85)', 2.1], ['rgba(255,228,92,.8)', 4.2]]) {
    ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(0, 0, r * 0.94, rot + a0, rot + a0 + 1.1); ctx.stroke();
  }
  // 하이라이트
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.beginPath(); ctx.ellipse(-r * 0.42, -r * 0.48, r * 0.24, r * 0.12, -0.7, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(-r * 0.12, -r * 0.7, r * 0.06, 0, TAU); ctx.fill();
  ctx.restore();
  // 둘레를 도는 반짝이 2개
  for (let k = 0; k < 2; k++) {
    const a = t / 700 + ph + k * Math.PI, sx = x + Math.cos(a) * r * 1.18, sy = y + Math.sin(a) * r * 1.18, s = r * (0.14 + 0.05 * Math.sin(t / 120 + k * 2));
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.moveTo(sx, sy - s); ctx.lineTo(sx + s * 0.3, sy - s * 0.3); ctx.lineTo(sx + s, sy); ctx.lineTo(sx + s * 0.3, sy + s * 0.3); ctx.lineTo(sx, sy + s); ctx.lineTo(sx - s * 0.3, sy + s * 0.3); ctx.lineTo(sx - s, sy); ctx.lineTo(sx - s * 0.3, sy - s * 0.3); ctx.closePath(); ctx.fill();
  }
}
function starShape(ctx, x, y, r, color) {
  ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}
function arrowsOut(ctx, R) {
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const x = sx * R * 0.95, y = sy * R * 0.95;
    ctx.beginPath(); ctx.moveTo(x - sx * 9, y); ctx.lineTo(x, y); ctx.lineTo(x, y - sy * 9); ctx.stroke();
  }
}
function drawBoostItem(ctx, R, t) {
  // 캡슐 + 앞으로 향한 겹화살표, 뒤로 불꽃
  const fire = spaceImg('fire');
  if (fire) {
    ctx.save(); ctx.rotate(Math.PI / 2); const h = R * 1.6 * (1 + 0.15 * Math.sin(t / 60)), w = h * (fire.naturalWidth / fire.naturalHeight);
    ctx.drawImage(fire, -w / 2, R * 0.3, w, h); ctx.restore();
  }
  const g = ctx.createLinearGradient(0, -R, 0, R);
  g.addColorStop(0, '#9AF4FF'); g.addColorStop(1, '#1FA4D8');
  ctx.fillStyle = g; ctx.strokeStyle = '#0B4E78'; ctx.lineWidth = 4;
  roundRect(ctx, -R, -R * 0.72, R * 2, R * 1.44, R * 0.6); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const dx of [-R * 0.32, R * 0.2]) { ctx.beginPath(); ctx.moveTo(dx - 7, -R * 0.38); ctx.lineTo(dx + 7, 0); ctx.lineTo(dx - 7, R * 0.38); ctx.stroke(); }
}
function drawMagnet(ctx, R) {
  ctx.rotate(-0.5);
  ctx.lineCap = 'butt';
  ctx.strokeStyle = '#2E211C'; ctx.lineWidth = R * 0.72;
  ctx.beginPath(); ctx.arc(0, -R * 0.1, R * 0.55, Math.PI, 0, true); ctx.stroke();
  ctx.strokeStyle = '#FF4A4A'; ctx.lineWidth = R * 0.5;
  ctx.beginPath(); ctx.arc(0, -R * 0.1, R * 0.55, Math.PI, 0, true); ctx.stroke();
  ctx.fillStyle = '#E8EEF5'; ctx.strokeStyle = '#2E211C'; ctx.lineWidth = 3;
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.rect(sx * R * 0.55 - R * 0.27, -R * 0.1 - R * 0.62, R * 0.54, R * 0.42); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.beginPath(); ctx.ellipse(-R * 0.15, R * 0.3, R * 0.25, R * 0.08, 0.3, 0, TAU); ctx.fill();
}

export function drawMeteor(ctx, m, t) {
  const im = spaceImg(`meteor_${m.size}`);
  ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.spin * t / 1000);
  if (im) { const w = m.r * 2.3, h = w * (im.naturalHeight / im.naturalWidth); ctx.drawImage(im, -w / 2, -h / 2, w, h); }
  else { ctx.fillStyle = '#7A5036'; ctx.beginPath(); ctx.arc(0, 0, m.r, 0, TAU); ctx.fill(); }
  ctx.restore();
}

// ── 벽: 방어막(행성을 감싼 분홍 호) · 방벽(빨간 전기 울타리) · 쿠션(민트 범퍼, 맞으면 출렁) ──
export function drawWalls(ctx, walls, pl, t, S = 1) {
  ctx.save();
  ctx.lineCap = 'round';
  const pls = Array.isArray(pl) ? pl : [pl];
  for (const w of walls) {
    const hit = Math.max(0, 1 - (t - w.hitAt) / 260);
    if (w.type === 'shield') {
      const pl = pls[w.pi || 0];
      if (!pl || pl.gone) continue;
      const fl = 0.75 + 0.25 * Math.sin(t / 90 + w.a0 * 3);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255, 70, 140, ${0.22 * fl + 0.3 * hit})`; ctx.lineWidth = w.th * 2.4;
      ctx.beginPath(); ctx.arc(pl.x, pl.y, w.r, w.a0, w.a1); ctx.stroke();
      ctx.strokeStyle = `rgba(255, 150, 200, ${0.75 * fl + 0.25 * hit})`; ctx.lineWidth = w.th * 0.7;
      ctx.beginPath(); ctx.arc(pl.x, pl.y, w.r, w.a0, w.a1); ctx.stroke();
      // 육각 무늬 느낌의 점선
      ctx.setLineDash([6, 18]); ctx.lineDashOffset = -t / 30;
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(pl.x, pl.y, w.r, w.a0, w.a1); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'source-over';
      for (const a of [w.a0, w.a1]) pylon(ctx, pl.x + Math.cos(a) * w.r, pl.y + Math.sin(a) * w.r, '#FF4A8A', t);
      continue;
    }
    const ex = w.x2 - w.x1, ey = w.y2 - w.y1, L = Math.hypot(ex, ey) || 1, nx = -ey / L, ny = ex / L;
    if (w.type === 'wall') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255, 60, 60, ${0.25 + 0.3 * hit})`; ctx.lineWidth = w.th * 2.2;
      ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke();
      // 지지직 전기 줄 3가닥
      for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = k === 1 ? 'rgba(255,240,240,.9)' : 'rgba(255,90,90,.8)'; ctx.lineWidth = k === 1 ? 3 : 2;
        ctx.beginPath();
        const n = Math.max(4, Math.round(L / 40));
        for (let i = 0; i <= n; i++) {
          const u = i / n, j = (i === 0 || i === n) ? 0 : Math.sin(t / 40 + i * 2.3 + k * 1.7) * 7;
          const x = w.x1 + ex * u + nx * ((k - 1) * 8 + j), y = w.y1 + ey * u + ny * ((k - 1) * 8 + j);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      pylon(ctx, w.x1, w.y1, '#FF4A4A', t); pylon(ctx, w.x2, w.y2, '#FF4A4A', t);
      continue;
    }
    // cushion — 맞으면 법선 방향으로 출렁
    const wob = hit * Math.sin((t - w.hitAt) / 22) * 12;
    const mx = (w.x1 + w.x2) / 2 + nx * wob, my = (w.y1 + w.y2) / 2 + ny * wob;
    const path = () => { ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.quadraticCurveTo(mx * 2 - (w.x1 + w.x2) / 2, my * 2 - (w.y1 + w.y2) / 2, w.x2, w.y2); };
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(90, 255, 210, ${0.18 + 0.4 * hit})`; ctx.lineWidth = w.th * 2.6; path(); ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#1E8C78'; ctx.lineWidth = w.th + 6; path(); ctx.stroke();
    ctx.strokeStyle = hit > 0.3 ? '#E8FFF8' : '#5EEBC8'; ctx.lineWidth = w.th; path(); ctx.stroke();
    ctx.setLineDash([18, 16]); ctx.lineDashOffset = -t / 25;
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = w.th * 0.22; path(); ctx.stroke();
    ctx.setLineDash([]);
    for (const [x, y] of [[w.x1, w.y1], [w.x2, w.y2]]) {
      ctx.fillStyle = '#E8FFF8'; ctx.beginPath(); ctx.arc(x, y, w.th * 0.62, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1E8C78'; ctx.beginPath(); ctx.arc(x, y, w.th * 0.32, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
  void S;
}
function pylon(ctx, x, y, col, t) {
  ctx.fillStyle = '#2A2340'; ctx.beginPath(); ctx.arc(x, y, 17, 0, TAU); ctx.fill();
  ctx.fillStyle = col; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t / 120 + x); ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}

// ── 이펙트 (월드 좌표). tk: 글자 크기 배율 (줌아웃해도 읽히게) ──
// 떠오르는 글씨: 테두리는 불투명한 한 겹(글자끼리 겹쳐도 진해지지 않게) · 이모지는 테두리 없이
const EMOJI_RE = /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*\uFE0F?)/u;
function drawLabel(ctx, p, fs) {
  ctx.font = `900 ${fs}px Nunito, "Noto Sans KR", sans-serif`; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const segs = (p._segs ||= p.text.split(EMOJI_RE).filter(Boolean).map((t) => ({ t, emo: EMOJI_RE.test(t) })));
  const w = segs.map((g) => ctx.measureText(g.t).width), total = w.reduce((a, b) => a + b, 0);
  let x = p.x - total / 2;
  ctx.textAlign = 'left';
  ctx.lineWidth = Math.max(3, Math.min(8, fs * 0.14)); ctx.strokeStyle = '#2E211C';
  segs.forEach((g, i) => { if (!g.emo && g.t.trim()) ctx.strokeText(g.t, x, p.y); x += w[i]; });
  x = p.x - total / 2;
  segs.forEach((g, i) => { ctx.fillStyle = g.emo ? '#000' : p.color; ctx.fillText(g.t, x, p.y); x += w[i]; });
}
export function drawFx(ctx, ps, tk = 1) {
  for (const p of ps) {
    const a = p.life / p.max;
    ctx.globalAlpha = Math.min(1, a * (p.fadeK || 1.5));
    switch (p.type) {
      case 'circle': ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, TAU); ctx.fill(); break;
      case 'rect': ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); break;
      case 'ring': ctx.strokeStyle = p.color; ctx.lineWidth = (p.lw || 6) * a; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.stroke(); break;
      case 'img': {
        const im = spaceImg(p.img);
        if (!im) break;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
        const w = p.size, h = w * (im.naturalHeight / im.naturalWidth);
        if (p.add) ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(im, -w / 2, -h / 2, w, h);
        ctx.restore();
        break;
      }
      case 'glow': {
        const R = p.size * (p.grow ? 1 + (1 - a) * p.grow : 1);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
        g.addColorStop(0, p.color); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        break;
      }
      case 'bolt': { // 번개 (지그재그) — 필살기
        const n = 9, dx = p.x2 - p.x, dy = p.y2 - p.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        let sd = p.seed + Math.floor((p.max - p.life) / 3) * 13;
        const rnd = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280 - 0.5; };
        const pts = [];
        for (let i = 0; i <= n; i++) { const u = i / n, j = i === 0 || i === n ? 0 : rnd() * L * 0.12; pts.push([p.x + dx * u + nx * j, p.y + dy * u + ny * j]); }
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        for (const [w, col] of [[p.w * 2.4, p.color], [p.w * 0.6, '#FFFFFF']]) {
          ctx.strokeStyle = col; ctx.lineWidth = w * (0.5 + a * 0.5); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
          for (const q of pts.slice(1)) ctx.lineTo(q[0], q[1]); ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'sprite': ctx.globalAlpha = Math.min(1, a * 3); drawSprite(ctx, p.def, p.x, p.y, { w: p.w, t: (p.max - p.life) * BASE_DT, once: true }); break;
      case 'text': {
        const age = p.max - p.life, pop = age < 8 ? 0.6 + 0.5 * (age / 8) : 1;
        const fs = p.size * tk * pop;
        drawLabel(ctx, p, fs);
        break;
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}
