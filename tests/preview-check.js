// 궤적 미리보기 ↔ 실제 비행 일치 검사 (tests/service.html 콘솔에서)
//   const C = await import('/tests/preview-check.js'); await C.check(T)
//   예측(맞음/막힘/빗나감)과 실제 결과가 다른 조준을 스테이지별로 센다
export async function check(T, { chars = ['lobi'], list = [[5, 3], [6, 11], [8, 7], [9, 2], [12, 5], [14, 9], [17, 4], [22, 8]], onlyBounce = true } = {}) {
  const g = T.g, out = [];
  for (const ch of chars) for (const [s, seed] of list) {
    let tot = 0, bad = 0;
    const ex = [], st0 = T.gen(s, seed);
    for (let f = 0.6; f <= 1.0; f += 0.05) for (let a = 0; a <= 80; a += 2) {
      T.start(structuredClone(st0), ch, 4); // 매번 새 사본 — 지난 발사의 흔적이 남지 않게
      const ang = (a * Math.PI) / 180;
      g.pull = { x: -Math.cos(ang) * 150 * f, y: Math.sin(ang) * 150 * f };
      g._updatePreview();
      const P = g._preview;
      if (!P || (onlyBounce && !P.bounces.length)) continue;
      const pred = P.hit || P.skill?.paths?.some((q) => q.hit) || P.bats?.paths?.some((q) => q.hit) || (P.skill?.id === 'papa') ? 'hit' : P.blockAt ? 'blocked' : 'miss';
      let real = 'miss';
      const oh = g._planetHit.bind(g), ow = g._hitWall.bind(g);
      g._planetHit = (...x) => { real = 'hit'; return oh(...x); };
      g._hitWall = (p, c) => { ow(p, c); if (p.dead && real === 'miss' && !p.child) real = 'blocked'; };
      const pull = { ...g.pull };
      g.pull = null;
      g._launch(pull.x, pull.y);
      for (let i = 0; i < 900 && g.state === 'flying'; i++) g._tick();
      delete g._planetHit; delete g._hitWall;
      tot++;
      if (pred !== real) { bad++; if (ex.length < 3) ex.push(`${f.toFixed(2)}/${a} ${pred}->${real} b${P.bounces.length}`); }
    }
    out.push(`${ch} ${s} ${st0.mission}: ${bad}/${tot} ${ex.join(' | ')}`);
    await new Promise((r) => setTimeout(r, 0));
  }
  return out.join('\n');
}

// 한 조준을 자세히: 미리보기 점과 실제 위치가 처음 어긋난 스텝 + 그 사이 사건들
export function trace(T, s, seed, f, a, ch = 'lobi') {
  const g = T.g, st = T.gen(s, seed);
  T.start(st, ch, 4);
  const ang = (a * Math.PI) / 180;
  g.pull = { x: -Math.cos(ang) * 150 * f, y: Math.sin(ang) * 150 * f };
  g._updatePreview();
  const P = g._preview, pull = { ...g.pull };
  g.pull = null;
  g._launch(pull.x, pull.y);
  const p = g.projectiles[0], tr = [], ev = [];
  const wrap = (k, tag) => { const o = g[k].bind(g); g[k] = (...x) => { ev.push(`${tag(...x)}@${tr.length}`); return o(...x); }; };
  const ou = g._updateProjectiles.bind(g);
  g._updateProjectiles = () => { ou(); tr.push([p.x, p.y]); };
  wrap('_hitWall', (pp, c) => c.w.type);
  wrap('_pickItem', (pp, it) => it.type);
  wrap('_damageEnemy', () => 'enemy');
  wrap('useSkill', () => 'skill');
  for (let i = 0; i < 900 && g.state === 'flying'; i++) g._tick();
  for (const k of ['_updateProjectiles', '_hitWall', '_pickItem', '_damageEnemy', 'useSkill']) delete g[k];
  let first = null;
  for (let k = 0; k < P.pts.length / 2 - 1; k++) {
    const r = tr[3 * (k + 1) - 1];
    if (!r) break;
    if (Math.hypot(P.pts[2 * k] - r[0], P.pts[2 * k + 1] - r[1]) > 1) { first = [(k + 1) * 3, P.pts[2 * k] | 0, P.pts[2 * k + 1] | 0, r[0] | 0, r[1] | 0]; break; }
  }
  return { first, ev: ev.filter((e) => !e.startsWith('star')).slice(0, 25), bounces: P.bounces.map((b) => [b.i * 3, b.w, !!b.bubble]), skill: P.skill?.id };
}
