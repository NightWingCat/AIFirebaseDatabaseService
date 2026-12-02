// 로그라이크 카드 썸네일 — 능력이 한눈에 보이게 캐릭터가 직접 보여 준다 (예: 몸집 키우기 → 스르륵 커짐)
import { drawCocobiFit } from './draw.js';

const TAU = Math.PI * 2;
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// 캐릭터를 (cx, 바닥 by) 기준으로 크기 k 로 그린다
function hero(ctx, look, cx, by, h, k = 1, opts = {}) {
  const w = h * 1.1;
  ctx.save();
  ctx.translate(cx, by);
  if (opts.rot) ctx.rotate(opts.rot);
  ctx.scale(k * (opts.sx || 1), k * (opts.sy || 1));
  ctx.translate(-w / 2, -h);
  drawCocobiFit(ctx, look, w, h, { pose: opts.pose || 'idle', time: opts.time || 0 });
  ctx.restore();
}
function burst(ctx, x, y, r, n, color, rot = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = rot + (i / (n * 2)) * TAU, rr = i % 2 ? r * 0.55 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}
function label(ctx, text, x, y, size, color = '#FFFFFF') {
  ctx.font = `900 ${size}px Nunito, "Noto Sans KR", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.28; ctx.strokeStyle = 'rgba(20,14,40,.9)'; ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}
function speedLines(ctx, w, h, t, n, alpha, dir = 1) {
  ctx.strokeStyle = `rgba(255,255,255,${alpha})`; ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const y = h * (0.15 + (0.7 * ((i * 37) % 100)) / 100), ph = ((t / 300 + i * 0.29) % 1);
    const x = dir > 0 ? w * (1.1 - ph * 1.3) : w * (-0.1 + ph * 1.3), L = 30 + (i % 3) * 16;
    ctx.lineWidth = 2 + (i % 2);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + L * dir, y); ctx.stroke();
  }
}

// ctx 에 w×h 썸네일. look: 캐릭터 스킨(전용 카드), family: 가족 스킨 목록(모두용 카드)
export function drawCardArt(ctx, w, h, cardId, look, family, t) {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2, by = h - 6, H = h * 0.8;
  const loop = (ms) => (t % ms) / ms;
  ctx.save();
  switch (cardId) {
    case 'scale_up': case 'giant': {
      // 작게 → 스르륵 커짐 → 잠깐 멈춤 → 다시
      const big = cardId === 'giant' ? 1.22 : 1.02, small = 0.55, u = loop(2600);
      const g = u < 0.62 ? ease(u / 0.62) : 1;
      const k = small + (big - small) * g;
      ctx.globalAlpha = 0.28; hero(ctx, look, cx, by, H, small); ctx.globalAlpha = 1; // 처음 크기 흔적
      if (u < 0.7) for (let i = 0; i < 3; i++) {
        const q = (u * 3 + i / 3) % 1; ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - q)})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(cx, by - H * k * 0.45, H * (0.3 + q * 0.5) * k, 0, TAU); ctx.stroke();
      }
      hero(ctx, look, cx, by, H, k, { time: t, sy: 1 + 0.04 * Math.sin(t / 120) * (1 - g) });
      ctx.strokeStyle = '#FFE45C'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (const s of [-1, 1]) { const x = cx + s * w * 0.38, y = h * 0.42; ctx.beginPath(); ctx.moveTo(x - s * 10, y + 10); ctx.lineTo(x + s * 6, y - 6); ctx.moveTo(x + s * 6, y - 6); ctx.lineTo(x - s * 6, y - 6); ctx.moveTo(x + s * 6, y - 6); ctx.lineTo(x + s * 6, y + 6); ctx.stroke(); }
      label(ctx, cardId === 'giant' ? '거대화!' : '쑥쑥!', w * 0.78, h * 0.16, 18, '#FFE45C');
      break;
    }
    case 'power_up': {
      const u = loop(900), hit = u < 0.18;
      burst(ctx, cx + 38, h * 0.42, hit ? 42 : 30 + 4 * Math.sin(t / 90), 9, hit ? '#FFE45C' : 'rgba(255,90,90,.75)', t / 600);
      hero(ctx, look, cx - 10 + (hit ? 10 : 0), by, H, 0.92, { time: t, rot: hit ? 0.12 : -0.05 });
      label(ctx, 'POW!', cx + 40, h * 0.42, hit ? 22 : 18, hit ? '#FF4A4A' : '#FFFFFF');
      break;
    }
    case 'crit_chance': {
      hero(ctx, look, cx, by, H, 0.9, { time: t });
      const k = 1 - 0.35 * ((Math.sin(t / 300) + 1) / 2), r = 46 * k, y = h * 0.42;
      ctx.strokeStyle = '#FF4A4A'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx, y, r, 0, TAU); ctx.stroke();
      ctx.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(cx + dx * r * 0.4, y + dy * r * 0.4); ctx.lineTo(cx + dx * r * 1.4, y + dy * r * 1.4); } ctx.stroke();
      label(ctx, '급소!', w * 0.8, h * 0.16, 17, '#FF8A8A');
      break;
    }
    case 'crit_mult': {
      const u = loop(1100);
      burst(ctx, cx, h * 0.45, 58 + 10 * Math.sin(u * TAU), 12, 'rgba(255,74,74,.55)', t / 900);
      hero(ctx, look, cx, by, H, 0.9, { time: t });
      label(ctx, 'CRITICAL!', cx, h * 0.14 + 3 * Math.sin(t / 100), 19, '#FF4A4A');
      break;
    }
    case 'shockwave': {
      for (let i = 0; i < 3; i++) {
        const q = (loop(1400) + i / 3) % 1; ctx.strokeStyle = `rgba(155,227,255,${0.9 * (1 - q)})`; ctx.lineWidth = 6 * (1 - q) + 1;
        ctx.beginPath(); ctx.ellipse(cx, by - 8, 20 + q * w * 0.5, 8 + q * 30, 0, 0, TAU); ctx.stroke();
      }
      hero(ctx, look, cx, by - 8, H, 0.85, { time: t, sy: 1 - 0.06 * Math.max(0, Math.sin(t / 220)) });
      break;
    }
    case 'skill_power': {
      for (let i = 0; i < 5; i++) { const a = t / 600 + (i / 5) * TAU, r = 54; burst(ctx, cx + Math.cos(a) * r, h * 0.46 + Math.sin(a) * r * 0.5, 9 + 3 * Math.sin(t / 150 + i), 4, '#FFE45C', t / 300); }
      const g = ctx.createRadialGradient(cx, h * 0.5, 4, cx, h * 0.5, 70); g.addColorStop(0, 'rgba(255,230,120,.6)'); g.addColorStop(1, 'rgba(255,230,120,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      hero(ctx, look, cx, by, H, 0.88, { time: t });
      break;
    }
    case 'pierce': {
      const u = loop(1600), x = -40 + u * (w + 80);
      ctx.fillStyle = 'rgba(160,120,90,.9)';
      for (let i = 0; i < 4; i++) ctx.fillRect(cx - 9, h * 0.08 + i * 34, 18, 30);
      if (Math.abs(x - cx) < 30) burst(ctx, cx, h * 0.5, 30, 7, 'rgba(255,255,255,.8)', u * 9);
      speedLines(ctx, w, h, t, 6, 0.35, -1);
      hero(ctx, look, x, by - 14, H * 0.7, 1, { time: t, pose: 'fly' });
      break;
    }
    case 'sling_power': {
      speedLines(ctx, w, h, t * 1.6, 10, 0.55, -1);
      hero(ctx, look, cx + 6 * Math.sin(t / 60), by - 10, H * 0.85, 1, { time: t, pose: 'fly', rot: -0.15 });
      label(ctx, '슝!', w * 0.82, h * 0.2, 20, '#7FE3FF');
      break;
    }
    case 'double_skill': {
      ctx.strokeStyle = '#7FF5D8'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      for (let i = 0; i < 2; i++) { const a = t / 400 + i * Math.PI; ctx.beginPath(); ctx.arc(cx, h * 0.48, 60, a, a + 2.2); ctx.stroke(); }
      hero(ctx, look, cx, by, H, 0.85, { time: t });
      label(ctx, '×2', w * 0.82, h * 0.18, 24, '#7FF5D8');
      break;
    }
    case 'coco_split': {
      const u = loop(1800), sp = u < 0.35 ? 0 : ease(clamp((u - 0.35) / 0.4, 0, 1));
      if (sp === 0) hero(ctx, look, cx, by, H, 0.85, { time: t });
      else for (const [k, s] of [[-1, 0.5], [0, 0.55], [1, 0.5]]) hero(ctx, look, cx + k * sp * 62, by - (k === 0 ? sp * 10 : 0), H, s, { time: t, rot: k * sp * 0.25 });
      if (u > 0.3 && u < 0.45) burst(ctx, cx, h * 0.5, 40, 8, 'rgba(255,200,230,.8)', t / 200);
      break;
    }
    case 'papa_blast': {
      const q = loop(1300);
      const g = ctx.createRadialGradient(cx, by - 20, 0, cx, by - 20, 30 + q * 110);
      g.addColorStop(0, `rgba(255,220,120,${1 - q})`); g.addColorStop(0.6, `rgba(255,120,40,${0.7 * (1 - q)})`); g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      hero(ctx, look, cx, by, H, 0.9, { time: t, sy: 1 - 0.08 * (1 - q) });
      label(ctx, '쿵!', w * 0.8, h * 0.18, 22, '#FF9A3D');
      break;
    }
    case 'lobi_dash': {
      speedLines(ctx, w, h, t * 2, 12, 0.6, -1);
      ctx.fillStyle = '#9BE3FF';
      ctx.beginPath(); ctx.moveTo(w * 0.18, h * 0.2); ctx.lineTo(w * 0.1, h * 0.5); ctx.lineTo(w * 0.17, h * 0.5); ctx.lineTo(w * 0.12, h * 0.8); ctx.lineTo(w * 0.26, h * 0.42); ctx.lineTo(w * 0.19, h * 0.42); ctx.closePath(); ctx.fill();
      hero(ctx, look, cx + 20 + 4 * Math.sin(t / 50), by - 10, H * 0.85, 1, { time: t, pose: 'fly', rot: -0.1 });
      break;
    }
    case 'mama_boost': {
      const y = by - 14 - 8 * Math.sin(t / 200);
      for (let i = 0; i < 6; i++) { const q = (t / 250 + i / 6) % 1; ctx.fillStyle = `rgba(255,${160 + 80 * (1 - q)},60,${1 - q})`; ctx.beginPath(); ctx.arc(cx + (i % 2 ? 8 : -8) * q, y + 6 + q * 40, 12 * (1 - q) + 3, 0, TAU); ctx.fill(); }
      hero(ctx, look, cx, y, H * 0.85, 1, { time: t, pose: 'fly' });
      break;
    }
    case 'extra_shot': {
      const fam = family || [];
      fam.forEach((lk, i) => hero(ctx, lk, w * (0.14 + i * 0.2), by, H * 0.62, 1, { time: t + i * 300 }));
      const u = loop(1500), y = h * 0.08 + ease(Math.min(1, u * 2)) * h * 0.18;
      ctx.fillStyle = '#FFE45C'; ctx.beginPath(); ctx.arc(w * 0.88, y + 14, 15, 0, TAU); ctx.fill();
      label(ctx, '+1', w * 0.88, y + 14, 17, '#7A4F00');
      break;
    }
    default:
      hero(ctx, look, cx, by, H, 0.9, { time: t });
  }
  ctx.restore();
}
