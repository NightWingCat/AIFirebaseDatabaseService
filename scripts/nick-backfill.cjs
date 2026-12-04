// 닉네임 중복 방지 도입 전부터 플레이한 유저의 이름을 nicknames/{소문자} 에 등록 (이름 그대로 유지)
// + 선택: 랭킹 제외 계정 추가 (config/rankHidden)
// 사용: node scripts/nick-backfill.cjs [--hide 닉네임1,닉네임2]   (GOOGLE_APPLICATION_CREDENTIALS 필요)
const { client } = require('./sa-token.cjs');
(async () => {
  const { projectId: P, call } = await client();
  const base = `https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents`;
  const players = [];
  let page = '';
  do {
    const j = await call('GET', `${base}/players?pageSize=300${page ? `&pageToken=${page}` : ''}`);
    for (const d of j.documents || []) players.push({ uid: d.name.split('/').pop(), name: d.fields.name?.stringValue || '' });
    page = j.nextPageToken;
  } while (page);
  for (const p of players) {
    if (!p.name) continue;
    const key = p.name.trim().toLowerCase();
    try {
      // currentDocument.exists=false → 이미 있으면 건너뜀 (먼저 등록한 사람 우선)
      await call('PATCH', `${base}/nicknames/${encodeURIComponent(key)}?currentDocument.exists=false`, {
        fields: { uid: { stringValue: p.uid }, name: { stringValue: p.name }, at: { timestampValue: new Date().toISOString() } },
      });
      console.log('등록', p.name);
    } catch (e) {
      if (/409|ALREADY_EXISTS|FAILED_PRECONDITION|400/.test(e.message)) console.log('이미 있음', p.name);
      else throw e;
    }
  }
  const i = process.argv.indexOf('--hide');
  if (i > 0) {
    const names = process.argv[i + 1].split(',').map((s) => s.trim());
    const fields = {};
    for (const n of names) {
      const hit = players.filter((p) => p.name === n);
      if (hit.length !== 1) { console.log(`랭킹 제외: 「${n}」 계정 ${hit.length}개 — 건너뜀`); continue; }
      fields[hit[0].uid] = { stringValue: n };
    }
    const mask = Object.keys(fields).map((u) => `updateMask.fieldPaths=${encodeURIComponent(`uids.\`${u}\``)}`).join('&');
    if (mask) {
      await call('PATCH', `${base}/config/rankHidden?${mask}`, { fields: { uids: { mapValue: { fields } } } });
      console.log('랭킹 제외', Object.values(fields).map((f) => f.stringValue).join(', '));
    }
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
