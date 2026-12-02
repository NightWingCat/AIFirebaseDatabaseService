# Slack 연동 설치 가이드

코코비 수호대의 Slack 기능은 Cloud Functions 2세대 함수 `api`(asia-northeast3)와 Firestore 트리거 `onRunCreated` 로 동작합니다. 코드는 [`functions/index.js`](../functions/index.js), 앱 매니페스트는 [`slack/manifest.yml`](../slack/manifest.yml) 입니다.

| 기능 | 경로 / 명령 |
|---|---|
| 게임 링크 공유 | `/cocobi play` (채널 공개 메시지 + 출격 버튼) |
| 오늘의 랭킹 | `/cocobi rank` + 버튼 "전체 랭킹(최고 스테이지)" |
| 내 스킨·훈장 | `/cocobi me` (나만 보기) |
| 계정 연결 | 게임 메뉴 *Slack 연결* → 6자리 코드 → `/cocobi link 123456` |
| 클리어/신기록 공유 | 게임 결과 화면 "Slack에 자랑하기" → `POST /api/slack/share` |
| 신기록 자동 알림 | `runs/{runId}` 생성 시 개인 최고 스테이지(3 이상) 갱신이면 채널 알림 |

---

## 1. Blaze 요금제로 업그레이드 (필수)

Slack 슬래시 커맨드와 버튼은 **공개 HTTPS 엔드포인트**로 요청을 보냅니다. Firebase 에서 그 엔드포인트를 만들려면 Cloud Functions 가 필요하고, Cloud Functions(+ Secret Manager)는 **Blaze(종량제) 요금제에서만 배포**할 수 있습니다.
사내 규모 사용량이면 무료 할당량 안에서 대부분 0원이지만, 결제 계정 연결은 프로젝트 소유자가 직접 해야 합니다.

콘솔 → 프로젝트 `kg-jsy-firebasedb` → 왼쪽 아래 **업그레이드** → Blaze 선택 → 결제 계정 연결. (예산 알림을 1~5달러로 걸어 두는 것을 권장합니다.)

## 2. Slack 앱 만들기

1. https://api.slack.com/apps → **Create New App** → **From an app manifest**
2. 워크스페이스 선택 → [`slack/manifest.yml`](../slack/manifest.yml) 내용을 YAML 탭에 붙여넣기 → Create
3. **Install to Workspace** → 허용
4. 값 두 개를 복사해 둡니다.
   - *Basic Information → App Credentials → **Signing Secret***
   - *OAuth & Permissions → **Bot User OAuth Token*** (`xoxb-…`)
5. 알림을 받을 채널의 **채널 ID**(채널 이름 클릭 → 맨 아래 `C0…`)를 복사합니다. 공개 채널이면 `chat:write.public` 덕분에 봇 초대 없이도 글을 쓸 수 있고, 비공개 채널이면 `/invite @코코비 수호대` 로 초대하세요.

## 3. 시크릿·설정 등록

모든 명령은 서비스 계정 비공개키로 실행합니다(`firebase login` 불필요).

```bash
export GOOGLE_APPLICATION_CREDENTIALS=~/Downloads/kg-jsy-firebaseDB/.secret/<kg-jsy-firebasedb-firebase-adminsdk-….json>
```

```bash
npx -y firebase-tools@14 functions:secrets:set SLACK_SIGNING_SECRET --project kg-jsy-firebasedb
```

```bash
npx -y firebase-tools@14 functions:secrets:set SLACK_BOT_TOKEN --project kg-jsy-firebasedb
```

(각 명령이 값을 물어보면 2단계에서 복사한 값을 붙여넣습니다. 값은 Secret Manager 에만 저장되고 저장소·브라우저에는 남지 않습니다.)

채널 ID 는 비밀값이 아니므로 `functions/.env` 에 둡니다(커밋해도 무방, 원하면 `.env.local` 사용).

```bash
echo "SLACK_CHANNEL_ID=C0XXXXXXXXX" > functions/.env
```

> 서비스 계정에 Secret Manager 권한이 없다는 오류가 나면, Google Cloud 콘솔 IAM 에서 `firebase-adminsdk-fbsvc@kg-jsy-firebasedb.iam.gserviceaccount.com` 에 **Secret Manager 관리자**, **Cloud Functions 관리자**, **서비스 계정 사용자**, **Cloud Build 편집자**, **Artifact Registry 관리자** 역할을 추가하세요.

## 4. firebase.json 에 추가할 내용

`hosting` 안에 `rewrites` 를, 최상위에 `functions` 블록을 추가합니다.

```json
{
  "hosting": {
    "rewrites": [
      {
        "source": "/api/**",
        "function": { "functionId": "api", "region": "asia-northeast3" }
      }
    ]
  },
  "functions": [
    {
      "source": "functions",
      "codebase": "default",
      "ignore": ["node_modules", ".git", "*.local"]
    }
  ]
}
```

> Hosting rewrite 는 함수가 실제로 배포된 뒤에 추가해야 Hosting 배포가 실패하지 않습니다. 그래서 순서는 **함수 배포 → rewrite 추가 → Hosting 배포** 입니다.

## 5. 배포

```bash
cd functions && npm install && cd ..
```

```bash
npx -y firebase-tools@14 deploy --only functions --project kg-jsy-firebasedb --non-interactive --force
```

```bash
npm run deploy:hosting
```

확인: `https://kg-jsy-firebasedb.web.app/api/health` → `{"ok":true,"slack":true}`

## 6. 계정 연결 흐름

```
게임(구글 로그인) ─ 메뉴 "Slack 연결" ─► slackLinkCodes/{6자리} { uid, name, expiresAt(+10분) }  (본인만 생성)
Slack  /cocobi link 123456 ─► api: 코드 확인(만료 검사) ─► slackUsers/{SlackUserId} { uid, slackTeamId, linkedAt } 기록, 코드 삭제
Slack  /cocobi me ─► slackUsers → players/{uid} · skins · achievements 조회 → 나만 보기 메시지
```

- 코드는 한 번 쓰면 지워지고 10분이 지나면 무효입니다.
- `slackUsers`, `slackThrottle` 컬렉션은 Functions(Admin SDK) 전용이라 클라이언트 규칙에서는 모두 막아 둡니다.
- 신기록 알림은 런 문서의 `prevBestStage`(정산 직전 개인 최고 스테이지)와 `stageReached` 를 비교합니다. **게임 클라이언트는 `runs` 문서에 `prevBestStage` 를 꼭 함께 기록**해야 합니다.

## 7. 테스트 체크리스트

- [ ] `/api/health` 가 `{"ok":true,"slack":true}` 를 돌려준다
- [ ] `/cocobi help` → 명령어 목록 (나만 보기)
- [ ] `/cocobi play` → 채널에 출격 버튼 메시지, 버튼이 게임을 연다
- [ ] `/cocobi rank` → 오늘의 랭킹(없으면 안내 문구), "전체 랭킹" 버튼 → 최고 스테이지 TOP10
- [ ] `/cocobi me` (연결 전) → 연결 방법 안내
- [ ] 게임 "Slack 연결" → 코드 → `/cocobi link 코드` → 연결 성공, 같은 코드 재사용 시 실패
- [ ] `/cocobi me` (연결 후) → 장착 스킨·수집률·훈장 수
- [ ] 게임 결과 "Slack에 자랑하기" → 채널 메시지, 30초 안에 다시 누르면 429
- [ ] 스테이지 3 이상 신기록으로 런 종료 → 채널에 신기록 알림
- [ ] 서명이 틀린 요청(curl 로 직접 POST) → 401
