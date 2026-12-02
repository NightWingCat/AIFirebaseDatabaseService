// 난이도 곡선 — 게임과 관리자 페이지가 같은 공식을 쓴다 (docs/DESIGN.md §4)
// 계수는 Firestore config/difficulty 에서 오며, 없으면 아래 기본값을 쓴다.

export const DEFAULT_DIFFICULTY = {
  chapterLength: 10,
  chapterWeights: [1.0, 1.15, 1.32, 1.52, 1.75],
  chapterGrowth: 0.15,
  sawtooth: 0.25,
  enemyHp: { base: 1.0, linear: 0.06, power: 0.012, exp: 1.6 },
  blockHp: { base: 1.0, linear: 0.05, power: 0.010, exp: 1.5 },
  alienCount: { base: 2, perStage: 0.35, max: 14 },
  density: { base: 2, perStage: 0.18, max: 7 },
  gold: { base: 40, linear: 0.08 },
  shots: { base: 4 },
  boss: { hpMult: 2.5, goldMult: 3, escorts: 2 },
  materials: { ice: 4, iron: 11, alloy: 21 },
  overrides: {},
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
// DB 값과 기본값을 깊게 합친다 (DB 에 빠진 키는 기본값)
export function mergeDifficulty(db) {
  const out = structuredClone(DEFAULT_DIFFICULTY);
  if (!isObj(db)) return out;
  for (const [k, v] of Object.entries(db)) {
    if (!(k in out)) continue;
    if (isObj(out[k]) && isObj(v) && k !== 'overrides') out[k] = { ...out[k], ...v };
    else out[k] = v;
  }
  if (!Array.isArray(out.chapterWeights) || !out.chapterWeights.length) out.chapterWeights = [1];
  if (!isObj(out.overrides)) out.overrides = {};
  return out;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function chapterOf(s, D) { return Math.ceil(s / Math.max(1, D.chapterLength)); }
export function isBoss(s, D) { return s % Math.max(1, D.chapterLength) === 0; }

export function chapterWeight(c, D) {
  const w = D.chapterWeights;
  if (c <= w.length) return Number(w[c - 1]) || 1;
  return (Number(w[w.length - 1]) || 1) * Math.pow(1 + Number(D.chapterGrowth || 0), c - w.length);
}

function grow(k, s) {
  const x = s - 1;
  return k.base * (1 + k.linear * x + k.power * Math.pow(x, k.exp));
}

// 스테이지 s 의 난이도 파라미터
export function stageParams(s, D) {
  const L = Math.max(1, D.chapterLength);
  const c = chapterOf(s, D);
  const p = L > 1 ? ((s - 1) % L) / (L - 1) : 0;
  const boss = isBoss(s, D);
  const W = chapterWeight(c, D);
  const wave = 1 + D.sawtooth * (p - 0.5);

  const r = {
    stage: s, chapter: c, boss, weight: W, wave,
    enemyHp: grow(D.enemyHp, s) * W * wave * (boss ? D.boss.hpMult : 1),
    blockHp: grow(D.blockHp, s) * W * wave,
    aliens: clamp(Math.round((D.alienCount.base + D.alienCount.perStage * (s - 1)) * Math.sqrt(W)), 1, D.alienCount.max) + (boss ? D.boss.escorts : 0),
    structures: clamp(Math.round(D.density.base + D.density.perStage * (s - 1)), 1, D.density.max),
    gold: Math.round(D.gold.base * (1 + D.gold.linear * (s - 1)) * (boss ? D.boss.goldMult : 1)),
    shots: D.shots.base,
    materials: ['wood', ...(s >= D.materials.ice ? ['ice'] : []), ...(s >= D.materials.iron ? ['iron'] : []), ...(s >= D.materials.alloy ? ['alloy'] : [])],
    overridden: false,
  };
  const o = D.overrides?.[String(s)];
  if (isObj(o)) {
    for (const k of ['enemyHp', 'blockHp', 'aliens', 'structures', 'gold', 'shots']) {
      if (o[k] !== undefined && o[k] !== null && o[k] !== '' && Number.isFinite(Number(o[k]))) { r[k] = Number(o[k]); r.overridden = true; }
    }
  }
  r.aliens = Math.max(1, Math.round(r.aliens));
  r.structures = Math.max(1, Math.round(r.structures));
  r.shots = Math.max(1, Math.round(r.shots));
  return r;
}
