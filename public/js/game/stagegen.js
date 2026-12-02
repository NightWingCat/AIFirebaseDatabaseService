// 시드 기반 절차적 스테이지 생성 — 우주 새총
//  코코비 행성(왼쪽 아래 발사대)에서 멀리 떠 있는 침공군 행성을 향해 쏜다.
//  가는 길 공중에는 부스터 · 커지기 · 자석 · 폭탄 · 별 · 운석이 흩어져 있다.
//  결과는 순수 데이터 — engine.js 가 셀/아이템 상태로 만든다.
import { mulberry32, hash32 } from './rng.js';
import { MATERIALS, ALIENS } from './data.js';
import { stageParams } from './difficulty.js';

// 좌표계: 발사대(새총 받침) 바닥이 (0, 0), 위쪽이 -y. 카메라가 따라다니므로 월드 크기는 스테이지마다 다르다
export const WORLD = { viewH: 900, homeR: 2600, slingH: 150 };

// 챕터별 행성 표면 (assets/kigle/space/<tex>.png 띠 이미지)
const PLANET_TEX = ['mars', 'neptune', 'mercury', 'jupiter', 'saturn', 'uranus', 'venus', 'earth'];
export const planetTexOf = (chapter) => PLANET_TEX[(chapter - 1) % PLANET_TEX.length];

// 지층 재질별 체력 배율 (MATERIALS.hp 기준 60 = 1)
const matHp = (m) => MATERIALS[m].hp / 60;

export function generateStage(seed, s, D) {
  const P = stageParams(s, D);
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
  // 바깥 → 안쪽 지층. 바깥 링은 표면(행성 텍스처), 안쪽일수록 단단한 재질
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
  planet.coreHp = Math.round(380 * P.blockHp * (P.boss ? 1.8 : 1)); // 지층과 같은 성장 곡선 (보스 배율은 대장 외계인에게만)

  // ── 수비대: 표면에 선 외계인 + 궤도를 도는 UFO (+ 보스 스테이지엔 대장) ──
  const defenders = [];
  const ufos = [];
  const used = [];
  const freeAngle = () => {
    for (let t = 0; t < 30; t++) {
      // 발사대 쪽(왼쪽 반구)에 많이, 뒤쪽에도 조금
      const a = rng.chance(0.75) ? rng.range(Math.PI * 0.55, Math.PI * 1.45) : rng.range(-Math.PI, Math.PI);
      if (used.every((u) => Math.abs(Math.atan2(Math.sin(a - u), Math.cos(a - u))) > 0.22)) { used.push(a); return a; }
    }
    return rng.range(-Math.PI, Math.PI);
  };
  if (P.boss) { const a = -Math.PI / 2 - 0.35; used.push(a); defenders.push({ kind: 'boss', ang: a, hp: Math.round(ALIENS.boss.hp * P.enemyHp) }); }
  let nUfo = P.chapter >= 2 || s >= 3 ? Math.min(5, 1 + Math.floor(P.aliens / 4)) : 0;
  const nGround = Math.max(1, P.aliens - nUfo - (P.boss ? 1 : 0));
  for (let i = 0; i < nGround; i++) {
    const kind = P.chapter >= 3 && rng.chance(0.4) ? 'robot' : 'slime';
    defenders.push({ kind, ang: freeAngle(), hp: Math.round(ALIENS[kind].hp * P.enemyHp) });
  }
  for (let i = 0; i < nUfo; i++) {
    ufos.push({ kind: 'drone', orbit: R + rng.range(110, 230), phase: rng.range(0, Math.PI * 2), speed: rng.range(0.25, 0.5) * (rng.chance(0.5) ? 1 : -1), hp: Math.round(ALIENS.drone.hp * P.enemyHp) });
  }

  // ── 하늘길 아이템 ──
  // 발사대 → 행성 중심을 잇는 선 주변(멀어질수록 넓게)에 무리를 흩뿌린다
  const sling = { x: 0, y: -WORLD.slingH };
  const items = [];
  const meteors = [];
  const x0 = 520, x1 = planet.x - R - 260;
  const lineY = (x) => sling.y + (planet.y - sling.y) * ((x - sling.x) / (planet.x - sling.x));
  const spread = (x) => 120 + 0.16 * x;
  const at = (x) => ({ x, y: lineY(x) + rng.range(-1, 1) * spread(x) - x * 0.05 });
  const put = (type, p) => items.push({ type, x: Math.round(p.x), y: Math.round(p.y) });
  // 꼭 나오는 것: 부스터 2 · 커지기 1 · 자석 1 (+ 챕터 2부터 폭탄 1)
  const must = ['boost', 'boost', 'grow', 'magnet', ...(P.chapter >= 2 || s >= 4 ? ['bomb'] : [])];
  for (const t of must) put(t, at(rng.range(x0 + 200, x1 - 150)));
  // 나머지는 구간마다 무리 (별 호 / 단일 파워업 / 운석)
  for (let x = x0; x < x1; x += rng.range(260, 420)) {
    const roll = rng();
    const c = at(x);
    if (roll < 0.58) {
      // 별 호: 5~8개가 살짝 휜 줄로
      const k = rng.int(5, 8), dy = rng.range(-1, 1) * 18, bend = rng.range(-40, 40);
      for (let i = 0; i < k; i++) { const u = i / (k - 1); put('star', { x: c.x + i * 52, y: c.y + i * dy - Math.sin(u * Math.PI) * bend }); }
    } else if (roll < 0.7) put('boost', c);
    else if (roll < 0.8) put('grow', c);
    else if (roll < 0.86) put('magnet', c);
    else if (P.chapter >= 2 && roll < 0.9) put('bomb', c);
    else if (s >= 2) {
      // 운석 무리: 부딪히면 부서지며 점수 (살짝 느려짐)
      const k = rng.int(2, 4);
      for (let i = 0; i < k; i++) meteors.push({ x: Math.round(c.x + rng.range(-90, 90)), y: Math.round(c.y + rng.range(-120, 120)), size: rng.pick(['s', 's', 'm', 'l']), spin: rng.range(-0.6, 0.6) });
    }
  }
  // 자석이 빨아들일 거리가 있도록, 자석 근처엔 별을 더
  for (const it of items.filter((i) => i.type === 'magnet')) {
    for (let i = 0; i < 6; i++) { const a = rng.range(0, Math.PI * 2), d = rng.range(140, 300); put('star', { x: it.x + 200 + Math.cos(a) * d, y: it.y + Math.sin(a) * d }); }
  }

  return {
    seed, stage: s, params: P, lane, sling, planet, defenders, ufos, items, meteors,
    home: { cx: -260, cy: WORLD.homeR - 6, r: WORLD.homeR },
  };
}
