// 우주 새총 엔진 — 직접 만든 가벼운 물리 + Canvas 렌더러
//  · 당기면 카메라가 목표 행성까지 쭉 줌아웃하며 긴 궤적을 보여 준다
//  · 날아가는 길에 부스터(가속) · 커지기(덩치↑ 파워↑) · 자석(주변 아이템 흡수) · 폭탄 · 별을 먹는다
//  · 행성은 지층 셀로 되어 있어 총알이 파고들며 부수고, 박힌 자리에서 쾅! 터진다
//  · 핵이 무너지면 슬로모션 + 섬광 + 충격파로 행성 대폭발
import { CHAR, ALIENS, MATERIALS, skinStats, SKIN, chapterInfo, charSprite, alienVariant, CHARACTERS, CHAR_LINES, charMods, skinFx, GOLD, ULT_MAX, ULT_SHOT, ULT_KILL, GOLD_CORE_K, normUlt } from './data.js';
import { hash32 } from './rng.js';
import { drawSprite, warm } from './sprites.js';
import { sfx, impact, stretch, stretchEnd, flightWind } from './audio.js';
import {
  BASE_DT, ROBOT_IDLE, ROBOT_HAPPY, squash, drawBubble, alienDefs, deathFx, drawAlienSprite, drawHpBar, drawDino, drawCocobiFit, roundRect,
} from './draw.js';
import {
  spaceImg, preloadSpace, makeSpaceDeco, drawSpaceBg, drawHomePlanet, drawLaunchPad, PlanetGfx, drawPlanetBack, drawPlanetCore, drawPlanetFront,
  ITEM_INFO, drawItem, drawMeteor, drawFx, drawWalls, drawItemBubble,
} from './space.js';
import { planetTexOf } from './stagegen.js';
import { MAX_PULL, LAUNCH_SPEED, MAX_SPEED, applyGravity, wallContact, reflect, pathClear, simulate, outOfBounds, boostKick, BUBBLE_E, aimPlanet, BOOST_STEPS, capLaunch, steerStep } from './flight.js';

export { drawCocobiFit };

const VIEW_H = 900;          // 기본 줌에서 화면 높이에 들어오는 월드 높이
const MIN_PULL = 34;          // 이보다 덜 당기고 놓으면 취소 (살짝 끌린 손가락에 한 발이 몰래 나가지 않게)
const IL_HOLD = 1100;        // 여러 행성 중 하나가 터진 뒤 그 자리에 머무는 시간 (게임 ms — 앞부분은 슬로모션)
const IL_FOCUS = 2100;       // 이어서 남은 행성을 비추는 시간
const QUEUE_SHOW = 5;
// 필살기 카메라 — 성격마다 보여 줄 범위가 다르다 (총알 하나만 확대해 따라가면 필살기가 어떻게 터지는지 안 보인다)
//  pad: 총알 둘레 여백 · planet: 노리는 행성을 함께 담는 크기 · zmax: 이보다 더 당겨 확대하지 않음 · look: 앞을 내다보는 정도
//  + 효과가 일어나는 자리(_camFocus: 폭죽 · 사슬 표적 · 행성 전체 폭발 · 회오리 …)를 그 시간 동안 함께 담는다
const ULT_CAM = {
  lobi_rail:     { pad: 280, planet: 1.3,  zmax: 0.85, look: 1 },   // 길 전체가 터지므로 꽂힐 때 지나온 길을 담는다
  lobi_blink:    { pad: 220, planet: 1.3,  zmax: 0.8,  look: 0.5 }, // 베어 나갈 외계인들 → 핵 앞
  lobi_storm:    { pad: 480, planet: 1.3,  zmax: 0.75, look: 1 },   // 둘레 420 감전 오라가 보이게
  lobi_thunder:  { pad: 300, planet: 1.35, zmax: 0.85, look: 1 },   // 꽂히면 행성 + 위 하늘(낙뢰)
  lobi_clone:    { pad: 240, planet: 1.3,  zmax: 0.8,  look: 1 },   // 다섯 명 모두
  coco_heart:    { pad: 220, planet: 1.35, zmax: 0.8,  look: 0.7 }, // 조각 전부 + 행성
  coco_fractal:  { pad: 200, planet: 1.4,  zmax: 0.75, look: 0.7 },
  coco_firework: { pad: 240, planet: 1.45, zmax: 0.72, look: 0.7 }, // 행성에 닿아 사방으로 팡!팡! — 넓게
  coco_rain:     { pad: 200, planet: 1.4,  zmax: 0.75, look: 0.7 },
  coco_giant:    { pad: 380, planet: 1.35, zmax: 0.8,  look: 1 },
  papa_mega:     { pad: 340, planet: 1.35, zmax: 0.8,  look: 1 },   // 쿵! 하면 행성 전체 + 날아가는 외계인
  papa_quake:    { pad: 320, planet: 1.35, zmax: 0.8,  look: 1 },   // 표면을 한 바퀴 도는 폭발
  papa_nuke:     { pad: 300, planet: 1.35, zmax: 0.85, look: 1 },
  papa_bounce:   { pad: 420, planet: 1.35, zmax: 0.8,  look: 0.6 }, // 튀어 오르는 높이까지
  papa_tank:     { pad: 400, planet: 1.3,  zmax: 0.8,  look: 1.2 },
  mama_hunt:     { pad: 260, planet: 1.3,  zmax: 0.8,  look: 0.5 }, // 쫓는 외계인까지
  mama_orbital:  { pad: 240, planet: 1.35, zmax: 0.8,  look: 0.8 }, // 엄마 + 날아가는 로켓 + 핵
  mama_hole:     { pad: 300, planet: 1.35, zmax: 0.8,  look: 1 },   // 행성 외계인이 빨려 오는 모습
  mama_shield:   { pad: 380, planet: 1.3,  zmax: 0.8,  look: 1 },
  mama_mega:     { pad: 400, planet: 1.3,  zmax: 0.75, look: 1.2 },
};
const AUTO_MIN_AGE = 260;
const AUTO_COOLDOWN = 700;
// 핵 피해 — 행성에 닿은 총알 한 발이 기본 능력치로 HIT_UNIT(125) 정도: 첫 충돌 100 + 박힌 뒤 폭발 25
const CORE_HIT = 100, CORE_DET = 25, CORE_DIRECT = 40, CORE_PAPA = 30;
// 작전(미션)별 인트로 문구
const MISSION_TEXT = {
  classic: { title: '🪐 행성 파괴!', sub: '행성을 부숴라!', color: '#FFE45C' },
  far: { title: '🔭 장거리 요격!', sub: '아주 멀리 있는 행성 — 힘껏 당겨!', color: '#7FE3FF' },
  multi: { title: '🎯 다중 요격!', sub: '행성을 모두 부숴라!', color: '#FF8FE0' },
  bank: { title: '🎱 쿠션 작전!', sub: '쿠션에 튕겨야만 들어간다!', color: '#7FF5D8' },
};
const TAU = Math.PI * 2;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const len = (x, y) => Math.hypot(x, y);
const rand = (a, b) => a + Math.random() * (b - a);

export function preloadBackgrounds() { preloadSpace([1, 2, 3, 4, 5, 6, 7, 8].map(planetTexOf).concat(['saturn_ring_back', 'saturn_ring_front'])); }

export class Game {
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hooks = hooks;
    this.view = { dpr: 1, cw: 1, ch: 1 };
    this.cam = { x: 0, y: 0, z: 1 };
    this.pointer = { x: 0, y: 0, down: false };
    this.particles = [];
    this.time = 0;
    this.running = false;
    this._raf = null;
    this._bind();
    this.resize();
  }

  // ── 스테이지 시작 ─────────────────────────────────
  // stage: stagegen 결과, loadout: { mods, skins: {charId: {skinId, level}}, shots, charId }
  start(stage, loadout) {
    this.stopLoop();
    this.stage = stage;
    this.loadout = loadout;
    this.chapter = chapterInfo(stage.params.chapter);
    this.deco = makeSpaceDeco(stage);
    // 행성 여러 개 (다중 요격) — this.planet 은 대표(가장 먼) 행성
    this._coreK = 1 + GOLD_CORE_K * Math.min(4, (loadout.golds || []).length); // 골드카드가 많을수록 핵이 조금 더 단단하게
    this.planets = (stage.planets || [stage.planet]).map((S, k) => this._makePlanet(S, k));
    const pl = this.planet = this.planets[0];
    this.mission = stage.mission || 'classic';
    this.enemies = [
      ...stage.defenders.map((d, i) => this._makeEnemy(d.kind, d.hp, i, { ang: d.ang, pl: this.planets[d.pi || 0] || pl })),
      ...stage.ufos.map((u, i) => this._makeEnemy(u.kind, u.hp, 100 + i, { orbit: u.orbit, phase: u.phase, spin: u.speed, pl: this.planets[u.pi || 0] || pl })),
    ];
    this.items = stage.items.map((it, i) => ({ ...it, alive: true, phase: (i * 1.7) % TAU, pulled: false, vx: 0, vy: 0 }));
    this.meteors = stage.meteors.map((m) => ({ ...m, alive: true, r: { s: 22, m: 32, l: 46 }[m.size] }));
    this.walls = (stage.walls || []).map((w) => ({ ...w, hitAt: -1e9 }));
    this.starTotal = stage.items.filter((i) => i.type === 'star').length;
    this.starGot = 0;
    this.need = stage.need || 1;
    this.planetHits = 0;
    this.projectiles = [];
    this.particles = [];
    this.events = [];
    this.shotsLeft = loadout.shots;
    this.charId = loadout.charId || 'lobi';
    // 필살기: 게이지(캐릭터마다 따로 — 같은 캐릭터가 두 번 줄 서면(추가 장전) 그 둘은 한 게이지를 나눠 쓴다) · 가진 골드카드 · 이번 발사에 쓸 골드카드
    this.ult = normUlt(loadout.ult);
    this._shotChar = null; // 지금 날아가는 발사의 캐릭터 — 처치 게이지는 그 캐릭터에게
    this.golds = loadout.golds || [];
    this.armed = null;
    this._busyUntil = 0;
    this._ultShot = null; this._camFx = [];
    this.state = 'aiming';
    this.bubble = null;
    this._cleared = false;
    this.stats = { score: 0, kills: 0, bossKills: 0, bestMultiKill: 0, lastShotClear: false, blocksBroken: 0, crits: 0 };
    this.shotKills = 0;
    this.stateTime = 0;
    this.pull = null;
    this._preview = null;
    this._flash = 0; this._shake = 0; this._hitstop = 0; this._slowUntil = 0; this._starChain = 0; this._starAt = 0;
    this._interlude = null; this._panBack = 0;
    this._warmSprites();
    // 인트로: 목표 행성까지 한눈에 보여 주고 → 새총 쪽으로 돌아온다
    this.introUntil = this.time + 1900;
    Object.assign(this.cam, this._frame(this._union(this._slingBox(), this._planetBox(1.4), this._wallBox()), 40));
    const M = MISSION_TEXT[this.mission] || MISSION_TEXT.classic, n = this.planets.length;
    this._text(pl.x, pl.y - pl.R - 120, M.title, M.color, 34, 120);
    this._text(pl.x, pl.y - pl.R - 60, n > 1 ? `행성 ${n}개를 모두 부숴라!` : M.sub, '#FFFFFF', 24, 120);
    for (const q of this.planets) this._text(q.x, q.y + 8, q.biome || '', 'rgba(255,255,255,.9)', 18, 110);
    this._text(pl.x, pl.y + pl.R + 40, this.need > n ? `${this.need}발 이상 맞혀야 해!` : n > 1 ? '행성마다 한 방씩!' : '한 방이면 OK!', '#FFE45C', 20, 110);
    if (this.walls.some((w) => w.type === 'cushion')) this._text(pl.x, pl.y + pl.R + 90, '민트 쿠션에 튕겨서 맞혀 봐!', '#7FF5D8', 20, 110);
    this._initLineup(loadout.shots, this.charId);
    this._layoutLineup();
    this._emitHud();
    this.running = true;
    this._last = performance.now();
    this._acc = 0;
    this._loop();
  }

  _makePlanet(S, k) {
    const pl = {
      k, x: S.x, y: S.y, R: S.R, coreR: S.coreR, tex: S.tex, ring: S.ring, boss: S.boss, tint: S.tint, atm: S.atm, biome: S.biome,
      rings: S.rings.map((g) => ({ r0: g.r0, r1: g.r1, n: g.sectors, mat: g.mat, max: g.hp, hp: new Float32Array(g.sectors).fill(g.hp), lv: new Uint8Array(g.sectors) })),
      core: { hp: Math.round(S.coreHp * (this._coreK || 1)), max: Math.round(S.coreHp * (this._coreK || 1)) }, cells: 0, broken: 0, gone: false, exploding: 0,
    };
    for (const g of pl.rings) {
      g.cx = new Float32Array(g.n); g.cy = new Float32Array(g.n);
      for (let j = 0; j < g.n; j++) { const a = ((j + 0.5) / g.n) * TAU, rm = (g.r0 + g.r1) / 2; g.cx[j] = pl.x + Math.cos(a) * rm; g.cy[j] = pl.y + Math.sin(a) * rm; }
      pl.cells += g.n;
    }
    pl.gfx = new PlanetGfx(pl);
    return pl;
  }
  _world() { return { sling: this.stage.sling, home: this.stage.home, planets: this.planets, walls: this.walls }; }
  get alivePlanets() { return this.planets.filter((q) => !q.gone); }
  // 가장 가까운(앞쪽 우선) 살아 있는 행성 — 스킬 · 유도용
  _aimPl(b) { return aimPlanet(this.planets, b); }

  _makeEnemy(kind, hp, idx, extra) {
    const look = alienVariant(kind, this.stage.params.chapter, hash32(this.stage.seed, idx) % 7);
    const A = ALIENS[kind];
    return {
      position: { x: 0, y: 0 }, angle: 0, dead: false, hitT: -1e9, ...extra,
      game: { kind: 'alien', type: kind, hp, maxHp: hp, r: A.r * (kind === 'boss' ? 1.25 : 1.15), look, phase: Math.random() * TAU, hitFlash: 0 },
    };
  }

  _warmSprites() {
    const defs = [];
    for (const c of CHARACTERS) {
      const sk = this.loadout.skins[c.id];
      const look = SKIN[sk?.skinId] || SKIN[`${c.id}_normal`];
      defs.push(charSprite(look, 'idle', true), charSprite(look, 'fly', true), charSprite(look, 'happy', true));
    }
    for (const e of this.enemies) { defs.push(...alienDefs(e.game)); const fx = deathFx(e.game); if (fx) defs.push(fx.def); }
    defs.push(ROBOT_IDLE, ROBOT_HAPPY);
    warm(defs);
  }

  destroy() { this.stopLoop(); this._unbind(); }

  stopLoop() {
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  setChar(id) {
    if (!CHAR[id]) return;
    if (this.actors?.length && !this.actors.some((a) => a.id === id)) return; // 이미 쏜 캐릭터는 다시 못 고른다
    if (this.state === 'aiming' && this.actors?.length && this.actors[0].id !== id) {
      const k = this.actors.findIndex((a, i) => i > 0 && a.id === id);
      if (k > 0) [this.actors[0], this.actors[k]] = [this.actors[k], this.actors[0]];
      this.pull = null;
      this.bubble = null;
      this.charId = id;
      this._layoutLineup();
    }
    this.charId = id;
    if (this.armed && GOLD[this.armed].char !== id) this.armed = null; // 다른 캐릭터로 바꾸면 필살기 장전 해제
    this._emitHud();
  }

  // ── 필살기 (골드카드) ─────────────────────────────
  // 게이지가 가득 찼을 때 조준 전에 고른다. 다른 캐릭터의 골드카드면 그 캐릭터로 바꿔 태운다
  armUlt(id) {
    const g = GOLD[id];
    if (!g || this.state !== 'aiming' || this.pull || this.ult[g.char] < ULT_MAX || !this.golds.includes(id)) return false;
    if (this.charId !== g.char) {
      if (!this.actors?.some((a) => a.id === g.char)) return false;
      this.setChar(g.char);
      if (this.charId !== g.char) return false;
    }
    this.armed = id;
    const sl = this.stage.sling;
    this._text(sl.x, sl.y - 150, `${g.icon} ${g.name} 장전!`, '#FFD34A', 28, 80);
    this.particles.push({ type: 'ring', x: sl.x, y: sl.y, r: 20, maxR: 170, rk: 0.12, lw: 10, life: 28, max: 28, color: '#FFD34A' });
    this.particles.push({ type: 'glow', x: sl.x, y: sl.y, size: 160, grow: 0.6, color: 'rgba(255,215,90,.9)', life: 24, max: 24 });
    sfx('grow', { vol: 0.8, rate: 0.8 }); sfx('star', { vol: 0.7, rate: 0.9 });
    this._emitHud();
    return true;
  }
  disarmUlt() { if (!this.armed) return; this.armed = null; this._emitHud(); }
  _gainUlt(v, id = this._shotChar || this.charId) {
    if (!(id in this.ult) || this.ult[id] >= ULT_MAX) return;
    this.ult[id] = Math.min(ULT_MAX, this.ult[id] + v);
    this._hudDirty = true;
  }

  // 교체(⟳): 새총에 올라탄 캐릭터가 폴짝 내려 줄 맨 뒤로 가고, 줄이 한 칸씩 밀려 다음 타자가 올라탄다
  cycleQueue() {
    if (this.state !== 'aiming' || this.loading() || !this.actors || this.actors.length < 2) return false;
    const old = this.actors.shift();
    this.actors.push(old);
    this.pull = null; this._preview = null; this.bubble = null;
    stretchEnd();
    this.charId = this.actors[0].id;
    if (this.armed && GOLD[this.armed]?.char !== this.charId) this.armed = null; // 교체하면 다른 캐릭터의 필살기 장전 해제
    this._layoutLineup();
    // 내려가는 쪽이 먼저 뛰어내리고, 조금 뒤 새 타자가 올라온다
    if (old.path.length) { old.path[0].t0 = this.time; old.path[0].h = 80; }
    const nf = this.actors[0];
    if (nf.path.length) nf.path[0].t0 = this.time + 260;
    this._recycleAt = this.time;
    sfx('select', { vol: 0.6, rate: 0.9, pan: -0.6 });
    this._emitHud();
    return true;
  }
  // 교체 버튼 자리 (새총 왼쪽 아래 땅 위) — 화면에서 늘 비슷한 크기
  _recycleBtn() {
    if (this.state !== 'aiming' || !this.actors || this.actors.length < 2 || this.pull) return null;
    const sl = this.stage.sling, x = sl.x - 46, r = 25 * clamp(1 / this.cam.z, 0.85, 2.4);
    return { x, y: this._groundAt(x) + r + 8, r };
  }

  // ── 대기열: 남은 발사 = 새총 왼쪽에 줄 선 머리들 ─────────────
  _initLineup(n, first) {
    const ids = CHARACTERS.map((c) => c.id);
    const k = Math.max(0, ids.indexOf(first));
    this.actors = Array.from({ length: Math.max(0, n) }, (_, i) => ({ id: ids[(k + i) % ids.length], x: 0, y: 0, path: [], land: -1e9 }));
    this.lineup = this.actors.map((a) => a.id); // 이번 스테이지 출전 명단 (쏜 캐릭터 = 명단에 있는데 줄에 없는 캐릭터)
    const gap = this._queueGap(this.actors.length);
    this.actors.forEach((a, i) => { const p = this._slotPos(i, a.id, gap); a.x = p.x; a.y = p.y; });
  }
  _queueGap(q) { return clamp(300 / Math.max(1, q - 1), 64, 84); } // 넉넉한 간격 — 다닥다닥 붙지 않게
  // 코코비 행성 표면 높이
  _groundAt(x) { const h = this.stage.home; return h.cy - Math.sqrt(Math.max(0, h.r * h.r - (x - h.cx) * (x - h.cx))); }
  _slotPos(k, id, gap) {
    const x = this.stage.sling.x - 96 - Math.min(k, QUEUE_SHOW - 1) * gap;
    return { x, y: this._groundAt(x) - this.projStats(id).r * 1.22 };
  }
  _layoutLineup() {
    const sl = this.stage.sling;
    const loaded = this.state === 'aiming';
    const gap = this._queueGap(this.actors.length - (loaded ? 1 : 0));
    this.actors.forEach((a, i) => {
      const toSling = loaded && i === 0;
      const to = toSling ? { x: sl.x, y: sl.y } : this._slotPos(i - (loaded ? 1 : 0), a.id, gap);
      const end = a.path.length ? a.path[a.path.length - 1] : { tx: a.x, ty: a.y };
      if (Math.hypot(to.x - end.tx, to.y - end.ty) < 1) return;
      // 땅을 따라 통통 몇 번 뛰어서 이동 (한 번에 ~70px)
      const hops = (fx, tx, t0, h = 38) => {
        const r = this.projStats(a.id).r * 1.22, n = Math.max(1, Math.round(Math.abs(tx - fx) / 70)), out = [];
        for (let k = 1; k <= n; k++) { const x = fx + ((tx - fx) * k) / n; out.push({ tx: x, ty: this._groundAt(x) - r, h, dur: 240 }); }
        out[0].fx = a.x; out[0].fy = a.y; out[0].t0 = t0;
        return out;
      };
      if (toSling) {
        const mx = sl.x - 34;
        a.path = [...hops(a.x, mx, this.time, 34), { tx: to.x, ty: to.y, h: 90, dur: 430, toSling: true }];
      } else {
        a.path = Math.abs(to.x - a.x) > 30 ? hops(a.x, to.x, this.time + 160 + i * 110) : [{ fx: a.x, fy: a.y, tx: to.x, ty: to.y, h: 20, dur: 300, t0: this.time + 160 + i * 110 }];
      }
    });
  }
  _updateLineup() {
    if (!this.actors) return;
    for (const a of this.actors) {
      const h = a.path[0];
      if (!h || this.time < h.t0) continue;
      const u = Math.min(1, (this.time - h.t0) / h.dur);
      a.x = h.fx + (h.tx - h.fx) * u;
      a.y = h.fy + (h.ty - h.fy) * u - h.h * 4 * u * (1 - u);
      if (u < 1) continue;
      a.path.shift();
      a.land = this.time;
      const nx = a.path[0];
      if (nx) { nx.fx = a.x; nx.fy = a.y; nx.t0 = this.time; }
      sfx(h.toSling ? 'select' : 'land', { vol: h.toSling ? 0.8 : 0.25, rate: 1.15, pan: -0.6 });
      if (h.toSling && a === this.actors[0] && this.state === 'aiming') {
        this._say(a.id);
        if (this.shotsLeft === 1 && this.loadout.shots > 1) {
          const sl = this.stage.sling;
          this._text(sl.x, sl.y - 120, '마지막 한 발!', '#FF6B6B', 30, 100);
        }
      }
    }
  }
  loading() { return this.state === 'aiming' && !!this.actors?.[0]?.path.length; }
  _say(id) {
    const L = CHAR_LINES[id];
    if (!L) return;
    let pool = L.load;
    if (this.shotsLeft === 1 && this.loadout.shots > 1) pool = L.last;
    else if (this.stage.params.boss && Math.random() < 0.5) pool = L.boss;
    let text = pool[Math.floor(Math.random() * pool.length)];
    if (text === this._lastLine && pool.length > 1) text = pool[(pool.indexOf(text) + 1) % pool.length];
    this._lastLine = text;
    this.bubble = { id, text, t0: this.time, dur: 2100 };
  }

  // ── 투사체 능력치 (스킨 + 런 카드) ──────────────────
  projStats(charId) {
    const c = CHAR[charId];
    const mods = charMods(this.loadout.mods, charId);
    const sk = this.loadout.skins[charId] || { skinId: `${charId}_normal`, level: 1 };
    const ss = skinStats(sk.skinId, sk.level);
    const scale = 1 + mods.scale + ss.scale;
    return {
      char: c, look: SKIN[sk.skinId] || SKIN[`${charId}_normal`], grade: SKIN[sk.skinId]?.grade || 'normal',
      r: c.radius * scale, scale,
      atk: (1 + ss.atk) * (1 + mods.atk) * (0.85 + 0.15 * c.mass),
      critChance: Math.min(0.9, 0.05 + ss.crit + mods.crit),
      critMult: 1.5 + ss.critMult + mods.critMult,
      skillMult: 1 + ss.skill + mods.skill,
      speedMult: 1 + mods.speed,
      pierce: mods.pierce,
      skillUses: mods.skillUses,
      shockwave: mods.shockwave,
      mods,
      fx: skinFx(sk.skinId, sk.level),
    };
  }

  // ── 루프 ─────────────────────────────────────────
  _loop() {
    if (!this.running) return;
    const now = performance.now();
    const dt = Math.min(100, now - this._last);
    this._last = now;
    this._acc += this.paused ? 0 : dt; // 슬로모션은 틱을 줄이지 않고 틱마다 시간 배율(_ts)로 — 매 프레임 부드럽게 움직인다
    while (this._acc >= BASE_DT) { this._tick(); this._acc -= BASE_DT; }
    this._render();
    this._raf = requestAnimationFrame(() => this._loop());
  }

  _tick() {
    // 쾅! 하는 순간 잠깐 멈춤 — 시간도 같이 멈춰야 부스터·돌진 지속 스텝이 미리보기와 똑같다
    if (this._hitstop > 0) { this._hitstop--; this._updateCamera(); return; }
    const ts = this._ts = this.time < this._slowUntil ? 0.3 : 1;
    this.time += BASE_DT * ts;
    this.stateTime += BASE_DT * ts;
    for (const e of this.events) if (!e.done && this.time >= e.at) { e.done = true; e.fn(); }
    this.events = this.events.filter((e) => !e.done);
    this._updatePreview();
    this._updateWorld();
    // 총알은 고정 스텝 물리라 슬로모션 땐 몇 틱에 한 번만
    this._pacc = (this._pacc || 0) + ts;
    while (this._pacc >= 1) { this._pacc -= 1; this._updateProjectiles(); }
    this._updateParticles();
    this._flightSound();
    this._updateLineup();
    this._updateState();
    this._updateCamera();
    if (this._hudDirty) { this._hudDirty = false; this._emitHud(); }
  }
  // 날아가는 동안 바람 소리 — 빠를수록 · 내려오며 가속할수록 (끊기면 audio 쪽에서 저절로 꺼짐)
  _flightSound() {
    if (this.state !== 'flying') return;
    const p = this._lead();
    if (!p) return;
    const sp = len(p.vx, p.vy), prev = this._windSp ?? sp;
    this._windSp = sp;
    const accel = clamp((sp - prev) * 4, 0, 1); // 틱마다 빨라지는 정도
    this._windFall = (this._windFall || 0) * 0.9 + (p.vy > 0 ? accel : 0) * 0.1;
    flightWind(clamp((sp - 4) / 36, 0, 1), clamp(this._windFall * 3, 0, 1));
  }
  _later(ms, fn) { this.events.push({ at: this.time + ms, fn }); }

  // ── 행성 ─────────────────────────────────────────
  // 각도 a 쪽에서 살아 있는 가장 바깥 표면 반지름 (없으면 핵, 핵도 없으면 0)
  _surfR(a, pl = this.planet) {
    for (const g of pl.rings) { const j = Math.floor((((a % TAU) + TAU) % TAU) / TAU * g.n) % g.n; if (g.hp[j] > 0) return g.r1; }
    return pl.core.hp > 0 ? pl.coreR : 0;
  }
  // 반지름 r 의 원(행성 중심 기준 dx, dy)과 겹치는 살아 있는 셀 — 바깥 지층부터
  _cellAt(dx, dy, r, pl = this.planet) {
    const d = len(dx, dy), a = Math.atan2(dy, dx);
    const da = Math.min(0.6, (r * 0.7) / Math.max(1, d));
    for (let i = 0; i < pl.rings.length; i++) {
      const g = pl.rings[i];
      if (g.r1 < d - r * 0.75 || g.r0 > d + r * 0.75) continue;
      for (const aa of [a, a - da, a + da]) {
        const j = Math.floor((((aa % TAU) + TAU) % TAU) / TAU * g.n) % g.n;
        if (g.hp[j] > 0) return { i, j, pl };
      }
    }
    return null;
  }

  // 셀 피해. 부서지면 true
  _damageCell(i, j, dmg, pl = this.planet) {
    const g = pl.rings[i], hp = g.hp[j];
    if (hp <= 0 || pl.gone) return false;
    g.hp[j] = hp - dmg;
    const lv = g.hp[j] <= 0 ? 3 : g.hp[j] < g.max * 0.35 ? 2 : g.hp[j] < g.max * 0.7 ? 1 : 0;
    if (lv !== g.lv[j]) { g.lv[j] = lv; pl.gfx.dirty = true; }
    if (g.hp[j] > 0) return false;
    g.hp[j] = 0;
    pl.broken++;
    const P = this.stage.params;
    const pts = Math.round(MATERIALS[g.mat].score * 0.6 * (1 + 0.05 * (P.stage - 1)));
    this.stats.score += pts;
    this.stats.blocksBroken++;
    // 파편: 행성 바깥쪽으로 튀어 나간다
    const x = g.cx[j], y = g.cy[j], nx = (x - pl.x) / ((g.r0 + g.r1) / 2), ny = (y - pl.y) / ((g.r0 + g.r1) / 2);
    for (let k = 0; k < 3; k++) {
      const s = rand(3, 9);
      this.particles.push({ type: 'img', img: `chunk_${(j + k) % 5}`, x, y, vx: nx * s + rand(-2, 2), vy: ny * s + rand(-2, 2), rot: rand(0, 6), vr: rand(-0.2, 0.2), size: rand(18, 34), life: 60, max: 60, drag: 0.98 });
    }
    this._puff(x, y, i === 0 ? '#C98A55' : (MATERIALS[g.mat].fill), 4);
    sfx(g.mat === 'iron' || g.mat === 'alloy' ? 'break_rock' : 'planet_crack', { vol: 0.5, rate: rand(0.9, 1.2), pan: this._pan(x) });
    this._hudDirty = true;
    return true;
  }

  _coreDamage(dmg, at = null, pl = this.planet) {
    const c = pl.core;
    if (c.hp <= 0 || dmg <= 0) return;
    c.hp -= dmg;
    if (at && c.hp > 0) this._text(at.x, at.y - 70, `핵 -${Math.max(1, Math.round((dmg / c.max) * 100))}%`, '#FFB04A', 22);
    this._hudDirty = true;
    if (c.hp <= 0) { c.hp = 0; this._explodePlanet(pl); }
  }

  // 반경 안의 셀 · 핵 · 외계인 · 운석에 폭발 피해
  _blast(x, y, R, dmg, p, color = '#FFB000', big = false, core = 0) {
    for (const pl of this.planets) {
      if (pl.gone || len(pl.x - x, pl.y - y) > pl.R + R + 30) continue;
      for (let i = 0; i < pl.rings.length; i++) {
        const g = pl.rings[i];
        for (let j = 0; j < g.n; j++) {
          if (g.hp[j] <= 0) continue;
          const d = len(g.cx[j] - x, g.cy[j] - y);
          if (d > R + 24) continue;
          this._damageCell(i, j, dmg * (1 - 0.6 * Math.min(1, d / R)), pl);
        }
      }
      if (core > 0 && !pl.gone && len(pl.x - x, pl.y - y) < pl.R + R * 0.6) this._coreDamage(core, { x, y }, pl);
    }
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = len(e.position.x - x, e.position.y - y);
      if (d < R + e.game.r) this._damageEnemy(e, dmg * (1 - 0.5 * Math.min(1, d / R)), e.position, false);
    }
    for (const m of this.meteors) if (m.alive && len(m.x - x, m.y - y) < R + m.r) this._breakMeteor(m);
    // 연출
    this.particles.push({ type: 'glow', x, y, size: R * 1.1, grow: 0.4, color: 'rgba(255,230,150,.95)', life: 22, max: 22 });
    this.particles.push({ type: 'ring', x, y, r: R * 0.2, maxR: R * 1.25, rk: 0.16, lw: 10, life: 26, max: 26, color });
    for (let i = 0; i < (big ? 12 : 7); i++) {
      const a = Math.random() * TAU, s = rand(2, 7) * (big ? 1.5 : 1);
      this.particles.push({ type: 'img', img: 'fire', add: true, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: a + Math.PI / 2, size: R * rand(0.25, 0.45), life: 24, max: 24, drag: 0.93 });
    }
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU, s = rand(2, 8);
      this.particles.push({ type: 'circle', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: rand(4, 9), life: 30, max: 30, color: i % 2 ? color : '#FFFFFF', drag: 0.95 });
    }
    this._shake = Math.max(this._shake, Math.min(24, R / 8));
    impact(clamp(R / 320, 0.3, 0.75) + (big ? 0.25 : 0), { pan: this._pan(x) }); // 반경이 클수록 깊게
    void p;
  }

  // 핵 붕괴 → 행성 대폭발
  _explodePlanet(pl = this.planet) {
    if (pl.exploding) return;
    pl.exploding = this.time;
    // 다중 요격: 마지막 행성이 터져야 클리어 (그 전 행성은 폭발만 — 남은 총알은 계속 난다)
    const last = this.planets.every((q) => q.exploding), nDone = this.planets.filter((q) => q.exploding).length;
    if (last) this._enter('clearing');
    this._hitstop = 6;
    this._slowUntil = this.time + (last ? 620 : 520);
    // 행성이 여럿이면: 폭발 여운 → 남은 행성 비추기 → 새총으로 천천히 돌아오기 (_updateCamera · _updateState)
    if (!last) this._interlude = { pl, t0: this.time, focusAt: 0 };
    this._flash = last ? 1 : 0.6;
    this._shake = last ? 40 : 26;
    impact(1, { xl: true, pan: this._pan(pl.x) }); // 쾅 + 길게 우르릉
    // 남은 지층은 전부 파편이 되어 사방으로
    // 파편은 최대 ~70조각만 (셀마다 하나씩 그리면 수백 장이라 폭발 순간 버벅인다) — 대신 조금 크게
    let live = 0;
    for (const g of pl.rings) for (let j = 0; j < g.n; j++) if (g.hp[j] > 0) live++;
    const every = Math.max(1, Math.ceil(live / 70)), big = Math.min(1.8, Math.sqrt(every));
    let c = 0;
    for (const g of pl.rings) {
      for (let j = 0; j < g.n; j++) {
        if (g.hp[j] <= 0) continue;
        g.hp[j] = 0;
        if (c++ % every) continue;
        const x = g.cx[j], y = g.cy[j], d = len(x - pl.x, y - pl.y) || 1, s = rand(5, 16) * (0.6 + d / pl.R);
        this.particles.push({ type: 'img', img: `chunk_${j % 5}`, x, y, vx: ((x - pl.x) / d) * s, vy: ((y - pl.y) / d) * s, rot: rand(0, 6), vr: rand(-0.25, 0.25), size: rand(26, 60) * big, life: rand(80, 130), max: 130, drag: 0.985 });
      }
    }
    pl.gone = true;
    pl.gfx.dirty = true;
    // 충격파 · 섬광 · 불덩이
    this.particles.push({ type: 'glow', x: pl.x, y: pl.y, size: pl.R * 1.6, grow: 1.4, color: 'rgba(255,240,190,1)', life: 70, max: 70, fadeK: 1.2 });
    for (let k = 0; k < 4; k++) this.particles.push({ type: 'ring', x: pl.x, y: pl.y, r: pl.R * 0.3, maxR: pl.R * (2.2 + k * 0.9), rk: 0.05 + k * 0.012, lw: 22 - k * 4, life: 60 + k * 14, max: 60 + k * 14, color: ['#FFFFFF', '#FFE45C', '#FF9A2E', '#FF5AA8'][k] });
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * TAU, s = rand(4, 18);
      this.particles.push({ type: 'img', img: 'fire', add: true, x: pl.x, y: pl.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: a + Math.PI / 2, size: rand(60, 140), life: rand(30, 55), max: 55, drag: 0.95 });
    }
    // 붙어 있던 슬라임 · 외계인 · UFO 는 폭풍에 휩쓸려 사방으로 빙글빙글 날아간다
    for (const e of this.enemies) {
      if (e.dead || (!last && e.pl !== pl)) continue;
      // 후폭풍: 행성 중심에서 바깥으로 확 밀려나 쓸려 간다 (살짝 비스듬히 + 적당한 공중제비)
      const dx = e.position.x - pl.x, dy = e.position.y - pl.y, d = len(dx, dy) || 1, ux = dx / d, uy = dy / d;
      const s = rand(17, 24) * (e.orbit ? 0.8 : 1), side = rand(-0.25, 0.25);
      e.game.r *= 1.6; // 카메라가 멀리 빠져 있어서 크게 — 날아가는 게 잘 보이게
      e.flung = { vx: (ux - uy * side) * s, vy: (uy + ux * side) * s, vr: (Math.random() < 0.5 ? -1 : 1) * rand(0.05, 0.09), born: this.time, delay: rand(0, 70), s0: s, ux, uy };
      e.game.hitFlash = 1;
      this._killEnemy(e, true);
    }
    for (const p of this.projectiles) if (p.embedded && (last || p.embedPl === pl)) p.dead = true;
    if (last) this.particles = this.particles.filter((q) => q.type !== 'text'); // 큰 글씨만 남긴다
    const bonus = Math.round((1000 + 150 * this.stage.params.stage) / (last ? 1 : 2));
    this.stats.score += bonus;
    const n = this.planets.length;
    this._text(pl.x, pl.y - 30, n > 1 ? `행성 파괴! ${nDone}/${n}` : '행성 파괴!', '#FFE45C', 46, 120);
    this._text(pl.x, pl.y + 40, `+${bonus}`, '#FFFFFF', 30, 120);
    if (!last) { this._hudDirty = true; return; }
    // 이어지는 불꽃놀이
    for (const [ms, n] of [[450, 0], [800, 1], [1150, 2], [1500, 3]]) {
      this._later(ms, () => {
        sfx('firework', { vol: 0.7, rate: 0.9 + n * 0.08 });
        const x = pl.x + rand(-1, 1) * pl.R * 1.6, y = pl.y + rand(-1, 0.6) * pl.R * 1.4;
        const col = ['#FFE45C', '#7FE3FF', '#FF8FE0', '#8BE04E'][n];
        for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU, s = rand(5, 9); this.particles.push({ type: 'circle', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: rand(5, 9), life: 46, max: 46, color: i % 3 ? col : '#FFFFFF', drag: 0.94, g: 0.04 }); }
        this.particles.push({ type: 'glow', x, y, size: 120, grow: 0.6, color: 'rgba(255,255,255,.9)', life: 18, max: 18 });
      });
    }
    this._later(300, () => sfx('clear', { vol: 0.8 }));
    this._hudDirty = true;
  }

  // ── 외계인 (행성 표면 수비대 · 궤도 UFO) ─────────────
  _damageEnemy(e, dmg, at, crit) {
    const d = e.game;
    if (e.dead || d.hp <= 0) return false;
    d.hp -= dmg;
    d.hitFlash = 1;
    if (crit && dmg > 8) { this._text(at.x, at.y - 20, 'CRITICAL!', '#FF4A4A', 22); sfx('crit', { pan: this._pan(at.x) }); }
    if (d.type === 'boss' && !d.angry && d.hp > 0 && d.hp < d.maxHp * 0.5) { d.angry = true; sfx('boss_angry'); }
    if (d.hp > 0) {
      sfx(d.type === 'slime' ? 'slime_hit' : d.type === 'boss' ? 'boss_hit' : 'alien_hit', { vol: 0.7, pan: this._pan(at.x) });
      this._puff(at.x, at.y, d.look?.color || ALIENS[d.type].color, 4);
      return false;
    }
    this._killEnemy(e);
    return true;
  }
  _killEnemy(e, flung = false) {
    if (e.dead) return;
    e.dead = true;
    const d = e.game, P = this.stage.params;
    d.hp = 0;
    const pts = Math.round(ALIENS[d.type].score * Math.max(1, P.enemyHp) * 0.5);
    this.stats.score += pts;
    this.stats.kills++;
    this.shotKills++;
    this._gainUlt(ULT_KILL);
    if (d.type === 'boss') { this.stats.bossKills++; this._shake = Math.max(this._shake, 18); }
    const { x, y } = e.position, color = d.look?.color || ALIENS[d.type].color;
    if (flung) { this._hudDirty = true; return; } // 날아가는 모습은 _updateWorld 가 그린다
    const fx = deathFx(d);
    if (fx) this.particles.push({ type: 'sprite', def: fx.def, x, y: y + (fx.dy || 0), w: d.r * fx.w, life: fx.life, max: fx.life });
    for (let i = 0; i < (fx ? 6 : 12); i++) {
      const a = Math.random() * TAU, s = rand(1, 6);
      this.particles.push({ type: 'circle', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: rand(4, 10), life: 40, max: 40, color: i % 3 ? color : '#FFFFFF', drag: 0.95 });
    }
    this.particles.push({ type: 'ring', x, y, r: 6, maxR: d.r * 2.4, life: 22, max: 22, color });
    const pan = this._pan(x);
    if (d.type === 'slime') sfx('slime_pop', { pan });
    else if (d.type === 'drone') { sfx('ufo_crash', { pan, vol: 0.7 }); impact(0.3, { pan }); }
    else if (d.type === 'boss') { sfx('boss_die', { vol: 0.7 }); impact(0.9, { pan }); }
    else sfx(`alien_die${1 + (this.stats.kills % 3)}`, { pan });
    if (this.state !== 'clearing') this._text(x, y - 16, `+${pts}`, '#FFE45C', d.type === 'boss' ? 30 : 20);
    this._hudDirty = true;
  }

  _breakMeteor(m) {
    m.alive = false;
    for (let k = 0; k < 4; k++) {
      const a = Math.random() * TAU, s = rand(2, 7);
      this.particles.push({ type: 'img', img: `chunk_${k}`, x: m.x, y: m.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: rand(0, 6), vr: rand(-0.3, 0.3), size: m.r * rand(0.5, 0.9), life: 50, max: 50, drag: 0.97 });
    }
    this._puff(m.x, m.y, '#A8775A', 6);
    impact(0.22, { pan: this._pan(m.x) });
    this.stats.score += 30;
    this._text(m.x, m.y - 10, '+30', '#FFFFFF', 16);
  }

  // ── 매 스텝: 외계인 위치 · 자석 · 표면 붕괴 ─────────────
  _updateWorld() {
    const t = this.time;
    for (const e of this.enemies) {
      const d = e.game, pl = e.pl || this.planet;
      if (e.flung) {
        const f = e.flung, ts = this._ts || 1;
        d.hitFlash = 0;
        if (t - f.born < f.delay) continue; // 폭풍이 닿는 순간까지 아주 잠깐
        // 처음엔 확 밀려나고 점점 느려진다 (바람에 쓸려 가는 느낌) — 회전도 속도에 비례해서 잦아든다
        e.position.x += f.vx * ts; e.position.y += f.vy * ts;
        const sp = len(f.vx, f.vy);
        e.angle += f.vr * ts * (0.35 + 0.65 * Math.min(1, sp / f.s0));
        const dmp = Math.pow(0.975, ts); f.vx *= dmp; f.vy *= dmp;
        // 뒤로 흩날리는 먼지
        if (sp > 4 && Math.random() < 0.3 * ts) this.particles.push({ type: 'circle', x: e.position.x - f.vx * 2, y: e.position.y - f.vy * 2, vx: f.vx * 0.15 + rand(-1, 1), vy: f.vy * 0.15 + rand(-1, 1), size: rand(4, 9), life: 22, max: 22, color: 'rgba(255,240,220,.7)', drag: 0.9 });
        if (t - f.born > 2800) e.flung = null;
        continue;
      }
      d.hitFlash = Math.max(0, d.hitFlash - 0.08);
      if (e.dead) continue;
      if (e.orbit) {
        const a = e.phase + (e.spin * t) / 1000;
        e.position.x = pl.x + Math.cos(a) * e.orbit;
        e.position.y = pl.y + Math.sin(a) * e.orbit * 0.92;
        e.angle = Math.sin(t / 400 + d.phase) * 0.3;
      } else {
        // 발밑이 부서지면 구덩이로 떨어진다
        if (!pl.gone && this._surfR(e.ang, pl) < pl.R - 1) { this._killEnemy(e); continue; }
        const r = pl.R + d.r * 0.95;
        e.position.x = pl.x + Math.cos(e.ang) * r;
        e.position.y = pl.y + Math.sin(e.ang) * r;
        e.angle = e.ang + Math.PI / 2;
      }
    }
    // 자석: 범위 안 아이템을 쏙쏙 끌어온다
    for (const p of this.projectiles) {
      const rad = p.fx?.radar ? 130 + 20 * p.fx.radar.L : 0;
      if (p.dead || p.embedded || !(p.magnetUntil > t || rad)) continue;
      const R = Math.max(p.magnetUntil > t ? this._magnetR(p) : 0, rad);
      for (const it of this.items) {
        if (!it.alive || it.type === 'boost' || it.type === 'grow') continue; // 비행을 바꾸는 아이템은 안 끌어온다 (궤적 미리보기 그대로 날도록)
        const dx = p.x - it.x, dy = p.y - it.y, d = len(dx, dy);
        if (d > R && !it.pulled) continue;
        it.pulled = p;
        const s = Math.min(48, len(it.vx, it.vy) + 1.8);
        it.vx = (dx / d) * s; it.vy = (dy / d) * s;
      }
    }
    for (const it of this.items) {
      if (!it.alive || !it.pulled) continue;
      if (it.pulled.dead) { it.pulled = false; it.vx = it.vy = 0; continue; }
      it.x += it.vx; it.y += it.vy;
    }
  }
  _magnetR(p) { return 330 * Math.sqrt(p.grow); }

  // ── 발사 · 스킬 ─────────────────────────────────────
  _launch(pullX, pullY) {
    const st = this.projStats(this.charId);
    const f = clamp(len(pullX, pullY) / MAX_PULL, 0, 1);
    const speed = LAUNCH_SPEED * f * st.speedMult;
    const ang = Math.atan2(-pullY, -pullX);
    const sl = this.stage.sling;
    const p = this._makeProjectile(sl.x, sl.y, st, { x: Math.cos(ang) * speed, y: Math.sin(ang) * speed });
    this._skinLaunch(p, st);
    const v = capLaunch({ vx: p.vx, vy: p.vy }, this._world()); // 하늘 천장 — 미리보기와 같은 값
    p.vx = v.vx; p.vy = v.vy;
    // 장전한 필살기는 그 캐릭터가 쏠 때만 — 어떤 경로로든 다른 캐릭터로 바뀌었으면 해제 (게이지도 그대로)
    if (this.armed && (GOLD[this.armed]?.char !== this.charId || (this.ult[this.charId] || 0) < ULT_MAX)) this.armed = null;
    if (this.armed) {
      const g = GOLD[this.armed];
      this.armed = null;
      this.ult[this.charId] = 0; // 이 캐릭터의 게이지만 비운다 — 줄에 같은 캐릭터가 또 있으면 그 총알도 다시 채워야 쓸 수 있다
      this._ultShot = { id: g.id, t0: this.time }; this._camFx = []; // 필살기 카메라 (_ultCam)
      this._applyUlt(p, g);
      this.hooks.onUlt?.(g);
    } else { this._gainUlt(ULT_SHOT, this.charId); this._ultShot = null; this._camFx = []; }
    this._shotChar = this.charId;
    this.shotsLeft--;
    this.actors?.shift();
    this.bubble = null;
    this.shotKills = 0;
    this._preview = null;
    // 고무줄이 탁! 풀리며 튕겨 나간다 (세게 당길수록 크게) — 바람 소리는 날아가는 동안 flightWind 가 이어 간다
    stretchEnd();
    sfx('snap', { vol: 0.45 + 0.55 * f, rate: 1.1 - 0.2 * f }); sfx('launch', { vol: 0.35 + 0.45 * f }); sfx('whoosh', { vol: 0.3 + 0.4 * f });
    this._shake = 6 * f;
    this.state = 'flying';
    this.stateTime = 0;
    this._emitHud();
  }

  _makeProjectile(x, y, st, vel, parent = null) {
    const child = !!parent;
    const r0 = child ? st.r * 0.72 : st.r;
    const p = {
      x, y, vx: vel.x, vy: vel.y, stats: st, r0, grow: parent ? parent.grow : 1, r: r0 * (parent ? parent.grow : 1),
      look: st.look, charId: st.char.id, child, angle: 0,
      skillLeft: child ? 0 : st.skillUses, born: this.time, trail: [],
      autoAt: this.time + AUTO_MIN_AGE, firstHit: false, crit: false,
      starPow: parent ? parent.starPow : 0, bomb: parent ? parent.bomb : 0,
      boostUntil: parent ? parent.boostUntil : 0, magnetUntil: parent ? parent.magnetUntil : 0,
      dir: vel.x < -0.5 ? -1 : 1, // 쏜 방향 — 얼굴은 그대로
      dead: false, embedded: 0, growAt: -1e9,
      // 스킨 효과: 분열 조각은 히어로 펀치만 이어받는다
      fx: parent ? (parent.fx?.hero_punch ? { hero_punch: parent.fx.hero_punch } : {}) : st.fx,
      gm: parent ? parent.gm : st.fx.glide ? 0.82 - 0.02 * st.fx.glide.L : 1,
      shieldLeft: parent ? 0 : st.fx.bubble_shield ? (st.fx.bubble_shield.L >= 4 ? 2 : 1) : 0,
      starCap: 0.2,
    };
    this.projectiles.push(p);
    return p;
  }
  _itemMult(p) { return Math.pow(p.grow, 1.4) * (1 + p.starPow) * (p.boostUntil > this.time ? 1.2 : 1); }
  // ── 스킨 자동 효과 ───────────────────────────────
  // 발사 순간: 🚀 발사 부스터 · 🎩 매직 스타
  _skinLaunch(p, st) {
    const fx = st.fx, t = this.time;
    if (fx.launch_boost) {
      const L = fx.launch_boost.L, k = 1.12 + 0.02 * L;
      p.vx *= k; p.vy *= k;
      // 지속 시간은 '물리 스텝 수'로 맞춘다 (미리보기와 한 스텝도 안 어긋나게: 발사 직후 1..N 스텝)
      p.boostUntil = t + (Math.round((500 + 100 * L) / BASE_DT) + 0.5) * BASE_DT;
      this._text(p.x, p.y - 70, '🚀 발사 부스터!', '#7FE3FF', 22);
      sfx('boost', { vol: 0.7 });
      this._zoomKick = 0.12;
    }
    if (fx.magic_star) {
      const add = 0.06 + 0.02 * fx.magic_star.L;
      p.starPow += add; p.starCap = 0.2 + add;
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + rand(-1.1, 1.1), s = rand(3, 8); this.particles.push({ type: 'img', img: `sparkle_${i % 2}`, add: true, x: p.x, y: p.y - p.r, vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: rand(16, 28), life: 30, max: 30, drag: 0.94 }); }
      this._text(p.x, p.y - 70, '🎩 매직 스타!', '#FFE45C', 22);
      sfx('star', { vol: 0.7, rate: 1.2 });
    }
  }
  // 비행 중: 🦇 박쥐 분신 — 행성 근처에서 박쥐가 갈라져 행성으로
  _skinFly(p) {
    const f = p.fx?.bats, pl = this._aimPl(p), t = this.time;
    if (!f || p.child || p.batsDone || !pl || p.embedded || t - p.born < 300) return;
    const dx = pl.x - p.x, dy = pl.y - p.y, d = len(dx, dy), sp = len(p.vx, p.vy) || 1;
    if (d > pl.R + 900 || (dx * p.vx + dy * p.vy) / (d * sp) < 0.3) return;
    p.batsDone = true;
    const n = f.n || 2, base = Math.atan2(dy, dx), s = Math.max(sp * 0.95, 26);
    for (let k = 0; k < n; k++) {
      let a = base + (n === 1 ? 0 : (k / (n - 1) - 0.5) * 0.5);
      const tx = p.x + Math.cos(a) * (d - pl.R), ty = p.y + Math.sin(a) * (d - pl.R);
      if (this.walls.length && !pathClear(p.x, p.y, tx, ty, p.r * 0.6, this.walls, this.planets)) a = Math.atan2(p.vy, p.vx) + (k / Math.max(1, n - 1) - 0.5) * 0.4;
      const b = this._makeProjectile(p.x, p.y, p.stats, { x: Math.cos(a) * s, y: Math.sin(a) * s }, p);
      b.bat = f.L; b.r = p.r * 0.55; b.r0 = b.r / b.grow; b.fx = {}; b.starCap = p.starCap; // r0: 커지기를 먹어도 박쥐 크기 기준으로
    }
    this._text(p.x, p.y - 60, '🦇 박쥐 분신!', '#C58BFF', 22);
    sfx('whoosh', { vol: 0.7, rate: 1.4 });
    this.particles.push({ type: 'ring', x: p.x, y: p.y, r: p.r, maxR: p.r * 3.5, life: 16, max: 16, color: '#C58BFF' });
  }

  // ── 필살기 발동 (골드카드) — 발사 순간 _launch 에서 ─────────────
  _applyUlt(p, g) {
    const t = this.time, st = p.stats, pl = this._aimPl(p) || this.planet, sl = this.stage.sling;
    p.ult = g.id; p.gold = true; p.ultMain = true;
    this._flash = Math.max(this._flash, 0.3); // 화면을 덮지 않게 짧고 옅게
    this._shake = Math.max(this._shake, 16);
    this._hitstop = Math.max(this._hitstop, 4);
    this._slowUntil = Math.max(this._slowUntil, t + 220); // 쏘는 순간 잠깐 슬로모션
    this._zoomKick = 0.2;
    // 새총에서 금빛 충격파 두 겹 + 사방으로 뻗는 빛줄기
    this.particles.push({ type: 'ring', x: p.x, y: p.y, r: 20, maxR: 420, rk: 0.1, lw: 8, life: 36, max: 36, color: '#FFF3B0' });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + rand(-0.1, 0.1), s = rand(16, 26); this.particles.push({ type: 'rect', x: p.x + Math.cos(a) * 40, y: p.y + Math.sin(a) * 40, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: a, w: rand(70, 120), h: 6, life: 16, max: 16, color: i % 2 ? '#FFFFFF' : '#FFD34A', drag: 0.9 }); }
    this.particles.push({ type: 'ring', x: p.x, y: p.y, r: 30, maxR: 260, rk: 0.14, lw: 14, life: 30, max: 30, color: '#FFD34A' });
    this.particles.push({ type: 'glow', x: p.x, y: p.y, size: 220, grow: 0.8, color: 'rgba(255,220,110,.95)', life: 26, max: 26 });
    sfx(`skill_${p.charId}`, { vol: 1 }); sfx('boost', { vol: 0.7, rate: 0.8 });
    const toCore = (q) => { const dx = pl.x - q.x, dy = pl.y - q.y, d = len(dx, dy) || 1; return { x: dx / d, y: dy / d }; };
    switch (g.id) {
      case 'lobi_rail': { // 일직선 초고속 — 지층 · 방어막 무시하고 핵으로, 지나온 길은 꽂히는 순간 번개 폭발
        const u = toCore(p), s = MAX_SPEED * 1.1;
        p.vx = u.x * s; p.vy = u.y * s; p.dir = u.x < 0 ? -1 : 1;
        Object.assign(p, { home: { pl, speed: s, turn: 0.6, acc: 4 }, phase: true, ghostWalls: true, coreK: 2.2, skillLeft: 0, railPts: [] });
        p.dashUntil = t + 6000;
        break;
      }
      case 'lobi_blink': this._camFocus(this._union(...this.enemies.filter((e) => !e.dead).map((e) => this._circBox(e.position.x, e.position.y, 200)), this._circBox(p.x, p.y, 300)), 500); Object.assign(p, { blinkAt: t + 220, skillLeft: 0, ghostWalls: true }); break;
      case 'lobi_storm': Object.assign(p, { storm: true, stormAt: t + 250, dashK: 1.6, coreK: 1.3 }); p.skillLeft = Math.max(p.skillLeft, 3); break;
      case 'lobi_thunder': p.thunderRod = true; break; // 행성에 꽂히는 순간 피뢰침 (_planetHit)
      case 'lobi_clone': {
        const sp = len(p.vx, p.vy), a0 = Math.atan2(p.vy, p.vx);
        for (const da of [-0.14, -0.07, 0.07, 0.14]) {
          const q = this._makeProjectile(sl.x, sl.y, st, { x: Math.cos(a0 + da) * sp, y: Math.sin(a0 + da) * sp });
          Object.assign(q, { gold: true, ult: 'lobi_clone', fx: {}, shieldLeft: 0 });
        }
        this._puff(sl.x, sl.y, '#9BE3FF', 18);
        this._text(sl.x, sl.y - 170, '로비 군단 출격!', '#9BE3FF', 30);
        break;
      }
      case 'coco_heart': case 'coco_firework': case 'coco_fractal': break; // 분열할 때 (_ultSplit)
      case 'coco_rain': break; // 분열할 때 (useSkill · _ultSplit)
      case 'coco_giant': p.grow = 2.6; p.r = p.r0 * p.grow; p.coreK = 1.2; p.heartQuake = true; break;
      case 'papa_mega': p.grow = 2.2; p.r = p.r0 * p.grow; break; // 쿵! 할 때 (useSkill → _buttSlam)
      case 'papa_quake': break; // 쿵! 할 때 (useSkill → _splitEarth)
      case 'papa_nuke': { // 유도 미사일 — 천천히 방향을 틀며 핵으로
        const s = Math.max(26, len(p.vx, p.vy));
        Object.assign(p, { home: { pl, speed: 30, turn: 0.07, acc: 0.6, delay: 200 }, phase: true, ghostWalls: true, coreK: 1.5 });
        p.vx = (p.vx / (len(p.vx, p.vy) || 1)) * s; p.vy = (p.vy / (len(p.vx, p.vy) || 1)) * s;
        p.boostUntil = t + 11000;
        break;
      }
      case 'papa_bounce': p.bounceLeft = 3; break; // 쿵! 할 때 (useSkill → _papaBounce)
      case 'papa_tank': p.tank = true; p.grow = 1.8; p.r = p.r0 * p.grow; p.coreK = 1.4; break;
      case 'mama_hunt': Object.assign(p, { hunt: 6, huntAt: t + 250, ghostWalls: true, skillLeft: 0 }); break;
      case 'mama_orbital': p.rockets = 8; p.rocketAt = t + 400; break;
      case 'mama_hole': break; // 행성에 닿을 때 (_planetHit)
      case 'mama_shield': p.shieldLeft = 3; p.shieldBoost = true; p.coreK = 1.5; break;
      case 'mama_mega': p.skillLeft = Math.max(p.skillLeft, 4); p.boostK = 1.5; p.coreK = 1.4; p.flame = true; break;
    }
  }
  // 유도: 목표(행성 핵 또는 지점)로 방향을 틀며 가속 — 중력 무시
  _steer(p) {
    const h = p.home;
    if (h.tx == null && (!h.pl || h.pl.gone)) { h.pl = this.alivePlanets[0]; if (!h.pl) { p.home = null; return; } }
    const tx = h.tx ?? h.pl.x, ty = h.ty ?? h.pl.y;
    if (h.tx != null && len(tx - p.x, ty - p.y) < 40) { p.home = null; return; } // 지점에 닿으면 이제 떨어지기만
    steerStep(p, h, tx, ty, this.time - p.born); // 미리보기와 같은 식
    if (Math.abs(p.vx) > 3) p.dir = p.vx < 0 ? -1 : 1;
    if (Math.random() < 0.6) this.particles.push({ type: 'circle', x: p.x - p.vx * 0.6, y: p.y - p.vy * 0.6, vx: -p.vx * 0.08 + rand(-1, 1), vy: -p.vy * 0.08 + rand(-1, 1), size: rand(4, 8), life: 18, max: 18, color: Math.random() < 0.5 ? '#FFD34A' : '#FFFFFF', drag: 0.9 });
  }
  // 날아가는 동안: 레일건 길 기록 · 번개 폭풍 · 화염 부스터 · 추적 · 전광석화 · 대증식 · 궤도 폭격
  _ultFly(p) {
    const t = this.time;
    if (p.embedded || p.frozenUntil > t) return;
    if (p.ultMain && t - (p.auraAt || 0) >= 260) { p.auraAt = t; this.particles.push({ type: 'ring', x: p.x, y: p.y, r: p.r * 1.2, maxR: p.r * 4.2, rk: 0.18, lw: 5, life: 16, max: 16, color: '#FFD34A' }); }
    if (p.railPts && t - (p.railAt || 0) >= 90) { p.railAt = t; p.railPts.push({ x: p.x, y: p.y }); }
    if (p.blinkAt && t >= p.blinkAt) { p.blinkAt = 0; this._blink(p); return; }
    if (p.fracAt && t >= p.fracAt) { p.fracAt = 0; this.useSkill(p); if (p.dead) return; }
    if (p.storm && t >= p.stormAt) this._stormTick(p);
    if (p.rodOn) this._rodTick(p);
    if (p.flame && p.boostUntil > t && t - (p.flameAt || 0) >= 80) this._flameTick(p);
    if (p.hunt != null) this._huntTick(p);
    if (!p.rockets || t < p.rocketAt) return;
    const pl = this._aimPl(p) || this.alivePlanets[0];
    if (!pl) return;
    p.rockets--; p.rocketAt = t + 360;
    const a = Math.atan2(p.vy, p.vx) + rand(-0.9, 0.9), s = 22;
    const q = this._makeProjectile(p.x, p.y, p.stats, { x: Math.cos(a) * s, y: Math.sin(a) * s }, p);
    Object.assign(q, { gold: true, home: { pl, speed: 36, turn: 0.12, acc: 1.5, delay: 120 }, phase: true, ghostWalls: true, coreK: 0.45, bomb: 1, fx: {}, skillLeft: 0, boostUntil: t + 8000 });
    q.r = q.r0 = p.r * 0.45; q.grow = 1;
    sfx('launch', { vol: 0.35, rate: 1.6, pan: this._pan(p.x) });
  }
  // 🌩️ 번개 폭풍: 가까운 외계인 2마리 + 가까운 지층에 번개
  _stormTick(p) {
    const t = this.time, atk = this._power(p), cp = this._corePower(p);
    p.stormAt = t + 140;
    const near = this.enemies.filter((e) => !e.dead && len(e.position.x - p.x, e.position.y - p.y) < 420)
      .sort((a, b) => len(a.position.x - p.x, a.position.y - p.y) - len(b.position.x - p.x, b.position.y - p.y)).slice(0, 2);
    for (const e of near) {
      this._bolt(p.x, p.y, e.position.x, e.position.y, '#BDF2FF', 9);
      this._damageEnemy(e, Math.max(80 * atk, e.game.maxHp * (e.game.type === 'boss' ? 0.1 : 0.6)), e.position, false);
    }
    let hit = near.length > 0;
    for (const pl of this.alivePlanets) {
      const dx = p.x - pl.x, dy = p.y - pl.y, d = len(dx, dy);
      if (d - pl.R > 280) continue;
      const a = Math.atan2(dy, dx) + rand(-0.35, 0.35), x = pl.x + Math.cos(a) * pl.R * 0.9, y = pl.y + Math.sin(a) * pl.R * 0.9;
      this._bolt(p.x, p.y, x, y, '#9BE3FF', 11);
      this._blast(x, y, 90, 70 * atk, p, '#9BE3FF', false, CORE_HIT * 0.04 * cp);
      hit = true;
    }
    if (hit) sfx('crit', { vol: 0.35, rate: rand(1.2, 1.6), pan: this._pan(p.x) });
    // 몸에 두른 번개 (작은 지그재그)
    const a = Math.random() * TAU;
    this._bolt(p.x, p.y, p.x + Math.cos(a) * p.r * 2.6, p.y + Math.sin(a) * p.r * 2.6, '#FFFFFF', 4);
  }
  // 🔥 화염 부스터: 부스터 중 행성 · 외계인 가까이에선 지나간 자리가 불탄다
  _flameTick(p) {
    const t = this.time;
    p.flameAt = t;
    for (let i = 0; i < 2; i++) this.particles.push({ type: 'img', img: 'fire', add: true, x: p.x + rand(-p.r, p.r), y: p.y + rand(-p.r, p.r), vx: rand(-1, 1), vy: rand(-2, 0), rot: 0, size: p.r * rand(1.4, 2.2), life: 40, max: 40, drag: 0.94 });
    const nearPl = this.alivePlanets.some((pl) => len(p.x - pl.x, p.y - pl.y) - pl.R < 130);
    const nearE = this.enemies.some((e) => !e.dead && len(e.position.x - p.x, e.position.y - p.y) < 160);
    if (!nearPl && !nearE) return;
    this._blast(p.x, p.y, 80 + p.r, 45 * this._power(p), p, '#FF6A2E', false, CORE_HIT * 0.03 * this._corePower(p));
  }
  // 🎯 엄마는 다 보여: 가장 가까운 외계인을 끝까지 쫓아가 들이받기 → 다 끝나면 핵으로
  _huntTick(p) {
    const t = this.time;
    if (t < p.huntAt) return;
    let e = p.huntE;
    if (e && (e.dead || e.flung)) e = p.huntE = null;
    if (!e && p.hunt > 0) {
      let bd = 1e9;
      for (const q of this.enemies) { if (q.dead) continue; const d = len(q.position.x - p.x, q.position.y - p.y); if (d < bd) { bd = d; e = q; } }
      if (e) {
        p.huntE = e; p.phase = true;
        p.home = { tx: e.position.x, ty: e.position.y, speed: 38, turn: 0.3, acc: 2.5 };
        p.boostUntil = Math.max(p.boostUntil, t + 1500);
        this._text(e.position.x, e.position.y - 70, '👀 찾았다!', '#FF8FB1', 24);
        this._camFocus(this._union(this._circBox(e.position.x, e.position.y, 240), this._circBox(p.x, p.y, 240)), 700); // 쫓는 외계인까지
        sfx('boost', { vol: 0.6, rate: 1.2, pan: this._pan(p.x) });
      }
    }
    if (e) {
      p.home = p.home || { speed: 38, turn: 0.3, acc: 2.5 };
      p.home.tx = e.position.x; p.home.ty = e.position.y; p.home.pl = null;
      if (len(e.position.x - p.x, e.position.y - p.y) < e.game.r + p.r + 14) {
        this._damageEnemy(e, Math.max(220 * this._power(p), e.game.maxHp * (e.game.type === 'boss' ? 0.35 : 1.5)), e.position, false);
        this.particles.push({ type: 'ring', x: e.position.x, y: e.position.y, r: 20, maxR: 160, rk: 0.2, lw: 9, life: 18, max: 18, color: '#FF8FB1' });
        this._text(e.position.x, e.position.y - 50, '쾅!', '#FFC34A', 28);
        this._hitstop = Math.max(this._hitstop, 3); this._shake = Math.max(this._shake, 10);
        sfx('crit', { vol: 0.7, pan: this._pan(p.x) });
        p.hunt--; p.huntE = null; p.huntAt = t + 100;
        p.vx *= -0.4; p.vy *= -0.4; // 들이받고 살짝 튕겨 나와 다음 목표로
      }
      return;
    }
    // 더 쫓을 외계인이 없으면: 핵으로 마지막 돌격
    p.hunt = null;
    const pl = this._aimPl(p) || this.alivePlanets[0];
    if (!pl) return;
    Object.assign(p, { home: { pl, speed: 40, turn: 0.3, acc: 3 }, phase: true, coreK: 1.6 });
    p.boostUntil = Math.max(p.boostUntil, t + 3000);
    this._text(p.x, p.y - 80, '이제 핵이다!', '#FFD34A', 28);
    sfx('boost', { vol: 0.8 });
  }
  // 💨 전광석화: 외계인 사이를 순간이동하며 베고 → 핵 바로 앞에 나타나 꽂힌다
  _blink(p) {
    const t = this.time, atk = this._power(p), STEP = 150;
    const left = this.enemies.filter((e) => !e.dead), targets = [];
    let from = { x: p.x, y: p.y };
    while (targets.length < 6 && left.length) {
      let bi = 0, bd = 1e9;
      left.forEach((e, i) => { const d = len(e.position.x - from.x, e.position.y - from.y); if (d < bd) { bd = d; bi = i; } });
      const e = left.splice(bi, 1)[0];
      targets.push(e); from = { x: e.position.x, y: e.position.y };
    }
    p.frozenUntil = t + 1e9;
    { const pl = this._aimPl(p) || this.alivePlanets[0]; // 베어 나갈 외계인들 + 마지막에 나타날 핵 앞까지 한 화면에
      this._camFocus(this._union(this._circBox(p.x, p.y, 200), ...targets.map((e) => this._circBox(e.position.x, e.position.y, 220)), ...(pl ? [this._planetBox(1.3, pl)] : [])), targets.length * STEP + 900); }
    const zap = (x, y) => {
      this.particles.push({ type: 'glow', x: p.x, y: p.y, size: p.r * 3, color: 'rgba(255,240,140,.9)', life: 14, max: 14 });
      this._bolt(p.x, p.y, x, y, '#FFE45C', 12);
      p.x = x; p.y = y; p.trail.length = 0;
      sfx('whoosh', { vol: 0.6, rate: 1.7, pan: this._pan(x) });
    };
    targets.forEach((e, k) => this._later(k * STEP, () => {
      if (p.dead) return;
      zap(e.position.x + rand(-20, 20), e.position.y - e.game.r - p.r * 0.5);
      if (!e.dead) this._damageEnemy(e, Math.max(150 * atk, e.game.maxHp * (e.game.type === 'boss' ? 0.3 : 1.5)), e.position, false);
      for (let i = 0; i < 2; i++) { const a = rand(0, Math.PI); this.particles.push({ type: 'rect', x: e.position.x, y: e.position.y, vx: 0, vy: 0, rot: a, w: 130, h: 6, life: 10, max: 10, color: i ? '#FFFFFF' : '#FFE45C' }); }
      this._text(e.position.x, e.position.y - 70, '번쩍!', '#FFE45C', 24);
      sfx('crit', { vol: 0.6, rate: 1.4, pan: this._pan(e.position.x) });
      this._hitstop = Math.max(this._hitstop, 2);
    }));
    const k = targets.length;
    this._later(k * STEP + 80, () => {
      if (p.dead) return;
      p.frozenUntil = 0;
      const pl = this._aimPl(p) || this.alivePlanets[0];
      if (!pl) return;
      const a = Math.atan2(p.y - pl.y, p.x - pl.x), D = pl.R + 240, s = MAX_SPEED * 1.1;
      zap(pl.x + Math.cos(a) * D, pl.y + Math.sin(a) * D);
      p.vx = -Math.cos(a) * s; p.vy = -Math.sin(a) * s; p.dir = p.vx < 0 ? -1 : 1;
      Object.assign(p, { home: { pl, speed: s, turn: 0.6, acc: 4 }, phase: true, coreK: 1.8 });
      p.dashUntil = this.time + 3000;
      this._text(p.x, p.y - 90, '💨 전광석화!!', '#FFE45C', 34);
      this._flash = Math.max(this._flash, 0.4);
    });
    this._busyUntil = Math.max(this._busyUntil, t + k * STEP + 600);
  }
  // ⚡ 레일건: 핵에 꽂히는 순간 지나온 길이 번개 폭발로 줄줄이
  _railBurst(p) {
    const pts = p.railPts.filter((_, i) => i % 2 === 0), atk = this._power(p), cp = this._corePower(p);
    p.railPts = null;
    pts.forEach((q, i) => this._later(40 + i * 45, () => {
      const nx = pts[i + 1] || q;
      this._bolt(q.x, q.y, nx.x, nx.y, '#BDF2FF', 14);
      this._blast(q.x, q.y, 110, 70 * atk, p, '#9BE3FF', false, CORE_HIT * 0.06 * cp);
      if (i % 3 === 0) sfx('crit', { vol: 0.45, rate: 0.9 + i * 0.03 });
    }));
    this._busyUntil = Math.max(this._busyUntil, this.time + 40 + pts.length * 45 + 400);
    if (pts.length) this._camFocus(this._union(...pts.map((q) => this._circBox(q.x, q.y, 160))), 40 + pts.length * 45 + 700); // 지나온 길 전체
  }
  // 외계인을 폭풍에 휩쓸려 날아가게 (행성 폭발 때와 같은 연출)
  _flingEnemy(e, cx, cy, s0 = rand(15, 22)) {
    const dx = e.position.x - cx, dy = e.position.y - cy, d = len(dx, dy) || 1, ux = dx / d, uy = dy / d, side = rand(-0.25, 0.25);
    e.flung = { vx: (ux - uy * side) * s0, vy: (uy + ux * side) * s0, vr: (Math.random() < 0.5 ? -1 : 1) * rand(0.05, 0.09), born: this.time, delay: rand(0, 60), s0, ux, uy };
    e.game.hitFlash = 1;
    this._killEnemy(e, true);
  }
  // 코코 분열 조각에 필살기 효과
  _ultSplit(p, kids, pl) {
    if (p.ult === 'coco_heart') {
      for (const k of kids) Object.assign(k, { gold: true, home: { pl: pl || this.alivePlanets[0], speed: 34, turn: 0.13, acc: 1, delay: 100 }, phase: true, ghostWalls: true, coreK: 0.7 });
      this._text(p.x, p.y - 80, '💘 하트 유도탄!', '#FF8FB1', 28);
    } else if (p.ult === 'coco_firework') for (const k of kids) Object.assign(k, { gold: true, fire: true });
    else if (p.ult === 'coco_giant') for (const k of kids) Object.assign(k, { gold: true, heartQuake: true });
    else if (p.ult === 'coco_rain') { // 🌈 코코 소나기: 작은 코코 12명이 넓게 흩뿌려져 쏟아진다
      kids.forEach((k, i) => { Object.assign(k, { gold: true, heartPop: true, rainbow: i * 2.5, coreK: 0.35 }); k.r0 *= 0.7; k.r = k.r0 * k.grow; });
      this._text(p.x, p.y - 80, '🌈 코코 소나기!', '#FF8FB1', 30);
    }
    else if (p.ult === 'coco_fractal') { for (const k of kids) Object.assign(k, { gold: true, skillLeft: 1, fracAt: this.time + 160, ult: 'coco_fractal2' }); this._text(p.x, p.y - 80, '🧬 대증식!', '#FF8FB1', 28); }
    else if (p.ult === 'coco_fractal2') for (const k of kids) { Object.assign(k, { gold: true, skillLeft: 1, fracAt: this.time + 140, ult: 'coco_fractal3', coreK: 0.6 }); k.r0 *= 0.85; k.r = k.r0 * k.grow; }
    else if (p.ult === 'coco_fractal3') for (const k of kids) { k.gold = true; k.coreK = 0.4; k.r0 *= 0.6; k.r = k.r0 * k.grow; }
  }
  // 번개 한 줄기 (지그재그) — 그리기는 space.js drawFx 'bolt'
  _bolt(x1, y1, x2, y2, color = '#BDF2FF', w = 10) {
    this.particles.push({ type: 'bolt', x: x1, y: y1, x2, y2, seed: Math.random() * 1e4, w, color, life: 16, max: 16 });
  }
  // 🔱 뇌신 강림: 행성에 꽂힌 로비가 피뢰침 — 하늘의 번개가 로비를 따라 내리치며 핵까지 파고든다
  _rodStart(p, pl) {
    p.rodOn = true; p.rodAt = this.time; p.thunderRod = false;
    Object.assign(p, { phase: true, ghostWalls: true, skillLeft: 0, dashUntil: 0, coreK: 1.3, home: { pl, speed: 15, turn: 0.5, acc: 1.2 } });
    const sp = len(p.vx, p.vy) || 1, s2 = Math.min(sp, 15); p.vx = (p.vx / sp) * s2; p.vy = (p.vy / sp) * s2;
    this._text(p.x, p.y - 90, '🔱 뇌신 강림!', '#FFE45C', 34, 80);
    this._flash = Math.max(this._flash, 0.4);
    { const ux = (p.x - pl.x) / (len(p.x - pl.x, p.y - pl.y) || 1), uy = (p.y - pl.y) / (len(p.x - pl.x, p.y - pl.y) || 1); // 행성 + 로비 위 하늘(번개가 내리치는 길)
      this._camFocus(this._union(this._planetBox(1.3, pl), this._circBox(p.x + ux * 350, p.y + uy * 350 - 300, 300)), 3000); }
  }
  _rodTick(p) {
    const t = this.time;
    if (t < p.rodAt) return;
    p.rodAt = t + 150;
    this._bolt(p.x + rand(-160, 160), p.y - 1400, p.x, p.y, '#BDF2FF', 18);
    this._blast(p.x, p.y, 120, 100 * this._power(p), p, '#9BE3FF', false, CORE_HIT * 0.1 * this._corePower(p));
    this._flash = Math.max(this._flash, 0.2);
    sfx('crit', { vol: 0.55, rate: rand(0.7, 0.9), pan: this._pan(p.x) });
  }
  // 로비가 핵에 닿으면: 로비를 타고 초거대 낙뢰
  _megaBolt(p, q) {
    p.rodOn = false;
    const atk = this._power(p), cp = this._corePower(p);
    for (let k = 0; k < 4; k++) this._bolt(q.x + rand(-160, 160), q.y - 2600, p.x + rand(-20, 20), p.y, k ? '#BDF2FF' : '#FFFFFF', k ? 26 : 64);
    this._flash = 1; this._shake = 34; this._hitstop = Math.max(this._hitstop, 8);
    this._blast(p.x, p.y, q.R * 0.45, 160 * atk, p, '#FFE45C', true, CORE_HIT * 0.9 * cp);
    for (let i = 0; i < 3; i++) this.particles.push({ type: 'ring', x: p.x, y: p.y, r: q.R * 0.2, maxR: q.R * (1.3 + i * 0.35), rk: 0.1, lw: 16, life: 34, max: 34, color: i % 2 ? '#FFFFFF' : '#9BE3FF' });
    this._text(p.x, p.y - 120, '⚡ 초거대 낙뢰!!', '#FFE45C', 44, 100);
    this._camFx = []; this._camFocus(this._union(this._planetBox(1.75, q), [p.x - 300, p.y - 900, p.x + 300, p.y]), 1300); // 하늘에서 내리꽂는 낙뢰와 행성 전체 충격파
    sfx('boss_hit', { vol: 1 }); sfx('crit', { vol: 1, rate: 0.5 });
  }
  // 🌋 대지 가르기: 쿵! 한 자리에서 행성 표면을 따라 양쪽으로 폭발이 달려 나가 반대편에서 대폭발
  _splitEarth(p) {
    const pl = (p.planetHit && !p.planetHit.gone && p.planetHit) || this._aimPl(p) || this.alivePlanets[0];
    if (!pl) return;
    const a0 = Math.atan2(p.y - pl.y, p.x - pl.x), N = 8, atk = this._power(p), core = CORE_PAPA * 0.15 * this._corePower(p);
    this._text(p.x, p.y - 130, '🌋 대지 가르기!', '#FF9A3D', 36, 90);
    this._camFocus(this._planetBox(1.5, pl), N * 110 + 800); // 표면을 따라 반대편까지
    for (let k = 1; k <= N; k++) {
      this._later(k * 110, () => {
        if (pl.gone) return;
        const last = k === N;
        for (const sd of last ? [1] : [-1, 1]) {
          const a = a0 + sd * (k * Math.PI) / N, r = pl.R * 0.88;
          this._blast(pl.x + Math.cos(a) * r, pl.y + Math.sin(a) * r, last ? 260 : 120 + k * 6, (last ? 160 : 80) * atk, p, '#FF7A2E', last, last ? core * 4 : core);
        }
        this._shake = Math.max(this._shake, last ? 30 : 12);
        sfx(last ? 'boss_hit' : 'planet_crack', { vol: last ? 0.9 : 0.6, rate: 0.8 + k * 0.05 });
        if (last) { this._flash = Math.max(this._flash, 0.6); this._text(pl.x + Math.cos(a0 + Math.PI) * pl.R, pl.y + Math.sin(a0 + Math.PI) * pl.R - 80, '콰광!!', '#FFD34A', 40); }
      });
    }
    this._busyUntil = Math.max(this._busyUntil, this.time + N * 110 + 400);
  }
  // 🍑 초거대 엉덩방아: 행성이 흔들려 표면의 외계인이 전부 튕겨 날아간다 (UFO · 대장은 큰 피해)
  _buttSlam(p) {
    const pl = (p.planetHit && !p.planetHit.gone && p.planetHit) || this._aimPl(p) || this.alivePlanets[0];
    this._text(p.x, p.y - 170, '🍑 엉덩방아!!', '#FFD34A', 48, 100);
    this._shake = 40; this._hitstop = Math.max(this._hitstop, 8);
    if (!pl || pl.gone) return;
    this._camFocus(this._planetBox(2.1, pl), 1600); // 행성이 흔들리고 외계인이 사방으로 날아가는 모습
    for (let i = 0; i < 3; i++) this.particles.push({ type: 'ring', x: pl.x, y: pl.y, r: pl.R * 0.9, maxR: pl.R * (1.5 + i * 0.3), rk: 0.1, lw: 14, life: 30 + i * 6, max: 30 + i * 6, color: i % 2 ? '#FFFFFF' : '#FF9A3D' });
    for (const e of this.enemies) {
      if (e.dead || (e.pl || this.planet) !== pl) continue;
      if (e.orbit || e.game.type === 'boss') { this._damageEnemy(e, e.game.maxHp * 0.45, e.position, false); continue; }
      this._flingEnemy(e, pl.x, pl.y);
    }
  }
  // ☢️ 핵 탄두: 핵에 꽂히면 행성 전체 대폭발
  _nuke(p, pl) {
    this._flash = 1; this._shake = 34; this._hitstop = Math.max(this._hitstop, 10);
    this._slowUntil = Math.max(this._slowUntil, this.time + 500);
    this._text(pl.x, pl.y - pl.R - 60, '☢️ 핵 탄두 폭발!!', '#FFD34A', 48, 110);
    this._camFocus(this._planetBox(1.9, pl), 1700); // 행성 전체 대폭발 + 충격파 고리
    this._blast(pl.x, pl.y, pl.R * 0.95, 220 * this._power(p), p, '#FF5A2E', true, CORE_HIT * 1.2 * this._corePower(p));
    for (let i = 0; i < 3; i++) this.particles.push({ type: 'ring', x: pl.x, y: pl.y, r: pl.R * 0.2, maxR: pl.R * (1.4 + i * 0.4), rk: 0.08 + i * 0.02, lw: 18, life: 40, max: 40, color: i % 2 ? '#FFFFFF' : '#FFB000' });
    sfx('boss_hit', { vol: 1 });
  }
  // 🏀 쿵쿵 바운스: 쿵! 하고 다시 튀어 올라 — 점점 커지며 3번 더
  _papaBounce(p) {
    const pl = (p.planetHit && !p.planetHit.gone && p.planetHit) || this._aimPl(p) || this.alivePlanets[0];
    if (!pl) return;
    const dx = p.x - pl.x, dy = p.y - pl.y, d = len(dx, dy) || 1, nx = dx / d, ny = dy / d;
    const tdir = (p.vx * -ny + p.vy * nx) >= 0 ? 1 : -1; // 오던 방향으로 살짝 굴러가며
    p.bounceLeft--; p.skillLeft = 1; p.bounced = true; p.planetHit = null; p.coreK = 0.7;
    p.grow *= 1.2; p.r = p.r0 * p.grow;
    p.x += nx * (p.r + 16); p.y += ny * (p.r + 16);
    const up = 11 + 1.5 * (3 - p.bounceLeft);
    p.vx = nx * up - ny * tdir * 3.5; p.vy = ny * up + nx * tdir * 3.5;
    p.bouncePl = pl; // 튀어 오른 동안엔 그 행성으로만 당겨져 다시 떨어진다 (어느 면에 맞아도)
    this._camFocus(this._union(this._planetBox(1.3, pl), this._circBox(p.x + nx * (120 + up * 14), p.y + ny * (120 + up * 14), p.r + 260)), 1300); // 튀어 오를 높이까지
    this._text(p.x, p.y - 60 - p.r, p.bounceLeft ? '통!' : '마지막 쿵!!', '#FFD34A', p.bounceLeft ? 28 : 34);
    sfx('slime_pop', { vol: 0.7, rate: 0.7 });
  }
  // 🌀 블랙홀: 닿은 자리에서 2초 동안 갈아 버린다
  _blackHole(p, pl) {
    const x = p.x, y = p.y, atk = this._power(p), core = CORE_HIT * 0.065 * this._corePower(p);
    p.holdUntil = this.time + 2300;
    this._text(x, y - 120, '🌀 엄마의 대청소!', '#C58BFF', 34, 90);
    this._camFocus(this._planetBox(1.6, pl), 2500); // 행성 곳곳의 외계인이 회오리로 빨려 오는 모습
    // 행성의 외계인을 회오리 속으로 쏙쏙 (휩쓸려 날아가는 연출을 거꾸로 — 회오리 쪽으로 감속하며 도착)
    let n = 0;
    for (const e of this.enemies) {
      if (e.dead || (e.pl || this.planet) !== pl) continue;
      if (e.game.type === 'boss') { this._damageEnemy(e, e.game.maxHp * 0.4, e.position, false); continue; }
      const dx = x - e.position.x, dy = y - e.position.y, d = len(dx, dy) || 1, s0 = d / 40;
      this._later(n++ * 70, () => {
        if (e.dead) return;
        e.flung = { vx: (dx / d) * s0, vy: (dy / d) * s0, vr: 0.12, born: this.time, delay: 0, s0, ux: dx / d, uy: dy / d };
        e.game.hitFlash = 1;
        this._killEnemy(e, true);
        sfx('whoosh', { vol: 0.4, rate: 1.5 });
      });
    }
    for (let k = 0; k < 18; k++) {
      this._later(k * 120, () => {
        if (pl.gone) return;
        this._blast(x, y, 170 + k * 3, 35 * atk, p, '#8A5BFF', false, core);
        this.particles.push({ type: 'ring', x, y, r: 320, maxR: 10, rk: 0.12, lw: 8, life: 22, max: 22, color: k % 2 ? '#C58BFF' : '#3A1E7A' });
        for (const e of this.enemies) if (!e.dead && len(e.position.x - x, e.position.y - y) < 650) this._damageEnemy(e, 18 * atk, e.position, false);
      });
    }
    this._busyUntil = Math.max(this._busyUntil, this.time + 18 * 120 + 300);
  }

  _power(p) { return p.stats.atk * this._itemMult(p) * (p.child ? 0.75 : 1); }
  // 핵 피해용 파워 — 아이템 효과는 최대 2.1배까지 (자석으로 몽땅 빨아들여도 한 방에 끝나지 않게)
  _corePower(p) { return p.stats.atk * Math.min(2.1, this._itemMult(p)) * (p.child ? 0.75 : 1); }

  // 스킬 — 조건을 만족하면 _autoSkill 이 자동으로 부른다 (탭 / Space 로 미리 쓸 수도 있음)
  useSkill(p = null, aim = null) {
    if (this.state !== 'flying') return;
    p = p || this.projectiles.find((q) => !q.child && !q.dead && !q.embedded && q.skillLeft > 0);
    if (!p || p.dead || p.embedded || p.skillLeft <= 0) return;
    p.skillLeft--;
    p.autoAt = this.time + AUTO_COOLDOWN;
    sfx(`skill_${p.charId}`, { pan: this._pan(p.x) });
    const st = p.stats, mods = st.mods, pl = this._aimPl(p);
    const sp = len(p.vx, p.vy) || 1, ux = p.vx / sp, uy = p.vy / sp;
    switch (p.charId) {
      case 'lobi': { // 번개 돌진 — 직진 + 드릴처럼 뚫는다
        const s = Math.min(MAX_SPEED * 1.1, Math.max(sp, 24) * 1.75 * (1 + (st.skillMult - 1) * 0.3));
        p.vx = ux * s; p.vy = uy * s;
        p.dashUntil = this.time + (Math.round((1300 * (1 + mods.lobiDash) * (p.dashK || 1)) / BASE_DT) - 0.5) * BASE_DT; // 이번 스텝부터 N 스텝
        this._text(p.x, p.y - 40, '번개 돌진!', '#5BB8F5', 24);
        this.particles.push({ type: 'ring', x: p.x, y: p.y, r: p.r, maxR: p.r * 4, life: 18, max: 18, color: '#9BE3FF' });
        break;
      }
      case 'coco': { // 부채꼴 분열 — 행성 쪽으로 펼쳐진다
        const n = p.child ? 3 : p.ult === 'coco_rain' ? 12 : 3 + mods.cocoSplit + (p.ult === 'coco_heart' ? 2 : p.ult === 'coco_firework' ? 1 : 0); // 대증식 2·3단은 3갈래씩
        const kids = [];
        let tx = ux, ty = uy;
        if (pl) { const dx = pl.x - p.x, dy = pl.y - p.y, d = len(dx, dy) || 1; tx = ux * 0.5 + (dx / d) * 0.5; ty = uy * 0.5 + (dy / d) * 0.5; }
        const base = Math.atan2(ty, tx);
        const fan = p.ult === 'coco_rain' ? (110 * Math.PI) / 180 : Math.min((40 * Math.PI) / 180, ((n - 1) * 13 * Math.PI) / 180);
        const s = Math.max(sp, 22) * (1 + (st.skillMult - 1) * 0.2);
        for (let i = 0; i < n; i++) {
          const a = base + (n === 1 ? 0 : (i / (n - 1) - 0.5) * fan);
          kids.push(this._makeProjectile(p.x, p.y, st, { x: Math.cos(a) * s, y: Math.sin(a) * s }, p));
        }
        this._ultSplit(p, kids, pl);
        p.dead = true;
        this._puff(p.x, p.y, '#FFE4EC', 10);
        this._text(p.x, p.y - 40, '분열!', '#FF8FB1', 24);
        break;
      }
      case 'papa': { // 지각 폭발 — 부딪힌 자리를 크게 날린다
        const bk = p.ult === 'papa_mega' ? 3 : 1;
        const R = 150 * (1 + mods.papaBlast) * (1 + (st.skillMult - 1) * 0.3) * Math.sqrt(p.grow) * bk;
        this._blast(p.x, p.y, R, 120 * st.skillMult * this._power(p) * (bk > 1 ? 1.8 : 1), p, '#FF9A3D', true, CORE_PAPA * st.skillMult * this._corePower(p) * (bk > 1 ? 2.5 : 1));
        if (bk > 1) { this._flash = Math.max(this._flash, 0.8); this._shake = 30; }
        if (p.ult === 'papa_quake') this._splitEarth(p);
        if (p.ult === 'papa_mega') this._buttSlam(p);
        p.vx *= 0.5; p.vy *= 0.5;
        this._hitstop = Math.max(this._hitstop, 5);
        this._text(p.x, p.y - 50, '쿵!', '#FF7A2E', 34);
        if (p.ult === 'papa_bounce' && p.bounceLeft > 0) this._papaBounce(p);
        break;
      }
      case 'mama': { // 로켓 부스터 — 핵을 향해 돌격
        let dx = ux, dy = uy;
        if (aim) { dx = aim.x - p.x; dy = aim.y - p.y; } else if (pl && this._clearTo(p, null, pl)) { dx = pl.x - p.x; dy = pl.y - p.y; }
        const d = len(dx, dy) || 1;
        const bk = p.boostK || 1;
        const s = Math.min(MAX_SPEED * 1.15 * (bk > 1 ? 1.25 : 1), Math.max(sp, 24) * 2.1 * (1 + mods.mamaBoost) * (1 + (st.skillMult - 1) * 0.2) * bk);
        p.vx = (dx / d) * s; p.vy = (dy / d) * s;
        if (Math.abs(dx / d) > 0.2) p.dir = dx < 0 ? -1 : 1;
        p.boostUntil = Math.max(p.boostUntil, this.time + (Math.round((900 * (bk > 1 ? 1.5 : 1)) / BASE_DT) - 0.5) * BASE_DT);
        this._text(p.x, p.y - 40, '로켓 부스터!', '#FFC34A', 24);
        break;
      }
    }
    this.pointer.fresh = false;
    this._emitHud();
  }

  // 자동 스킬: 로비 — 행성(또는 UFO)이 앞길 가까이 들어오면 돌진 · 코코 — 행성 근처에서 부채꼴 분열
  //            아빠 — 처음 부딪히는 순간 쿵 (_impact 에서) · 엄마 — 행성 권역에 들어오면 핵으로 부스터
  _autoSkill(p) {
    if (this.state !== 'flying' || (p.child && !p.canSplit) || p.dead || p.embedded || p.skillLeft <= 0 || this.time < p.autoAt) return;
    if (p.charId !== 'papa' && this._skillCond(p.charId, p, p.r)) this.useSkill(p);
  }

  _updateProjectiles() {
    for (const p of [...this.projectiles]) if (!p.dead) { this._autoSkill(p); this._skinFly(p); this._ultFly(p); }
    const pl = this.planets, t = this.time;
    for (const p of this.projectiles) {
      if (p.dead) continue;
      if (p.embedded) {
        if (t - p.embedded >= 320 && !(p.holdUntil > t)) this._detonate(p);
        continue;
      }
      if (p.frozenUntil > t) continue; // 💨 전광석화: 순간이동하는 동안엔 제자리
      const dashing = p.dashUntil > t, boosting = p.boostUntil > t;
      // 중력: 아래로 약하게 + 행성이 끌어당김 (유도 필살기는 중력 무시하고 목표로)
      if (p.home) this._steer(p);
      else if (p.bouncePl && !p.bouncePl.gone) { const bp = p.bouncePl, dx = bp.x - p.x, dy = bp.y - p.y, d = len(dx, dy) || 1; p.vx += (dx / d) * 0.55; p.vy += (dy / d) * 0.55; }
      else applyGravity(p, pl, (dashing ? 0 : boosting ? 0.3 : 1) * (p.gm || 1), dashing ? 0.3 : 1);
      let sp = len(p.vx, p.vy);
      const cap = MAX_SPEED * (boosting || dashing ? 1.15 : 1);
      if (sp > cap) { p.vx *= cap / sp; p.vy *= cap / sp; sp = cap; }
      // 빠르게 움직이므로 여러 번 나눠서 충돌 검사 (터널링 방지)
      const n = clamp(Math.ceil(sp / 7), 1, 14);
      for (let k = 0; k < n && !p.dead && !p.embedded; k++) {
        p.x += p.vx / n; p.y += p.vy / n;
        this._collide(p);
      }
      if (p.dead) continue;
      this._updateWind(p, sp);
      p.angle += (p.vx > 0 ? 1 : -1) * Math.min(0.25, sp * 0.004);
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 22) p.trail.shift();
      if (p.gold && Math.random() < (p.ultMain ? 0.9 : 0.35)) this.particles.push({ type: 'img', img: `sparkle_${Math.random() < 0.5 ? 0 : 1}`, add: true, x: p.x + rand(-p.r, p.r), y: p.y + rand(-p.r, p.r), vx: -p.vx * 0.08 + rand(-1.5, 1.5), vy: -p.vy * 0.08 + rand(-1.5, 1.5), size: rand(14, 26) * (p.ultMain ? 1.2 : 0.8), life: 24, max: 24, drag: 0.93 });
      // 부스터 불꽃
      if (boosting || dashing) {
        const s = len(p.vx, p.vy) || 1, bx = -p.vx / s, by = -p.vy / s;
        this.particles.push({ type: 'img', img: 'fire', add: true, x: p.x + bx * p.r * 1.1, y: p.y + by * p.r * 1.1, vx: bx * 3 + rand(-1, 1), vy: by * 3 + rand(-1, 1), rot: Math.atan2(by, bx) - Math.PI / 2, size: p.r * rand(1.1, 1.6), life: 12, max: 12 });
      }
      // 밖으로 나가거나 너무 오래 날면 끝
      if (outOfBounds(p, pl) || t - p.born > 11000) p.dead = true;
    }
  }

  // 바람 궤적 세기: 꼭대기를 지나 내려오며 빨라질수록 · 행성에 다가갈수록 커진다 (부딪히기 직전이 최대)
  _updateWind(p, sp) {
    const pl = this._aimPl(p), t = this.time;
    if (!p.apexed && p.vy > 0.5 && t - p.born > 300) p.apexed = true;
    let near = 0;
    if (pl) {
      const dx = pl.x - p.x, dy = pl.y - p.y, d = len(dx, dy) || 1;
      if ((dx * p.vx + dy * p.vy) / (d * (sp || 1)) > 0.25) near = clamp(1 - (d - pl.R) / 900, 0, 1);
    }
    const fast = clamp((sp - 16) / 34, 0, 1);
    const target = clamp((p.apexed || p.dashUntil > t || p.boostUntil > t ? fast * 0.8 : 0) + near * (0.6 + fast * 0.6), 0, 1.5);
    p.wind = (p.wind || 0) + (target - (p.wind || 0)) * 0.25;
    // 마지막 돌입: 반짝이는 바람 조각이 뒤로 흩날린다
    if (p.wind > 0.8 && Math.random() < (p.wind - 0.6) * 0.9) {
      const ux = p.vx / (sp || 1), uy = p.vy / (sp || 1), side = rand(-1, 1) * p.r * 1.1;
      this.particles.push({ type: 'circle', x: p.x + ux * p.r + -uy * side, y: p.y + uy * p.r + ux * side, vx: -ux * rand(4, 9), vy: -uy * rand(4, 9), size: rand(3, 6) * (0.6 + p.wind * 0.5), life: 14, max: 14, color: Math.random() < 0.5 ? '#FFFFFF' : '#9BE8FF', drag: 0.92 });
    }
  }

  _collide(p) {
    const t = this.time;
    // 아이템
    for (const it of this.items) {
      if (!it.alive) continue;
      const R = ITEM_INFO[it.type].r;
      if (len(it.x - p.x, it.y - p.y) < p.r + R * (it.type === 'star' ? 0.9 : 1.4)) this._pickItem(p, it); // 파워업은 방울 크기만큼
    }
    // 운석
    for (const m of this.meteors) {
      if (!m.alive || len(m.x - p.x, m.y - p.y) > p.r + m.r * 0.85) continue;
      this._breakMeteor(m); // 운석은 부수고 그대로 뚫고 간다 (속도를 깎으면 궤적 미리보기와 어긋남)
    }
    // 외계인
    for (const e of this.enemies) {
      if (e.dead || t - e.hitT < 220) continue;
      const dx = p.x - e.position.x, dy = p.y - e.position.y, d = len(dx, dy);
      if (d > p.r + e.game.r * 0.9) continue;
      e.hitT = t;
      this._firstHit(p);
      if (p.dead) return;
      const sp = len(p.vx, p.vy);
      const dash = p.dashUntil > t;
      let dmg = sp * 2.6 * this._power(p) * (dash ? 1.8 : 1) * (p.tank ? 3 : 1);
      if (p.crit) dmg *= p.stats.critMult;
      const killed = this._damageEnemy(e, dmg, { x: (p.x + e.position.x) / 2, y: (p.y + e.position.y) / 2 }, p.crit);
      if (p.tank && !killed && !e.orbit && e.game.type !== 'boss') { this._flingEnemy(e, p.x - p.vx * 3, p.y - p.vy * 3, 24); this._text(e.position.x, e.position.y - 40, '퍽!', '#FFD34A', 26); continue; } // 🛡️ 불도저: 남은 외계인도 들이받아 날린다
      if (killed) { if (!p.tank && !p.home) { p.vx *= 0.92; p.vy *= 0.92; } continue; }
      if (p.tank || p.home) continue; // 불도저 · 유도탄은 막히지 않고 밀고 간다
      if (e.orbit && !dash && p.grow < 1.6) {
        // UFO 에 막히면 튕겨 나간다
        const nx = dx / (d || 1), ny = dy / (d || 1), vn = p.vx * nx + p.vy * ny;
        if (vn < 0) { p.vx = (p.vx - 2 * vn * nx) * 0.6; p.vy = (p.vy - 2 * vn * ny) * 0.6; }
      } else { p.vx *= 0.7; p.vy *= 0.7; }
    }
    // 방어막 · 방벽(막힘) · 쿠션(튕김)
    const c = this.walls.length && !p.ghostWalls ? wallContact(p.x, p.y, p.r, this.walls, this.planets) : null;
    if (c) { this._hitWall(p, c); if (p.dead) return; }
    // 행성 (여러 개일 수 있다)
    for (const pl of this.planets) {
      if (pl.gone) continue;
      const dx = p.x - pl.x, dy = p.y - pl.y, d = len(dx, dy);
      if (d - p.r > pl.R) continue;
      if (pl.core.hp > 0 && d - p.r * 0.6 < pl.coreR) { this._hitCore(p, pl); return; }
      const cell = this._cellAt(dx, dy, p.r, pl);
      if (cell && p.phase) { // 유도 필살기: 지층을 뚫고(부수며) 핵까지
        this._firstHit(p);
        if (p.dead) return;
        this._damageCell(cell.i, cell.j, pl.rings[cell.i].hp[cell.j] + 1, pl);
        if (Math.random() < 0.3) this._puff(p.x, p.y, '#FFD34A', 3);
        return;
      }
      if (cell) this._impact(p, cell);
      return;
    }
    // 코코비 행성 (발사대 쪽 땅)
    const h = this.stage.home;
    if (!p.home && len(p.x - h.cx, p.y - h.cy) < h.r + p.r * 0.6 && t - p.born > 200) this._fizzle(p);
  }

  // 처음 무언가에 부딪히는 순간: 치명타 판정 · 충격파 카드 · 아빠 스킬
  _firstHit(p) {
    if (p.firstHit) return;
    p.firstHit = true;
    if (Math.random() < p.stats.critChance) {
      p.crit = true; this.stats.crits++;
      this._text(p.x, p.y - 50, 'CRITICAL!', '#FF4A4A', 26); sfx('crit', { pan: this._pan(p.x) });
    }
    if (p.stats.shockwave > 0) this._blast(p.x, p.y, 70 + 20 * (p.stats.shockwave - 1), 30 * p.stats.shockwave * p.stats.atk, p, '#FFFFFF', false, 12 * p.stats.shockwave * p.stats.atk);
    if (p.heartPop) { // 🌈 코코 소나기: 하트 폭발
      this._blast(p.x, p.y, 95, 60 * this._power(p), p, '#FF8FB1', false, CORE_HIT * 0.12 * this._corePower(p));
      this._text(p.x, p.y - 40, '💗', '#FF8FB1', 26, 30);
      this._camFocus(this._circBox(p.x, p.y, 190), 600);
    }
    if (p.heartQuake) { // 🎀 왕코코: 거대 하트 충격파
      p.heartQuake = false;
      this._blast(p.x, p.y, p.r * 4.5, 120 * this._power(p), p, '#FF8FB1', true, CORE_HIT * 0.5 * this._corePower(p));
      this._text(p.x, p.y - p.r * 2, '💗 하트 쇼크!!', '#FF8FB1', 40, 90);
      this._flash = Math.max(this._flash, 0.5); this._shake = Math.max(this._shake, 26);
      this._camFocus(this._circBox(p.x, p.y, p.r * 4.5 + 160), 1000);
    }
    if (p.fire) {
      this._camFocus(this._circBox(p.x, p.y, p.fire2 ? 170 : 360), p.fire2 ? 600 : 1200); // 팡! 하고 별 조각이 튀어 나갈 자리 // 🎆 별빛 대폭죽: 닿으면 펑 → 별 조각 5개가 튀어 나가 한 번 더 펑
      this._blast(p.x, p.y, p.fire2 ? 85 : 130, (p.fire2 ? 50 : 85) * this._power(p), p, '#FF8FE0', false, CORE_HIT * (p.fire2 ? 0.08 : 0.25) * this._corePower(p));
      if (!p.fire2) {
        const pl = this._aimPl(p) || this.alivePlanets[0], x0 = p.x, y0 = p.y, st = p.stats, par = p;
        const out = pl ? Math.atan2(y0 - pl.y, x0 - pl.x) : -Math.PI / 2;
        this._later(30, () => {
          for (let k = 0; k < 5; k++) {
            const a = out + (k / 4 - 0.5) * 2, s2 = rand(8, 11);
            const q = this._makeProjectile(x0 + Math.cos(a) * 30, y0 + Math.sin(a) * 30, st, { x: Math.cos(a) * s2, y: Math.sin(a) * s2 }, par);
            Object.assign(q, { gold: true, fire: true, fire2: true, rainbow: k * 3 + 10, fx: {}, skillLeft: 0, coreK: 0.3 });
            q.r0 *= 0.55; q.grow = 1; q.r = q.r0;
          }
        });
      }
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, s2 = rand(5, 10); this.particles.push({ type: 'img', img: `sparkle_${i % 2}`, add: true, x: p.x, y: p.y, vx: Math.cos(a) * s2, vy: Math.sin(a) * s2, size: rand(18, 30), life: 30, max: 30, drag: 0.92 }); }
      sfx('firework', { vol: 0.5, rate: rand(1, 1.3), pan: this._pan(p.x) });
    }
  }
  // 아빠: 행성에 처음 닿는 순간 쿵 (UFO 에 먼저 부딪혀도 아껴 둔다)
  _papaAuto(p) { if (p.charId === 'papa' && !p.child && p.skillLeft > 0) this.useSkill(p); }

  // 지층 셀에 박힘: 이길 힘이면 뚫고 계속, 아니면 그 자리에 박혀서 곧 폭발
  _impact(p, { i, j, pl }) {
    const first = !p.firstHit;
    this._firstHit(p);
    if (p.dead) return;
    const g = pl.rings[i];
    const sp = len(p.vx, p.vy), dash = p.dashUntil > this.time;
    this._planetHit(p, sp, dash, pl);
    if (pl.gone) { p.dead = true; return; }
    if (p.bat) { p.dead = true; this._puff(p.x, p.y, '#C58BFF', 8); sfx('alien_hit', { vol: 0.5, rate: 1.6, pan: this._pan(p.x) }); return; }
    this._papaAuto(p);
    if (pl.gone) { p.dead = true; return; }
    if (p.bounced) { p.bounced = false; return; } // 🏀 쿵쿵 바운스: 다시 튀어 올랐다
    if (p.rodOn) return; // 🔱 피뢰침: 지층을 뚫고 핵으로
    if (g.hp[j] <= 0) return; // 아빠 스킬로 이미 부서짐
    let E = sp * 3 * this._power(p) * (dash ? 1.8 : 1);
    if (p.crit) E *= p.stats.critMult;
    if (first) {
      // 세기: 속도 · 커지기 · 돌진 · 치명타에 따라 퍽 → 펑 → 쾅
      impact(clamp((sp - 8) / 34, 0.08, 1) * (0.8 + 0.2 * p.grow) + (dash ? 0.15 : 0) + (p.crit ? 0.1 : 0), { pan: this._pan(p.x) });
      this._shake = Math.max(this._shake, Math.min(26, 5 + sp * 0.3 * p.grow));
      this._hitstop = Math.max(this._hitstop, sp > 28 ? 5 : 3);
      this.particles.push({ type: 'glow', x: p.x, y: p.y, size: p.r * 3, grow: 0.5, color: 'rgba(255,255,255,.95)', life: 12, max: 12 });
      this.particles.push({ type: 'ring', x: p.x, y: p.y, r: p.r, maxR: p.r * 4, life: 18, max: 18, color: '#FFFFFF' });
    }
    // 주변 셀도 조금씩 (크레이터)
    for (let ii = Math.max(0, i - 1); ii <= Math.min(pl.rings.length - 1, i + 1); ii++) {
      const gg = pl.rings[ii];
      for (let jj = 0; jj < gg.n; jj++) {
        if ((ii === i && jj === j) || gg.hp[jj] <= 0) continue;
        if (len(gg.cx[jj] - p.x, gg.cy[jj] - p.y) < p.r * 1.6 + 20) this._damageCell(ii, jj, E * 0.22, pl);
      }
    }
    const hp = g.hp[j];
    if (E >= hp) {
      this._damageCell(i, j, hp + 1, pl);
      const loss = (hp / E) * (dash ? 0.25 : 0.65 / (1 + p.stats.pierce * 0.6));
      p.vx *= 1 - loss; p.vy *= 1 - loss;
      if (len(p.vx, p.vy) < 3) this._embed(p, pl);
    } else {
      this._damageCell(i, j, E, pl);
      this._embed(p, pl);
    }
  }

  _hitCore(p, pl = this.planet) {
    this._firstHit(p);
    if (p.dead) return;
    const sp = len(p.vx, p.vy);
    this._planetHit(p, sp, p.dashUntil > this.time, pl);
    if (pl.gone) { p.dead = true; return; }
    this._papaAuto(p);
    if (pl.gone) { p.dead = true; return; }
    if (p.bounced) { p.bounced = false; return; }
    let dmg = CORE_DIRECT * this._corePower(p) * (p.coreK || 1);
    if (p.crit) dmg *= p.stats.critMult;
    this._text(p.x, p.y - 40, '핵 명중!', '#FF5A5A', 30);
    if (p.railPts) this._railBurst(p);
    if (p.rodOn) this._megaBolt(p, pl);
    if (p.ult === 'papa_nuke' && !p.nuked) { p.nuked = true; this._nuke(p, pl); if (pl.gone) { p.dead = true; return; } }
    sfx('boss_hit', { vol: 0.9, pan: this._pan(p.x) });
    this._hitstop = Math.max(this._hitstop, 6);
    this._shake = Math.max(this._shake, 20);
    this._coreDamage(dmg, p, pl);
    if (!pl.gone) this._embed(p, pl);
    else p.dead = true;
  }

  // 행성에 처음 닿은 총알: 정해진 만큼 핵 피해 (빠를수록 · 커질수록 · 별/부스터를 먹을수록 세다)
  _planetHit(p, sp, dash, pl = this.planet) {
    if (p.planetHit === pl) return;
    p.planetHit = pl; // 한 행성에 한 번 (관통해서 다른 행성에 닿으면 또)
    this.planetHits++;
    const childK = p.bat ? (0.25 + 0.03 * p.bat) * 1.25 / 0.75 : p.child ? 0.55 : 1;
    let dmg = CORE_HIT * this._corePower(p) * clamp(sp / 30, 0.9, 1.1) * (dash ? 1.15 : 1) * childK * (p.coreK || 1);
    if (p.crit) dmg *= p.stats.critMult;
    this._coreDamage(dmg, p, pl);
    if (p.thunderRod && !pl.gone) this._rodStart(p, pl);
    if (p.ult === 'mama_hole' && !p.holed && !pl.gone) { p.holed = true; this._blackHole(p, pl); }
    const hp = p.fx?.hero_punch;
    if (hp && !pl.gone) {
      // 🦸 히어로 펀치: 만화 같은 POW 충격파 + 핵 추가 피해
      const extra = dmg * (0.18 + 0.04 * hp.L) * (p.child ? 0.5 : 1), R = (100 + 10 * hp.L) * (p.child ? 0.6 : 1);
      this._blast(p.x, p.y, R, 50 * this._power(p), p, '#5BB8F5', false, extra);
      this._text(p.x, p.y - 90, 'POW!', '#5BB8F5', p.child ? 22 : 34);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; this.particles.push({ type: 'rect', x: p.x + Math.cos(a) * R * 0.5, y: p.y + Math.sin(a) * R * 0.5, vx: Math.cos(a) * 6, vy: Math.sin(a) * 6, rot: a, w: 26, h: 7, life: 14, max: 14, color: '#FFE45C' }); }
    }
  }

  // 벽에 닿음: 쿠션은 당구공처럼 튕기고, 방어막 · 방벽은 총알을 지워 버린다
  _hitWall(p, c) {
    const w = c.w, t = this.time;
    if (w.type === 'cushion') {
      const before = len(p.vx, p.vy);
      reflect(p, c);
      p.bounceUntil = t + 600;
      if (t - w.hitAt > 160) {
        w.hitAt = t;
        sfx('alien_hit', { vol: clamp(0.4 + before / 70, 0, 0.9), rate: 1.35, pan: this._pan(p.x) });
        this.particles.push({ type: 'ring', x: p.x, y: p.y, r: p.r * 0.6, maxR: p.r * 2.8, life: 16, max: 16, color: '#7FF5D8' });
        this._text(p.x, p.y - 50, '쿠션!', '#7FF5D8', 22);
        this.stats.score += 50;
        this._hitstop = Math.max(this._hitstop, 2);
        this._shake = Math.max(this._shake, 5);
      }
      return;
    }
    if (p.tank && !w.broken) {
      // 🛡️ 불도저 아빠: 방어막 · 방벽을 부수고 그대로 지나간다
      w.broken = true; w.hitAt = t;
      this._puff(p.x, p.y, '#FFD34A', 12);
      sfx('break_rock', { vol: 0.9, pan: this._pan(p.x) });
      this._text(p.x, p.y - 50, w.type === 'shield' ? '방어막 파괴!' : '방벽 파괴!', '#FFD34A', 26);
      this.walls = this.walls.filter((q) => q !== w);
      this._shake = Math.max(this._shake, 14);
      return;
    }
    if (p.shieldLeft > 0) {
      // 🫧 비눗방울 방패: 방어막·방벽에 퐁 튕겨 나온다
      p.shieldLeft--;
      reflect(p, c, BUBBLE_E);
      if (p.shieldBoost) {
        p.vx *= 1.25; p.vy *= 1.25; p.starPow += 0.2; p.coreK = (p.coreK || 1) + 0.25; this._text(p.x, p.y - 90, '엄마 파워 UP!', '#FFD34A', 24);
        this._blast(p.x, p.y, 180, 90 * this._power(p), p, '#BDF2FF', true, 0); // 🫧 튕길 때마다 충격파
      }
      w.hitAt = t;
      this._text(p.x, p.y - 50, '🫧 퐁!', '#BDF2FF', 24);
      this.particles.push({ type: 'ring', x: p.x, y: p.y, r: p.r * 1.5, maxR: p.r * 3.2, rk: 0.25, lw: 6, life: 14, max: 14, color: '#BDF2FF' });
      sfx('slime_pop', { vol: 0.7, rate: 1.2, pan: this._pan(p.x) });
      return;
    }
    if (p.grow >= 2.4 && w.type === 'wall' && !w.broken) {
      // 아주 커진 총알은 방벽을 부수고 지나간다
      w.broken = true; w.hitAt = t;
      this._puff(p.x, p.y, '#FF6A6A', 10);
      sfx('break_rock', { vol: 0.8, pan: this._pan(p.x) });
      this._text(p.x, p.y - 50, '방벽 파괴!', '#FFE45C', 24);
      this.walls = this.walls.filter((q) => q !== w);
      return;
    }
    w.hitAt = t;
    p.dead = true;
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU, s = rand(2, 8);
      this.particles.push({ type: 'circle', x: p.x, y: p.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: rand(3, 7), life: 26, max: 26, color: i % 2 ? '#FF6A8A' : '#FFFFFF', drag: 0.94 });
    }
    this.particles.push({ type: 'ring', x: p.x, y: p.y, r: p.r * 0.5, maxR: p.r * 2.4, life: 16, max: 16, color: '#FF6A8A' });
    sfx('hit_metal', { vol: 0.7, rate: 1.4, pan: this._pan(p.x) });
    this._text(p.x, p.y - 40, w.type === 'shield' ? '방어막!' : '막힘!', '#FF6A8A', 22);
  }
  // p 에서 행성 표면까지 곧장 가는 길이 벽에 막히지 않았나 (자동 유도 · 스킬용)
  _clearTo(p, dist = null, pl = this._aimPl(p) || this.planet) {
    if (!this.walls.length) return true;
    const dx = pl.x - p.x, dy = pl.y - p.y, d = len(dx, dy) || 1;
    let tx, ty;
    if (dist != null) { const sp = len(p.vx, p.vy) || 1; tx = p.x + (p.vx / sp) * dist; ty = p.y + (p.vy / sp) * dist; }
    else { tx = pl.x - (dx / d) * pl.R; ty = pl.y - (dy / d) * pl.R; }
    return pathClear(p.x, p.y, tx, ty, p.r * 1.15, this.walls, this.planets);
  }

  _embed(p, pl = this.planet) {
    if (p.embedded) return;
    p.embedded = this.time;
    p.embedPl = pl;
    p.vx = p.vy = 0;
    this._shake = Math.max(this._shake, 8 * p.grow);
    sfx('hit_metal', { vol: 0.7, rate: 0.8, pan: this._pan(p.x) });
    this._puff(p.x, p.y, '#FFE2B0', 6);
  }
  // 박힌 총알이 쾅! (폭탄을 먹었으면 훨씬 크게)
  _detonate(p) {
    p.dead = true;
    if ((p.embedPl || this.planet).gone) return;
    const R = (p.r * 2.2 + 26) * (1 + 0.55 * p.bomb);
    let dmg = 40 * this._power(p) * (1 + 0.8 * p.bomb);
    if (p.crit) dmg *= p.stats.critMult;
    const core = CORE_DET * this._corePower(p) * (1 + 0.8 * p.bomb) * (p.crit ? p.stats.critMult : 1);
    this._blast(p.x, p.y, R, dmg, p, p.bomb ? '#FF5A2E' : '#FFB000', p.bomb > 0 || p.grow > 1.6, core);
    if (p.bomb) this._text(p.x, p.y - R * 0.6, '쾅!!', '#FF7A2E', 36);
    this._hitstop = Math.max(this._hitstop, 3);
  }
  // 코코비 행성 땅에 떨어짐
  _fizzle(p) {
    p.dead = true;
    this._puff(p.x, p.y, '#A6EB7A', 8);
    sfx('land', { vol: 0.6, pan: this._pan(p.x) });
  }

  _pickItem(p, it) {
    it.alive = false;
    const t = this.time, info = ITEM_INFO[it.type];
    switch (it.type) {
      case 'star': {
        this._starChain = t - this._starAt < 900 ? this._starChain + 1 : 0;
        this._starAt = t;
        p.starPow = Math.min(p.starCap || 0.2, p.starPow + 0.01); // 별 20개까지 파워 +20% (매직 스타는 그만큼 더)
        this.starGot++;
        const pts = 20 + 5 * Math.min(10, this._starChain);
        this.stats.score += pts;
        sfx('star', { vol: 0.55, rate: 1 + Math.min(0.7, this._starChain * 0.06) });
        for (let i = 0; i < 4; i++) { const a = Math.random() * TAU, s = rand(1, 4); this.particles.push({ type: 'img', img: `sparkle_${i % 2}`, x: it.x, y: it.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: rand(14, 24), life: 26, max: 26, add: true }); }
        this._text(it.x, it.y - 24, `+${pts}`, '#FFE45C', 15, 40);
        break;
      }
      case 'boost': {
        // 로켓처럼 행성을 향해 방향을 틀며 가속 (행성까지 길이 트여 있을 때) — 생성기도 같은 식으로 검증
        boostKick(p, this.planets, this.walls, p.r);
        p.boostUntil = t + (BOOST_STEPS + 0.5) * BASE_DT; // 다음 스텝부터 BOOST_STEPS 스텝 (시뮬레이션과 같게)
        this._shake = Math.max(this._shake, 7);
        this._zoomKick = 0.18;
        sfx('boost', { vol: 0.8, pan: this._pan(p.x) });
        break;
      }
      case 'grow': {
        if (p.grow < 3) { p.grow = Math.min(3, p.grow * 1.3); p.r = p.r0 * p.grow; }
        p.growAt = t;
        sfx('grow', { vol: 0.8, rate: 1.25 - Math.min(0.4, (p.grow - 1) * 0.2) });
        this.particles.push({ type: 'ring', x: p.x, y: p.y, r: p.r, maxR: p.r * 2.6, life: 20, max: 20, color: '#FF8FE0' });
        break;
      }
      case 'magnet':
        p.magnetUntil = t + 4000;
        sfx('magnet', { vol: 0.8 }); sfx('magnet_pull', { vol: 0.6 });
        break;
      case 'bomb':
        p.bomb = Math.min(2, p.bomb + 1);
        sfx('bomb_get', { vol: 0.8 });
        break;
    }
    if (it.type !== 'star') {
      // 비눗방울이 톡! 터진다
      const R = ITEM_INFO[it.type].r * 1.6;
      this.particles.push({ type: 'ring', x: it.x, y: it.y, r: R, maxR: R * 1.8, rk: 0.25, lw: 6, life: 14, max: 14, color: '#FFFFFF' });
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, s = rand(3, 6); this.particles.push({ type: 'circle', x: it.x + Math.cos(a) * R, y: it.y + Math.sin(a) * R, vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: rand(3, 6), life: 18, max: 18, color: i % 2 ? '#BDF2FF' : '#FFFFFF', drag: 0.9 }); }
      sfx('slime_pop', { vol: 0.6, rate: 1.4 });
    }
    if (info.label) {
      this._text(p.x, p.y - p.r - 30, info.label, info.color, 26, 60);
      this.particles.push({ type: 'glow', x: it.x, y: it.y, size: 90, grow: 0.8, color: info.color + 'EE', life: 16, max: 16 });
    }
    this._hudDirty = true;
  }

  aliensLeft() { return this.enemies ? this.enemies.filter((e) => !e.dead).length : 0; }

  _updateState() {
    if (this.state === 'flying') {
      if (this.projectiles.every((p) => p.dead) && this.time >= this._busyUntil) this._enter('settling'); // 필살기 연출(번개 · 블랙홀 등)이 끝날 때까지
    } else if (this.state === 'settling') {
      const il = this._interlude;
      if (il && !il.focusAt && this.time - il.t0 >= IL_HOLD) {
        // 여운이 끝나면 남은 행성으로 카메라를 옮기고 한 번 짚어 준다
        il.focusAt = this.time;
        const rest = this.planets.filter((q) => !q.gone);
        for (const q of rest) {
          this._later(IL_FOCUS * 0.3, () => {
            this._text(q.x, q.y - q.R - 70, rest.length > 1 ? `남은 행성 ${rest.length}개!` : '남은 행성 하나!', '#FFE45C', 44, 110);
            this.particles.push({ type: 'ring', x: q.x, y: q.y, r: q.R * 1.05, maxR: q.R * 1.5, rk: 0.06, lw: 10, life: 40, max: 40, color: '#FFE45C' });
            sfx('pop', { vol: 0.5 });
          });
        }
      }
      if (il && (!il.focusAt || this.time - il.focusAt < IL_FOCUS)) return;
      if (il) { this._interlude = null; this._panBack = this.time + 1500; }
      if (this.stateTime > 900) {
        this.stats.bestMultiKill = Math.max(this.stats.bestMultiKill, this.shotKills);
        if (this.shotsLeft > 0) {
          this.projectiles = [];
          for (const it of this.items) { it.pulled = false; it.vx = it.vy = 0; }
          if (this.actors?.[0]) this.charId = this.actors[0].id;
          if (this.armed && GOLD[this.armed]?.char !== this.charId) this.armed = null;
          this._enter('aiming');
          this._layoutLineup();
        } else this._finish(false);
      }
    } else if (this.state === 'clearing') {
      if (this.stateTime > 2700) {
        this.stats.bestMultiKill = Math.max(this.stats.bestMultiKill, this.shotKills);
        this.stats.lastShotClear = this.shotsLeft === 0;
        this._finish(true);
      }
    }
  }
  _enter(s) { this.state = s; this.stateTime = 0; if (s === 'aiming') { this._ultShot = null; this._camFx = []; } this._emitHud(); }
  _finish(cleared) {
    this._cleared = cleared;
    this.state = 'done';
    this._emitHud();
    const used = this.loadout.shots - this.shotsLeft;
    // 별점: ★ 행성 파괴 · ★ N발 안에 (초반엔 여유 있게) · ★ 하늘길 별 일정 비율 (초반엔 조금만)
    const s = this.stage.params.stage;
    const shotGoal = this.need + (s <= 5 ? 2 : s <= 10 ? 1 : 0);
    const starPct = s <= 3 ? 0.12 : s <= 8 ? 0.22 : s <= 15 ? 0.32 : 0.4;
    const starGoal = Math.max(1, Math.ceil(this.starTotal * starPct));
    const rating = cleared ? [true, used <= shotGoal, this.starGot >= starGoal] : [false, false, false];
    this.hooks.onStageEnd?.({ cleared, ult: { ...this.ult }, shotsLeft: this.shotsLeft, ...this.stats, rating, used, need: this.need, shotGoal, starGot: this.starGot, starGoal, starTotal: this.starTotal });
  }
  _emitHud() {
    const p = this.projectiles?.find((q) => !q.child && !q.dead);
    const c = this._coreSum();
    this.hooks.onHud?.({
      state: this.state, shotsLeft: this.shotsLeft, aliensLeft: this.aliensLeft(), queue: this.actors ? this.actors.map((q) => q.id) : [], lineup: this.lineup || [],
      planetPct: c ? Math.ceil((100 * c.hp) / c.max) : 0, planetsLeft: this.planets?.filter((q) => !q.gone).length || 0, planets: this.planets?.length || 0,
      score: this.stats?.score || 0, kills: this.stats?.kills || 0, charId: this.charId,
      skillReady: this.state === 'flying' && !!p && p.skillLeft > 0, skillChar: p?.charId,
      ult: this.ult[this.charId] || 0, ults: { ...this.ult }, golds: this.golds, armed: this.armed || null,
    });
  }

  // ── 궤적 미리보기 (행성 중력 포함, 목표까지 전부) ─────────────
  _updatePreview() {
    if (this.state !== 'aiming' || !this.pull || len(this.pull.x, this.pull.y) < MIN_PULL) { this._preview = null; return; }
    if (this.armed) { // 필살기 미리보기(분신 · 대증식 등)는 무거우니 같은 조준이면 0.12초 동안 재사용
      const key = `${Math.round(this.pull.x)},${Math.round(this.pull.y)},${this.charId},${this.armed}`;
      if (this._preview && this._pvKey === key && this.time - this._pvAt < 120) return;
      this._pvKey = key; this._pvAt = this.time;
    }
    const st = this.projStats(this.charId), h = this.stage.home;
    const f = clamp(len(this.pull.x, this.pull.y) / MAX_PULL, 0, 1);
    const speed = LAUNCH_SPEED * f * st.speedMult;
    const ang = Math.atan2(-this.pull.y, -this.pull.x);
    const world = this._world();
    this._pvItems = this.items.filter((i) => i.alive && (i.type === 'boost' || i.type === 'grow')); // 매번 새로 — 지난 스테이지 아이템이 남지 않게
    const base = { every: 3, maxSteps: 800, surfR: (a, k) => this._surfR(a, this.planets[k]), items: this._pvItems };
    const id = st.char.id, mods = st.mods, minStep = Math.ceil(AUTO_MIN_AGE / BASE_DT);
    // 스킨 효과도 궤적에 반영: 🚀 발사 부스터(초반 가속 · 약한 중력) · 🦢 활강(중력↓) · 🫧 방울 방패(벽에 튕김)
    const fx = st.fx, gm = fx.glide ? 0.82 - 0.02 * fx.glide.L : 1;
    let v0 = 1, body = { gm }, lbSteps = 0;
    if (fx.launch_boost) { v0 = 1.12 + 0.02 * fx.launch_boost.L; lbSteps = Math.round((500 + 100 * fx.launch_boost.L) / BASE_DT); body = { gm, gk: 0.3, cap: MAX_SPEED * 1.15 }; }
    const shield = fx.bubble_shield ? (fx.bubble_shield.L >= 4 ? 2 : 1) : 0;
    // 자동 스킬이 터질 자리까지 → 그다음 스킬 궤적을 따로 (엔진의 _autoSkill · useSkill 과 같은 조건 · 수치)
    const cond = st.skillUses > 0 && id !== 'papa' ? (b, i) => i >= minStep && this._skillCond(id, b, b.r) : null;
    // 🦇 박쥐 분신: 엔진 _skinFly 와 같은 조건으로 갈라지는 자리를 기록 → 박쥐 궤적도 따로 그린다
    const batN = fx.bats ? fx.bats.n || 2 : 0;
    let batAt = null;
    const onStep = (b, i) => {
      if (lbSteps && i === lbSteps) { b.gk = undefined; b.cap = undefined; }
      if (batN && !batAt && (i + 1) * BASE_DT >= 300) {
        const tp = this._aimPl(b);
        if (tp) {
          const dx = tp.x - b.x, dy = tp.y - b.y, d = len(dx, dy), sp = len(b.vx, b.vy) || 1;
          if (d <= tp.R + 900 && (dx * b.vx + dy * b.vy) / (d * sp) >= 0.3) batAt = { x: b.x, y: b.y, vx: b.vx, vy: b.vy, r: b.r, tp };
        }
      }
      return cond ? cond(b, i) : false;
    };
    let v = capLaunch({ vx: Math.cos(ang) * speed * v0, vy: Math.sin(ang) * speed * v0 }, world);
    // 필살기를 장전했으면 궤적에도: 벽을 부수고(불도저 · 거대 리본) / 뚫고(유도탄) 들어가는 길, 유도 비행, 방패 튕김
    const ug = this.armed && GOLD[this.armed].char === id ? this.armed : null;
    const uo = {};
    let r0 = st.r, sh = shield, onS = onStep;
    if (ug === 'papa_tank') { r0 = st.r * 1.8; uo.breakWalls = ['shield', 'wall']; }
    else if (ug === 'coco_giant') { r0 = st.r * 2.6; uo.breakWalls = ['wall']; }
    else if (ug === 'papa_mega') r0 = st.r * 2.2;
    else if (ug === 'mama_shield') sh = 3;
    else if (ug === 'lobi_blink' || ug === 'mama_hunt') { const N = Math.round((ug === 'lobi_blink' ? 220 : 250) / BASE_DT); onS = (b, i) => i >= N; }
    else if (ug === 'lobi_rail' || ug === 'papa_nuke') {
      const tp = this._aimPl({ x: this.stage.sling.x, y: this.stage.sling.y, vx: v.vx, vy: v.vy }) || this.planet;
      let h;
      if (ug === 'lobi_rail') {
        const dx = tp.x - this.stage.sling.x, dy = tp.y - this.stage.sling.y, d = len(dx, dy) || 1, s2 = MAX_SPEED * 1.1;
        v = { vx: (dx / d) * s2, vy: (dy / d) * s2 }; h = { speed: s2, turn: 0.6, acc: 4 };
      } else { const s0 = len(v.vx, v.vy) || 1, s2 = Math.max(26, s0); v = { vx: (v.vx / s0) * s2, vy: (v.vy / s0) * s2 }; h = { speed: 30, turn: 0.07, acc: 0.6, delay: 200 }; }
      Object.assign(uo, { steer: (b, i) => steerStep(b, h, tp.x, tp.y, i * BASE_DT), breakWalls: 'all', ghost: true, phase: true });
      body = { cap: MAX_SPEED * 1.3 }; onS = null;
    }
    const R = simulate(world, v.vx, v.vy, { ...base, r: r0, onStep: onS, body, shield: sh, ...uo, maxSteps: uo.steer ? 900 : base.maxSteps });
    if (uo.breakWalls) world.walls = R.walls; // 스킬 궤적은 부서진 벽 없이
    const pv = { pts: R.pts, hit: R.hit, bounces: [...R.bounces], breaks: R.breaks, blockAt: R.blockAt, box: R.box, skill: null, color: st.char.color, bats: null, ult: ug };
    if (batAt) {
      const { tp } = batAt, dx = tp.x - batAt.x, dy = tp.y - batAt.y, d = len(dx, dy), sp = len(batAt.vx, batAt.vy) || 1;
      const baseA = Math.atan2(dy, dx), s = Math.max(sp * 0.95, 26), br = batAt.r * 0.55;
      pv.bats = { at: { x: batAt.x, y: batAt.y }, paths: [] };
      for (let k = 0; k < batN; k++) {
        let a = baseA + (batN === 1 ? 0 : (k / (batN - 1) - 0.5) * 0.5);
        const tx = batAt.x + Math.cos(a) * (d - tp.R), ty = batAt.y + Math.sin(a) * (d - tp.R);
        if (this.walls.length && !pathClear(batAt.x, batAt.y, tx, ty, batAt.r * 0.6, this.walls, this.planets)) a = Math.atan2(batAt.vy, batAt.vx) + (k / Math.max(1, batN - 1) - 0.5) * 0.4;
        const q = simulate(world, Math.cos(a) * s, Math.sin(a) * s, { ...base, items: this._pvItems.filter((it) => !R.picked.includes(it)), from: batAt, r: br, body: { gm } });
        pv.bats.paths.push({ pts: q.pts, hit: q.hit, blockAt: q.blockAt, bounces: q.bounces });
        pv.box = this._union(pv.box, q.box);
      }
    }
    const cut = ug === 'lobi_blink' || ug === 'mama_hunt'; // 스킬 대신 필살기가 이어받는다
    if (R.end === 'skill' && !cut) {
      const at = R.at, sp = len(at.vx, at.vy) || 1, ux = at.vx / sp, uy = at.vy / sp, pl = this._aimPl(at) || this.planet;
      const from = { x: at.x, y: at.y }, paths = [];
      const run = (vx, vy, r, body, steps) => {
        const left = Math.max(0, shield - R.bounces.filter((x) => x.bubble).length);
        const q = simulate(world, vx, vy, { ...base, items: null, from, r, shield: left, breakWalls: uo.breakWalls, body: { gm, ...(body || {}) }, onStep: steps ? (b, i) => { if (i === steps) { b.gk = undefined; b.pk = undefined; b.cap = undefined; } return false; } : null });
        paths.push(q); return q;
      };
      if (id === 'lobi') {
        const s = Math.min(MAX_SPEED * 1.1, Math.max(sp, 24) * 1.75 * (1 + (st.skillMult - 1) * 0.3));
        run(ux * s, uy * s, at.r, { gk: 0, pk: 0.3, cap: MAX_SPEED * 1.15 }, Math.round((1300 * (1 + mods.lobiDash) * (ug === 'lobi_storm' ? 1.6 : 1)) / BASE_DT));
      } else if (id === 'coco') {
        const n = ug === 'coco_rain' ? 12 : 3 + mods.cocoSplit + (ug === 'coco_heart' ? 2 : ug === 'coco_firework' ? 1 : 0), dx = pl.x - at.x, dy = pl.y - at.y, d = len(dx, dy) || 1;
        const baseA = Math.atan2(uy * 0.5 + (dy / d) * 0.5, ux * 0.5 + (dx / d) * 0.5);
        const fan = ug === 'coco_rain' ? (110 * Math.PI) / 180 : Math.min((40 * Math.PI) / 180, ((n - 1) * 13 * Math.PI) / 180), s = Math.max(sp, 22) * (1 + (st.skillMult - 1) * 0.2);
        const hh = { speed: 34, turn: 0.13, acc: 1, delay: 100 }; // 💘 하트 유도탄 (엔진 _ultSplit 와 같은 값)
        for (let k = 0; k < n; k++) {
          const a = baseA + (n === 1 ? 0 : (k / (n - 1) - 0.5) * fan);
          if (ug === 'coco_heart') paths.push(simulate(world, Math.cos(a) * s, Math.sin(a) * s, { ...base, items: null, from, r: at.r * 0.72, steer: (b, i) => steerStep(b, hh, pl.x, pl.y, i * BASE_DT), breakWalls: 'all', ghost: true, phase: true, body: { cap: MAX_SPEED * 1.3 }, maxSteps: 400 }));
          else run(Math.cos(a) * s, Math.sin(a) * s, at.r * 0.72 * (ug === 'coco_rain' ? 0.7 : 1), null, 0);
        }
      } else if (id === 'mama') {
        const dx = pl.x - at.x, dy = pl.y - at.y, d = len(dx, dy) || 1;
        const bk = ug === 'mama_mega' ? 1.5 : 1; // 🔥 화염 부스터 (엔진 useSkill 과 같은 값)
        const s = Math.min(MAX_SPEED * 1.15 * (bk > 1 ? 1.25 : 1), Math.max(sp, 24) * 2.1 * (1 + mods.mamaBoost) * (1 + (st.skillMult - 1) * 0.2) * bk);
        run((dx / d) * s, (dy / d) * s, at.r, { gk: 0.3, cap: MAX_SPEED * 1.15 * (bk > 1 ? 1.25 : 1) }, Math.round((900 * (bk > 1 ? 1.5 : 1)) / BASE_DT));
      }
      pv.skill = { id, at: from, paths: paths.map((q) => ({ pts: q.pts, hit: q.hit, blockAt: q.blockAt, bounces: q.bounces, breaks: q.breaks })) };
      pv.hit = null;
      for (const q of paths) { pv.box = this._union(pv.box, q.box); }
    } else if (id === 'papa' && R.hit && st.skillUses > 0) {
      const rr = 150 * (1 + mods.papaBlast) * (1 + (st.skillMult - 1) * 0.3) * (ug === 'papa_mega' ? 3 * Math.sqrt(2.2) : ug === 'papa_tank' ? Math.sqrt(1.8) : 1);
      pv.skill = { id, at: R.hit, blast: rr, paths: [] };
    }
    if (ug) this._ultPreview(pv, ug, { R, st, world, base, r0, gm, v, cond, mods });
    this._preview = pv;
  }
  // ── 필살기 전술 미리보기: 장전하고 당기면 "이 샷에서 무슨 일이 일어나는지"를 궤적 위에 그린다 ──
  // pv.ufx: dots(점 궤적) · ring(범위) · chain(순서대로 잇는 선 + 번호) · arc(표면 따라) · bolt(번개) · glow(굵은 띠) · label(설명)
  _ultPreview(pv, ug, { R, st, world, base, r0, gm, v, cond, mods }) {
    const fx = [], G = '#FFD34A';
    const sk = pv.skill, kids = sk && sk.paths.length ? sk.paths : null;
    const hitOf = (q) => q && (q.hit || q.blockAt);
    const mainHit = hitOf(kids ? kids[0] : null) || R.hit;
    const plOf = (h) => (h && h.pi != null ? this.planets[h.pi] : null) || this._aimPl(R.at) || this.planet;
    const allPts = R.pts.concat(...(kids || []).map((q) => q.pts));
    const label = (x, y, text, color = G) => fx.push({ k: 'label', x, y, text, color });
    const alive = () => this.enemies.filter((e) => !e.dead && !e.flung);
    const near = (from, list) => { let bi = -1, bd = 1e9; list.forEach((e, i) => { const d = len(e.position.x - from.x, e.position.y - from.y); if (d < bd) { bd = d; bi = i; } }); return bi < 0 ? null : list.splice(bi, 1)[0]; };
    const chainFrom = (from, n) => { const left = alive(), out = []; let at = from; while (out.length < n && left.length) { const e = near(at, left); out.push(e); at = e.position; } return out; };
    const surfaceOf = (pl) => this.enemies.filter((e) => !e.dead && !e.flung && !e.orbit && e.game.type !== 'boss' && (e.pl || this.planet) === pl);
    const minDist = (pts, x, y) => { let m = 1e9; for (let i = 0; i < pts.length; i += 2) m = Math.min(m, len(pts[i] - x, pts[i + 1] - y)); return m; };
    switch (ug) {
      case 'lobi_rail': { // ⚡ 핵에 꽂히면 지나온 길 전체가 번개 폭발
        fx.push({ k: 'glow', pts: R.pts, color: 'rgba(155,227,255,.16)', w: 220 });
        fx.push({ k: 'zig', pts: R.pts, color: '#BDF2FF' });
        if (R.hit) label(R.hit.x, R.hit.y - 70, '⚡ 꽂히면 지나온 길 전체 번개 폭발!');
        break;
      }
      case 'lobi_blink': case 'mama_hunt': { // 💨 순간이동 베기 / 🎯 추적 들이받기 — 가까운 외계인부터 차례로, 마지막엔 핵
        const blink = ug === 'lobi_blink', from = { x: R.at.x, y: R.at.y }, list = chainFrom(from, 6);
        const pl = this._aimPl(list.length ? { x: list[list.length - 1].position.x, y: list[list.length - 1].position.y, vx: 0, vy: 0 } : R.at) || this.planet;
        const last = list.length ? list[list.length - 1].position : from;
        const a = Math.atan2(last.y - pl.y, last.x - pl.x);
        const nodes = [from, ...list.map((e) => ({ x: e.position.x, y: e.position.y, r: e.game.r }))];
        if (blink) nodes.push({ x: pl.x + Math.cos(a) * (pl.R + 240), y: pl.y + Math.sin(a) * (pl.R + 240), mid: true });
        nodes.push({ x: pl.x, y: pl.y, core: true });
        fx.push({ k: 'chain', nodes, color: blink ? '#FFE45C' : '#FF8FB1', bolt: blink, n: list.length });
        label(from.x, from.y - 60, blink ? `💨 전광석화 — 외계인 ${list.length}마리 베고 핵으로` : `🎯 외계인 ${list.length}마리 쫓아가 들이받고 핵으로`, blink ? '#FFE45C' : '#FF8FB1');
        break;
      }
      case 'lobi_storm': { // 🌩️ 지나가는 길 420 안의 외계인 · 지층에 번개
        fx.push({ k: 'glow', pts: allPts, color: 'rgba(189,242,255,.07)', w: 840 });
        let n = 0;
        for (const e of alive()) {
          let bi = -1, bd = 420;
          for (let i = 0; i < allPts.length; i += 2) { const d = len(allPts[i] - e.position.x, allPts[i + 1] - e.position.y); if (d < bd) { bd = d; bi = i; } }
          if (bi >= 0) { fx.push({ k: 'bolt', x1: allPts[bi], y1: allPts[bi + 1], x2: e.position.x, y2: e.position.y, color: '#BDF2FF' }); n++; }
        }
        const m = R.pts.length >> 1 & ~1;
        label(R.pts[m] ?? R.at.x, (R.pts[m + 1] ?? R.at.y) - 80, `🌩️ 번개 폭풍 — 지나가며 외계인 ${n}마리 감전 · 돌진 3회`, '#BDF2FF');
        break;
      }
      case 'lobi_thunder': { // 🔱 꽂힌 자리부터 핵까지 번개가 따라 내리친다
        const h = mainHit, pl = plOf(h);
        if (h) {
          for (const dx of [-120, 0, 120]) fx.push({ k: 'bolt', x1: h.x + dx, y1: h.y - 900, x2: h.x, y2: h.y, color: '#BDF2FF' });
          const pts = []; for (let i = 0; i <= 12; i++) pts.push(h.x + (pl.x - h.x) * (i / 12), h.y + (pl.y - h.y) * (i / 12));
          fx.push({ k: 'dots', pts, color: '#FFE45C', a: 0.95, size: 5 });
          fx.push({ k: 'ring', x: pl.x, y: pl.y, r: pl.R * 0.45, color: '#FFE45C' });
          label(h.x, h.y - 90, '🔱 꽂히면 피뢰침 → 핵까지 파고들어 초거대 낙뢰!', '#FFE45C');
        }
        break;
      }
      case 'lobi_clone': { // 👥 로비 다섯 — 각자 날아가 번개 돌진
        const sp = len(v.vx, v.vy), a0 = Math.atan2(v.vy, v.vx);
        for (const da of [-0.14, -0.07, 0.07, 0.14]) {
          const q = this._lobiFlight(world, base, st, gm, cond, mods, Math.cos(a0 + da) * sp, Math.sin(a0 + da) * sp);
          fx.push({ k: 'dots', pts: q.pts, color: '#8FE0FF', a: 0.95, size: 4.6, hit: q.hit, glow: true });
          pv.box = this._union(pv.box, q.box);
        }
        label(this.stage.sling.x, this.stage.sling.y - 220, '👥 로비 군단 — 다섯이 한꺼번에 발사!', '#9BE3FF');
        break;
      }
      case 'coco_heart': if (kids) label(sk.at.x, sk.at.y - 60, `💘 하트 유도탄 ×${kids.length} → 지층을 뚫고 핵으로`, '#FF8FB1'); break;
      case 'coco_rain': case 'coco_firework': case 'coco_giant': { // 조각마다 닿는 곳에서 펑
        const list = kids || [R];
        const rr = ug === 'coco_rain' ? 95 : ug === 'coco_firework' ? 130 : (kids ? r0 * 0.72 : r0) * 4.5;
        for (const q of list) { const h = hitOf(q); if (h) fx.push({ k: 'ring', x: h.x, y: h.y, r: rr, color: '#FF8FB1', star: ug === 'coco_firework' }); }
        const at = sk ? sk.at : R.hit || R.at;
        label(at.x, at.y - 60, ug === 'coco_rain' ? `🌈 코코 소나기 — 작은 코코 ×${list.length} 하트 폭발` : ug === 'coco_firework' ? '🎆 닿을 때마다 폭죽 + 별 조각 2차 폭발' : '🎀 왕코코 — 닿는 곳마다 거대 하트 쇼크', '#FF8FB1');
        break;
      }
      case 'coco_fractal': { // 🧬 3 → 9 → 27 (엔진: 분열 0.16초 뒤 · 다시 0.14초 뒤)
        if (!sk || !kids) break;
        const at0 = R.at, from = { x: at0.x, y: at0.y };
        const fan3 = (b, pl, r, stopMs) => { // 엔진 useSkill 코코와 같은 3갈래
          const sp = len(b.vx, b.vy) || 1, ux = b.vx / sp, uy = b.vy / sp, dx = pl.x - b.x, dy = pl.y - b.y, d = len(dx, dy) || 1;
          const baseA = Math.atan2(uy * 0.5 + (dy / d) * 0.5, ux * 0.5 + (dx / d) * 0.5), fan = (26 * Math.PI) / 180, s = Math.max(sp, 22) * (1 + (st.skillMult - 1) * 0.2);
          return [0, 1, 2].map((k) => { const a = baseA + (k / 2 - 0.5) * fan; const N = stopMs ? Math.round(stopMs / BASE_DT) : 0;
            return simulate(world, Math.cos(a) * s, Math.sin(a) * s, { ...base, items: null, from: { x: b.x, y: b.y }, r, body: { gm }, maxSteps: N || 260, onStep: N ? (bb, i) => i >= N : null }); });
        };
        const pl = this._aimPl(at0) || this.planet;
        const n1 = 3 + mods.cocoSplit, r1 = at0.r * 0.72;
        const L1 = [];
        { const sp = len(at0.vx, at0.vy) || 1, ux = at0.vx / sp, uy = at0.vy / sp, dx = pl.x - at0.x, dy = pl.y - at0.y, d = len(dx, dy) || 1;
          const baseA = Math.atan2(uy * 0.5 + (dy / d) * 0.5, ux * 0.5 + (dx / d) * 0.5), fan = Math.min((40 * Math.PI) / 180, ((n1 - 1) * 13 * Math.PI) / 180), s = Math.max(sp, 22) * (1 + (st.skillMult - 1) * 0.2);
          for (let k = 0; k < n1; k++) { const a = baseA + (n1 === 1 ? 0 : (k / (n1 - 1) - 0.5) * fan); L1.push(simulate(world, Math.cos(a) * s, Math.sin(a) * s, { ...base, items: null, from, r: r1, body: { gm }, onStep: (b, i) => i >= Math.round(160 / BASE_DT) })); } }
        sk.paths = L1.map((q) => ({ pts: q.pts, hit: q.hit, blockAt: q.blockAt, bounces: q.bounces, breaks: q.breaks }));
        let count = 0;
        for (const q1 of L1) {
          if (q1.end !== 'skill') { count++; continue; } // 분열 전에 닿음
          fx.push({ k: 'ring', x: q1.at.x, y: q1.at.y, r: 18, color: '#FF8FB1', small: true });
          for (const q2 of fan3(q1.at, this._aimPl(q1.at) || pl, r1 * 0.85, 140)) {
            fx.push({ k: 'dots', pts: q2.pts, color: '#FF8FB1', a: 0.6, size: 3 });
            if (q2.end !== 'skill') { count++; continue; }
            for (const q3 of fan3(q2.at, this._aimPl(q2.at) || pl, r1 * 0.85 * 0.6, 0)) { fx.push({ k: 'dots', pts: q3.pts, color: '#FFB3C8', a: 0.5, size: 2.4, hit: q3.hit }); count++; }
          }
        }
        label(sk.at.x, sk.at.y - 60, `🧬 코코 대증식 — 3 → 9 → 27 (${count}명)`, '#FF8FB1');
        break;
      }
      case 'papa_mega': case 'papa_quake': case 'papa_bounce': case 'papa_tank': case 'papa_nuke': {
        const h = R.hit, pl = plOf(h);
        if (ug === 'papa_nuke') { if (h) { fx.push({ k: 'ring', x: pl.x, y: pl.y, r: pl.R * 0.95, color: '#FF5A2E' }); label(pl.x, pl.y - pl.R - 60, '☢️ 핵에 꽂히면 행성 전체 대폭발', '#FF9A3D'); } break; }
        if (!h) break;
        if (ug === 'papa_mega') {
          for (const e of surfaceOf(pl)) { const a = Math.atan2(e.position.y - pl.y, e.position.x - pl.x); fx.push({ k: 'arrow', x: e.position.x, y: e.position.y, a, color: '#FFD34A' }); }
          label(h.x, h.y - (sk?.blast || 200) - 30, `🍑 엉덩방아 — 표면 외계인 ${surfaceOf(pl).length}마리 전부 날림`, '#FFD34A');
        } else if (ug === 'papa_quake') {
          const a0 = Math.atan2(h.y - pl.y, h.x - pl.x);
          fx.push({ k: 'arc', cx: pl.x, cy: pl.y, r: pl.R * 0.88, a0, a1: a0 + Math.PI, color: '#FF7A2E' });
          fx.push({ k: 'arc', cx: pl.x, cy: pl.y, r: pl.R * 0.88, a0, a1: a0 - Math.PI, color: '#FF7A2E' });
          fx.push({ k: 'ring', x: pl.x + Math.cos(a0 + Math.PI) * pl.R * 0.88, y: pl.y + Math.sin(a0 + Math.PI) * pl.R * 0.88, r: 260, color: '#FF7A2E' });
          label(h.x, h.y - 120, '🌋 표면을 따라 양쪽으로 폭발 → 반대편 대폭발', '#FF9A3D');
        } else if (ug === 'papa_bounce') { // 🏀 엔진 _papaBounce: 바깥으로 튀어 오르고 그 행성으로만 당겨져 다시 떨어진다
          let x = h.x, y = h.y, vx = v.vx, vy = v.vy, r = r0, grow = 1;
          const rr = 150 * (1 + mods.papaBlast) * (1 + (st.skillMult - 1) * 0.3);
          for (let k = 0; k < 3; k++) {
            const dx = x - pl.x, dy = y - pl.y, d = len(dx, dy) || 1, nx = dx / d, ny = dy / d, tdir = (vx * -ny + vy * nx) >= 0 ? 1 : -1;
            grow *= 1.2; r = r0 * grow;
            x += nx * (r + 16); y += ny * (r + 16);
            const up = 11 + 1.5 * (k + 1);
            vx = nx * up - ny * tdir * 3.5; vy = ny * up + nx * tdir * 3.5;
            const pts = [];
            for (let i = 0; i < 400; i++) {
              const ex = pl.x - x, ey = pl.y - y, dd = len(ex, ey) || 1;
              vx += (ex / dd) * 0.55; vy += (ey / dd) * 0.55; x += vx; y += vy;
              if (i % 3 === 0) pts.push(x, y);
              if (dd - r * 0.75 < this._surfR(Math.atan2(-ey, -ex), pl)) break;
            }
            fx.push({ k: 'dots', pts, color: '#FFC34A', a: 0.85, size: 4.4 });
            fx.push({ k: 'ring', x, y, r: rr * Math.sqrt(grow), color: '#FF9A3D', dash: true });
          }
          label(h.x, h.y - 130, '🏀 쿵! → 통! 통! 통! 커지며 3번 더 쿵', '#FFC34A');
        } else if (ug === 'papa_tank') {
          let n = 0;
          for (const e of alive()) if (minDist(R.pts, e.position.x, e.position.y) < r0 + e.game.r + 30) { fx.push({ k: 'ring', x: e.position.x, y: e.position.y, r: e.game.r + 16, color: '#FFD34A', small: true }); n++; }
          label(this.stage.sling.x, this.stage.sling.y - 220, `🛡️ 불도저 — 방어막 · 방벽을 부수고 직진${n ? ` · 외계인 ${n}마리 들이받기` : ''}`, '#FFD34A');
        }
        break;
      }
      case 'mama_orbital': { // 🛰️ 날아가는 동안 0.4초부터 0.36초마다 로켓이 핵으로
        const pl = this._aimPl(R.at) || this.planet, pts = R.pts; let n = 0;
        for (let k = 0; k < 8; k++) {
          const i = Math.round((400 + k * 360) / BASE_DT / 3) * 2;
          if (i + 1 >= pts.length) break;
          fx.push({ k: 'curve', x1: pts[i], y1: pts[i + 1], x2: pl.x, y2: pl.y, color: '#FFC34A', side: k % 2 ? 1 : -1 }); n++;
        }
        label(pl.x, pl.y - pl.R - 60, `🛰️ 궤도 폭격 — 로켓 ${n}발이 핵으로`, '#FFC34A');
        break;
      }
      case 'mama_hole': { // 🌀 박힌 자리로 그 행성 외계인 전부 빨려 들어온다
        const h = mainHit; if (!h) break;
        const pl = plOf(h), list = this.enemies.filter((e) => !e.dead && !e.flung && e.game.type !== 'boss' && (e.pl || this.planet) === pl);
        fx.push({ k: 'ring', x: h.x, y: h.y, r: 200, color: '#C58BFF', swirl: true });
        for (const e of list) fx.push({ k: 'pull', x1: e.position.x, y1: e.position.y, x2: h.x, y2: h.y, color: '#C58BFF' });
        label(h.x, h.y - 230, `🌀 대청소 — 외계인 ${list.length}마리 빨아들임`, '#C58BFF');
        break;
      }
      case 'mama_shield': { // 🫧 튕길 때마다 충격파
        for (const q of [R, ...(kids || [])]) for (const b of q.bounces || []) if (b.bubble) fx.push({ k: 'ring', x: b.x, y: b.y, r: 180, color: '#BDF2FF' });
        label(this.stage.sling.x, this.stage.sling.y - 220, '🫧 엄마의 방패 — 3번 튕기며 충격파', '#BDF2FF');
        break;
      }
      case 'mama_mega': { // 🔥 부스터 길에 불길
        if (kids) for (const q of kids) fx.push({ k: 'glow', pts: q.pts, color: 'rgba(255,106,46,.22)', w: 120 });
        if (sk) label(sk.at.x, sk.at.y - 60, '🔥 화염 부스터 ×4 — 지나간 자리가 불탄다', '#FF9A3D');
        break;
      }
    }
    pv.ufx = fx;
  }
  // 로비 한 명의 비행 + 번개 돌진까지 (👥 로비 군단 미리보기용 — 메인 궤적과 같은 조건 · 수치)
  _lobiFlight(world, base, st, gm, cond, mods, vx, vy) {
    const q = simulate(world, vx, vy, { ...base, r: st.r, onStep: cond, body: { gm } });
    const out = { pts: q.pts.slice(), hit: q.hit, box: q.box };
    if (q.end === 'skill') {
      const at = q.at, sp = len(at.vx, at.vy) || 1, s = Math.min(MAX_SPEED * 1.1, Math.max(sp, 24) * 1.75 * (1 + (st.skillMult - 1) * 0.3)), N = Math.round((1300 * (1 + mods.lobiDash)) / BASE_DT);
      const q2 = simulate(world, (at.vx / sp) * s, (at.vy / sp) * s, { ...base, items: null, from: at, r: at.r, body: { gm, gk: 0, pk: 0.3, cap: MAX_SPEED * 1.15 }, onStep: (b, i) => { if (i === N) { b.gk = undefined; b.pk = undefined; b.cap = undefined; } return false; } });
      out.pts.push(...q2.pts); out.hit = q2.hit; out.box = this._union(out.box, q2.box);
    }
    return out;
  }
  // 모든 행성 핵 체력 합
  _coreSum() {
    if (!this.planets) return null;
    let hp = 0, max = 0;
    for (const q of this.planets) { hp += Math.max(0, q.core.hp); max += q.core.max; }
    return { hp, max };
  }
  // 자동 스킬 발동 조건 (실제 비행 · 미리보기 공용). b: {x, y, vx, vy}
  _skillCond(id, b, r) {
    const pl = this._aimPl(b);
    if (!pl) return false;
    const dx = pl.x - b.x, dy = pl.y - b.y, d = len(dx, dy), sp = len(b.vx, b.vy) || 1;
    const clear = (tx, ty) => !this.walls.length || pathClear(b.x, b.y, tx, ty, r * 1.15, this.walls, this.planets);
    const toPl = () => clear(pl.x - (dx / d) * pl.R, pl.y - (dy / d) * pl.R);
    switch (id) {
      case 'lobi': {
        const hit = rayCircle(b.x, b.y, b.vx / sp, b.vy / sp, pl.x, pl.y, pl.R + r);
        if (hit == null) return false;
        const ufo = this.enemies.some((e) => !e.dead && e.orbit && (() => { const ex = e.position.x - b.x, ey = e.position.y - b.y, along = (ex * b.vx + ey * b.vy) / sp; return along > 0 && along < 300 && Math.abs(ex * b.vy - ey * b.vx) / sp < r + e.game.r + 10; })());
        return (hit < 700 || ufo) && clear(b.x + (b.vx / sp) * hit, b.y + (b.vy / sp) * hit);
      }
      case 'coco': return d - pl.R < 820 && (dx * b.vx + dy * b.vy) / (d * sp) > 0.3 && toPl();
      case 'mama': return d < pl.R + 1300 && toPl();
    }
    return false;
  }

  // ── 카메라 ───────────────────────────────────────
  _slingBox() { const s = this.stage.sling; return [s.x - 480, s.y - 500, s.x + 980, s.y + 240]; }
  _wallBox() {
    const p = this.planet;
    let b = [p.x, p.y, p.x, p.y];
    for (const w of this.walls || []) {
      if (w.type === 'shield') { const q = this.planets[w.pi || 0] || p; b = this._union(b, [q.x - w.r, q.y - w.r, q.x + w.r, q.y + w.r]); }
      else b = this._union(b, [Math.min(w.x1, w.x2) - 30, Math.min(w.y1, w.y2) - 30, Math.max(w.x1, w.x2) + 30, Math.max(w.y1, w.y2) + 30]);
    }
    return b;
  }
  // 행성(들) 상자 — 살아 있는 행성만 (다 터졌으면 전부)
  _planetBox(k = 1.25, only = null) {
    const L = only ? [only] : this.planets.some((q) => !q.gone) ? this.planets.filter((q) => !q.gone) : this.planets;
    return this._union(...L.map((p) => [p.x - p.R * k, p.y - p.R * k, p.x + p.R * k, p.y + p.R * k]));
  }
  _union(...bs) { return [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))]; }
  _frame(b, pad = 60) {
    const V = this.view, base = V.ch / VIEW_H;
    const w = b[2] - b[0] + pad * 2, h = b[3] - b[1] + pad * 2;
    return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, z: clamp(Math.min(V.cw / w, V.ch / h) / base, 0.1, 1.3) };
  }
  // 카메라가 따라갈 총알: 살아 있는 것 중 행성에 가장 가까운 것 (분열 조각이 엉뚱한 데로 가도 행성 쪽을 본다)
  _lead() {
    let best = null, bd = Infinity;
    for (const p of this.projectiles) {
      if (p.dead) continue;
      const pl = this._aimPl(p) || this.planet;
      const d = len(p.x - pl.x, p.y - pl.y) - pl.R + (p.child ? 0 : -200);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  _updateCamera() {
    if (!this.stage) return;
    const st = this.state;
    let tgt, k = 0.07;
    const il = this._interlude, ilt = il ? this.time - il.t0 : 0;
    if (il && (st === 'flying' || st === 'settling') && ilt < IL_HOLD) {
      // ① 부서진 행성에 머물며 여운 (파편 · 날아가는 적이 보이게 조금 넓게)
      const ub = this._ultShot && this._ultBox(st); // 필살기 중이면 터진 행성 + 아직 터지고 있는 필살기 효과를 함께
      tgt = this._frame(ub ? this._union(this._planetBox(2.3, il.pl), ub) : this._planetBox(2.3, il.pl), 40); k = 0.05;
      if (ub) tgt.z = Math.min(tgt.z, (ULT_CAM[this._ultShot.id] || {}).zmax || 0.85);
    } else if (il && st === 'settling' && il.focusAt) {
      // ② 남은 행성을 비춘다
      tgt = this._frame(this._planetBox(1.6), 60); k = 0.06;
    } else if (st === 'aiming' && !this._preview && this.time < this._panBack) {
      // ③ 새총 쪽으로 천천히 카메라 워킹
      tgt = this._frame(this._slingBox(), 20); k = 0.035;
    } else if (st === 'aiming') {
      if (this._preview) { tgt = this._frame(this._union(this._slingBox(), this._preview.box, this._planetBox(), this._wallBox()), 50); k = 0.09; }
      else if (this.time < this.introUntil) { tgt = this._frame(this._union(this._slingBox(), this._planetBox(1.4), this._wallBox()), 40); k = 0.05; }
      else tgt = this._frame(this._slingBox(), 20);
    } else if ((st === 'flying' || st === 'settling' || st === 'clearing') && this._ultShot && (tgt = this._ultCam(st))) {
      k = this._camFx.some((f) => this.time - f.t0 < 350) ? 0.17 : 0.085; // 필살기: 효과가 다 보이게 넓게 — 막 터진 순간엔 빠르게 따라 넓힌다
    } else if (st === 'flying') {
      const p = this._lead();
      if (p) {
        const sp = len(p.vx, p.vy), cx = p.x + p.vx * 16, cy = p.y + p.vy * 16;
        const hw = 430 + sp * 10, hh = 260 + sp * 6;
        let box = [cx - hw, cy - hh, cx + hw, cy + hh];
        const pl = this._aimPl(p);
        if (pl && len(p.x - pl.x, p.y - pl.y) < pl.R + 1500) box = this._union(box, this._planetBox(1.25, pl));
        if (p.bounceUntil > this.time) box = this._union(box, [p.x - 600, p.y - 400, p.x + 600, p.y + 400]);
        tgt = this._frame(box, 30);
        k = 0.13;
      } else tgt = this._frame(this._planetBox(1.4));
    } else if (st === 'settling') { tgt = this._frame(this._union(this._planetBox(1.4), this._wallBox())); k = 0.1; }
    else tgt = this._frame(this._planetBox(2.4));
    if (this._zoomKick) { tgt.z *= 1 - this._zoomKick; this._zoomKick *= 0.9; if (this._zoomKick < 0.01) this._zoomKick = 0; }
    const c = this.cam;
    if (this._ts < 1) k = 1 - Math.pow(1 - k, this._ts);
    c.x += (tgt.x - c.x) * k; c.y += (tgt.y - c.y) * k;
    c.z *= Math.pow(tgt.z / c.z, k);
  }
  // 필살기 카메라 대상: 이번 발사의 총알 전부(분신 · 분열 조각 · 로켓) + 노리는 행성 + 효과가 일어나는 자리
  _ultCam(st) {
    const box = this._ultBox(st);
    if (!box) return null;
    const f = this._frame(box, 40);
    f.z = Math.min(f.z, (ULT_CAM[this._ultShot.id] || {}).zmax || 0.85);
    return f;
  }
  _ultBox(st) {
    const C = ULT_CAM[this._ultShot.id] || { pad: 300, planet: 1.3, zmax: 0.85, look: 1 }, t = this.time;
    let box = null;
    const add = (b) => { box = box ? this._union(box, b) : b; };
    const lead = this._lead();
    const alive = this.projectiles.filter((p) => !p.dead && (!lead || len(p.x - lead.x, p.y - lead.y) < 1900)); // 우주 밖으로 흩어진 조각은 빼고
    for (const p of alive) { const r = C.pad + p.r; add([p.x - r, p.y - r, p.x + r, p.y + r]); }
    if (lead && st === 'flying' && !(lead.frozenUntil > t)) { // 선두 총알이 갈 쪽을 미리
      const sp = len(lead.vx, lead.vy), L = 16 * C.look, hw = 260 + sp * 7 * C.look, hh = 170 + sp * 4 * C.look;
      add([lead.x + lead.vx * L - hw, lead.y + lead.vy * L - hh, lead.x + lead.vx * L + hw, lead.y + lead.vy * L + hh]);
    }
    const pl = (lead && this._aimPl(lead)) || null;
    // 노리는 행성: 가까워졌거나 · 조각이 넓게 퍼졌거나 · 내려앉는 중이면 (막 쏜 분신 다섯이 뭉쳐 날 땐 멀리 있는 행성까지 담지 않는다)
    const spread = box && Math.max(box[2] - box[0], box[3] - box[1]) > 1500;
    if (pl && !pl.gone && (spread || st !== 'flying' || len(lead.x - pl.x, lead.y - pl.y) < pl.R + 1500)) add(this._planetBox(C.planet, pl));
    else if (!lead && st === 'settling') add(this._planetBox(1.4));
    if (st === 'clearing') add(this._planetBox(2.4)); // 행성이 터진 뒤에도 아직 터지고 있는 필살기(레일건 길 · 폭죽 …)까지
    this._camFx = this._camFx.filter((f) => f.until > t);
    for (const f of this._camFx) add(f.box);
    return box;
  }
  // 필살기 효과가 일어나는 자리를 ms 동안 카메라에 담는다 (필살기 발사 중에만)
  _camFocus(box, ms) { if (this._ultShot && box) this._camFx.push({ box, t0: this.time, until: this.time + ms }); }
  _circBox(x, y, r) { return [x - r, y - r, x + r, y + r]; }
  _scale() { return (this.view.ch / VIEW_H) * this.cam.z; }
  _pan(x) { return clamp(((x - this.cam.x) * this._scale()) / (this.view.cw / 2), -0.7, 0.7); }

  // ── 입력 ─────────────────────────────────────────
  _bind() {
    this._h = {
      down: (e) => this._pointerDown(e), move: (e) => this._pointerMove(e), up: (e) => this._pointerUp(e),
      key: (e) => {
        if (e.code === 'Space') { e.preventDefault(); this.useSkill(); }
        else if (e.code === 'Escape' && this.cancelAim()) e.preventDefault();
      },
      // 우클릭 = 조준 취소 (왼쪽 버튼으로 당기는 도중 오른쪽을 눌러도). 브라우저 메뉴는 띄우지 않는다
      mdown: (e) => { if (e.button === 2) this.cancelAim(); },
      ctx: (e) => { e.preventDefault(); this.cancelAim(); },
      cancel: () => this.cancelAim(true),
      resize: () => this.resize(),
    };
    this.canvas.addEventListener('pointerdown', this._h.down);
    window.addEventListener('pointermove', this._h.move);
    window.addEventListener('pointerup', this._h.up);
    window.addEventListener('pointercancel', this._h.cancel);
    window.addEventListener('mousedown', this._h.mdown, true);
    this.canvas.addEventListener('contextmenu', this._h.ctx);
    window.addEventListener('keydown', this._h.key);
    window.addEventListener('resize', this._h.resize);
  }
  _unbind() {
    this.canvas.removeEventListener('pointerdown', this._h.down);
    window.removeEventListener('pointermove', this._h.move);
    window.removeEventListener('pointerup', this._h.up);
    window.removeEventListener('pointercancel', this._h.cancel);
    window.removeEventListener('mousedown', this._h.mdown, true);
    this.canvas.removeEventListener('contextmenu', this._h.ctx);
    window.removeEventListener('keydown', this._h.key);
    window.removeEventListener('resize', this._h.resize);
  }
  _toScreen(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  _pointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return; // 오른쪽·가운데 버튼은 당기지 않는다 (우클릭은 취소)
    const s = this._toScreen(e);
    this._ptrType = e.pointerType || 'mouse';
    this.pointer = { ...s, down: true, fresh: true };
    const rb = this._recycleBtn();
    if (rb) {
      const S = this._scale(), V = this.view;
      const wx = (s.x - V.cw / 2) / S + this.cam.x, wy = (s.y - V.ch / 2) / S + this.cam.y;
      if (len(wx - rb.x, wy - rb.y) < rb.r * 1.35) { this.cycleQueue(); this.pointer.down = false; return; }
    }
    if (this.state === 'aiming') {
      if (this.loading()) return; // 아직 올라타는 중
      if (this.bubble) this.bubble.dur = Math.min(this.bubble.dur, this.time - this.bubble.t0);
      this.introUntil = 0;
      this.pull = { x: 0, y: 0 };
      this._aimT0 = performance.now();
      this._dragStart = s;
      this._zoomSfx = false;
      sfx('pull');
      this.canvas.setPointerCapture?.(e.pointerId);
      this._pointerMove(e);
    } else if (this.state === 'flying') this.useSkill();
  }
  _pointerMove(e) {
    const s = this._toScreen(e);
    this.pointer.x = s.x; this.pointer.y = s.y;
    if (!this.pull || this.state !== 'aiming') return;
    // 당김은 화면 이동량 기준 (줌과 상관없이 같은 손맛)
    const base = this.view.ch / VIEW_H;
    let dx = (s.x - this._dragStart.x) / base, dy = (s.y - this._dragStart.y) / base;
    const l = len(dx, dy);
    if (l > MAX_PULL) { dx = (dx / l) * MAX_PULL; dy = (dy / l) * MAX_PULL; }
    this.pull = { x: dx, y: dy };
    if (!this._zoomSfx && l > 60) { this._zoomSfx = true; sfx('zoom', { vol: 0.35 }); }
    stretch(Math.min(l, MAX_PULL) / MAX_PULL); // 고무줄이 팽팽해지는 소리
  }
  _pointerUp() {
    this.pointer.down = false;
    if (!this.pull || this.state !== 'aiming') { this.pull = null; stretchEnd(); return; }
    const { x, y } = this.pull;
    this.pull = null;
    if (len(x, y) >= MIN_PULL) this._launch(x, y);
    else this._aimCancelled(true); // 덜 당기고 놓음 = 취소
  }
  // 조준 취소 (우클릭 · ESC · 덜 당기고 놓기 · 터치 취소) — 발사 수는 그대로
  cancelAim(quiet = false) {
    if (!this.pull || this.state !== 'aiming') return false;
    this.pull = null;
    this._aimCancelled(quiet);
    return true;
  }
  _aimCancelled(quiet) {
    this._preview = null;
    stretchEnd();
    this._aimT0 = 0;
    if (quiet) return;
    const sl = this.stage.sling;
    this._text(sl.x, sl.y - 70, '조준 취소', '#FFFFFF', 24, 50);
    sfx('land', { vol: 0.5, rate: 0.8 });
  }
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = this.canvas.getBoundingClientRect();
    const cw = Math.max(1, rect.width), ch = Math.max(1, rect.height);
    this.canvas.width = Math.round(cw * dpr);
    this.canvas.height = Math.round(ch * dpr);
    this.view = { dpr, cw, ch };
  }

  // ── 파티클 ───────────────────────────────────────
  _text(x, y, text, color, size = 18, life = 60) {
    // 막 뜬 다른 글씨와 겹치면 그 위로 비켜 선다 (필살기 연출 때 글씨가 포개지지 않게)
    for (let k = 0; k < 4; k++) {
      const q = this.particles.find((o) => o.type === 'text' && o.max - o.life < 40 && Math.abs(o.x - x) < (o.size + size) * 2.2 && Math.abs(o.y - y) < (o.size + size) * 0.62);
      if (!q) break;
      y = q.y - (q.size + size) * 0.66;
    }
    this.particles.push({ type: 'text', x, y, vy: -0.7, text, color, size, life, max: life });
  }
  _puff(x, y, color, n = 4) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = rand(0.5, 3);
      this.particles.push({ type: 'circle', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: rand(3, 8), life: 26, max: 26, color, drag: 0.96 });
    }
  }
  _updateParticles() {
    const ts = this._ts || 1;
    for (const p of this.particles) {
      p.life -= ts;
      if (p.type === 'ring') { p.r += (p.maxR - p.r) * (1 - Math.pow(1 - (p.rk || 0.2), ts)); continue; }
      if (p.drag) { const d = ts === 1 ? p.drag : Math.pow(p.drag, ts); p.vx *= d; p.vy *= d; }
      p.x += (p.vx || 0) * ts; p.y += (p.vy || 0) * ts;
      if (p.g) p.vy += p.g * ts;
      if (p.vr) p.rot += p.vr * ts;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
    this._shake = this._shake > 0.3 ? this._shake * Math.pow(0.88, ts) : 0;
    this._flash = Math.max(0, this._flash - 0.035 * ts);
  }

  // ── 렌더링 ───────────────────────────────────────
  _render() {
    const ctx = this.ctx, V = this.view;
    if (!this.stage) return;
    const t = this.time, S = this._scale(), pl = this.planet;
    ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    drawSpaceBg(ctx, V.cw, V.ch, this.cam, S, this.deco, t);
    const shx = this._shake ? (Math.random() - 0.5) * this._shake : 0, shy = this._shake ? (Math.random() - 0.5) * this._shake : 0;
    const ox = V.cw / 2 - this.cam.x * S + shx, oy = V.ch / 2 - this.cam.y * S + shy;
    ctx.setTransform(V.dpr * S, 0, 0, V.dpr * S, V.dpr * ox, V.dpr * oy);
    const tk = clamp(1 / this.cam.z, 1, 4);

    // 목표 행성 + 수비대
    for (const q of this.planets) if (!q.gone) { drawPlanetBack(ctx, q, t, this.deco); q.gfx.draw(ctx); drawPlanetCore(ctx, q, t); }
    for (const e of this.enemies) if (!e.dead || e.flung) this._drawEnemy(ctx, e, t);
    for (const q of this.planets) if (!q.gone) drawPlanetFront(ctx, q);
    if (this.walls.length) drawWalls(ctx, this.walls, this.planets, t, S);
    // 하늘길
    for (const m of this.meteors) if (m.alive) drawMeteor(ctx, m, t);
    for (const it of this.items) if (it.alive) drawItem(ctx, it, t);

    // 코코비 행성 · 발사대
    const sl = this.stage.sling, gy = this._groundAt(sl.x);
    drawHomePlanet(ctx, this.stage.home, t);
    drawLaunchPad(ctx, sl, gy);
    const loaded = this.state === 'aiming';
    const lp = loaded ? { x: sl.x + (this.pull?.x || 0), y: sl.y + (this.pull?.y || 0) } : null;
    drawSlingBack(ctx, sl, gy, lp);
    drawSprite(ctx, this.state === 'clearing' ? ROBOT_HAPPY : ROBOT_IDLE, sl.x - 120, gy - 44 + Math.sin(t / 650) * 6, { h: 74, t });
    this._drawQueue(ctx);
    this._drawRecycle(ctx);

    if (this._preview) this._drawTrajectory(ctx, S);

    // 총알
    for (const p of this.projectiles) if (!p.dead) this._drawProjectile(ctx, p, t);
    let bubbleAt = null;
    if (loaded) {
      const a = this.actors?.[0];
      const st = this.projStats(a ? a.id : this.charId);
      const hop = a && a.path.length;
      const at = hop ? { x: a.x, y: a.y } : lp;
      const sq = a ? squash(t, a.land, hop) : null;
      const aimDir = !hop && this.pull && this.pull.x > 4 ? -1 : 1;
      if (this.armed && !hop) { // 필살기 장전: 금빛 오라 + 도는 고리
        const R = st.r * (2.1 + 0.12 * Math.sin(t / 90));
        const g = ctx.createRadialGradient(at.x, at.y, st.r * 0.5, at.x, at.y, R);
        g.addColorStop(0, 'rgba(255,215,90,.9)'); g.addColorStop(1, 'rgba(255,215,90,0)');
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(at.x, at.y, R, 0, TAU); ctx.fill(); ctx.restore();
        ctx.save(); ctx.strokeStyle = '#FFD34A'; ctx.lineWidth = 5; ctx.setLineDash([18, 14]); ctx.lineDashOffset = -t / 10;
        ctx.beginPath(); ctx.arc(at.x, at.y, st.r * 1.55, 0, TAU); ctx.stroke(); ctx.restore();
      }
      if (!hop || a.path[0].t0 <= t) drawDino(ctx, at.x, at.y, st.r, 0, st.look, { head: true, dir: aimDir, grade: st.grade, time: t, pose: 'idle', ...sq });
      bubbleAt = { x: at.x + st.r * 0.2, y: at.y - st.r * 1.25 };
    }
    drawSlingFront(ctx, sl, gy, lp);
    // 화면 위 새총 발밑 위치를 알려 준다 (카드 현황 패널이 새총 곁을 따라다니게 — 흔들림은 빼고)
    // 패널이 피해야 할 영역: 새총 + 올라탄 캐릭터 (화면 좌표의 위쪽 끝 · 반폭)
    {
      const rr = this.projStats(this.charId).r, top = Math.min(sl.y - rr * 1.5, gy - 150);
      this.hooks.onSling?.((sl.x - this.cam.x) * S + V.cw / 2, (gy - this.cam.y) * S + V.ch / 2,
        { top: (top - this.cam.y) * S + V.ch / 2, half: Math.max(rr * 1.3, 48) * S });
    }

    drawFx(ctx, this.particles, tk);
    if (this.bubble && bubbleAt && !drawBubble(ctx, this.bubble, bubbleAt.x, bubbleAt.y, t, S)) this.bubble = null;

    // ── 화면 위 연출 ──
    ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    this._drawSpeedLines(ctx, V);
    if (this._flash > 0) { ctx.fillStyle = `rgba(255, 250, 235, ${Math.min(1, this._flash * 1.2)})`; ctx.fillRect(0, 0, V.cw, V.ch); }
    this._drawPlanetBar(ctx, V);
    this._drawCancelHint(ctx, V, S, lp);
  }

  // 당기는 동안: 손(마우스) 곁에 취소 방법을 띄운다. 덜 당긴 상태면 "놓으면 취소"
  _drawCancelHint(ctx, V, S, lp) {
    if (!this.pull || this.state !== 'aiming' || !lp || !this._aimT0) return;
    const a = clamp((performance.now() - this._aimT0 - 120) / 220, 0, 1);
    if (a <= 0) return;
    const weak = len(this.pull.x, this.pull.y) < MIN_PULL;
    const touch = this._ptrType !== 'mouse';
    const parts = weak ? [['놓으면 ', 0], ['취소', 2]]
      : touch ? [['처음 자리로 되돌려 놓으면 ', 0], ['취소', 2]]
      : [['우클릭', 1], [' 또는 ', 0], ['ESC', 1], [' 조준 취소', 0]];
    const px = (lp.x - this.cam.x) * S + V.cw / 2, py = (lp.y - this.cam.y) * S + V.ch / 2;
    const r = this.projStats(this.charId).r * S;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '800 14px "Noto Sans KR", system-ui, sans-serif';
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const padK = 7, w = parts.reduce((s2, [t, k]) => s2 + ctx.measureText(t).width + (k === 1 ? padK * 2 + 4 : 0), 0) + 22, h = 32;
    // 당겨진 캐릭터 머리 위 (손가락·커서에 가리지 않게)
    let x = px - w / 2, y = py - r - h - (touch ? 40 : 22);
    x = clamp(x, 10, V.cw - w - 10); y = clamp(y, 10, V.ch - h - 10);
    ctx.fillStyle = weak ? 'rgba(60, 46, 40, .82)' : 'rgba(30, 22, 19, .88)';
    ctx.strokeStyle = weak ? 'rgba(255,255,255,.5)' : '#FF8A8A'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill(); ctx.stroke();
    let cx = x + 11;
    for (const [t, k] of parts) {
      const tw = ctx.measureText(t).width;
      if (k === 1) { // 키캡
        ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.roundRect(cx, y + 5, tw + padK * 2, h - 10, 6); ctx.fill();
        ctx.fillStyle = '#2E211C'; ctx.fillText(t, cx + padK, y + h / 2 + 1);
        cx += tw + padK * 2 + 4;
      } else {
        ctx.fillStyle = k === 2 ? '#FF9B9B' : '#FFFFFF'; ctx.fillText(t, cx, y + h / 2 + 1);
        cx += tw;
      }
    }
    ctx.restore();
  }

  _drawEnemy(ctx, e, t) {
    const d = e.game, { x, y } = e.position;
    if (e.flung) {
      // 후폭풍 바람 줄기: 날아가는 반대쪽으로 길게 (빠를수록 길고 진하게)
      const f = e.flung, sp = len(f.vx, f.vy), k = Math.min(1, sp / f.s0);
      if (k > 0.15) {
        const ux = f.vx / (sp || 1), uy = f.vy / (sp || 1), nx = -uy, ny = ux;
        ctx.save(); ctx.lineCap = 'round';
        for (let i = -2; i <= 2; i++) {
          const o = i * d.r * 0.45, L = d.r * (2.2 + 2.6 * k) * (1 - Math.abs(i) * 0.18), ph = ((t / 90 + i * 0.37) % 1 + 1) % 1;
          const sx = x + nx * o - ux * d.r * (0.6 + ph * 0.5), sy = y + ny * o - uy * d.r * (0.6 + ph * 0.5);
          ctx.strokeStyle = `rgba(255,245,225,${0.55 * k * (1 - ph * 0.6)})`; ctx.lineWidth = d.r * 0.16 * (1 - Math.abs(i) * 0.2);
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - ux * L, sy - uy * L); ctx.stroke();
        }
        ctx.restore();
      }
    }
    if (!drawAlienSprite(ctx, e, t)) {
      ctx.fillStyle = d.look?.color || ALIENS[d.type].color;
      ctx.beginPath(); ctx.arc(x, y, d.r, 0, TAU); ctx.fill();
    }
    if (!e.flung) drawHpBar(ctx, d, x, y, d.r);
  }

  // 머리 앞쪽 바람 궤적: 앞을 감싸는 초승달 충격파 + 옆으로 흘러가는 바람 줄기. 행성 직전엔 크고 화려하게
  _drawWind(ctx, p, t) {
    const W = Math.min(1.5, p.wind), sp = len(p.vx, p.vy) || 1, ux = p.vx / sp, uy = p.vy / sp, nx = -uy, ny = ux, r = p.r;
    const ang = Math.atan2(uy, ux), big = clamp((W - 0.55) / 0.5, 0, 1), a1 = Math.min(1, W * 1.3);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    // 앞쪽 공기 압축 빛 (마지막 돌입 때 커짐)
    if (big > 0) {
      const fx = p.x + ux * r * 1.1, fy = p.y + uy * r * 1.1, R = r * (1.6 + 2.2 * big);
      const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, R);
      g.addColorStop(0, `rgba(255,255,255,${0.7 * big})`); g.addColorStop(0.4, `rgba(140,225,255,${0.45 * big})`); g.addColorStop(1, 'rgba(140,225,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(fx, fy, R, 0, TAU); ctx.fill();
    }
    // 머리를 감싸는 바람막 (두꺼운 초승달)
    {
      const ro = r * (1.45 + 0.45 * big), ri = r * 1.12, span = 1.35 + 0.35 * big;
      const g = ctx.createRadialGradient(p.x, p.y, ri, p.x, p.y, ro);
      g.addColorStop(0, `rgba(200,240,255,${0.55 * a1})`); g.addColorStop(1, 'rgba(200,240,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, ro, ang - span / 2, ang + span / 2); ctx.arc(p.x, p.y, ri, ang + span / 2, ang - span / 2, true); ctx.closePath(); ctx.fill();
    }
    // 초승달 충격파 (앞에서 생겨 뒤로 흘러가며 퍼진다)
    const nArc = 3 + Math.round(2 * big);
    for (let i = 0; i < nArc; i++) {
      const ph = (t / 140 + i / nArc) % 1;
      const rr = r * (1.25 + 0.9 * ph + 0.6 * big), span = (1.5 - 0.5 * ph) * (0.9 + 0.3 * big);
      const back = r * (-0.2 + 1.3 * ph);
      const cx = p.x - ux * back, cy = p.y - uy * back;
      ctx.strokeStyle = i % 2 && big > 0.2 ? `rgba(130,225,255,${(1 - ph) * 0.95 * a1})` : `rgba(255,255,255,${(1 - ph) * 0.95 * a1})`;
      ctx.lineWidth = r * (0.16 + 0.12 * big) * (1 - ph * 0.6);
      ctx.beginPath(); ctx.arc(cx, cy, rr, ang - span / 2, ang + span / 2); ctx.stroke();
    }
    // 옆으로 길게 흘러가는 바람 줄기
    const nLine = 6 + Math.round(6 * big);
    for (let i = 0; i < nLine; i++) {
      const side = (i % 2 ? 1 : -1) * r * (0.85 + 0.3 * Math.floor(i / 2));
      const ph = (t / 180 + i * 0.37) % 1;
      const L = r * (2 + 3 * W) * (1 - ph * 0.35);
      const sx = p.x + ux * r * (0.8 - ph * 2) + nx * side * (1 + ph * 0.3), sy = p.y + uy * r * (0.8 - ph * 2) + ny * side * (1 + ph * 0.3);
      ctx.strokeStyle = i % 3 === 0 && big > 0.3 ? `rgba(150,230,255,${(1 - ph) * 0.85 * a1})` : `rgba(255,255,255,${(1 - ph) * 0.8 * a1})`;
      ctx.lineWidth = r * (0.1 + 0.07 * big);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx - ux * L * 0.5 + nx * side * 0.2, sy - uy * L * 0.5 + ny * side * 0.2, sx - ux * L, sy - uy * L); ctx.stroke();
    }
    ctx.restore();
  }

  // 🦇 박쥐 분신 — 날갯짓하는 보라 박쥐
  _drawBat(ctx, p, t) {
    const r = p.r, a = Math.atan2(p.vy, p.vx), flap = Math.sin(t / 45 + p.born) * 0.6;
    if (p.trail.length > 2) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (let i = 1; i < p.trail.length; i++) { const u = i / p.trail.length; ctx.strokeStyle = `rgba(197,139,255,${u * 0.5})`; ctx.lineWidth = r * 1.4 * u; ctx.beginPath(); ctx.moveTo(p.trail[i - 1].x, p.trail[i - 1].y); ctx.lineTo(p.trail[i].x, p.trail[i].y); ctx.stroke(); }
      ctx.restore();
    }
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
    ctx.fillStyle = '#3A2457';
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-r * 0.6, s * r * (1.3 + flap), -r * 1.4, s * r * (1.6 + flap));
      ctx.quadraticCurveTo(-r * 0.9, s * r * 0.9, -r * 1.1, s * r * 0.5);
      ctx.quadraticCurveTo(-r * 0.4, s * r * 0.4, 0, 0); ctx.fill();
    }
    ctx.fillStyle = '#5A3A85'; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.75, r * 0.6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#FF4A6A'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.3, s * r * 0.22, r * 0.13, 0, TAU); ctx.fill(); }
    ctx.restore();
  }

  _drawProjectile(ctx, p, t) {
    if (p.bat) { this._drawBat(ctx, p, t); return; }
    if (p.gold) { // 필살기 총알: 금빛 오라 (무지개 소나기는 무지개색)
      const R = p.r * (1.9 + 0.15 * Math.sin(t / 70)), c = p.rainbow != null ? `hsla(${p.rainbow * 30},100%,65%,` : 'rgba(255,205,70,';
      const g = ctx.createRadialGradient(p.x, p.y, p.r * 0.4, p.x, p.y, R);
      g.addColorStop(0, `${c}.85)`); g.addColorStop(1, `${c}0)`);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fill();
      if (p.ultMain) { // 주인공 필살기 총알: 천천히 도는 빛살 6갈래
        ctx.translate(p.x, p.y); ctx.rotate(t / 260);
        for (let i = 0; i < 6; i++) {
          ctx.rotate(TAU / 6);
          const L = p.r * (3 + 0.4 * Math.sin(t / 90 + i)), lg = ctx.createLinearGradient(0, 0, L, 0);
          lg.addColorStop(0, 'rgba(255,240,170,.75)'); lg.addColorStop(1, 'rgba(255,200,60,0)');
          ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(p.r * 0.6, -p.r * 0.22); ctx.lineTo(L, 0); ctx.lineTo(p.r * 0.6, p.r * 0.22); ctx.fill();
        }
      }
      ctx.restore();
    }
    const boosting = p.boostUntil > t || p.dashUntil > t;
    const col = p.stats.char.color;
    // 혜성 꼬리
    if (p.trail.length > 2) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      const n = p.trail.length;
      for (let i = 1; i < n; i++) {
        const u = i / n;
        ctx.strokeStyle = boosting ? `rgba(120, 230, 255, ${u * 0.55})` : hexA(col, u * 0.45);
        ctx.lineWidth = p.r * 1.7 * u;
        ctx.beginPath(); ctx.moveTo(p.trail[i - 1].x, p.trail[i - 1].y); ctx.lineTo(p.trail[i].x, p.trail[i].y); ctx.stroke();
      }
      ctx.restore();
    }
    // 자석 범위
    if (p.magnetUntil > t) {
      const R = this._magnetR(p), left = (p.magnetUntil - t) / 4000;
      ctx.save();
      ctx.globalAlpha = 0.25 + 0.35 * Math.min(1, left * 3);
      ctx.strokeStyle = '#FF6A6A'; ctx.lineWidth = 5; ctx.setLineDash([22, 16]); ctx.lineDashOffset = -t / 12;
      ctx.beginPath(); ctx.arc(p.x, p.y, R * (0.92 + 0.04 * Math.sin(t / 120)), 0, TAU); ctx.stroke();
      ctx.restore();
    }
    // 폭탄 장착: 빨간 맥동
    if (p.bomb) {
      const g = ctx.createRadialGradient(p.x, p.y, p.r * 0.8, p.x, p.y, p.r * 2);
      g.addColorStop(0, `rgba(255, 70, 40, ${0.35 + 0.25 * Math.sin(t / 90)})`); g.addColorStop(1, 'rgba(255,70,40,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 2, 0, TAU); ctx.fill();
    }
    // 🚨 사이렌 레이더: 빨강·파랑이 번갈아 도는 점선 고리
    if (p.fx?.radar && !p.embedded) {
      const R = 130 + 20 * p.fx.radar.L;
      ctx.save(); ctx.lineWidth = 4; ctx.setLineDash([16, 14]);
      ctx.strokeStyle = 'rgba(255,74,74,.55)'; ctx.lineDashOffset = -t / 10; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(91,184,245,.55)'; ctx.lineDashOffset = -t / 10 + 15; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    // 총알 후광 — 줌아웃해도 잘 보이게
    const halo = ctx.createRadialGradient(p.x, p.y, p.r * 0.6, p.x, p.y, p.r * 1.9);
    halo.addColorStop(0, 'rgba(255,255,255,.55)'); halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 1.9, 0, TAU); ctx.fill();
    // 커질 때 뿅
    const ga = t - p.growAt;
    const pop = ga < 260 ? 1 + 0.25 * Math.sin((Math.PI * ga) / 260) : 1;
    const shake = p.embedded ? (Math.random() - 0.5) * 6 : 0;
    drawDino(ctx, p.x + shake, p.y + shake, p.r * pop, p.angle, p.look, {
      head: true, dir: p.dir, grade: p.stats.grade, time: t, dash: boosting, vel: { x: p.vx, y: p.vy }, phase: p.born / 1000,
    });
    if (!p.embedded && p.wind > 0.05) this._drawWind(ctx, p, t);
    if (p.shieldLeft > 0) drawItemBubble(ctx, p.x, p.y, p.r * 1.45, t, p.born, '#BDF2FF'); // 🫧 비눗방울 방패
    if (p.bomb) {
      const im = spaceImg('item_bomb');
      if (im) { const s = p.r * 0.9; ctx.drawImage(im, p.x + p.r * 0.5, p.y - p.r * 1.3, s, s * (im.naturalHeight / im.naturalWidth)); }
    }
  }

  _drawSpeedLines(ctx, V) {
    const p = this.state === 'flying' && this._lead();
    if (!p) return;
    const sp = len(p.vx, p.vy), boosting = p.boostUntil > this.time || p.dashUntil > this.time;
    const k = clamp((sp - 24) / 30, 0, 1) + (boosting ? 0.5 : 0);
    if (k <= 0) return;
    const ux = -p.vx / (sp || 1), uy = -p.vy / (sp || 1);
    ctx.save();
    ctx.strokeStyle = boosting ? 'rgba(160, 240, 255, .5)' : 'rgba(255, 255, 255, .35)';
    ctx.lineCap = 'round';
    for (let i = 0; i < Math.round(10 + 16 * k); i++) {
      const x = Math.random() * V.cw, y = Math.random() * V.ch, L = (60 + Math.random() * 140) * k;
      ctx.lineWidth = 1 + Math.random() * 2.5;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ux * L, y + uy * L); ctx.stroke();
    }
    ctx.restore();
  }

  // 화면 위쪽 가운데: 행성 핵 체력
  _drawPlanetBar(ctx, V) {
    const c = this._coreSum();
    if (this.state === 'done') return;
    // 좁은 화면(세로 폰)에선 위쪽 HUD 와 겹치지 않게 아래로
    const narrow = V.cw < 640;
    const w = Math.min(300, V.cw * (narrow ? 0.7 : 0.38)), h = 14, x = (V.cw - w) / 2, y = narrow ? V.ch - 40 : 18;
    const ratio = clamp(c.hp / c.max, 0, 1);
    ctx.fillStyle = 'rgba(10, 8, 30, .6)'; roundRect(ctx, x - 4, y - 4, w + 8, h + 8, 11); ctx.fill();
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#FF4A2A'); g.addColorStop(1, '#FFC34A');
    ctx.fillStyle = g; roundRect(ctx, x, y, Math.max(h, w * ratio), h, 7); if (ratio > 0) ctx.fill();
    ctx.font = '900 12px Nunito, "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(30,20,10,.8)'; ctx.fillStyle = '#FFFFFF';
    const label = `행성 핵 ${Math.ceil(ratio * 100)}%` + (this.need > 1 && c.hp > 0 ? ` · ${this.need}발 필요` : '');
    ctx.strokeText(label, V.cw / 2, y + h / 2 + 1); ctx.fillText(label, V.cw / 2, y + h / 2 + 1);
  }

  // 교체 버튼 ⟳ — 누르면 한 바퀴 휙
  _drawRecycle(ctx) {
    const b = this._recycleBtn();
    if (!b) return;
    const busy = this.loading(), t = this.time;
    const spin = this._recycleAt ? clamp((t - this._recycleAt) / 420, 0, 1) : 1;
    const pop = 1 + 0.18 * Math.sin(Math.PI * Math.min(1, spin * 1.4)) * (spin < 1 ? 1 : 0);
    const r = b.r * pop;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.globalAlpha = busy ? 0.45 : 1;
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath(); ctx.ellipse(0, r * 0.95, r * 0.9, r * 0.22, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#2E211C'; ctx.lineWidth = r * 0.14;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#FFC928';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, TAU); ctx.fill();
    // 두 개의 휘어진 화살표
    ctx.rotate(-spin * TAU + t / 2400 * (busy ? 0 : 0.6));
    ctx.strokeStyle = '#2E211C'; ctx.fillStyle = '#2E211C'; ctx.lineWidth = r * 0.17; ctx.lineCap = 'round';
    for (const k of [0, Math.PI]) {
      ctx.beginPath(); ctx.arc(0, 0, r * 0.46, k + 0.35, k + 2.55); ctx.stroke();
      const a = k + 2.55, hx = Math.cos(a) * r * 0.46, hy = Math.sin(a) * r * 0.46;
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(a + Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(r * 0.2, 0); ctx.lineTo(-r * 0.08, -r * 0.2); ctx.lineTo(-r * 0.08, r * 0.2); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    // 아래 글씨
    ctx.save();
    ctx.globalAlpha = busy ? 0.45 : 1;
    ctx.font = `900 ${Math.round(r * 0.5)}px "Noto Sans KR", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.lineWidth = r * 0.16; ctx.strokeStyle = '#2E211C'; ctx.fillStyle = '#FFFFFF';
    ctx.strokeText('교체', b.x, b.y + r * 1.12); ctx.fillText('교체', b.x, b.y + r * 1.12);
    ctx.restore();
  }

  // 줄 선 머리들: 제자리에서 가끔 통통, 클리어하면 신나서 폴짝폴짝
  _drawQueue(ctx) {
    if (!this.actors) return;
    const from = this.state === 'aiming' ? 1 : 0;
    const party = this.state === 'clearing' || (this.state === 'done' && this._cleared);
    const shown = [];
    for (let i = from; i < this.actors.length; i++) { const k = i - from; if (k >= QUEUE_SHOW) break; shown.push([i, k]); }
    for (let j = shown.length - 1; j >= 0; j--) {
      const [i, k] = shown[j];
      const a = this.actors[i];
      const st = this.projStats(a.id);
      const hop = a.path.length > 0 && a.path[0].t0 <= this.time;
      let bob = 0;
      if (!hop) {
        const P = party ? 520 : 1600, H = party ? 26 : 10, L = party ? 360 : 260;
        const local = (this.time + k * 410) % P;
        if (local < L) bob = -H * Math.sin((Math.PI * local) / L);
      }
      const sq = squash(this.time, a.land, hop);
      const gy = this._groundAt(a.x);
      ctx.fillStyle = 'rgba(0, 0, 0, .22)';
      ctx.beginPath(); ctx.ellipse(a.x, gy - 2, st.r * (0.95 + bob / 60), st.r * 0.22, 0, 0, TAU); ctx.fill();
      drawDino(ctx, a.x, a.y + bob, st.r, 0, st.look, { head: true, grade: st.grade, time: this.time, phase: k * 0.31, pose: party ? 'happy' : 'idle', ...sq });
      if (!party) this._drawUltRing(ctx, a.id, a.x, a.y + bob, st.r * 1.08, i, gy);
    }
    const extra = this.actors.length - from - QUEUE_SHOW;
    if (extra > 0) {
      const a = this.actors[shown[shown.length - 1][0]];
      ctx.font = '900 20px "Noto Sans KR", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 5; ctx.strokeStyle = '#2E211C'; ctx.fillStyle = '#fff';
      ctx.strokeText(`+${extra}`, a.x - 30, a.y - 30); ctx.fillText(`+${extra}`, a.x - 30, a.y - 30);
    }
  }

  // 총알마다 필살기 게이지 — 골드카드가 있는 캐릭터만. 얼굴을 가리지 않게 발밑에 가로 막대로,
  // 가득 차면 막대는 사라지고 머리 위에 금빛 MAX 만. 같은 캐릭터가 줄에 두 번 서 있으면(추가 장전) 게이지를 나눠 쓰므로 뒤쪽은 흐리게
  _drawUltRing(ctx, id, x, y, r, idx, gy) {
    if (!this.golds.some((gid) => GOLD[gid]?.char === id)) return;
    const v = Math.min(1, (this.ult[id] || 0) / ULT_MAX), full = v >= 1;
    const first = this.actors.findIndex((a) => a.id === id) === idx;
    const k = clamp(1 / this.cam.z, 0.85, 2.4); // 멀리 봐도 보이게
    if (full) {
      if (!first) return;
      const ty = y - r - 12 * k;
      ctx.save(); ctx.font = `900 ${Math.round(15 * k)}px Nunito, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = '#FFD34A'; ctx.shadowBlur = 8 + 5 * Math.sin(this.time / 160);
      ctx.lineWidth = 4 * k; ctx.strokeStyle = '#2E211C'; ctx.fillStyle = '#FFD34A';
      ctx.strokeText('MAX', x, ty); ctx.fillText('MAX', x, ty); ctx.restore();
      return;
    }
    const w = Math.max(r * 1.7, 34 * k), h = 6 * k, bx = x - w / 2, by = gy + 7 * k;
    ctx.save();
    ctx.globalAlpha = first ? 1 : 0.55;
    ctx.fillStyle = 'rgba(30,20,12,.75)'; roundRect(ctx, bx - 1.5 * k, by - 1.5 * k, w + 3 * k, h + 3 * k, (h + 3 * k) / 2); ctx.fill();
    if (v > 0) { ctx.fillStyle = '#FFD34A'; roundRect(ctx, bx, by, Math.max(h, w * v), h, h / 2); ctx.fill(); }
    ctx.restore();
  }

  // 점선 궤적 (화면에서 늘 같은 크기) + 착탄 지점 조준경
  _drawTrajectory(ctx, S) {
    const P = this._preview, t = this.time;
    ctx.save();
    ctx.lineCap = 'round';
    const dots = (pts, color, a0, size) => {
      const n = pts.length / 2;
      ctx.fillStyle = color;
      for (let i = 0; i < n; i++) {
        const u = i / Math.max(1, n);
        ctx.globalAlpha = a0 * (1 - 0.5 * u);
        ctx.beginPath(); ctx.arc(pts[i * 2], pts[i * 2 + 1], (size - 1.6 * u) / S, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    const marks = (q, alpha) => {
      ctx.globalAlpha = alpha;
      for (const b of q.bounces || []) {
        ctx.strokeStyle = b.bubble ? '#BDF2FF' : '#7FF5D8'; ctx.lineWidth = 4 / S;
        ctx.beginPath(); ctx.arc(b.x, b.y, (16 / S) * (1 + 0.15 * Math.sin(t / 100)), 0, TAU); ctx.stroke();
      }
      for (const k of q.breaks || []) { // 필살기: 벽을 부수는(뚫는) 자리 — 금빛 폭발 표시 + 글자
        const r = (20 / S) * (1 + 0.15 * Math.sin(t / 90));
        ctx.strokeStyle = '#FFD34A'; ctx.lineWidth = 5 / S;
        ctx.beginPath();
        for (let a = 0; a < 8; a++) { const an = (a / 8) * TAU + t / 400; ctx.moveTo(k.x + Math.cos(an) * r * 0.6, k.y + Math.sin(an) * r * 0.6); ctx.lineTo(k.x + Math.cos(an) * r * 1.6, k.y + Math.sin(an) * r * 1.6); }
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,211,74,.35)'; ctx.beginPath(); ctx.arc(k.x, k.y, r, 0, TAU); ctx.fill();
        const lb = k.ghost ? '관통!' : k.type === 'shield' ? '방어막 파괴!' : '방벽 파괴!', fs = 15 / S;
        ctx.font = `900 ${fs}px Nunito, "Noto Sans KR", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 4 / S; ctx.strokeStyle = 'rgba(20,14,40,.85)'; ctx.strokeText(lb, k.x, k.y - r * 2.2);
        ctx.fillStyle = '#FFD34A'; ctx.fillText(lb, k.x, k.y - r * 2.2);
        ctx.strokeStyle = '#FFD34A';
      }
      if (q.blockAt) {
        const r = 18 / S, k = q.blockAt;
        ctx.strokeStyle = '#FF4A6A'; ctx.lineWidth = 6 / S;
        ctx.beginPath(); ctx.moveTo(k.x - r, k.y - r); ctx.lineTo(k.x + r, k.y + r); ctx.moveTo(k.x + r, k.y - r); ctx.lineTo(k.x - r, k.y + r); ctx.stroke();
      }
      if (q.hit) {
        const r = 26 / S, h = q.hit;
        ctx.strokeStyle = '#FF4A4A'; ctx.lineWidth = 4 / S;
        ctx.beginPath(); ctx.arc(h.x, h.y, r * (1 + 0.12 * Math.sin(t / 120)), 0, TAU); ctx.stroke();
        ctx.beginPath();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(h.x + dx * r * 0.5, h.y + dy * r * 0.5); ctx.lineTo(h.x + dx * r * 1.5, h.y + dy * r * 1.5); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };
    dots(P.pts, P.ult ? '#FFD34A' : '#FFFFFF', 0.9, P.ult ? 5 : 4.2); // 필살기 장전 중이면 금빛 궤적
    marks(P, 1);
    // 🦇 박쥐 분신 예상: 보라색 점선 + 갈라지는 자리
    if (P.bats) {
      for (const q of P.bats.paths) { dots(q.pts, '#C58BFF', 0.55, 3); marks(q, 0.55); }
      ctx.globalAlpha = 0.8; ctx.strokeStyle = '#C58BFF'; ctx.lineWidth = 4 / S;
      ctx.beginPath(); ctx.arc(P.bats.at.x, P.bats.at.y, 18 / S, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    }
    // 스킬 예상: 반투명 캐릭터 색 궤적 + 발동 지점 표시
    const sk = P.skill;
    if (sk) {
      for (const q of sk.paths) { dots(q.pts, P.color, 0.6, 3.6); marks(q, 0.6); }
      const pulse = 1 + 0.12 * Math.sin(t / 110);
      if (sk.blast) {
        const g = ctx.createRadialGradient(sk.at.x, sk.at.y, 0, sk.at.x, sk.at.y, sk.blast);
        g.addColorStop(0, 'rgba(255,154,61,.35)'); g.addColorStop(1, 'rgba(255,154,61,.08)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sk.at.x, sk.at.y, sk.blast, 0, TAU); ctx.fill();
        ctx.setLineDash([14 / S, 10 / S]); ctx.strokeStyle = 'rgba(255,154,61,.85)'; ctx.lineWidth = 3 / S;
        ctx.beginPath(); ctx.arc(sk.at.x, sk.at.y, sk.blast * pulse * 0.97, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = P.color; ctx.lineWidth = 5 / S;
        ctx.beginPath(); ctx.arc(sk.at.x, sk.at.y, (22 / S) * pulse, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 0.35; ctx.fillStyle = P.color;
        ctx.beginPath(); ctx.arc(sk.at.x, sk.at.y, (22 / S) * pulse, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      }
      const label = { lobi: '⚡ 번개 돌진', coco: '🎀 분열', papa: '💥 쿵!', mama: '🚀 부스터' }[sk.id];
      const fs = 15 / S, ly = sk.at.y - (sk.blast ? sk.blast + 14 / S : 36 / S);
      ctx.font = `900 ${fs}px Nunito, "Noto Sans KR", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4 / S; ctx.strokeStyle = 'rgba(20,14,40,.85)'; ctx.strokeText(label, sk.at.x, ly);
      ctx.fillStyle = '#FFFFFF'; ctx.fillText(label, sk.at.x, ly);
    }
    if (P.ufx) this._drawUltFx(ctx, P.ufx, S, t, dots, marks);
    ctx.restore();
  }
  // 필살기 전술 미리보기 그리기 (_ultPreview 의 pv.ufx)
  _drawUltFx(ctx, list, S, t, dots, marks) {
    const zig = (x1, y1, x2, y2, seed, amp) => { // 번개 지그재그 (조금씩 일렁)
      const n = 7, dx = x2 - x1, dy = y2 - y1, L = len(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      ctx.beginPath(); ctx.moveTo(x1, y1);
      for (let i = 1; i < n; i++) { const o = Math.sin(seed * 12.9898 + i * 78.233 + Math.floor(t / 90)) * amp; ctx.lineTo(x1 + (dx * i) / n + nx * o, y1 + (dy * i) / n + ny * o); }
      ctx.lineTo(x2, y2); ctx.stroke();
    };
    const pulse = 1 + 0.1 * Math.sin(t / 110);
    for (const f of list) {
      ctx.save();
      switch (f.k) {
        case 'dots': if (f.glow) { ctx.shadowColor = f.color; ctx.shadowBlur = 8; } dots(f.pts, f.color, f.a ?? 0.7, f.size ?? 3.6); ctx.shadowBlur = 0; if (f.hit) marks({ hit: f.hit }, 0.5); break;
        case 'glow': {
          if (f.pts.length < 4) break;
          ctx.strokeStyle = f.color; ctx.lineWidth = f.w; ctx.lineJoin = 'round';
          ctx.beginPath(); ctx.moveTo(f.pts[0], f.pts[1]); for (let i = 2; i < f.pts.length; i += 2) ctx.lineTo(f.pts[i], f.pts[i + 1]); ctx.stroke();
          break;
        }
        case 'zig': { // 길을 따라 번개 마디
          ctx.strokeStyle = f.color; ctx.lineWidth = 3 / S; ctx.globalAlpha = 0.8;
          for (let i = 0; i + 13 < f.pts.length; i += 12) zig(f.pts[i], f.pts[i + 1], f.pts[i + 12], f.pts[i + 13], i, 26);
          break;
        }
        case 'bolt': ctx.strokeStyle = f.color; ctx.lineWidth = 3.5 / S; ctx.globalAlpha = 0.85; zig(f.x1, f.y1, f.x2, f.y2, f.x2 + f.y2, Math.min(40, len(f.x2 - f.x1, f.y2 - f.y1) * 0.08)); break;
        case 'ring': {
          const r = f.small ? f.r : f.r * (f.dash ? 1 : pulse * 0.97);
          const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
          g.addColorStop(0, hexA(f.color, f.small ? 0.25 : 0.3)); g.addColorStop(1, hexA(f.color, 0.06));
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.fill();
          ctx.strokeStyle = hexA(f.color, 0.9); ctx.lineWidth = 3 / S; if (!f.small) ctx.setLineDash([14 / S, 10 / S]);
          if (f.swirl) ctx.lineDashOffset = -t / 20;
          ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
          if (f.star) { ctx.strokeStyle = hexA(f.color, 0.9); ctx.beginPath(); for (let a = 0; a < 5; a++) { const an = (a / 5) * TAU - Math.PI / 2; ctx.moveTo(f.x + Math.cos(an) * r * 0.9, f.y + Math.sin(an) * r * 0.9); ctx.lineTo(f.x + Math.cos(an) * r * 1.5, f.y + Math.sin(an) * r * 1.5); } ctx.stroke(); }
          break;
        }
        case 'chain': { // 순서대로 잇는 선 + 표적 번호
          ctx.strokeStyle = f.color; ctx.lineWidth = 4 / S; ctx.globalAlpha = 0.9;
          if (!f.bolt) { ctx.setLineDash([16 / S, 10 / S]); ctx.lineDashOffset = -t / 25; }
          for (let i = 0; i + 1 < f.nodes.length; i++) { const a = f.nodes[i], b = f.nodes[i + 1]; if (f.bolt) zig(a.x, a.y, b.x, b.y, i + 1, 22); else { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } }
          ctx.setLineDash([]); ctx.globalAlpha = 1;
          f.nodes.forEach((nd, i) => {
            if (i === 0 || nd.mid) return;
            const r = nd.core ? 30 / S : (nd.r || 20) + 10 / S;
            ctx.strokeStyle = nd.core ? '#FF4A4A' : f.color; ctx.lineWidth = 3.5 / S;
            ctx.beginPath(); ctx.arc(nd.x, nd.y, r * pulse, 0, TAU); ctx.stroke();
            if (!nd.core) { const fs = 15 / S; ctx.font = `900 ${fs}px Nunito, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(nd.x + r * 0.8, nd.y - r * 0.8, 11 / S, 0, TAU); ctx.fill();
              ctx.fillStyle = '#2E211C'; ctx.fillText(String(i), nd.x + r * 0.8, nd.y - r * 0.8); }
          });
          break;
        }
        case 'arc': { // 표면을 따라 달려 나가는 폭발
          const N = 8;
          ctx.strokeStyle = hexA(f.color, 0.7); ctx.lineWidth = 6 / S; ctx.setLineDash([12 / S, 9 / S]); ctx.lineDashOffset = -t / 20;
          ctx.beginPath(); ctx.arc(f.cx, f.cy, f.r, Math.min(f.a0, f.a1), Math.max(f.a0, f.a1)); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = hexA(f.color, 0.5);
          for (let k = 1; k < N; k++) { const a = f.a0 + ((f.a1 - f.a0) * k) / N; ctx.beginPath(); ctx.arc(f.cx + Math.cos(a) * f.r, f.cy + Math.sin(a) * f.r, (9 + k) / S * 1.4, 0, TAU); ctx.fill(); }
          break;
        }
        case 'arrow': { // 바깥으로 날아갈 외계인
          const L = 70 / S, x2 = f.x + Math.cos(f.a) * L, y2 = f.y + Math.sin(f.a) * L, hw = 10 / S;
          ctx.strokeStyle = f.color; ctx.fillStyle = f.color; ctx.lineWidth = 4 / S;
          ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x2 + Math.cos(f.a) * hw, y2 + Math.sin(f.a) * hw); ctx.lineTo(x2 + Math.cos(f.a + 2.4) * hw, y2 + Math.sin(f.a + 2.4) * hw); ctx.lineTo(x2 + Math.cos(f.a - 2.4) * hw, y2 + Math.sin(f.a - 2.4) * hw); ctx.fill();
          break;
        }
        case 'curve': { // 휘어 날아가는 로켓 길
          const mx = (f.x1 + f.x2) / 2, my = (f.y1 + f.y2) / 2, dx = f.x2 - f.x1, dy = f.y2 - f.y1, L = len(dx, dy) || 1, o = L * 0.18 * f.side;
          ctx.strokeStyle = hexA(f.color, 0.75); ctx.lineWidth = 2.5 / S; ctx.setLineDash([8 / S, 8 / S]); ctx.lineDashOffset = -t / 15;
          ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.quadraticCurveTo(mx - (dy / L) * o, my + (dx / L) * o, f.x2, f.y2); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(f.x1, f.y1, 6 / S, 0, TAU); ctx.fill();
          break;
        }
        case 'pull': { // 빨려 들어오는 화살 선
          ctx.strokeStyle = hexA(f.color, 0.7); ctx.lineWidth = 3 / S; ctx.setLineDash([10 / S, 8 / S]); ctx.lineDashOffset = t / 15;
          ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke(); ctx.setLineDash([]);
          break;
        }
        case 'label': { // 설명 말풍선 (화면 크기 고정)
          const fs = 15 / S; ctx.font = `900 ${fs}px Nunito, "Noto Sans KR", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          const w = ctx.measureText(f.text).width + 20 / S, hgt = 26 / S;
          ctx.fillStyle = 'rgba(24,16,8,.82)'; roundRect(ctx, f.x - w / 2, f.y - hgt / 2, w, hgt, hgt / 2); ctx.fill();
          ctx.strokeStyle = hexA(f.color, 0.9); ctx.lineWidth = 2 / S; roundRect(ctx, f.x - w / 2, f.y - hgt / 2, w, hgt, hgt / 2); ctx.stroke();
          ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y + 1 / S);
          break;
        }
      }
      ctx.restore();
    }
  }
}

// 반직선(원점 ox,oy · 방향 ux,uy)이 원에 닿는 거리 (없으면 null)
function rayCircle(ox, oy, ux, uy, cx, cy, R) {
  const fx = ox - cx, fy = oy - cy;
  const b = fx * ux + fy * uy, c = fx * fx + fy * fy - R * R;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : c < 0 ? 0 : null;
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function drawSlingBack(ctx, sl, baseY, lp) {
  ctx.strokeStyle = '#6E3B2C'; ctx.lineCap = 'round';
  ctx.lineWidth = 14;
  ctx.beginPath(); ctx.moveTo(sl.x, baseY - 20); ctx.lineTo(sl.x, sl.y + 40); ctx.stroke();
  ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(sl.x, sl.y + 42); ctx.lineTo(sl.x + 20, sl.y - 8); ctx.stroke();
  if (lp) {
    ctx.strokeStyle = '#4A2C22'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(sl.x + 20, sl.y - 6); ctx.lineTo(lp.x, lp.y); ctx.stroke();
  }
}
function drawSlingFront(ctx, sl, baseY, lp) {
  ctx.strokeStyle = '#9C5843'; ctx.lineCap = 'round'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(sl.x, sl.y + 42); ctx.lineTo(sl.x - 20, sl.y - 8); ctx.stroke();
  if (lp) {
    ctx.strokeStyle = '#4A2C22'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(sl.x - 20, sl.y - 6); ctx.lineTo(lp.x, lp.y); ctx.stroke();
  }
  void baseY;
}
