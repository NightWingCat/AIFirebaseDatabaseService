// Firestore 보안 규칙 배포 (Rules API 직접 호출)
// 사용: npm run deploy:rules   (GOOGLE_APPLICATION_CREDENTIALS 필요)
const fs = require('fs');
const path = require('path');
const { client } = require('./sa-token.cjs');

(async () => {
  const { projectId: P, call } = await client();
  const content = fs.readFileSync(path.join(__dirname, '../firestore.rules'), 'utf8');
  const rs = await call('POST', `https://firebaserules.googleapis.com/v1/projects/${P}/rulesets`, {
    source: { files: [{ name: 'firestore.rules', content }] },
  });
  const name = `projects/${P}/releases/cloud.firestore`;
  try {
    await call('PATCH', `https://firebaserules.googleapis.com/v1/${name}`, { release: { name, rulesetName: rs.name } });
  } catch (e) {
    if (!/404/.test(e.message)) throw e;
    await call('POST', `https://firebaserules.googleapis.com/v1/projects/${P}/releases`, { name, rulesetName: rs.name });
  }
  console.log(`Firestore 보안 규칙 배포 완료 — ${rs.name.split('/').pop()}`);
})().catch((e) => { console.error('규칙 배포 실패:', e.message); process.exit(1); });
