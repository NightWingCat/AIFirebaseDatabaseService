// 스킨 뽑기 연출 — 선물 상자가 떨어져 흔들리다 등급 색으로 차오르며 펑! 등급이 높을수록 길고 화려하게
//  노말: 짧게 퐁 · 레어: 파란 빛 · 미디엄: 초록 빛줄기 · 울트라: 어두워지며 보라 번개 + 빛줄기 · 크리티컬: 화면 흔들림 · 무지개 빛 · 꽃가루 · 배너
//  화면을 탭하면 터지는 장면으로 건너뛴다. 확인을 누르면 닫히고 Promise 가 끝난다.
import { drawCocobiFit } from './engine.js';
import { sfx, impact } from './audio.js';
import { GRADES, GRADE } from './data.js';

const TIER = { normal: 0, rare: 1, medium: 2, ultra: 3, critical: 4 };
const TAU = Math.PI * 2;
const ease = (k) => 1 - (1 - k) ** 3;
const back = (k) => { const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };

// opts: { skin, kind: 'new'|'levelup'|'refund', level, refund, fx: [{icon,name,desc}], pickup }
export function playGacha(host, opts) {
  return new Promise((resolve) => {
    const g = GRADE[opts.skin.grade], tier = TIER[g.id] ?? 0;
    // 상자가 차오르며 거쳐 가는 색: 흰색 → (레어 → 미디엄 → …) → 최종 등급
    const steps = ['#FFFFFF', ...GRADES.slice(1, tier + 1).map((x) => x.color)];
    const T_DROP = 650, T_CHARGE = 650 + 420 * Math.max(1, steps.length - 1) + (tier >= 3 ? 500 : 0);
    const T_BURST = T_DROP + T_CHARGE;

    const wrap = document.createElement('div');
    wrap.className = `gx gx-t${tier}`;
    wrap.style.setProperty('--gc', g.color);
    wrap.innerHTML = `<canvas></canvas>
      <div class="gx-skip">화면을 누르면 바로 열어요</div>
      <div class="gx-info">
        ${tier >= 4 ? '<div class="gx-banner">CRITICAL!!</div>' : tier >= 3 ? '<div class="gx-banner">ULTRA!</div>' : ''}
        <span class="grade-badge gx-grade"></span>
        <h2 class="gx-name"></h2>
        <div class="gx-fx"></div>
        <p class="gx-kind"></p>
        <button class="primary gx-ok">확인</button>
      </div>`;
    host.append(wrap);
    const cv = wrap.querySelector('canvas'), ctx = cv.getContext('2d');
    const info = wrap.querySelector('.gx-info');
    const badge = wrap.querySelector('.gx-grade');
    badge.textContent = g.name; badge.style.background = g.color;
    wrap.querySelector('.gx-name').textContent = opts.skin.name;
    const fxBox = wrap.querySelector('.gx-fx');
    for (const f of opts.fx || []) { const d = document.createElement('div'); d.innerHTML = '<b></b><span></span>'; d.querySelector('b').textContent = `${f.icon} ${f.name}`; d.querySelector('span').textContent = f.desc; fxBox.append(d); }
    wrap.querySelector('.gx-kind').textContent = opts.kind === 'new' ? '✨ 새 스킨 획득!' : opts.kind === 'levelup' ? `중복! 레벨 업 → Lv.${opts.level}` : `최대 레벨 중복 — ${opts.refund}G 돌려받았어요`;

    let W = 0, H = 0, dpr = 1;
    const size = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = wrap.clientWidth; H = wrap.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    };
    size();
    window.addEventListener('resize', size);

    const t0 = performance.now();
    let skipTo = 0, burstDone = false, stepShown = 0, raf = 0, closed = false;
    const parts = [], confetti = [];
    const now = () => performance.now() - t0 + skipTo;

    // 터지기 전 탭 = 바로 터뜨리기
    wrap.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.gx-ok')) return;
      const t = now();
      if (t < T_BURST - 120) skipTo += T_BURST - 120 - t;
    });
    wrap.querySelector('.gx-ok').onclick = () => {
      if (closed) return;
      closed = true;
      wrap.classList.add('out');
      setTimeout(() => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); wrap.remove(); resolve(); }, 300);
    };

    const burst = () => {
      burstDone = true;
      const n = 26 + tier * 26;
      const pal = [g.color, '#FFFFFF', '#FFE45C', ...(tier >= 4 ? ['#FF7AD9', '#7FE3FF', '#6BE28A', '#FFB000'] : [])];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, s = 4 + Math.random() * (7 + tier * 3);
        parts.push({ x: 0, y: 0, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, r: 3 + Math.random() * (4 + tier), c: pal[i % pal.length], life: 1, star: Math.random() < 0.35 });
      }
      if (tier >= 3) {
        for (let i = 0; i < 70 + (tier - 3) * 70; i++) {
          confetti.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.6, vy: 2 + Math.random() * 3, vx: -1 + Math.random() * 2, a: Math.random() * TAU, va: -0.2 + Math.random() * 0.4,
            w: 6 + Math.random() * 6, h: 10 + Math.random() * 8, c: pal[i % pal.length] });
        }
      }
      // 소리: 세기에 맞춰
      impact(0.35 + tier * 0.16, { xl: tier >= 4 });
      sfx('gacha_get', { vol: 0.9 });
      if (tier >= 1) setTimeout(() => sfx('star', { vol: 0.8, rate: 1.1 + tier * 0.08 }), 120);
      if (tier >= 2) setTimeout(() => sfx('firework', { vol: 0.7 + tier * 0.05 }), 220);
      if (tier >= 3) setTimeout(() => sfx('clear', { vol: 0.8 }), 420);
      if (tier >= 4) { setTimeout(() => sfx('firework', { vol: 0.9, rate: 1.15 }), 700); setTimeout(() => sfx('upgrade', { vol: 0.8 }), 950); }
      wrap.classList.add('burst');
      setTimeout(() => info.classList.add('show'), 380 + tier * 120);
    };

    // 선물 상자 (색 = 지금까지 차오른 등급 색)
    const drawBox = (x, y, s, col, lid, glow) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
      if (glow > 0) {
        const gr = ctx.createRadialGradient(0, 0, 10, 0, 0, 150);
        gr.addColorStop(0, col + 'CC'); gr.addColorStop(1, col + '00');
        ctx.globalAlpha = glow; ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 150, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      }
      // 몸통
      ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#2E211C'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.roundRect(-58, -30, 116, 84, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-56, -28, 112, 80, 12); ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = '#FFE45C'; ctx.fillRect(-11, -30, 22, 84); ctx.strokeRect(-11, -30, 22, 84);
      // 뚜껑 (lid: 0 닫힘 → 1 날아감)
      ctx.save(); ctx.translate(0, -34 - lid * 120); ctx.rotate(-lid * 0.9);
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.roundRect(-66, -18, 132, 26, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-64, -16, 128, 22, 9); ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = '#FFE45C'; ctx.fillRect(-12, -18, 24, 26); ctx.strokeRect(-12, -18, 24, 26);
      // 리본
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 20, -26, 20, 11, sx * 0.5, 0, TAU); ctx.fillStyle = '#FFE45C'; ctx.fill(); ctx.stroke(); }
      ctx.restore();
      ctx.restore();
    };
    const drawRays = (x, y, t, col, n, alpha, R) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(t / 2600);
      for (let i = 0; i < n; i++) {
        ctx.rotate(TAU / n);
        const gr = ctx.createLinearGradient(0, 0, R, 0);
        gr.addColorStop(0, col); gr.addColorStop(1, col + '00');
        ctx.globalAlpha = alpha * (i % 2 ? 0.6 : 1); ctx.fillStyle = gr;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, -R * 0.09); ctx.lineTo(R, R * 0.09); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    };
    const star5 = (x, y, r) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
    };

    const frame = () => {
      const t = now();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H * 0.42;
      // 울트라 이상: 충전하는 동안 화면이 점점 어두워진다
      const dark = tier >= 3 ? Math.min(1, Math.max(0, (t - T_DROP) / T_CHARGE)) * 0.55 : 0;
      ctx.fillStyle = `rgba(6, 3, 20, ${0.55 + dark})`; ctx.fillRect(0, 0, W, H);

      // 흔들림 (크리티컬은 터질 때 화면 전체)
      let shx = 0, shy = 0;
      const sinceB = t - T_BURST;
      if (tier >= 4 && sinceB > 0 && sinceB < 700) { const k = 1 - sinceB / 700; shx = (Math.random() - 0.5) * 26 * k; shy = (Math.random() - 0.5) * 26 * k; }
      ctx.translate(shx, shy);

      if (t < T_BURST) {
        // 1) 떨어지기  2) 충전 — 색이 단계마다 바뀌고 점점 세게 흔들린다
        const kd = Math.min(1, t / T_DROP);
        const y = -120 + (cy + 30 + 120) * back(kd);
        const kc = Math.max(0, (t - T_DROP) / T_CHARGE);
        const si = Math.min(steps.length - 1, Math.floor(kc * steps.length));
        if (si > stepShown) { stepShown = si; sfx('star', { vol: 0.5 + si * 0.08, rate: 0.9 + si * 0.18 }); sfx('pop', { vol: 0.5 }); }
        if (t > T_DROP && !frame.rolled) { frame.rolled = true; sfx('land', { vol: 0.8 }); }
        const col = steps[si];
        const shake = kc > 0 ? (2 + kc * (6 + tier * 3)) : 0;
        const ang = Math.sin(t / 38) * 0.06 * kc * (1 + tier * 0.3);
        if (tier >= 2 && kc > 0.3) drawRays(cx, cy + 30, t, col, 12, (kc - 0.3) * 0.8, Math.max(W, H) * 0.7);
        // 울트라 이상: 상자 주변 번개
        if (tier >= 3 && kc > 0.45 && Math.random() < 0.18 + kc * 0.3) {
          ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.shadowColor = col; ctx.shadowBlur = 16; ctx.beginPath();
          let lx = cx + (Math.random() - 0.5) * 60, ly = cy + 30; ctx.moveTo(lx, ly);
          const a = Math.random() * TAU;
          for (let i = 0; i < 6; i++) { lx += Math.cos(a) * 26 + (Math.random() - 0.5) * 30; ly += Math.sin(a) * 26 + (Math.random() - 0.5) * 30; ctx.lineTo(lx, ly); }
          ctx.stroke(); ctx.restore();
        }
        ctx.save(); ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake * 0.6); ctx.rotate(ang);
        drawBox(cx, y, 1 + kc * 0.12 + Math.sin(t / 90) * 0.02 * kc, col, 0, 0.3 + kc * 0.9);
        ctx.restore();
      } else {
        if (!burstDone) burst();
        // 3) 펑! — 섬광 · 충격 고리 · 빛줄기 · 캐릭터 등장
        const kb = Math.min(1, sinceB / 1000);
        const R = Math.max(W, H), bcy = cy - (cy - H * 0.3) * ease(Math.min(1, sinceB / 700)); // 빛줄기도 캐릭터를 따라 올라간다
        drawRays(cx, bcy, t, g.color, tier >= 4 ? 20 : 14, (tier >= 1 ? 0.55 : 0.25) + tier * 0.08, R * (0.55 + 0.25 * ease(kb)));
        if (tier >= 4) drawRays(cx, bcy, -t * 1.6, '#FFE45C', 10, 0.35, R * 0.6);
        // 충격 고리
        if (sinceB < 700) {
          const k = sinceB / 700;
          ctx.strokeStyle = g.color; ctx.globalAlpha = 1 - k; ctx.lineWidth = 18 * (1 - k) + 2;
          ctx.beginPath(); ctx.arc(cx, cy, 40 + k * R * 0.5, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
        }
        // 뚜껑이 날아가는 상자 (금방 사라짐)
        if (sinceB < 500) { ctx.globalAlpha = 1 - sinceB / 500; drawBox(cx, cy + 60 + sinceB * 0.2, 1.1, g.color, ease(sinceB / 500), 0.6); ctx.globalAlpha = 1; }
        // 캐릭터: 튀어 오르며 커진다
        const kc = Math.min(1, Math.max(0, (sinceB - 80) / 650));
        if (kc > 0) {
          // 상자 자리에서 위로 튀어 오른다 (아래쪽 이름 · 버튼과 겹치지 않게 화면 위쪽 1/3)
          const cyc = cy - (cy - H * 0.3) * ease(kc);
          const s = back(kc), ch = Math.min(H * 0.34, 300) * s, cw = ch * 1.15;
          const gr = ctx.createRadialGradient(cx, cyc, 10, cx, cyc, ch * 0.75);
          gr.addColorStop(0, '#FFFFFFAA'); gr.addColorStop(1, '#FFFFFF00');
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, cyc, ch * 0.75, 0, TAU); ctx.fill();
          ctx.save(); ctx.translate(cx - cw / 2, cyc - ch / 2 + Math.sin(t / 420) * 5);
          drawCocobiFit(ctx, opts.skin, cw, ch, { pose: 'happy', time: t });
          ctx.restore();
        }
        // 파티클
        for (const p of parts) {
          if (p.life <= 0) continue;
          p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.vx *= 0.985; p.life -= 0.012;
          ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c;
          if (p.star) star5(cx + p.x, cy + p.y, p.r * 1.6); else { ctx.beginPath(); ctx.arc(cx + p.x, cy + p.y, p.r, 0, TAU); ctx.fill(); }
        }
        ctx.globalAlpha = 1;
        for (const c of confetti) {
          c.y += c.vy; c.x += c.vx + Math.sin(c.y / 40); c.a += c.va;
          if (c.y > H + 20) { c.y = -20; c.x = Math.random() * W; }
          ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a); ctx.fillStyle = c.c; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h * Math.abs(Math.cos(c.a * 2))); ctx.restore();
        }
        // 섬광
        if (sinceB < 380) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = `rgba(255, 255, 255, ${(1 - sinceB / 380) * (0.6 + tier * 0.1)})`; ctx.fillRect(0, 0, W, H); }
      }
      raf = requestAnimationFrame(frame);
    };
    sfx('gacha_roll', { vol: 0.8 });
    raf = requestAnimationFrame(frame);
  });
}
