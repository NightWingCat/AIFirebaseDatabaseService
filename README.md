# 🦖 코코비 수호대: 스페이스 새총

로비·코코·아빠·엄마 **코코비 가족**이 새총에 올라타고, 코코비 대륙을 침공한 외계 침공군의 기지·요새·모선을 부수는 **물리 새총 파괴 + 로그라이크** 웹 게임.

- 게임: https://kg-jsy-firebasedb.web.app (구글 로그인 → 일반 계정은 바로 게임, 관리자는 관리자/게임 선택)
- 관리자: https://kg-jsy-firebasedb.web.app/admin.html — **난이도 곡선 실시간 편집** · 랭킹 · 런 기록 · 사용자
- 설계서: [`docs/DESIGN.md`](docs/DESIGN.md) — 아키텍처 · 데이터 계약 · 난이도 공식 · 로그라이크/스킨/절차적 생성
- 정규화 SQL 스키마: [`docs/schema.sql`](docs/schema.sql) · Slack 설치: [`docs/SLACK.md`](docs/SLACK.md)

## 게임 요약

| 시스템 | 내용 |
|---|---|
| 새총 | 코코비 행성에서 멀리 떠 있는 **침공군 행성**을 향해 쏜다. 당기면 카메라가 목표까지 쭉 **줌아웃**하며 행성 중력까지 계산한 긴 궤적 + 착탄 조준경을 보여 주고, 날아가는 동안 총알을 따라가며 속도에 맞춰 줌 |
| 하늘길 아이템 | 궤적 주변 공중에 무작위 배치 — **부스터**(행성 쪽으로 틀며 가속) · **커지기**(덩치·파워 ×1.3, 최대 3배) · **자석**(4초 동안 주변 아이템 흡수) · **폭탄**(박힌 뒤 폭발 범위↑) · 별(점수·파워) · 운석(부서짐) |
| 행성 파괴 | 행성은 지층 셀로 되어 있어 총알이 속도×파워만큼 **파고들며 부수고**, 멈춘 자리에서 쾅! 터져 크레이터를 만든다. 지층 피해 일부가 **핵**으로 전해지고, 핵이 무너지면 히트스톱 · 슬로모션 · 섬광 · 충격파 · 파편으로 **대폭발** |
| 캐릭터 | 남은 발사만큼 새총 옆에 줄을 서고 통통 뛰어 셀프 장전(말풍선 대사). 스킬은 **조건 충족 시 자동 발동** — 로비(행성이 앞길 가까이 오면 번개 돌진 — 드릴처럼 관통) · 코코(행성 근처에서 행성 쪽으로 부채꼴 분열) · 아빠(첫 충돌에 지각 폭발) · 엄마(행성 권역에 들어오면 핵을 향해 로켓 부스터). 탭 / Space 로 미리 쓸 수도 있음 |
| 스킨 | 캐릭터마다 5종 × 5등급(노말·레어·미디엄·울트라·크리티컬) = 20종. 외형 + 공격/치명/스킬/크기 보너스. 골드로 **뽑기·구매·강화** |
| 로그라이크 | 런은 1스테이지부터, 실패하면 종료(골드는 적립). 클리어마다 **성장/크기/위력** 카드 3장 중 1장 |
| 절차적 생성 | `runSeed + stage` 시드로 행성 거리·높이·크기, 지층(나무/얼음/철/외계 합금 — 깊을수록 단단), 챕터별 행성 표면(화성·해왕성·수성·목성·토성…), 표면 수비대 · 궤도 UFO, 하늘길 아이템 배치. 10의 배수는 대장이 지키는 **보스 행성** |
| 난이도 | `config/difficulty` 계수 + 스테이지별 덮어쓰기. 관리자 페이지에서 저장하면 플레이 중인 클라이언트에 **다음 스테이지부터 즉시** 반영 |
| 랭킹·훈장 | 오늘(KST) / 최고 스테이지 / 최고 점수 / 처치 수 / 스킨 수집률, 훈장 17종 |
| 그래픽·사운드 | 키글 코코비 앱(우주 경찰 · 뱀파이어 · 공룡 · 습관 2)의 **스파인 캐릭터/외계인**, 배경, BGM 8곡, 효과음 35종, 훈장 이미지. 메뉴·HUD에서 효과음/배경음 따로 끄기 (설정 기억) |
| Slack | `/cocobi play·rank·me·link`, 결과 공유, 신기록 자동 알림 (Functions — Blaze 필요, [`docs/SLACK.md`](docs/SLACK.md)) |

## 구조

```
public/
  index.html              구글 로그인 + 관리자 선택
  service.html            게임
  admin.html              관리자 (난이도 곡선 편집기 · 랭킹 · 사용자)
  css/style.css · game.css · admin.css
  js/auth.js              Firebase 초기화 · 구글 로그인 · 관리자 판별
  js/firebase-config.js   웹 앱 설정 (npm run config)
  js/admin.js             관리자 페이지
  js/vendor/spine-canvas.js  spine-ts 3.8 런타임 (한글 이름 패치)
  assets/kigle/           키글 리소스 — 저장소에 없음, 아래 스크립트로 채움
  js/game/
    data.js               캐릭터 · 스킨 · 카드 · 업적 · 챕터 · 재질 · 외계인
    difficulty.js         난이도 공식 (게임·관리자 공용)
    rng.js                시드 PRNG (mulberry32)
    stagegen.js           절차적 스테이지 생성 (행성 · 지층 · 수비대 · 하늘길 아이템)
    engine.js             우주 물리(약한 중력 + 행성 인력) · 카메라 줌 · 새총 · 아이템 · 행성 파괴 · 스킬
    space.js              우주 배경 · 코코비 행성 · 부서지는 행성(오프스크린 캐시) · 아이템 · 이펙트 그리기
    draw.js               캐릭터(스파인 머리) · 외계인 · 말풍선 그리기 헬퍼
    sprites.js            스파인 리그 → 프레임 캐시 렌더
    audio.js              BGM 크로스페이드 · 효과음 (WebAudio)
    db.js                 Firestore 읽기/쓰기 (런 정산 · 스킨 · 랭킹 · Slack 코드)
    main.js               화면 흐름
functions/index.js        Slack API (슬래시 커맨드 · 인터랙션 · 공유 · 신기록 트리거)
slack/manifest.yml        Slack 앱 매니페스트
firestore.rules           보안 규칙 (관리자 이메일은 여기서만)
tests/                    로컬 스모크 테스트 · space-harness.js(숨은 창에서 틱 수동 구동) (배포 안 됨)
```

## 키글 리소스

캐릭터·배경·사운드는 회사 리소스라 **공개 저장소에 올리지 않습니다**(`.gitignore`). 키글 서버(`키글_메인`)를 마운트한 뒤 배포 전에 채웁니다. 없으면 게임은 기존 벡터 그림·무음으로 동작합니다.

```bash
./scripts/fetch-kigle-assets.sh   # → public/assets/kigle (약 12MB, 우주 행성·아이템 이미지 포함)
```

## 비공개키(서비스 계정) · 배포

비공개키는 **저장소 밖**에 둡니다(`.gitignore`에 `.secret/`, `*-firebase-adminsdk-*.json`).

```bash
export GOOGLE_APPLICATION_CREDENTIALS=~/Downloads/kg-jsy-firebaseDB/.secret/<kg-jsy-firebasedb-firebase-adminsdk-….json>
npm run deploy            # Firestore 규칙 + Hosting
npm run deploy:functions  # Slack Functions (Blaze 요금제 필요)
```

## 로컬 테스트

```bash
python3 -m http.server 5178
```

- `http://localhost:5178/tests/smoke.html?stage=10&seed=7` — 로그인 없이 엔진만 (콘솔에서 `fire(-110, 20)`, `g.useSkill()`)
- `http://localhost:5178/tests/service.html` — 가짜 로그인으로 메뉴·뽑기·훈장 등 전체 화면
- `http://localhost:5178/tests/sprites.html` — 스파인 리그 확인용
- `http://localhost:5178/tests/admin.html` — 가짜 인증/Firestore 로 관리자 편집기 확인
- 관리자 계정이면 `service.html?stage=N&seed=S` 로 특정 스테이지 미리 플레이 (기록 안 남음)
