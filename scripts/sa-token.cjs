// 서비스 계정(비공개키) JSON 으로 Google OAuth 액세스 토큰 발급 — 외부 패키지 없이 Node 내장 crypto 만 사용
// 키 경로: GOOGLE_APPLICATION_CREDENTIALS (저장소 밖 .secret/ 에 둔다. 절대 커밋하지 말 것)
const fs = require('fs');
const crypto = require('crypto');

function loadServiceAccount() {
  const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!keyPath) {
    console.error('GOOGLE_APPLICATION_CREDENTIALS 에 서비스 계정 JSON 경로를 지정하세요.');
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(keyPath, 'utf8'));
}

async function accessToken(sa) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: sa.token_uri, iat: now, exp: now + 600,
  })}`;
  const jwt = `${unsigned}.${crypto.sign('RSA-SHA256', Buffer.from(unsigned), sa.private_key).toString('base64url')}`;
  const res = await fetch(sa.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });
  const t = await res.json();
  if (!t.access_token) throw new Error(`토큰 발급 실패: ${t.error} ${t.error_description || ''}`);
  return t.access_token;
}

// 인증된 JSON API 호출기
async function client() {
  const sa = loadServiceAccount();
  const tk = await accessToken(sa);
  const call = async (method, url, body) => {
    const r = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    const j = text ? JSON.parse(text) : {};
    if (!r.ok) throw new Error(`${r.status} ${j.error?.message || text}`);
    return j;
  };
  return { sa, projectId: sa.project_id, call };
}

module.exports = { client };
