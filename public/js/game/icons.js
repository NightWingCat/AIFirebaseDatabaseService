// 로그라이크 카드 아이콘 — 24×24 선 아이콘(SVG). 카드 효과를 한눈에 알아보게 (예: 치명타 확률 = 조준경)
// stroke 는 currentColor 라 배지 색(분류별) 위에 흰색으로 올라간다
const S = (body, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${body}</svg>`;
const F = 'fill="currentColor" stroke="none"';

export const CARD_ICONS = {
  // 추가 장전 — 탄알 셋 + 하나 더
  extra_shot: S(`<circle cx="4.5" cy="17.5" r="2.8"/><circle cx="11" cy="17.5" r="2.8"/><circle cx="17.5" cy="17.5" r="2.8" ${F}/><path d="M17.5 3v8M13.5 7h8"/>`),
  // 스킬 숙련 — 반짝이 별 셋
  skill_power: S(`<path ${F} d="M10 2.5l1.9 5.1 5.1 1.9-5.1 1.9L10 16.5l-1.9-5.1L3 9.5l5.1-1.9z"/><path ${F} d="M18.5 13l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z"/><path ${F} d="M5 16.5l.7 1.8 1.8.7-1.8.7L5 21.5l-.7-1.8-1.8-.7 1.8-.7z"/>`),
  // 관통탄 — 벽을 꿰뚫는 화살
  pierce: S('<path d="M10 3v18M14 3v18"/><path d="M10 8h4M10 13h4M10 18h4"/><path d="M2 12h20"/><path d="M18 8l4 4-4 4"/><path d="M2 9.5 4.5 12 2 14.5"/>'),
  // 강한 고무줄 — 팽팽한 새총 + 속도선
  sling_power: S('<path d="M8 21v-7"/><path d="M8 14 4.5 6M8 14l3.5-8"/><path d="M4.5 6 8 11l3.5-5"/><circle cx="8" cy="11" r="1.4" fill="currentColor"/><path d="M15 6h6M16.5 10h5M15 14h6"/>'),
  // 연속 스킬 — 되돌이 화살 둘
  double_skill: S('<path d="M4 11a8 8 0 0 1 13.7-5.6L20 8"/><path d="M20 3v5h-5"/><path d="M20 13a8 8 0 0 1-13.7 5.6L4 16"/><path d="M4 21v-5h5"/>'),
  // 코코: 분열 — 세 갈래
  coco_split: S('<circle cx="4.5" cy="12" r="2.5"/><path d="M7 12h6"/><path d="M13 12l7-6M13 12h8M13 12l7 6"/><path d="M17.5 4.5 20 6l-1 2.8M18.5 10l2.5 2-2.5 2M17.5 19.5 20 18l-1-2.8"/>'),
  // 아빠: 폭발 — 터지는 별
  papa_blast: S('<path d="M12 2.5l2 5 4.8-2.3-2.2 4.9 5 1.9-5 1.9 2.2 4.9-4.8-2.3-2 5-2-5-4.8 2.3 2.2-4.9-5-1.9 5-1.9L5.2 5.2 10 7.5z"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>'),
  // 로비: 돌진 — 번개
  lobi_dash: S('<path d="M13.5 2 5 13.5h6L9.5 22 19 9.5h-6.2z" fill="currentColor"/>'),
  // 엄마: 부스터 — 로켓
  mama_boost: S('<path d="M14.5 4.5c2.5-1.5 5-1.5 5-1.5s0 2.5-1.5 5l-6 6-3.5-3.5z"/><path d="M8.5 10.5 5 10l-2 2.5 4 .9"/><path d="M13.5 15.5 14 19l-2.5 2-.9-4"/><circle cx="15.5" cy="8.5" r="1.3"/><path d="M6.5 17.5 3 21M5 15.5l-2 2M8.5 19.5l-2 2"/>'),
  // 몸집 키우기 — 바깥으로 펼치는 화살표
  scale_up: S('<rect x="8" y="8" width="8" height="8" rx="2"/><path d="M3 8V3h5M3 3l4 4"/><path d="M21 8V3h-5M21 3l-4 4"/><path d="M3 16v5h5M3 21l4-4"/><path d="M21 16v5h-5M21 21l-4-4"/>'),
  // 거대화 — 작은 공 → 큰 공
  giant: S('<circle cx="4.5" cy="17" r="2.5"/><circle cx="15" cy="11" r="7"/><path d="M8 14.5 10 13"/><path d="M15 7.5v7M11.5 11h7"/>'),
  // 힘 세지기 — 망치
  power_up: S('<path d="M13.5 3.5 20.5 10.5"/><path d="M11 6l7 7"/><path d="M12.3 4.8l6.9 6.9-2.5 2.5-6.9-6.9z" fill="currentColor"/><path d="M12.5 11.5 3.5 20.5"/><path d="M4 2.5v3M2.5 4h3"/>'),
  // 급소 노리기(치명타 확률) — 조준경(크로스헤어)
  crit_chance: S('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
  // 치명적인 한 방(치명타 배율) — 조준경 + 폭발 표시
  crit_mult: S('<circle cx="10" cy="14" r="6.5"/><path d="M10 5.5v4M10 18.5v4M1.5 14h4M14.5 14h4"/><circle cx="10" cy="14" r="1.2" fill="currentColor"/><path d="M19 2v3.5M19 8.5V12M15.5 7H17M21 7h1.5"/><path d="M16.5 4.5 17.6 5.6M20.4 8.4l1.1 1.1M21.5 4.5l-1.1 1.1M17.6 8.4l-1.1 1.1"/>'),
  // 충격파 — 퍼지는 물결
  shockwave: S('<circle cx="12" cy="17" r="2" fill="currentColor"/><path d="M7.8 13.5a6 6 0 0 1 8.4 0"/><path d="M4.6 10.4a10.5 10.5 0 0 1 14.8 0"/><path d="M1.8 7.2a14.5 14.5 0 0 1 20.4 0"/><path d="M3 21h18"/>'),
};

export const cardIcon = (id) => CARD_ICONS[id] || S('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>');
