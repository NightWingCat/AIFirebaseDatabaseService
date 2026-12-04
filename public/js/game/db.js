// Firestore 읽기/쓰기 — docs/DESIGN.md §2 데이터 계약
import { db, auth } from '../auth.js';
import {
  doc, getDoc, getDocs, setDoc, collection, query, orderBy, limit, onSnapshot,
  writeBatch, serverTimestamp, Timestamp, deleteDoc, where, getCountFromServer,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { mergeDifficulty } from './difficulty.js';
import {
  SKINS, SKIN, GRADES, GRADE, DEFAULT_EQUIPPED, CHARACTERS, GACHA_COST, DUP_REFUND, MAX_SKIN_LEVEL, enhanceCost, ACHIEVEMENTS, PICKUP_RATES, pickupChar, normUlt,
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
  // 처음 온 유저: 닉네임을 정한 뒤(createPlayer) 플레이어 문서를 만든다
  if (!snap.exists()) return { needsNick: true, uid: u.uid, suggest: name };
  const data = snap.data();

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

// ── 닉네임 (중복 불가) ───────────────────────────────
// nicknames/{소문자 닉네임} = { uid, name } — 먼저 만든 사람이 임자 (규칙: 이미 있으면 못 만듦)
// 예전부터 플레이한 유저의 이름은 관리자 스크립트로 미리 등록해 두었다 (이름 그대로 유지)
export const NICK_RE = /^[0-9A-Za-z가-힣_]{2,12}$/;
export const nickKey = (n) => String(n).trim().toLowerCase();
export function nickProblem(n) {
  n = String(n || '').trim();
  if (n.length < 2) return '2글자 이상 적어 주세요';
  if (n.length > 12) return '12글자까지 쓸 수 있어요';
  if (!NICK_RE.test(n)) return '한글 · 영문 · 숫자 · _ 만 쓸 수 있어요 (띄어쓰기 X)';
  return null;
}
// 반환: { ok, msg }
export async function checkNickname(n) {
  n = String(n || '').trim();
  const bad = nickProblem(n);
  if (bad) return { ok: false, msg: bad };
  const me = auth.currentUser.uid;
  const [snap, same] = await Promise.all([
    getDoc(doc(db, 'nicknames', nickKey(n))),
    getDocs(query(collection(db, 'rankings'), where('name', '==', n), limit(3))),
  ]);
  if ((snap.exists() && snap.data().uid !== me) || same.docs.some((d) => d.id !== me)) return { ok: false, msg: '이미 누가 쓰고 있는 닉네임이에요' };
  return { ok: true, msg: '사용할 수 있는 닉네임이에요!' };
}
const TAKEN = (e) => (e?.code === 'permission-denied' ? new Error('방금 누가 먼저 가져갔어요. 다른 닉네임을 골라 주세요') : e);
// 처음 온 유저: 닉네임 등록 + 플레이어 문서 + 노말 스킨을 한 번에
export async function createPlayer(nick) {
  nick = String(nick).trim();
  const u = auth.currentUser;
  const b = writeBatch(db);
  b.set(doc(db, 'nicknames', nickKey(nick)), { uid: u.uid, name: nick, at: serverTimestamp() });
  b.set(doc(db, 'players', u.uid), { uid: u.uid, name: nick, gold: 0, equipped: { ...DEFAULT_EQUIPPED }, stats: { ...EMPTY_STATS }, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  try { await b.commit(); } catch (e) { throw TAKEN(e); }
  return loadPlayer();
}
// 닉네임 바꾸기: 새 이름 등록 → 옛 이름 풀어 줌 → 플레이어 · 랭킹 이름 갱신
export async function renameNickname(pl, nick) {
  nick = String(nick).trim();
  const oldKey = nickKey(pl.name), newKey = nickKey(nick);
  const [oldSnap, rkSnap] = await Promise.all([getDoc(doc(db, 'nicknames', oldKey)), getDoc(doc(db, 'rankings', pl.uid))]);
  const prev = pl.name;
  const b = writeBatch(db);
  if (newKey !== oldKey) {
    b.set(doc(db, 'nicknames', newKey), { uid: pl.uid, name: nick, at: serverTimestamp() });
    if (oldSnap.exists() && oldSnap.data().uid === pl.uid) b.delete(doc(db, 'nicknames', oldKey));
  } else if (!oldSnap.exists()) b.set(doc(db, 'nicknames', newKey), { uid: pl.uid, name: nick, at: serverTimestamp() });
  pl.name = nick;
  b.set(doc(db, 'players', pl.uid), playerDoc(pl), { merge: true });
  if (rkSnap.exists()) b.set(doc(db, 'rankings', pl.uid), rankingDoc(pl));
  try { await b.commit(); } catch (e) { pl.name = prev; throw TAKEN(e); }
}

// ── 랭킹 제외 (관리자가 고른 계정) — config/rankHidden { uids: { uid: 닉네임 } } ──
let hiddenCache = null, hiddenAt = 0;
export async function rankHidden() {
  if (hiddenCache && Date.now() - hiddenAt < 60e3) return hiddenCache;
  try {
    const snap = await getDoc(doc(db, 'config', 'rankHidden'));
    hiddenCache = new Set(Object.keys((snap.exists() && snap.data().uids) || {}));
  } catch (e) { console.warn('[db] 랭킹 제외 목록 읽기 실패', e.code); hiddenCache = hiddenCache || new Set(); }
  hiddenAt = Date.now();
  return hiddenCache;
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
  // 런 도중 중간 저장(checkpointRun)으로 이미 최고 기록·처치 수가 일부 반영됐을 수 있다
  const prevBestStage = run.prevBestStage ?? pl.stats.bestStage;
  const s = pl.stats;
  s.bestStage = Math.max(s.bestStage, run.stageReached);
  s.bestScore = Math.max(s.bestScore, run.score);
  s.totalKills += Math.max(0, run.kills - (run.syncedKills || 0));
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
  b.delete(doc(db, 'players', pl.uid, 'run', 'current')); // 끝난 런은 이어하기 목록에서 지운다
  await b.commit();
  return { newAch, runId: runRef.id, prevBestStage };
}

// ── 런 중간 저장 (카드 선택 직후 · 런 시작) ─────────────────
// 게임오버 전이라도 랭킹(최고 스테이지·최고 점수·처치 수·오늘의 점수)을 올리고,
// 나갔다 들어와도 이어서 할 수 있게 런 상태를 남긴다.
// 반환: { before, after, stageBefore, stageAfter } — 오늘 랭킹 순위 변화 (실패해도 게임은 계속)
const RUN_KEYS = ['seed', 'stage', 'score', 'kills', 'gold', 'cards', 'golds', 'ult', 'stars', 'bossKills', 'bestMultiKill', 'lastShotClears', 'startedAt', 'syncedKills', 'prevBestStage'];
export function runSnapshot(run) {
  const o = { v: 1 };
  for (const k of RUN_KEYS) o[k] = k === 'cards' || k === 'golds' ? [...(run[k] || [])] : k === 'ult' ? normUlt(run.ult) : Math.round(run[k] || 0);
  return o;
}

export async function saveRunState(pl, run) {
  await setDoc(doc(db, 'players', pl.uid, 'run', 'current'), { ...runSnapshot(run), savedAt: serverTimestamp() });
}

export async function loadRunState(pl) {
  try {
    const snap = await getDoc(doc(db, 'players', pl.uid, 'run', 'current'));
    return snap.exists() ? snap.data() : null;
  } catch (e) { console.warn('[db] 이어하기 정보 읽기 실패', e.code); return null; }
}

export async function clearRunState(pl) {
  try { await deleteDoc(doc(db, 'players', pl.uid, 'run', 'current')); } catch (e) { console.warn('[db] 이어하기 정보 삭제 실패', e.code); }
}

const dailyRef = (uid) => doc(db, 'daily', kstDate(), 'scores', uid);
export async function checkpointRun(pl, run) {
  const s = pl.stats;
  const dSnap = await getDoc(dailyRef(pl.uid)).catch(() => null);
  const oldDaily = dSnap?.exists() ? dSnap.data().score || 0 : null;
  // 순위는 누적 랭킹(최고 점수) 기준 — 기간 없이 쭉
  const before = s.bestScore > 0 ? await fetchMyRank('bestScore', s.bestScore) : null;
  const stageBefore = s.bestStage, scoreBefore = s.bestScore;

  const backup = { ...s };
  s.bestStage = Math.max(s.bestStage, run.stage);
  s.bestScore = Math.max(s.bestScore, Math.round(run.score));
  const dk = Math.max(0, run.kills - (run.syncedKills || 0));
  s.totalKills += dk;

  const b = writeBatch(db);
  b.set(doc(db, 'players', pl.uid), playerDoc(pl), { merge: true });
  b.set(doc(db, 'rankings', pl.uid), rankingDoc(pl));
  const score = Math.round(run.score);
  const dailyUp = oldDaily == null || oldDaily < score;
  if (dailyUp) b.set(dailyRef(pl.uid), { uid: pl.uid, name: pl.name, score, stage: run.stage, at: serverTimestamp() });
  b.set(doc(db, 'players', pl.uid, 'run', 'current'), { ...runSnapshot({ ...run, syncedKills: run.kills }), savedAt: serverTimestamp() });
  try { await b.commit(); } catch (e) { Object.assign(s, backup); throw e; }
  run.syncedKills = run.kills;

  const myScore = s.bestScore;
  if ((await rankHidden()).has(pl.uid)) return null; // 랭킹 제외 계정: 저장만 하고 순위 팝업은 없음
  const [after, nb] = await Promise.all([fetchMyRank('bestScore', myScore), scoreNeighbors(myScore, pl.uid)]);
  return {
    before, after, score: myScore, above: nb.above, below: nb.below,
    stageBefore, stageAfter: s.bestStage, newBestScore: s.bestScore > scoreBefore && scoreBefore > 0,
  };
}

// ── 스킨: 뽑기 · 구매 · 강화 · 장착 ─────────────────────
async function commitSkin(pl, skinId) {
  const b = writeBatch(db);
  b.set(doc(db, 'players', pl.uid), playerDoc(pl), { merge: true });
  if (skinId) b.set(doc(db, 'players', pl.uid, 'skins', skinId), skinDoc(skinId, pl.skins[skinId].level));
  b.set(doc(db, 'rankings', pl.uid), rankingDoc(pl));
  await b.commit();
}

function rollGrade(rates) {
  let r = Math.random();
  for (const g of GRADES) { r -= rates ? rates[g.id] : g.rate; if (r <= 0) return g.id; }
  return 'normal';
}
// 오늘의 픽업 캐릭터 (KST 날짜 기준 — 모든 사람이 같은 캐릭터)
export const todayPickup = () => pickupChar(kstDate());
// 다음 리셋(KST 00:00)까지 남은 ms
export function msToReset(t = Date.now()) { const k = t + 9 * 3600e3; return 864e5 - (k % 864e5); }

// 반환: { skinId, kind: 'new' | 'levelup' | 'refund', level, pickup }
//  pickup=true: 오늘의 픽업 캐릭터 스킨만, 픽업 확률표로
export async function gacha(pl, { pickup = false } = {}) {
  if (pl.gold < GACHA_COST) throw new Error('골드가 부족해요');
  const grade = rollGrade(pickup ? PICKUP_RATES : null);
  const ch = pickup ? CHARACTERS.find((c) => c.id === todayPickup()) : CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
  const skinId = `${ch.id}_${grade}`;
  const backup = structuredClone({ gold: pl.gold, skin: pl.skins[skinId] });
  pl.gold -= GACHA_COST;
  let kind;
  if (!pl.skins[skinId]) { pl.skins[skinId] = { level: 1 }; kind = 'new'; }
  else if (pl.skins[skinId].level < MAX_SKIN_LEVEL) { pl.skins[skinId].level++; kind = 'levelup'; }
  else { pl.gold += DUP_REFUND; kind = 'refund'; }
  try { await commitSkin(pl, kind === 'refund' ? null : skinId); }
  catch (e) { pl.gold = backup.gold; if (backup.skin) pl.skins[skinId] = backup.skin; else delete pl.skins[skinId]; throw e; }
  return { skinId, kind, level: pl.skins[skinId]?.level || MAX_SKIN_LEVEL, pickup };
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
// 누적 랭킹 (기간 없음) — 상위 n명
export async function fetchRankings(field, n = 10) {
  const hid = await rankHidden();
  const snap = await getDocs(query(collection(db, 'rankings'), orderBy(field, 'desc'), limit(n + hid.size)));
  return snap.docs.filter((d) => !hid.has(d.id)).slice(0, n).map((d) => d.data());
}
// 내 값보다 높은 사람 수 + 1 = 내 순위 (같은 값은 같은 순위) — 랭킹 제외 계정은 빼고 센다
// 내가 랭킹 제외 계정이면 null
export async function fetchMyRank(field, value) {
  const hid = await rankHidden();
  if (hid.has(auth.currentUser?.uid)) return null;
  const [c, above] = await Promise.all([
    getCountFromServer(query(collection(db, 'rankings'), where(field, '>', value))),
    Promise.all([...hid].map((uid) => getDoc(doc(db, 'rankings', uid)).then((d) => (d.exists() && (d.data()[field] || 0) > value ? 1 : 0)).catch(() => 0))),
  ]);
  return c.data().count - above.reduce((a, b) => a + b, 0) + 1;
}
// 내 바로 위 / 바로 아래 (누적 최고 점수)
async function scoreNeighbors(score, uid) {
  const col = collection(db, 'rankings');
  const hid = await rankHidden();
  const [up, down] = await Promise.all([
    getDocs(query(col, where('bestScore', '>', score), orderBy('bestScore', 'asc'), limit(1 + hid.size))),
    getDocs(query(col, where('bestScore', '<', score), orderBy('bestScore', 'desc'), limit(1 + hid.size))),
  ]);
  const pick = (q) => q.docs.map((d) => d.data()).find((r) => r.uid !== uid && !hid.has(r.uid));
  const as = (r) => (r ? { name: r.name, score: r.bestScore } : null);
  return { above: as(pick(up)), below: as(pick(down)) };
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
