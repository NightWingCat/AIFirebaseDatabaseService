# kg-jsy-firebasedb — Firebase 임시 사이트

Firebase(`kg-jsy-firebasedb`)에 연결된 **더미 사이트**입니다. 구글 로그인을 기본으로 하고, 관리자/일반 계정을 나눠 보냅니다.

- 사이트: https://kg-jsy-firebasedb.web.app
- 콘솔: https://console.firebase.google.com/project/kg-jsy-firebasedb/overview

## 로그인 흐름

| 계정 | 로그인 후 |
|---|---|
| 관리자 (`letell1993@gmail.com`) | 선택 화면 → **관리자 페이지** 또는 **서비스 이용하기** |
| 그 밖의 구글 계정 | 바로 **서비스 이용하기**로 이동 |

- 관리자 이메일은 브라우저 코드에 없고 `firestore.rules`의 `isAdmin()`에서만 검증합니다.
  클라이언트는 관리자만 읽을 수 있는 `admin/probe` 읽기가 통과하는지로 관리자를 판별합니다.
- 로그인하면 `users/{uid}`에 이메일·이름·마지막 로그인 시각을 남깁니다(본인만 쓰기, 관리자는 전체 읽기).
- 관리자가 아닌 계정이 `/admin.html`에 들어오면 `/service.html`로, 로그인하지 않으면 `/`로 돌려보냅니다.

## 구조

```
public/
  index.html            구글 로그인 + 관리자 선택 화면
  service.html          서비스(임시)
  admin.html            관리자 페이지(임시) + users 목록(DB 연결 확인)
  css/style.css         Kigle 디자인 토큰 기반 공통 스타일
  js/auth.js            Firebase 초기화 · 구글 로그인 · 관리자 판별
  js/firebase-config.js 웹 앱 설정 (npm run config 로 생성)
scripts/
  sa-token.cjs          서비스 계정 비공개키 → 액세스 토큰
  fetch-web-config.cjs  웹 앱 설정 받아 firebase-config.js 생성
  deploy-rules.cjs      Firestore 보안 규칙 배포
firestore.rules         보안 규칙 (관리자 이메일은 여기서만)
firebase.json           Hosting 설정 (site: kg-jsy-firebasedb)
```

## 비공개키(서비스 계정) 연결

비공개키는 **저장소 밖**에 둡니다. 절대 커밋하지 마세요(`.gitignore`에 `.secret/`, `*-firebase-adminsdk-*.json` 포함).

```bash
export GOOGLE_APPLICATION_CREDENTIALS=~/Downloads/kg-jsy-firebaseDB/.secret/<kg-jsy-firebasedb-firebase-adminsdk-….json>
```

새 키가 필요하면: 콘솔 → 프로젝트 설정 → 서비스 계정 → **새 비공개 키 생성**.

## 배포

```bash
npm run config          # (처음 한 번) 웹 앱 설정 → public/js/firebase-config.js
npm run deploy          # Firestore 규칙 + Hosting(web.app) 배포
npm run deploy:hosting  # Hosting 만
npm run deploy:rules    # 규칙만
```

모두 `GOOGLE_APPLICATION_CREDENTIALS`의 서비스 계정으로 실행되므로 `firebase login`이 필요 없습니다.

## Firebase 프로젝트 설정 (완료된 상태)

- Authentication: Google 로그인 사용 설정
- Firestore: `(default)`, `asia-northeast3`(서울), 프로덕션 모드 + `firestore.rules`
- Hosting: `kg-jsy-firebasedb.web.app`
- 웹 앱: `kg-jsy-firebasedb-web`
