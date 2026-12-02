// Firebase 웹 앱 설정을 Management API 로 받아 public/js/firebase-config.js 로 저장
// 사용: npm run config   (GOOGLE_APPLICATION_CREDENTIALS 필요)
const fs = require('fs');
const path = require('path');
const { client } = require('./sa-token.cjs');

(async () => {
  const { projectId: P, call } = await client();
  const list = await call('GET', `https://firebase.googleapis.com/v1beta1/projects/${P}/webApps`);
  const app = (list.apps || []).find((a) => a.state === 'ACTIVE');
  if (!app) throw new Error('등록된 웹 앱이 없습니다. 콘솔 > 프로젝트 설정 > 내 앱에서 웹 앱을 추가하세요.');
  const cfg = await call('GET', `https://firebase.googleapis.com/v1beta1/${app.name}/config`);
  const out = {
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    appId: cfg.appId,
  };
  const file = path.join(__dirname, '../public/js/firebase-config.js');
  fs.writeFileSync(file,
    '// Firebase 웹 앱 설정 (웹 apiKey는 공개용 식별자 — 접근 제어는 Firestore 보안 규칙이 담당)\n'
    + '// scripts/fetch-web-config.cjs 로 생성\n'
    + `export const firebaseConfig = ${JSON.stringify(out, null, 2)};\n`);
  console.log(`웹 설정 저장 완료 — ${app.displayName || app.appId} → public/js/firebase-config.js`);
})().catch((e) => { console.error('웹 설정 가져오기 실패:', e.message); process.exit(1); });
