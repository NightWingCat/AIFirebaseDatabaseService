// 게임 마스터 데이터 — 캐릭터 · 스킨 · 강화 카드 · 업적 · 스토리
// (docs/schema.sql 의 마스터 테이블과 같은 id 를 쓴다)

// ── 코코비 수호대 (공룡볼) ─────────────────────────────
// 이름/색은 IP 가이드에 맞춰 여기서만 바꾸면 된다
export const CHARACTERS = [
  {
    id: 'lobi', name: '로비', type: '돌진/관통', skill: '돌진', skillDesc: '[자동] 앞길에 목표가 보이면 1.8배 가속하며 블록을 뚫고 지나간다',
    color: '#FFC928', belly: '#FFF1B8', spike: '#E39B00', radius: 24, mass: 1.0, air: 0.004,
  },
  {
    id: 'coco', name: '코코', type: '분열/확산', skill: '3갈래 분열', skillDesc: '[자동] 꼭대기를 지나 적당한 높이로 내려오면 작은 코코 3명이 부채꼴로 나뉘어 떨어진다',
    color: '#FF8FA8', belly: '#FFE4EC', spike: '#E0557F', radius: 23, mass: 0.9, air: 0.004,
  },
  {
    id: 'papa', name: '아빠', type: '폭발/충격파', skill: '쿵!', skillDesc: '[자동] 처음 부딪히는 순간 광역 폭발 — 주변을 날려 버린다',
    color: '#F2B92B', belly: '#FFF3C4', spike: '#7A4B2A', radius: 28, mass: 1.6, air: 0.005,
  },
  {
    id: 'mama', name: '엄마', type: '가속/부스터', skill: '부스터 돌격', skillDesc: '[자동] 떨어지기 시작하면 가장 가까운 외계인에게 2.2배 부스터 돌격',
    color: '#F27D9B', belly: '#FFE1EA', spike: '#C2456A', radius: 24, mass: 1.0, air: 0.002,
  },
];
export const CHAR = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

// ── 스킨 등급 (5단계) ───────────────────────────────
export const GRADES = [
// 스킨마다 자동 발동 효과(SKIN_FX)가 붙으면서 맨 능력치는 낮췄다 — 강함의 절반은 효과에서
  { id: 'normal',   name: '노말',     color: '#B5A79F', atk: 0.00, crit: 0.00, critMult: 0.0, skill: 0.00, scale: 0.00, rate: 0.45, price: 0 },
  { id: 'rare',     name: '레어',     color: '#4AACFF', atk: 0.05, crit: 0.02, critMult: 0.1, skill: 0.00, scale: 0.00, rate: 0.30, price: 800 },
  { id: 'medium',   name: '미디엄',   color: '#30A12F', atk: 0.10, crit: 0.04, critMult: 0.2, skill: 0.10, scale: 0.00, rate: 0.15, price: 2000 },
  { id: 'ultra',    name: '울트라',   color: '#A45CFF', atk: 0.15, crit: 0.06, critMult: 0.3, skill: 0.15, scale: 0.03, rate: 0.08, price: 5000 },
  { id: 'critical', name: '크리티컬', color: '#FF4A4A', atk: 0.22, crit: 0.08, critMult: 0.4, skill: 0.20, scale: 0.06, rate: 0.02, price: 12000 },
];
export const GRADE = Object.fromEntries(GRADES.map((g) => [g.id, g]));

// 캐릭터별 스킨 외형 (등급마다 1종 = 캐릭터당 5종)
// 키글 코코비 앱의 실제 스파인 리그 + 의상 스킨을 쓴다 (sprites.js)
//   *_space: 꼬마 우주 경찰(29) · *_vamp: 꼬마 뱀파이어 가족(56) · *_home: 습관 2(57)
const SPACE_IN = ['inside'];
const SPACE_OUT = ['outside_clothes', 'outside_helmet', 'outside_accessories'];
const SPACE_POLICE = ['police_clothes', 'police_helmet', 'police_accessories_radios'];
const SPACE_HERO = ['hero_clothes', 'hero_helmet', 'hero_accessories'];
const SKIN_LOOKS = {
  lobi: [
    { grade: 'normal',   name: '대원복 로비',     rig: 'lobi_space', skins: SPACE_IN,     color: '#FFC928' },
    { grade: 'rare',     name: '우주복 로비',     rig: 'lobi_space', skins: SPACE_OUT,    color: '#FFC928', trail: '#DDF2FF' },
    { grade: 'medium',   name: '우주 경찰 로비',  rig: 'lobi_space', skins: SPACE_POLICE, color: '#FFC928', trail: '#5BB8F5' },
    { grade: 'ultra',    name: '슈퍼 히어로 로비', rig: 'lobi_space', skins: SPACE_HERO,   color: '#FFC928', trail: '#C58BFF' },
    { grade: 'critical', name: '드라큘라 로비',   rig: 'lobi_vamp',  skins: ['basic'],    color: '#FFC928', trail: '#FF4A6A', aura: '#FF5A7A' },
  ],
  coco: [
    { grade: 'normal',   name: '대원복 코코',     rig: 'coco_space', skins: SPACE_IN,     color: '#FF8FA8' },
    { grade: 'rare',     name: '우주복 코코',     rig: 'coco_space', skins: SPACE_OUT,    color: '#FF8FA8', trail: '#FFE4EC' },
    { grade: 'medium',   name: '우주 경찰 코코',  rig: 'coco_space', skins: SPACE_POLICE, color: '#FF8FA8', trail: '#5BB8F5' },
    { grade: 'ultra',    name: '슈퍼 히어로 코코', rig: 'coco_space', skins: SPACE_HERO,   color: '#FF8FA8', trail: '#E86BFF' },
    { grade: 'critical', name: '드라큘라 코코',   rig: 'coco_vamp',  skins: ['basic'],    color: '#FF8FA8', trail: '#FF4A6A', aura: '#FF8AD8' },
  ],
  papa: [
    { grade: 'normal',   name: '셔츠 아빠',       rig: 'bob_home',   skins: [],                     color: '#F2B92B' },
    { grade: 'rare',     name: '턱시도 아빠',     rig: 'bob_vamp',   skins: ['swimsuit'],           color: '#F2B92B', trail: '#E8E8F0' },
    { grade: 'medium',   name: '목욕 가운 아빠',  rig: 'bob_vamp',   skins: ['bathrobes'],          color: '#F2B92B', trail: '#8F7CFF' },
    { grade: 'ultra',    name: '뱀파이어 아빠',   rig: 'bob_vamp',   skins: ['basic'],              color: '#F2B92B', trail: '#FF6B3D' },
    { grade: 'critical', name: '드라큘라 백작 아빠', rig: 'bob_vamp', skins: ['basic', 'swimsuit'], color: '#F2B92B', trail: '#FFD000', aura: '#FFB000' },
  ],
  mama: [
    { grade: 'normal',   name: '원피스 엄마',     rig: 'donna_home', skins: [],                     color: '#F27D9B' },
    { grade: 'rare',     name: '블랙 드레스 엄마', rig: 'donna_vamp', skins: ['swimsuit'],          color: '#F27D9B', trail: '#E8E8F0' },
    { grade: 'medium',   name: '목욕 가운 엄마',  rig: 'donna_vamp', skins: ['bathrobes'],          color: '#F27D9B', trail: '#8F7CFF' },
    { grade: 'ultra',    name: '뱀파이어 엄마',   rig: 'donna_vamp', skins: ['basic'],              color: '#F27D9B', trail: '#FF6B3D' },
    { grade: 'critical', name: '드라큘라 백작부인 엄마', rig: 'donna_vamp', skins: ['basic', 'swimsuit'], color: '#F27D9B', trail: '#FFD000', aura: '#FFE45C' },
  ],
};

// 리그별 포즈(애니메이션 이름) — fly 는 비행 중, heading = 포즈가 바라보는 각도(라디안), tilt = 속도 방향으로 기울이는 비율
const POSE_SPACE = { idle: 'game05_rocket/idle', fly: 'game02_color/run', happy: 'game05_rocket/happy', heading: 0, tilt: 0.6 };
const POSE_VAMP = { idle: 'contents/idle', fly: 'game08/01_fly/fly', happy: 'contents/happy', heading: -0.55, tilt: 1 };
const POSE_HOME = { idle: '03_contents/idle', fly: 'game04_coaster/fly', happy: 'game04_coaster/happy', heading: 0, tilt: 0.5 };
export const RIG_POSES = {
  lobi_space: POSE_SPACE, coco_space: POSE_SPACE,
  lobi_vamp: POSE_VAMP, coco_vamp: POSE_VAMP, bob_vamp: POSE_VAMP, donna_vamp: POSE_VAMP,
  bob_home: POSE_HOME, donna_home: POSE_HOME,
};
// 머리 뼈 — 총알로 쓸 때 몸통을 떼고 이 뼈 아래(얼굴·머리카락·헬멧·모자)만 그린다
// 우주 경찰 리그는 헬멧 뼈가 머리의 부모라 헬멧까지 같이 나온다
export const RIG_HEAD = {
  lobi_space: ['lb_helmet_1', 'lb_hair'], coco_space: ['cc_helmet_1'],
  lobi_vamp: ['lb_head'], coco_vamp: ['cc_head_1'], bob_vamp: ['bb_head_1'], donna_vamp: ['dnn_head_1'],
  bob_home: ['bb_head_1'], donna_home: ['dnn_head_1'],
};
// 원본 애니메이션이 왼쪽을 보는 리그·포즈 (머리 뼈 기준: 머리카락 → 코·입 방향으로 판별, 눈으로 확인)
// 게임에서는 캐릭터가 항상 오른쪽(목표)을 보도록 이 포즈들은 좌우를 뒤집어 그린다
export const RIG_FACE_LEFT = {
  coco_space: ['fly'],
  lobi_vamp: ['idle', 'happy'], coco_vamp: ['idle', 'happy', 'fly'], bob_vamp: ['idle', 'happy'], donna_vamp: ['idle', 'happy'],
  bob_home: ['idle'], donna_home: ['idle'],
};
// 스킨 + 포즈 → 스프라이트 정의 (head: 머리만). faceLeft = 원본이 왼쪽을 봄
export function charSprite(look, pose = 'idle', head = false) {
  const P = RIG_POSES[look.rig] || POSE_SPACE;
  const key = P[pose] ? pose : 'idle';
  const d = { rig: look.rig, skins: look.skins, anim: P[key], frames: pose === 'fly' ? 6 : 8, res: head ? 160 : 220, faceLeft: !!RIG_FACE_LEFT[look.rig]?.includes(key) };
  if (head && RIG_HEAD[look.rig]) d.only = RIG_HEAD[look.rig];
  return d;
}

// 셀프 장전 대사 — 새총에 올라탈 때 말풍선으로 한마디 (성격: 로비=장난꾸러기 막내, 코코=씩씩한 누나, 아빠=허허 개그, 엄마=든든한 대장)
export const CHAR_LINES = {
  lobi: {
    load: ['로비 출동!', '나 엄청 빠르다~!', '돌진 준비 완료!', '외계인 다 덤벼!', '슝— 하고 갈게!', '누나, 나 잘하지?', '헤헤, 이번엔 내 차례!'],
    last: ['마지막은 로비가 끝낸다!', '이번엔 꼭 맞힐 거야!'],
    boss: ['대장 나와라!', '대장도 로비가 이긴다!'],
  },
  coco: {
    load: ['코코 준비 완료!', '하나, 둘, 셋으로 나뉘어 볼까?', '로비야, 누나 봐봐!', '반짝반짝 출발~!', '조준은 코코가 할게!', '같이 가자, 작은 코코들!'],
    last: ['마지막 한 발, 코코만 믿어!', '누나가 해낼게!'],
    boss: ['대장님, 각오해!', '셋이 한꺼번에 간다!'],
  },
  papa: {
    load: ['아빠 왔다!', '허허, 쿵 한 번이면 돼!', '아빠 배치기 간다~', '준비운동 끝!', '아빠 힘 세지?', '에헴, 다들 비켜라~'],
    last: ['아빠가 마무리한다!', '마지막은 크게 쿵!'],
    boss: ['대장이랑 힘겨루기다!', '허허, 상대가 되겠나?'],
  },
  mama: {
    load: ['엄마가 간다!', '다들 꽉 잡아~', '부스터 켤게!', '우리 가족은 엄마가 지켜!', '조심조심, 하지만 세게!', '얘들아, 엄마 따라와!'],
    last: ['엄마가 끝낼게!', '마지막은 엄마한테 맡겨!'],
    boss: ['감히 우리 대륙을!', '엄마 화났다!'],
  },
};

export const SKINS = CHARACTERS.flatMap((c) => SKIN_LOOKS[c.id].map((s) => ({ ...s, id: `${c.id}_${s.grade}`, charId: c.id })));
export const SKIN = Object.fromEntries(SKINS.map((s) => [s.id, s]));
export const skinsOf = (charId) => SKINS.filter((s) => s.charId === charId);
export const DEFAULT_EQUIPPED = Object.fromEntries(CHARACTERS.map((c) => [c.id, `${c.id}_normal`]));

export const GACHA_COST = 1200;
export const DUP_REFUND = 300; // 최대 레벨 중복 시 돌려주는 골드 (뽑기 값의 1/4)
// ── 오늘의 픽업 (매일 KST 00:00 리셋) — 캐릭터 1명의 스킨만 나오고 노말↓ 레어 이상↑ ──
// 정가로 사기보다 픽업 날을 기다려 뽑게 만드는 장치. 전날과 같은 캐릭터는 피한다
export const PICKUP_RATES = { normal: 0.15, rare: 0.45, medium: 0.24, ultra: 0.13, critical: 0.03 };
const dayHash = (d) => { let h = 2166136261; for (const ch of `pickup:${d}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const prevDay = (d) => { const t = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)) - 864e5; return new Date(t).toISOString().slice(0, 10).replace(/-/g, ''); };
// 일주일 전부터 차례로 정해 와서 '전날(조정된 값)과 다르게'를 확실히 지킨다
function pickIdx(d, depth = 7) {
  let i = dayHash(d) % 4;
  if (depth > 0 && i === pickIdx(prevDay(d), depth - 1)) i = (i + 1 + ((dayHash(d) >>> 8) % 3)) % 4;
  return i;
}
export function pickupChar(date) { return ['lobi', 'coco', 'papa', 'mama'][pickIdx(date)]; }
export const MAX_SKIN_LEVEL = 5;
export const enhanceCost = (skin, level) => Math.max(150, Math.round(GRADE[skin.grade].price * 0.25)) * level;

// 스킨 → 능력치 보너스 (강화 레벨마다 공격 +3%)
export function skinStats(skinId, level = 1) {
  const g = GRADE[SKIN[skinId]?.grade || 'normal'];
  return {
    atk: g.atk + 0.03 * (level - 1), crit: g.crit, critMult: g.critMult, skill: g.skill, scale: g.scale,
  };
}

// ── 스킨 자동 효과 — 의상 콘셉트 그대로, 조건이 되면 알아서 발동 (강화 레벨 L = 1~5 에 따라 세짐) ──
export const SKIN_FX_INFO = {
  launch_boost: { icon: '🚀', name: '발사 부스터', desc: (L) => `발사 직후 로켓 점화 — ${(0.5 + 0.1 * L).toFixed(1)}초 동안 빠르고 곧게 날아간다` },
  radar:        { icon: '🚨', name: '사이렌 레이더', desc: (L) => `비행 내내 반경 ${130 + 20 * L} 안의 별 · 아이템을 끌어온다` },
  hero_punch:   { icon: '🦸', name: '히어로 펀치', desc: (L) => `행성에 닿는 순간 펀치 충격파 — 핵 피해 +${18 + 4 * L}%` },
  bats:         { icon: '🦇', name: '박쥐 분신', desc: (L, n) => `행성 근처에서 박쥐 ${n}마리가 갈라져 행성으로 돌진 (박쥐마다 핵 피해 ${25 + 3 * L}%)` },
  magic_star:   { icon: '🎩', name: '매직 스타', desc: (L) => `발사할 때 모자에서 별이 쏟아져 별 파워 +${6 + 2 * L}%로 출발` },
  bubble_shield:{ icon: '🫧', name: '비눗방울 방패', desc: (L) => `방어막·방벽에 ${L >= 4 ? 2 : 1}번까지 터지지 않고 퐁 튕겨 나온다` },
  glide:        { icon: '🦢', name: '우아한 활강', desc: (L) => `중력 ${18 + 2 * L}% 덜 받아 더 멀리, 더 평평하게 난다` },
};
// 스킨 id → [효과, 옵션] 목록. 노말은 기본 의상이라 효과 없음, 크리티컬은 효과 2개
const SKIN_FX = {
  lobi_rare: [['launch_boost']], lobi_medium: [['radar']], lobi_ultra: [['hero_punch']], lobi_critical: [['bats', 3], ['launch_boost']],
  coco_rare: [['launch_boost']], coco_medium: [['radar']], coco_ultra: [['hero_punch']], coco_critical: [['bats', 3], ['radar']],
  papa_rare: [['magic_star']], papa_medium: [['bubble_shield']], papa_ultra: [['bats', 2]], papa_critical: [['bats', 3], ['magic_star']],
  mama_rare: [['glide']], mama_medium: [['bubble_shield']], mama_ultra: [['bats', 2]], mama_critical: [['bats', 3], ['glide']],
};
// 장착 스킨의 효과 → { launch_boost: {L}, bats: {L, n}, ... }
export function skinFx(skinId, level = 1) {
  const out = {};
  for (const [id, n] of SKIN_FX[skinId] || []) out[id] = { L: level, n: n || 0 };
  return out;
}
// 화면 표시용 한 줄 설명
export function skinFxLines(skinId, level = 1) {
  return (SKIN_FX[skinId] || []).map(([id, n]) => { const f = SKIN_FX_INFO[id]; return { icon: f.icon, name: f.name, desc: f.desc(level, n) }; });
}

// ── 로그라이크 강화 카드 ─────────────────────────────
// group: growth(캐릭터 성장) · scale(크기) · power(위력)
// 로그라이크 카드 — '추가 장전'만 모두에게, 나머지는 카드에 붙은 캐릭터 한 명만 강화 (예: 거대화 : 코코)
//  한 명만 강해지는 대신 수치는 예전(모두 강화)의 약 2배
export const CARDS = [
  { id: 'extra_shot',   group: 'growth', name: '추가 장전',      desc: '스테이지마다 발사 +1',   icon: '🎯', global: true, apply: (m) => { m.extraShots += 1; } },
  { id: 'skill_power',  group: 'growth', name: '스킬 숙련',      desc: '스킬 위력 +50%',         icon: '✨', apply: (m) => { m.skill += 0.5; } },
  { id: 'pierce',       group: 'growth', name: '관통탄',         desc: '관통 +1',                icon: '🗡️', apply: (m) => { m.pierce += 1; } },
  { id: 'sling_power',  group: 'growth', name: '강한 고무줄',    desc: '발사 속도 +15%',         icon: '🪃', apply: (m) => { m.speed += 0.15; } },
  { id: 'double_skill', group: 'growth', name: '연속 스킬',      desc: '스킬이 한 번 더 자동 발동', icon: '🔁', rare: true, apply: (m) => { m.skillUses += 1; } },
  { id: 'coco_split',   group: 'growth', name: '더 많이!',       desc: '분열 +2발',              icon: '🎀', char: 'coco', apply: (m) => { m.cocoSplit += 2; } },
  { id: 'papa_blast',   group: 'growth', name: '더 크게 쿵!',    desc: '폭발 반경 +30%',         icon: '💥', char: 'papa', apply: (m) => { m.papaBlast += 0.3; } },
  { id: 'lobi_dash',    group: 'growth', name: '끝까지 돌진',    desc: '돌진 시간 +50%',         icon: '⚡', char: 'lobi', apply: (m) => { m.lobiDash += 0.5; } },
  { id: 'mama_boost',   group: 'growth', name: '풀 부스터',      desc: '부스터 +30%',            icon: '🚀', char: 'mama', apply: (m) => { m.mamaBoost += 0.3; } },
  { id: 'scale_up',     group: 'scale',  name: '몸집 키우기',    desc: '크기 +25%',              icon: '🎈', apply: (m) => { m.scale += 0.25; } },
  { id: 'giant',        group: 'scale',  name: '거대화',         desc: '크기 +45%',              icon: '🦖', rare: true, apply: (m) => { m.scale += 0.45; } },
  { id: 'power_up',     group: 'power',  name: '힘 세지기',      desc: '공격력 +40%',            icon: '💪', apply: (m) => { m.atk += 0.40; } },
  { id: 'crit_chance',  group: 'power',  name: '급소 노리기',    desc: '치명타 확률 +12%',       icon: '🎯', apply: (m) => { m.crit += 0.12; } },
  { id: 'crit_mult',    group: 'power',  name: '치명적인 한 방', desc: '치명타 배율 +0.7',       icon: '☄️', apply: (m) => { m.critMult += 0.7; } },
  { id: 'shockwave',    group: 'power',  name: '충격파',         desc: '착탄할 때 작은 충격파',  icon: '🌊', rare: true, apply: (m) => { m.shockwave += 1; } },
];
export const CARD = Object.fromEntries(CARDS.map((c) => [c.id, c]));

const zeroMods = () => ({ extraShots: 0, skill: 0, pierce: 0, speed: 0, skillUses: 0, cocoSplit: 0, papaBlast: 0, lobiDash: 0, mamaBoost: 0, scale: 0, atk: 0, crit: 0, critMult: 0, shockwave: 0 });
// mods.per[charId] 에 캐릭터별 강화가 쌓인다
export function freshMods() {
  return { ...zeroMods(), skillUses: 1, per: {} };
}
// 카드 적용: 모두용 카드면 공용 mods, 아니면 그 캐릭터 몫에
export function applyCard(mods, cardId, charId) {
  const c = CARD[cardId];
  if (c.global || !charId) { c.apply(mods); return; }
  mods.per ||= {};
  c.apply((mods.per[charId] ||= zeroMods()));
}
// 공용 + 캐릭터 몫을 합친 강화 수치
export function charMods(mods, charId) {
  const m = { ...zeroMods() }, per = mods.per?.[charId];
  for (const k of Object.keys(m)) m[k] = (mods[k] || 0) + (per?.[k] || 0);
  return m;
}

// ── 골드카드 (필살기) ─────────────────────────────────
// 3스테이지마다 카드 후보 한 장이 골드카드로 나온다. 캐릭터마다 5종, 한 캐릭터는 골드카드를 1장만 장착
// (이미 있으면 바꿀지 묻는다). 필살기 게이지는 모두가 함께 쓰는 하나 — 가득 차면 어떤 골드카드를 쓸지 고른다.
// 고른 필살기는 그 발사에 자동으로 발동 (1회용). 효과 구현: engine.js _applyUlt
export const ULT_MAX = 100, ULT_SHOT = 34, ULT_KILL = 4;
// 난이도 보정: 골드카드 1장마다 행성 핵 체력 +6% (최대 4장 = +24%).
//  측정해 보니 필살기 한 발 ≈ 일반 발사 2~3발어치 핵 피해 — 캐릭터마다 게이지가 따로 차면 4장일 때 스테이지당 1.5발쯤 쓰게 되어
//  그만큼을 일부만 되돌린다 (골드카드를 쓰는 맛은 남기고, 너무 쉬워지지 않게)
export const GOLD_CORE_K = 0.06;
// 필살기 게이지는 캐릭터(총알)마다 따로 — { lobi, coco, papa, mama }. 예전 저장(숫자 하나)은 모두에게 같은 값으로
export function normUlt(u) {
  const o = {};
  for (const c of ['lobi', 'coco', 'papa', 'mama']) { const v = typeof u === 'number' ? u : u && typeof u === 'object' ? u[c] : 0; o[c] = Math.max(0, Math.min(ULT_MAX, Math.round(+v || 0))); }
  return o;
}
export const GOLDS = [
  // 로비 — ⚡ 번개 · 속도 · 관통
  { id: 'lobi_rail',     char: 'lobi', icon: '⚡', name: '천둥 레일건',   desc: '핵을 향해 일직선 초고속 관통 — 꽂히는 순간, 지나온 길 전체가 번개 폭발로 줄줄이 터진다' },
  { id: 'lobi_blink',    char: 'lobi', icon: '💨', name: '전광석화',      desc: '번쩍! 번쩍! 외계인 사이를 순간이동하며 6마리를 베고, 마지막엔 핵 바로 앞에 나타나 꽂힌다' },
  { id: 'lobi_storm',    char: 'lobi', icon: '🌩️', name: '번개 폭풍',     desc: '번개를 두르고 날아간다 — 지나가는 내내 주변 외계인 · 지층에 번개가 쉴 새 없이 내리친다 (돌진 3회)' },
  { id: 'lobi_thunder',  char: 'lobi', icon: '🔱', name: '뇌신 강림',     desc: '행성에 꽂힌 로비가 피뢰침이 된다 — 하늘의 번개가 로비를 따라 내리치며 지층을 뚫고 핵까지, 닿는 순간 초거대 낙뢰' },
  { id: 'lobi_clone',    char: 'lobi', icon: '👥', name: '로비 군단',     desc: '로비 다섯이 부채꼴로 한꺼번에 발사 — 다섯 모두 번개 돌진!' },
  // 코코 — 💗 분열 · 증식 · 반짝반짝
  { id: 'coco_heart',    char: 'coco', icon: '💘', name: '하트 유도탄',   desc: '분열 +2발, 조각마다 하트 유도 미사일이 되어 지층을 뚫고 핵으로 날아간다' },
  { id: 'coco_fractal',  char: 'coco', icon: '🧬', name: '코코 대증식',   desc: '분열한 코코가 또 분열하고, 또 분열한다 — 3 → 9 → 27명의 코코가 행성을 뒤덮는다' },
  { id: 'coco_firework', char: 'coco', icon: '🎆', name: '별빛 대폭죽',   desc: '분열 +1발, 조각이 닿을 때마다 폭죽이 터지고, 튀어 나간 별 조각이 한 번 더 펑! 펑!' },
  { id: 'coco_rain',     char: 'coco', icon: '🌈', name: '코코 소나기',   desc: '분열하는 순간 작은 코코 12명으로 넓게 흩어져 소나기처럼 쏟아진다 — 닿는 곳마다 하트 폭발' },
  { id: 'coco_giant',    char: 'coco', icon: '🎀', name: '왕코코',        desc: '코코가 2.6배 왕코코로! 방벽을 부수고, 닿는 순간 거대 하트 충격파 — 분열 조각도 왕 크기' },
  // 아빠 — 💥 무게 · 폭발 · 지진
  { id: 'papa_mega',     char: 'papa', icon: '🍑', name: '초거대 엉덩방아', desc: '2.2배로 부푼 아빠가 행성에 쿵!! 3배 폭발 + 행성이 흔들려 붙어 있던 외계인이 전부 튕겨 날아간다' },
  { id: 'papa_quake',    char: 'papa', icon: '🌋', name: '대지 가르기',   desc: '쿵! 한 자리에서 행성 표면을 따라 폭발이 양쪽으로 한 바퀴 달려 나가 반대편에서 대폭발' },
  { id: 'papa_nuke',     char: 'papa', icon: '☢️', name: '핵 탄두',       desc: '유도 미사일이 되어 지층을 뚫고 핵에 꽂힌 뒤 행성 전체 대폭발' },
  { id: 'papa_bounce',   char: 'papa', icon: '🏀', name: '쿵쿵 바운스',   desc: '쿵! 터진 아빠가 다시 튀어 올라 점점 커지며 3번 더 쿵! 쿵! 쿵! — 떨어질 때마다 지각 폭발' },
  { id: 'papa_tank',     char: 'papa', icon: '🛡️', name: '불도저 아빠',   desc: '방어막 · 방벽을 부수며 밀고 들어간다 — 길 위의 외계인은 전부 들이받아 날려 버린다' },
  // 엄마 — 🚀 부스터 · 추적 · 보호
  { id: 'mama_hunt',     char: 'mama', icon: '🎯', name: '엄마는 다 보여', desc: '부스터로 외계인을 하나씩 끝까지 쫓아가 들이받는다 (최대 6마리), 마지막엔 핵으로 돌격' },
  { id: 'mama_orbital',  char: 'mama', icon: '🛰️', name: '궤도 폭격',     desc: '날아가는 동안 미니 유도 로켓 8발을 핵으로 연달아 쏜다 — 로켓마다 폭발' },
  { id: 'mama_hole',     char: 'mama', icon: '🌀', name: '엄마의 대청소', desc: '박힌 엄마가 그 자리에서 빙글빙글 회오리 청소기가 된다 — 행성의 외계인을 전부 빨아들이고 지층을 갈아 버린다' },
  { id: 'mama_shield',   char: 'mama', icon: '🫧', name: '엄마의 방패',   desc: '방어막 · 방벽에 3번까지 튕겨 나오고, 튕길 때마다 충격파 폭발 + 점점 더 세진다' },
  { id: 'mama_mega',     char: 'mama', icon: '🔥', name: '화염 부스터',   desc: '로켓 부스터 4연속 — 지나간 자리에 불길이 남아 지층과 외계인을 태운다' },
];
// 예전 골드카드 → 바뀐 카드 (이어하기 저장분 호환)
export const GOLD_RENAMED = { lobi_chain: 'lobi_storm', lobi_endless: 'lobi_blink', mama_magnet: 'mama_hunt', papa_meteor: 'papa_bounce' };
export const GOLD = Object.fromEntries(GOLDS.map((g) => [g.id, g]));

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
// 훈장 그림: 키글 꼬마 우주 경찰 훈장 (00~11 = 행성·우주비행사·원자·로켓 × 동·은·금)
export const ACH_MEDAL = {
  first_clear: '09', stage_5: '00', stage_10: '01', stage_20: '02', stage_30: '11', first_boss: '05',
  kills_100: '03', kills_500: '04', kills_2000: '08', score_50k: '10', score_200k: '11',
  skins_5: '06', skins_10: '07', skins_20: '08', critical_skin: '05', multikill_3: '04', last_shot: '10',
};
export const ACH = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

// ── 대서사시: 챕터 ────────────────────────────────
export const CHAPTERS = [
  // bg: /assets/kigle/bg/<bg>.jpg (공룡 · 우주 경찰 앱 배경), skyTop: 배경 위쪽이 모자랄 때 채우는 색
  // ground/groundDark: 물리 지면(y=720) 띠 색 — 배경 아래쪽 색에 맞춤, deck: 우주 챕터는 금속 갑판
  { name: '코코비 대륙 방어전', bg: 'ch1', skyTop: '#B34AFE', sky: ['#B34AFE', '#8FD3FF'], ground: '#8DB52A', groundDark: '#94781A',
    intro: '평화롭던 코코비 대륙 위로 정체불명의 우주 슬라임이 떨어졌다! 코코비 수호대, 새총에 탑승하라!' },
  { name: '얼음 둥지 탈환', bg: 'ch2', skyTop: '#007AFD', sky: ['#007AFD', '#B9E4FF'], ground: '#F2FAFF', groundDark: '#A9D4F5',
    intro: '침공군이 북쪽 빙하를 얼려 기지로 삼았다. 얼음 요새를 깨부수고 둥지를 되찾자!' },
  { name: '기계 요새 돌파', bg: 'ch3', skyTop: '#68FDCC', sky: ['#68FDCC', '#FFE6A0'], ground: '#FFC98F', groundDark: '#F2A267',
    intro: '사막 협곡에 외계 기계 요새가 솟았다. 철판 장갑과 쓰레기 로봇을 뚫어라!' },
  { name: '달 기지 탈환', bg: 'ch4', skyTop: '#003813', sky: ['#003813', '#2B6B3A'], ground: '#F3D28C', groundDark: '#C99A55',
    intro: '침공군이 코코비 달 기지를 점령했다. 수호대, 우주로 반격 개시!' },
  { name: '외계 모선 결전', bg: 'ch5', skyTop: '#510D3E', sky: ['#510D3E', '#831348'], ground: '#9C8CFF', groundDark: '#4A2C6E', deck: true,
    intro: '마침내 침공군의 모선. 합금 장갑 너머의 침공군 대장을 쓰러뜨리면 대륙에 평화가 돌아온다!' },
];
// 외계인 외형 (키글 우주 경찰 리그) — variant 는 스테이지 시드로 고른다
//   size: 히트박스 반지름 대비 그림 크기, anchor: bottom(땅에 선 적) / center(떠 있는 적)
export const ALIEN_LOOKS = {
  slime: { anchor: 'bottom', w: 2.7, variants: [
    { rig: 'slime_green', skins: ['color'], color: '#8BE04E' }, { rig: 'slime_blue', skins: ['color'], color: '#5BC8FF' },
    { rig: 'slime_yellow', skins: ['color'], color: '#FFD23A' }, { rig: 'slime_orange', skins: ['color'], color: '#FF9A3D' },
    { rig: 'slime_red', skins: ['color'], color: '#FF5A6E' },
  ], idle: 'idle', hit: 'dance' },
  drone: { anchor: 'center', w: 3.6, variants: [
    { rig: 'ufo', skins: ['ufo_0'], color: '#7FC8FF' }, { rig: 'ufo', skins: ['ufo_1'], color: '#FF6B5A' }, { rig: 'ufo', skins: ['ufo_2'], color: '#9BE86B' },
  ], idle: 'idle', die: 'crush', hurt: 'crush' },
  robot: { anchor: 'bottom', h: 4.6, variants: [
    { rig: 'thief_orange', color: '#FF9A3D' }, { rig: 'thief_pink', color: '#FF6BC8' }, { rig: 'thief_red', color: '#FF4A4A' },
  ], idle: 'idle', hit: 'surprise', hurt: 'surprise' },
  boss: { anchor: 'bottom', h: 3.1, variants: [
    { rig: 'villain', skins: ['pirate'], color: '#FF5AA8' }, { rig: 'villain', skins: ['mechanic'], color: '#7FE3FF' },
  ], idle: '01_trash/idle', hit: '01_trash/hit', angry: '01_trash/idle_angry', hurt: '02_cutsecne/cry' },
};
// 챕터마다 슬라임 색 · UFO 종류가 바뀐다 (3챕터 기계 요새는 쓰레기 로봇 드론)
export function alienVariant(kind, chapter, n) {
  const L = ALIEN_LOOKS[kind];
  if (kind === 'slime') return L.variants[(chapter - 1 + (n % 2)) % L.variants.length];
  if (kind === 'drone' && chapter === 3) return { rig: 'trash_robot', color: '#7FC8FF', w: 3.2 };
  return L.variants[n % L.variants.length];
}

export function chapterInfo(c) {
  if (c <= CHAPTERS.length) return CHAPTERS[c - 1];
  const base = { ...CHAPTERS[CHAPTERS.length - 1], bg: 'ch6', skyTop: '#002230', sky: ['#002230', '#00497A'], ground: '#7FE3FF', groundDark: '#123A6B' };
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
  drone: { name: '외계 UFO',    hp: 30,  r: 17, color: '#7FE3FF', dark: '#2F8FB0', score: 600, float: true },
  robot: { name: '우주 도둑',   hp: 90,  r: 22, color: '#FF9A3D', dark: '#8A4A1F', score: 800 },
  boss:  { name: '침공군 대장', hp: 60,  r: 56, color: '#FF5AA8', dark: '#8A1F5A', score: 5000 },
};
