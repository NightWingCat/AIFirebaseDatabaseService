// 게임 화면 흐름 — 메뉴 · 런(로그라이크) · 카드 선택 · 결과 · 스킨/뽑기 · 랭킹 · 훈장 · Slack
import { cardIcon } from './icons.js';
import { drawCardArt } from './cardart.js';
import { playGacha } from './gachafx.js';
import { ready, checkAdmin, logout } from '../auth.js';
import { Game, drawCocobiFit, preloadBackgrounds } from './engine.js';
import { preloadRigs } from './sprites.js';
import { sfx, playBgm, preloadSfx, settings, setMute, chapterBgm } from './audio.js';
import { generateStage, MISSIONS } from './stagegen.js';
import { mergeDifficulty, stageParams } from './difficulty.js';
import { mulberry32, hash32, randomSeed } from './rng.js';
import {
  CHARACTERS, CHAR, SKIN, skinsOf, GRADE, CARDS, CARD, freshMods, applyCard, charMods, ACHIEVEMENTS, ACH, chapterInfo, skinStats, skinFxLines, enhanceCost, MAX_SKIN_LEVEL, SKINS, GACHA_COST, GRADES, PICKUP_RATES, DUP_REFUND,
  ACH_MEDAL, ALIEN_LOOKS, GOLDS, GOLD, GOLD_RENAMED, ULT_MAX, normUlt,
} from './data.js';
import {
  watchDifficulty, loadPlayer, settleRun, gacha, buySkin, enhanceSkin, equipSkin, fetchRankings, fetchMyRank, todayPickup, msToReset, createSlackLinkCode, shareToSlack, skinCount,
  checkpointRun, saveRunState, loadRunState, clearRunState, checkNickname, createPlayer, renameNickname, nickProblem, rankHidden,
} from './db.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const OVERLAYS = ['ov-menu', 'ov-cards', 'ov-result', 'ov-skins', 'ov-rank', 'ov-ach', 'ov-slack', 'ov-intro'];
let ultKey = '', ultWasReady = false; // 필살기 패널을 다시 그릴지 (상태가 바뀌었을 때만) · 막 쓸 수 있게 됐는지
const show = (id) => OVERLAYS.forEach((o) => ($(o).hidden = o !== id));
const hideAll = () => OVERLAYS.forEach((o) => ($(o).hidden = true));
const GAME_URL = 'https://kg-jsy-firebasedb.web.app';

let toastTimer;
function toast(msg, ms = 2400) {
  $('toast').textContent = msg; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => ($('toast').hidden = true), ms);
}

// ── 부팅 ─────────────────────────────────────────
const user = await ready;
if (!user) location.replace('/');
const isAdmin = await checkAdmin();
let run = null;         // 진행 중인 런
let currentLoadout = null;
let selectedChar = 'lobi';
let buffsFor = null;     // 왼쪽 아래(새총 곁) 카드 현황이 지금 보여 주는 캐릭터
let familyRaf = 0; // 메뉴 가족 애니메이션
let D = mergeDifficulty(null);
let firstConfig = true;
watchDifficulty((d) => {
  D = d;
  if (!firstConfig && run && !run.practice) toast('🛠️ 난이도 곡선이 갱신됐어요 — 다음 스테이지부터 적용');
  firstConfig = false;
});
// 키글 코코비 리소스: 스파인 리그 · 배경 · 효과음 (없으면 벡터 그림으로 대체되고 게임은 그대로 동작)
const UI = new URL('../../assets/kigle/ui/', import.meta.url).href;
const RIGS = [
  ...SKINS.map((s) => s.rig), 'police_robot', 'slime_pop', 'meteor', 'trash_robot',
  ...Object.values(ALIEN_LOOKS).flatMap((l) => l.variants.map((v) => v.rig)),
];
$('loading').textContent = '코코비 가족 부르는 중…';
preloadBackgrounds(['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6']);
preloadSfx();
let [pl] = await Promise.all([
  loadPlayer(),
  Promise.race([preloadRigs(RIGS), new Promise((r) => setTimeout(r, 15000))]),
]);

// 처음 온 유저: 닉네임부터 정한다 (중복 확인 → 등록). 예전부터 플레이한 유저는 이름 그대로
if (pl.needsNick) {
  $('loading').hidden = true;
  pl = await askNickname({ first: true, suggest: pl.suggest });
  $('loading').hidden = false;
}

// 게임오버 없이 나갔던 런이 있으면 마지막 스테이지부터 이어서 (카드·점수·골드 그대로)
const savedRun = await loadRunState(pl);

const game = new Game($('stage'), { onHud, onStageEnd, onSling: placeBuffs, onUlt: ultCutIn });
window.__game = game;
Object.defineProperty(window, '__run', { get: () => run }); // 테스트 · 디버그용 (읽기)

$('m-admin').hidden = !isAdmin;
buildPicker();
idleScene();
if (savedRun) run = restoreRun(savedRun); // 배경 장면을 깐 다음에 (런이 있으면 HUD 갱신이 카드 현황을 그리려 한다)
refreshMenu();
showMenu();
$('loading').hidden = true;
playBgm('menu');

// 관리자 미리보기: service.html?stage=N&seed=S
const qs = new URLSearchParams(location.search);
if (isAdmin && qs.get('stage')) {
  const s = Math.max(1, parseInt(qs.get('stage'), 10) || 1);
  run = newRun(Number(qs.get('seed')) || randomSeed(), true);
  run.stage = s;
  playStage();
}

// ── 메뉴 ─────────────────────────────────────────
function showMenu() { show('ov-menu'); animateFamily(); paintNick(); }

// ── 닉네임 ───────────────────────────────────────
// 메뉴 옆 빈 공간에 닉네임 패널 — 남는 공간 쪽에 [수정] 버튼. 좁은 화면이면 메뉴 위쪽에 한 줄로
function paintNick() {
  $('np-name').textContent = pl.name;
  placeNick();
}
function placeNick() {
  const np = $('nick-panel'), sec = $('ov-menu'), menu = sec.querySelector('.panel');
  if (sec.hidden) return;
  np.hidden = false;
  np.classList.remove('inline', 'flip');
  if (np.parentElement !== sec) sec.append(np);
  np.style.left = np.style.top = '';
  const W = sec.clientWidth, mL = menu.offsetLeft, mR = W - (menu.offsetLeft + menu.offsetWidth), w = np.offsetWidth;
  const side = mR >= mL ? 'right' : 'left', gap = Math.max(mL, mR);
  if (gap < w + 32) { // 옆에 자리가 없으면 메뉴 맨 위에 한 줄로
    np.classList.add('inline');
    menu.prepend(np);
    return;
  }
  // 메뉴 바깥쪽(빈 공간이 남는 쪽)에 수정 버튼
  np.classList.toggle('flip', side === 'left');
  np.style.left = `${side === 'right' ? menu.offsetLeft + menu.offsetWidth + (mR - w) / 2 : (mL - w) / 2}px`;
  np.style.top = `${Math.max(16, menu.offsetTop - sec.scrollTop + 8)}px`;
}
window.addEventListener('resize', () => !$('ov-menu').hidden && placeNick());
$('np-edit').onclick = () => askNickname({ first: false }).then(() => { refreshMenu(); paintNick(); });

// 닉네임 정하기 / 바꾸기 창. first=true 면 닫을 수 없고, 정하면 새 플레이어를 돌려준다
function askNickname({ first, suggest = '' }) {
  return new Promise((resolve) => {
    const ov = $('ov-nick'), inp = $('nk-input'), msg = $('nk-msg'), ok = $('nk-ok'), chk = $('nk-check');
    let checked = null; // 중복 확인을 통과한 닉네임
    $('nk-title').textContent = first ? '닉네임을 정해 주세요' : '닉네임 바꾸기';
    $('nk-sub').textContent = first ? '랭킹에 이 이름으로 올라가요. 다른 대원과 같은 이름은 쓸 수 없어요.' : `지금 닉네임: ${pl.name}`;
    $('nk-cancel').hidden = first;
    ok.textContent = first ? '이 닉네임으로 시작' : '이 닉네임으로 바꾸기';
    inp.value = first ? String(suggest).replace(/[^0-9A-Za-z가-힣_]/g, '').slice(0, 12) : '';
    const say = (t, kind = '') => { msg.textContent = t; msg.className = `nk-msg ${kind}`; };
    const sync = () => { ok.disabled = !checked || checked !== inp.value.trim(); };
    say('중복 확인을 눌러 주세요');
    sync();
    ov.hidden = false;
    setTimeout(() => inp.focus(), 50);
    inp.oninput = () => {
      const bad = inp.value.trim() ? nickProblem(inp.value) : null;
      if (checked && checked !== inp.value.trim()) checked = null;
      say(bad || (checked ? '사용할 수 있는 닉네임이에요!' : '중복 확인을 눌러 주세요'), bad ? 'err' : checked ? 'ok' : '');
      sync();
    };
    inp.onkeydown = (e) => { if (e.key === 'Enter') (ok.disabled ? chk : ok).click(); };
    chk.onclick = async () => {
      const n = inp.value.trim();
      if (!first && n === pl.name) { say('지금 쓰고 있는 닉네임이에요', 'err'); return; }
      chk.disabled = true; say('확인하는 중…');
      try {
        const r = await checkNickname(n);
        checked = r.ok ? n : null;
        say(r.msg, r.ok ? 'ok' : 'err');
        sfx(r.ok ? 'star' : 'land', { vol: 0.5 });
      } catch (e) { say(`확인 실패: ${e.code || e.message}`, 'err'); }
      chk.disabled = false; sync();
    };
    const close = (v) => { ov.hidden = true; inp.oninput = inp.onkeydown = chk.onclick = ok.onclick = $('nk-cancel').onclick = null; resolve(v); };
    $('nk-cancel').onclick = () => close(null);
    ok.onclick = async () => {
      const n = inp.value.trim();
      ok.disabled = true; say('저장하는 중…');
      try {
        if (first) close(await createPlayer(n));
        else { await renameNickname(pl, n); sfx('clear', { vol: 0.5 }); close(n); }
      } catch (e) { checked = null; say(e.message || e.code, 'err'); sync(); }
    };
  });
}

// 메뉴 상단: 장착한 스킨의 코코비 가족이 실제 앱 애니메이션으로 서 있다
function animateFamily() {
  cancelAnimationFrame(familyRaf);
  const cv = $('menu-family'), ctx = cv.getContext('2d');
  const t0 = performance.now();
  const tick = (now) => {
    if ($('ov-menu').hidden) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    const w = cv.width / CHARACTERS.length;
    CHARACTERS.forEach((c, i) => {
      ctx.save(); ctx.translate(i * w, 0);
      const kid = c.id === 'lobi' || c.id === 'coco';
      const h = cv.height * (kid ? 0.8 : 1);
      ctx.translate(0, cv.height - h); // 발끝을 맞춘다
      drawCocobiFit(ctx, SKIN[pl.equipped[c.id]], w, h, { time: now - t0 + i * 170 });
      ctx.restore();
    });
    familyRaf = requestAnimationFrame(tick);
  };
  familyRaf = requestAnimationFrame(tick);
}

function refreshMenu() {
  $('menu-name').textContent = pl.name;
  $('menu-best').textContent = pl.stats.bestStage;
  $('menu-gold').textContent = fmt(pl.gold);
  $('hud-gold').textContent = fmt(pl.gold);
  $('m-resume').hidden = !run;
  $('m-resume').textContent = run?.restored ? `▶ 이어하기 — STAGE ${run.stage}부터 (카드 ${run.cards.length}장)` : '▶ 이어서 하기';
  $('m-quit').hidden = !run;
  $('m-start').textContent = run ? '🚀 새로 출격 (현재 런 포기)' : '🚀 출격 (1스테이지부터)';
}

function idleScene() {
  // 메뉴 뒤 배경으로 1스테이지 풍경을 보여 준다
  const st = generateStage(20261202, 1, D);
  game.start(st, { mods: freshMods(), skins: equippedSkins(), shots: 3, charId: selectedChar });
  game.paused = false;
  setPlayUi(false);
}

$('m-start').onclick = () => {
  if (run && !run.practice && !confirmQuit()) return;
  if (run && !run.practice) settleQuietly(run); // 포기한 런도 기록은 정산
  run = newRun(randomSeed(), false);
  saveRunState(pl, run).catch((e) => console.warn('[run] 저장 실패', e.code || e.message));
  playStage();
};
$('m-resume').onclick = () => {
  if (run?.restored) { run.restored = false; playStage(); return; } // 다시 접속해서 이어하기
  hideAll(); game.paused = false;
};
$('m-quit').onclick = () => { if (run) endRun('quit'); };
$('btn-pause').onclick = () => { game.paused = true; refreshMenu(); showMenu(); };
$('m-logout').onclick = () => logout();
$('m-skins').onclick = () => openSkins();
$('m-rank').onclick = () => openRank('bestScore');
$('m-ach').onclick = () => openAch();
$('m-slack').onclick = () => { $('slack-msg').textContent = ''; show('ov-slack'); };
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => { refreshMenu(); showMenu(); }));

// ── 사운드 ───────────────────────────────────────
// 버튼 기본 클릭음 (data-sfx 가 있는 버튼은 각자 효과음을 낸다)
document.addEventListener('click', (e) => {
  const b = e.target.closest('button, a.btn');
  if (b && !b.dataset.sfx && !b.disabled) sfx('click');
}, true);
function paintSound() {
  $('m-sfx').textContent = settings.sfx ? '🔊 효과음 켜짐' : '🔇 효과음 꺼짐';
  $('m-bgm').textContent = settings.bgm ? '🎵 배경음 켜짐' : '🎵 배경음 꺼짐';
  $('m-sfx').setAttribute('aria-pressed', settings.sfx); $('m-bgm').setAttribute('aria-pressed', settings.bgm);
  $('m-sfx').classList.toggle('off', !settings.sfx); $('m-bgm').classList.toggle('off', !settings.bgm);
  $('btn-sound').textContent = settings.sfx || settings.bgm ? '🔊' : '🔇';
}
$('m-sfx').onclick = () => { setMute('sfx', !settings.sfx); paintSound(); };
$('m-bgm').onclick = () => { setMute('bgm', !settings.bgm); paintSound(); };
// 휴대폰: 화면 방식 (PC 화면 그대로 축소 ↔ 모바일 화면) — viewfit.js
const VIEW = window.cocobiView;
function paintView() {
  const b = $('m-view');
  b.hidden = !VIEW?.phone;
  if (b.hidden) return;
  const pc = VIEW.mode() === 'pc';
  b.textContent = pc ? '🖥 PC 화면 (가로)' : '📱 모바일 화면';
  b.title = pc ? '누르면 모바일 화면으로' : '누르면 PC 화면으로 (가로로 돌려서)';
}
$('m-view').onclick = () => { VIEW.set(VIEW.mode() === 'pc' ? 'mobile' : 'pc'); paintView(); };
paintView();
$('btn-sound').onclick = () => { const on = !(settings.sfx || settings.bgm); setMute('sfx', on); setMute('bgm', on); paintSound(); };
paintSound();
const confirmQuit = () => true; // 런 도중 새 출격 = 현재 런 포기 (기록은 정산)

// ── 런 ───────────────────────────────────────────
function newRun(seed, practice) {
  return {
    seed, stage: 1, score: 0, kills: 0, gold: 0, cards: [], golds: [], ult: normUlt(0), mods: freshMods(), stars: 0, bossKills: 0, bestMultiKill: 0, lastShotClears: 0,
    startedAt: Date.now(), practice, syncedKills: 0, prevBestStage: pl.stats.bestStage,
  };
}
// 저장해 둔 런 → 카드를 순서대로 다시 적용해 강화 상태까지 되살린다
function restoreRun(d) {
  const r = newRun(d.seed, false);
  for (const k of ['stage', 'score', 'kills', 'gold', 'ult', 'stars', 'bossKills', 'bestMultiKill', 'lastShotClears', 'startedAt', 'syncedKills', 'prevBestStage']) if (d[k] != null) r[k] = d[k];
  { // 예전 골드카드는 바뀐 카드로, 캐릭터마다 1장만 (나중에 받은 것)
    const by = {};
    for (const id0 of d.golds || []) { const id = GOLD_RENAMED[id0] || id0; if (GOLD[id]) by[GOLD[id].char] = id; }
    r.golds = Object.values(by);
  }
  r.ult = normUlt(d.ult); // 캐릭터마다 따로 (예전 저장은 숫자 하나)
  for (const e of d.cards || []) {
    const [id, ch] = e.split('@');
    if (!CARD[id]) continue;
    applyCard(r.mods, id, ch || null);
    r.cards.push(e);
  }
  r.restored = true; // 아직 스테이지를 깔지 않았다 — [이어하기]로 시작
  return r;
}
const runSummary = (r, result) => ({
  seed: r.seed, stageReached: r.stage, score: r.score, kills: r.kills, goldEarned: r.gold, cards: r.cards, result,
  startedAt: r.startedAt, bossKills: r.bossKills, bestMultiKill: r.bestMultiKill, lastShotClears: r.lastShotClears,
  syncedKills: r.syncedKills, prevBestStage: r.prevBestStage,
});
function settleQuietly(r) {
  settleRun(pl, runSummary(r, 'quit')).then(refreshMenu).catch((e) => { console.warn('[run] 정산 실패', e.code || e.message); clearRunState(pl); });
}

function equippedSkins() {
  return Object.fromEntries(CHARACTERS.map((c) => {
    const id = pl.equipped[c.id];
    return [c.id, { skinId: id, level: pl.skins[id]?.level || 1 }];
  }));
}

function playStage() {
  const P = stageParams(run.stage, D);
  const chapterStart = run.stage === 1 || (run.stage - 1) % D.chapterLength === 0;
  const go = () => {
    hideAll();
    const st = generateStage(run.seed, run.stage, D);
    currentLoadout = { mods: run.mods, skins: equippedSkins(), shots: P.shots + run.mods.extraShots, charId: selectedChar, ult: run.ult || 0, golds: run.golds || [] };
    ultKey = '';
    game.start(st, currentLoadout);
    game.paused = false;
    setPlayUi(true);
    game._emitHud(); // HUD 가 보인 다음 한 번 더 (필살기 패널 등)
    $('hud-gold').textContent = `+${fmt(run.gold)}`; // 이번 런에서 번 골드 (런 종료 시 적립)
    $('hud-stage').textContent = `STAGE ${run.stage}`;
    const M = MISSIONS[st.mission] || MISSIONS.classic;
    $('hud-chapter').textContent = `${M.icon} ${M.name}${P.boss ? ' · 👾 보스' : ''} · ${chapterInfo(P.chapter).name}`;
    playBgm(chapterBgm(P.chapter, P.boss));
    if (P.boss) { toast('⚠️ 보스 스테이지 — 침공군 대장을 물리쳐라!', 3000); sfx('boss_warn'); }
    else if (run.practice) toast(`🛠️ 관리자 미리보기 · 시드 ${run.seed}`, 3000);
  };
  if (chapterStart && !run.practice) {
    const ch = chapterInfo(P.chapter);
    $('intro-eyebrow').textContent = `CHAPTER ${P.chapter}`;
    $('intro-title').textContent = ch.name;
    $('intro-text').textContent = ch.intro;
    $('intro-go').onclick = go;
    game.paused = true;
    show('ov-intro');
    sfx('intro');
  } else go();
}

function onStageEnd(res) {
  if (!run) return; // 메뉴 배경 장면
  const P = stageParams(run.stage, D);
  run.score += res.score;
  run.kills += res.kills;
  run.bossKills += res.bossKills;
  run.bestMultiKill = Math.max(run.bestMultiKill, res.bestMultiKill);
  run.ult = normUlt(res.ult); // 캐릭터마다의 필살기 게이지는 다음 스테이지로 이어진다
  if (res.cleared && res.lastShotClear) run.lastShotClears++;
  if (!res.cleared) { sfx('fail'); setTimeout(() => endRun('fail'), 600); return; }
  sfx('clear'); setTimeout(() => sfx('firework'), 350);

  const nStars = (res.rating || [true]).filter(Boolean).length;
  run.stars += nStars;
  const bonus = 1000 * run.stage + res.shotsLeft * 1500 + nStars * 500;
  const gold = P.gold + res.shotsLeft * 10 + (nStars - 1) * 10;
  run.score += bonus;
  run.gold += gold;
  $('hud-score').textContent = fmt(run.score);
  $('hud-gold').textContent = `+${fmt(run.gold)}`;
  setTimeout(() => showCards(bonus, gold, res), 300);
}

function showCards(bonus, gold, res) {
  setPlayUi(false);
  $('clear-eyebrow').textContent = `STAGE ${run.stage} CLEAR`;
  $('clear-title').textContent = run.stage % D.chapterLength === 0 ? '침공군 대장 격파!' : '스테이지 클리어!';
  $('clear-sub').textContent = `클리어 보너스 +${fmt(bonus)}점 · 🪙 +${gold} · 남은 발사 ${res.shotsLeft} · 누적 ${fmt(run.score)}점`;
  // 별 3개: 땅! 땅! 땅! 박힌 다음 카드가 펼쳐진다
  const rating = res.rating || [true, false, false];
  const conds = [
    '행성 파괴',
    `${res.shotGoal ?? res.need}발 안에 (${res.used ?? '?'}발)`,
    `별 ${res.starGoal ?? 0}개 모으기 (${res.starGot ?? 0}개)`,
  ];
  const starBox = $('clear-stars');
  starBox.innerHTML = '';
  rating.forEach((on, i) => {
    const el = document.createElement('div');
    el.className = `cstar${on ? ' on' : ''}`;
    el.innerHTML = `<span class="s">★</span><small></small>`;
    el.querySelector('small').textContent = conds[i];
    starBox.append(el);
    setTimeout(() => {
      el.classList.add('stamp');
      if (on) { sfx('planet_hit', { vol: 0.9, rate: 0.9 + i * 0.15 }); sfx('star', { vol: 0.7, rate: 1 + i * 0.12 }); }
      else sfx('land', { vol: 0.5 });
      if (on) {
        const p = $('ov-cards').querySelector('.panel'); p.classList.remove('thud'); void p.offsetWidth; p.classList.add('thud');
        // 빵! — 충격 고리 + 사방으로 튀는 반짝이
        const fx = document.createElement('div'); fx.className = 'sburst';
        fx.innerHTML = '<span class="ring"></span><span class="flash"></span>';
        for (let k = 0; k < 14; k++) {
          const sp = document.createElement('i'), a = (k / 14) * Math.PI * 2 + Math.random() * 0.3, d = 60 + Math.random() * 50;
          sp.style.setProperty('--x', `${Math.cos(a) * d}px`); sp.style.setProperty('--y', `${Math.sin(a) * d}px`);
          sp.style.setProperty('--c', ['#FFE45C', '#FFFFFF', '#FFB000', '#7FE3FF'][k % 4]);
          fx.append(sp);
        }
        el.append(fx);
        setTimeout(() => fx.remove(), 900);
      }
      if (i === 2 && rating.every(Boolean)) {
        // 별 셋 다! — PERFECT 배너
        setTimeout(() => {
          const b = document.createElement('div'); b.className = 'perfect'; b.textContent = 'PERFECT!';
          starBox.append(b);
          sfx('firework', { vol: 0.8 }); sfx('clear', { vol: 0.6, rate: 1.2 });
        }, 260);
      }
    }, 350 + i * 420);
  });
  const picks = drawCards();
  const goldRound = picks.some((x) => x.card.gold);
  $('ov-cards').classList.toggle('gold-round', goldRound);
  $('ov-cards').querySelector('.panel .hint').textContent = goldRound
    ? '✨ 골드카드 찬스! 필살기 골드카드를 하나 골라요 (캐릭터마다 1장 — 이미 있으면 바꿀지 물어봐요)'
    : '강화 카드를 하나 골라 다음 스테이지로! (카드에 그려진 캐릭터만 강해져요)';
  const box = $('cards');
  box.innerHTML = '';
  box.classList.remove('show', 'has-pick');
  const label = { growth: '캐릭터 성장', scale: '크기', power: '위력' };
  // 👍 추천: 카드 현황의 '카드 부족' 캐릭터 카드 (골드카드는 아직 골드카드가 없는 캐릭터)
  const { low } = cardCounts();
  const recOf = (c, char) => !char ? null
    : c.gold ? (!(run.golds || []).some((id) => GOLD[id].char === char) && (run.golds || []).length ? '골드카드 없음' : null)
    : low.has(char) ? '카드 부족' : null;
  const addRec = (b, why) => {
    if (!why) return;
    b.classList.add('rec');
    const t = document.createElement('span'); t.className = 'rec-tag';
    t.innerHTML = `<strong>👍 추천</strong><small>${why}</small>`; // <b> 는 카드 제목이 쓴다
    b.querySelector('.art').append(t);
  };
  picks.forEach(({ card: c, char }, k) => {
    const ch = char ? CHAR[char] : null;
    const b = document.createElement('button');
    if (c.gold) { // 골드카드 — 필살기
      b.className = 'card gold';
      b.style.setProperty('--d', `${k * 0.09}s`);
      b.style.setProperty('--cc', ch.color);
      b.dataset.sfx = 'card';
      b.innerHTML = `<span class="g-rib">ULTIMATE</span>
        <div class="art"><canvas width="220" height="150"></canvas><span class="who"></span></div>
        <span class="grp gold">골드카드 · 필살기 1회용</span><b></b><p></p><span class="g-shine"></span><span class="g-rays"></span>`;
      b.querySelector('b').textContent = `${c.name} : ${ch.name}`;
      b.querySelector('p').textContent = c.desc;
      b.querySelector('.who').textContent = `${ch.name} 필살기`;
      const job = { cv: b.querySelector('canvas'), gold: true, icon: c.icon, look: SKIN[pl.equipped[ch.id]] || SKIN[`${ch.id}_normal`] };
      b._art = job;
      cardArt(job);
      addRec(b, recOf(c, char));
      const cur = (run.golds || []).find((id) => GOLD[id].char === ch.id);
      if (cur) { // 이미 장착 중인 골드카드가 있으면 카드에 표시
        const tag = document.createElement('span'); tag.className = 'g-swap';
        tag.textContent = `교체: ${GOLD[cur].icon} ${GOLD[cur].name}`;
        b.append(tag);
      }
      const pick = () => {
        sfx('card'); sfx('star', { vol: 0.6, rate: 0.8 });
        picked = { c, char, el: b, swap: cur || null };
        for (const x of box.children) x.classList.toggle('picked', x === b);
        previewParty(c, char);
        box.classList.add('has-pick');
        const btn = $('card-confirm');
        btn.disabled = false;
        btn.textContent = cur ? `최종 선택 — ✨ ${ch.name} 필살기 교체: ${GOLD[cur].icon} → ${c.icon} ${c.name}` : `최종 선택 — ✨ ${b.querySelector('b').textContent}`;
      };
      b.onclick = () => {
        if (!box.classList.contains('show') || picked?.done) return;
        if (picked?.el === b) return;
        if (cur) askGoldSwap(ch, GOLD[cur], c).then((ok) => { if (ok && !picked?.done) pick(); });
        else pick();
      };
      box.append(b);
      return;
    }
    b.className = `card ${c.group}${c.rare ? ' rare' : ''}`;
    b.style.setProperty('--d', `${k * 0.09}s`);
    if (ch) b.style.setProperty('--cc', ch.color);
    b.dataset.sfx = 'card';
    b.innerHTML = `<span class="ic ${c.group}">${cardIcon(c.id)}</span>
      <div class="art"><canvas width="220" height="150"></canvas><span class="who"></span></div>
      <span class="grp ${c.group}">${label[c.group]}${c.rare ? ' · 희귀' : ''}</span><b></b><p></p>`;
    b.querySelector('b').textContent = ch ? `${c.name} : ${ch.name}` : c.name;
    b.querySelector('p').textContent = ch ? `${ch.name}만 ${c.desc}` : `모두 ${c.desc}`;
    b.querySelector('.who').textContent = ch ? `${ch.name} 전용` : '코코비 가족 모두';
    const cv = b.querySelector('canvas');
    const lookOf = (id) => SKIN[pl.equipped[id]] || SKIN[`${id}_normal`];
    const job = { cv, id: c.id, look: ch ? lookOf(ch.id) : null, family: CHARACTERS.map((cc) => lookOf(cc.id)) };
    b._art = job;
    cardArt(job);
    addRec(b, recOf(c, char));
    // 탭하면 고르기만 — [최종 선택]을 눌러야 확정
    b.onclick = () => {
      if (!box.classList.contains('show') || picked?.done) return;
      sfx('card');
      picked = { c, char, el: b };
      for (const x of box.children) x.classList.toggle('picked', x === b);
      previewParty(c, char);
      box.classList.add('has-pick');
      const btn = $('card-confirm');
      btn.disabled = false;
      btn.textContent = `최종 선택 — ${b.querySelector('b').textContent}`;
    };
    box.append(b);
  });
  let picked = null;
  const btn = $('card-confirm');
  btn.disabled = true;
  btn.textContent = '카드를 골라 주세요';
  // 넘기기: 골드카드 3장이 모두 '이미 골드카드를 장착한 캐릭터' 것일 때만 (바꾸고 싶지 않으면 지금 카드 그대로 다음 스테이지로)
  //  — 골드카드가 없는 캐릭터의 카드가 한 장이라도 있거나, 일반 카드가 섞였으면 넘기기 없음
  $('card-skip')?.remove();
  const hasGold = (ch) => (run.golds || []).some((id) => GOLD[id].char === ch);
  if (picks.length && picks.every(({ card, char }) => card.gold && hasGold(char))) {
    const sk = document.createElement('button');
    sk.id = 'card-skip'; sk.type = 'button'; sk.className = 'ghost card-skip';
    sk.textContent = '넘기기 — 지금 골드카드 그대로';
    btn.after(sk);
    sk.onclick = () => {
      if (picked?.done || !box.classList.contains('show')) return;
      picked = { done: true };
      btn.disabled = true; sk.disabled = true;
      sfx('select', { vol: 0.6 });
      run.stage++;
      const cp = run.practice ? null : checkpointRun(pl, run).catch((e) => { console.warn('[run] 중간 저장 실패', e.code || e.message); return null; });
      fadeTo(() => {
        playStage();
        cp?.then((r) => r && setTimeout(() => showRankUp(r), 700));
      });
    };
  }
  btn.onclick = () => {
    if (!picked || picked.done) return;
    picked.done = true;
    btn.disabled = true;
    if (picked.c.gold) {
      if (!run.golds.length) run.ult = { ...normUlt(run.ult), [picked.c.char]: ULT_MAX }; // 첫 골드카드는 그 캐릭터 게이지를 가득 — 바로 써 볼 수 있게
      run.golds = run.golds.filter((id) => GOLD[id].char !== picked.c.char); // 캐릭터마다 1장 — 있던 건 교체
      run.golds.push(picked.c.id);
    } else {
      applyCard(run.mods, picked.c.id, picked.char);
      run.cards.push(picked.char ? `${picked.c.id}@${picked.char}` : picked.c.id);
    }
    run.stage++;
    // 게임오버 전이라도 랭킹 중간 저장 + 이어하기 저장 → 다음 스테이지가 깔리면 순위 변화를 보여 준다
    const cp = run.practice ? null : checkpointRun(pl, run).catch((e) => { console.warn('[run] 중간 저장 실패', e.code || e.message); return null; });
    cardGet(picked.el, () => fadeTo(() => {
      playStage();
      cp?.then((r) => r && setTimeout(() => showRankUp(r), 700));
    }));
  };
  setTimeout(() => {
    box.classList.add('show'); sfx('card', { vol: 0.5 });
    // 골드카드는 한 장씩 — 카드가 나타나는 바로 그 순간에 팡! (같은 프레임 · 같은 간격)
    [...box.querySelectorAll('.card.gold')].forEach((el, i) => setTimeout(() => requestAnimationFrame(() => goldReveal(el)), 150 + i * 340));
  }, 350 + 3 * 420 + 250);
  renderParty(picks);
  show('ov-cards');
}
// 카드 썸네일 애니메이션 — 화면에 붙어 있는 캔버스만 그린다
const artJobs = new Set();
let artRaf = 0;
function cardArt(job) {
  artJobs.add(job);
  if (artRaf) return;
  const t0 = performance.now();
  const tick = () => {
    const t = performance.now() - t0;
    for (const j of artJobs) {
      if (!j.cv.isConnected || !j.cv.offsetParent) { artJobs.delete(j); continue; } // 닫힌 창은 그만
      if (j.gold) drawGoldArt(j.cv.getContext('2d'), j.cv.width, j.cv.height, j, t);
      else drawCardArt(j.cv.getContext('2d'), j.cv.width, j.cv.height, j.id, j.look, j.family, t);
    }
    artRaf = artJobs.size ? requestAnimationFrame(tick) : 0;
  };
  artRaf = requestAnimationFrame(tick);
}
// 카드 획득! (짜잔) — 고른 카드가 가운데로 커지며 빛줄기 · 반짝이
function cardGet(src, done) {
  const host = $('ov-cards').parentElement;
  const wrap = document.createElement('div');
  wrap.className = 'card-get';
  const card = src.cloneNode(true);
  card.classList.remove('picked');
  card.removeAttribute('style');
  card.style.setProperty('--cc', src.style.getPropertyValue('--cc') || '#FFC34A');
  card.classList.add('real'); // 세로로 긴 실물 트레이딩 카드
  const c1 = card.querySelector('canvas');
  if (c1) { c1.width = 220; c1.height = 250; } // 그림 칸도 세로로 길게
  if (src._art) cardArt({ ...src._art, cv: c1 }); // 획득 연출 카드도 계속 움직인다
  const holo = document.createElement('span'); holo.className = 'holo'; card.append(holo);
  wrap.innerHTML = '<div class="rays"></div><div class="cg-title">카드 획득!</div>';
  const stage = document.createElement('div'); stage.className = 'cg-stage'; stage.append(card);
  wrap.append(stage);
  for (let i = 0; i < 18; i++) {
    const sp = document.createElement('i');
    sp.className = 'spark';
    const a = (i / 18) * Math.PI * 2, d = 160 + Math.random() * 140;
    sp.style.setProperty('--x', `${Math.cos(a) * d}px`); sp.style.setProperty('--y', `${Math.sin(a) * d}px`);
    sp.style.setProperty('--dl', `${0.25 + Math.random() * 0.2}s`);
    wrap.append(sp);
  }
  host.append(wrap);
  $('ov-cards').hidden = true; // 뒤의 카드 고르기 창은 닫는다
  sfx('grow', { vol: 0.8 });
  setTimeout(() => { sfx('clear', { vol: 0.7 }); sfx('star', { vol: 0.8, rate: 1.3 }); }, 260);
  setTimeout(() => { wrap.classList.add('out'); done(); }, 2000);
  setTimeout(() => wrap.remove(), 2900);
}
// 화면을 어둡게 덮었다가(페이드 아웃) 다음 장면을 깔고 다시 밝게(페이드 인)
function fadeTo(next) {
  const host = $('ov-cards').parentElement;
  let f = host.querySelector('.fader');
  if (!f) { f = document.createElement('div'); f.className = 'fader'; host.append(f); }
  requestAnimationFrame(() => f.classList.add('on'));
  setTimeout(() => {
    next();
    setTimeout(() => f.classList.remove('on'), 120);
  }, 480);
}
// 카드 고르기 아래 별도 프레임: 캐릭터별 카드 현황 — 누구 카드를 고를지 판단용
//  얼굴 · 카드 수 · 받은 카드 아이콘(×k) · 합계 강화 · [이번 후보 / 카드 부족] · 고른 카드를 받으면 어떻게 바뀌는지 미리보기
let partyCtx = null;
// 캐릭터마다 받은 일반 카드 수 + 카드가 가장 적은 캐릭터들 (다른 캐릭터보다 적을 때만 = '카드 부족')
function cardCounts() {
  const byChar = {};
  for (const e of run.cards) { const [id, ch] = e.split('@'); if (ch) ((byChar[ch] ||= new Map()).set(id, ((byChar[ch].get(id)) || 0) + 1)); }
  const counts = CHARACTERS.map((c) => [...(byChar[c.id]?.values() || [])].reduce((a, b) => a + b, 0));
  const lo = Math.min(...counts), uneven = lo < Math.max(...counts);
  const low = new Set(uneven ? CHARACTERS.filter((c, i) => counts[i] === lo).map((c) => c.id) : []);
  return { byChar, counts, lo, uneven, low };
}
function partyStats(per) {
  return BUFF_STATS.filter(([k]) => k !== 'extraShots' && Math.abs(per[k] || 0) > 1e-6).map(([k, label, f]) => ({ k, label, v: per[k], f }));
}
const statTxt = (s, v = s.v) => { const t = s.f(Math.abs(v)); return t.startsWith('×') ? t : `${v < 0 ? '−' : '+'}${t}`; };
function renderParty(picks) {
  const box = $('party');
  const offered = new Set(picks.flatMap(({ card, char }) => (card.global ? CHARACTERS.map((c) => c.id) : [char])));
  const { byChar, counts, lo, uneven } = cardCounts();
  const glob = run.cards.filter((e) => !e.includes('@')).length;
  box.innerHTML = `<div class="pf-head"><b>캐릭터별 카드 현황</b><span>테두리 = 이번에 받을 수 있는 캐릭터 · 카드를 고르면 바뀌는 능력치가 미리 보여요</span>${glob ? `<em>모두에게: 추가 장전 ×${glob}</em>` : ''}</div><div class="pf-grid"></div>`;
  const grid = box.querySelector('.pf-grid');
  CHARACTERS.forEach((c, i) => {
    const per = run.mods.per?.[c.id] || {};
    const sk = SKIN[pl.equipped[c.id]], g = sk && sk.grade !== 'normal' ? GRADE[sk.grade] : null;
    const el = document.createElement('div');
    el.className = `pf-col${offered.has(c.id) ? ' offer' : ''}`;
    el.dataset.id = c.id;
    el.style.setProperty('--cc', c.color);
    const stats = partyStats(per);
    const cards = [...(byChar[c.id] || new Map())];
    el.innerHTML = `
      <div class="pf-top"><canvas width="80" height="80"></canvas>
        <div><b>${c.name}</b><span class="pf-n">카드 ${counts[i]}장</span>${g ? `<span class="pf-g" style="--gc:${g.color}">${g.name}</span>` : ''}</div>
        ${offered.has(c.id) ? '<span class="pf-tag offer">이번 후보</span>' : ''}${uneven && counts[i] === lo ? '<span class="pf-tag low">카드 부족</span>' : ''}
      </div>
      <div class="pf-icons">${cards.length ? cards.map(([id, k]) => `<span class="pf-ic ${CARD[id]?.group || ''}" title="${CARD[id]?.name || id}">${cardIcon(id)}${k > 1 ? `<i>×${k}</i>` : ''}</span>`).join('') : ''}</div>
      <ul class="pf-stats">${stats.length ? stats.map((s) => `<li data-k="${s.k}"><span>${s.label}</span><b>${statTxt(s)}</b></li>`).join('') : '<li class="none">아직 받은 카드가 없어요</li>'}</ul>
      <div class="pf-preview"></div>
      ${goldSlot(c.id)}`;
    grid.append(el);
    const cv = el.querySelector('canvas');
    const paint = () => { const x = cv.getContext('2d'); x.clearRect(0, 0, 80, 80); drawCocobiFit(x, sk || SKIN[`${c.id}_normal`], 80, 80, { time: 400 }); };
    paint(); setTimeout(paint, 300);
  });
  partyCtx = { byChar };
}
// 캐릭터 칸 맨 아래 한 줄: 장착한 골드카드 (없으면 흐리게) — 고르면 '교체/장착 ➜ 새 카드'로 바뀐다
function goldSlot(cid) {
  const id = (run.golds || []).find((g) => GOLD[g].char === cid), g = id && GOLD[id];
  return `<div class="pf-gslot${g ? ' on' : ''}" data-id="${cid}"${g ? ` title="${g.desc}"` : ''}><span class="gs-cur">${g ? `✨ ${g.icon} ${g.name}` : '✨ 골드카드 없음'}</span><span class="gs-new"></span></div>`;
}
// 골드카드 교체 확인 — 이미 장착한 캐릭터의 골드카드를 고르면
function askGoldSwap(ch, old, neu) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'gswap';
    wrap.style.setProperty('--cc', ch.color);
    wrap.innerHTML = `<div class="gswap-box" role="dialog" aria-modal="true">
      <div class="gw-eye">✨ 골드카드 교체</div>
      <h3>${ch.name}는 이미 필살기를 장착하고 있어요</h3>
      <p class="gw-sub">골드카드는 캐릭터마다 1장만! 바꾸면 지금 카드는 사라져요.</p>
      <div class="gw-row">
        <div class="gw-card old"><span class="ic">${old.icon}</span><small>지금</small><b>${old.name}</b><p>${old.desc}</p></div>
        <div class="gw-arrow">➜</div>
        <div class="gw-card new"><span class="ic">${neu.icon}</span><small>새 카드</small><b>${neu.name}</b><p>${neu.desc}</p></div>
      </div>
      <div class="gw-actions"><button type="button" class="ghost" data-k="0">그대로 둘래요</button><button type="button" class="primary" data-k="1">바꿀래요</button></div>
    </div>`;
    const done = (ok) => { wrap.remove(); document.removeEventListener('keydown', key, true); resolve(ok); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    wrap.addEventListener('click', (e) => {
      const k = e.target.closest('button')?.dataset.k;
      if (k != null) done(k === '1'); else if (e.target === wrap) done(false);
    });
    document.addEventListener('keydown', key, true);
    document.body.append(wrap);
    sfx('card', { vol: 0.6 });
  });
}
// 카드를 고르면: 그 카드의 주인 칸에 "받으면 이렇게 바뀐다" 미리보기
function previewParty(card, char) {
  const box = $('party');
  for (const sl of box.querySelectorAll('.pf-gslot')) {
    const hit = !!card.gold && sl.dataset.id === char;
    sl.classList.toggle('target', hit);
    const nw = sl.querySelector('.gs-new');
    nw.innerHTML = hit ? `${sl.classList.contains('on') ? '<em>교체</em>' : '<em>장착</em>'} ➜ ${card.icon} ${card.name}` : '';
  }
  for (const col of box.querySelectorAll('.pf-col')) {
    const id = col.dataset.id, hit = card.global || id === char;
    col.classList.toggle('target', hit);
    const pv = col.querySelector('.pf-preview');
    pv.innerHTML = '';
    if (!hit) continue;
    if (card.global) { pv.innerHTML = `<b>선택하면</b> 모두 ${card.desc}`; continue; }
    if (card.gold) continue; // 골드카드는 칸 맨 아래 골드 줄에서 보여 준다
    const before = run.mods.per?.[id] || {};
    const m = structuredClone(run.mods);
    applyCard(m, card.id, id);
    const after = m.per?.[id] || {};
    const diff = BUFF_STATS.filter(([k]) => Math.abs((after[k] || 0) - (before[k] || 0)) > 1e-6)
      .map(([k, label, f]) => { const s = { f }; const a = before[k] || 0, b = after[k] || 0; return `<span>${label} ${a ? `${statTxt(s, a)} → ` : ''}<b>${statTxt(s, b)}</b></span>`; });
    pv.innerHTML = `<b>선택하면</b> ${diff.join(' ')}`;
  }
}
// 보유 강화 요약 — 캐릭터별로 묶어서
function modsSummary() {
  const by = {};
  for (const e of run.cards) { const [id, ch] = e.split('@'); (by[ch || 'all'] ||= []).push(CARD[id]?.name || id); }
  return Object.entries(by).map(([k, v]) => `${k === 'all' ? '모두' : CHAR[k]?.name || k}: ${v.join('·')}`).join(' / ');
}

// 분류(성장/크기/위력)마다 1장씩, 희귀 15%. 캐릭터 전용 카드는 세 장이 되도록 서로 다른 캐릭터에게
// 3스테이지마다 가운데 후보가 골드카드(필살기) — 아직 없는 것 중에서 (같은 골드카드는 한 번만)
const goldCard = (g) => ({ id: g.id, gold: true, group: 'gold', name: g.name, desc: g.desc, icon: g.icon, char: g.char });
const isGoldRound = () => run.stage % 3 === 0 && GOLDS.some((g) => !(run.golds || []).includes(g.id));
function drawCards() {
  const rng = mulberry32(hash32(run.seed, 'cards', run.stage));
  const used = new Set();
  const picks = drawNormal(rng, used);
  if (!isGoldRound()) return picks;
  // 골드 라운드: 3장 모두 골드카드 — 될 수 있으면 서로 다른 캐릭터로 (남은 골드카드가 모자라면 일반 카드로 채움)
  const grng = mulberry32(hash32(run.seed, 'gold', run.stage));
  let free = GOLDS.filter((g) => !(run.golds || []).includes(g.id));
  const golds = [];
  while (golds.length < 3 && free.length) {
    const other = free.filter((g) => !golds.some((x) => x.char === g.char));
    const g = grng.pick(other.length ? other : free);
    golds.push(g); free = free.filter((x) => x !== g);
  }
  golds.forEach((g, i) => { picks[i] = { card: goldCard(g), char: g.char }; });
  return picks;
}
function drawNormal(rng, used) {
  return ['growth', 'scale', 'power'].map((g) => {
    const rare = CARDS.filter((c) => c.group === g && c.rare);
    const common = CARDS.filter((c) => c.group === g && !c.rare);
    const pool = rare.length && rng.chance(0.15) ? rare : common;
    const card = rng.pick(pool);
    let char = null;
    if (card.char) char = card.char;
    else if (!card.global) {
      const free = CHARACTERS.filter((c) => !used.has(c.id));
      char = rng.pick(free.length ? free : CHARACTERS).id;
    }
    if (char) used.add(char);
    return { card, char };
  });
}

async function endRun(result) {
  const r = run;
  run = null;
  game.paused = true;
  setPlayUi(false);
  const summary = runSummary(r, result);
  $('res-title').textContent = result === 'quit' ? '수호대 후퇴' : `STAGE ${r.stage}에서 귀환`;
  $('res-stage').textContent = r.stage;
  $('res-score').textContent = fmt(r.score);
  $('res-kills').textContent = fmt(r.kills);
  $('res-gold').textContent = `+${fmt(r.gold)}`;
  $('res-record').hidden = true;
  $('res-ach').innerHTML = '';
  show('ov-result');
  playBgm('result');
  lastResult = summary;
  if (r.practice) { $('res-ach').textContent = '관리자 미리보기 — 기록하지 않아요'; return; }
  try {
    const { newAch, prevBestStage } = await settleRun(pl, summary);
    $('res-record').hidden = !(r.stage > prevBestStage && prevBestStage > 0);
    for (const id of newAch) {
      const s = document.createElement('span');
      s.innerHTML = `<img alt="" src="${UI}medal_${ACH_MEDAL[id] || '00'}.png">`;
      s.append(ACH[id].name);
      $('res-ach').append(s);
    }
    refreshMenu();
  } catch (e) {
    console.error(e);
    clearRunState(pl); // 끝난 런이 이어하기로 되살아나지 않게
    toast(`기록 저장 실패: ${e.code || e.message}`, 4000);
  }
}
let lastResult = null;

$('res-retry').onclick = () => {
  run = newRun(randomSeed(), false);
  saveRunState(pl, run).catch((e) => console.warn('[run] 저장 실패', e.code || e.message));
  playStage();
};
$('res-menu').onclick = () => { idleScene(); refreshMenu(); showMenu(); playBgm('menu'); };
$('res-share').onclick = async () => {
  if (!lastResult) return;
  const text = `🦖 코코비 수호대: 스페이스 새총 — ${pl.name} 님이 STAGE ${lastResult.stageReached} 도달! ⭐ ${fmt(lastResult.score)}점 · 👾 ${lastResult.kills}마리 처치\n도전하기 👉 ${GAME_URL}`;
  try {
    const ok = await shareToSlack({ stage: lastResult.stageReached, score: lastResult.score, kills: lastResult.kills, kind: 'record' });
    if (ok) { toast('💬 Slack 채널에 공유했어요!'); return; }
    await navigator.clipboard.writeText(text);
    toast('Slack 연동 서버 준비 전이라 공유 문구를 복사했어요 — 채널에 붙여넣기!', 3600);
  } catch (e) { toast(e.message); }
};

// ── HUD · 캐릭터 선택 ───────────────────────────────
function setPlayUi(on) {
  $('hud').hidden = !on; $('shots').hidden = !on; $('picker').hidden = !on; if ($('buffs')) $('buffs').hidden = !on;
  buffsFor = null;
  if (!on) { $('btn-skill').hidden = true; $('ult').hidden = true; ultKey = ''; }
}

// ── 필살기 (골드카드) ─────────────────────────────
// 캐릭터(총알)마다 게이지가 따로 — 새총에 올라탄 캐릭터의 게이지가 차면 조준 전에 골드카드를 고른다 → 그 발사에 자동 발동
function paintUlt(h) {
  const box = $('ult');
  // 지금 새총에 올라탄 캐릭터의 골드카드만 (그 캐릭터를 골랐을 때만 패널이 보인다)
  const golds = (run?.golds || []).filter((id) => GOLD[id].char === h.charId);
  if (!run || !golds.length || $('hud').hidden) { box.hidden = true; ultKey = ''; return; }
  box.hidden = false;
  const pk = $('picker');
  box.style.top = `${pk.offsetTop + pk.offsetHeight + 10}px`;
  const full = h.ult >= ULT_MAX, ready = full && h.state === 'aiming' && !game.pull;
  const others = h.queue.slice(h.state === 'aiming' ? 1 : 0).filter((c, i, a) => c !== h.charId && a.indexOf(c) === i && (run.golds || []).some((id) => GOLD[id].char === c));
  const key = [Math.floor(h.ult), ready, h.armed, h.queue.join(), golds.join(), h.charId, others.map((c) => Math.floor(h.ults?.[c] || 0)).join()].join('|');
  if (key === ultKey) return;
  ultKey = key;
  box.classList.toggle('full', full);
  box.classList.toggle('armed', !!h.armed);
  box.classList.toggle('ready', ready && !h.armed);
  if (ready && !ultWasReady) { box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop'); sfx('star', { vol: 0.7, rate: 0.85 }); sfx('pop', { vol: 0.5 }); } // 막 쓸 수 있게 됨
  ultWasReady = ready;
  const left = new Set(h.queue);
  box.innerHTML = `<div class="ult-bar"><span class="ult-lb">⚡ ${CHAR[h.charId].name} 필살기</span><div class="ult-track"><i style="width:${Math.min(100, h.ult)}%"></i></div><b>${full ? 'MAX' : `${Math.floor(h.ult)}%`}</b></div>
    ${!full ? `<div class="ult-hint">${CHAR[h.charId].name}가 쏠 때 +34 · 처치 +4 — 총알마다 따로 차요</div>` : ''}
    ${h.queue.filter((c) => c === h.charId).length > 1 ? `<div class="ult-hint">⚠️ ${CHAR[h.charId].name}가 줄에 ${h.queue.filter((c) => c === h.charId).length}번 — 게이지 하나를 나눠 써요 (먼저 쓰면 뒤 총알은 다시 채워야 해요)</div>` : ''}
    ${others.length ? `<div class="ult-others">${others.map((c) => { const v = Math.floor(h.ults?.[c] || 0); return `<span class="uo${v >= ULT_MAX ? ' max' : ''}" style="--cc:${CHAR[c].color}"><b>${CHAR[c].name}</b><i><u style="width:${Math.min(100, v)}%"></u></i>${v >= ULT_MAX ? 'MAX' : v + '%'}</span>`; }).join('')}</div>` : ''}
    ${ready ? `<div class="ult-cap">${h.armed ? '✅ 장전 완료 — 새총을 당겨 쏘면 자동 발동!' : '<span class="ult-call">👇 필살기 준비 완료! <b>[사용]</b>을 눌러요</span>'}</div>
      <div class="ult-list">${golds.map((id) => { const g = GOLD[id], ok = left.has(g.char); return `<button type="button" class="ult-card${h.armed === id ? ' on' : ''}" data-id="${id}" ${ok ? '' : 'disabled'} style="--cc:${CHAR[g.char].color}" title="${g.desc}">
        <span class="uc-ic">${g.icon}</span><span class="uc-tx"><b>${g.name}</b><small>${g.desc}</small></span><span class="uc-use">${h.armed === id ? '취소' : '사용!'}</span></button>`; }).join('')}</div>` : ''}`;
  for (const b of box.querySelectorAll('.ult-card')) b.onclick = () => {
    if (game.armed === b.dataset.id) { game.disarmUlt(); sfx('land', { vol: 0.5 }); return; }
    if (game.armUlt(b.dataset.id)) { selectedChar = game.charId; markPicker(); }
  };
}
// 필살기 발동 컷인 — 금빛 띠가 화면을 가로지른다
function ultCutIn(g) {
  const host = $('app');
  host.querySelector('.ult-cut')?.remove();
  const el = document.createElement('div');
  el.className = 'ult-cut';
  el.style.setProperty('--cc', CHAR[g.char].color);
  // 날아가는 모습을 가리지 않게: 화면 가운데는 비우고 위 · 아래 띠와 가장자리 빛만
  const tape = `${'ULTIMATE ✦ '.repeat(12)}`;
  el.innerHTML = `<div class="uc-vig"></div>
    <div class="uc-bar top"><span class="uc-tape">${tape}</span></div>
    <div class="uc-bar bot"><div class="uc-tag"><canvas width="160" height="160"></canvas>
      <div class="uc-tx"><small>${CHAR[g.char].name} 필살기</small><b><span class="uc-emo">${g.icon}</span><span>${g.name}</span></b></div></div>
      <span class="uc-tape r">${tape}</span></div>`;
  host.append(el);
  const cv = el.querySelector('canvas');
  drawCocobiFit(cv.getContext('2d'), SKIN[pl.equipped[g.char]] || SKIN[`${g.char}_normal`], 160, 160, { time: 300 });
  sfx('firework', { vol: 0.6 }); sfx('clear', { vol: 0.5, rate: 1.3 });
  setTimeout(() => el.remove(), 2100);
}
// 골드카드 등장: 쾅! 빛 터짐 + 반짝이 (카드 밖으로 튀도록 화면 위에 따로)
function goldReveal(card) {
  if (!card.isConnected) return;
  card.classList.remove('reveal'); void card.offsetWidth; card.classList.add('reveal');
  // 터지는 자리 = 카드 가운데 (등장 중 크기 변화는 가운데 기준이라 중심은 그대로) — 그림 쪽으로 살짝 위
  const r = card.getBoundingClientRect();
  const fx = document.createElement('div');
  fx.className = 'g-burst';
  fx.style.left = `${r.left + r.width / 2}px`; fx.style.top = `${r.top + r.height / 2 - card.offsetHeight * 0.1}px`;
  fx.innerHTML = '<span class="ring"></span><span class="flash"></span>';
  for (let k = 0; k < 16; k++) {
    const sp = document.createElement('i'), a = (k / 16) * Math.PI * 2 + Math.random() * 0.3, d = 110 + Math.random() * 90;
    sp.style.setProperty('--x', `${Math.cos(a) * d}px`); sp.style.setProperty('--y', `${Math.sin(a) * d}px`);
    sp.style.setProperty('--c', ['#FFE45C', '#FFFFFF', '#FFB000', '#FFF3B0'][k % 4]);
    fx.append(sp);
  }
  document.body.append(fx);
  setTimeout(() => fx.remove(), 1000);
  sfx('star', { vol: 0.7, rate: 0.8 + Math.random() * 0.2 }); sfx('planet_hit', { vol: 0.5, rate: 1.2 });
}
// 골드카드 그림: 짙은 우주 + 도는 금빛 빛줄기 + 캐릭터 + 큰 아이콘
function drawGoldArt(ctx, w, h, j, t) {
  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createRadialGradient(w / 2, h * 0.55, 4, w / 2, h * 0.55, w * 0.75);
  bg.addColorStop(0, '#5A3A0A'); bg.addColorStop(0.55, '#2A1640'); bg.addColorStop(1, '#0E0820');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.translate(w / 2, h * 0.58); ctx.rotate(t / 2400); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.fillStyle = i % 2 ? 'rgba(255,210,80,.22)' : 'rgba(255,240,180,.12)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, -w * 0.09); ctx.lineTo(w, w * 0.09); ctx.fill(); }
  ctx.restore();
  for (let i = 0; i < 14; i++) { // 반짝이
    const a = (i * 2.4 + t / 900) % (Math.PI * 2), r = 20 + ((i * 37) % 70), x = w / 2 + Math.cos(a) * r * 1.5, y = h * 0.55 + Math.sin(a) * r * 0.8, s = 1.5 + ((t / 200 + i) % 3);
    ctx.fillStyle = `rgba(255,236,160,${0.4 + 0.4 * Math.sin(t / 150 + i)})`; ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save(); ctx.translate(0, Math.sin(t / 400) * 3);
  drawCocobiFit(ctx, j.look, w, h * 0.92, { time: t });
  ctx.restore();
  ctx.font = `${Math.round(h * 0.26)}px "Noto Sans KR", sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
  ctx.globalAlpha = 0.95; ctx.fillText(j.icon, w - 8, h - 4); ctx.globalAlpha = 1;
}

function buildPicker() {
  const box = $('picker');
  box.innerHTML = '';
  for (const c of CHARACTERS) {
    const b = document.createElement('button');
    b.dataset.id = c.id;
    b.title = `${c.name} — ${c.type}: ${c.skillDesc}`;
    const cv = document.createElement('canvas');
    cv.width = 96; cv.height = 88;
    b.append(cv);
    const sp = document.createElement('span');
    sp.textContent = `${c.name} · ${c.skill}`;
    b.append(sp);
    b.dataset.sfx = 'select';
    b.onclick = () => {
      if (game.actors && !game.actors.some((q) => q.id === c.id)) return; // 이미 쏜 캐릭터
      sfx('select'); game.setChar(c.id); selectedChar = game.charId; markPicker();
    };
    box.append(b);
  }
  paintPicker();
  markPicker();
}
function paintPicker() {
  for (const b of $('picker').children) {
    const cv = b.querySelector('canvas'), ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    drawCocobiFit(ctx, SKIN[pl.equipped[b.dataset.id]], cv.width, cv.height);
  }
}
function markPicker() { for (const b of $('picker').children) b.classList.toggle('on', b.dataset.id === selectedChar); }

// ── 장전된 캐릭터의 로그라이크 카드 현황 ──
const NUM = (v) => +v.toFixed(2);
// 강화 수치 → 사람이 읽는 줄 (음수면 디버프)
const BUFF_STATS = [
  ['atk', '공격력', (v) => `${Math.round(v * 100)}%`],
  ['scale', '크기', (v) => `${Math.round(v * 100)}%`],
  ['crit', '치명타 확률', (v) => `${Math.round(v * 100)}%p`],
  ['critMult', '치명타 배율', (v) => `×${NUM(v)}`],
  ['speed', '발사 속도', (v) => `${Math.round(v * 100)}%`],
  ['skill', '스킬 위력', (v) => `${Math.round(v * 100)}%`],
  ['skillUses', '스킬 횟수', (v) => `${NUM(v)}회`, 1],
  ['pierce', '관통', (v) => `${NUM(v)}`],
  ['shockwave', '충격파', (v) => `${NUM(v)}단계`],
  ['extraShots', '발사', (v) => `${NUM(v)}발`],
  ['cocoSplit', '분열', (v) => `${NUM(v)}발`],
  ['papaBlast', '폭발 반경', (v) => `${Math.round(v * 100)}%`],
  ['lobiDash', '돌진 시간', (v) => `${Math.round(v * 100)}%`],
  ['mamaBoost', '부스터', (v) => `${Math.round(v * 100)}%`],
];
function renderBuffs(charId) {
  const box = $('buffs');
  if (!run || !box) return;
  buffsFor = charId;
  const ch = CHAR[charId];
  // 이 캐릭터 몫 카드 + 모두에게 주는 카드
  const counts = new Map();
  for (const e of run.cards) {
    const [id, who] = e.split('@');
    const c = CARD[id];
    if (!c || (who ? who !== charId : !c.global && c.char && c.char !== charId)) continue;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  const n = [...counts.values()].reduce((a, b) => a + b, 0);
  // 카드마다 k장 겹친 합계 효과 (같은 카드는 한 장만 — ×k 배지)
  const cards = [...counts].map(([id, k]) => ({ id, k, c: CARD[id], fx: cardEffect(id, k) }));
  const up = cards.filter((x) => x.fx.some((f) => f.v > 0)).length, down = cards.filter((x) => x.fx.some((f) => f.v < 0)).length;
  box.innerHTML = `
    <div class="bf-head"><b>${ch?.name || charId}</b> 장전 · 카드 ${n}장
      ${up ? `<span class="bf-tag up">▲ 버프 ${up}</span>` : ''}${down ? `<span class="bf-tag down">▼ 디버프 ${down}</span>` : ''}</div>
    <div class="bf-body">${skinBlock(charId)}
    ${n ? `<div class="bf-cards">${cards.map(({ id, k, c, fx }) => `
      <div class="mcard ${c.group}${c.rare ? ' rare' : ''}${fx.some((f) => f.v < 0) ? ' debuff' : ''}" title="${c.name} — ${c.desc}">
        <span class="mic">${cardIcon(id)}</span>
        <div class="mart"><canvas width="220" height="150" data-id="${id}"></canvas>${c.global ? '<span class="mall">모두</span>' : ''}</div>
        <b>${c.name}</b>
        ${fx.map((f) => `<em class="${f.v > 0 ? 'up' : 'down'}">${f.v > 0 ? '▲' : '▼'} ${f.label} ${f.v > 0 ? '+' : '−'}${f.f(Math.abs(f.v))}</em>`).join('')}
        ${k > 1 ? `<span class="mx">×${k}</span>` : ''}
      </div>`).join('')}</div>` : '<div class="bf-none">아직 받은 카드가 없어요</div>'}</div>`;
  box.classList.toggle('has-skin', !!box.querySelector('.bf-skin'));
  if (ch) box.style.setProperty('--cc', ch.color);
  // 썸네일은 한 장면만 (플레이 중 계속 그리지 않게) — 스킨 이미지가 늦게 오면 한두 번 더
  const lookOf = (id) => SKIN[pl.equipped[id]] || SKIN[`${id}_normal`];
  const family = CHARACTERS.map((cc) => lookOf(cc.id));
  const paint = () => { for (const cv of box.querySelectorAll('.mart canvas')) { const id = cv.dataset.id; drawCardArt(cv.getContext('2d'), cv.width, cv.height, id, CARD[id].global ? null : lookOf(charId), family, 1700); } };
  const sc = box.querySelector('.bf-skin canvas');
  const paintSkin = () => { if (!sc) return; const c2 = sc.getContext('2d'); c2.clearRect(0, 0, sc.width, sc.height); drawCocobiFit(c2, SKIN[sc.dataset.skin], sc.width, sc.height, { time: 400 }); };
  paint(); setTimeout(paint, 300); setTimeout(paint, 1200);
  paintSkin(); setTimeout(paintSkin, 300); setTimeout(paintSkin, 1200);
  box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
  bfSize = null; bfAt = ''; // 내용이 바뀌면 크기를 다시 재서 자리 잡기
}
// 장착 스킨 효과 (노말 = 기본 의상은 효과가 없어 안 띄운다) — 자동 효과 + 등급 능력치
function skinBlock(charId) {
  const sk = currentLoadout?.skins?.[charId] || { skinId: pl.equipped[charId], level: pl.skins[pl.equipped[charId]]?.level || 1 };
  const s = SKIN[sk.skinId];
  if (!s || s.grade === 'normal') return '';
  const g = GRADE[s.grade], st = skinStats(s.id, sk.level), lines = skinFxLines(s.id, sk.level);
  const pct = (v) => `+${Math.round(v * 100)}%`;
  const stats = [['공격력', st.atk, pct], ['치명타', st.crit, pct], ['치명 배율', st.critMult, (v) => `+${v.toFixed(1)}`], ['스킬', st.skill, pct], ['크기', st.scale, pct]]
    .filter(([, v]) => v > 1e-6).map(([k, v, f]) => `${k} ${f(v)}`);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<div class="bf-skin" style="--gc:${g.color}">
    <canvas width="96" height="96" data-skin="${s.id}"></canvas>
    <div class="bs-body">
      <div class="bs-top"><span class="bs-grade">${g.name}</span><b>${esc(s.name)}</b><span class="bs-lv">Lv.${sk.level}</span></div>
      ${lines.map((f) => `<div class="bs-fx" title="${esc(f.desc)}"><i>${f.icon}</i><span><b>${esc(f.name)}</b> <span class="d">${esc(f.desc)}</span></span></div>`).join('')}
      ${stats.length ? `<div class="bs-stat">${stats.join(' · ')}</div>` : ''}
    </div></div>`;
}
// 카드 현황 패널은 새총 발밑 오른쪽(⟳ 교체 버튼 옆)을 따라다닌다 — 화면 가장자리에선 16px 여백을 두고 멈춤
let bfSize = null, bfAt = '';
function placeBuffs(sx, sy, avoid) {
  const box = $('buffs');
  if (!box || box.hidden) return;
  box.classList.toggle('away', !!game.pull || game.state !== 'aiming'); // 당기는 동안엔 비켜 준다 (취소 안내가 보이게)
  $('ult')?.classList.toggle('pulling', !!game.pull);
  const host = box.offsetParent;
  if (!host) return;
  const W = host.clientWidth, H = host.clientHeight;
  if (!bfSize || bfSize.W !== W || bfSize.H !== H) { bfSize = { w: box.offsetWidth, h: box.offsetHeight, W, H }; bfAt = ''; } // 화면 크기가 바뀌면 다시 잰다
  const { w, h } = bfSize;
  const m = 16, narrow = W <= 640, minT = 130, maxT = H - h - (narrow ? 64 : m);
  const clampX = (x) => Math.max(m, Math.min(W - w - m, x));
  const clampY = (y) => Math.max(minT, Math.min(maxT, y));
  // 피해야 할 새총 영역 (캐릭터 머리 ~ 발판, 좌우 반폭)
  const half = avoid?.half ?? 60, top = avoid?.top ?? sy - 200;
  const sling = { l: sx - half, r: sx + half, t: top, b: sy + 8 };
  const hits = (L, T) => L < sling.r && L + w > sling.l && T < sling.b && T + h > sling.t;
  // 1) 발밑 오른쪽(교체 버튼 옆) → 2) 같은 높이에서 새총 오른쪽으로 비켜서 → 3) 새총 위쪽 → 4) 화면 왼쪽 위 빈자리
  const cands = [
    [clampX(sx + 6), clampY(sy + 20)],
    [clampX(sling.r + 14), clampY(sy + 20)],
    [clampX(sling.r + 14), clampY(sy - h + 8)],
    [clampX(sx - w / 2), clampY(sling.t - h - 12)],
    [m, minT],
  ];
  const [L0, T0] = cands.find(([L, T]) => !hits(L, T)) || cands[1];
  const L = Math.round(L0), T = Math.round(T0);
  const at = `${L},${T}`;
  if (at === bfAt) return;
  bfAt = at;
  box.style.left = `${L}px`; box.style.top = `${T}px`; box.style.bottom = 'auto';
}
// 카드 id 를 k 장 겹쳤을 때의 합계 효과 줄 (BUFF_STATS 기준, 음수면 디버프)
function cardEffect(id, k) {
  const m0 = freshMods(), m = freshMods();
  for (let i = 0; i < k; i++) CARD[id].apply(m);
  return BUFF_STATS.map(([key, label, f]) => ({ label, f, v: (m[key] || 0) - (m0[key] || 0) })).filter((x) => Math.abs(x.v) > 1e-6);
}

function onHud(h) {
  if (!run) return;
  // 줄 선 순서대로 다음 타자가 올라타면 아래 선택 버튼도 따라간다
  if (h.charId && h.charId !== selectedChar) { selectedChar = h.charId; markPicker(); }
  // 왼쪽 아래(새총 곁): 지금 장전된 캐릭터가 받은 카드 · 합계 버프 (다음 타자가 올라타면 바뀐다)
  if (h.state === 'aiming' && h.charId && h.charId !== buffsFor) renderBuffs(h.charId);
  $('buffs')?.classList.toggle('away', h.state !== 'aiming'); // 날아가는 동안은 살짝 숨김 (카메라가 새총을 떠나므로)
  $('hud-aliens').textContent = h.aliensLeft;
  $('hud-score').textContent = fmt(run.score + h.score);
  const total = currentLoadout?.shots || h.shotsLeft;
  const shots = $('shots');
  if (shots.querySelectorAll('span').length !== total) shots.innerHTML = '<span></span>'.repeat(total) + '<em></em>';
  shots.querySelectorAll('span').forEach((s, i) => s.classList.toggle('used', i >= h.shotsLeft));
  // 남은 발사를 숫자로도 — 마지막 한 발은 빨갛게
  const em = shots.querySelector('em');
  em.textContent = h.shotsLeft > 0 ? `남은 ${h.shotsLeft}발` : '발사 끝';
  shots.classList.toggle('last', h.shotsLeft <= 1);
  paintUlt(h);
  // 남은 줄에 있는 캐릭터만 고를 수 있다 (이미 쏜 캐릭터는 '사용함', 이번 판 명단에 없으면 '미출전'). 같은 캐릭터가 여럿 남으면 ×N
  for (const b of $('picker').children) {
    const n = h.queue.filter((id) => id === b.dataset.id).length;
    b.classList.toggle('used', n === 0);
    b.disabled = h.state !== 'aiming' || n === 0;
    let badge = b.querySelector('.cnt');
    if (!badge) { badge = document.createElement('i'); badge.className = 'cnt'; b.append(badge); }
    badge.textContent = n > 1 ? `×${n}` : n === 1 ? '' : h.lineup.includes(b.dataset.id) ? '사용함' : '미출전';
    badge.hidden = n === 1;
  }
  // 스킬은 조건을 만족하면 자동 발동 — 버튼은 숨긴다 (탭 / Space 로 미리 쓰는 것은 그대로 가능)
  $('btn-skill').hidden = true;
}
$('btn-skill').dataset.sfx = 'skill';
$('btn-skill').onclick = (e) => { e.stopPropagation(); game.useSkill(); };
$('btn-skill').onpointerdown = (e) => e.stopPropagation();

// ── 스킨 · 뽑기 ─────────────────────────────────────
let skinTab = 'lobi';
function openSkins() { renderSkins(); show('ov-skins'); tickPickup(); }

// 오늘의 픽업 배너: 캐릭터 얼굴 · 확률 비교 · 리셋까지 남은 시간 (1초마다)
const rateLine = (r) => GRADES.map((g) => `${g.name} ${Math.round(r(g) * 100)}%`).join(' · ');
let pickupTimer = 0;
function tickPickup() {
  clearTimeout(pickupTimer);
  if ($('ov-skins').hidden) return;
  const left = msToReset(), h = Math.floor(left / 3600e3), m = Math.floor((left % 3600e3) / 60e3), sec = Math.floor((left % 60e3) / 1e3);
  $('pickup-left').textContent = `${h}시간 ${String(m).padStart(2, '0')}분 ${String(sec).padStart(2, '0')}초 남음`;
  if ($('pickup').dataset.char !== todayPickup()) paintPickup(); // 자정이 지나면 다음 캐릭터로
  pickupTimer = setTimeout(tickPickup, 1000);
}
function paintPickup() {
  const id = todayPickup(), c = CHAR[id];
  $('pickup').dataset.char = id;
  $('pickup').style.setProperty('--cc', c.color);
  $('pickup-name').textContent = `${c.name} 스킨`;
  const up = Math.round((1 - PICKUP_RATES.normal) * 100), base = Math.round((1 - GRADE.normal.rate) * 100);
  $('pickup-rates').innerHTML = `레어 이상 <b>${up}%</b> <s>평소 ${base}%</s> · ${rateLine((g) => PICKUP_RATES[g.id])}`;
  $('gacha-rates').textContent = `캐릭터 무작위 · ${rateLine((g) => g.rate)} · 중복 시 레벨 +1`;
  const cv = $('pickup-face'), x = cv.getContext('2d');
  const look = SKIN[`${id}_critical`] || SKIN[`${id}_normal`];
  const paint = () => { x.clearRect(0, 0, 96, 96); drawCocobiFit(x, look, 96, 96, { time: 400 }); };
  paint(); setTimeout(paint, 300);
}

function renderSkins() {
  $('sk-gold').textContent = fmt(pl.gold);
  $('sk-gacha').disabled = pl.gold < GACHA_COST;
  $('sk-pickup').disabled = pl.gold < GACHA_COST;
  if ($('pickup').dataset.char !== todayPickup()) paintPickup();
  const tabs = $('sk-tabs');
  tabs.innerHTML = '';
  for (const c of CHARACTERS) {
    const b = document.createElement('button');
    const owned = skinsOf(c.id).filter((s) => pl.skins[s.id]).length;
    b.textContent = `${c.name} ${owned}/5`;
    b.className = c.id === skinTab ? 'on' : '';
    b.onclick = () => { skinTab = c.id; renderSkins(); };
    tabs.append(b);
  }
  const grid = $('sk-grid');
  grid.innerHTML = '';
  for (const s of skinsOf(skinTab)) {
    const g = GRADE[s.grade];
    const own = pl.skins[s.id];
    const eq = pl.equipped[s.charId] === s.id;
    const st = skinStats(s.id, own?.level || 1);
    const el = document.createElement('div');
    el.className = `skin${own ? '' : ' locked'}${eq ? ' equipped' : ''}`;
    const cv = document.createElement('canvas'); cv.width = 220; cv.height = 184;
    el.append(cv);
    drawCocobiFit(cv.getContext('2d'), s, cv.width, cv.height);
    el.insertAdjacentHTML('beforeend', `<span class="grade-badge" style="background:${g.color}">${g.name}</span><div class="nm"></div>
      <div class="st">공격 +${Math.round(st.atk * 100)}% · 치명 +${Math.round(st.crit * 100)}%${st.skill ? ` · 스킬 +${Math.round(st.skill * 100)}%` : ''}${st.scale ? ` · 크기 +${Math.round(st.scale * 100)}%` : ''}<br>${own ? `Lv.${own.level}${eq ? ' · 장착 중' : ''}` : '미보유'}</div><div class="fx"></div><div class="acts"></div>`);
    const fxBox = el.querySelector('.fx'), fxl = skinFxLines(s.id, own?.level || 1);
    if (!fxl.length) fxBox.innerHTML = '<span class="none">기본 의상 · 자동 효과 없음</span>';
    for (const f of fxl) { const d = document.createElement('div'); d.className = 'fxl'; d.innerHTML = '<b></b><span></span>'; d.querySelector('b').textContent = `${f.icon} ${f.name}`; d.querySelector('span').textContent = f.desc; fxBox.append(d); }
    el.querySelector('.nm').textContent = s.name;
    const acts = el.querySelector('.acts');
    const btn = (label, fn, primary, disabled, sound) => {
      const b = document.createElement('button'); b.textContent = label; if (primary) b.className = 'primary'; b.disabled = !!disabled;
      b.dataset.sfx = sound;
      b.onclick = async () => { b.disabled = true; try { await fn(); sfx(sound); paintPicker(); renderSkins(); } catch (e) { toast(e.message); b.disabled = false; } };
      acts.append(b);
    };
    if (own && !eq) btn('장착', () => equipSkin(pl, s.id), true, false, 'select');
    if (own && own.level < MAX_SKIN_LEVEL) { const cost = enhanceCost(s, own.level); btn(`강화 ${fmt(cost)}G`, () => enhanceSkin(pl, s.id), false, pl.gold < cost, 'upgrade'); }
    if (!own && g.price) btn(`구매 ${fmt(g.price)}G`, () => buySkin(pl, s.id), false, pl.gold < g.price, 'coin');
    grid.append(el);
  }
  $('menu-gold').textContent = fmt(pl.gold);
}

// 뽑기 → 화려한 개봉 연출 (등급에 따라 차등) → 확인
async function doGacha(pickup) {
  const btns = [$('sk-gacha'), $('sk-pickup')];
  btns.forEach((b) => (b.disabled = true));
  sfx('coin');
  try {
    const r = await gacha(pl, { pickup });
    const s = SKIN[r.skinId];
    $('sk-gold').textContent = fmt(pl.gold);
    await playGacha($('app'), { skin: s, kind: r.kind, level: r.level, refund: DUP_REFUND, fx: skinFxLines(s.id, r.level || 1), pickup });
    renderSkins(); // 뽑기를 한 캐릭터 탭에 그대로 머문다 (뽑힌 스킨이 다른 캐릭터 것이면 그 탭만 잠깐 반짝)
    if (s.charId !== skinTab) { const tb = $('sk-tabs').children[CHARACTERS.findIndex((c) => c.id === s.charId)]; if (tb) { tb.classList.add('got'); setTimeout(() => tb.classList.remove('got'), 2400); } }
    paintPicker();
  } catch (e) { toast(e.message); }
  btns.forEach((b) => (b.disabled = pl.gold < GACHA_COST));
}
$('sk-gacha').dataset.sfx = 'gacha';
$('sk-pickup').dataset.sfx = 'gacha';
$('sk-gacha').onclick = () => doGacha(false);
$('sk-pickup').onclick = () => doGacha(true);

// ── 랭킹 ─────────────────────────────────────────
// 누적 랭킹 (기간 없음): 상위 10명 + 맨 위에 내 순위
const RANK_TABS = [
  { id: 'bestScore', label: '최고 점수', val: (r) => `${fmt(r.bestScore)}점`, mine: () => pl.stats.bestScore },
  { id: 'bestStage', label: '최고 스테이지', val: (r) => `STAGE ${r.bestStage}`, mine: () => pl.stats.bestStage },
  { id: 'totalKills', label: '외계인 처치', val: (r) => `${fmt(r.totalKills)}마리`, mine: () => pl.stats.totalKills },
  { id: 'skinRate', label: '스킨 수집률', val: (r) => `${Math.round((r.skinRate || 0) * 100)}% (${r.skinCount}/${SKINS.length})`,
    mine: () => Math.round((skinCount(pl) / SKINS.length) * 1000) / 1000 },
];
let rankReq = 0;
async function openRank(tab) {
  show('ov-rank');
  const req = ++rankReq; // 탭을 빨리 바꿔도 마지막 것만 그린다
  const def = RANK_TABS.find((t) => t.id === tab) || RANK_TABS[0];
  const tabs = $('rk-tabs');
  tabs.innerHTML = '';
  for (const t of RANK_TABS) {
    const b = document.createElement('button'); b.textContent = t.label; b.className = t.id === def.id ? 'on' : '';
    b.onclick = () => openRank(t.id); tabs.append(b);
  }
  const list = $('rk-list');
  let me = $('rk-me');
  if (!me) { me = document.createElement('div'); me.id = 'rk-me'; me.className = 'rk-me'; list.before(me); }
  me.innerHTML = '<span class="lb">내 순위</span><b class="no">…</b><span class="nm"></span><span class="val"></span>';
  me.querySelector('.nm').textContent = pl.name;
  list.innerHTML = '<div class="empty">불러오는 중…</div>';
  try {
    const mv = def.mine();
    const [rows, myRank] = await Promise.all([fetchRankings(def.id, 10), mv > 0 ? fetchMyRank(def.id, mv) : null]);
    if (req !== rankReq) return;
    const hiddenMe = (await rankHidden()).has(pl.uid);
    me.querySelector('.no').textContent = hiddenMe ? '제외' : myRank ? `${myRank}위` : '-';
    me.querySelector('.val').textContent = hiddenMe ? '랭킹 제외 계정이에요' : myRank ? def.val({ ...pl.stats, skinRate: mv, skinCount: skinCount(pl) }) : '아직 기록이 없어요';
    me.classList.toggle('top', !hiddenMe && !!myRank && myRank <= 10);
    list.innerHTML = rows.length ? '<div class="rk-cap">TOP 10</div>' : '<div class="empty">아직 기록이 없어요. 첫 번째 수호대가 되어 보세요!</div>';
    rows.forEach((r, i) => {
      const row = document.createElement('div');
      row.className = `rank-row${r.uid === pl.uid ? ' me' : ''}`;
      row.innerHTML = `<span class="no">${['🥇', '🥈', '🥉'][i] || i + 1}</span><span class="nm"></span><span class="val"></span>`;
      row.querySelector('.nm').textContent = r.name;
      row.querySelector('.val').textContent = def.val(r);
      list.append(row);
    });
  } catch (e) { if (req === rankReq) list.innerHTML = `<div class="empty">랭킹을 불러오지 못했어요 (${e.code || e.message})</div>`; }
}

// 카드 선택 직후 중간 저장된 순위 변화 — 위에서 내려오는 미니 리더보드
let rankUpTimer = 0;
function showRankUp(r) {
  if (!run) return;
  const host = $('app');
  host.querySelector('.rankup')?.remove();
  clearTimeout(rankUpTimer);
  const up = r.before == null ? null : r.before - r.after; // null = 오늘 첫 진입
  const el = document.createElement('div');
  el.className = `rankup${up > 0 || up == null ? ' gain' : ''}`;
  const medal = (n) => ['🥇', '🥈', '🥉'][n - 1] || `${n}`;
  el.innerHTML = `<div class="ru-head">🏆 랭킹 · 최고 점수 <small>중간 저장됨</small></div>
    <div class="ru-main"></div><div class="ru-board"></div><div class="ru-foot"></div>`;
  const main = el.querySelector('.ru-main');
  if (up == null) main.innerHTML = `<b class="ru-new">${r.after}위</b><em class="ru-delta">NEW</em><span class="ru-note">랭킹 진입!</span>`;
  else if (up > 0) main.innerHTML = `<span class="ru-old">${r.before}위</span><span class="ru-arrow">→</span><b class="ru-new">${r.before}위</b><em class="ru-delta">▲${up}</em>`;
  else main.innerHTML = `<b class="ru-new">${r.after}위</b><span class="ru-note">유지 중</span>`;
  const board = el.querySelector('.ru-board');
  const row = (no, name, score, cls) => {
    const d = document.createElement('div'); d.className = `ru-row ${cls}`;
    d.innerHTML = `<span class="no"></span><span class="nm"></span><span class="sc"></span>`;
    d.querySelector('.no').textContent = medal(no); d.querySelector('.nm').textContent = name; d.querySelector('.sc').textContent = `${fmt(score)}점`;
    board.append(d);
  };
  if (r.above) row(r.after - 1, r.above.name, r.above.score, 'above');
  row(r.after, `${pl.name} (나)`, r.score, 'me');
  if (r.below) row(r.after + 1, r.below.name, r.below.score, `below${up > 0 ? ' passed' : ''}`);
  const foot = [];
  if (r.stageAfter > r.stageBefore && r.stageBefore > 0) foot.push(`🎉 최고 스테이지 갱신 — STAGE ${r.stageAfter}`);
  if (r.above) foot.push(`다음 목표: ${r.above.name} 님까지 ${fmt(r.above.score - r.score + 1)}점`);
  else foot.push('오늘 1등 수호대! 👑');
  el.querySelector('.ru-foot').textContent = foot.join(' · ');
  host.append(el);
  sfx('pop', { vol: 0.6 });
  // 숫자가 또르륵 올라간다
  if (up > 0) {
    const n = el.querySelector('.ru-new'), t0 = performance.now(), dur = 900;
    setTimeout(() => {
      const tick = (now) => {
        const k = Math.min(1, (now - t0 - 450) / dur);
        if (k < 0) return requestAnimationFrame(tick);
        n.textContent = `${Math.round(r.before - up * (1 - (1 - k) ** 3))}위`;
        if (k < 1) requestAnimationFrame(tick); else { el.classList.add('done'); sfx('star', { vol: 0.7, rate: 1.25 }); }
      };
      requestAnimationFrame(tick);
    }, 0);
  } else if (up == null) setTimeout(() => sfx('star', { vol: 0.6, rate: 1.2 }), 500);
  rankUpTimer = setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, up > 0 || up == null ? 4600 : 3200);
}

// ── 훈장 ─────────────────────────────────────────
function openAch() {
  $('ach-count').textContent = `${pl.achievements.size} / ${ACHIEVEMENTS.length}`;
  const grid = $('ach-grid');
  grid.innerHTML = '';
  for (const a of ACHIEVEMENTS) {
    const el = document.createElement('div');
    el.className = `ach${pl.achievements.has(a.id) ? '' : ' locked'}`;
    el.innerHTML = `<img class="medal" alt="" src="${UI}medal_${ACH_MEDAL[a.id] || '00'}.png"><div><b></b><span></span></div>`;
    el.querySelector('img').onerror = (e) => { e.target.replaceWith(Object.assign(document.createElement('span'), { className: 'ic', textContent: a.icon })); };
    el.querySelector('b').textContent = a.name;
    el.querySelector('div span').textContent = a.desc;
    grid.append(el);
  }
  show('ov-ach');
}

// ── Slack ────────────────────────────────────────
$('slack-gen').onclick = async () => {
  $('slack-gen').disabled = true;
  try {
    const code = await createSlackLinkCode(pl);
    $('slack-code').textContent = code;
    $('slack-msg').textContent = `Slack에서 /cocobi link ${code} 를 입력하세요 (10분 유효).`;
  } catch (e) { $('slack-msg').textContent = `코드 발급 실패: ${e.code || e.message}`; }
  $('slack-gen').disabled = false;
};
$('slack-copy').onclick = async () => {
  try { await navigator.clipboard.writeText(`🦖 코코비 수호대: 스페이스 새총 — 같이 외계인 막아요! 👉 ${GAME_URL}`); $('slack-msg').textContent = '게임 링크를 복사했어요.'; }
  catch { $('slack-msg').textContent = GAME_URL; }
};
