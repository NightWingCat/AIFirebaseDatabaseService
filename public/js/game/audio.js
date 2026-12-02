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
