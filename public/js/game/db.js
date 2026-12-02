// Firestore 읽기/쓰기 — docs/DESIGN.md §2 데이터 계약
import { db, auth } from '../auth.js';
import {
  doc, getDoc, getDocs, setDoc, collection, query, orderBy, limit, onSnapshot,
  writeBatch, serverTimestamp, Timestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { mergeDifficulty } from './difficulty.js';
import {
  SKINS, SKIN, GRADES, GRADE, DEFAULT_EQUIPPED, CHARACTERS, GACHA_COST, DUP_REFUND, MAX_SKIN_LEVEL, enhanceCost, ACHIEVEMENTS,
} from './data.js';

const EMPTY_STATS = { bestStage: 0, bestScore: 0, totalKills: 0, totalRuns: 0, totalScore: 0 };

export const kstDate = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');

// ── 난이도 설정 (실시간) ─────────────────────────────
export function watchDifficulty(cb) {
  return onSnapshot(doc(db, 'config', 'difficulty'),
    (snap) => cb(mergeDifficulty(snap.exists() ? snap.data() : null), snap.exists() ? snap.data() : null),
    (err) => { console.warn('[db] 난이도 설정 읽기 실패 — 기본값 사용', err.code); cb(mergeDifficulty(null), null); });
}

// ── 플레이어 ─────────────────────────────────────
// 반환: { uid, name, gold, equipped, stats, skins: {skinId: {level}}, achievements: Set }
export async function loadPlayer() {
  const u = auth.currentUser;
  const ref = doc(db, 'players', u.uid);
  const snap = await getDoc(ref);
  const name = (u.displayName || u.email?.split('@')[0] || '수호대원').slice(0, 30);
  let data;
  if (!snap.exists()) {
    data = { uid: u.uid, name, gold: 0, equipped: { ...DEFAULT_EQUIPPED }, stats: { ...EMPTY_STATS }, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
    await setDoc(ref, data);
  } else data = snap.data();

  const [skinSnap, achSnap] = await Promise.all([
    getDocs(collection(db, 'players', u.uid, 'skins')),
    getDocs(collection(db, 'players', u.uid, 'achievements')),
  ]);
  const skins = {};
  skinSnap.forEach((d) => { skins[d.id] = { level: d.data().level || 1 }; });
  // 노말 스킨은 기본 지급
  const missing = CHARACTERS.map((c) => `${c.id}_normal`).filter((id) => !skins[id]);
  if (missing.length) {
    const b = writeBatch(db);
    for (const id of missing) { b.set(doc(db, 'players', u.uid, 'skins', id), skinDoc(id, 1)); skins[id] = { level: 1 }; }
    await b.commit();
  }
  const achievements = new Set();
  achSnap.forEach((d) => achievements.add(d.id));
  return {
    uid: u.uid, name: data.name || name, gold: data.gold || 0,
    equipped: { ...DEFAULT_EQUIPPED, ...(data.equipped || {}) }, stats: { ...EMPTY_STATS, ...(data.stats || {}) },
    skins, achievements,
  };
}

const skinDoc = (skinId, level) => ({ skinId, charId: SKIN[skinId].charId, grade: SKIN[skinId].grade, level, obtainedAt: serverTimestamp() });

export const skinCount = (pl) => Object.keys(pl.skins).length;

function rankingDoc(pl) {
  return {
    uid: pl.uid, name: pl.name, bestStage: pl.stats.bestStage, bestScore: pl.stats.bestScore, totalKills: pl.stats.totalKills,
    skinCount: skinCount(pl), skinRate: Math.round((skinCount(pl) / SKINS.length) * 1000) / 1000, updatedAt: serverTimestamp(),
  };
}

function playerDoc(pl) {
  return { uid: pl.uid, name: pl.name, gold: pl.gold, equipped: pl.equipped, stats: pl.stats, updatedAt: serverTimestamp() };
}

// ── 런 정산 ─────────────────────────────────────
// run: { seed, stageReached, score, kills, goldEarned, cards, result, startedAt(ms), bossKills, bestMultiKill, lastShotClears }
// 반환: 새로 얻은 업적 id 목록
export async function settleRun(pl, run) {
  const prevBestStage = pl.stats.bestStage;
  const s = pl.stats;
  s.bestStage = Math.max(s.bestStage, run.stageReached);
  s.bestScore = Math.max(s.bestScore, run.score);
  s.totalKills += run.kills;
  s.totalRuns += 1;
  s.totalScore += run.score;
  pl.gold += run.goldEarned;

  const newAch = ACHIEVEMENTS.filter((a) => !pl.achievements.has(a.id) && a.check({
    run, stats: s, skinCount: skinCount(pl), hasCritical: Object.keys(pl.skins).some((id) => SKIN[id]?.grade === 'critical'),
  })).map((a) => a.id);

  const b = writeBatch(db);
  const runRef = doc(collection(db, 'runs'));
  b.set(runRef, {
    uid: pl.uid, name: pl.name, seed: run.seed, startedAt: Timestamp.fromMillis(run.startedAt), endedAt: serverTimestamp(),
    stageReached: run.stageReached, score: run.score, kills: run.kills, goldEarned: run.goldEarned, cards: run.cards,
    result: run.result, prevBestStage,
  });
  b.set(doc(db, 'players', pl.uid), playerDoc(pl), { merge: true });
  b.set(doc(db, 'rankings', pl.uid), rankingDoc(pl));
  for (const id of newAch) { b.set(doc(db, 'players', pl.uid, 'achievements', id), { achId: id, at: serverTimestamp() }); pl.achievements.add(id); }

  // 오늘의 점수 (KST) — 더 높을 때만
  const dRef = doc(db, 'daily', kstDate(), 'scores', pl.uid);
  const dSnap = await getDoc(dRef);
  if (!dSnap.exists() || (dSnap.data().score || 0) < run.score) {
    b.set(dRef, { uid: pl.uid, name: pl.name, score: run.score, stage: run.stageReached, at: serverTimestamp() });
  }
  await b.commit();
  return { newAch, runId: runRef.id, prevBestStage };
}

// ── 스킨: 뽑기 · 구매 · 강화 · 장착 ─────────────────────
async function commitSkin(pl, skinId) {
  const b = writeBatch(db);
  b.set(doc(db, 'players', pl.uid), playerDoc(pl), { merge: true });
  if (skinId) b.set(doc(db, 'players', pl.uid, 'skins', skinId), skinDoc(skinId, pl.skins[skinId].level));
  b.set(doc(db, 'rankings', pl.uid), rankingDoc(pl));
  await b.commit();
}

function rollGrade() {
  let r = Math.random();
  for (const g of GRADES) { r -= g.rate; if (r <= 0) return g.id; }
  return 'normal';
}

// 반환: { skinId, kind: 'new' | 'levelup' | 'refund', level }
export async function gacha(pl) {
  if (pl.gold < GACHA_COST) throw new Error('골드가 부족해요');
  const grade = rollGrade();
  const ch = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
  const skinId = `${ch.id}_${grade}`;
  const backup = structuredClone({ gold: pl.gold, skin: pl.skins[skinId] });
  pl.gold -= GACHA_COST;
  let kind;
  if (!pl.skins[skinId]) { pl.skins[skinId] = { level: 1 }; kind = 'new'; }
  else if (pl.skins[skinId].level < MAX_SKIN_LEVEL) { pl.skins[skinId].level++; kind = 'levelup'; }
  else { pl.gold += DUP_REFUND; kind = 'refund'; }
  try { await commitSkin(pl, kind === 'refund' ? null : skinId); }
  catch (e) { pl.gold = backup.gold; if (backup.skin) pl.skins[skinId] = backup.skin; else delete pl.skins[skinId]; throw e; }
  return { skinId, kind, level: pl.skins[skinId]?.level || MAX_SKIN_LEVEL };
}

export async function buySkin(pl, skinId) {
  const price = GRADE[SKIN[skinId].grade].price;
  if (pl.skins[skinId]) throw new Error('이미 가진 스킨이에요');
  if (pl.gold < price) throw new Error('골드가 부족해요');
  pl.gold -= price; pl.skins[skinId] = { level: 1 };
  try { await commitSkin(pl, skinId); } catch (e) { pl.gold += price; delete pl.skins[skinId]; throw e; }
}

export async function enhanceSkin(pl, skinId) {
  const s = pl.skins[skinId];
  if (!s) throw new Error('없는 스킨이에요');
  if (s.level >= MAX_SKIN_LEVEL) throw new Error('최대 레벨이에요');
  const cost = enhanceCost(SKIN[skinId], s.level);
  if (pl.gold < cost) throw new Error('골드가 부족해요');
  pl.gold -= cost; s.level++;
  try { await commitSkin(pl, skinId); } catch (e) { pl.gold += cost; s.level--; throw e; }
}

export async function equipSkin(pl, skinId) {
  if (!pl.skins[skinId]) throw new Error('없는 스킨이에요');
  const ch = SKIN[skinId].charId, prev = pl.equipped[ch];
  pl.equipped[ch] = skinId;
  try { await setDoc(doc(db, 'players', pl.uid), playerDoc(pl), { merge: true }); } catch (e) { pl.equipped[ch] = prev; throw e; }
}

// ── 랭킹 ─────────────────────────────────────────
export async function fetchRankings(field) {
  const snap = await getDocs(query(collection(db, 'rankings'), orderBy(field, 'desc'), limit(20)));
  return snap.docs.map((d) => d.data());
}
export async function fetchDaily() {
  const snap = await getDocs(query(collection(db, 'daily', kstDate(), 'scores'), orderBy('score', 'desc'), limit(20)));
  return snap.docs.map((d) => d.data());
}

// ── Slack ────────────────────────────────────────
export async function createSlackLinkCode(pl) {
  for (let i = 0; i < 5; i++) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    try {
      await setDoc(doc(db, 'slackLinkCodes', code), { uid: pl.uid, name: pl.name, expiresAt: Timestamp.fromMillis(Date.now() + 10 * 60e3) });
      return code;
    } catch (e) { if (i === 4) throw e; } // 이미 쓰인 코드면 다시
  }
}

// 성공하면 true, Slack 서버가 아직 없으면 false (호출 측에서 문구 복사로 대체)
export async function shareToSlack(payload) {
  try {
    const token = await auth.currentUser.getIdToken();
    const r = await fetch('/api/slack/share', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
    if (r.status === 429) throw new Error('잠시 후 다시 공유해 주세요');
    return r.ok && (r.headers.get('content-type') || '').includes('json');
  } catch (e) {
    if (e.message.includes('잠시')) throw e;
    return false;
  }
}
