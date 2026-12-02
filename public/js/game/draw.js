// 그리기 헬퍼 — 코코비 캐릭터(스파인 머리/전신) · 외계인 스프라이트 · 말풍선 · 파티클
// engine.js(게임)와 main.js(메뉴·스킨 화면)가 함께 쓴다
import { CHAR, ALIEN_LOOKS, RIG_POSES, charSprite } from './data.js';
import { drawSprite } from './sprites.js';

export const BASE_DT = 1000 / 60;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const ROBOT_IDLE = { rig: 'police_robot', anim: 'game01_star/idle', frames: 8, res: 150 };
export const ROBOT_HAPPY = { rig: 'police_robot', anim: 'game05_rocket/happy', frames: 10, res: 150 };

// 착지 찌그러짐 / 공중 늘어남
export function squash(now, land, inAir) {
  if (inAir) return { sx: 0.94, sy: 1.08 };
  const v = (now - land) / 180;
  if (v < 0 || v >= 1) return null;
  const k = Math.sin(Math.PI * v);
  return { sx: 1 + 0.16 * k, sy: 1 - 0.2 * k };
}

export const easeOutBack = (u) => { const c = 1.9; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };

// 말풍선: 꼬리 끝(ax, ay)을 기준으로 뿅 커졌다가(오버슈트) 잠시 뒤 쏙 들어간다. 끝나면 false
export function drawBubble(ctx, b, ax, ay, now, viewScale) {
  const age = now - b.t0;
  let s;
  if (age < 0) return true;
  if (age < 280) s = easeOutBack(age / 280);
  else if (age < b.dur) s = 1 + 0.03 * Math.sin((age - 280) / 140);
  else { s = 1 - (age - b.dur) / 170; if (s <= 0) return false; }
  const fs = Math.max(22, 14 / (viewScale || 1)); // 작은 화면에서도 14px 이상
  const c = CHAR[b.id] || {};
  ctx.save();
  ctx.translate(ax, ay);
  ctx.scale(s, s);
  ctx.font = `900 ${fs}px "Noto Sans KR", system-ui, sans-serif`;
  const tw = ctx.measureText(b.text).width;
  const padX = fs * 0.75, h = fs * 2, w = tw + padX * 2;
  const bx = -fs * 1.1, by = -h - fs * 0.7, R = fs * 0.75;
  const t1 = bx + fs * 0.8, t2 = bx + fs * 1.9; // 꼬리 밑변
  ctx.fillStyle = 'rgba(46, 33, 28, .22)';
  roundRect(ctx, bx, by + 5, w, h, R); ctx.fill();
  ctx.lineWidth = Math.max(3, fs * 0.14); ctx.lineJoin = 'round';
  ctx.strokeStyle = c.spike || '#2E211C'; ctx.fillStyle = '#fff';
  roundRect(ctx, bx, by, w, h, R); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(t1, by + h - 2); ctx.lineTo(0, 0); ctx.lineTo(t2, by + h - 2); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(t1, by + h - 1); ctx.lineTo(0, 0); ctx.lineTo(t2, by + h - 1); ctx.stroke();
  ctx.fillStyle = '#2E211C'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(b.text, bx + padX, by + h / 2 + fs * 0.04);
  ctx.restore();
  return true;
}
const len = (x, y) => Math.hypot(x, y);


// ── 외계인 ──
export function alienDef(g, anim) {
  const L = ALIEN_LOOKS[g.type];
  return { rig: g.look.rig, skins: g.look.skins, anim: anim || L.idle, frames: 8, res: g.type === 'boss' ? 300 : 170 };
}
export function alienDefs(g) {
  const L = ALIEN_LOOKS[g.type];
  return [alienDef(g), L.hit && alienDef(g, L.hit), L.angry && alienDef(g, L.angry), L.hurt && alienDef(g, L.hurt)].filter(Boolean); // 미리 구워 둔다 (폭발 순간 버벅임 방지)
}
// 처치 연출: 슬라임은 팡(color_slime_pop), UFO 는 추락(crush)
export function deathFx(g) {
  if (g.type === 'slime') return { def: { rig: 'slime_pop', anim: 'idle', frames: 10, res: 220 }, w: 5.2, life: 48, dy: 0 };
  if (g.type === 'drone' && g.look.rig === 'ufo') return { def: { rig: 'ufo', skins: g.look.skins, anim: 'crush', frames: 8, res: 170 }, w: 3.6, life: 40 };
  return null;
}

export function drawAlienSprite(ctx, b, t) {
  const d = b.game, L = ALIEN_LOOKS[d.type], r = d.r, f = b.flung;
  // 폭풍에 날아가는 중: 아파하는 포즈 한 장으로 고정 (프레임이 왔다 갔다 하며 덜덜거리지 않게)
  const anim = f ? L.hurt || L.idle : d.hitFlash > 0.25 && L.hit ? L.hit : d.angry && L.angry ? L.angry : L.idle;
  const def = alienDef(d, anim);
  const sq = f ? 1 + 0.12 * Math.sin((t - f.born) / 70) * Math.max(0, 1 - (t - f.born) / 900) : 1 + 0.18 * (d.hitFlash || 0);
  const size = d.look.w ? { w: r * d.look.w } : L.w ? { w: r * L.w } : { h: r * L.h };
  ctx.save();
  ctx.translate(b.position.x, b.position.y);
  ctx.rotate(d.type === 'drone' && !f ? b.angle * 0.3 : b.angle);
  const ok = drawSprite(ctx, def, 0, L.anchor === 'bottom' ? r : 0, {
    ...size, anchor: L.anchor, t: f ? (L.hurt ? Math.min(t - f.born, 600) : 0) : t, phase: f ? 0 : d.phase, once: !!(f && L.hurt), sx: sq, sy: 2 - sq,
  });
  if (ok && f) hurtFace(ctx, d, L, r, t - f.born, size.w || r * 2.6);
  ctx.restore();
  return ok;
}
// 아야야! — 날아가는 외계인 얼굴: 질끈 감은 눈(> <) · 우는 입 · 눈물 · 머리 위 빙글빙글 별
function hurtFace(ctx, d, L, r, age, w) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (d.type === 'slime') {
    // 슬라임은 아파하는 애니가 없어서 얼굴을 직접 그린다 (눈 · 입 자리 = 리그에서 잰 위치)
    const ex = -0.17 * w, ey = r - 0.39 * w, gap = 0.065 * w, s = 0.05 * w;
    ctx.fillStyle = d.look?.color || '#8BE04E';
    ctx.beginPath(); ctx.ellipse(ex, ey + 0.02 * w, 0.15 * w, 0.11 * w, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.ellipse(ex, ey - 0.03 * w, 0.12 * w, 0.05 * w, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2E211C'; ctx.lineWidth = Math.max(2, 0.028 * w);
    ctx.beginPath(); // > <
    ctx.moveTo(ex - gap - s * 0.6, ey - s * 0.7); ctx.lineTo(ex - gap + s * 0.5, ey); ctx.lineTo(ex - gap - s * 0.6, ey + s * 0.7);
    ctx.moveTo(ex + gap + s * 0.6, ey - s * 0.7); ctx.lineTo(ex + gap - s * 0.5, ey); ctx.lineTo(ex + gap + s * 0.6, ey + s * 0.7);
    ctx.stroke();
    // 엉엉 우는 입 (벌렸다 오므렸다)
    const mo = 0.035 * w * (1 + 0.35 * Math.sin(age / 60));
    ctx.fillStyle = '#5A1E2A'; ctx.beginPath(); ctx.ellipse(ex, ey + 0.085 * w, 0.045 * w, mo, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FF7A8A'; ctx.beginPath(); ctx.ellipse(ex, ey + 0.085 * w + mo * 0.45, 0.028 * w, mo * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    tears(ctx, ex - gap, ex + gap, ey, w, age);
  } else if (d.type === 'drone') {
    // UFO: 연기 + 고장 스파크
    ctx.fillStyle = 'rgba(80,80,90,.5)';
    for (let k = 0; k < 3; k++) { const ph = ((age / 300) + k / 3) % 1; ctx.beginPath(); ctx.arc(-r * 0.4 + k * r * 0.3, -r * (0.5 + ph), r * (0.15 + ph * 0.3), 0, Math.PI * 2); ctx.fill(); }
  } else {
    tears(ctx, -0.12 * w, 0.12 * w, -r * 0.9, w * 0.9, age);
  }
  // 머리 위 빙글빙글 별 (어지러워!)
  const top = L.anchor === 'bottom' ? r - (L.h ? L.h * r : w * 0.62) - 0.08 * w : -r * 1.2;
  for (let k = 0; k < 3; k++) {
    const a = age / 160 + (k / 3) * Math.PI * 2, x = Math.cos(a) * 0.24 * w, y = top + Math.sin(a) * 0.07 * w;
    star5(ctx, x, y, 0.06 * w, k % 2 ? '#FFE45C' : '#FFFFFF');
  }
}
function tears(ctx, xl, xr, y, w, age) {
  ctx.fillStyle = '#7FD8FF';
  for (const [x, dir] of [[xl, -1], [xr, 1]]) {
    for (let k = 0; k < 2; k++) {
      const ph = ((age / 260) + k * 0.5) % 1, tx = x + dir * (0.04 + ph * 0.22) * w, ty = y - 0.02 * w + ph * ph * 0.1 * w, s = 0.035 * w * (1 - ph * 0.4);
      ctx.globalAlpha = 1 - ph * 0.7;
      ctx.beginPath(); ctx.moveTo(tx - dir * s * 1.6, ty - s * 0.2); ctx.quadraticCurveTo(tx + dir * s, ty - s, tx + dir * s, ty); ctx.arc(tx, ty, s, 0, Math.PI); ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
function star5(ctx, x, y, R, col) {
  ctx.fillStyle = col; ctx.strokeStyle = 'rgba(46,33,28,.6)'; ctx.lineWidth = R * 0.25;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? R * 0.45 : R; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.stroke(); ctx.fill();
}

export function drawHpBar(ctx, d, x, y, r) {
  if (d.hp < d.maxHp || d.type === 'boss') {
    const w = d.type === 'boss' ? 140 : 40, ratio = clamp(d.hp / d.maxHp, 0, 1);
    const L = d.look && ALIEN_LOOKS[d.type];
    const top = L ? (L.anchor === 'bottom' ? y + r - r * (L.h || (d.look.w || L.w) * 0.8) : y - r * 1.1) : y - r;
    const by = top - (d.type === 'boss' ? 16 : 12);
    ctx.fillStyle = 'rgba(0,0,0,.45)'; roundRect(ctx, x - w / 2, by, w, 7, 3); ctx.fill();
    ctx.fillStyle = ratio > 0.5 ? '#7CC96B' : ratio > 0.25 ? '#FFC34A' : '#FF4A4A';
    roundRect(ctx, x - w / 2 + 1, by + 1, (w - 2) * ratio, 5, 2); ctx.fill();
  }
}

function eye(ctx, x, y, r, look = 0) {
  ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2E211C'; ctx.beginPath(); ctx.arc(x + look * r * 0.35, y + r * 0.1, r * 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(x + look * r * 0.35 - r * 0.15, y - r * 0.1, r * 0.17, 0, Math.PI * 2); ctx.fill();
}

// 코코비 캐릭터 — 키글 스파인 리그(의상 스킨) 프레임을 그린다. 리소스가 없으면 벡터 공룡볼로 대체
// opts: { pose: 'idle'|'fly'|'happy', vel: {x,y}, time, phase, dash, grade, head: 머리만(총알) }
export function drawDino(ctx, x, y, r, angle, look, opts = {}) {
  if (look.rig && drawCocobi(ctx, x, y, r, look, { ...opts, angle })) return;
  drawDinoVector(ctx, x, y, r, angle, look, opts);
}

const CHAR_H = 3.3; // 히트박스 반지름 대비 캐릭터 키
const HEAD_FIT = 2.7; // 머리 총알: 히트박스 반지름 대비 머리 긴 변 (머리카락·헬멧이 살짝 삐져나오게)
function drawCocobi(ctx, x, y, r, look, opts) {
  const P = RIG_POSES[look.rig];
  const v = opts.vel, sp = v ? Math.hypot(v.x, v.y) : 0;
  let pose = opts.pose || (sp > 2.2 ? 'fly' : 'idle');
  let ang = 0;
  // dir: 바라보는 쪽 (1 = 오른쪽/목표, -1 = 왼쪽 — 새총을 반대로 당겨 뒤로 쏜 경우)
  const dir = opts.dir < 0 ? -1 : 1;
  if (opts.head) {
    // 머리 총알: 쏜 방향을 보며, 날아가는 방향으로 고개만 살짝 든다/숙인다.
    // 구르는 중엔 몸체 회전을 흔들림으로만 (뒤집혀서 반대쪽을 보지 않게)
    if (v && sp > 2) ang = dir * clamp(Math.atan2(v.y, Math.abs(v.x)) * 0.6, -0.7, 0.7);
    else ang = Math.sin(opts.angle || 0) * 0.3;
  } else if (pose === 'fly' && v) {
    const a = Math.atan2(v.y, Math.abs(v.x));
    ang = dir * (a - P.heading) * P.tilt;
  }
  if (look.aura || opts.dash) {
    const pulse = 1 + 0.08 * Math.sin((opts.time || 0) / 150);
    const R = r * (opts.head ? 1.8 : 2.1) * pulse;
    const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, R);
    g.addColorStop(0, (look.aura || '#FFFFFF') + 'AA'); g.addColorStop(1, (look.aura || '#FFFFFF') + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
  }
  // 원본이 왼쪽을 보는 포즈는 한 번 더 뒤집어서, 최종적으로 dir 쪽을 보게 한다.
  // (회전은 화면 기준으로 먼저 적용되므로 반전 여부와 상관없이 ang 그대로)
  const draw = (def, size) => drawSprite(ctx, def, x, y, {
    anchor: 'center', angle: ang, flip: def.faceLeft !== (dir < 0), t: opts.time || 0, phase: opts.phase || 0, sx: opts.sx, sy: opts.sy, ...size,
  });
  if (opts.head && draw(charSprite(look, pose, true), { fit: r * HEAD_FIT })) return true;
  return draw(charSprite(look, pose), { h: r * CHAR_H });
}

// 캔버스 상자 안에 꽉 차게 (메뉴 · 스킨 카드 · 뽑기 연출)
export function drawCocobiFit(ctx, look, w, h, opts = {}) {
  const r = (h * 0.86) / CHAR_H;
  drawDino(ctx, w / 2, h / 2 + (opts.dy || 0), r, 0, look, { pose: opts.pose || 'idle', time: opts.time || 0 });
}

function drawDinoVector(ctx, x, y, r, angle, look, opts = {}) {
  look = { belly: '#FFFFFF', spike: look.color, ...look };
  ctx.save();
  ctx.translate(x, y);
  // 오라 (크리티컬/울트라)
  if (look.aura || opts.dash) {
    const pulse = 1 + 0.08 * Math.sin((opts.time || 0) / 150);
    const g = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.7 * pulse);
    g.addColorStop(0, (look.aura || '#FFFFFF') + 'AA'); g.addColorStop(1, (look.aura || '#FFFFFF') + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 1.7 * pulse, 0, Math.PI * 2); ctx.fill();
  }
  ctx.rotate(angle);
  // 꼬리
  ctx.fillStyle = look.color;
  ctx.beginPath(); ctx.moveTo(-r * 0.8, r * 0.1); ctx.quadraticCurveTo(-r * 1.45, r * 0.15, -r * 1.35, -r * 0.25); ctx.quadraticCurveTo(-r * 1.05, -r * 0.05, -r * 0.75, -r * 0.3); ctx.fill();
  // 등 가시
  ctx.fillStyle = look.spike;
  for (const deg of [-150, -122, -94]) {
    const a = (deg * Math.PI) / 180;
    const bx = Math.cos(a) * r * 0.92, by = Math.sin(a) * r * 0.92;
    const tx = Math.cos(a) * r * 1.38, ty = Math.sin(a) * r * 1.38;
    const n = { x: -Math.sin(a) * r * 0.2, y: Math.cos(a) * r * 0.2 };
    ctx.beginPath(); ctx.moveTo(bx + n.x, by + n.y); ctx.quadraticCurveTo(tx, ty, tx, ty); ctx.lineTo(bx - n.x, by - n.y); ctx.closePath(); ctx.fill();
  }
  // 몸
  ctx.fillStyle = look.color;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  if (look.stripes) { ctx.fillStyle = look.stripes; for (let i = -1; i <= 1; i++) ctx.fillRect(-r * 0.2 + i * r * 0.55, -r, r * 0.2, r * 2); }
  if (look.dots) { ctx.fillStyle = look.dots; for (const [dx, dy] of [[-0.5, -0.5], [-0.1, -0.7], [-0.6, 0.1], [0.1, -0.35]]) { ctx.beginPath(); ctx.ellipse(dx * r, dy * r, r * 0.07, r * 0.1, 0.4, 0, Math.PI * 2); ctx.fill(); } }
  // 배
  ctx.fillStyle = look.belly;
  ctx.beginPath(); ctx.ellipse(r * 0.18, r * 0.42, r * 0.62, r * 0.5, -0.15, 0, Math.PI * 2); ctx.fill();
  // 아래 그림자
  ctx.fillStyle = 'rgba(0,0,0,.12)';
  ctx.beginPath(); ctx.arc(0, r * 0.25, r * 1.05, 0.15, Math.PI - 0.15); ctx.fill();
  ctx.restore();
  // 하이라이트
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.5, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2); ctx.fill();
  // 눈
  for (const [ex, ey] of [[r * 0.12, -r * 0.22], [r * 0.55, -r * 0.18]]) {
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(ex, ey, r * 0.2, r * 0.24, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2E211C'; ctx.beginPath(); ctx.ellipse(ex + r * 0.05, ey + r * 0.03, r * 0.12, r * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(ex + r * 0.01, ey - r * 0.04, r * 0.05, 0, Math.PI * 2); ctx.fill();
  }
  // 볼터치 · 입
  ctx.fillStyle = 'rgba(255,120,140,.45)';
  ctx.beginPath(); ctx.ellipse(r * 0.7, r * 0.12, r * 0.13, r * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-r * 0.05, r * 0.1, r * 0.12, r * 0.07, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2E211C'; ctx.lineWidth = Math.max(1.5, r * 0.07); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(r * 0.38, r * 0.12, r * 0.13, 0.2, Math.PI - 0.2); ctx.stroke();
  drawHat(ctx, r, look.hat);
  ctx.restore();
}

function drawHat(ctx, r, hat) {
  if (!hat) return;
  ctx.save();
  if (hat === 'goggle') {
    ctx.fillStyle = '#6E3B2C'; ctx.fillRect(-r * 0.95, -r * 0.62, r * 1.9, r * 0.16);
    for (const gx of [r * 0.05, r * 0.5]) { ctx.fillStyle = '#9AA6B2'; ctx.beginPath(); ctx.arc(gx, -r * 0.6, r * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#BFE8FF'; ctx.beginPath(); ctx.arc(gx, -r * 0.6, r * 0.13, 0, Math.PI * 2); ctx.fill(); }
  } else if (hat === 'helmet') {
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3; ctx.fillStyle = 'rgba(200,235,255,.25)';
    ctx.beginPath(); ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.ellipse(r * 0.4, -r * 0.75, r * 0.25, r * 0.1, 0.5, 0, Math.PI * 2); ctx.fill();
  } else if (hat === 'ribbon') {
    ctx.fillStyle = '#FF4A86';
    ctx.beginPath(); ctx.moveTo(r * 0.2, -r * 0.95); ctx.lineTo(-r * 0.25, -r * 1.3); ctx.lineTo(-r * 0.2, -r * 0.7); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(r * 0.2, -r * 0.95); ctx.lineTo(r * 0.65, -r * 1.3); ctx.lineTo(r * 0.6, -r * 0.7); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.2, -r * 0.95, r * 0.12, 0, Math.PI * 2); ctx.fill();
  } else if (hat === 'cap') {
    ctx.fillStyle = '#FF4A4A'; ctx.beginPath(); ctx.arc(r * 0.1, -r * 0.7, r * 0.55, Math.PI, 0); ctx.fill();
    ctx.fillRect(r * 0.1, -r * 0.75, r * 0.85, r * 0.12);
  } else if (hat === 'star') {
    star(ctx, r * 0.15, -r * 1.05, r * 0.35, '#FFD34A');
  } else if (hat === 'crown') {
    ctx.fillStyle = '#FFD34A';
    ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.82); ctx.lineTo(-r * 0.45, -r * 1.25); ctx.lineTo(-r * 0.15, -r * 1.02); ctx.lineTo(r * 0.12, -r * 1.35); ctx.lineTo(r * 0.38, -r * 1.02); ctx.lineTo(r * 0.68, -r * 1.25); ctx.lineTo(r * 0.62, -r * 0.82); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#FF4A4A'; ctx.beginPath(); ctx.arc(r * 0.12, -r * 0.95, r * 0.07, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function star(ctx, x, y, r, color) {
  ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}

export function drawParticles(ctx, ps) {
  for (const p of ps) {
    const a = p.life / p.max;
    ctx.globalAlpha = Math.min(1, a * 1.5);
    if (p.type === 'circle') { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI * 2); ctx.fill(); }
    else if (p.type === 'rect') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); }
    else if (p.type === 'ring') { ctx.strokeStyle = p.color; ctx.lineWidth = 6 * a; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke(); }
    else if (p.type === 'sprite') { ctx.globalAlpha = Math.min(1, a * 3); drawSprite(ctx, p.def, p.x, p.y, { w: p.w, t: (p.max - p.life) * BASE_DT, once: true }); }
    else if (p.type === 'text') {
      ctx.font = `900 ${p.size}px Nunito, "Noto Sans KR", sans-serif`; ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(46,33,28,.8)'; ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y);
    }
  }
  ctx.globalAlpha = 1;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
