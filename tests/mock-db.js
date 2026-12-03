// 테스트용 가짜 db.js — 게임 화면(service)을 로그인 없이 띄운다
import { mergeDifficulty } from '../public/js/game/difficulty.js';
import { DEFAULT_EQUIPPED, SKINS, SKIN, GRADE, GACHA_COST } from '../public/js/game/data.js';
export const kstDate = () => '20261202';
export const watchDifficulty = (cb) => { setTimeout(() => cb(mergeDifficulty(null)), 0); return () => {}; };
const pl = {
  uid: 'test', name: '테스트 대원', gold: 99999, equipped: { ...DEFAULT_EQUIPPED },
  skins: Object.fromEntries(SKINS.filter((s, i) => i % 2 === 0 || s.grade === 'normal').map((s) => [s.id, { level: 1 }])),
  stats: { bestStage: 7, bestScore: 0, totalKills: 0 }, achievements: new Set(['first_clear', 'stage_5', 'first_boss', 'kills_100']),
};
window.__pl = pl;
export const loadPlayer = async () => pl;
export const skinCount = (p) => Object.keys(p.skins).length;
export const settleRun = async () => ({ newAch: ['stage_10', 'score_50k'], prevBestStage: 1 });
import { pickupChar } from '../public/js/game/data.js';
export const todayPickup = () => pickupChar(kstDate());
export const msToReset = (t = Date.now()) => { const k = t + 9 * 3600e3; return 864e5 - (k % 864e5); };
// 테스트: window.__forceGrade = 'critical' 로 등급 고정
export async function gacha(p, { pickup = false } = {}) {
  const grades = ['normal', 'rare', 'medium', 'ultra', 'critical'];
  const ch = pickup ? todayPickup() : ['lobi', 'coco', 'papa', 'mama'][Math.floor(Math.random() * 4)];
  const s = SKIN[`${ch}_${window.__forceGrade || grades[Math.floor(Math.random() * 5)]}`];
  p.gold -= GACHA_COST;
  const had = p.skins[s.id];
  if (had) had.level++; else p.skins[s.id] = { level: 1 };
  return { skinId: s.id, kind: had ? 'levelup' : 'new', level: p.skins[s.id].level, pickup };
}
export async function buySkin(p, id) { p.gold -= GRADE[SKIN[id].grade].price; p.skins[id] = { level: 1 }; }
export async function enhanceSkin(p, id) { p.skins[id].level++; }
export async function equipSkin(p, id) { p.equipped[SKIN[id].charId] = id; }
export const fetchRankings = async (field, n = 10) => Array.from({ length: n }, (_, i) => ({ uid: `u${i}`, name: `수호대${i + 1}`, bestScore: 400000 - i * 30000, bestStage: 20 - i, totalKills: 900 - i * 60, skinRate: 0.9 - i * 0.07, skinCount: 18 - i }));
export const fetchMyRank = async () => 14;
export const fetchDaily = async () => [];
export const createSlackLinkCode = async () => '123456';
export const shareToSlack = async () => false;
// 중간 저장 · 이어하기 — localStorage 로 흉내 (새로고침 후 이어하기 확인용)
const RK = 'mock.run';
export const saveRunState = async (p, r) => { localStorage.setItem(RK, JSON.stringify({ ...r, mods: undefined })); };
export const loadRunState = async () => { try { return JSON.parse(localStorage.getItem(RK)); } catch { return null; } };
export const clearRunState = async () => { localStorage.removeItem(RK); };
let mockRank = 14;
export async function checkpointRun(p, r) {
  localStorage.setItem(RK, JSON.stringify({ ...r, mods: undefined, syncedKills: r.kills }));
  r.syncedKills = r.kills;
  const before = mockRank; mockRank = Math.max(1, mockRank - 3);
  window.__checkpoints = (window.__checkpoints || 0) + 1;
  return { before, after: mockRank, score: Math.round(r.score), above: mockRank > 1 ? { name: '바다수호대', score: Math.round(r.score) + 1800 } : null,
    below: { name: '코코팬', score: Math.max(0, Math.round(r.score) - 900) }, stageBefore: 7, stageAfter: Math.max(7, r.stage) };
}
