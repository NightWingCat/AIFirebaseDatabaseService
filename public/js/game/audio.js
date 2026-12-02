// 사운드 — 키글 코코비 앱 BGM/효과음 (/assets/kigle/{bgm,sfx}/*.mp3)
// - WebAudio: 첫 사용자 입력에서 잠금 해제 (브라우저 자동재생 정책)
// - 효과음은 이름별로 짧은 쿨다운 + 동시 재생 수 제한 (충돌이 한꺼번에 터져도 귀가 아프지 않게)
// - BGM 은 필요할 때 받아서 크로스페이드, 음소거 설정은 localStorage 에 기억
const BASE = new URL('../../assets/kigle/', import.meta.url).href;

const SFX_VOL = {
  pull: 0.5, launch: 0.7, whoosh: 0.45, land: 0.5, hit_block: 0.45, hit_metal: 0.4, break_block: 0.55, break_rock: 0.55,
  slime_hit: 0.5, slime_pop: 0.65, alien_hit: 0.5, alien_die1: 0.6, alien_die2: 0.6, alien_die3: 0.6, ufo_crash: 0.55,
  boss_hit: 0.65, boss_angry: 0.7, boss_die: 0.8, boss_warn: 0.6, skill_lobi: 0.7, skill_coco: 0.7, skill_papa: 0.8, skill_mama: 0.7,
  clear: 0.8, firework: 0.55, fail: 0.7, card: 0.6, click: 0.45, select: 0.5, coin: 0.6, gacha_roll: 0.6, gacha_get: 0.75,
  upgrade: 0.7, crit: 0.55, intro: 0.55,
  star: 0.45, magnet: 0.7, magnet_pull: 0.55, boost: 0.75, grow: 0.7, bomb_get: 0.7, meteor_boom: 0.6,
  planet_hit: 0.8, planet_crack: 0.5, planet_boom: 0.95, magma_boom: 0.85, zoom: 0.5, space_wind: 0.5,
  creak: 0.5, snap: 0.6, imp_s: 0.55, imp_m: 0.7, imp_l: 0.8, boom_xl: 0.9,
};
const COOLDOWN = 70;      // 같은 효과음 최소 간격(ms)
const MAX_VOICES = 10;

let ac = null, master = null, sfxBus = null, bgmBus = null;
const buffers = new Map();   // name -> AudioBuffer | Promise
let voices = 0;
const lastAt = new Map();
let bgm = { name: null, src: null, gain: null };
let wantBgm = null;

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v === '1'; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* 저장 불가 환경 */ } },
};
export const settings = { sfx: store.get('cocobi.sfx', true), bgm: store.get('cocobi.bgm', true) };

function ensure() {
  if (ac) return ac;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ac = new AC();
  master = ac.createGain(); master.connect(ac.destination);
  sfxBus = ac.createGain(); sfxBus.gain.value = settings.sfx ? 1 : 0; sfxBus.connect(master);
  bgmBus = ac.createGain(); bgmBus.gain.value = settings.bgm ? 0.55 : 0; bgmBus.connect(master);
  return ac;
}

// 첫 입력에서 컨텍스트를 깨우고, 미뤄 둔 BGM 을 시작
function unlock() {
  if (!ensure()) return;
  if (ac.state === 'suspended') ac.resume();
  if (wantBgm && bgm.name !== wantBgm) playBgm(wantBgm);
}
for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, unlock, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  if (!ac) return;
  if (document.hidden) ac.suspend(); else if (wantBgm || bgm.name) ac.resume();
});

function load(path) {
  if (buffers.has(path)) return buffers.get(path);
  const p = fetch(BASE + path)
    .then((r) => { if (!r.ok) throw new Error(path); return r.arrayBuffer(); })
    .then((ab) => new Promise((res, rej) => ensure().decodeAudioData(ab, res, rej)))
    .then((buf) => { buffers.set(path, buf); return buf; })
    .catch(() => { buffers.set(path, null); return null; });
  buffers.set(path, p);
  return p;
}

// 효과음 미리 받기 (디코드는 컨텍스트가 필요 — 만들어만 두고 재생은 잠금 해제 후)
export function preloadSfx() {
  if (!ensure()) return Promise.resolve();
  return Promise.all(Object.keys(SFX_VOL).map((n) => load(`sfx/${n}.mp3`)));
}

// opts: { vol, rate, pan }
export function sfx(name, opts = {}) {
  if (!settings.sfx || !ac || ac.state !== 'running') return;
  const now = performance.now();
  if (now - (lastAt.get(name) || 0) < COOLDOWN || voices >= MAX_VOICES) return;
  const buf = buffers.get(`sfx/${name}.mp3`);
  if (!buf || buf instanceof Promise) { load(`sfx/${name}.mp3`); return; }
  lastAt.set(name, now);
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = opts.rate || 1;
  const g = ac.createGain();
  g.gain.value = Math.min(1, (SFX_VOL[name] ?? 0.6) * (opts.vol ?? 1));
  let node = g;
  if (opts.pan != null && ac.createStereoPanner) {
    const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, opts.pan)); g.connect(p); node = p;
  }
  src.connect(g); node.connect(sfxBus);
  voices++;
  src.onended = () => { voices--; };
  src.start();
}

// ── 합성음 (파일 없이 WebAudio 로) ─────────────────────
let noiseBuf = null;
function noise() {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
const live = () => settings.sfx && ac && ac.state === 'running';
function panNode(pan) {
  if (pan == null || !ac.createStereoPanner) return sfxBus;
  const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(sfxBus); return p;
}

// 쿵 — 낮은 사인 스윕 + 먹먹한 잡음. level 0~1 에 따라 길이 · 깊이 · 크기가 달라진다 (강약)
function thump(level, pan) {
  const t = ac.currentTime, out = panNode(pan), L = Math.max(0, Math.min(1, level));
  const dur = 0.16 + 0.55 * L;
  const o = ac.createOscillator(), og = ac.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(120 - 45 * L, t);
  o.frequency.exponentialRampToValueAtTime(34, t + dur);
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.12 + 0.38 * L, t + 0.008);
  og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(og); og.connect(out); o.start(t); o.stop(t + dur + 0.05);
  const n = ac.createBufferSource(), f = ac.createBiquadFilter(), ng = ac.createGain();
  n.buffer = noise(); f.type = 'lowpass';
  f.frequency.setValueAtTime(500 + 1600 * L, t); f.frequency.exponentialRampToValueAtTime(120, t + dur * 1.2);
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.05 + 0.16 * L, t + 0.01);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.2);
  n.connect(f); f.connect(ng); ng.connect(out); n.start(t, Math.random()); n.stop(t + dur * 1.2 + 0.05);
}
// 행성이 무너진 뒤 길게 깔리는 우르릉
function rumble(level, sec = 2.4) {
  const t = ac.currentTime, n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  n.buffer = noise(); n.loop = true; f.type = 'lowpass'; f.frequency.value = 140; f.Q.value = 0.7;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.22 * level, t + 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  n.connect(f); f.connect(g); g.connect(sfxBus); n.start(t); n.stop(t + sec + 0.1);
}

// 터지는 소리 — 세기(level 0~1)에 맞춰 샘플 단계를 고르고 볼륨 · 음높이 · 쿵 을 함께 조절
//   ~0.35 작게 퍽 · ~0.7 펑 · 그 이상 쾅 · xl 은 행성 붕괴
export function impact(level, { pan = null, xl = false } = {}) {
  if (!live()) return;
  const L = Math.max(0, Math.min(1, level));
  const name = xl ? 'boom_xl' : L < 0.35 ? 'imp_s' : L < 0.7 ? 'imp_m' : 'imp_l';
  sfx(name, { vol: xl ? 1 : 0.45 + 0.55 * L, rate: (xl ? 0.95 : 1.12 - 0.22 * L) * (0.96 + Math.random() * 0.08), pan });
  thump(xl ? 1 : L, pan);
  if (xl) rumble(1, 3.2); else if (L > 0.8) rumble(0.45, 1.2);
}

// ── 새총 고무줄: 당기는 동안 팽팽해지는 소리 ──────────────
//   k = 당김 비율 0~1. 움직일 때만 삐걱(톱니파 → 좁은 대역), 높이는 당길수록 올라간다.
//   일정 간격(20%)마다 고무줄 삐걱 샘플을 점점 높게.
let band = null;
export function stretch(k) {
  if (!live()) return;
  const t = ac.currentTime;
  if (!band) {
    const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; o2.detune.value = 9;
    f.type = 'bandpass'; f.Q.value = 6;
    g.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(sfxBus);
    o.start(); o2.start();
    band = { o, o2, f, g, k, step: Math.floor(k * 5), at: performance.now() };
  }
  const dk = Math.abs(k - band.k), dt = Math.max(16, performance.now() - band.at);
  const speed = Math.min(1, (dk / dt) * 60); // 손이 빨리 움직일수록 크게
  const fr = 55 + 120 * k;
  band.o.frequency.setTargetAtTime(fr, t, 0.03); band.o2.frequency.setTargetAtTime(fr * 1.5, t, 0.03);
  band.f.frequency.setTargetAtTime(500 + 1400 * k, t, 0.03);
  band.g.gain.setTargetAtTime(k > 0.05 ? (0.004 + 0.035 * speed) * (0.4 + 0.6 * k) : 0, t, 0.04);
  const step = Math.floor(k * 5);
  if (step > band.step && step > 0) sfx('creak', { vol: 0.3 + 0.5 * k, rate: 0.85 + 0.45 * k });
  band.step = step; band.k = k; band.at = performance.now();
}
export function stretchEnd() {
  if (!band || !ac) { band = null; return; }
  const b = band, t = ac.currentTime;
  band = null;
  b.g.gain.setTargetAtTime(0, t, 0.02);
  b.o.stop(t + 0.15); b.o2.stop(t + 0.15);
}

// ── 비행 바람 소리: 빠를수록 · 떨어지며 가속할수록 미세하게 ──
//   speed01 = 속도 비율, fall01 = 내려오며 빨라지는 정도. 갱신이 끊기면(멈춤 · 착탄) 스르륵 꺼진다.
let wind = null, windTimer = 0;
export function flightWind(speed01, fall01 = 0) {
  if (!live()) { if (wind) windOff(); return; }
  const t = ac.currentTime, s = Math.max(0, Math.min(1, speed01)), q = Math.max(0, Math.min(1, fall01));
  if (!wind) {
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    const f2 = ac.createBiquadFilter(), g2 = ac.createGain();
    n.buffer = noise(); n.loop = true;
    f.type = 'bandpass'; f.Q.value = 0.9; g.gain.value = 0;
    f2.type = 'bandpass'; f2.Q.value = 14; g2.gain.value = 0; // 떨어질 때의 휘익 — 좁은 대역
    n.connect(f); f.connect(g); g.connect(sfxBus);
    n.connect(f2); f2.connect(g2); g2.connect(sfxBus);
    n.start();
    wind = { n, f, g, f2, g2 };
  }
  wind.f.frequency.setTargetAtTime(260 + 900 * s, t, 0.08);
  wind.g.gain.setTargetAtTime(0.012 + 0.07 * s * s, t, 0.08);
  wind.f2.frequency.setTargetAtTime(700 + 1300 * s, t, 0.1);
  wind.g2.gain.setTargetAtTime(0.05 * q * s, t, 0.12);
  clearTimeout(windTimer);
  windTimer = setTimeout(windOff, 160);
}
export function windOff() {
  clearTimeout(windTimer);
  if (!wind || !ac) { wind = null; return; }
  const w = wind, t = ac.currentTime;
  wind = null;
  w.g.gain.setTargetAtTime(0, t, 0.12); w.g2.gain.setTargetAtTime(0, t, 0.08);
  w.n.stop(t + 0.8);
}

// BGM: menu · ch1~ch5 · boss · result
export async function playBgm(name) {
  wantBgm = name;
  if (!settings.bgm) { if (bgm.name) stopNow(); return; } // 꺼져 있으면 켤 때 시작
  if (!ensure() || ac.state !== 'running') return; // 잠금 해제 때 시작
  if (bgm.name === name) return;
  const old = bgm;
  bgm = { name, src: null, gain: null };
  const t = ac.currentTime;
  if (old.gain) { old.gain.gain.cancelScheduledValues(t); old.gain.gain.setValueAtTime(old.gain.gain.value, t); old.gain.gain.linearRampToValueAtTime(0, t + 0.8); old.src.stop(t + 0.85); }
  const buf = await load(`bgm/${name}.mp3`);
  if (!buf || bgm.name !== name) return;
  const src = ac.createBufferSource();
  src.buffer = buf; src.loop = true;
  const g = ac.createGain();
  const t2 = ac.currentTime;
  g.gain.setValueAtTime(0, t2); g.gain.linearRampToValueAtTime(1, t2 + 1.0);
  src.connect(g); g.connect(bgmBus);
  src.start();
  bgm.src = src; bgm.gain = g;
}

function stopNow() {
  if (bgm.src) { try { bgm.src.stop(); } catch { /* 이미 멈춤 */ } }
  bgm = { name: null, src: null, gain: null };
}

export function stopBgm() {
  wantBgm = null;
  if (!bgm.gain || !ac) return;
  const t = ac.currentTime;
  bgm.gain.gain.linearRampToValueAtTime(0, t + 0.6);
  bgm.src.stop(t + 0.65);
  bgm = { name: null, src: null, gain: null };
}

export function setMute(kind, on) {
  settings[kind] = on;
  store.set(`cocobi.${kind}`, on);
  if (!ensure()) return;
  const bus = kind === 'sfx' ? sfxBus : bgmBus;
  const v = on ? (kind === 'sfx' ? 1 : 0.55) : 0;
  bus.gain.setTargetAtTime(v, ac.currentTime, 0.05);
  if (kind === 'bgm') { if (on && wantBgm) playBgm(wantBgm); else if (!on) stopNow(); }
}

// 챕터 → BGM 이름
export const chapterBgm = (chapter, boss) => (boss ? 'boss' : `ch${((chapter - 1) % 5) + 1}`);

// 디버그/테스트용 상태
export const audioState = () => ({
  ctx: ac?.state || 'none', bgm: bgm.name, want: wantBgm, voices,
  loaded: [...buffers.values()].filter((b) => b && !(b instanceof Promise)).length,
});
