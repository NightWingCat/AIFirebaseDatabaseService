// 게임 마스터 데이터 — 캐릭터 · 스킨 · 강화 카드 · 업적 · 스토리
// (docs/schema.sql 의 마스터 테이블과 같은 id 를 쓴다)

// ── 코코비 수호대 (공룡볼) ─────────────────────────────
// 이름/색은 IP 가이드에 맞춰 여기서만 바꾸면 된다
export const CHARACTERS = [
  {
    id: 'lobi', name: '로비', type: '돌진/관통', skill: '돌진', skillDesc: '진행 방향으로 1.8배 가속하며 블록을 뚫고 지나간다',
    color: '#5BB8F5', belly: '#DDF2FF', spike: '#2F7FC0', radius: 24, mass: 1.0, air: 0.004,
  },
  {
    id: 'coco', name: '코코', type: '분열/확산', skill: '3갈래 분열', skillDesc: '작은 공룡볼 3개로 나뉘어 퍼진다',
    color: '#FF8FB1', belly: '#FFE4EC', spike: '#E0557F', radius: 23, mass: 0.9, air: 0.004,
  },
  {
    id: 'papa', name: '아빠', type: '폭발/충격파', skill: '쿵!', skillDesc: '그 자리에서 광역 폭발 — 주변을 날려 버린다',
    color: '#7CC96B', belly: '#E6F6DF', spike: '#3F8F33', radius: 28, mass: 1.6, air: 0.005,
  },
  {
    id: 'mama', name: '엄마', type: '가속/부스터', skill: '부스터 돌격', skillDesc: '포인터 방향으로 방향을 틀어 2.2배 돌격한다',
    color: '#FFC34A', belly: '#FFF3D6', spike: '#D68A12', radius: 24, mass: 1.0, air: 0.002,
  },
];
export const CHAR = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

// ── 스킨 등급 (5단계) ───────────────────────────────
export const GRADES = [
  { id: 'normal',   name: '노말',     color: '#B5A79F', atk: 0.00, crit: 0.00, critMult: 0.0, skill: 0.00, scale: 0.00, rate: 0.45, price: 0 },
  { id: 'rare',     name: '레어',     color: '#4AACFF', atk: 0.08, crit: 0.03, critMult: 0.1, skill: 0.00, scale: 0.00, rate: 0.30, price: 800 },
  { id: 'medium',   name: '미디엄',   color: '#30A12F', atk: 0.15, crit: 0.06, critMult: 0.2, skill: 0.10, scale: 0.00, rate: 0.15, price: 2000 },
  { id: 'ultra',    name: '울트라',   color: '#A45CFF', atk: 0.25, crit: 0.10, critMult: 0.3, skill: 0.20, scale: 0.05, rate: 0.08, price: 5000 },
  { id: 'critical', name: '크리티컬', color: '#FF4A4A', atk: 0.40, crit: 0.15, critMult: 0.5, skill: 0.30, scale: 0.10, rate: 0.02, price: 12000 },
];
export const GRADE = Object.fromEntries(GRADES.map((g) => [g.id, g]));

// 캐릭터별 스킨 외형 (등급마다 1종 = 캐릭터당 5종)
const SKIN_LOOKS = {
  lobi: [
    { grade: 'normal',   name: '기본 로비',      color: '#5BB8F5', belly: '#DDF2FF', spike: '#2F7FC0' },
    { grade: 'rare',     name: '파일럿 로비',    color: '#3E9BE0', belly: '#E8F4FF', spike: '#F2F2F2', hat: 'goggle' },
    { grade: 'medium',   name: '번개 로비',      color: '#2E6FD8', belly: '#FFF2A8', spike: '#FFD000', trail: '#FFE45C' },
    { grade: 'ultra',    name: '우주비행사 로비', color: '#E9EEF5', belly: '#5BB8F5', spike: '#8FA3BF', hat: 'helmet', trail: '#8FD3FF' },
    { grade: 'critical', name: '혜성 로비',      color: '#1B2A6B', belly: '#7FE3FF', spike: '#FF6B3D', trail: '#FF8A3D', aura: '#7FE3FF' },
  ],
  coco: [
    { grade: 'normal',   name: '기본 코코',      color: '#FF8FB1', belly: '#FFE4EC', spike: '#E0557F' },
    { grade: 'rare',     name: '리본 코코',      color: '#FF7AA6', belly: '#FFF0F5', spike: '#FF4A86', hat: 'ribbon' },
    { grade: 'medium',   name: '딸기 코코',      color: '#FF5A6E', belly: '#FFE1E5', spike: '#4CB050', trail: '#FFB3C1', dots: '#FFF6C2' },
    { grade: 'ultra',    name: '별사탕 코코',    color: '#C58BFF', belly: '#FCEBFF', spike: '#FFD34A', hat: 'star', trail: '#F7B8FF' },
    { grade: 'critical', name: '은하 공주 코코', color: '#3A1F66', belly: '#FFB8E0', spike: '#FFD34A', hat: 'crown', trail: '#FF8AD8', aura: '#FF8AD8' },
  ],
  papa: [
    { grade: 'normal',   name: '기본 아빠',      color: '#7CC96B', belly: '#E6F6DF', spike: '#3F8F33' },
    { grade: 'rare',     name: '캠핑 아빠',      color: '#6BAF5A', belly: '#F3E9D2', spike: '#9C5843', hat: 'cap' },
    { grade: 'medium',   name: '용암 아빠',      color: '#B5473A', belly: '#FFC38A', spike: '#FF7A2E', trail: '#FF9A3D' },
    { grade: 'ultra',    name: '강철 아빠',      color: '#8C99A6', belly: '#D7DEE5', spike: '#4A5560', hat: 'helmet', trail: '#C9D4DE' },
    { grade: 'critical', name: '초신성 아빠',    color: '#FF4A2E', belly: '#FFF06B', spike: '#FFFFFF', trail: '#FFD000', aura: '#FFB000' },
  ],
  mama: [
    { grade: 'normal',   name: '기본 엄마',      color: '#FFC34A', belly: '#FFF3D6', spike: '#D68A12' },
    { grade: 'rare',     name: '앞치마 엄마',    color: '#FFB547', belly: '#FFFFFF', spike: '#FF8A65', hat: 'ribbon' },
    { grade: 'medium',   name: '꿀벌 엄마',      color: '#FFD000', belly: '#FFF8C4', spike: '#2E211C', trail: '#FFE45C', stripes: '#2E211C' },
    { grade: 'ultra',    name: '제트팩 엄마',    color: '#FF9F1C', belly: '#FFE8C4', spike: '#7A8796', hat: 'goggle', trail: '#FF6B3D' },
    { grade: 'critical', name: '태양 여신 엄마', color: '#FF7A00', belly: '#FFF3A0', spike: '#FFFFFF', hat: 'crown', trail: '#FFD000', aura: '#FFE45C' },
  ],
};

export const SKINS = CHARACTERS.flatMap((c) => SKIN_LOOKS[c.id].map((s) => ({ ...s, id: `${c.id}_${s.grade}`, charId: c.id })));
export const SKIN = Object.fromEntries(SKINS.map((s) => [s.id, s]));
export const skinsOf = (charId) => SKINS.filter((s) => s.charId === charId);
export const DEFAULT_EQUIPPED = Object.fromEntries(CHARACTERS.map((c) => [c.id, `${c.id}_normal`]));

export const GACHA_COST = 300;
export const DUP_REFUND = 100;
export const MAX_SKIN_LEVEL = 5;
export const enhanceCost = (skin, level) => Math.max(150, Math.round(GRADE[skin.grade].price * 0.25)) * level;

// 스킨 → 능력치 보너스
export function skinStats(skinId, level = 1) {
  const g = GRADE[SKIN[skinId]?.grade || 'normal'];
  return {
    atk: g.atk + 0.04 * (level - 1), crit: g.crit, critMult: g.critMult, skill: g.skill, scale: g.scale,
  };
}

// ── 로그라이크 강화 카드 ─────────────────────────────
// group: growth(캐릭터 성장) · scale(크기) · power(위력)
export const CARDS = [
  { id: 'extra_shot',   group: 'growth', name: '추가 장전',      desc: '스테이지마다 발사 +1',           icon: '🎯', apply: (m) => { m.extraShots += 1; } },
  { id: 'skill_power',  group: 'growth', name: '스킬 숙련',      desc: '스킬 위력 +25%',                 icon: '✨', apply: (m) => { m.skill += 0.25; } },
  { id: 'pierce',       group: 'growth', name: '관통탄',         desc: '모든 공룡볼 관통 +1',            icon: '🗡️', apply: (m) => { m.pierce += 1; } },
  { id: 'sling_power',  group: 'growth', name: '강한 고무줄',    desc: '발사 속도 +10%',                 icon: '🪃', apply: (m) => { m.speed += 0.10; } },
  { id: 'double_skill', group: 'growth', name: '연속 스킬',      desc: '스킬을 한 번 더 쓸 수 있다',      icon: '🔁', rare: true, apply: (m) => { m.skillUses += 1; } },
  { id: 'coco_split',   group: 'growth', name: '코코: 더 많이!',  desc: '코코 분열 +2발',                 icon: '🎀', char: 'coco', apply: (m) => { m.cocoSplit += 2; } },
  { id: 'papa_blast',   group: 'growth', name: '아빠: 더 크게 쿵!', desc: '아빠 폭발 반경 +30%',           icon: '💥', char: 'papa', apply: (m) => { m.papaBlast += 0.3; } },
  { id: 'lobi_dash',    group: 'growth', name: '로비: 끝까지 돌진', desc: '로비 돌진 시간 +50%',           icon: '⚡', char: 'lobi', apply: (m) => { m.lobiDash += 0.5; } },
  { id: 'mama_boost',   group: 'growth', name: '엄마: 풀 부스터', desc: '엄마 부스터 +30%',              icon: '🚀', char: 'mama', apply: (m) => { m.mamaBoost += 0.3; } },
  { id: 'scale_up',     group: 'scale',  name: '몸집 키우기',    desc: '공룡볼 크기 +15%',               icon: '🎈', apply: (m) => { m.scale += 0.15; } },
  { id: 'giant',        group: 'scale',  name: '거대화',         desc: '공룡볼 크기 +30%',               icon: '🦖', rare: true, apply: (m) => { m.scale += 0.30; } },
  { id: 'power_up',     group: 'power',  name: '힘 세지기',      desc: '공격력 +20%',                    icon: '💪', apply: (m) => { m.atk += 0.20; } },
  { id: 'crit_chance',  group: 'power',  name: '급소 노리기',    desc: '치명타 확률 +6%',                icon: '🎯', apply: (m) => { m.crit += 0.06; } },
  { id: 'crit_mult',    group: 'power',  name: '치명적인 한 방', desc: '치명타 배율 +0.4',               icon: '☄️', apply: (m) => { m.critMult += 0.4; } },
  { id: 'shockwave',    group: 'power',  name: '충격파',         desc: '착탄할 때 작은 충격파',          icon: '🌊', rare: true, apply: (m) => { m.shockwave += 1; } },
];
export const CARD = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export function freshMods() {
  return { extraShots: 0, skill: 0, pierce: 0, speed: 0, skillUses: 1, cocoSplit: 0, papaBlast: 0, lobiDash: 0, mamaBoost: 0, scale: 0, atk: 0, crit: 0, critMult: 0, shockwave: 0 };
}

// ── 훈장/업적 ────────────────────────────────────
// check(ctx): ctx = { run, stats(누적, 이번 런 반영 후), skinCount, hasCritical }
export const ACHIEVEMENTS = [
  { id: 'first_clear',  icon: '🌱', name: '첫 발사 성공',     desc: '스테이지를 처음 클리어',          check: (x) => x.run.stageReached >= 2 },
  { id: 'stage_5',      icon: '🥉', name: '대륙 수비대',      desc: '스테이지 5 돌파',                 check: (x) => x.run.stageReached > 5 },
  { id: 'stage_10',     icon: '🥈', name: '둥지의 영웅',      desc: '스테이지 10 돌파',                check: (x) => x.run.stageReached > 10 },
  { id: 'stage_20',     icon: '🥇', name: '요새 파괴자',      desc: '스테이지 20 돌파',                check: (x) => x.run.stageReached > 20 },
  { id: 'stage_30',     icon: '🏆', name: '우주 반격의 선봉', desc: '스테이지 30 돌파',                check: (x) => x.run.stageReached > 30 },
  { id: 'first_boss',   icon: '👾', name: '모선 코어 격파',   desc: '첫 보스 처치',                    check: (x) => x.run.bossKills > 0 },
  { id: 'kills_100',    icon: '🔫', name: '외계인 사냥꾼',    desc: '외계인 누적 100마리',             check: (x) => x.stats.totalKills >= 100 },
  { id: 'kills_500',    icon: '💫', name: '침공군의 악몽',    desc: '외계인 누적 500마리',             check: (x) => x.stats.totalKills >= 500 },
  { id: 'kills_2000',   icon: '🌌', name: '은하 수호자',      desc: '외계인 누적 2000마리',            check: (x) => x.stats.totalKills >= 2000 },
  { id: 'score_50k',    icon: '⭐', name: '5만 점 돌파',      desc: '한 런에서 50,000점',              check: (x) => x.run.score >= 50000 },
  { id: 'score_200k',   icon: '🌟', name: '20만 점 돌파',     desc: '한 런에서 200,000점',             check: (x) => x.run.score >= 200000 },
  { id: 'skins_5',      icon: '👕', name: '옷장 정리',        desc: '스킨 5종 보유',                   check: (x) => x.skinCount >= 5 },
  { id: 'skins_10',     icon: '🎽', name: '패셔니스타',       desc: '스킨 10종 보유',                  check: (x) => x.skinCount >= 10 },
  { id: 'skins_20',     icon: '👑', name: '완벽한 수집가',    desc: '스킨 20종 모두 보유',             check: (x) => x.skinCount >= 20 },
  { id: 'critical_skin',icon: '💎', name: '크리티컬!',        desc: '크리티컬 등급 스킨 획득',         check: (x) => x.hasCritical },
  { id: 'multikill_3',  icon: '🎳', name: '한 방에 셋',       desc: '한 발로 외계인 3마리 처치',        check: (x) => x.run.bestMultiKill >= 3 },
  { id: 'last_shot',    icon: '😮‍💨', name: '아슬아슬',       desc: '마지막 한 발로 스테이지 클리어',  check: (x) => x.run.lastShotClears > 0 },
];
export const ACH = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

// ── 대서사시: 챕터 ────────────────────────────────
export const CHAPTERS = [
  { name: '코코비 대륙 방어전', sky: ['#8FD3FF', '#E8F7FF'], ground: '#7CC96B', groundDark: '#4E9A3F',
    intro: '평화롭던 코코비 대륙 위로 정체불명의 우주 슬라임이 떨어졌다! 코코비 수호대, 새총에 탑승하라!' },
  { name: '얼음 둥지 탈환', sky: ['#B9E4FF', '#F2FBFF'], ground: '#DDEFFA', groundDark: '#9CC4DD',
    intro: '침공군이 북쪽 둥지를 얼려 기지로 삼았다. 얼음 요새를 깨부수고 알들을 되찾자!' },
  { name: '기계 요새 돌파', sky: ['#FFB38A', '#FFE6D1'], ground: '#B9A08C', groundDark: '#7E6655',
    intro: '사막 협곡에 외계 기계 요새가 솟았다. 철판 장갑과 경비 로봇을 뚫어라!' },
  { name: '궤도 정거장 습격', sky: ['#2B2F6B', '#5B4B9A'], ground: '#5E5A86', groundDark: '#3A3766',
    intro: '둥지 행성의 궤도에 외계 정거장이 떠 있다. 수호대, 우주로 반격 개시!' },
  { name: '외계 모선 결전', sky: ['#120B2E', '#3A1F66'], ground: '#4A2C6E', groundDark: '#2A1844',
    intro: '마침내 침공군의 모선. 합금 장갑 너머의 코어를 부수면 대륙에 평화가 돌아온다!' },
];
export function chapterInfo(c) {
  if (c <= CHAPTERS.length) return CHAPTERS[c - 1];
  const base = CHAPTERS[CHAPTERS.length - 1];
  return { ...base, name: `은하 반격전 ${c - CHAPTERS.length}`, intro: `모선은 하나가 아니었다… 더 깊은 은하로, 반격 ${c - CHAPTERS.length}차 원정!` };
}

// ── 재질 ─────────────────────────────────────────
export const MATERIALS = {
  wood:  { name: '나무', hp: 60,  density: 0.0012, friction: 0.7, fill: '#C98A55', edge: '#8C5A33', score: 50 },
  ice:   { name: '얼음', hp: 45,  density: 0.0010, friction: 0.15, fill: '#BFE8FF', edge: '#7CC0E8', score: 80, alpha: 0.85 },
  iron:  { name: '철',   hp: 140, density: 0.0030, friction: 0.6, fill: '#9AA6B2', edge: '#5E6A75', score: 150 },
  alloy: { name: '외계 합금', hp: 220, density: 0.0028, friction: 0.5, fill: '#7A5CC8', edge: '#3E2A80', score: 250, glow: '#B79CFF' },
};

export const ALIENS = {
  slime: { name: '우주 슬라임', hp: 40,  r: 20, color: '#8BE04E', dark: '#4E9A1F', score: 500 },
  drone: { name: '외계 드론',   hp: 30,  r: 17, color: '#7FE3FF', dark: '#2F8FB0', score: 600, float: true },
  robot: { name: '경비 로봇',   hp: 90,  r: 22, color: '#C0C8D2', dark: '#5E6A75', score: 800 },
  boss:  { name: '모선 코어',   hp: 60,  r: 56, color: '#FF5AA8', dark: '#8A1F5A', score: 5000 },
};
