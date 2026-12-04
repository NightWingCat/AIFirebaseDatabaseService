// 골드카드(필살기) 썸네일 — 필살기마다 "무슨 일이 벌어지는지" 한 장면을 반복 연출한다
//  (예: 코코 소나기 → 코코가 다중 분신술로 5~6명 흩어지며 뛰어든다 · 로비 군단 → 로비 다섯이 부채꼴로 날아간다)
import { drawCocobiFit, drawDino } from './draw.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
const easeOut = (u) => 1 - (1 - u) ** 3;
const lerp = (a, b, u) => a + (b - a) * u;
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }; // 고정 난수

// ── 그리기 도구 ─────────────────────────────────────
function bg(ctx, w, h, t, tint = '#5A3A0A') {
  const g = ctx.createRadialGradient(w / 2, h * 0.55, 4, w / 2, h * 0.55, w * 0.8);
  g.addColorStop(0, tint); g.addColorStop(0.55, '#24123A'); g.addColorStop(1, '#0B0618');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { // 별
    const x = rnd(i) * w, y = rnd(i + 50) * h, a = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t / 300 + i * 1.7));
    ctx.fillStyle = `rgba(255,240,200,${a})`; ctx.fillRect(x, y, 1.6, 1.6);
  }
}
// 캐릭터 전신 (cx, 발바닥 by, 키 H)
function hero(ctx, look, cx, by, H, opts = {}) {
  const w = H * 1.1;
  ctx.save();
  ctx.translate(cx, by);
  if (opts.rot) ctx.rotate(opts.rot);
  if (opts.flip) ctx.scale(-1, 1);
  ctx.scale(opts.k || 1, opts.k || 1);
  ctx.translate(-w / 2, -H);
  if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
  drawCocobiFit(ctx, look, w, H, { pose: opts.pose || 'idle', time: opts.time || 0 });
  ctx.restore();
}
// 머리 총알 (날아가는 방향 vx, vy)
function head(ctx, look, x, y, r, vx = 1, vy = 0, t = 0, alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha;
  drawDino(ctx, x, y, r, 0, look, { head: true, vel: { x: vx * 6, y: vy * 6 }, dir: vx < 0 ? -1 : 1, time: t, pose: 'fly' });
  ctx.restore();
}
function trail(ctx, pts, color, w0) {
  for (let i = 1; i < pts.length; i++) {
    const u = i / pts.length;
    ctx.strokeStyle = color; ctx.globalAlpha = u * 0.9; ctx.lineWidth = w0 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function glow(ctx, x, y, r, color, a = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.globalAlpha = a; ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.restore();
}
function ring(ctx, x, y, r, color, lw, a = 1, sy = 1) {
  if (r <= 0 || a <= 0) return;
  ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = color; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.ellipse(x, y, r, r * sy, 0, 0, TAU); ctx.stroke(); ctx.restore();
}
function burst(ctx, x, y, r, n, color, rot = 0, a = 1) {
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < n * 2; i++) { const an = rot + (i / (n * 2)) * TAU, rr = i % 2 ? r * 0.5 : r; ctx.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
  ctx.closePath(); ctx.fill(); ctx.restore();
}
function bolt(ctx, x1, y1, x2, y2, seed, lw, color = '#BDF2FF', a = 1) {
  const n = 7, dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [wk, c] of [[2.6, color], [1, '#FFFFFF']]) {
    ctx.strokeStyle = c; ctx.lineWidth = lw * wk * (c === '#FFFFFF' ? 0.45 : 0.6);
    ctx.beginPath(); ctx.moveTo(x1, y1);
    for (let i = 1; i < n; i++) { const o = (rnd(seed * 13 + i) - 0.5) * L * 0.22; ctx.lineTo(x1 + (dx * i) / n + nx * o, y1 + (dy * i) / n + ny * o); }
    ctx.lineTo(x2, y2); ctx.stroke();
  }
  ctx.restore();
}
function heart(ctx, x, y, s, color, a = 1) {
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(x, y + s * 0.35);
  ctx.bezierCurveTo(x - s, y - s * 0.3, x - s * 0.5, y - s, x, y - s * 0.45);
  ctx.bezierCurveTo(x + s * 0.5, y - s, x + s, y - s * 0.3, x, y + s * 0.35);
  ctx.fill(); ctx.restore();
}
function label(ctx, text, x, y, size, color = '#FFFFFF', a = 1) {
  ctx.save(); ctx.globalAlpha = a;
  ctx.font = `900 ${size}px Nunito, "Noto Sans KR", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.26; ctx.strokeStyle = 'rgba(20,12,30,.92)'; ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y); ctx.restore();
}
// 행성 (속 핵이 빛남)
function planet(ctx, x, y, R, t, color = '#7A5BD0', shake = 0) {
  x += shake * Math.sin(t / 25); y += shake * Math.cos(t / 31);
  const g = ctx.createRadialGradient(x - R * 0.3, y - R * 0.35, R * 0.1, x, y, R);
  g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.18, color); g.addColorStop(1, '#1A1030');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, R * 0.72, 0, TAU); ctx.stroke();
  glow(ctx, x, y, R * 0.42, 'rgba(255,90,60,.9)', 0.8 + 0.2 * Math.sin(t / 200));
  ctx.fillStyle = '#FF5A3C'; ctx.beginPath(); ctx.arc(x, y, R * 0.2, 0, TAU); ctx.fill();
}
// 외계인 (초록 말랑이)
function alien(ctx, x, y, r, t, a = 1, rot = 0, color = '#6BE07A') {
  ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(rot);
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -r * 0.8); ctx.lineTo(r * 0.3, -r * 1.4); ctx.stroke();
  ctx.fillStyle = '#FFE45C'; ctx.beginPath(); ctx.arc(r * 0.3, -r * 1.4, r * 0.2, 0, TAU); ctx.fill();
  ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.88, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(-r * 0.32, -r * 0.1, r * 0.3, 0, TAU); ctx.arc(r * 0.32, -r * 0.1, r * 0.3, 0, TAU); ctx.fill();
  ctx.fillStyle = '#1A1030'; const bl = Math.sin(t / 700) > 0.95 ? 0.05 : 0.15;
  ctx.beginPath(); ctx.ellipse(-r * 0.3, -r * 0.08, r * 0.14, r * bl * 1.2, 0, 0, TAU); ctx.ellipse(r * 0.34, -r * 0.08, r * 0.14, r * bl * 1.2, 0, 0, TAU); ctx.fill();
  ctx.restore();
}
function speed(ctx, w, h, t, n, a, dir = -1, color = '255,255,255') {
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const y = h * (0.1 + 0.8 * rnd(i + 7)), ph = (t / 260 + rnd(i)) % 1, L = 18 + rnd(i + 3) * 28;
    const x = dir < 0 ? w * (1.1 - ph * 1.3) : w * (-0.1 + ph * 1.3);
    ctx.strokeStyle = `rgba(${color},${a})`; ctx.lineWidth = 1.5 + (i % 2);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - L * dir, y); ctx.stroke();
  }
}
function flash(ctx, w, h, a, color = '255,255,240') { if (a > 0) { ctx.fillStyle = `rgba(${color},${a})`; ctx.fillRect(0, 0, w, h); } }

// ── 장면 ─────────────────────────────────────────
// j: { id, look }, t: ms
export function drawGoldScene(ctx, w, h, j, t) {
  const L = j.look, loop = (ms) => (t % ms) / ms;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  switch (j.id) {
    // ⚡ 레일건: 로비가 번개 길을 남기며 꽂힌다 → 지나온 길 전체가 차례로 번개 폭발
    case 'lobi_rail': {
      bg(ctx, w, h, t, '#123A5A');
      const u = loop(2600), R = 34, px = w - 18, py = h * 0.62;
      planet(ctx, px, py, R, t, '#4A8AD0', u > 0.42 && u < 0.6 ? 2 : 0);
      const path = (s) => [lerp(8, px - R * 0.6, s), lerp(h * 0.22, py, s) - Math.sin(s * Math.PI) * 18];
      const fly = clamp(u / 0.4, 0, 1), pts = [];
      for (let i = 0; i <= 24; i++) pts.push(path((i / 24) * fly));
      ctx.save(); ctx.strokeStyle = 'rgba(155,227,255,.8)'; ctx.lineWidth = 3; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -t / 20;
      ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.restore();
      if (u > 0.4) { // 꽂힘 → 길 따라 줄줄이 폭발
        const k = (u - 0.4) / 0.5;
        for (let i = 0; i < 8; i++) {
          const q = clamp((k - i / 12) * 4, 0, 1); if (q <= 0 || q >= 1) continue;
          const [x, y] = path(1 - i / 8);
          glow(ctx, x, y, 26 * q + 6, 'rgba(155,227,255,1)', 1 - q); ring(ctx, x, y, 22 * q + 4, '#BDF2FF', 3, 1 - q);
          bolt(ctx, x, y - 26, x, y + 8, i + Math.floor(t / 80), 2.4, '#BDF2FF', 1 - q);
        }
        flash(ctx, w, h, u < 0.45 ? 0.35 * (1 - (u - 0.4) / 0.05) : 0, '200,240,255');
        label(ctx, '⚡ 쾅쾅쾅!', w * 0.58, h * 0.14, 16, '#BDF2FF', clamp((u - 0.42) * 6, 0, 1));
      }
      const [hx, hy] = path(fly); const [nx, ny] = path(Math.min(1, fly + 0.05));
      glow(ctx, hx, hy, 24, 'rgba(155,227,255,.9)');
      head(ctx, L, hx, hy, 12, nx - hx || 1, ny - hy, t);
      break;
    }
    // 💨 전광석화: 외계인 사이를 순간이동하며 번쩍! 번쩍! (잔상)
    case 'lobi_blink': {
      bg(ctx, w, h, t, '#4A4410');
      const spots = [[34, h * 0.34], [86, h * 0.7], [132, h * 0.3], [182, h * 0.64]];
      const u = loop(2200), k = Math.floor(u * 5), sub = (u * 5) % 1;
      spots.forEach(([x, y], i) => { const dead = k > i; if (!dead) alien(ctx, x, y + 14, 11, t + i * 300); else if (k === i + 1 && sub < 0.6) { burst(ctx, x, y + 12, 16 * (1 - sub) + 4, 6, '#FFE45C', sub * 4, 1 - sub); } });
      for (let i = 0; i < Math.min(k, 4); i++) { // 베고 지나간 번개 길 + 잔상
        const a = i ? spots[i - 1] : [6, h * 0.5], b = spots[i];
        bolt(ctx, a[0], a[1], b[0], b[1], i, 1.8, '#FFE45C', 0.55 - 0.1 * (k - i));
        head(ctx, L, b[0], b[1] - 4, 12, 1, 0, t, 0.25);
      }
      if (k < 4) {
        const [x, y] = spots[k];
        for (let s = 0; s < 3; s++) { ctx.save(); ctx.globalAlpha = 0.9 - s * 0.25; ctx.strokeStyle = s ? '#FFE45C' : '#FFFFFF'; ctx.lineWidth = 3 - s; ctx.beginPath(); ctx.moveTo(x - 22 + s * 4, y + 14 - s * 6); ctx.lineTo(x + 22 - s * 4, y - 10 + s * 2); ctx.stroke(); ctx.restore(); }
        glow(ctx, x, y - 4, 26, 'rgba(255,240,140,.95)', 1 - sub * 0.6);
        head(ctx, L, x, y - 4, 13, 1, 0.2, t);
        label(ctx, '번쩍!', x, y - 28, 13, '#FFE45C', 1 - sub);
      } else { flash(ctx, w, h, 0.25 * (1 - sub), '255,240,160'); label(ctx, '💨 전광석화!!', w / 2, h * 0.5, 18, '#FFE45C', 1 - sub * 0.5); }
      break;
    }
    // 🌩️ 번개 폭풍: 감전 오라를 두른 로비 — 주변 외계인에게 번개가 튄다
    case 'lobi_storm': {
      bg(ctx, w, h, t, '#16305A');
      speed(ctx, w, h, t, 9, 0.35, -1, '189,242,255');
      const cx = w * 0.5, cy = h * 0.52 + Math.sin(t / 300) * 4;
      const foes = [[30, h * 0.28], [w - 30, h * 0.3], [44, h * 0.82], [w - 40, h * 0.8]];
      foes.forEach(([x, y], i) => {
        const on = Math.floor(t / 160 + i * 1.7) % 3 === 0;
        alien(ctx, x + (on ? Math.sin(t / 15) * 2 : 0), y, 10, t + i * 200, 1, 0, on ? '#BDF2FF' : '#6BE07A');
        if (on) bolt(ctx, cx, cy, x, y, Math.floor(t / 60) + i, 2, '#BDF2FF');
      });
      for (let i = 0; i < 3; i++) { const q = (loop(900) + i / 3) % 1; ring(ctx, cx, cy, 20 + q * 50, '#9BE3FF', 3 * (1 - q) + 0.5, 0.8 * (1 - q)); }
      glow(ctx, cx, cy, 46, 'rgba(155,227,255,.85)');
      head(ctx, L, cx, cy, 15, 1, -0.1, t);
      label(ctx, '지지직!', w * 0.5, h * 0.12, 15, '#BDF2FF');
      break;
    }
    // 🔱 뇌신 강림: 행성에 꽂힌 로비 = 피뢰침 → 하늘에서 초거대 낙뢰
    case 'lobi_thunder': {
      bg(ctx, w, h, t, '#2A2A50');
      const u = loop(2000), px = w / 2, py = h + 36, R = 74;
      const strike = u > 0.55 && u < 0.75, q = clamp((u - 0.55) / 0.2, 0, 1);
      planet(ctx, px, py, R, t, '#6A5BC0', strike ? 3 : 0);
      ctx.fillStyle = 'rgba(40,40,70,.9)'; ctx.beginPath(); ctx.ellipse(w / 2, 10, w * 0.6, 22, 0, 0, TAU); ctx.fill(); // 먹구름
      for (let i = 0; i < 5; i++) { ctx.fillStyle = 'rgba(70,70,110,.95)'; ctx.beginPath(); ctx.arc(20 + i * 46, 10 + (i % 2) * 6, 22, 0, TAU); ctx.fill(); }
      const lx = px, ly = py - R + 8;
      if (u < 0.55) for (let i = 0; i < 2; i++) bolt(ctx, lx + (i ? 40 : -40) + Math.sin(t / 50) * 6, 20, lx, ly - 14, Math.floor(t / 90) + i * 9, 1.2, '#BDF2FF', 0.4 + 0.3 * Math.sin(t / 40));
      if (strike) {
        flash(ctx, w, h, 0.55 * (1 - q), '230,245,255');
        for (let i = 0; i < 3; i++) bolt(ctx, lx + (i - 1) * 26, 0, lx, ly, i * 7 + Math.floor(t / 50), i === 1 ? 5 : 2.6, '#FFFFFF');
        glow(ctx, lx, ly, 70 * (1 - q) + 20, 'rgba(255,240,140,1)');
        ring(ctx, lx, ly + 10, 30 + q * 90, '#FFE45C', 6 * (1 - q) + 1, 1 - q, 0.45);
        label(ctx, '콰르릉!!', w * 0.5, h * 0.3, 20, '#FFE45C');
      }
      glow(ctx, lx, ly - 6, 22, 'rgba(255,240,140,.9)', 0.6 + 0.4 * Math.sin(t / 80));
      head(ctx, L, lx, ly - 8, 14, 0, 1, t); // 거꾸로 꽂힌 피뢰침 로비
      break;
    }
    // 👥 로비 군단: 로비 다섯이 부채꼴로 한꺼번에 — 다섯 모두 번개 돌진
    case 'lobi_clone': {
      bg(ctx, w, h, t, '#123A5A');
      speed(ctx, w, h, t * 1.4, 12, 0.4, -1, '155,227,255');
      const u = loop(1800);
      for (let i = 0; i < 5; i++) {
        const off = i - 2, ph = (u + Math.abs(off) * 0.04) % 1;
        const x = lerp(-20, w + 30, easeOut(ph)), y = h * 0.5 + off * (10 + ph * 18) + Math.sin(t / 120 + i) * 2;
        const pts = []; for (let s = 0; s < 8; s++) pts.push([x - s * 9, y - off * s * 1.2]);
        trail(ctx, pts.reverse(), i === 2 ? '#FFE45C' : '#9BE3FF', 9);
        glow(ctx, x, y, 18, i === 2 ? 'rgba(255,230,120,.9)' : 'rgba(155,227,255,.8)');
        head(ctx, L, x, y, i === 2 ? 13 : 11, 1, off * 0.12, t + i * 100);
      }
      label(ctx, '×5', w * 0.86, h * 0.17, 20, '#FFE45C');
      break;
    }
    // 💘 하트 유도탄: 코코가 하트 유도탄으로 갈라져 지층을 뚫고 핵으로
    case 'coco_heart': {
      bg(ctx, w, h, t, '#5A1A3A');
      const u = loop(2200), px = w - 8, py = h * 0.55, R = 52;
      planet(ctx, px, py, R, t, '#C05B8A', u > 0.8 ? 2 : 0);
      const sx = 26, sy = h * 0.5;
      for (let i = 0; i < 5; i++) {
        const off = (i - 2) * 0.55, q = clamp((u - 0.12) / 0.7, 0, 1), e = ease(q);
        const cxp = lerp(sx, px, 0.5), cyp = sy + off * 70;
        const bez = (s) => [(1 - s) ** 2 * sx + 2 * (1 - s) * s * cxp + s * s * (px - 4), (1 - s) ** 2 * sy + 2 * (1 - s) * s * cyp + s * s * py];
        const pts = []; for (let s = 0; s <= 10; s++) pts.push(bez(e * (s / 10)));
        trail(ctx, pts, '#FF8FB1', 5);
        const [x, y] = bez(e);
        if (q < 1) { heart(ctx, x, y + 2, 9, '#FF6FA0'); heart(ctx, x, y + 1, 5, '#FFFFFF', 0.7); }
      }
      if (u > 0.82) { const q = (u - 0.82) / 0.18; glow(ctx, px - 10, py, 50 * q + 10, 'rgba(255,140,180,1)', 1 - q); heart(ctx, px - 30, py - 30 - q * 20, 12, '#FF8FB1', 1 - q); }
      if (u < 0.2) hero(ctx, L, sx, sy + 26, 54, { time: t, pose: 'fly' }); else head(ctx, L, sx, sy, 10, 1, 0, t, 1 - clamp((u - 0.2) * 5, 0, 1));
      label(ctx, '💘 ×5', w * 0.6, h * 0.13, 16, '#FF8FB1');
      break;
    }
    // 🧬 대증식: 1 → 3 → 9 → 27
    case 'coco_fractal': {
      bg(ctx, w, h, t, '#4A1A4A');
      const u = loop(2600), lv = Math.min(3, Math.floor(u * 4.4));
      const branch = (x, y, a, d, s) => {
        if (d > lv) return;
        const r = [18, 12, 8, 5][d];
        if (d < lv) for (let k = -1; k <= 1; k++) { const an = a + k * 0.75 / (d + 1), L2 = [46, 36, 26][d], nx = x + Math.cos(an) * L2, ny = y + Math.sin(an) * L2 * 0.8; ctx.strokeStyle = 'rgba(255,143,177,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke(); branch(nx, ny, an, d + 1, s * 3 + k + 1); }
        else { glow(ctx, x, y, r * 2.2, 'rgba(255,143,177,.8)', 0.7); head(ctx, L, x, y + Math.sin(t / 150 + s) * 1.5, r, Math.cos(a), Math.sin(a), t + s * 40); }
      };
      branch(26, h * 0.5, 0, 0, 0);
      label(ctx, ['1', '×3', '×9', '×27!'][lv], w * 0.84, h * 0.15, [16, 17, 19, 21][lv], '#FF8FB1');
      break;
    }
    // 🎆 별빛 대폭죽: 닿는 순간 펑! → 별 조각 5개가 튀어 나가 한 번 더 펑!
    case 'coco_firework': {
      bg(ctx, w, h, t, '#3A1A50');
      const u = loop(2200), gy = h + 60, R = 92;
      planet(ctx, w / 2, gy, R, t, '#8A5BC0', u > 0.3 && u < 0.4 ? 2 : 0);
      const hitX = w / 2, hitY = gy - R + 4;
      if (u < 0.3) { const q = u / 0.3; const x = lerp(20, hitX, q), y = lerp(10, hitY - 8, ease(q)); trail(ctx, [[x - 30, y - 20], [x - 15, y - 10], [x, y]], '#FF8FE0', 6); head(ctx, L, x, y, 12, 1, 1, t); }
      else {
        const q = (u - 0.3) / 0.7;
        if (q < 0.35) { const k = q / 0.35; burst(ctx, hitX, hitY, 46 * easeOut(k) + 8, 10, '#FFD34A', k * 2, 1 - k); glow(ctx, hitX, hitY, 60 * k + 10, 'rgba(255,200,240,1)', 1 - k); flash(ctx, w, h, 0.3 * (1 - k * 3)); label(ctx, '펑!', hitX, hitY - 50, 18, '#FFE45C', 1 - k); }
        for (let i = 0; i < 5; i++) { // 별 조각 → 2차 폭발
          const a = -Math.PI / 2 + (i / 4 - 0.5) * 2.2, k = clamp((q - 0.1) / 0.45, 0, 1), d = 70 * easeOut(k);
          const x = hitX + Math.cos(a) * d, y = hitY + Math.sin(a) * d * 0.9;
          if (k < 1) { trail(ctx, [[hitX + Math.cos(a) * d * 0.4, hitY + Math.sin(a) * d * 0.36], [x, y]], '#FF8FE0', 3); burst(ctx, x, y, 6, 5, '#FFF3B0', t / 100); }
          const k2 = clamp((q - 0.55 - i * 0.04) / 0.3, 0, 1);
          if (k2 > 0 && k2 < 1) { burst(ctx, x, y, 22 * easeOut(k2) + 4, 8, ['#FF8FE0', '#7FE3FF', '#FFE45C', '#B98CFF', '#FF8FB1'][i], k2 * 3, 1 - k2); glow(ctx, x, y, 30 * k2, 'rgba(255,220,250,1)', 1 - k2); }
        }
      }
      break;
    }
    // 🌈 코코 소나기: 코코가 다중 분신술 — 5~6명으로 흩어지며 뛰어든다
    case 'coco_rain': {
      bg(ctx, w, h, t, '#4A1A3A');
      const u = loop(1900);
      speed(ctx, w, h, t, 7, 0.25, -1, '255,190,220');
      const N = 6, cx = w * 0.5;
      for (let i = 0; i < N; i++) {
        const fan = (i / (N - 1) - 0.5), ph = clamp((u - Math.abs(fan) * 0.18) / 0.75, 0, 1), e = easeOut(ph);
        const x = cx + fan * w * 0.9 * e, y = lerp(h * 0.2, h * 0.8, e) - Math.sin(e * Math.PI) * 10;
        const hue = (i * 55 + t / 8) % 360, col = `hsl(${hue},90%,70%)`;
        const pts = []; for (let s = 0; s < 7; s++) { const e2 = Math.max(0, e - s * 0.05); pts.push([cx + fan * w * 0.95 * e2, lerp(h * 0.18, h * 0.86, e2) - Math.sin(e2 * Math.PI) * 10]); }
        trail(ctx, pts.reverse(), col, 7);
        if (ph < 1) {
          hero(ctx, L, x, y + 20, 48, { time: t + i * 90, pose: 'fly', rot: fan * 0.9 + 0.2, alpha: i === Math.floor(N / 2) ? 1 : 0.8 });
        } else { const k = clamp((u - 0.8) / 0.2, 0, 1); heart(ctx, x, h * 0.84 - k * 10, 10 + k * 6, col, 1 - k); }
      }
      if (u < 0.22) { glow(ctx, cx, h * 0.3, 54, 'rgba(255,170,210,.9)', 1 - u / 0.22); hero(ctx, L, cx, h * 0.66, 60, { time: t, pose: 'happy' }); }
      label(ctx, '분신술!', w * 0.8, h * 0.12, 14, '#FFB3D0', u < 0.3 ? 1 : 0.6);
      break;
    }
    // 🎀 왕코코: 거대해진 코코가 쿵 — 거대 하트 쇼크
    case 'coco_giant': {
      bg(ctx, w, h, t, '#5A1A3A');
      const u = loop(2000), gy = h + 70, R = 96;
      const land = u > 0.45, q = clamp((u - 0.45) / 0.55, 0, 1);
      planet(ctx, w / 2, gy, R, t, '#C05B8A', land && q < 0.3 ? 3 : 0);
      for (let i = 0; i < 3; i++) { const k = clamp(q * 1.3 - i * 0.18, 0, 1); if (land && k < 1) { heart(ctx, w / 2, gy - R - 6 - k * 20, 10 + k * 70, '#FF8FB1', 0.45 * (1 - k)); } }
      const k = u < 0.45 ? 0.5 + ease(u / 0.45) * 0.75 : 1.25;
      const y = u < 0.45 ? lerp(h * 0.45, gy - R + 4, ease(u / 0.45)) : gy - R + 4;
      hero(ctx, L, w / 2, y, 70, { time: t, k, pose: land ? 'happy' : 'fly', alpha: 1 });
      if (land) label(ctx, '💗 하트 쇼크!!', w * 0.64, h * 0.14, 16, '#FF8FB1', 1 - q * 0.5);
      break;
    }
    // 🍑 초거대 엉덩방아: 쿵!! 행성이 흔들려 외계인이 전부 튕겨 날아간다
    case 'papa_mega': {
      bg(ctx, w, h, t, '#5A3A0A');
      const u = loop(2200), gy = h + 64, R = 100, hit = u > 0.4, q = clamp((u - 0.4) / 0.6, 0, 1);
      planet(ctx, w / 2, gy, R, t, '#C08A3A', hit && q < 0.25 ? 4 : 0);
      [-0.75, -0.4, 0.42, 0.78].forEach((a, i) => {
        const an = -Math.PI / 2 + a, d = R + 9 + (hit ? easeOut(q) * 90 : 0);
        alien(ctx, w / 2 + Math.cos(an) * d, gy + Math.sin(an) * d - (hit ? q * 20 : 0), 9, t + i * 100, hit ? 1 - q * 0.6 : 1, hit ? q * 8 * (i % 2 ? 1 : -1) : an + Math.PI / 2);
      });
      if (hit) { ring(ctx, w / 2, gy - R, 20 + q * 120, '#FF9A3D', 7 * (1 - q) + 1, 1 - q, 0.35); flash(ctx, w, h, 0.3 * (1 - q * 4)); label(ctx, '쿵!!', w / 2, h * 0.16, 24, '#FFD34A', 1 - q * 0.6); }
      const y = hit ? gy - R + 6 : lerp(-10, gy - R + 6, ease(u / 0.4));
      hero(ctx, L, w / 2, y, 62, { time: t, k: 1.1, pose: hit ? 'happy' : 'fly', rot: hit ? 0 : Math.PI });
      break;
    }
    // 🌋 대지 가르기: 쿵! 한 자리에서 표면을 따라 양쪽으로 폭발이 달려 반대편 대폭발
    case 'papa_quake': {
      bg(ctx, w, h, t, '#5A2A0A');
      const u = loop(2400), px = w / 2, py = h * 0.6, R = 46;
      planet(ctx, px, py, R, t, '#B05A2A', u > 0.8 ? 3 : 1);
      const k = clamp(u / 0.8, 0, 1);
      for (const sd of [-1, 1]) for (let i = 1; i <= 8; i++) {
        const s = i / 8; if (s > k) continue;
        const an = -Math.PI / 2 + sd * s * Math.PI, x = px + Math.cos(an) * (R + 2), y = py + Math.sin(an) * (R + 2), fade = clamp(1 - (k - s) * 4, 0, 1);
        burst(ctx, x, y, 7 + i, 6, '#FF7A2E', i + t / 200, fade); glow(ctx, x, y, 14, 'rgba(255,140,60,1)', fade);
      }
      if (u > 0.8) { const q = (u - 0.8) / 0.2; burst(ctx, px, py + R, 40 * easeOut(q) + 10, 10, '#FFD34A', q, 1 - q); label(ctx, '콰광!!', px, h * 0.94, 16, '#FFD34A', 1 - q); }
      hero(ctx, L, px, py - R + 4, 40, { time: t, pose: 'happy' });
      break;
    }
    // ☢️ 핵 탄두: 아빠가 핵에 꽂힌다 → 행성 전체 대폭발
    case 'papa_nuke': {
      bg(ctx, w, h, t, '#4A2A0A');
      const u = loop(2400), px = w / 2, py = h * 0.62, R = 40;
      if (u < 0.5) {
        planet(ctx, px, py, R, t, '#8A6A3A');
        const q = u / 0.5, x = lerp(10, px, ease(q)), y = lerp(8, py, ease(q));
        trail(ctx, [[x - 34, y - 34], [x - 18, y - 18], [x, y]], '#FFB000', 8);
        glow(ctx, x, y, 22, 'rgba(255,180,60,.9)'); head(ctx, L, x, y, 12, 1, 1, t);
        ctx.save(); ctx.strokeStyle = `rgba(255,74,74,${0.5 + 0.5 * Math.sin(t / 60)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, 14, 0, TAU); ctx.moveTo(px - 22, py); ctx.lineTo(px + 22, py); ctx.moveTo(px, py - 22); ctx.lineTo(px, py + 22); ctx.stroke(); ctx.restore();
      } else {
        const q = (u - 0.5) / 0.5;
        flash(ctx, w, h, 0.7 * clamp(1 - q * 4, 0, 1), '255,240,200');
        glow(ctx, px, py, 40 + q * 90, 'rgba(255,160,40,1)', 1 - q * 0.7);
        for (let i = 0; i < 3; i++) ring(ctx, px, py, 10 + easeOut(clamp(q * 1.4 - i * 0.15, 0, 1)) * (70 + i * 30), i % 2 ? '#FFFFFF' : '#FFB000', 6 * (1 - q) + 1, 1 - q);
        burst(ctx, px, py, 30 + q * 30, 12, '#FF5A2E', q * 2, 1 - q);
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, d = q * 80; ctx.fillStyle = `rgba(140,100,60,${1 - q})`; ctx.fillRect(px + Math.cos(a) * d - 3, py + Math.sin(a) * d - 3, 6, 6); }
        label(ctx, '☢️ 쾅!!!', w * 0.66, h * 0.16, 20, '#FFD34A', 1 - q * 0.5);
      }
      break;
    }
    // 🏀 쿵쿵 바운스: 쿵! → 통! 통! 통! 튈 때마다 커진다
    case 'papa_bounce': {
      bg(ctx, w, h, t, '#5A3A0A');
      const gy = h + 70, R = 92;
      planet(ctx, w / 2, gy, R, t, '#C08A3A');
      const u = loop(2600), seg = Math.min(3, Math.floor(u * 4)), s = (u * 4) % 1;
      const xs = [20, 70, 120, 175, 210], k = 0.7 + seg * 0.18, H0 = [50, 60, 70, 80][seg];
      const x = lerp(xs[seg], xs[seg + 1], s), surf = (xx) => gy - Math.sqrt(Math.max(0, R * R - (xx - w / 2) ** 2));
      const y = surf(x) - 4 * s * (1 - s) * H0;
      for (let i = 0; i <= seg; i++) { const lx = xs[i + 1], q = i === seg ? s : 1; if (i < seg || s > 0.95) ring(ctx, lx, surf(lx), 10 + 24 * (i < seg ? 1 : 0.3), '#FF9A3D', 3, 0.5 - 0.1 * (seg - i), 0.4); }
      ctx.save(); ctx.strokeStyle = 'rgba(255,195,74,.35)'; ctx.setLineDash([4, 5]); ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i <= 3; i++) for (let q = 0; q <= 1.001; q += 0.1) { const xx = lerp(xs[i], xs[i + 1], q), yy = surf(xx) - 4 * q * (1 - q) * [50, 60, 70, 80][i]; q ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); }
      ctx.stroke(); ctx.restore();
      const squash = s < 0.08 || s > 0.92 ? 0.8 : 1;
      hero(ctx, L, x, y + 2, 46, { time: t, k, pose: 'happy' });
      if (s < 0.15) label(ctx, seg ? '통!' : '쿵!', xs[seg], surf(xs[seg]) - 30 * squash, 14 + seg * 2, '#FFD34A', 1 - s * 6);
      break;
    }
    // 🛡️ 불도저 아빠: 방벽을 부수며 직진 — 외계인 들이받기
    case 'papa_tank': {
      bg(ctx, w, h, t, '#4A3A0A');
      speed(ctx, w, h, t * 1.3, 8, 0.35, -1);
      const u = loop(1800), x = lerp(-30, w + 30, u), y = h * 0.62;
      for (let i = 0; i < 3; i++) { // 벽돌 벽 → 부서짐
        const wx = 70 + i * 60, broke = x + 26 > wx;
        if (!broke) { ctx.fillStyle = '#8A6A4A'; for (let r = 0; r < 4; r++) ctx.fillRect(wx - 6, y - 32 + r * 16, 12, 14); }
        else { const q = clamp((x + 26 - wx) / 60, 0, 1); for (let r = 0; r < 4; r++) { ctx.fillStyle = `rgba(138,106,74,${1 - q})`; ctx.save(); ctx.translate(wx + q * 40 + r * 4, y - 32 + r * 16 - q * (30 - r * 8)); ctx.rotate(q * 4 + r); ctx.fillRect(-6, -7, 12, 14); ctx.restore(); } if (q < 0.4) burst(ctx, wx, y - 10, 16, 6, '#FFD34A', q * 5, 1 - q * 2.5); }
      }
      alien(ctx, w - 26 + (x > w - 60 ? (x - w + 60) * 1.4 : 0), y - 8 - (x > w - 60 ? (x - w + 60) * 0.8 : 0), 10, t, 1, x > w - 60 ? (x - w + 60) / 10 : 0);
      ctx.save(); ctx.strokeStyle = 'rgba(155,227,255,.8)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + 4, y - 22, 34, -1.1, 1.1); ctx.stroke(); ctx.restore(); // 앞 방패
      glow(ctx, x + 20, y - 22, 26, 'rgba(155,227,255,.6)');
      hero(ctx, L, x, y + 16, 54, { time: t, pose: 'fly', k: 1.05 });
      label(ctx, '돌격!', w * 0.62, h * 0.14, 15, '#FFD34A');
      break;
    }
    // 🎯 엄마는 다 보여: 외계인을 차례로 조준 → 들이받기 → 마지막엔 핵
    case 'mama_hunt': {
      bg(ctx, w, h, t, '#4A1A3A');
      const u = loop(2600), px = w - 14, py = h * 0.62, R = 34;
      planet(ctx, px, py, R, t, '#B05A8A');
      const pts = [[26, h * 0.68], [62, h * 0.26], [104, h * 0.72], [142, h * 0.3], [px - 4, py]];
      const k = Math.min(4, Math.floor(u * 5)), s = (u * 5) % 1;
      for (let i = 1; i < 4; i++) {
        const [x, y] = pts[i], dead = k > i;
        if (!dead) alien(ctx, x, y, 10, t + i * 200);
        else if (k === i + 1 && s < 0.5) burst(ctx, x, y, 18 * (1 - s), 7, '#FFC34A', s * 3, 1 - s * 2);
        if (!dead) { const rr = 16 + 3 * Math.sin(t / 120 + i); ctx.save(); ctx.strokeStyle = '#FF8FB1'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.moveTo(x - rr - 4, y); ctx.lineTo(x - rr + 5, y); ctx.moveTo(x + rr - 5, y); ctx.lineTo(x + rr + 4, y); ctx.stroke(); ctx.restore(); label(ctx, String(i), x + 14, y - 14, 10, '#FF8FB1'); }
      }
      ctx.save(); ctx.setLineDash([5, 5]); ctx.lineDashOffset = -t / 20; ctx.strokeStyle = 'rgba(255,143,177,.55)'; ctx.lineWidth = 2; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.restore();
      const a = pts[k], b = pts[Math.min(4, k + 1)], e = ease(s), x = lerp(a[0], b[0], e), y = lerp(a[1], b[1], e);
      glow(ctx, x, y, 22, 'rgba(255,143,177,.85)'); head(ctx, L, x, y, 12, b[0] - a[0] || 1, b[1] - a[1], t);
      if (k === 4) { glow(ctx, px, py, 40 * s + 10, 'rgba(255,120,120,1)', 1 - s); label(ctx, '핵이다!', px - 30, h * 0.14, 14, '#FFD34A'); }
      break;
    }
    // 🛰️ 궤도 폭격: 엄마가 날아가며 로켓을 쏟아붓는다
    case 'mama_orbital': {
      bg(ctx, w, h, t, '#3A1A4A');
      const px = w * 0.6, py = h + 40, R = 70;
      planet(ctx, px, py, R, t, '#8A5BB0', 1);
      const u = loop(2400), mx = lerp(-10, w + 10, u), my = h * 0.2 + Math.sin(u * TAU) * 6;
      for (let i = 0; i < 6; i++) { // 로켓: 엄마 자리에서 발사 → 휘어 핵으로
        const born = i / 7, q = clamp((u - born) / 0.35, 0, 1); if (u < born || q >= 1) { if (q >= 1 && q < 1.4) {} continue; }
        const sx = lerp(-10, w + 10, born), sy = h * 0.22, cx2 = sx + (i % 2 ? 30 : -30), cy2 = h * 0.5, tx = px, ty = py - R * 0.4;
        const bez = (s) => [(1 - s) ** 2 * sx + 2 * (1 - s) * s * cx2 + s * s * tx, (1 - s) ** 2 * sy + 2 * (1 - s) * s * cy2 + s * s * ty];
        const pts = []; for (let s = Math.max(0, q - 0.25); s <= q + 0.001; s += 0.05) pts.push(bez(s));
        trail(ctx, pts, '#FFC34A', 4);
        const [x, y] = bez(q); burst(ctx, x, y, 4, 4, '#FFFFFF', t / 50);
        if (q > 0.9) { burst(ctx, tx, ty, 16, 8, '#FF9A3D', t / 80, 1); glow(ctx, tx, ty, 26, 'rgba(255,170,60,1)'); }
      }
      glow(ctx, mx, my, 22, 'rgba(255,195,74,.6)');
      head(ctx, L, mx, my, 17, 1, 0, t);
      label(ctx, '🚀×8', w * 0.84, h * 0.14, 14, '#FFC34A');
      break;
    }
    // 🌀 엄마의 대청소: 회오리 청소기 — 외계인을 빙글빙글 빨아들인다
    case 'mama_hole': {
      bg(ctx, w, h, t, '#2A1A4A');
      const cx = w / 2, cy = h * 0.55;
      for (let i = 0; i < 5; i++) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(-t / 300 + i * 1.2); ctx.strokeStyle = `rgba(197,139,255,${0.6 - i * 0.1})`; ctx.lineWidth = 4 - i * 0.5; ctx.beginPath(); for (let s = 0; s < 40; s++) { const a = s * 0.25, r = 6 + s * 1.9; s ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.75) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r * 0.75); } ctx.stroke(); ctx.restore(); }
      glow(ctx, cx, cy, 50, 'rgba(197,139,255,.9)');
      for (let i = 0; i < 6; i++) { // 빨려 드는 외계인
        const ph = (t / 1800 + i / 6) % 1, a = i * 1.05 - ph * 7, d = 90 * (1 - ph) + 6;
        alien(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.72, 9 * (1 - ph * 0.7), t + i * 77, 1 - ph * 0.6, ph * 10);
      }
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.sin(t / 120) * 0.25); ctx.translate(-cx, -cy); hero(ctx, L, cx, cy + 20, 44, { time: t, pose: 'happy' }); ctx.restore();
      label(ctx, '쓱싹쓱싹!', w * 0.66, h * 0.12, 14, '#C58BFF');
      break;
    }
    // 🫧 엄마의 방패: 거대한 방패를 두르고 이리저리 튕기며 충격파
    case 'mama_shield': {
      bg(ctx, w, h, t, '#1A3A5A');
      const u = loop(2400), corners = [[20, h * 0.3], [100, h * 0.86], [170, h * 0.2], [w - 18, h * 0.75]];
      const k = Math.min(2, Math.floor(u * 3)), s = (u * 3) % 1, a = corners[k], b = corners[k + 1];
      ctx.save(); ctx.strokeStyle = 'rgba(127,245,216,.8)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (const [x, y] of corners.slice(1, 3)) { ctx.beginPath(); ctx.moveTo(x - 22, y + (y > h / 2 ? 8 : -8)); ctx.lineTo(x + 22, y + (y > h / 2 ? 8 : -8)); ctx.stroke(); }
      ctx.restore();
      for (let i = 1; i <= k; i++) { const [x, y] = corners[i], q = i === k ? s : 1; ring(ctx, x, y, 12 + q * 50, '#BDF2FF', 4 * (1 - q) + 1, 1 - q); }
      ctx.save(); ctx.setLineDash([4, 5]); ctx.strokeStyle = 'rgba(189,242,255,.35)'; ctx.lineWidth = 2; ctx.beginPath(); corners.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.restore();
      const x = lerp(a[0], b[0], s), y = lerp(a[1], b[1], s);
      const g = ctx.createRadialGradient(x - 6, y - 8, 4, x, y, 26); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(0.7, 'rgba(155,227,255,.25)'); g.addColorStop(1, 'rgba(155,227,255,.7)');
      head(ctx, L, x, y, 13, b[0] - a[0], b[1] - a[1], t);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 24, 0, TAU); ctx.fill();
      if (s < 0.2 && k > 0) label(ctx, '퐁!', a[0], a[1] - 22, 15, '#BDF2FF', 1 - s * 5);
      break;
    }
    // 🔥 화염 부스터: 불꽃 꼬리를 달고 4번 가속 — 지나간 자리가 불탄다
    case 'mama_mega': {
      bg(ctx, w, h, t, '#5A1A0A');
      speed(ctx, w, h, t * 1.8, 12, 0.45, -1, '255,190,120');
      const u = loop(1600), x = lerp(-20, w + 40, easeOut(u)), y = h * 0.52 + Math.sin(t / 140) * 4;
      for (let i = 0; i < 18; i++) { // 불길 꼬리
        const s = i / 18, fx = x - 10 - s * 110, fy = y + Math.sin(t / 60 + i) * 6 * s;
        const r = 14 * (1 - s) + 3;
        ctx.fillStyle = `rgba(255,${Math.round(220 - s * 160)},${Math.round(80 - s * 60)},${0.9 - s * 0.7})`; ctx.beginPath(); ctx.arc(fx, fy, r, 0, TAU); ctx.fill();
      }
      for (let i = 0; i < 6; i++) { const fx = (i * 41 + t / 6) % (w + 40) - 20, q = 0.5 + 0.5 * Math.sin(t / 90 + i); ctx.fillStyle = `rgba(255,120,40,${0.35 * q})`; ctx.beginPath(); ctx.moveTo(fx - 6, h); ctx.quadraticCurveTo(fx, h - 22 * q - 8, fx + 6, h); ctx.fill(); }
      glow(ctx, x, y, 34, 'rgba(255,160,60,.95)');
      hero(ctx, L, x, y + 18, 42, { time: t, pose: 'fly' });
      label(ctx, `🔥×${1 + Math.floor(u * 4)}`, w * 0.82, h * 0.15, 16, '#FF9A3D');
      break;
    }
    default: {
      bg(ctx, w, h, t);
      drawCocobiFit(ctx, L, w, h * 0.92, { time: t });
    }
  }
  ctx.restore();
  // 아이콘 도장 (왼쪽 아래 — 왼쪽 위는 '○○ 필살기' 이름표, 오른쪽 아래는 👍 추천 배지 자리)
  if (j.icon) { ctx.save(); ctx.font = `${Math.round(h * 0.16)}px "Noto Sans KR", sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.globalAlpha = 0.9; ctx.fillText(j.icon, 6, h - 3); ctx.restore(); }
}
