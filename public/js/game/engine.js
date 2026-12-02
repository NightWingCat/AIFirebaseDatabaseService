// 물리 새총 엔진 — Matter.js(전역 Matter) + 직접 그리는 Canvas 렌더러
//  · 당겨서 쏘기(궤적 미리보기) · 충돌 데미지 · 블록 붕괴 · 캐릭터 스킬 · 파티클
import { CHAR, MATERIALS, ALIENS, skinStats, SKIN, chapterInfo, charSprite, RIG_POSES, ALIEN_LOOKS, alienVariant, CHARACTERS, CHAR_LINES } from './data.js';
import { WORLD } from './stagegen.js';
import { mulberry32, hash32 } from './rng.js';
import { drawSprite, warm } from './sprites.js';
import { sfx } from './audio.js';

const M = window.Matter;
const { Engine, Bodies, Body, Composite, Events, Sleeping } = M;

const BASE_DT = 1000 / 60;
const SUBSTEPS = 3;
const MAX_PULL = 150;
const LAUNCH_SPEED = 30;   // 최대 당김 시 속도 (px / 기준 스텝)
const MAX_SPEED = 42;
const GRAVITY_STEP = 1 * 0.001 * BASE_DT * BASE_DT; // 기준 스텝당 중력 가속 (궤적 미리보기용)

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const QUEUE_SHOW = 6;
// 자동 스킬 조건
const AUTO_MIN_AGE = 260;     // 발사 직후 바로 터지지 않게(ms)
const AUTO_COOLDOWN = 700;    // 연속 스킬 카드가 있을 때 다음 발동까지(ms)
const AUTO_LOBI_RANGE = 300;  // 로비: 앞길 이 거리 안에 목표
const AUTO_COCO_ALT = 240;    // 코코: 떨어지며 이 높이 아래로 오면 분열
const AUTO_COCO_NEAR = 190;   // 코코: 낮게 날아도 목표가 이만큼 가까우면 분열
const AUTO_MAMA_NEAR = 260;   // 엄마: 외계인이 이만큼 가까우면 바로 부스터 // 대기열에 그리는 최대 인원 (나머지는 +N)

// 착지 찌그러짐 / 공중 늘어남
function squash(now, land, inAir) {
  if (inAir) return { sx: 0.94, sy: 1.08 };
  const v = (now - land) / 180;
  if (v < 0 || v >= 1) return null;
  const k = Math.sin(Math.PI * v);
  return { sx: 1 + 0.16 * k, sy: 1 - 0.2 * k };
}

const easeOutBack = (u) => { const c = 1.9; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };

// 말풍선: 꼬리 끝(ax, ay)을 기준으로 뿅 커졌다가(오버슈트) 잠시 뒤 쏙 들어간다. 끝나면 false
function drawBubble(ctx, b, ax, ay, now, viewScale) {
  const age = now - b.t0;
  let s;
  if (age < 0) return true;
  if (age < 280) s = easeOutBack(age / 280);
  else if (age < b.dur) s = 1 + 0.03 * Math.sin((age - 280) / 140);
  else { s = 1 - (age - b.dur) / 170; if (s <= 0) return false; }
  const fs = Math.max(22, 14 / (viewScale || 1)); // 작은 화면에서도 14px 이상
  const c = CHAR[b.id] || {};
  ctx.save();
  ctx.translate(ax, ay);
  ctx.scale(s, s);
  ctx.font = `900 ${fs}px "Noto Sans KR", system-ui, sans-serif`;
  const tw = ctx.measureText(b.text).width;
  const padX = fs * 0.75, h = fs * 2, w = tw + padX * 2;
  const bx = -fs * 1.1, by = -h - fs * 0.7, R = fs * 0.75;
  const t1 = bx + fs * 0.8, t2 = bx + fs * 1.9; // 꼬리 밑변
  ctx.fillStyle = 'rgba(46, 33, 28, .22)';
  roundRect(ctx, bx, by + 5, w, h, R); ctx.fill();
  ctx.lineWidth = Math.max(3, fs * 0.14); ctx.lineJoin = 'round';
  ctx.strokeStyle = c.spike || '#2E211C'; ctx.fillStyle = '#fff';
  roundRect(ctx, bx, by, w, h, R); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(t1, by + h - 2); ctx.lineTo(0, 0); ctx.lineTo(t2, by + h - 2); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(t1, by + h - 1); ctx.lineTo(0, 0); ctx.lineTo(t2, by + h - 1); ctx.stroke();
  ctx.fillStyle = '#2E211C'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(b.text, bx + padX, by + h / 2 + fs * 0.04);
  ctx.restore();
  return true;
}
const len = (x, y) => Math.hypot(x, y);

export class Game {
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hooks = hooks;
    this.view = { s: 1, ox: 0, oy: 0, dpr: 1 };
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
    this.deco = makeDeco(stage);
    this.engine = Engine.create({ enableSleeping: true, positionIterations: 8, velocityIterations: 6 });
    this.engine.gravity.y = 1;
    this.world = this.engine.world;
    this.removeQueue = new Set();
    this.projectiles = [];
    this.particles = [];
    this.shotsLeft = loadout.shots;
    this.charId = loadout.charId || 'lobi';
    this.state = 'aiming';
    this.bubble = null;
    this._cleared = false;
    this.stats = { score: 0, kills: 0, bossKills: 0, bestMultiKill: 0, lastShotClear: false, blocksBroken: 0, crits: 0 };
    this.shotKills = 0;
    this.damageOn = false;
    this.stateTime = 0;
    this.pull = null;

    // 지면 · 언덕 · 플랫폼
    const statics = [
      Bodies.rectangle(WORLD.w / 2, WORLD.groundY + 60, 6000, 120, { isStatic: true, label: 'ground', friction: 0.9 }),
    ];
    if (stage.hill > 0) statics.push(Bodies.rectangle(stage.sling.x, WORLD.groundY - stage.hill / 2, 220, stage.hill, { isStatic: true, label: 'ground', chamfer: { radius: 10 } }));
    for (const p of stage.platforms) statics.push(Bodies.rectangle(p.x, p.y, p.w, p.h, { isStatic: true, label: 'platform', friction: 0.8 }));
    Composite.add(this.world, statics);

    // 블록
    for (const b of stage.blocks) {
      const m = MATERIALS[b.mat];
      const body = Bodies.rectangle(b.x, b.y, b.w, b.h, {
        label: 'block', density: m.density, friction: m.friction, restitution: 0.04, frictionStatic: 0.9,
      });
      body.game = { kind: 'block', mat: b.mat, hp: b.hp, maxHp: b.hp, w: b.w, h: b.h, seed: hash32(b.x, b.y) };
      Composite.add(this.world, body);
    }
    // 외계인
    stage.aliens.forEach((a, idx) => {
      const A = ALIENS[a.kind];
      const body = Bodies.circle(a.x, a.y, A.r, {
        label: 'alien', density: a.kind === 'boss' ? 0.006 : 0.0012, friction: 0.6, restitution: 0.15, frictionAir: a.kind === 'drone' ? 0.05 : 0.01,
      });
      if (a.kind === 'drone') body.sleepThreshold = Infinity;
      const look = alienVariant(a.kind, stage.params.chapter, hash32(stage.seed, idx) % 7);
      body.game = { kind: 'alien', type: a.kind, hp: a.hp, maxHp: a.hp, r: A.r, homeY: a.y, phase: Math.random() * 6.28, hitFlash: 0, look };
      Composite.add(this.world, body);
    });
    this._warmSprites();

    Events.on(this.engine, 'beforeUpdate', () => this._beforeUpdate());
    Events.on(this.engine, 'collisionStart', (e) => this._onCollision(e));
    Events.on(this.engine, 'afterUpdate', () => this._flushRemovals());

    // 쌓인 구조물이 자리를 잡을 때까지 데미지 없이 미리 돌린다
    for (let i = 0; i < 90; i++) this._step();
    this.damageOn = true;
    // 남은 발사만큼 새총 왼쪽에 줄을 세우고, 첫 타자가 통통 뛰어 올라탄다
    this._initLineup(loadout.shots, this.charId);
    this._layoutLineup();
    this._emitHud();
    this.running = true;
    this._last = performance.now();
    this._acc = 0;
    this._loop();
  }

  // 이번 스테이지에 쓰일 스프라이트 프레임을 미리 굽는다 (첫 등장 때 끊김 방지)
  _warmSprites() {
    const defs = [];
    for (const c of CHARACTERS) {
      const sk = this.loadout.skins[c.id];
      const look = SKIN[sk?.skinId] || SKIN[`${c.id}_normal`];
      defs.push(charSprite(look, 'idle', true), charSprite(look, 'fly', true), charSprite(look, 'happy', true));
    }
    for (const b of Composite.allBodies(this.world)) if (b.game?.kind === 'alien') defs.push(...alienDefs(b.game));
    defs.push(ROBOT_IDLE);
    warm(defs);
  }

  destroy() {
    this.stopLoop();
    this._unbind();
  }

  stopLoop() {
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    if (this.engine) { Events.off(this.engine); Composite.clear(this.world, false); Engine.clear(this.engine); }
  }

  setChar(id) {
    if (!CHAR[id]) return;
    if (this.state === 'aiming' && this.actors?.length && this.actors[0].id !== id) {
      const k = this.actors.findIndex((a, i) => i > 0 && a.id === id);
      if (k > 0) {
        // 줄에 서 있던 캐릭터와 자리 바꾸기 — 서로 통통 뛰어 교대
        [this.actors[0], this.actors[k]] = [this.actors[k], this.actors[0]];
      } else {
        // 줄에 없는 캐릭터: 새총 위에서 폴짝 뛰며 바뀐다
        const a = this.actors[0];
        a.id = id;
        if (!a.path.length) a.path = [{ fx: a.x, fy: a.y, tx: a.x, ty: a.y, h: 40, dur: 320, t0: this.time, toSling: true }];
      }
      this.pull = null;
      this.bubble = null;
      this.charId = id;
      this._layoutLineup();
    }
    this.charId = id;
    this._emitHud();
  }

  // ── 대기열: 남은 발사 = 새총 왼쪽에 줄 선 머리들 ─────────────
  _initLineup(n, first) {
    const ids = CHARACTERS.map((c) => c.id);
    const k = Math.max(0, ids.indexOf(first));
    this.actors = Array.from({ length: Math.max(0, n) }, (_, i) => ({ id: ids[(k + i) % ids.length], x: 0, y: 0, path: [], land: -1e9 }));
    const gap = this._queueGap(this.actors.length);
    this.actors.forEach((a, i) => { const p = this._slotPos(i, a.id, gap); a.x = p.x; a.y = p.y; });
  }

  _queueGap(q) { return clamp(150 / Math.max(1, q - 1), 30, 46); }

  _groundAt(x) {
    const sl = this.stage.sling, h = this.stage.hill;
    return h > 0 && Math.abs(x - sl.x) < 104 ? WORLD.groundY - h : WORLD.groundY;
  }

  _slotPos(k, id, gap) {
    const x = this.stage.sling.x - 64 - Math.min(k, QUEUE_SHOW - 1) * gap;
    return { x, y: this._groundAt(x) - this.projStats(id).r * 1.22 };
  }

  // 각자 있어야 할 자리를 정하고, 달라졌으면 통통 뛰어서 이동 (앞사람부터 차례로)
  _layoutLineup() {
    const sl = this.stage.sling;
    const loaded = this.state === 'aiming';
    const gap = this._queueGap(this.actors.length - (loaded ? 1 : 0));
    this.actors.forEach((a, i) => {
      const toSling = loaded && i === 0;
      const to = toSling ? { x: sl.x, y: sl.y } : this._slotPos(i - (loaded ? 1 : 0), a.id, gap);
      const end = a.path.length ? a.path[a.path.length - 1] : { tx: a.x, ty: a.y };
      if (Math.hypot(to.x - end.tx, to.y - end.ty) < 1) return;
      if (toSling) {
        // 통(바닥에서 한 번) → 통(새총으로 크게)
        const mx = sl.x - 30, my = this._groundAt(mx) - this.projStats(a.id).r * 1.22;
        a.path = [
          { fx: a.x, fy: a.y, tx: mx, ty: my, h: 34, dur: 300, t0: this.time },
          { tx: to.x, ty: to.y, h: 70, dur: 430, toSling: true },
        ];
      } else {
        a.path = [{ fx: a.x, fy: a.y, tx: to.x, ty: to.y, h: Math.abs(to.x - a.x) > 60 ? 60 : 24, dur: 360, t0: this.time + 120 + i * 80 }];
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
      if (h.toSling && a === this.actors[0] && this.state === 'aiming') this._say(a.id);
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
    const mods = this.loadout.mods;
    const sk = this.loadout.skins[charId] || { skinId: `${charId}_normal`, level: 1 };
    const ss = skinStats(sk.skinId, sk.level);
    const scale = 1 + mods.scale + ss.scale;
    return {
      char: c, look: SKIN[sk.skinId] || SKIN[`${charId}_normal`], grade: SKIN[sk.skinId]?.grade || 'normal',
      r: c.radius * scale, scale,
      atk: (1 + ss.atk) * (1 + mods.atk),
      critChance: Math.min(0.9, 0.05 + ss.crit + mods.crit),
      critMult: 1.5 + ss.critMult + mods.critMult,
      skillMult: 1 + ss.skill + mods.skill,
      speedMult: 1 + mods.speed,
      pierce: mods.pierce,
      skillUses: mods.skillUses,
      shockwave: mods.shockwave,
    };
  }

  // ── 루프 ─────────────────────────────────────────
  _loop() {
    if (!this.running) return;
    const now = performance.now();
    let dt = Math.min(100, now - this._last);
    this._last = now;
    this._acc += this.paused ? 0 : dt;
    while (this._acc >= BASE_DT) {
      this._tick();
      this._acc -= BASE_DT;
    }
    this._render();
    this._raf = requestAnimationFrame(() => this._loop());
  }

  _step() {
    for (let i = 0; i < SUBSTEPS; i++) Engine.update(this.engine, BASE_DT / SUBSTEPS);
  }

  _tick() {
    this.time += BASE_DT;
    this.stateTime += BASE_DT;
    if (this.state !== 'done') this._step();
    this._updateParticles();
    this._updateProjectiles();
    this._updateLineup();
    this._updateState();
  }

  _beforeUpdate() {
    const g = this.engine.gravity;
    for (const b of Composite.allBodies(this.world)) {
      const d = b.game;
      if (!d || d.kind !== 'alien' || d.type !== 'drone' || d.hp < d.maxHp * 0.5) continue;
      // 드론: 중력 상쇄 + 원래 높이로 복원 + 둥실둥실
      const target = d.homeY + Math.sin(this.time / 600 + d.phase) * 10;
      const k = 0.00004, damp = 0.0008;
      b.force.y += -b.mass * g.y * g.scale + (target - b.position.y) * k * b.mass - b.velocity.y * damp * b.mass;
    }
    // 대시 중인 로비: 공기저항 없음 + 속도 유지
    for (const p of this.projectiles) {
      if (p.dashUntil && this.time < p.dashUntil && p.body) {
        p.body.force.y -= p.body.mass * g.y * g.scale * 0.85;
      }
    }
  }

  // ── 충돌 · 데미지 ───────────────────────────────────
  _onCollision(e) {
    if (!this.damageOn) return;
    for (const pair of e.pairs) {
      const a = pair.bodyA, b = pair.bodyB;
      const va = Body.getVelocity(a), vb = Body.getVelocity(b);
      const impact = len(va.x - vb.x, va.y - vb.y);
      const pa = a.proj, pb = b.proj;
      if (pa || pb) {
        const p = pa || pb, body = pa ? a : b, other = pa ? b : a;
        this._projectileHit(pair, p, body, other, impact);
        continue;
      }
      if (impact < 1.6) continue;
      this._crushHit(a, b, impact);
      this._crushHit(b, a, impact);
    }
  }

  // 구조물/외계인끼리, 땅에 떨어질 때의 데미지
  _crushHit(target, by, impact) {
    const d = target.game;
    if (!d || target.isStatic || this.removeQueue.has(target)) return;
    const mass = by.isStatic ? target.mass : by.mass;
    let dmg = Math.max(0, impact - 1.6) * clamp(mass, 0.5, 9) * 2.4;
    if (d.kind === 'alien') dmg *= 1.6;
    if (dmg > 1) this._damage(target, dmg, { x: target.position.x, y: target.position.y });
  }

  _projectileHit(pair, p, body, other, impact) {
    const pan = panOf(body.position.x);
    if (impact > 1.5 && !p.hitAt) { p.hitAt = this.time; p.hitGround = !other.game; }
    if (other.isStatic && impact > 4) sfx('land', { vol: Math.min(1, impact / 14), pan });
    else if (other.game && impact > 2.5) {
      const d0 = other.game, v = Math.min(1, impact / 16);
      if (d0.kind === 'block') sfx(d0.mat === 'iron' || d0.mat === 'alloy' ? 'hit_metal' : 'hit_block', { vol: v, pan });
      else sfx(d0.type === 'slime' ? 'slime_hit' : d0.type === 'boss' ? 'boss_hit' : 'alien_hit', { vol: 0.5 + v / 2, pan });
    }
    if (!p.firstHit) {
      p.firstHit = true;
      if (p.stats.shockwave > 0) this._blast(body.position.x, body.position.y, 45 + 15 * (p.stats.shockwave - 1), 28 * p.stats.shockwave * p.stats.atk, 0.02, p, '#FFFFFF');
    }
    const d = other.game;
    if (!d || other.isStatic) return;
    const dashing = p.dashUntil && this.time < p.dashUntil;
    let dmg = impact * 2.6 * p.stats.atk * Math.sqrt(body.mass / 7) * (dashing ? 2.5 : 1) * (p.child ? 0.8 : 1);
    let crit = false;
    if (Math.random() < p.stats.critChance) { dmg *= p.stats.critMult; crit = true; this.stats.crits++; }
    const killed = this._damage(other, dmg, { x: (body.position.x + other.position.x) / 2, y: (body.position.y + other.position.y) / 2 }, crit, p);
    if (killed) {
      // 부서진 대상은 통과 — 관통 카드가 있으면 속도도 유지
      pair.isActive = false;
      const keep = dashing ? 0.97 : p.pierceLeft > 0 ? 1.0 : d.kind === 'alien' ? 0.85 : 0.72;
      if (!dashing && p.pierceLeft > 0) p.pierceLeft--;
      const v = Body.getVelocity(body);
      Body.setVelocity(body, { x: v.x * keep, y: v.y * keep });
    }
  }

  // 데미지 적용, 파괴되면 true
  _damage(target, dmg, at, crit = false, proj = null) {
    const d = target.game;
    if (!d || this.removeQueue.has(target) || d.hp <= 0) return false;
    d.hp -= dmg;
    d.hitFlash = 1;
    if (target.isSleeping) Sleeping.set(target, false);
    if (crit && dmg > 8) { this._text(at.x, at.y - 20, 'CRITICAL!', '#FF4A4A', 22); sfx('crit', { pan: panOf(at.x) }); }
    if (d.kind === 'alien' && d.type === 'boss' && !d.angry && d.hp > 0 && d.hp < d.maxHp * 0.5) { d.angry = true; sfx('boss_angry'); }
    if (d.hp > 0) {
      if (dmg > 6) this._puff(at.x, at.y, d.kind === 'alien' ? (d.look?.color || ALIENS[d.type].color) : MATERIALS[d.mat].fill, 3);
      return false;
    }
    this.removeQueue.add(target);
    const P = this.stage.params;
    if (d.kind === 'block') {
      const pts = Math.round(MATERIALS[d.mat].score * (1 + 0.05 * (P.stage - 1)) * (crit ? 1.5 : 1));
      this.stats.score += pts;
      this.stats.blocksBroken++;
      this._debris(target, MATERIALS[d.mat]);
      sfx(d.mat === 'iron' || d.mat === 'alloy' ? 'break_rock' : 'break_block', { pan: panOf(target.position.x) });
      this._text(target.position.x, target.position.y, `+${pts}`, '#FFFFFF', 16);
    } else {
      const pts = Math.round(ALIENS[d.type].score * Math.max(1, P.enemyHp) * (crit ? 1.5 : 1));
      this.stats.score += pts;
      this.stats.kills++;
      this.shotKills++;
      if (d.type === 'boss') { this.stats.bossKills++; this._shake = 18; }
      this._alienPop(target);
      const pan = panOf(target.position.x);
      if (d.type === 'slime') sfx('slime_pop', { pan });
      else if (d.type === 'drone') sfx('ufo_crash', { pan });
      else if (d.type === 'boss') sfx('boss_die');
      else sfx(`alien_die${1 + (this.stats.kills % 3)}`, { pan });
      this._text(target.position.x, target.position.y - 10, `+${pts}`, '#FFE45C', d.type === 'boss' ? 34 : 22);
    }
    this._emitHud();
    return true;
  }

  _flushRemovals() {
    if (!this.removeQueue.size) return;
    for (const b of this.removeQueue) Composite.remove(this.world, b);
    this.removeQueue.clear();
    // 남은 바디를 깨워 무너지게 한다
    for (const b of Composite.allBodies(this.world)) if (b.isSleeping) Sleeping.set(b, false);
  }

  // 광역 폭발: 반경 R, 중심 데미지 dmg, 밀어내기 force
  _blast(x, y, R, dmg, force, proj, color = '#FFB000') {
    for (const b of Composite.allBodies(this.world)) {
      if (b.isStatic || b.proj || !b.game) continue;
      const dx = b.position.x - x, dy = b.position.y - y;
      const dist = len(dx, dy);
      if (dist > R) continue;
      const f = 1 - dist / R;
      if (b.isSleeping) Sleeping.set(b, false);
      const n = dist || 1;
      Body.applyForce(b, b.position, { x: (dx / n) * force * b.mass * f, y: (dy / n) * force * b.mass * f - 0.004 * b.mass * f });
      this._damage(b, dmg * (0.35 + 0.65 * f), { x: b.position.x, y: b.position.y }, false, proj);
    }
    this.particles.push({ type: 'ring', x, y, r: 10, maxR: R, life: 30, max: 30, color });
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 6;
      this.particles.push({ type: 'circle', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, size: 4 + Math.random() * 6, life: 30, max: 30, color: i % 2 ? color : '#FFFFFF', g: 0.05 });
    }
    this._shake = Math.max(this._shake || 0, Math.min(14, R / 12));
  }

  // ── 발사 · 스킬 ─────────────────────────────────────
  _launch(pullX, pullY) {
    const st = this.projStats(this.charId);
    const f = clamp(len(pullX, pullY) / MAX_PULL, 0, 1);
    const speed = LAUNCH_SPEED * f * st.speedMult;
    const ang = Math.atan2(-pullY, -pullX);
    const x = this.stage.sling.x, y = this.stage.sling.y;
    const body = this._makeProjectile(x, y, st, { x: Math.cos(ang) * speed, y: Math.sin(ang) * speed });
    this.shotsLeft--;
    this.actors?.shift();
    this.bubble = null;
    this.shotKills = 0;
    sfx('launch', { vol: 0.6 + 0.4 * f }); sfx('whoosh', { vol: f });
    this.state = 'flying';
    this.stateTime = 0;
    this._emitHud();
    return body;
  }

  _makeProjectile(x, y, st, vel, child = false) {
    const c = st.char;
    const r = child ? st.r * 0.7 : st.r;
    const body = Bodies.circle(x, y, r, {
      label: 'proj', density: 0.004 * c.mass, friction: 0.5, restitution: 0.35, frictionAir: c.air,
    });
    body.sleepThreshold = Infinity;
    const p = {
      body, stats: st, r, look: st.look, charId: c.id, child,
      skillLeft: child ? 0 : st.skillUses, pierceLeft: st.pierce, born: this.time, slowTime: 0, trail: [],
      autoAt: this.time + AUTO_MIN_AGE, hitAt: 0, hitGround: false,
      dir: vel.x < -0.5 ? -1 : 1, // 쏜 방향 — 튕겨 나와도 얼굴은 그대로
    };
    body.proj = p;
    Composite.add(this.world, body);
    Body.setVelocity(body, vel);
    this.projectiles.push(p);
    return p;
  }

  // 스킬 발동 — 조건을 만족하면 _autoSkill 이 자동으로 부른다 (탭 / Space 로 미리 쓸 수도 있음)
  // aim: {x, y} 돌격 목표 (엄마)
  useSkill(p = null, aim = null) {
    if (this.state !== 'flying') return;
    p = p || this.projectiles.find((q) => !q.child && q.body && q.skillLeft > 0 && !q.dead);
    if (!p || !p.body || p.dead || p.skillLeft <= 0) return;
    p.skillLeft--;
    p.autoAt = this.time + AUTO_COOLDOWN;
    sfx(`skill_${p.charId}`, { pan: panOf(p.body.position.x) });
    const st = p.stats, mods = this.loadout.mods;
    const body = p.body;
    const v = Body.getVelocity(body);
    const sp = len(v.x, v.y) || 1;
    const pos = body.position;
    switch (p.charId) {
      case 'lobi': { // 돌진/관통
        const s = clamp(Math.max(sp, 16) * 1.8 * (1 + (st.skillMult - 1) * 0.3), 0, MAX_SPEED);
        Body.setVelocity(body, { x: (v.x / sp) * s, y: (v.y / sp) * s });
        p.dashUntil = this.time + 1200 * (1 + mods.lobiDash);
        this._text(pos.x, pos.y - 30, '돌진!', '#5BB8F5', 22);
        break;
      }
      case 'coco': { // 분열 — 아래쪽 앞으로 부채꼴
        const n = 3 + mods.cocoSplit;
        // 진행 방향을 기준으로 하되, 최소 30° 아래를 향해 펼쳐져 떨어지게
        const base = clamp(Math.atan2(v.y, Math.abs(v.x)), (30 * Math.PI) / 180, (70 * Math.PI) / 180);
        const fan = Math.min((52 * Math.PI) / 180, ((n - 1) * 22 * Math.PI) / 180); // 부채꼴 전체 각
        const s = Math.max(sp, 12) * (1 + (st.skillMult - 1) * 0.2);
        for (let i = 0; i < n; i++) {
          const a = base + (n === 1 ? 0 : (i / (n - 1) - 0.5) * fan);
          const k = 1 - Math.abs(i / Math.max(1, n - 1) - 0.5) * 0.12; // 가운데가 살짝 빠름
          this._makeProjectile(pos.x, pos.y, st, { x: Math.cos(a) * s * k * Math.sign(v.x || 1), y: Math.sin(a) * s * k }, true);
        }
        p.dead = true;
        this.removeQueue.add(body);
        p.body = null;
        this._puff(pos.x, pos.y, '#FFE4EC', 8);
        this._text(pos.x, pos.y - 30, '분열!', '#FF8FB1', 22);
        break;
      }
      case 'papa': { // 폭발
        const R = 130 * (1 + mods.papaBlast) * (1 + (st.skillMult - 1) * 0.3);
        this._blast(pos.x, pos.y, R, 140 * st.atk * st.skillMult, 0.06, p, '#FF9A3D');
        Body.setVelocity(body, { x: v.x * 0.3, y: v.y * 0.3 - 3 });
        this._text(pos.x, pos.y - 40, '쿵!', '#FF7A2E', 30);
        break;
      }
      case 'mama': { // 부스터 돌격 — 포인터 방향
        let dx = v.x, dy = v.y;
        if (aim) { dx = aim.x - pos.x; dy = aim.y - pos.y; }
        const d = len(dx, dy) || 1;
        const s = clamp(Math.max(sp, 18) * 2.2 * (1 + mods.mamaBoost) * (1 + (st.skillMult - 1) * 0.2), 0, MAX_SPEED);
        Body.setVelocity(body, { x: (dx / d) * s, y: (dy / d) * s });
        if (Math.abs(dx / d) > 0.2) p.dir = dx < 0 ? -1 : 1; // 부스터로 방향을 틀면 그쪽을 본다
        p.dashUntil = this.time + 500;
        this._text(pos.x, pos.y - 30, '부스터!', '#FFC34A', 22);
        break;
      }
    }
    this.pointer.fresh = false;
    this._emitHud();
  }

  // ── 자동 스킬 ─────────────────────────────────────
  // 로비: 앞길에 목표가 들어오면 돌진 · 코코: 꼭대기를 지나 적당한 높이로 내려오면 부채꼴 분열
  // 아빠: 처음 부딪히는 순간 쿵 · 엄마: 떨어지기 시작하면(또는 외계인 근처) 가장 가까운 외계인에게 부스터
  _autoSkill(p) {
    if (this.state !== 'flying' || p.child || p.dead || !p.body || p.skillLeft <= 0 || this.time < p.autoAt) return;
    const b = p.body, pos = b.position, v = Body.getVelocity(b), sp = len(v.x, v.y);
    const alt = this._groundAt(pos.x) - pos.y; // 땅에서 높이
    const targets = Composite.allBodies(this.world).filter((o) => o.game && !this.removeQueue.has(o) && (o.game.kind === 'alien' || o.game.kind === 'block'));
    const aliens = targets.filter((o) => o.game.kind === 'alien');
    const nearest = (list) => {
      let best = null, bd = Infinity;
      for (const o of list) { const d = len(o.position.x - pos.x, o.position.y - pos.y); if (d < bd) { bd = d; best = o; } }
      return best && { body: best, d: bd };
    };
    switch (p.charId) {
      case 'lobi': { // 진행 방향 앞 AUTO_LOBI_RANGE 안에 목표가 있으면
        if (sp < 4) return;
        const ux = v.x / sp, uy = v.y / sp;
        const hit = targets.some((o) => {
          const dx = o.position.x - pos.x, dy = o.position.y - pos.y;
          const along = dx * ux + dy * uy, perp = Math.abs(dx * uy - dy * ux);
          const size = o.game.kind === 'alien' ? o.game.r : Math.max(o.game.w, o.game.h) / 2;
          return along > 0 && along < AUTO_LOBI_RANGE && perp < p.r + size + 10;
        });
        if (hit) this.useSkill(p);
        break;
      }
      case 'coco': { // 내려오기 시작 + 적당한 높이 / 또는 낮게 날아 목표 바로 앞
        const falling = v.y > 0.8;
        const near = nearest(targets);
        if ((falling && alt < AUTO_COCO_ALT && alt > 40) || (near && near.d < AUTO_COCO_NEAR && alt > 30)) this.useSkill(p);
        break;
      }
      case 'papa': { // 첫 충돌 — 땅에 떨어졌으면 폭발 반경 안에 목표가 있을 때만
        if (!p.hitAt) return;
        const near = nearest(targets);
        const R = 130 * (1 + this.loadout.mods.papaBlast);
        if (!p.hitGround || (near && near.d < R * 0.9)) this.useSkill(p);
        else p.hitAt = 0; // 다음 충돌을 기다린다
        break;
      }
      case 'mama': { // 꼭대기를 지나 떨어지기 시작하거나 외계인이 가까우면, 가장 가까운 외계인에게
        const ahead = aliens.filter((o) => o.position.x > pos.x - 40);
        const t = nearest(ahead.length ? ahead : aliens);
        if (!t) return;
        if (v.y > 0.6 || t.d < AUTO_MAMA_NEAR) this.useSkill(p, { x: t.body.position.x, y: t.body.position.y });
        break;
      }
    }
  }

  _updateProjectiles() {
    for (const p of [...this.projectiles]) if (p.body && !p.dead) this._autoSkill(p);
    for (const p of this.projectiles) {
      if (!p.body || p.dead) continue;
      const b = p.body;
      const v = Body.getVelocity(b);
      const sp = len(v.x, v.y);
      if (sp > MAX_SPEED) Body.setVelocity(b, { x: (v.x / sp) * MAX_SPEED, y: (v.y / sp) * MAX_SPEED });
      if (p.look.trail || (p.dashUntil && this.time < p.dashUntil)) {
        p.trail.push({ x: b.position.x, y: b.position.y });
        if (p.trail.length > 16) p.trail.shift();
      }
      p.slowTime = sp < 0.7 ? p.slowTime + BASE_DT : 0;
      const out = b.position.x > WORLD.w + 200 || b.position.x < -200 || b.position.y > WORLD.h + 200;
      if (out || p.slowTime > 1200 || this.time - p.born > 9000) {
        p.dead = true;
        if (out) { Composite.remove(this.world, b); p.body = null; }
      }
    }
    // 밖으로 밀려난 외계인은 처치로 친다
    for (const b of Composite.allBodies(this.world)) {
      const d = b.game;
      if (d && d.kind === 'alien' && !this.removeQueue.has(b) && (b.position.y > WORLD.h + 100 || b.position.x > WORLD.w + 150 || b.position.x < -150)) {
        this._damage(b, 1e9, { x: clamp(b.position.x, 0, WORLD.w), y: clamp(b.position.y, 0, WORLD.h) });
      }
      if (d) d.hitFlash = Math.max(0, (d.hitFlash || 0) - 0.08);
    }
  }

  aliensLeft() {
    return Composite.allBodies(this.world).filter((b) => b.game && b.game.kind === 'alien' && !this.removeQueue.has(b)).length;
  }

  _updateState() {
    if (this.state === 'flying') {
      if (this.aliensLeft() === 0) { this._enter('clearing'); return; }
      if (this.projectiles.every((p) => p.dead)) this._enter('settling');
    } else if (this.state === 'settling') {
      if (this.aliensLeft() === 0) { this._enter('clearing'); return; }
      const moving = Composite.allBodies(this.world).some((b) => !b.isStatic && !b.isSleeping && b.game && b.speed > 0.35 && !(b.game.type === 'drone'));
      if ((!moving && this.stateTime > 700) || this.stateTime > 3500) {
        this.stats.bestMultiKill = Math.max(this.stats.bestMultiKill, this.shotKills);
        if (this.shotsLeft > 0) {
          // 다음 발 준비: 멈춘 공룡볼은 치운다
          for (const p of this.projectiles) if (p.body) { Composite.remove(this.world, p.body); p.body = null; }
          this.projectiles = [];
          if (this.actors?.[0]) this.charId = this.actors[0].id;
          this._enter('aiming');
          this._layoutLineup();
        } else this._finish(false);
      }
    } else if (this.state === 'clearing') {
      if (this.stateTime > 1400) {
        this.stats.bestMultiKill = Math.max(this.stats.bestMultiKill, this.shotKills);
        this.stats.lastShotClear = this.shotsLeft === 0;
        this._finish(true);
      }
    }
  }

  _enter(s) {
    this.state = s;
    this.stateTime = 0;
    this._emitHud();
  }

  _finish(cleared) {
    this._cleared = cleared;
    this.state = 'done';
    this._emitHud();
    this.hooks.onStageEnd?.({ cleared, shotsLeft: this.shotsLeft, ...this.stats });
  }

  _emitHud() {
    const p = this.projectiles?.find((q) => !q.child && q.body && !q.dead);
    this.hooks.onHud?.({
      state: this.state, shotsLeft: this.shotsLeft, aliensLeft: this.world ? this.aliensLeft() : 0,
      score: this.stats?.score || 0, kills: this.stats?.kills || 0, charId: this.charId,
      skillReady: this.state === 'flying' && !!p && p.skillLeft > 0, skillChar: p?.charId,
    });
  }

  // ── 입력 ─────────────────────────────────────────
  _bind() {
    this._h = {
      down: (e) => this._pointerDown(e), move: (e) => this._pointerMove(e), up: (e) => this._pointerUp(e),
      key: (e) => { if (e.code === 'Space') { e.preventDefault(); this.useSkill(); } },
      resize: () => this.resize(),
    };
    this.canvas.addEventListener('pointerdown', this._h.down);
    window.addEventListener('pointermove', this._h.move);
    window.addEventListener('pointerup', this._h.up);
    window.addEventListener('keydown', this._h.key);
    window.addEventListener('resize', this._h.resize);
  }

  _unbind() {
    this.canvas.removeEventListener('pointerdown', this._h.down);
    window.removeEventListener('pointermove', this._h.move);
    window.removeEventListener('pointerup', this._h.up);
    window.removeEventListener('keydown', this._h.key);
    window.removeEventListener('resize', this._h.resize);
  }

  _toWorld(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.view.ox) / this.view.s, y: (e.clientY - r.top - this.view.oy) / this.view.s };
  }

  _pointerDown(e) {
    const w = this._toWorld(e);
    this.pointer = { ...w, down: true, fresh: true };
    if (this.state === 'aiming' && w.x < WORLD.w * 0.5) {
      if (this.loading()) return; // 아직 올라타는 중
      if (this.bubble) this.bubble.dur = Math.min(this.bubble.dur, this.time - this.bubble.t0);
      this.pull = { x: 0, y: 0 };
      this._dragStart = w;
      sfx('pull');
      this.canvas.setPointerCapture?.(e.pointerId);
      this._pointerMove(e);
    } else if (this.state === 'flying') {
      this.useSkill();
    }
  }

  _pointerMove(e) {
    const w = this._toWorld(e);
    this.pointer.x = w.x; this.pointer.y = w.y;
    if (!this.pull || this.state !== 'aiming') return;
    // 새총 위치 기준으로 당김 (어디서 눌러도 상대 이동량으로 당김)
    let dx = w.x - this._dragStart.x, dy = w.y - this._dragStart.y;
    const l = len(dx, dy);
    if (l > MAX_PULL) { dx = (dx / l) * MAX_PULL; dy = (dy / l) * MAX_PULL; }
    this.pull = { x: dx, y: dy };
  }

  _pointerUp() {
    this.pointer.down = false;
    if (!this.pull || this.state !== 'aiming') { this.pull = null; return; }
    const { x, y } = this.pull;
    this.pull = null;
    if (len(x, y) > 18) this._launch(x, y);
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = this.canvas.getBoundingClientRect();
    const cw = Math.max(1, rect.width), ch = Math.max(1, rect.height);
    this.canvas.width = Math.round(cw * dpr);
    this.canvas.height = Math.round(ch * dpr);
    const s = Math.min(cw / WORLD.w, ch / WORLD.h);
    this.view = { s, ox: (cw - WORLD.w * s) / 2, oy: ch - WORLD.h * s, dpr, cw, ch };
  }

  // ── 파티클 ───────────────────────────────────────
  _text(x, y, text, color, size = 18) { this.particles.push({ type: 'text', x, y, vy: -0.8, text, color, size, life: 60, max: 60 }); }
  _puff(x, y, color, n = 4) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 0.5 + Math.random() * 2;
      this.particles.push({ type: 'circle', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.5, size: 3 + Math.random() * 4, life: 24, max: 24, color, g: 0.02 });
    }
  }
  _debris(body, m) {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 4;
      this.particles.push({ type: 'rect', x: body.position.x + (Math.random() - 0.5) * 20, y: body.position.y + (Math.random() - 0.5) * 20, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, w: 6 + Math.random() * 10, h: 4 + Math.random() * 6, life: 50, max: 50, color: i % 2 ? m.fill : m.edge, g: 0.25 });
    }
  }
  _alienPop(body) {
    const A = ALIENS[body.game.type], d = body.game, color = d.look?.color || A.color;
    const fx = deathFx(d);
    if (fx) this.particles.push({ type: 'sprite', def: fx.def, x: body.position.x, y: body.position.y + (fx.dy || 0), w: d.r * fx.w, life: fx.life, max: fx.life });
    for (let i = 0; i < (fx ? 6 : 12); i++) {
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 5;
      this.particles.push({ type: 'circle', x: body.position.x, y: body.position.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, size: 4 + Math.random() * 6, life: 40, max: 40, color: i % 3 ? color : '#FFFFFF', g: 0.15 });
    }
    this.particles.push({ type: 'ring', x: body.position.x, y: body.position.y, r: 6, maxR: A.r * 2.4, life: 22, max: 22, color });
  }
  _updateParticles() {
    for (const p of this.particles) {
      p.life--;
      if (p.type === 'ring') { p.r += (p.maxR - p.r) * 0.2; continue; }
      p.x += p.vx || 0; p.y += p.vy || 0;
      if (p.g) p.vy += p.g;
      if (p.vr) p.rot += p.vr;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this._shake) this._shake *= 0.88;
    if (this._shake < 0.3) this._shake = 0;
  }

  // ── 렌더링 ───────────────────────────────────────
  _render() {
    const ctx = this.ctx, V = this.view;
    if (!this.stage) return;
    ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    drawSky(ctx, V, this.chapter);
    const sx = this._shake ? (Math.random() - 0.5) * this._shake : 0;
    const sy = this._shake ? (Math.random() - 0.5) * this._shake : 0;
    ctx.setTransform(V.dpr * V.s, 0, 0, V.dpr * V.s, V.dpr * (V.ox + sx), V.dpr * (V.oy + sy));
    drawBackdrop(ctx, V, this.chapter, this.deco, this.stage, this.time);

    const bodies = Composite.allBodies(this.world);
    // 플랫폼 · 지면
    for (const b of bodies) if (b.label === 'platform') drawPlatform(ctx, b, this.time);
    drawGround(ctx, this.chapter, this.stage);

    // 새총 (뒤쪽 고무줄)
    const sl = this.stage.sling;
    const loaded = this.state === 'aiming';
    const lp = loaded ? { x: sl.x + (this.pull?.x || 0), y: sl.y + (this.pull?.y || 0) } : null;
    drawSlingBack(ctx, sl, this.stage, lp);
    drawMascot(ctx, sl, this.time, this.state === 'clearing');
    this._drawQueue(ctx);

    for (const b of bodies) if (b.game?.kind === 'block') drawBlock(ctx, b);
    for (const b of bodies) if (b.game?.kind === 'alien') drawAlien(ctx, b, this.time);

    // 궤적 미리보기
    if (loaded && this.pull && len(this.pull.x, this.pull.y) > 18) this._drawTrajectory(ctx);

    // 투사체
    for (const p of this.projectiles) {
      if (p.trail.length > 1) drawTrail(ctx, p);
      if (p.body) drawDino(ctx, p.body.position.x, p.body.position.y, p.r, p.body.angle, p.look, { head: true, dir: p.dir, grade: p.stats.grade, time: this.time, dash: p.dashUntil && this.time < p.dashUntil, vel: Body.getVelocity(p.body), phase: p.born / 1000 });
    }
    let bubbleAt = null;
    if (loaded) {
      const a = this.actors?.[0];
      const st = this.projStats(a ? a.id : this.charId);
      const hop = a && a.path.length;
      const at = hop ? { x: a.x, y: a.y } : lp;
      const sq = a ? squash(this.time, a.land, hop) : null;
      // 새총을 오른쪽으로 당기면(= 왼쪽으로 쏨) 얼굴도 왼쪽을 본다
      const aimDir = !hop && this.pull && this.pull.x > 4 ? -1 : 1;
      if (!hop || a.path[0].t0 <= this.time) drawDino(ctx, at.x, at.y, st.r, 0, st.look, { head: true, dir: aimDir, grade: st.grade, time: this.time, pose: 'idle', ...sq });
      bubbleAt = { x: at.x + st.r * 0.2, y: at.y - st.r * 1.25 };
    }
    drawSlingFront(ctx, sl, lp);

    drawParticles(ctx, this.particles);
    if (this.bubble && bubbleAt && !drawBubble(ctx, this.bubble, bubbleAt.x, bubbleAt.y, this.time, this.view.s)) this.bubble = null;
  }

  // 줄 선 머리들: 제자리에서 가끔 통통, 클리어하면 신나서 폴짝폴짝
  _drawQueue(ctx) {
    if (!this.actors) return;
    const from = this.state === 'aiming' ? 1 : 0;
    const party = this.state === 'clearing' || (this.state === 'done' && this._cleared);
    const shown = [];
    for (let i = from; i < this.actors.length; i++) {
      const k = i - from;
      if (k >= QUEUE_SHOW) break;
      shown.push([i, k]);
    }
    for (let j = shown.length - 1; j >= 0; j--) {
      const [i, k] = shown[j];
      const a = this.actors[i];
      const st = this.projStats(a.id);
      const hop = a.path.length > 0 && a.path[0].t0 <= this.time;
      let bob = 0;
      if (!hop) {
        const P = party ? 520 : 1600, H = party ? 26 : 10, len = party ? 360 : 260;
        const local = (this.time + k * 410) % P;
        if (local < len) bob = -H * Math.sin((Math.PI * local) / len);
      }
      const sq = squash(this.time, a.land, hop);
      // 그림자
      const gy = this._groundAt(a.x);
      ctx.fillStyle = 'rgba(0, 0, 0, .18)';
      ctx.beginPath(); ctx.ellipse(a.x, gy - 2, st.r * (0.95 + bob / 60), st.r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      drawDino(ctx, a.x, a.y + bob, st.r, 0, st.look, { head: true, grade: st.grade, time: this.time, phase: k * 0.31, pose: party ? 'happy' : 'idle', ...sq });
    }
    const extra = this.actors.length - from - QUEUE_SHOW;
    if (extra > 0) {
      const [i] = shown[shown.length - 1];
      const a = this.actors[i];
      ctx.font = '900 20px "Noto Sans KR", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 5; ctx.strokeStyle = '#2E211C'; ctx.fillStyle = '#fff';
      ctx.strokeText(`+${extra}`, a.x - 30, a.y - 30); ctx.fillText(`+${extra}`, a.x - 30, a.y - 30);
    }
  }

  _drawTrajectory(ctx) {
    const st = this.projStats(this.charId);
    const f = clamp(len(this.pull.x, this.pull.y) / MAX_PULL, 0, 1);
    const speed = LAUNCH_SPEED * f * st.speedMult;
    const ang = Math.atan2(-this.pull.y, -this.pull.x);
    let x = this.stage.sling.x, y = this.stage.sling.y, vx = Math.cos(ang) * speed, vy = Math.sin(ang) * speed;
    const air = 1 - st.char.air;
    ctx.save();
    for (let i = 1; i <= 60; i++) {
      vy += GRAVITY_STEP; vx *= air; vy *= air;
      x += vx; y += vy;
      if (y > WORLD.groundY || x > WORLD.w) break;
      if (i % 3 === 0) {
        ctx.globalAlpha = Math.max(0.15, 1 - i / 60);
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.arc(x, y, 4.5 - i / 30, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
}

// ═══════════════ 그리기 함수 ═══════════════

function makeDeco(stage) {
  const r = mulberry32(hash32('deco', stage.seed, stage.params.chapter));
  return {
    clouds: Array.from({ length: 6 }, () => ({ x: r.range(0, 1600), y: r.range(60, 300), s: r.range(0.6, 1.4), v: r.range(0.05, 0.15) })),
    stars: Array.from({ length: 90 }, () => ({ x: r(), y: r() * 0.8, s: r.range(0.5, 2), t: r.range(0, 6) })),
    hills: Array.from({ length: 7 }, (_, i) => ({ x: i * 280 + r.range(-60, 60), h: r.range(80, 200), w: r.range(240, 380) })),
    ships: Array.from({ length: 3 }, () => ({ x: r.range(500, 1500), y: r.range(70, 220), s: r.range(0.4, 0.9), v: r.range(-0.15, 0.15) })),
    planet: { x: r.range(1000, 1450), y: r.range(90, 200), r: r.range(40, 80), hue: r.int(0, 360) },
  };
}

// ── 키글 리소스 헬퍼 ──
const panOf = (x) => Math.max(-0.7, Math.min(0.7, (x / WORLD.w) * 1.4 - 0.7));
const ROBOT_IDLE = { rig: 'police_robot', anim: 'game01_star/idle', frames: 8, res: 150 };
const ROBOT_HAPPY = { rig: 'police_robot', anim: 'game05_rocket/happy', frames: 10, res: 150 };
const UFO_DECO = [0, 1, 2].map((i) => ({ rig: 'ufo', skins: [`ufo_${i}`], anim: 'idle', frames: 8, res: 90 }));
const METEOR_DECO = [0, 1, 2].map((i) => ({ rig: 'meteor', skins: [`meteor_${i}`], anim: 'idle', frames: 8, res: 90 }));

function alienDef(g, anim) {
  const L = ALIEN_LOOKS[g.type];
  return { rig: g.look.rig, skins: g.look.skins, anim: anim || L.idle, frames: 8, res: g.type === 'boss' ? 300 : 170 };
}
function alienDefs(g) {
  const L = ALIEN_LOOKS[g.type];
  return [alienDef(g), L.hit && alienDef(g, L.hit), L.angry && alienDef(g, L.angry)].filter(Boolean);
}
// 처치 연출: 슬라임은 팡(color_slime_pop), UFO 는 추락(crush)
function deathFx(g) {
  if (g.type === 'slime') return { def: { rig: 'slime_pop', anim: 'idle', frames: 10, res: 220 }, w: 5.2, life: 48, dy: 0 };
  if (g.type === 'drone' && g.look.rig === 'ufo') return { def: { rig: 'ufo', skins: g.look.skins, anim: 'crush', frames: 8, res: 170 }, w: 3.6, life: 40 };
  return null;
}

const BG = {};
function bgImage(name) {
  if (!name) return null;
  let im = BG[name];
  if (!im) {
    im = BG[name] = new Image();
    im.src = new URL(`../../assets/kigle/bg/${name}.jpg`, import.meta.url).href;
  }
  return im.complete && im.naturalWidth ? im : null;
}
export function preloadBackgrounds(names) { names.forEach(bgImage); }

function drawSky(ctx, V, ch) {
  if (ch.bg && bgImage(ch.bg)) { ctx.fillStyle = ch.skyTop; ctx.fillRect(0, 0, V.cw, V.ch); return; } // 배경 위 빈 곳은 배경 맨 윗색으로
  const g = ctx.createLinearGradient(0, 0, 0, V.ch);
  g.addColorStop(0, ch.skyTop || ch.sky[0]);
  g.addColorStop(1, ch.sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, V.cw, V.ch);
}

function drawBackdrop(ctx, V, ch, deco, stage, t) {
  const im = bgImage(ch.bg);
  if (im) {
    // 보이는 월드 폭을 덮도록 확대, 아래쪽을 지면 바로 아래에 맞춘다
    const x0 = -V.ox / V.s, x1 = (V.cw - V.ox) / V.s;
    const vw = Math.max(WORLD.w, x1 - x0);
    const k = vw / im.naturalWidth;
    const h = im.naturalHeight * k;
    ctx.drawImage(im, (x0 + x1) / 2 - vw / 2, WORLD.groundY + 30 - h, vw, h);
    // 하늘 장식: 지나가는 UFO (지상 챕터) / 운석 (우주 챕터)
    const pool = ch.deck ? METEOR_DECO : UFO_DECO;
    deco.ships.forEach((sh, i) => {
      const x = ((sh.x + t * 0.012 * (sh.v > 0 ? 1 : -1) * (0.6 + Math.abs(sh.v) * 4)) % 1900 + 1900) % 1900 - 150;
      const y = sh.y + Math.sin(t / 900 + sh.x) * 8;
      drawSprite(ctx, pool[i % pool.length], x, y, { w: 70 * sh.s + 30, t, phase: i * 0.3, alpha: 0.85 });
    });
    return;
  }
  legacyBackdrop(ctx, ch, deco, stage, t);
}

function legacyBackdrop(ctx, ch, deco, stage, t) {
  const c = stage.params.chapter;
  const dark = /^#[0-3]/.test(ch.sky[0]);
  if (dark) {
    for (const s of deco.stars) {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t / 500 + s.t);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(s.x * WORLD.w, s.y * WORLD.h, s.s, s.s);
    }
    ctx.globalAlpha = 1;
    const p = deco.planet;
    const pg = ctx.createRadialGradient(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.1, p.x, p.y, p.r);
    pg.addColorStop(0, `hsl(${p.hue},70%,70%)`); pg.addColorStop(1, `hsl(${p.hue},60%,35%)`);
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = c === 3 ? 'rgba(255,240,200,.9)' : 'rgba(255,255,255,.7)';
    ctx.beginPath(); ctx.arc(1380, 120, c === 3 ? 60 : 44, 0, Math.PI * 2); ctx.fill();
    for (const cl of deco.clouds) {
      const x = ((cl.x + t * cl.v * 0.06) % 1800) - 100;
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.beginPath();
      ctx.ellipse(x, cl.y, 50 * cl.s, 20 * cl.s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 30 * cl.s, cl.y - 12 * cl.s, 34 * cl.s, 22 * cl.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = ch.groundDark;
  ctx.globalAlpha = 0.35;
  for (const h of deco.hills) { ctx.beginPath(); ctx.ellipse(h.x, WORLD.groundY, h.w / 2, h.h, 0, Math.PI, 0); ctx.fill(); }
  ctx.globalAlpha = 1;
}

// 새총 옆을 지키는 우주 경찰 로봇 (꼬마 우주 경찰)
function drawMascot(ctx, sl, t, happy) {
  const y = sl.y - 78 + Math.sin(t / 650) * 6;
  drawSprite(ctx, happy ? ROBOT_HAPPY : ROBOT_IDLE, sl.x - 110, y, { h: 74, t });
}

function drawGround(ctx, ch, stage) {
  const y = WORLD.groundY;
  ctx.fillStyle = ch.groundDark;
  ctx.fillRect(-2000, y, 6000, 800);
  ctx.fillStyle = ch.ground;
  ctx.fillRect(-2000, y, 6000, 14);
  if (ch.deck) {
    // 금속 갑판 이음새 + 유도등
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    for (let x = -400; x < 2000; x += 120) ctx.fillRect(x, y + 14, 4, 80);
    ctx.fillStyle = 'rgba(127,227,255,.85)';
    for (let x = -340; x < 2000; x += 120) ctx.fillRect(x, y + 4, 26, 4);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.fillRect(-2000, y, 6000, 4);
  }
  if (stage.hill > 0) {
    ctx.fillStyle = ch.ground;
    roundRect(ctx, stage.sling.x - 110, y - stage.hill, 220, stage.hill + 14, 12);
    ctx.fill();
  }
}

function drawPlatform(ctx, b) {
  const w = b.bounds.max.x - b.bounds.min.x, h = b.bounds.max.y - b.bounds.min.y;
  ctx.fillStyle = '#5E4B9A';
  roundRect(ctx, b.position.x - w / 2, b.position.y - h / 2, w, h, 6); ctx.fill();
  ctx.fillStyle = 'rgba(183,156,255,.8)';
  ctx.fillRect(b.position.x - w / 2 + 6, b.position.y - 2, w - 12, 3);
  // 부유 엔진 불꽃
  ctx.fillStyle = 'rgba(127,227,255,.6)';
  for (const dx of [-w / 3, w / 3]) {
    ctx.beginPath(); ctx.moveTo(b.position.x + dx - 8, b.position.y + h / 2); ctx.lineTo(b.position.x + dx + 8, b.position.y + h / 2); ctx.lineTo(b.position.x + dx, b.position.y + h / 2 + 14 + Math.random() * 6); ctx.fill();
  }
}

function drawSlingBack(ctx, sl, stage, lp) {
  const baseY = WORLD.groundY - stage.hill;
  ctx.strokeStyle = '#6E3B2C'; ctx.lineCap = 'round';
  ctx.lineWidth = 14;
  ctx.beginPath(); ctx.moveTo(sl.x, baseY); ctx.lineTo(sl.x, sl.y + 40); ctx.stroke();
  ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(sl.x, sl.y + 42); ctx.lineTo(sl.x + 20, sl.y - 8); ctx.stroke();
  if (lp) {
    ctx.strokeStyle = '#4A2C22'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(sl.x + 20, sl.y - 6); ctx.lineTo(lp.x, lp.y); ctx.stroke();
  }
}

function drawSlingFront(ctx, sl, lp) {
  ctx.strokeStyle = '#9C5843'; ctx.lineCap = 'round'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(sl.x, sl.y + 42); ctx.lineTo(sl.x - 20, sl.y - 8); ctx.stroke();
  if (lp) {
    ctx.strokeStyle = '#4A2C22'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(sl.x - 20, sl.y - 6); ctx.lineTo(lp.x, lp.y); ctx.stroke();
  }
}

function drawBlock(ctx, b) {
  const d = b.game, m = MATERIALS[d.mat];
  ctx.save();
  ctx.translate(b.position.x, b.position.y);
  ctx.rotate(b.angle);
  const w = d.w, h = d.h;
  ctx.globalAlpha = m.alpha || 1;
  ctx.fillStyle = m.fill;
  roundRect(ctx, -w / 2, -h / 2, w, h, 3); ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = m.edge; ctx.stroke();
  ctx.globalAlpha = 1;
  if (d.mat === 'wood') {
    ctx.strokeStyle = 'rgba(110,59,44,.35)'; ctx.lineWidth = 1.5;
    const long = w > h;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      if (long) { ctx.moveTo(-w / 2 + 4, -h / 2 + (h * i) / 3); ctx.lineTo(w / 2 - 4, -h / 2 + (h * i) / 3); }
      else { ctx.moveTo(-w / 2 + (w * i) / 3, -h / 2 + 4); ctx.lineTo(-w / 2 + (w * i) / 3, h / 2 - 4); }
      ctx.stroke();
    }
  } else if (d.mat === 'ice') {
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-w / 2 + 4, -h / 2 + 6); ctx.lineTo(-w / 2 + Math.min(w, h) * 0.5, -h / 2 + 4); ctx.stroke();
  } else if (d.mat === 'iron') {
    ctx.fillStyle = '#5E6A75';
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.beginPath(); ctx.arc(x * (w / 2 - 5), y * (h / 2 - 5), 2, 0, Math.PI * 2); ctx.fill(); }
  } else if (d.mat === 'alloy') {
    ctx.strokeStyle = m.glow; ctx.lineWidth = 2; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(performance.now() / 300 + d.seed);
    ctx.beginPath();
    if (w > h) { ctx.moveTo(-w / 2 + 6, 0); ctx.lineTo(w / 2 - 6, 0); } else { ctx.moveTo(0, -h / 2 + 6); ctx.lineTo(0, h / 2 - 6); }
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  // 금 (체력 비율)
  const ratio = d.hp / d.maxHp;
  if (ratio < 0.7) {
    const r = mulberry32(d.seed);
    ctx.strokeStyle = 'rgba(30,20,15,.55)'; ctx.lineWidth = 1.5;
    const n = ratio < 0.35 ? 3 : 1;
    for (let i = 0; i < n; i++) {
      let x = r.range(-w / 2, w / 2), y = r.range(-h / 2, h / 2);
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 3; k++) { x += r.range(-10, 10); y += r.range(-10, 10); ctx.lineTo(clamp(x, -w / 2, w / 2), clamp(y, -h / 2, h / 2)); }
      ctx.stroke();
    }
  }
  if (d.hitFlash > 0) { ctx.globalAlpha = d.hitFlash * 0.5; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.globalAlpha = 1; }
  ctx.restore();
}

function drawAlien(ctx, b, t) {
  const d = b.game, A = ALIENS[d.type], r = A.r;
  const x = b.position.x, y = b.position.y;
  if (d.look && drawAlienSprite(ctx, b, t)) { drawHpBar(ctx, d, x, y, r); return; }
  ctx.save();
  ctx.translate(x, y);
  if (d.type === 'drone') {
    ctx.rotate(b.angle * 0.3);
    ctx.fillStyle = A.dark; ctx.beginPath(); ctx.ellipse(0, 4, r * 1.35, r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(127,227,255,.55)'; ctx.beginPath(); ctx.arc(0, -2, r * 0.75, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#8BE04E'; ctx.beginPath(); ctx.arc(0, -2, r * 0.42, 0, Math.PI * 2); ctx.fill();
    eye(ctx, 0, -4, r * 0.22, -1);
    for (let i = -1; i <= 1; i++) { ctx.fillStyle = Math.sin(t / 150 + i) > 0 ? '#FFE45C' : '#FF4A4A'; ctx.beginPath(); ctx.arc(i * r * 0.7, 8, 3, 0, Math.PI * 2); ctx.fill(); }
  } else if (d.type === 'robot') {
    ctx.rotate(b.angle);
    ctx.fillStyle = A.color; roundRect(ctx, -r, -r, r * 2, r * 2, 8); ctx.fill();
    ctx.strokeStyle = A.dark; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#2E211C'; roundRect(ctx, -r * 0.75, -r * 0.4, r * 1.5, r * 0.55, 5); ctx.fill();
    ctx.fillStyle = '#FF4A4A'; ctx.fillRect(-r * 0.6 + ((Math.sin(t / 300) + 1) / 2) * r * 0.9, -r * 0.25, r * 0.3, r * 0.22);
    ctx.strokeStyle = A.dark; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, -r - 10); ctx.stroke();
    ctx.fillStyle = '#FF4A4A'; ctx.beginPath(); ctx.arc(0, -r - 12, 4, 0, Math.PI * 2); ctx.fill();
  } else {
    // 슬라임 / 보스: 출렁이는 덩어리
    const wob = d.type === 'boss' ? 3 : 2;
    ctx.fillStyle = A.color;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rr = r + Math.sin(a * 3 + t / 200 + d.phase) * wob;
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr * (a > 0 && a < Math.PI ? 0.92 : 1);
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.45, r * 0.25, r * 0.15, -0.5, 0, Math.PI * 2); ctx.fill();
    if (d.type === 'boss') {
      // 왕관 가시 + 세 눈
      ctx.fillStyle = A.dark;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 18 - 9, -r + 6); ctx.lineTo(i * 18, -r - 18 - (i === 0 ? 10 : 0)); ctx.lineTo(i * 18 + 9, -r + 6); ctx.fill(); }
      eye(ctx, -r * 0.4, -r * 0.1, r * 0.2, -1); eye(ctx, r * 0.4, -r * 0.1, r * 0.2, -1); eye(ctx, 0, -r * 0.42, r * 0.26, -1);
      ctx.strokeStyle = A.dark; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, r * 0.3, r * 0.3, 0.2, Math.PI - 0.2); ctx.stroke();
    } else {
      ctx.strokeStyle = A.dark; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-6, -r + 2); ctx.quadraticCurveTo(-12, -r - 10, -14, -r - 14); ctx.moveTo(6, -r + 2); ctx.quadraticCurveTo(12, -r - 10, 14, -r - 14); ctx.stroke();
      ctx.fillStyle = A.dark; ctx.beginPath(); ctx.arc(-14, -r - 15, 3.5, 0, Math.PI * 2); ctx.arc(14, -r - 15, 3.5, 0, Math.PI * 2); ctx.fill();
      eye(ctx, 0, -r * 0.15, r * 0.36, -1);
      ctx.strokeStyle = A.dark; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-7, r * 0.45); ctx.lineTo(-3, r * 0.38); ctx.lineTo(1, r * 0.45); ctx.lineTo(5, r * 0.38); ctx.stroke();
    }
  }
  if (d.hitFlash > 0) { ctx.globalAlpha = d.hitFlash * 0.6; ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
  ctx.restore();
  drawHpBar(ctx, d, x, y, r);
}

function drawAlienSprite(ctx, b, t) {
  const d = b.game, L = ALIEN_LOOKS[d.type], r = d.r;
  const anim = d.hitFlash > 0.25 && L.hit ? L.hit : d.angry && L.angry ? L.angry : L.idle;
  const def = alienDef(d, anim);
  const sq = 1 + 0.18 * (d.hitFlash || 0);
  const size = d.look.w ? { w: r * d.look.w } : L.w ? { w: r * L.w } : { h: r * L.h };
  ctx.save();
  ctx.translate(b.position.x, b.position.y);
  ctx.rotate(d.type === 'drone' ? b.angle * 0.3 : b.angle);
  const ok = drawSprite(ctx, def, 0, L.anchor === 'bottom' ? r : 0, {
    ...size, anchor: L.anchor, t, phase: d.phase, sx: sq, sy: 2 - sq,
  });
  ctx.restore();
  return ok;
}

function drawHpBar(ctx, d, x, y, r) {
  if (d.hp < d.maxHp || d.type === 'boss') {
    const w = d.type === 'boss' ? 140 : 40, ratio = clamp(d.hp / d.maxHp, 0, 1);
    const L = d.look && ALIEN_LOOKS[d.type];
    const top = L ? (L.anchor === 'bottom' ? y + r - r * (L.h || (d.look.w || L.w) * 0.8) : y - r * 1.1) : y - r;
    const by = top - (d.type === 'boss' ? 16 : 12);
    ctx.fillStyle = 'rgba(0,0,0,.45)'; roundRect(ctx, x - w / 2, by, w, 7, 3); ctx.fill();
    ctx.fillStyle = ratio > 0.5 ? '#7CC96B' : ratio > 0.25 ? '#FFC34A' : '#FF4A4A';
    roundRect(ctx, x - w / 2 + 1, by + 1, (w - 2) * ratio, 5, 2); ctx.fill();
  }
}

function eye(ctx, x, y, r, look = 0) {
  ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2E211C'; ctx.beginPath(); ctx.arc(x + look * r * 0.35, y + r * 0.1, r * 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(x + look * r * 0.35 - r * 0.15, y - r * 0.1, r * 0.17, 0, Math.PI * 2); ctx.fill();
}

function drawTrail(ctx, p) {
  const col = p.dashUntil ? (p.look.trail || '#FFFFFF') : p.look.trail;
  ctx.save();
  for (let i = 0; i < p.trail.length; i++) {
    const q = p.trail[i];
    ctx.globalAlpha = (i / p.trail.length) * 0.7;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(q.x, q.y, p.r * (0.12 + (0.38 * i) / p.trail.length), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// 코코비 캐릭터 — 키글 스파인 리그(의상 스킨) 프레임을 그린다. 리소스가 없으면 벡터 공룡볼로 대체
// opts: { pose: 'idle'|'fly'|'happy', vel: {x,y}, time, phase, dash, grade, head: 머리만(총알) }
export function drawDino(ctx, x, y, r, angle, look, opts = {}) {
  if (look.rig && drawCocobi(ctx, x, y, r, look, { ...opts, angle })) return;
  drawDinoVector(ctx, x, y, r, angle, look, opts);
}

const CHAR_H = 3.3; // 히트박스 반지름 대비 캐릭터 키
const HEAD_FIT = 2.7; // 머리 총알: 히트박스 반지름 대비 머리 긴 변 (머리카락·헬멧이 살짝 삐져나오게)
function drawCocobi(ctx, x, y, r, look, opts) {
  const P = RIG_POSES[look.rig];
  const v = opts.vel, sp = v ? Math.hypot(v.x, v.y) : 0;
  let pose = opts.pose || (sp > 2.2 ? 'fly' : 'idle');
  let ang = 0;
  // dir: 바라보는 쪽 (1 = 오른쪽/목표, -1 = 왼쪽 — 새총을 반대로 당겨 뒤로 쏜 경우)
  const dir = opts.dir < 0 ? -1 : 1;
  if (opts.head) {
    // 머리 총알: 쏜 방향을 보며, 날아가는 방향으로 고개만 살짝 든다/숙인다.
    // 구르는 중엔 몸체 회전을 흔들림으로만 (뒤집혀서 반대쪽을 보지 않게)
    if (v && sp > 2) ang = dir * clamp(Math.atan2(v.y, Math.abs(v.x)) * 0.6, -0.7, 0.7);
    else ang = Math.sin(opts.angle || 0) * 0.3;
  } else if (pose === 'fly' && v) {
    const a = Math.atan2(v.y, Math.abs(v.x));
    ang = dir * (a - P.heading) * P.tilt;
  }
  if (look.aura || opts.dash) {
    const pulse = 1 + 0.08 * Math.sin((opts.time || 0) / 150);
    const R = r * (opts.head ? 1.8 : 2.1) * pulse;
    const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, R);
    g.addColorStop(0, (look.aura || '#FFFFFF') + 'AA'); g.addColorStop(1, (look.aura || '#FFFFFF') + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
  }
  // 원본이 왼쪽을 보는 포즈는 한 번 더 뒤집어서, 최종적으로 dir 쪽을 보게 한다.
  // (회전은 화면 기준으로 먼저 적용되므로 반전 여부와 상관없이 ang 그대로)
  const draw = (def, size) => drawSprite(ctx, def, x, y, {
    anchor: 'center', angle: ang, flip: def.faceLeft !== (dir < 0), t: opts.time || 0, phase: opts.phase || 0, sx: opts.sx, sy: opts.sy, ...size,
  });
  if (opts.head && draw(charSprite(look, pose, true), { fit: r * HEAD_FIT })) return true;
  return draw(charSprite(look, pose), { h: r * CHAR_H });
}

// 캔버스 상자 안에 꽉 차게 (메뉴 · 스킨 카드 · 뽑기 연출)
export function drawCocobiFit(ctx, look, w, h, opts = {}) {
  const r = (h * 0.86) / CHAR_H;
  drawDino(ctx, w / 2, h / 2 + (opts.dy || 0), r, 0, look, { pose: opts.pose || 'idle', time: opts.time || 0 });
}

function drawDinoVector(ctx, x, y, r, angle, look, opts = {}) {
  look = { belly: '#FFFFFF', spike: look.color, ...look };
  ctx.save();
  ctx.translate(x, y);
  // 오라 (크리티컬/울트라)
  if (look.aura || opts.dash) {
    const pulse = 1 + 0.08 * Math.sin((opts.time || 0) / 150);
    const g = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.7 * pulse);
    g.addColorStop(0, (look.aura || '#FFFFFF') + 'AA'); g.addColorStop(1, (look.aura || '#FFFFFF') + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 1.7 * pulse, 0, Math.PI * 2); ctx.fill();
  }
  ctx.rotate(angle);
  // 꼬리
  ctx.fillStyle = look.color;
  ctx.beginPath(); ctx.moveTo(-r * 0.8, r * 0.1); ctx.quadraticCurveTo(-r * 1.45, r * 0.15, -r * 1.35, -r * 0.25); ctx.quadraticCurveTo(-r * 1.05, -r * 0.05, -r * 0.75, -r * 0.3); ctx.fill();
  // 등 가시
  ctx.fillStyle = look.spike;
  for (const deg of [-150, -122, -94]) {
    const a = (deg * Math.PI) / 180;
    const bx = Math.cos(a) * r * 0.92, by = Math.sin(a) * r * 0.92;
    const tx = Math.cos(a) * r * 1.38, ty = Math.sin(a) * r * 1.38;
    const n = { x: -Math.sin(a) * r * 0.2, y: Math.cos(a) * r * 0.2 };
    ctx.beginPath(); ctx.moveTo(bx + n.x, by + n.y); ctx.quadraticCurveTo(tx, ty, tx, ty); ctx.lineTo(bx - n.x, by - n.y); ctx.closePath(); ctx.fill();
  }
  // 몸
  ctx.fillStyle = look.color;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  if (look.stripes) { ctx.fillStyle = look.stripes; for (let i = -1; i <= 1; i++) ctx.fillRect(-r * 0.2 + i * r * 0.55, -r, r * 0.2, r * 2); }
  if (look.dots) { ctx.fillStyle = look.dots; for (const [dx, dy] of [[-0.5, -0.5], [-0.1, -0.7], [-0.6, 0.1], [0.1, -0.35]]) { ctx.beginPath(); ctx.ellipse(dx * r, dy * r, r * 0.07, r * 0.1, 0.4, 0, Math.PI * 2); ctx.fill(); } }
  // 배
  ctx.fillStyle = look.belly;
  ctx.beginPath(); ctx.ellipse(r * 0.18, r * 0.42, r * 0.62, r * 0.5, -0.15, 0, Math.PI * 2); ctx.fill();
  // 아래 그림자
  ctx.fillStyle = 'rgba(0,0,0,.12)';
  ctx.beginPath(); ctx.arc(0, r * 0.25, r * 1.05, 0.15, Math.PI - 0.15); ctx.fill();
  ctx.restore();
  // 하이라이트
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.5, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2); ctx.fill();
  // 눈
  for (const [ex, ey] of [[r * 0.12, -r * 0.22], [r * 0.55, -r * 0.18]]) {
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(ex, ey, r * 0.2, r * 0.24, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2E211C'; ctx.beginPath(); ctx.ellipse(ex + r * 0.05, ey + r * 0.03, r * 0.12, r * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(ex + r * 0.01, ey - r * 0.04, r * 0.05, 0, Math.PI * 2); ctx.fill();
  }
  // 볼터치 · 입
  ctx.fillStyle = 'rgba(255,120,140,.45)';
  ctx.beginPath(); ctx.ellipse(r * 0.7, r * 0.12, r * 0.13, r * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-r * 0.05, r * 0.1, r * 0.12, r * 0.07, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2E211C'; ctx.lineWidth = Math.max(1.5, r * 0.07); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(r * 0.38, r * 0.12, r * 0.13, 0.2, Math.PI - 0.2); ctx.stroke();
  drawHat(ctx, r, look.hat);
  ctx.restore();
}

function drawHat(ctx, r, hat) {
  if (!hat) return;
  ctx.save();
  if (hat === 'goggle') {
    ctx.fillStyle = '#6E3B2C'; ctx.fillRect(-r * 0.95, -r * 0.62, r * 1.9, r * 0.16);
    for (const gx of [r * 0.05, r * 0.5]) { ctx.fillStyle = '#9AA6B2'; ctx.beginPath(); ctx.arc(gx, -r * 0.6, r * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#BFE8FF'; ctx.beginPath(); ctx.arc(gx, -r * 0.6, r * 0.13, 0, Math.PI * 2); ctx.fill(); }
  } else if (hat === 'helmet') {
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3; ctx.fillStyle = 'rgba(200,235,255,.25)';
    ctx.beginPath(); ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.ellipse(r * 0.4, -r * 0.75, r * 0.25, r * 0.1, 0.5, 0, Math.PI * 2); ctx.fill();
  } else if (hat === 'ribbon') {
    ctx.fillStyle = '#FF4A86';
    ctx.beginPath(); ctx.moveTo(r * 0.2, -r * 0.95); ctx.lineTo(-r * 0.25, -r * 1.3); ctx.lineTo(-r * 0.2, -r * 0.7); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(r * 0.2, -r * 0.95); ctx.lineTo(r * 0.65, -r * 1.3); ctx.lineTo(r * 0.6, -r * 0.7); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.2, -r * 0.95, r * 0.12, 0, Math.PI * 2); ctx.fill();
  } else if (hat === 'cap') {
    ctx.fillStyle = '#FF4A4A'; ctx.beginPath(); ctx.arc(r * 0.1, -r * 0.7, r * 0.55, Math.PI, 0); ctx.fill();
    ctx.fillRect(r * 0.1, -r * 0.75, r * 0.85, r * 0.12);
  } else if (hat === 'star') {
    star(ctx, r * 0.15, -r * 1.05, r * 0.35, '#FFD34A');
  } else if (hat === 'crown') {
    ctx.fillStyle = '#FFD34A';
    ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.82); ctx.lineTo(-r * 0.45, -r * 1.25); ctx.lineTo(-r * 0.15, -r * 1.02); ctx.lineTo(r * 0.12, -r * 1.35); ctx.lineTo(r * 0.38, -r * 1.02); ctx.lineTo(r * 0.68, -r * 1.25); ctx.lineTo(r * 0.62, -r * 0.82); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#FF4A4A'; ctx.beginPath(); ctx.arc(r * 0.12, -r * 0.95, r * 0.07, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function star(ctx, x, y, r, color) {
  ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}

function drawParticles(ctx, ps) {
  for (const p of ps) {
    const a = p.life / p.max;
    ctx.globalAlpha = Math.min(1, a * 1.5);
    if (p.type === 'circle') { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI * 2); ctx.fill(); }
    else if (p.type === 'rect') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); }
    else if (p.type === 'ring') { ctx.strokeStyle = p.color; ctx.lineWidth = 6 * a; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke(); }
    else if (p.type === 'sprite') { ctx.globalAlpha = Math.min(1, a * 3); drawSprite(ctx, p.def, p.x, p.y, { w: p.w, t: (p.max - p.life) * BASE_DT, once: true }); }
    else if (p.type === 'text') {
      ctx.font = `900 ${p.size}px Nunito, "Noto Sans KR", sans-serif`; ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(46,33,28,.8)'; ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y);
    }
  }
  ctx.globalAlpha = 1;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
