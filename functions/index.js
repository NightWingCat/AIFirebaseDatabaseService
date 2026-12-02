// 코코비 수호대 — Slack 연동 Cloud Functions (2세대, asia-northeast3)
//  · api            : HTTPS 하나로 /api/health · /api/slack/commands · /api/slack/interactions · /api/slack/share 처리
//                     (Hosting rewrite `/api/**` → api 로 연결되므로 req.path 에 /api 가 붙어 올 수도, 안 붙어 올 수도 있다)
//  · onRunCreated   : runs/{runId} 생성 시 개인 최고 스테이지 갱신이면 채널에 신기록 알림
//
// 계약(docs/DESIGN.md §2):
//  - daily/{yyyymmdd(KST)}/scores/{uid} { uid, name, score, stage, at }
//  - rankings/{uid} { uid, name, bestStage, bestScore, totalKills, skinCount, skinRate }
//  - players/{uid} { name, gold, equipped{charId: skinId}, stats{bestStage,bestScore,totalKills,totalRuns,totalScore} }
//  - players/{uid}/skins/*, players/{uid}/achievements/*
//  - runs/{runId} { uid, name, stageReached, score, kills, prevBestStage, ... }  ← 클라이언트가 prevBestStage 를 함께 기록
//  - slackLinkCodes/{code} { uid, name, expiresAt }   slackUsers/{slackUserId} { uid, slackTeamId, linkedAt }
const crypto = require('crypto');
const { onRequest } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { defineSecret, defineString } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');

admin.initializeApp();
const db = admin.firestore();

const REGION = 'asia-northeast3';
const GAME_URL = 'https://kg-jsy-firebasedb.web.app';
const SLACK_SIGNING_SECRET = defineSecret('SLACK_SIGNING_SECRET');
const SLACK_BOT_TOKEN = defineSecret('SLACK_BOT_TOKEN');
const SLACK_CHANNEL_ID = defineString('SLACK_CHANNEL_ID', { default: '' });

// ── 표시용 마스터 (public/js/game/data.js 와 같은 id) ─────────────────────────
const CHAR_NAMES = { lobi: '로비', coco: '코코', papa: '아빠', mama: '엄마' };
const GRADE_LABELS = { normal: '노말', rare: '레어', medium: '미디엄', ultra: '울트라', critical: '크리티컬' };
const GRADE_ICONS = { normal: '⚪', rare: '🔵', medium: '🟢', ultra: '🟣', critical: '🔴' };
const TOTAL_SKINS = 20;
const MEDALS = ['🥇', '🥈', '🥉'];

function skinLabel(skinId) {
  const [charId, grade] = String(skinId || '').split('_');
  if (!CHAR_NAMES[charId]) return skinId || '-';
  return `${GRADE_ICONS[grade] || ''} ${CHAR_NAMES[charId]} ${GRADE_LABELS[grade] || grade}`;
}

// KST 날짜 키 yyyymmdd
function kstDayKey(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
}

const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ── Slack 서명 검증 (v0, HMAC-SHA256, 5분) ────────────────────────────────
function verifySlack(req) {
  const secret = SLACK_SIGNING_SECRET.value();
  const ts = req.get('x-slack-request-timestamp');
  const sig = req.get('x-slack-signature');
  if (!secret || !ts || !sig || !req.rawBody) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 60 * 5) return false;
  const base = `v0:${ts}:${req.rawBody.toString('utf8')}`;
  const mine = `v0=${crypto.createHmac('sha256', secret).update(base).digest('hex')}`;
  const a = Buffer.from(mine);
  const b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── Slack Web API ────────────────────────────────────────────────────────
async function slackApi(method, body) {
  const token = SLACK_BOT_TOKEN.value();
  if (!token) { logger.warn(`[slack] SLACK_BOT_TOKEN 없음 — ${method} 생략`); return { ok: false, error: 'no_token' }; }
  const r = await fetch(`https://slack.com/api/${method}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!j.ok) logger.warn(`[slack] ${method} 실패`, j.error);
  return j;
}

async function postToChannel(text, blocks) {
  const channel = SLACK_CHANNEL_ID.value();
  if (!channel) { logger.warn('[slack] SLACK_CHANNEL_ID 없음 — 채널 알림 생략'); return { ok: false, error: 'no_channel' }; }
  return slackApi('chat.postMessage', { channel, text, blocks, unfurl_links: false });
}

// ── Block Kit 조각 ───────────────────────────────────────────────────────
const section = (text) => ({ type: 'section', text: { type: 'mrkdwn', text } });
const context = (text) => ({ type: 'context', elements: [{ type: 'mrkdwn', text }] });
const playButton = (label = '🚀 지금 출격하기') => ({
  type: 'button', text: { type: 'plain_text', text: label, emoji: true }, url: GAME_URL, style: 'primary', action_id: 'open_game',
});
const actions = (...elements) => ({ type: 'actions', elements });
const rankButtons = () => actions(
  { type: 'button', text: { type: 'plain_text', text: '📅 오늘의 랭킹', emoji: true }, action_id: 'rank_today', value: 'today' },
  { type: 'button', text: { type: 'plain_text', text: '🏆 전체 랭킹(최고 스테이지)', emoji: true }, action_id: 'rank_all_stage', value: 'stage' },
  playButton('🚀 게임 열기'),
);

// ── 메시지 빌더 ──────────────────────────────────────────────────────────
function playMessage(userId) {
  return {
    response_type: 'in_channel',
    text: '코코비 수호대: 스페이스 새총 — 함께 외계 침공군을 막아요!',
    blocks: [
      section(`*🦖 코코비 수호대: 스페이스 새총*\n코코비 대륙에 외계 침공군이 쳐들어왔어요! 공룡볼을 당겨 쏘고, 기지를 부수고, 랭킹 1위를 노려 보세요.${userId ? `\n<@${userId}> 님이 출격을 제안했어요.` : ''}`),
      actions(playButton(), { type: 'button', text: { type: 'plain_text', text: '📅 오늘의 랭킹', emoji: true }, action_id: 'rank_today', value: 'today' }),
      context('구글 계정으로 로그인 · `/cocobi rank` 랭킹 · `/cocobi me` 내 기록'),
    ],
  };
}

async function todayRankingBlocks() {
  const day = kstDayKey();
  const snap = await db.collection('daily').doc(day).collection('scores').orderBy('score', 'desc').limit(10).get();
  const label = `${day.slice(0, 4)}.${day.slice(4, 6)}.${day.slice(6)}`;
  if (snap.empty) {
    return [section(`*📅 오늘의 랭킹* (${label})\n아직 오늘 출격한 수호대가 없어요. 첫 기록의 주인공이 되어 보세요!`), rankButtons()];
  }
  const lines = snap.docs.map((d, i) => {
    const x = d.data();
    return `${MEDALS[i] || `*${i + 1}.*`} ${esc(x.name || '수호대원')} — *${fmt(x.score)}점* · 스테이지 ${x.stage || '-'}`;
  });
  return [section(`*📅 오늘의 랭킹* (${label}, KST)\n${lines.join('\n')}`), rankButtons()];
}

async function allTimeStageRankingBlocks() {
  const snap = await db.collection('rankings').orderBy('bestStage', 'desc').limit(10).get();
  if (snap.empty) return [section('*🏆 전체 랭킹 — 최고 스테이지*\n아직 기록이 없어요.'), rankButtons()];
  const lines = snap.docs.map((d, i) => {
    const x = d.data();
    return `${MEDALS[i] || `*${i + 1}.*`} ${esc(x.name || '수호대원')} — *스테이지 ${x.bestStage || 0}* · 최고 ${fmt(x.bestScore)}점 · 처치 ${fmt(x.totalKills)}`;
  });
  return [section(`*🏆 전체 랭킹 — 최고 스테이지*\n${lines.join('\n')}`), rankButtons()];
}

async function meMessage(slackUserId) {
  const link = await db.collection('slackUsers').doc(slackUserId).get();
  if (!link.exists) {
    return {
      response_type: 'ephemeral',
      text: '아직 게임 계정이 연결되지 않았어요.',
      blocks: [
        section('*🔗 아직 게임 계정이 연결되지 않았어요*\n1. 게임에 구글 로그인 → 메뉴의 *Slack 연결* 을 눌러 6자리 코드를 받으세요.\n2. 여기서 `/cocobi link 123456` 처럼 입력하면 연결 끝!'),
        actions(playButton('🚀 게임 열기')),
      ],
    };
  }
  const { uid } = link.data();
  const pRef = db.collection('players').doc(uid);
  const [player, skins, achs] = await Promise.all([
    pRef.get(),
    pRef.collection('skins').get(),
    pRef.collection('achievements').get(),
  ]);
  if (!player.exists) {
    return { response_type: 'ephemeral', text: '플레이 기록이 아직 없어요. 한 판 출격해 보세요!', blocks: [section('*플레이 기록이 아직 없어요.* 한 판 출격해 보세요!'), actions(playButton())] };
  }
  const p = player.data();
  const st = p.stats || {};
  const equipped = Object.entries(p.equipped || {}).map(([, skinId]) => skinLabel(skinId)).join('  ·  ') || '-';
  const rate = Math.round((skins.size / TOTAL_SKINS) * 100);
  return {
    response_type: 'ephemeral',
    text: `${p.name} 님의 수호대 기록`,
    blocks: [
      section(`*🦖 ${esc(p.name)} 님의 수호대 기록*`),
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*최고 스테이지*\n${st.bestStage || 0}` },
          { type: 'mrkdwn', text: `*최고 점수*\n${fmt(st.bestScore)}` },
          { type: 'mrkdwn', text: `*외계인 처치*\n${fmt(st.totalKills)}` },
          { type: 'mrkdwn', text: `*출격 횟수*\n${fmt(st.totalRuns)}` },
          { type: 'mrkdwn', text: `*보유 골드*\n${fmt(p.gold)}G` },
          { type: 'mrkdwn', text: `*스킨 수집*\n${skins.size}/${TOTAL_SKINS} (${rate}%)` },
        ],
      },
      section(`*장착 스킨*\n${equipped}`),
      section(`*🏅 훈장* ${achs.size}개 달성`),
      actions(playButton('🚀 이어서 출격')),
    ],
  };
}

async function linkAccount(code, slackUserId, slackTeamId) {
  const c = String(code || '').trim();
  if (!/^[0-9]{6}$/.test(c)) return { response_type: 'ephemeral', text: '코드는 숫자 6자리예요. 예: `/cocobi link 123456`' };
  const ref = db.collection('slackLinkCodes').doc(c);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { response_type: 'ephemeral', text: '❌ 코드를 찾을 수 없어요. 게임에서 새 코드를 받아 주세요.' };
    const x = snap.data();
    const exp = x.expiresAt?.toMillis ? x.expiresAt.toMillis() : new Date(x.expiresAt).getTime();
    if (!exp || exp < Date.now()) {
      tx.delete(ref);
      return { response_type: 'ephemeral', text: '⌛ 코드가 만료됐어요(10분). 게임에서 새 코드를 받아 주세요.' };
    }
    tx.set(db.collection('slackUsers').doc(slackUserId), {
      uid: x.uid, slackTeamId: slackTeamId || '', linkedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    tx.delete(ref);
    return {
      response_type: 'ephemeral',
      text: `✅ ${x.name || '게임'} 계정과 연결됐어요!`,
      blocks: [section(`✅ *${esc(x.name || '게임')}* 계정과 연결됐어요!\n이제 \`/cocobi me\` 로 내 스킨·훈장을 볼 수 있어요.`)],
    };
  });
}

function helpMessage() {
  return {
    response_type: 'ephemeral',
    text: '코코비 수호대 명령어',
    blocks: [
      section('*🦖 코코비 수호대 — 명령어*\n• `/cocobi play` 게임 링크를 채널에 공유\n• `/cocobi rank` 오늘의 랭킹\n• `/cocobi me` 내 스킨·훈장·기록 (나만 보기)\n• `/cocobi link 123456` 게임 계정 연결 (게임 메뉴 → Slack 연결에서 코드 발급)\n• `/cocobi help` 도움말'),
      actions(playButton('🚀 게임 열기')),
    ],
  };
}

// ── 핸들러 ───────────────────────────────────────────────────────────────
async function handleCommand(req, res) {
  if (!verifySlack(req)) return res.status(401).send('invalid signature');
  const { text = '', user_id: userId, team_id: teamId } = req.body || {};
  const [sub = 'help', ...args] = String(text).trim().split(/\s+/).filter(Boolean);
  let out;
  switch (sub.toLowerCase()) {
    case 'play': case '게임': case '출격': out = playMessage(userId); break;
    case 'rank': case 'ranking': case '랭킹':
      out = { response_type: 'in_channel', text: '오늘의 랭킹', blocks: await todayRankingBlocks() }; break;
    case 'me': case '내정보': out = await meMessage(userId); break;
    case 'link': case '연결': out = await linkAccount(args[0], userId, teamId); break;
    default: out = helpMessage();
  }
  return res.status(200).json(out);
}

async function handleInteraction(req, res) {
  if (!verifySlack(req)) return res.status(401).send('invalid signature');
  let payload;
  try { payload = JSON.parse(req.body?.payload || '{}'); } catch { return res.status(400).send('bad payload'); }
  const action = payload.actions?.[0];
  res.status(200).send(''); // 3초 안에 먼저 응답하고 결과는 response_url 로
  if (!action || !payload.response_url) return;
  let blocks = null;
  if (action.action_id === 'rank_today') blocks = await todayRankingBlocks();
  else if (action.action_id === 'rank_all_stage') blocks = await allTimeStageRankingBlocks();
  if (!blocks) return; // open_game 같은 URL 버튼은 무시
  await fetch(payload.response_url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ response_type: 'ephemeral', replace_original: false, text: '랭킹', blocks }),
  }).catch((e) => logger.warn('[slack] response_url 실패', e.message));
}

async function handleShare(req, res) {
  const m = /^Bearer (.+)$/.exec(req.get('authorization') || '');
  if (!m) return res.status(401).json({ ok: false, error: 'no_token' });
  let decoded;
  try { decoded = await admin.auth().verifyIdToken(m[1]); } catch { return res.status(401).json({ ok: false, error: 'bad_token' }); }
  const uid = decoded.uid;

  const b = req.body || {};
  const stage = Math.max(0, Math.min(9999, parseInt(b.stage, 10) || 0));
  const score = Math.max(0, Math.min(1e12, parseInt(b.score, 10) || 0));
  const kills = Math.max(0, Math.min(1e7, parseInt(b.kills, 10) || 0));
  const kind = b.kind === 'record' ? 'record' : 'clear';

  // 사용자당 30초에 1번
  const throttle = db.collection('slackThrottle').doc(uid);
  const allowed = await db.runTransaction(async (tx) => {
    const s = await tx.get(throttle);
    const last = s.exists ? s.data().at?.toMillis?.() || 0 : 0;
    if (Date.now() - last < 30 * 1000) return false;
    tx.set(throttle, { at: admin.firestore.Timestamp.now() });
    return true;
  });
  if (!allowed) return res.status(429).json({ ok: false, error: 'too_many_requests' });

  const player = await db.collection('players').doc(uid).get();
  const name = player.exists ? player.data().name : (decoded.name || '수호대원');
  const head = kind === 'record'
    ? `🎉 *${esc(name)}* 님이 *신기록*을 세웠어요! 스테이지 *${stage}* 도달`
    : `🦖 *${esc(name)}* 님이 스테이지 *${stage}* 까지 돌파했어요!`;
  const text = `${head}\n점수 *${fmt(score)}* · 외계인 처치 *${fmt(kills)}*`;
  const r = await postToChannel(text.replace(/\*/g, ''), [
    section(text),
    actions(playButton('⚔️ 나도 도전하기'), { type: 'button', text: { type: 'plain_text', text: '📅 오늘의 랭킹', emoji: true }, action_id: 'rank_today', value: 'today' }),
  ]);
  if (!r.ok) return res.status(503).json({ ok: false, error: r.error || 'slack_failed' });
  return res.json({ ok: true });
}

// ── HTTPS 진입점 ─────────────────────────────────────────────────────────
exports.api = onRequest(
  { region: REGION, secrets: [SLACK_SIGNING_SECRET, SLACK_BOT_TOKEN], cors: false, maxInstances: 10, timeoutSeconds: 30 },
  async (req, res) => {
    const path = (req.path || '/').replace(/^\/api(?=\/|$)/, '') || '/';
    try {
      if (req.method === 'OPTIONS') {
        res.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
        res.set('Access-Control-Allow-Headers', 'Authorization,Content-Type');
        return res.status(204).send('');
      }
      if (path === '/health' && req.method === 'GET') {
        return res.json({ ok: true, slack: !!SLACK_BOT_TOKEN.value() && !!SLACK_CHANNEL_ID.value() });
      }
      if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method_not_allowed' });
      if (path === '/slack/commands') return await handleCommand(req, res);
      if (path === '/slack/interactions') return await handleInteraction(req, res);
      if (path === '/slack/share') return await handleShare(req, res);
      return res.status(404).json({ ok: false, error: 'not_found' });
    } catch (e) {
      logger.error('[api] 오류', e);
      if (!res.headersSent) res.status(500).json({ ok: false, error: 'internal' });
    }
  },
);

// ── 신기록 자동 알림 ─────────────────────────────────────────────────────
// 클라이언트는 런 정산 때 runs 문서와 players.stats.bestStage 갱신을 한 배치로 쓰므로,
// players 를 읽으면 이미 갱신된 값일 수 있다 → 런 문서의 prevBestStage(정산 직전 최고)와 비교한다.
exports.onRunCreated = onDocumentCreated(
  { document: 'runs/{runId}', region: REGION, secrets: [SLACK_BOT_TOKEN] },
  async (event) => {
    const run = event.data?.data();
    if (!run) return;
    const stage = Number(run.stageReached || 0);
    let prev = Number.isFinite(run.prevBestStage) ? Number(run.prevBestStage) : null;
    if (prev === null) {
      const p = await db.collection('players').doc(run.uid).get();
      prev = Number(p.data()?.stats?.bestStage || 0);
      if (prev >= stage) return; // 이미 같은 값으로 갱신됐으면 판정 불가 → 알리지 않음
    }
    if (stage < 3 || stage <= prev) return;
    const text = `🎉 *${esc(run.name || '수호대원')}* 님 신기록! 스테이지 *${prev}* → *${stage}*\n점수 *${fmt(run.score)}* · 외계인 처치 *${fmt(run.kills)}*`;
    await postToChannel(text.replace(/\*/g, ''), [
      section(text),
      actions(playButton('⚔️ 기록 깨러 가기')),
    ]);
  },
);
