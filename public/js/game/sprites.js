// 키글 코코비 스파인(3.8) 리그 → 오프스크린 캔버스 프레임 캐시
// - 스켈레톤/아틀라스는 /assets/kigle/spine/<rig>/ 에서 읽는다 (scripts/fetch-kigle-assets.sh)
// - 애니메이션을 N 프레임으로 한 번만 렌더해 두고, 게임에서는 drawImage 만 한다
// - 리소스가 없으면(로컬 저장소만 받은 경우) 모든 함수가 조용히 실패하고 호출부가 기존 벡터 그림으로 대체한다
const spine = window.spine;
const BASE = new URL('../../assets/kigle/spine/', import.meta.url).href;

const rigs = {};      // rig -> SkeletonData | Promise
const cache = new Map(); // defKey -> { frames, pivot, refH, dur }

export const spriteReady = () => !!spine;

// ── 리그 로딩 ──────────────────────────────────────
async function loadRig(rig) {
  if (!spine) throw new Error('spine runtime missing');
  const dir = BASE + rig + '/';
  const name = rig; // fetch 스크립트가 <rig>.atlas.txt / <rig>.skel.bytes 로 이름을 맞춰 둔다
  const atlasTxt = await fetch(`${dir}${name}.atlas.txt`).then((r) => { if (!r.ok) throw new Error(`no atlas ${rig}`); return r.text(); });
  const bytes = new Uint8Array(await fetch(`${dir}${name}.skel.bytes`).then((r) => r.arrayBuffer()));
  const pages = atlasTxt.split('\n').map((l) => l.trim()).filter((l) => /\.png$/i.test(l));
  const tex = {};
  await Promise.all(pages.map((p) => new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => { tex[p] = new spine.canvas.CanvasTexture(im); res(); };
    im.onerror = () => rej(new Error(`no page ${p}`));
    im.src = dir + p;
  })));
  const atlas = new spine.TextureAtlas(atlasTxt, (p) => tex[p]);
  return new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas)).readSkeletonData(bytes);
}

export function preloadRigs(names) {
  return Promise.all([...new Set(names)].map((n) => {
    if (!rigs[n]) rigs[n] = loadRig(n).then((d) => (rigs[n] = d)).catch((e) => { console.warn('[sprites]', n, e.message); rigs[n] = null; return null; });
    return rigs[n];
  }));
}
const rigData = (n) => (rigs[n] && !(rigs[n] instanceof Promise) ? rigs[n] : null);

// ── 프레임 렌더 ─────────────────────────────────────
// def: { rig, skins?: [], anim, frames=8, res=200 (기준 프레임 높이 px), loop=true, t0? }
// only: [뼈 이름] — 그 뼈(와 자식 뼈)에 붙은 슬롯만 그린다 (예: 머리만 떼어 낸 총알)
const defKey = (d) => `${d.rig}|${(d.skins || []).join('+')}|${d.anim}|${d.frames || 8}|${d.res || 200}|${d.t || ''}|${(d.only || []).join('+')}`;

function makeSkeleton(data, def) {
  const sk = new spine.Skeleton(data);
  if (def.skins?.length) {
    const mix = new spine.Skin('mix');
    for (const n of def.skins) { const s = data.findSkin(n); if (s) mix.addSkin(s); }
    sk.setSkin(mix);
  }
  sk.setSlotsToSetupPose();
  return sk;
}

function pose(sk, data, anim, t, only) {
  sk.setToSetupPose();
  const a = anim && data.findAnimation(anim);
  if (a) a.apply(sk, 0, t, true, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn);
  if (only) keepOnly(sk, only);
  sk.updateWorldTransform();
}

// only 뼈의 자손이 아닌 슬롯은 첨부를 비운다 (렌더·바운드 모두에서 빠짐)
function keepOnly(sk, only) {
  for (const slot of sk.slots) {
    let b = slot.bone, keep = false;
    while (b) { if (only.has(b.data.name)) { keep = true; break; } b = b.parent; }
    if (!keep) slot.attachment = null;
  }
}

function bounds(sk) {
  const o = new spine.Vector2(), s = new spine.Vector2();
  sk.getBounds(o, s, []);
  return { x: o.x, y: o.y, w: s.x, h: s.y };
}

function build(def) {
  const data = rigData(def.rig);
  if (!data) return null;
  const anim = data.findAnimation(def.anim) ? def.anim : null;
  const dur = anim ? data.findAnimation(anim).duration : 1;
  const n = anim ? Math.max(1, def.frames || 8) : 1;
  const sk = makeSkeleton(data, def);
  const only = def.only?.length ? new Set(def.only.filter((b) => data.findBone(b))) : null;
  if (only && !only.size) return null;
  // 기준 크기: 첫 프레임(스켈레톤 단위)
  sk.scaleX = 1; sk.scaleY = -1; sk.x = 0; sk.y = 0;
  pose(sk, data, anim, def.t ?? 0, only);
  const b0 = bounds(sk);
  if (!isFinite(b0.w) || b0.w <= 0) return null;
  const rs = (def.res || 200) / b0.h; // 렌더 배율
  const frames = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? (def.t ?? 0) : (i / n) * dur;
    sk.scaleX = rs; sk.scaleY = -rs; sk.x = 0; sk.y = 0;
    pose(sk, data, anim, t, only);
    const b = bounds(sk);
    const pad = 2;
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil(b.w + pad * 2));
    cv.height = Math.max(1, Math.ceil(b.h + pad * 2));
    sk.x = -b.x + pad; sk.y = -b.y + pad;
    sk.updateWorldTransform();
    const ctx = cv.getContext('2d');
    const r = new spine.canvas.SkeletonRenderer(ctx);
    r.triangleRendering = true;
    r.draw(sk);
    frames.push({ cv, ox: sk.x, oy: sk.y }); // ox/oy = 스켈레톤 원점의 캔버스 좌표
  }
  // 회전/배치 기준점(원점 기준, 렌더 px) — getBounds 는 y 뒤집힌(캔버스 방향) 좌표
  const cx = (b0.x + b0.w / 2) * rs;
  return {
    frames, dur, rs, refW: b0.w * rs, refH: b0.h * rs,
    center: { x: cx, y: (b0.y + b0.h / 2) * rs },
    bottom: { x: cx, y: (b0.y + b0.h) * rs },
  };
}

export function sprite(def) {
  const k = defKey(def);
  let s = cache.get(k);
  if (s === undefined) {
    s = rigData(def.rig) ? build(def) : undefined;
    if (s !== undefined) cache.set(k, s);
  }
  return s || null;
}

// 사전 렌더 (스테이지 시작 전에 한 번)
export function warm(defs) { for (const d of defs) sprite(d); }

// ── 그리기 ──────────────────────────────────────────
// opts: { h: 목표 높이(월드 px) | w: 목표 너비 | fit: 긴 변 길이, anchor: 'center'|'bottom', angle, flip, alpha, t(ms), phase, once, sx, sy }
export function drawSprite(ctx, def, x, y, opts = {}) {
  const s = sprite(def);
  if (!s) return false;
  let i = 0;
  if (s.frames.length > 1) {
    const p = ((opts.t || 0) / 1000) / s.dur + (opts.phase || 0);
    i = opts.once ? Math.min(s.frames.length - 1, Math.floor(p * s.frames.length)) : ((Math.floor(p * s.frames.length) % s.frames.length) + s.frames.length) % s.frames.length;
  }
  const f = s.frames[i];
  const k = opts.fit ? opts.fit / Math.max(s.refW, s.refH) : opts.w ? opts.w / s.refW : (opts.h || s.refH) / s.refH;
  const a = opts.anchor === 'bottom' ? s.bottom : s.center;
  ctx.save();
  ctx.translate(x, y);
  if (opts.angle) ctx.rotate(opts.angle);
  ctx.scale(k * (opts.flip ? -1 : 1) * (opts.sx || 1), k * (opts.sy || 1));
  if (opts.alpha != null) ctx.globalAlpha *= opts.alpha;
  ctx.drawImage(f.cv, -f.ox - a.x, -f.oy - a.y);
  ctx.restore();
  return true;
}

// 원본 비율 정보 (히트박스 대비 크기 조정용)
export function spriteSize(def) {
  const s = sprite(def);
  return s ? { w: s.refW, h: s.refH } : null;
}
