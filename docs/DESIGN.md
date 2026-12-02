# 코코비 수호대: 스페이스 새총 — 설계서

> 코코비 공룡들이 통통한 "공룡볼"이 되어 새총에 올라타고, 코코비 대륙을 침공한 외계 침공군의 기지·요새·모선을 부수는 **물리 새총 파괴 + 로그라이크** 웹 게임.
> 구글 로그인 · Firestore · Firebase Hosting(web.app) · Slack 연동.

---

## 0. 핵심 설계 결정과 근거

| 결정 | 선택 | 근거 |
|---|---|---|
| 런타임 DB | **Cloud Firestore** (이미 연결된 `kg-jsy-firebasedb`) | 구글 로그인·보안 규칙·Hosting이 이미 붙어 있다. `onSnapshot`으로 **관리자 난이도 수정이 플레이 중인 클라이언트에 즉시 반영**된다(요구사항 4의 "실시간/즉시 수정"을 서버 없이 충족). |
| 정규화 스키마 | `docs/schema.sql` (PostgreSQL DDL) 을 **정본 논리 모델**로 두고 Firestore 컬렉션에 1:1 매핑 | 요구사항의 "정규화된 SQL/ORM 스키마"를 만족하면서, 나중에 Cloud SQL/Supabase로 옮길 때 그대로 쓸 수 있다. Firestore 쪽은 읽기 비용을 줄이려 랭킹·일일 점수만 의도적으로 비정규화(집계 문서)한다. |
| 물리 엔진 | **Matter.js 0.19** (CDN) + 직접 그리는 Canvas 렌더러 | 2D 강체·충돌·관절이 검증됨. 렌더러는 직접 그려 공룡볼·외계인·재질 질감을 IP 감성에 맞춘다(외부 이미지 0장). |
| 빌드 | **빌드 없음** — ES Module + CDN | 기존 사이트와 같은 방식. `npm run deploy` 한 번이면 배포. |
| 난이도 | **수식 + 계수(DB)** + 스테이지별 오버라이드(DB) | 코드 하드코딩 없이 관리자 페이지에서 계수만 바꾸면 곡선 전체가 바뀐다. 특정 스테이지만 튀게 하고 싶으면 오버라이드. |
| 절차적 생성 | **시드 PRNG(mulberry32)** — `runSeed + stageNumber` | 같은 시드 = 같은 맵(재현·디버깅·관리자 미리보기). 런마다 시드가 달라 매번 새 맵. |
| 랜드마크 | `LANDMARKS[stageNumber]` 레지스트리 | 보스/핵심 구간은 손으로 만든 패턴을 끼워 넣고, 나머지는 절차적. 레지스트리에 항목만 추가하면 확장. |
| Slack | **Cloud Functions 2세대 `api`** (asia-northeast3) — 슬래시 커맨드·인터랙션·공유·신기록 알림 | 슬래시 커맨드는 HTTPS 엔드포인트가 필요하다. Functions는 **Blaze 요금제**가 필요하므로 코드·매니페스트는 준비해 두고, 업그레이드 후 한 줄로 배포한다. 그 전에는 게임의 "Slack 공유"가 공유 문구 복사로 자동 대체된다. |
| 치트 방지 | 1단계: 보안 규칙으로 형식·단조 증가 강제 / 2단계(Blaze 후): 런 정산을 Functions로 이전 | 사내 경쟁용 MVP에서는 규칙 수준으로 충분. 외부 공개 시 2단계 적용. |

---

## 1. 시스템 아키텍처

```
 ┌──────────── Browser (kg-jsy-firebasedb.web.app) ────────────┐
 │ index.html  구글 로그인 → 관리자: 선택 / 일반: 바로 게임      │
 │ service.html  게임 (Matter.js 물리 + Canvas 렌더)            │
 │   js/game/data.js        캐릭터·스킨·카드·업적·스토리 정의   │
 │   js/game/difficulty.js  난이도 공식 (게임·관리자 공용)      │
 │   js/game/stagegen.js    시드 기반 절차적 스테이지 생성       │
 │   js/game/engine.js      새총·물리·데미지·스킬·렌더링        │
 │   js/game/db.js          Firestore 읽기/쓰기 (런 정산 등)    │
 │   js/game/main.js        화면 흐름 (메뉴·런·카드·결과·상점)  │
 │ admin.html  난이도 곡선 편집(실시간) · 랭킹 · 사용자         │
 └───────────────┬──────────────────────────────┬──────────────┘
                 │ Firestore SDK (규칙으로 보호)  │ fetch /api/** (ID 토큰)
          ┌──────▼──────┐                 ┌─────▼──────────────────────┐
          │  Firestore  │◄────────────────│ Cloud Functions `api`       │
          │ (서울 리전) │  Admin SDK      │  /api/slack/commands        │
          └─────────────┘                 │  /api/slack/interactions    │
                                          │  /api/slack/share           │
                                          │  onDocumentCreated(runs/*)  │──► Slack
                                          └─────────────────────────────┘
```

---

## 2. 데이터 계약 (Firestore ↔ SQL)

정본 DDL: [`schema.sql`](schema.sql). Firestore 경로와 필드는 아래가 **계약**이다(게임·관리자·Functions 공용).

| SQL 테이블 | Firestore 경로 | 필드 | 쓰기 권한 |
|---|---|---|---|
| `users` | `users/{uid}` | uid, email, name, photoURL, lastLoginAt | 본인 |
| `players` (1:1 users) | `players/{uid}` | uid, name, gold(int≥0), equipped{charId: skinId}, stats{bestStage, bestScore, totalKills, totalRuns, totalScore}, createdAt, updatedAt | 본인 |
| `characters` / `skins` (마스터) | 코드 `js/game/data.js` | — | 배포 |
| `player_skins` | `players/{uid}/skins/{skinId}` | skinId, charId, grade, level(1~5), obtainedAt | 본인 |
| `runs` | `runs/{runId}` | uid, name, seed, startedAt, endedAt, stageReached, score, kills, goldEarned, cards[cardId], result('fail'\|'quit') | 본인 생성만(수정 불가) |
| `run_cards` | `runs/{runId}.cards` 배열 | — | — |
| `achievements` (마스터) | 코드 `data.js` | — | — |
| `player_achievements` | `players/{uid}/achievements/{achId}` | achId, at | 본인 생성만 |
| `rankings` (집계 뷰) | `rankings/{uid}` | uid, name, bestStage, bestScore, totalKills, skinCount, skinRate(0~1), updatedAt | 본인, 기록은 감소 불가 |
| `daily_scores` | `daily/{yyyymmdd}/scores/{uid}` (KST) | uid, name, score, stage, at | 본인, 점수 증가만 |
| `difficulty_config` | `config/difficulty` | §4 구조 + updatedAt, updatedBy | 관리자 |
| `slack_link_codes` | `slackLinkCodes/{code}` | uid, name, expiresAt | 본인 생성 / Functions 소비 |
| `slack_users` | `slackUsers/{slackUserId}` | uid, slackTeamId, linkedAt | Functions 전용 |

---

## 3. 캐릭터 · 스킬 · 스킨

### 3.1 코코비 수호대 (공룡볼)

| id | 이름 | 타입 | 탭/스페이스 스킬 | 패시브 |
|---|---|---|---|---|
| `lobi` | 로비 | 돌진/관통 | **돌진**: 현재 진행 방향으로 1.8배 가속 + 1.2초간 관통(블록을 뚫으며 지나감) | 관통 시 속도 감소 적음 |
| `coco` | 코코 | 분열/확산 | **3갈래 분열**: ±14° 로 작은 공룡볼 3개로 나뉨 | 분열탄 크기 70% |
| `papa` | 아빠 | 폭발/충격파 | **쿵!**: 반경 130 광역 폭발, 거리 감쇠 데미지 + 밀어내기 | 무겁다(질량 1.6배) |
| `mama` | 엄마 | 가속/부스터 | **부스터 돌격**: 포인터(또는 진행) 방향으로 재조준 후 2.2배 가속 | 공중 체공 길다(공기저항↓) |

> 캐릭터 이름·색은 `data.js`의 `CHARACTERS` 한 곳에서 바꾼다(IP 가이드에 맞춰 교체 가능).

### 3.2 5단계 스킨

캐릭터마다 등급별 1종씩 **5종**(총 20종). 노말은 기본 보유.

| 등급 | 공격력 | 치명타 확률 | 치명타 배율 | 특수 | 뽑기 확률 | 직접 구매 |
|---|---|---|---|---|---|---|
| 노말 Normal | +0% | +0% | +0 | — | 45% | 기본 |
| 레어 Rare | +8% | +3% | +0.1 | 반짝 꼬리 | 30% | 800G |
| 미디엄 Medium | +15% | +6% | +0.2 | 스킬 위력 +10% | 15% | 2,000G |
| 울트라 Ultra | +25% | +10% | +0.3 | 스킬 위력 +20%, 크기 +5% | 8% | 5,000G |
| 크리티컬 Critical | +40% | +15% | +0.5 | 스킬 위력 +30%, 크기 +10%, 오라 | 2% | 12,000G |

- **뽑기** 300G. 중복이면 그 스킨 **레벨 +1**(최대 5), 이미 5레벨이면 100G 환급.
- **강화** 레벨 L→L+1 비용 = `max(150, 직접구매가 × 0.25) × L`, 레벨당 공격력 +4%.
- 최종 공격 배율 = `(1 + 스킨공격 + 0.04×(레벨-1)) × 런 카드 배율`.

---

## 4. 난이도 곡선 (관리자 편집 · `config/difficulty`)

### 4.1 기호

- `s` = stageNumber (1부터), `L` = chapterLength(기본 10)
- 챕터 `c = ceil(s / L)`, 챕터 내 위치 `p = ((s-1) mod L) / (L-1)` (0~1)
- 보스 스테이지: `s mod L == 0`

### 4.2 공식

```
W(c)     = chapterWeights[c-1]                       (배열 길이를 넘으면 마지막 값 × (1+chapterGrowth)^(초과 챕터 수))
wave(s)  = 1 + sawtooth × (p − 0.5)                   (챕터 초반은 살짝 쉽게, 후반은 살짝 어렵게 — "숨 돌림")
grow(k)  = base × (1 + linear×(s−1) + power×(s−1)^exp) (k = enemyHp | blockHp)

적 체력 배율     enemyHp(s)   = grow(enemyHp) × W(c) × wave(s) × (보스 ? boss.hpMult : 1)
구조물 내구 배율 blockHp(s)   = grow(blockHp) × W(c) × wave(s)
외계인 수        aliens(s)    = clamp(round((alienCount.base + alienCount.perStage×(s−1)) × √W(c)), 1, alienCount.max) (+ 보스면 boss.escorts)
구조물 수(밀도)  structures(s)= clamp(round(density.base + density.perStage×(s−1)), 1, density.max)
보상 골드        gold(s)      = round(gold.base × (1 + gold.linear×(s−1)) × (보스 ? boss.goldMult : 1))
발사 수          shots(s)     = shots.base (+ 런 카드 보너스)
재질 해금        wood ≥1 · ice ≥ materials.ice · iron ≥ materials.iron · alloy ≥ materials.alloy
```

`overrides["s"]` 에 `{enemyHp, blockHp, aliens, structures, gold, shots}` 중 아무거나 넣으면 그 스테이지만 계산값 대신 사용.

### 4.3 기본값과 이유

```json
{
  "chapterLength": 10,
  "chapterWeights": [1.0, 1.15, 1.32, 1.52, 1.75],
  "chapterGrowth": 0.15,
  "sawtooth": 0.25,
  "enemyHp":   { "base": 1.0, "linear": 0.06, "power": 0.012, "exp": 1.6 },
  "blockHp":   { "base": 1.0, "linear": 0.05, "power": 0.010, "exp": 1.5 },
  "alienCount":{ "base": 2,   "perStage": 0.35, "max": 14 },
  "density":   { "base": 2,   "perStage": 0.18, "max": 7 },
  "gold":      { "base": 40,  "linear": 0.08 },
  "shots":     { "base": 4 },
  "boss":      { "hpMult": 2.5, "goldMult": 3, "escorts": 2 },
  "materials": { "ice": 4, "iron": 11, "alloy": 21 },
  "overrides": {}
}
```

- **선형 + 약한 거듭제곱**: 초반 10스테이지는 거의 선형(카드 강화 속도 ≈ 적 성장 속도라 "쭉쭉 뚫리는" 쾌감), 20스테이지 이후 거듭제곱 항이 커져 카드 조합 없이는 막히는 벽이 생긴다. 예: 적 체력 s=1 → 1.0, s=10 → 약 1.8, s=20 → 약 3.4, s=30 → 약 5.6.
- **챕터 가중치 + 톱니(sawtooth)**: 보스를 깬 직후 새 챕터 1스테이지는 살짝 쉬워져(`wave` 0.875) 성장 체감을 주고, 챕터 후반으로 갈수록 압박이 커진다.
- **외계인 수는 √W**: 체력과 수가 같이 곱으로 늘면 너무 가팔라서 수는 완만하게.
- **골드 8%/스테이지**: 5스테이지 런이면 ≈ 230G(뽑기 1회 근처), 15스테이지 런이면 ≈ 1,000G+보스 보너스 — "한 판 더"를 부르는 속도.

---

## 5. 로그라이크 런

```
[런 시작] seed = random32 → s = 1
  └► 스테이지 생성(seed, s, 난이도(s)) → 발사 shots(s)+보너스
       ├ 외계인 전멸 → 클리어: 점수 + 골드(gold(s) + 남은 발사×보너스) → **카드 3장 중 1장 선택** → s+1
       └ 발사 소진 & 외계인 남음 → 런 종료(실패)
[런 종료] 골드 적립(실패해도 획득분은 유지 — 메타 성장) · runs 기록 · stats/랭킹/일일점수/업적 반영 · Slack 신기록 알림
```

### 5.1 강화 카드 (스택 가능)

| 분류 | 카드 | 효과 |
|---|---|---|
| 캐릭터 성장 | 추가 장전 | 스테이지당 발사 +1 |
| | 스킬 숙련 | 스킬 위력 +25% |
| | 관통탄 | 모든 공룡볼 관통 +1 (블록 1개를 부수고도 속도 유지) |
| | 강한 고무줄 | 발사 속도 +10% |
| | 연속 스킬 (희귀) | 스킬을 한 번 더 발동 가능 |
| | 캐릭터 전용 | 코코 분열 +2발 / 아빠 폭발 반경 +30% / 로비 돌진 시간 +50% / 엄마 부스터 +30% |
| 크기 | 몸집 키우기 | 탄환 크기 +15% (질량↑ → 파괴력↑) |
| | 거대화 (희귀) | 탄환 크기 +30% |
| 위력 | 힘 세지기 | 공격력 +20% |
| | 급소 노리기 | 치명타 확률 +6% |
| | 치명적인 한 방 | 치명타 배율 +0.4 |
| | 충격파 | 모든 공룡볼 착탄 시 소형 충격파(반경 50) |

카드 3장은 시드 PRNG로 뽑되 **분류가 겹치지 않게**(성장/크기/위력 각 1장 우선) 뽑아 선택의 의미를 만든다. 희귀 카드 확률 15%.

### 5.2 점수

- 외계인 처치: `500 × enemyHp(s)` (보스 `5000 × …`) · 블록 파괴: 나무 50 / 얼음 80 / 철 150 / 합금 250
- 스테이지 클리어: `1000 × s` + 남은 발사 1발당 `1500`
- 치명타 발생 시 그 타격 점수 ×1.5

---

## 6. 절차적 스테이지 생성

```
rng = mulberry32(hash(runSeed, s))
1) 랜드마크 레지스트리에 s(또는 보스 규칙)가 있으면 그 패턴 생성 후 3)으로
2) structures(s) 개의 구조물을 x∈[820,1540] 구간에 rng로 간격 배치
   패턴: tower(층 1~4, 기둥2+보) · pyramid · bunker(낮고 넓음) · pillar(높은 기둥) · bridge(두 탑 사이 다리)
   층 수·폭은 rng + 밀도, 재질은 해금된 재질 가중치(후반일수록 단단한 재질↑)
3) aliens(s) 마리를 "구조물 층 위/안" 슬롯에 우선 배치, 남으면 땅·부유 플랫폼(챕터 3+)에
   외계인 종류: 슬라임(기본) · 드론(부유, ch2+) · 로봇(장갑 2배, ch3+) · 보스
4) 발사대 지형: rng로 새총 언덕 높이 0~60, 지면 굴곡 약간 (ch2+)
```

보스 랜드마크(기본): `10n` 스테이지 = **모선 코어** — 합금 요새 + 중앙 거대 외계인(체력 ×boss.hpMult) + 호위.

---

## 7. 랭킹 · 훈장/업적

- **랭킹 탭**: 최고 스테이지 / 최고 점수 / 외계인 처치 수 / 스킨 수집률 — `rankings` 를 각 필드로 정렬. **오늘의 랭킹**은 `daily/{KST 날짜}/scores`.
- **훈장(업적)**: 첫 클리어, 스테이지 5/10/20/30 돌파, 첫 보스 격파, 처치 100/500/2000, 단일 런 점수 5만/20만, 스킨 5/10/20종, 크리티컬 스킨 획득, 한 발로 3마리 처치(멀티킬), 발사 1발 남기고 클리어 등. 런 종료 시 클라이언트가 판정해 `players/{uid}/achievements` 에 기록.

---

## 8. Slack 연동

| 기능 | 방식 |
|---|---|
| 게임 링크 공유 / 유입 | `/cocobi play` → 실행 버튼 메시지(채널 공개) |
| 오늘의 랭킹 | `/cocobi rank` (+ 버튼 "전체 랭킹") — `daily/{오늘}/scores` 상위 10 |
| 내 스킨/훈장 | `/cocobi me` — 연결된 계정의 장착 스킨·수집률·훈장 (본인에게만) |
| 계정 연결 | 게임 메뉴 "Slack 연결" → 6자리 코드 발급(`slackLinkCodes`, 10분) → `/cocobi link 123456` |
| 클리어/신기록 공유 | 게임 결과 화면 "Slack에 자랑하기" → `POST /api/slack/share` (ID 토큰) |
| 신기록 자동 알림 | `runs` 생성 트리거: 개인 최고 스테이지 갱신이면 채널에 알림 |

보안: Slack 요청은 **Signing Secret(HMAC-SHA256, 5분 타임스탬프)** 검증, 게임 → API는 **Firebase ID 토큰** 검증. 비밀값은 Secret Manager(`SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN`), 채널은 `SLACK_CHANNEL_ID`.
자세한 설치: [`SLACK.md`](SLACK.md).
