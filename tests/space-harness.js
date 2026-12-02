// 우주 새총 수동 구동 도우미 (tests/service.html 콘솔에서 import) — 미리보기 창이 숨어 rAF 가 멈출 때 직접 틱을 돌린다
import { generateStage } from '../public/js/game/stagegen.js';
import { DEFAULT_DIFFICULTY } from '../public/js/game/difficulty.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function boot() {
  localStorage.setItem('cocobi.sfx', '0'); localStorage.setItem('cocobi.bgm', '0');
  for (let i = 0; i < 40 && !window.__game; i++) await sleep(100);
  [...document.querySelectorAll('button')].find((b) => b.textContent.includes('1스테이지부터'))?.click();
  await sleep(600);
  [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '출격!')?.click();
  await sleep(300);
  const g = window.__game;
  g.running = false;
  const origEnd = g.hooks.onStageEnd;
  g.hooks.onStageEnd = () => {};
  const T = {
    g,
    restoreHooks() { g.hooks.onStageEnd = origEnd; },
    gen: (s, seed) => generateStage(seed, s, DEFAULT_DIFFICULTY),
    start(st, charId = 'lobi', shots = 4) {
      g.start(st, { ...g.loadout, shots, charId });
      g.running = false;
      g.hooks.onStageEnd = () => {};
      for (let i = 0; i < 200 && (g.state !== 'aiming' || g.loading()); i++) g._tick();
    },
    run(n) { for (let i = 0; i < n; i++) g._tick(); g._render(); return { state: g.state, core: g.planet.core.hp | 0, broken: g.planet.broken }; },
    // 미리보기 궤적이 score(preview) 를 가장 작게 만드는 당김
    aimBy(score) {
      let best = null;
      for (let f = 0.5; f <= 1.0; f += 0.02) for (let a = 10; a <= 75; a += 1) {
        const ang = (a * Math.PI) / 180;
        g.pull = { x: -Math.cos(ang) * 150 * f, y: Math.sin(ang) * 150 * f };
        g._updatePreview();
        const P = g._preview;
        if (!P?.hit) continue;
        const s = score(P);
        if (!best || s < best.s) best = { s, pull: { ...g.pull } };
      }
      g.pull = null; g._preview = null;
      return best;
    },
    nearItem(type) {
      const its = g.items.filter((i) => i.alive && i.type === type);
      return (P) => { let md = 1e9; for (let i = 0; i < P.pts.length; i += 2) for (const b of its) md = Math.min(md, Math.hypot(P.pts[i] - b.x, P.pts[i + 1] - b.y)); return md; };
    },
  };
  window.T = T;
  return T;
}
