// 관리자 페이지 — 난이도 곡선 편집(config/difficulty, 실시간) · 랭킹/런 · 사용자
import { ready, db, checkAdmin, renderWho } from './auth.js';
import {
  collection, doc, getDoc, getDocs, setDoc, addDoc, onSnapshot, orderBy, query, limit, serverTimestamp, deleteField,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { DEFAULT_DIFFICULTY, mergeDifficulty, stageParams } from './game/difficulty.js';
import { CARD } from './game/data.js';

const $ = (id) => document.getElementById(id);
const fmt = (n, d = 0) => Number(n).toLocaleString('ko-KR', { maximumFractionDigits: d, minimumFractionDigits: d });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const u = await ready;
if (!u) location.replace('/');
else if (!(await checkAdmin())) location.replace('/service.html');
renderWho($('who'), u);
$('page').hidden = false;

// ── 탭 ───────────────────────────────────────────
document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
  for (const t of ['curve', 'rank', 'users']) $(`tab-${t}`).hidden = t !== b.dataset.tab;
  if (b.dataset.tab === 'rank') loadRank();
  if (b.dataset.tab === 'users') loadUsers();
}));

// ── 난이도 설정 상태 ─────────────────────────────────
let saved = mergeDifficulty(null);   // DB 에 저장된 값
let cfg = structuredClone(saved);    // 편집 중인 값
const cfgRef = doc(db, 'config', 'difficulty');

const GROUPS = [
  { key: null, title: '챕터', hint: '구간 구조', fields: [
    ['chapterLength', '챕터 길이(스테이지)', 1], ['chapterGrowth', '배열 이후 챕터 성장률', 0.01], ['sawtooth', '챕터 내 톱니(0~1)', 0.01], ['chapterWeights', '챕터 가중치 (쉼표)', 'list'],
  ] },
  { key: 'enemyHp', title: '적 체력 배율', hint: 'base·(1+linear·x+power·x^exp)', fields: [['base', 'base', 0.01], ['linear', 'linear', 0.001], ['power', 'power', 0.001], ['exp', 'exp', 0.05]] },
  { key: 'blockHp', title: '구조물 내구 배율', hint: '같은 형태', fields: [['base', 'base', 0.01], ['linear', 'linear', 0.001], ['power', 'power', 0.001], ['exp', 'exp', 0.05]] },
  { key: 'alienCount', title: '외계인 수', hint: '(base+perStage·x)·√W', fields: [['base', 'base', 1], ['perStage', 'perStage', 0.01], ['max', '최대', 1]] },
  { key: 'density', title: '구조물 수(밀도)', hint: 'base+perStage·x', fields: [['base', 'base', 1], ['perStage', 'perStage', 0.01], ['max', '최대', 1]] },
  { key: 'gold', title: '보상 골드', hint: 'base·(1+linear·x)', fields: [['base', 'base', 1], ['linear', 'linear', 0.01]] },
  { key: 'shots', title: '발사 수', hint: '+ 카드 보너스', fields: [['base', '기본 발사 수', 1]] },
  { key: 'boss', title: '보스 스테이지', hint: '챕터 마지막', fields: [['hpMult', '체력 배율', 0.1], ['goldMult', '골드 배율', 0.1], ['escorts', '호위 수', 1]] },
  { key: 'materials', title: '재질 해금 스테이지', hint: '나무는 1부터', fields: [['ice', '얼음', 1], ['iron', '철', 1], ['alloy', '외계 합금', 1]] },
];

function getVal(c, g, f) { return g ? c[g][f] : c[f]; }

function buildForm() {
  const box = $('form');
  box.innerHTML = '';
  for (const g of GROUPS) {
    const el = document.createElement('div');
    el.className = 'pgroup';
    el.innerHTML = `<h3>${g.title} <small>${g.hint}</small></h3>`;
    for (const [f, label, step] of g.fields) {
      const row = document.createElement('label');
      row.className = 'field';
      const input = document.createElement('input');
      input.dataset.g = g.key || ''; input.dataset.f = f;
      if (step === 'list') { input.type = 'text'; } else { input.type = 'number'; input.step = step; }
      input.oninput = () => onField(input, step);
      row.append(document.createTextNode(label), input);
      el.append(row);
    }
    box.append(el);
  }
  syncForm();
}

function syncForm() {
  for (const input of $('form').querySelectorAll('input')) {
    const g = input.dataset.g || null, f = input.dataset.f;
    const v = getVal(cfg, g, f);
    if (document.activeElement !== input) input.value = Array.isArray(v) ? v.join(', ') : v;
    const sv = getVal(saved, g, f);
    input.classList.toggle('changed', JSON.stringify(v) !== JSON.stringify(sv));
  }
}

function onField(input, step) {
  const g = input.dataset.g || null, f = input.dataset.f;
  let v;
  if (step === 'list') v = input.value.split(',').map((x) => parseFloat(x)).filter(Number.isFinite);
  else { v = parseFloat(input.value); if (!Number.isFinite(v)) return; }
  if (g) cfg[g][f] = v; else cfg[f] = v;
  syncForm();
  scheduleRender();
}

let renderTimer;
function scheduleRender() { clearTimeout(renderTimer); renderTimer = setTimeout(renderPreview, 80); }

// ── 실시간 구독 ─────────────────────────────────────
let firstSnap = true;
onSnapshot(cfgRef, (snap) => {
  const raw = snap.exists() ? snap.data() : null;
  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved);
  saved = mergeDifficulty(raw);
  if (firstSnap || !dirty) cfg = structuredClone(saved);
  firstSnap = false;
  $('save-msg').textContent = raw?.updatedAt
    ? `마지막 저장: ${raw.updatedAt.toDate().toLocaleString('ko-KR')} · ${raw.updatedBy || ''}`
    : '아직 저장된 설정이 없어요 — 게임은 기본값을 씁니다.';
  syncForm(); renderOverrides(); renderPreview();
});

onSnapshot(query(collection(db, 'config', 'difficulty', 'history'), orderBy('at', 'desc'), limit(10)), (snap) => {
  $('history').innerHTML = snap.docs.map((d) => {
    const x = d.data();
    return `<tr><td>${x.at ? x.at.toDate().toLocaleString('ko-KR') : '-'}</td><td>${esc(x.by)}</td><td>${esc(x.summary)}</td></tr>`;
  }).join('') || '<tr><td colspan="3" class="note">기록 없음</td></tr>';
});

function diffSummary(a, b) {
  const out = [];
  const walk = (x, y, path) => {
    for (const k of new Set([...Object.keys(x || {}), ...Object.keys(y || {})])) {
      const vx = x?.[k], vy = y?.[k], p = path ? `${path}.${k}` : k;
      if (vx && vy && typeof vx === 'object' && !Array.isArray(vx)) walk(vx, vy, p);
      else if (JSON.stringify(vx) !== JSON.stringify(vy)) out.push(`${p}: ${JSON.stringify(vx)} → ${JSON.stringify(vy)}`);
    }
  };
  walk(a, b, '');
  return out.join(' · ').slice(0, 480) || '변경 없음';
}

$('btn-save').onclick = async () => {
  $('btn-save').disabled = true;
  try {
    const clean = mergeDifficulty(cfg);
    const summary = diffSummary(saved, clean);
    await setDoc(cfgRef, { ...clean, updatedAt: serverTimestamp(), updatedBy: u.email });
    await addDoc(collection(db, 'config', 'difficulty', 'history'), { at: serverTimestamp(), by: u.email, summary, config: clean });
    cfg = structuredClone(clean);
  } catch (e) { $('save-msg').textContent = `저장 실패: ${e.code || e.message}`; }
  $('btn-save').disabled = false;
};
$('btn-revert').onclick = () => { cfg = structuredClone(saved); syncForm(); renderOverrides(); renderPreview(); };
$('btn-default').onclick = () => { cfg = structuredClone(DEFAULT_DIFFICULTY); syncForm(); renderOverrides(); renderPreview(); };

// ── 오버라이드 ─────────────────────────────────────
const OV_FIELDS = ['enemyHp', 'blockHp', 'aliens', 'structures', 'gold', 'shots'];
function renderOverrides() {
  const tb = $('ov-rows');
  tb.innerHTML = '';
  const entries = Object.entries(cfg.overrides || {}).sort((a, b) => Number(a[0]) - Number(b[0]));
  for (const [s, o] of entries) {
    const tr = document.createElement('tr');
    const sIn = Object.assign(document.createElement('input'), { type: 'number', min: 1, value: s });
    sIn.onchange = () => {
      const ns = String(Math.max(1, parseInt(sIn.value, 10) || 1));
      if (ns !== s && !cfg.overrides[ns]) { cfg.overrides[ns] = cfg.overrides[s]; delete cfg.overrides[s]; }
      renderOverrides(); scheduleRender();
    };
    tr.append(Object.assign(document.createElement('td'), {})); tr.lastChild.append(sIn);
    for (const f of OV_FIELDS) {
      const inp = Object.assign(document.createElement('input'), { type: 'number', step: 'any', value: o[f] ?? '', placeholder: '계산값' });
      inp.oninput = () => {
        const v = parseFloat(inp.value);
        if (Number.isFinite(v)) o[f] = v; else delete o[f];
        scheduleRender();
      };
      const td = document.createElement('td'); td.append(inp); tr.append(td);
    }
    const del = Object.assign(document.createElement('button'), { className: 'small', textContent: '삭제' });
    del.onclick = () => { delete cfg.overrides[s]; renderOverrides(); scheduleRender(); };
    const td = document.createElement('td'); td.append(del); tr.append(td);
    tb.append(tr);
  }
  if (!entries.length) tb.innerHTML = '<tr><td colspan="8" class="note">덮어쓴 스테이지 없음</td></tr>';
}
$('ov-add').onclick = () => {
  let s = 5; while (cfg.overrides[String(s)]) s++;
  cfg.overrides[String(s)] = {};
  renderOverrides(); scheduleRender();
};

// ── 미리보기 차트 (작은 여러 개 · 차트마다 축 하나) ───────────────
function renderPreview() {
  const N = Math.max(10, Math.min(200, parseInt($('range').value, 10) || 50));
  const D = mergeDifficulty(cfg);
  const rows = Array.from({ length: N }, (_, i) => stageParams(i + 1, D));
  const boss = rows.filter((r) => r.boss).map((r) => r.stage);
  const charts = [
    { title: '적 체력 배율', fmt: (v) => `×${fmt(v, 2)}`, series: [{ name: '적 체력', color: 'var(--s1)', v: rows.map((r) => r.enemyHp) }], markBoss: true },
    { title: '구조물 내구 배율', fmt: (v) => `×${fmt(v, 2)}`, series: [{ name: '구조물 내구', color: 'var(--s1)', v: rows.map((r) => r.blockHp) }] },
    { title: '외계인 수 · 구조물 수', fmt: (v) => fmt(v), series: [{ name: '외계인', color: 'var(--s1)', v: rows.map((r) => r.aliens) }, { name: '구조물', color: 'var(--s2)', v: rows.map((r) => r.structures) }] },
    { title: '보상 골드', fmt: (v) => `${fmt(v)}G`, series: [{ name: '골드', color: 'var(--s1)', v: rows.map((r) => r.gold) }], markBoss: true },
  ];
  $('charts').innerHTML = '';
  for (const c of charts) $('charts').append(lineChart(c, rows, boss));
  renderTable(rows);
}
$('range').oninput = scheduleRender;

function niceMax(v) {
  if (v <= 0) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * e >= v) return m * e;
  return 10 * e;
}

function lineChart(c, rows, boss) {
  const W = 420, H = 210, L = 44, R = 58, T = 10, B = 26;
  const N = rows.length;
  const max = niceMax(Math.max(...c.series.flatMap((s) => s.v)));
  const x = (i) => L + (i / (N - 1)) * (W - L - R);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const NS = 'http://www.w3.org/2000/svg';
  const wrap = document.createElement('div');
  wrap.className = 'chart';
  wrap.innerHTML = `<h3>${c.title}</h3><div class="legend">${c.series.length > 1 ? c.series.map((s) => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('') : ''}</div>`;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${c.title} — 스테이지 1~${N}`);
  let g = '';
  for (let k = 0; k <= 4; k++) {
    const v = (max * k) / 4, yy = y(v);
    g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="var(--grid)" stroke-width="1"/>`;
    g += `<text x="${L - 6}" y="${yy + 4}" text-anchor="end">${c.fmt(v).replace('G', '')}</text>`;
  }
  const step = N > 100 ? 20 : 10;
  for (let s = step; s <= N; s += step) g += `<text x="${x(s - 1)}" y="${H - 8}" text-anchor="middle">${s}</text>`;
  g += `<text x="${L}" y="${H - 8}" text-anchor="middle">1</text>`;
  // 보스 구간 표시 (얇은 세로선)
  for (const s of boss) g += `<line x1="${x(s - 1)}" x2="${x(s - 1)}" y1="${T}" y2="${H - B}" stroke="var(--grid)" stroke-dasharray="3 3"/>`;
  for (const s of c.series) {
    const d = s.v.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    const last = s.v[N - 1];
    if (c.series.length > 1) g += `<text class="lbl" x="${W - R + 6}" y="${y(last) + 4}">${s.name} ${c.fmt(last)}</text>`;
    else g += `<text class="lbl" x="${W - R + 6}" y="${y(last) + 4}">${c.fmt(last)}</text>`;
  }
  if (c.markBoss) {
    const s0 = c.series[0];
    for (const s of boss) g += `<circle cx="${x(s - 1)}" cy="${y(s0.v[s - 1])}" r="4" fill="${s0.color}" stroke="var(--card)" stroke-width="2"/>`;
  }
  // 덮어쓴 스테이지 표시
  rows.forEach((r, i) => { if (r.overridden) g += `<rect x="${x(i) - 3}" y="${H - B + 2}" width="6" height="6" rx="1" fill="var(--s1)"/>`; });
  g += `<line class="xh" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--ink-subtle)" stroke-width="1" visibility="hidden"/>`;
  g += c.series.map((s, k) => `<circle class="hd hd${k}" r="4" fill="${s.color}" stroke="var(--card)" stroke-width="2" visibility="hidden"/>`).join('');
  g += `<rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/>`;
  svg.innerHTML = g;
  const hit = svg.querySelector('.hit'), xh = svg.querySelector('.xh'), tip = $('tip');
  hit.addEventListener('pointermove', (e) => {
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    const i = Math.max(0, Math.min(N - 1, Math.round(((p.x - L) / (W - L - R)) * (N - 1))));
    xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.setAttribute('visibility', 'visible');
    c.series.forEach((s, k) => { const dot = svg.querySelector(`.hd${k}`); dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(s.v[i])); dot.setAttribute('visibility', 'visible'); });
    const r = rows[i];
    tip.innerHTML = `<b>스테이지 ${r.stage}</b>${r.boss ? ' · 보스' : ''}${r.overridden ? ' · 덮어씀' : ''}<br>챕터 ${r.chapter} (W ×${fmt(r.weight, 2)})<br>${c.series.map((s) => `<i style="background:${s.color}"></i>${s.name} ${c.fmt(s.v[i])}`).join('<br>')}`;
    tip.hidden = false;
    tip.style.left = `${Math.min(window.innerWidth - 200, e.clientX + 14)}px`;
    tip.style.top = `${e.clientY + 14}px`;
  });
  hit.addEventListener('pointerleave', () => { xh.setAttribute('visibility', 'hidden'); svg.querySelectorAll('.hd').forEach((d) => d.setAttribute('visibility', 'hidden')); tip.hidden = true; });
  wrap.append(svg);
  return wrap;
}

function renderTable(rows) {
  $('table-wrap').innerHTML = `<table><thead><tr><th>스테이지</th><th>챕터</th><th>적 체력</th><th>구조물 내구</th><th>외계인</th><th>구조물</th><th>골드</th><th>발사</th><th>재질</th></tr></thead><tbody>${
    rows.map((r) => `<tr class="${r.boss ? 'boss' : ''}"><td class="${r.overridden ? 'ovr' : ''}">${r.stage}${r.boss ? ' 👾' : ''}</td><td>${r.chapter}</td><td>×${fmt(r.enemyHp, 2)}</td><td>×${fmt(r.blockHp, 2)}</td><td>${r.aliens}</td><td>${r.structures}</td><td>${fmt(r.gold)}</td><td>${r.shots}</td><td>${r.materials.join(', ')}</td></tr>`).join('')
  }</tbody></table>`;
}
$('btn-table').onclick = () => { $('table-wrap').hidden = !$('table-wrap').hidden; $('btn-table').textContent = $('table-wrap').hidden ? '표로 보기' : '표 닫기'; };

$('pv-go').onclick = () => window.open(`/service.html?stage=${encodeURIComponent($('pv-stage').value)}&seed=${encodeURIComponent($('pv-seed').value)}`, '_blank');

buildForm();
renderOverrides();
renderPreview();

// ── 랭킹 · 런 ─────────────────────────────────────
// 랭킹 제외 목록: config/rankHidden { uids: { uid: 제거할 때 닉네임 } } — 게임은 이 uid 들을 랭킹에서 뺀다
const hiddenRef = doc(db, 'config', 'rankHidden');
async function setHidden(uid, name, hide) {
  $('hide-msg').textContent = '저장 중…'; $('hide-msg').className = 'msg';
  try {
    await setDoc(hiddenRef, { uids: { [uid]: hide ? name : deleteField() }, updatedAt: serverTimestamp() }, { merge: true });
    $('hide-msg').textContent = hide ? `「${name}」 랭킹에서 제거했어요` : `「${name}」 랭킹에 다시 보여요`;
    $('hide-msg').className = 'msg ok';
  } catch (e) { $('hide-msg').textContent = `실패: ${e.code || e.message}`; $('hide-msg').className = 'msg err'; }
  loadRank();
}
async function loadRank() {
  try {
    const [rk, hs] = await Promise.all([getDocs(query(collection(db, 'rankings'), orderBy('bestStage', 'desc'), limit(50))), getDoc(hiddenRef)]);
    const hidden = (hs.exists() && hs.data().uids) || {};
    const byUid = Object.fromEntries(rk.docs.map((d) => [d.id, d.data()]));
    $('rank-rows').innerHTML = rk.docs.map((d, i) => { const x = d.data(), h = d.id in hidden; return `<tr class="${h ? 'dim' : ''}"><td>${i + 1}</td><td>${esc(x.name)}</td><td>${x.bestStage}</td><td>${fmt(x.bestScore)}</td><td>${fmt(x.totalKills)}</td><td>${x.skinCount}/20</td><td>${h ? `<button class="small" data-unhide="${esc(d.id)}">복구</button> <span class="note">제거됨</span>` : `<button class="small danger" data-hide="${esc(d.id)}">랭킹에서 제거</button>`}</td></tr>`; }).join('') || '<tr><td colspan="7" class="note">기록 없음</td></tr>';
    const ids = Object.keys(hidden);
    $('hidden-count').textContent = ids.length;
    $('hidden-rows').innerHTML = ids.map((uid) => `<tr><td>${esc(hidden[uid])}</td><td>${esc(byUid[uid]?.name ?? '-')}</td><td>${byUid[uid] ? fmt(byUid[uid].bestScore) : '-'}</td><td><button class="small" data-unhide="${esc(uid)}">복구</button></td></tr>`).join('') || '<tr><td colspan="4" class="note">없음</td></tr>';
    document.querySelectorAll('[data-hide]').forEach((b) => (b.onclick = () => {
      const x = byUid[b.dataset.hide];
      if (confirm(`「${x.name}」 을(를) 랭킹에서 제거할까요? (기록은 남고, 복구할 수 있어요)`)) setHidden(b.dataset.hide, x.name, true);
    }));
    document.querySelectorAll('[data-unhide]').forEach((b) => (b.onclick = () => setHidden(b.dataset.unhide, hidden[b.dataset.unhide] || byUid[b.dataset.unhide]?.name || b.dataset.unhide, false)));
    const runs = await getDocs(query(collection(db, 'runs'), orderBy('endedAt', 'desc'), limit(30)));
    $('run-rows').innerHTML = runs.docs.map((d) => { const x = d.data(); return `<tr><td>${x.endedAt ? x.endedAt.toDate().toLocaleString('ko-KR') : '-'}</td><td>${esc(x.name)}</td><td>${x.stageReached}</td><td>${fmt(x.score)}</td><td>${x.kills}</td><td>${x.goldEarned}</td><td>${esc((x.cards || []).map((c) => (([id, ch]) => (CARD[id]?.name || id) + (ch ? `:${ch}` : ''))(c.split('@'))).join(', '))}</td><td>${x.result === 'quit' ? '포기' : '실패'}</td></tr>`; }).join('') || '<tr><td colspan="8" class="note">기록 없음</td></tr>';
  } catch (e) { $('rank-rows').innerHTML = `<tr><td colspan="6" class="msg err">${esc(e.code || e.message)}</td></tr>`; }
}

async function loadUsers() {
  const snap = await getDocs(query(collection(db, 'users'), orderBy('lastLoginAt', 'desc'), limit(200)));
  $('count').textContent = snap.size;
  $('users').innerHTML = snap.docs.map((d) => { const x = d.data(); return `<tr><td>${esc(x.email)}</td><td>${esc(x.name)}</td><td>${x.lastLoginAt?.toDate().toLocaleString('ko-KR') || '-'}</td></tr>`; }).join('');
}
