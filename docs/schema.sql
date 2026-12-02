-- =====================================================================
-- 코코비 수호대: 스페이스 새총 — 정본 논리 스키마 (PostgreSQL 15+)
-- 런타임은 Firestore 이지만, 이 DDL 이 정규화된 "정본 모델"이다.
-- Firestore 경로 매핑은 docs/DESIGN.md §2 참고.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. 사용자 / 플레이어
-- ---------------------------------------------------------------------

-- 구글 로그인 계정 (Firestore: users/{uid})
CREATE TABLE users (
  uid            TEXT PRIMARY KEY,                       -- Firebase Auth uid
  email          TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL DEFAULT '',
  photo_url      TEXT NOT NULL DEFAULT '',
  is_admin       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 게임 진행 상태, users 와 1:1 (Firestore: players/{uid})
CREATE TABLE players (
  uid            TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
  name           TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 30),
  gold           INTEGER NOT NULL DEFAULT 0 CHECK (gold >= 0),
  -- 누적 통계 (stats{} 맵)
  best_stage     INTEGER NOT NULL DEFAULT 0 CHECK (best_stage >= 0),
  best_score     BIGINT  NOT NULL DEFAULT 0 CHECK (best_score >= 0),
  total_kills    INTEGER NOT NULL DEFAULT 0 CHECK (total_kills >= 0),
  total_runs     INTEGER NOT NULL DEFAULT 0 CHECK (total_runs >= 0),
  total_score    BIGINT  NOT NULL DEFAULT 0 CHECK (total_score >= 0),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 2. 마스터 데이터: 캐릭터 · 스킨 등급 · 스킨 (Firestore: 코드 data.js)
-- ---------------------------------------------------------------------

CREATE TABLE characters (
  char_id        TEXT PRIMARY KEY,                       -- lobi | coco | papa | mama
  name           TEXT NOT NULL,
  archetype      TEXT NOT NULL CHECK (archetype IN ('pierce','split','blast','boost')),
  skill_name     TEXT NOT NULL,
  skill_desc     TEXT NOT NULL,
  passive_desc   TEXT NOT NULL,
  mass_mult      NUMERIC(4,2) NOT NULL DEFAULT 1.0 CHECK (mass_mult > 0),
  sort_order     SMALLINT NOT NULL
);

-- 5단계 등급과 능력치 보너스 (DESIGN §3.2)
CREATE TABLE skin_grades (
  grade          TEXT PRIMARY KEY,                       -- normal | rare | medium | ultra | critical
  rank           SMALLINT NOT NULL UNIQUE CHECK (rank BETWEEN 1 AND 5),
  label_ko       TEXT NOT NULL,
  atk_bonus      NUMERIC(4,2) NOT NULL CHECK (atk_bonus >= 0),      -- 공격력 +%
  crit_chance    NUMERIC(4,2) NOT NULL CHECK (crit_chance >= 0),    -- 치명타 확률 +
  crit_mult      NUMERIC(4,2) NOT NULL CHECK (crit_mult >= 0),      -- 치명타 배율 +
  skill_power    NUMERIC(4,2) NOT NULL DEFAULT 0,                   -- 스킬 위력 +
  size_bonus     NUMERIC(4,2) NOT NULL DEFAULT 0,                   -- 크기 +
  gacha_rate     NUMERIC(5,4) NOT NULL CHECK (gacha_rate BETWEEN 0 AND 1),
  price          INTEGER CHECK (price IS NULL OR price > 0)         -- 직접 구매가 (노말은 기본 지급 → NULL)
);

-- 스킨: 캐릭터 × 등급 (skin_id = '{char_id}_{grade}')
CREATE TABLE skins (
  skin_id        TEXT PRIMARY KEY,
  char_id        TEXT NOT NULL REFERENCES characters(char_id),
  grade          TEXT NOT NULL REFERENCES skin_grades(grade),
  name           TEXT NOT NULL,
  palette        JSONB NOT NULL DEFAULT '{}'::jsonb,                -- 렌더링 색상·이펙트
  UNIQUE (char_id, grade),
  UNIQUE (skin_id, char_id),                                         -- player_equipped 복합 FK 용
  CHECK (skin_id = char_id || '_' || grade)
);

-- ---------------------------------------------------------------------
-- 3. 보유 / 장착 스킨
-- ---------------------------------------------------------------------

-- 보유 스킨 (Firestore: players/{uid}/skins/{skinId})
CREATE TABLE player_skins (
  uid            TEXT NOT NULL REFERENCES players(uid) ON DELETE CASCADE,
  skin_id        TEXT NOT NULL,
  char_id        TEXT NOT NULL,
  level          SMALLINT NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 5),
  obtained_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (uid, skin_id),
  UNIQUE (uid, char_id, skin_id),                                    -- player_equipped 복합 FK 용
  FOREIGN KEY (skin_id, char_id) REFERENCES skins(skin_id, char_id)
);
CREATE INDEX idx_player_skins_uid_char ON player_skins (uid, char_id);

-- 캐릭터별 장착 스킨 (Firestore: players/{uid}.equipped{charId: skinId})
-- 복합 FK 로 "그 캐릭터의 스킨이며, 플레이어가 보유한 스킨"임을 보장
CREATE TABLE player_equipped (
  uid            TEXT NOT NULL REFERENCES players(uid) ON DELETE CASCADE,
  char_id        TEXT NOT NULL REFERENCES characters(char_id),
  skin_id        TEXT NOT NULL,
  equipped_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (uid, char_id),
  FOREIGN KEY (uid, char_id, skin_id) REFERENCES player_skins(uid, char_id, skin_id)
);

-- ---------------------------------------------------------------------
-- 4. 로그라이크 런 · 강화 카드
-- ---------------------------------------------------------------------

-- 강화 카드 마스터 (DESIGN §5.1)
CREATE TABLE cards (
  card_id        TEXT PRIMARY KEY,
  category       TEXT NOT NULL CHECK (category IN ('growth','scale','power')),
  name           TEXT NOT NULL,
  description    TEXT NOT NULL,
  is_rare        BOOLEAN NOT NULL DEFAULT FALSE,
  char_id        TEXT REFERENCES characters(char_id)               -- 캐릭터 전용 카드면 지정
);

-- 런 기록 (Firestore: runs/{runId}) — 생성 후 수정 불가
CREATE TABLE runs (
  run_id         TEXT PRIMARY KEY,
  uid            TEXT NOT NULL REFERENCES players(uid) ON DELETE CASCADE,
  seed           BIGINT NOT NULL,
  started_at     TIMESTAMPTZ NOT NULL,
  ended_at       TIMESTAMPTZ NOT NULL,
  stage_reached  INTEGER NOT NULL CHECK (stage_reached >= 1),
  prev_best_stage INTEGER NOT NULL DEFAULT 0 CHECK (prev_best_stage >= 0), -- 신기록 알림 판정용
  score          BIGINT  NOT NULL CHECK (score >= 0),
  kills          INTEGER NOT NULL CHECK (kills >= 0),
  gold_earned    INTEGER NOT NULL CHECK (gold_earned >= 0),
  result         TEXT NOT NULL CHECK (result IN ('fail','quit')),
  CHECK (ended_at >= started_at)
);
CREATE INDEX idx_runs_uid_ended   ON runs (uid, ended_at DESC);
CREATE INDEX idx_runs_ended_score ON runs (ended_at, score DESC);

-- 런에서 고른 카드 (Firestore: runs/{runId}.cards[] 배열)
CREATE TABLE run_cards (
  run_id         TEXT NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
  pick_order     SMALLINT NOT NULL CHECK (pick_order >= 1),          -- = 클리어한 스테이지 번호
  card_id        TEXT NOT NULL REFERENCES cards(card_id),
  PRIMARY KEY (run_id, pick_order)
);
CREATE INDEX idx_run_cards_card ON run_cards (card_id);

-- ---------------------------------------------------------------------
-- 5. 훈장 / 업적
-- ---------------------------------------------------------------------

CREATE TABLE achievements (
  ach_id         TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL,
  icon           TEXT NOT NULL DEFAULT '🏅',
  sort_order     SMALLINT NOT NULL
);

-- 달성 내역 (Firestore: players/{uid}/achievements/{achId})
CREATE TABLE player_achievements (
  uid            TEXT NOT NULL REFERENCES players(uid) ON DELETE CASCADE,
  ach_id         TEXT NOT NULL REFERENCES achievements(ach_id),
  achieved_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  run_id         TEXT REFERENCES runs(run_id) ON DELETE SET NULL,   -- 달성한 런
  PRIMARY KEY (uid, ach_id)
);

-- ---------------------------------------------------------------------
-- 6. 일일 점수 (Firestore: daily/{yyyymmdd}/scores/{uid}, KST 기준)
-- ---------------------------------------------------------------------

CREATE TABLE daily_scores (
  day            DATE NOT NULL,                                       -- Asia/Seoul 날짜
  uid            TEXT NOT NULL REFERENCES players(uid) ON DELETE CASCADE,
  score          BIGINT NOT NULL CHECK (score >= 0),
  stage          INTEGER NOT NULL CHECK (stage >= 1),
  achieved_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (day, uid)
);
CREATE INDEX idx_daily_scores_rank ON daily_scores (day, score DESC);

-- ---------------------------------------------------------------------
-- 7. 관리자 난이도 곡선 (Firestore: config/difficulty)
-- ---------------------------------------------------------------------

-- 현재 설정 (단일 행). params 는 DESIGN §4.3 JSON 구조
CREATE TABLE difficulty_config (
  id             SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  version        INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  params         JSONB NOT NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by     TEXT REFERENCES users(uid),
  CHECK (params ? 'chapterLength' AND params ? 'enemyHp' AND params ? 'blockHp')
);

-- 변경 이력 (롤백·감사용)
CREATE TABLE difficulty_config_history (
  version        INTEGER PRIMARY KEY,
  params         JSONB NOT NULL,
  updated_at     TIMESTAMPTZ NOT NULL,
  updated_by     TEXT REFERENCES users(uid)
);

-- 수정될 때마다 이전 값을 이력으로 남기고 version + 1
CREATE OR REPLACE FUNCTION trg_difficulty_history() RETURNS trigger AS $$
BEGIN
  INSERT INTO difficulty_config_history (version, params, updated_at, updated_by)
  VALUES (OLD.version, OLD.params, OLD.updated_at, OLD.updated_by);
  NEW.version    := OLD.version + 1;
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER difficulty_config_history
  BEFORE UPDATE ON difficulty_config
  FOR EACH ROW EXECUTE FUNCTION trg_difficulty_history();

-- ---------------------------------------------------------------------
-- 8. Slack 연동
-- ---------------------------------------------------------------------

-- 연결된 Slack 사용자 (Firestore: slackUsers/{slackUserId}) — Functions 전용
CREATE TABLE slack_users (
  slack_user_id  TEXT PRIMARY KEY,
  slack_team_id  TEXT NOT NULL,
  uid            TEXT NOT NULL REFERENCES players(uid) ON DELETE CASCADE,
  linked_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_slack_users_uid ON slack_users (uid);

-- 6자리 계정 연결 코드 (Firestore: slackLinkCodes/{code}, 10분 유효)
CREATE TABLE slack_link_codes (
  code           CHAR(6) PRIMARY KEY CHECK (code ~ '^[0-9]{6}$'),
  uid            TEXT NOT NULL REFERENCES players(uid) ON DELETE CASCADE,
  expires_at     TIMESTAMPTZ NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_slack_link_codes_expires ON slack_link_codes (expires_at);

-- ---------------------------------------------------------------------
-- 9. 랭킹 뷰 (Firestore: rankings/{uid} 는 이 뷰를 비정규화한 집계 문서)
-- ---------------------------------------------------------------------

CREATE VIEW rankings AS
SELECT
  p.uid,
  p.name,
  p.best_stage,
  p.best_score,
  p.total_kills,
  COALESCE(s.skin_count, 0)                                         AS skin_count,
  ROUND(COALESCE(s.skin_count, 0)::numeric / NULLIF((SELECT count(*) FROM skins), 0), 4) AS skin_rate,
  RANK() OVER (ORDER BY p.best_stage DESC, p.best_score DESC)       AS rank_stage,
  RANK() OVER (ORDER BY p.best_score DESC)                          AS rank_score,
  RANK() OVER (ORDER BY p.total_kills DESC)                         AS rank_kills,
  RANK() OVER (ORDER BY COALESCE(s.skin_count, 0) DESC)             AS rank_skins,
  p.updated_at
FROM players p
LEFT JOIN (SELECT uid, count(*) AS skin_count FROM player_skins GROUP BY uid) s USING (uid);

-- 사용자가 많아지면 물질화 뷰로 바꾸고 주기적으로 갱신:
--   CREATE MATERIALIZED VIEW rankings_mv AS SELECT * FROM rankings;
--   CREATE UNIQUE INDEX ON rankings_mv (uid);
--   REFRESH MATERIALIZED VIEW CONCURRENTLY rankings_mv;  -- 런 종료 후 or 1분 주기

CREATE INDEX idx_players_best_stage  ON players (best_stage DESC, best_score DESC);
CREATE INDEX idx_players_best_score  ON players (best_score DESC);
CREATE INDEX idx_players_total_kills ON players (total_kills DESC);

-- =====================================================================
-- 10. 마스터 시드
-- =====================================================================

INSERT INTO characters (char_id, name, archetype, skill_name, skill_desc, passive_desc, mass_mult, sort_order) VALUES
  ('lobi', '로비', 'pierce', '돌진',        '진행 방향으로 1.8배 가속 + 1.2초간 관통',            '관통 시 속도 감소 적음',  1.0, 1),
  ('coco', '코코', 'split',  '3갈래 분열',  '±14° 로 작은 공룡볼 3개로 분열',                      '분열탄 크기 70%',         1.0, 2),
  ('papa', '아빠', 'blast',  '쿵!',         '반경 130 광역 폭발, 거리 감쇠 데미지 + 밀어내기',     '질량 1.6배',              1.6, 3),
  ('mama', '엄마', 'boost',  '부스터 돌격', '포인터 방향으로 재조준 후 2.2배 가속',                '공기저항 감소(체공↑)',    1.0, 4);

INSERT INTO skin_grades (grade, rank, label_ko, atk_bonus, crit_chance, crit_mult, skill_power, size_bonus, gacha_rate, price) VALUES
  ('normal',   1, '노말',     0.00, 0.00, 0.00, 0.00, 0.00, 0.45, NULL),
  ('rare',     2, '레어',     0.08, 0.03, 0.10, 0.00, 0.00, 0.30,   800),
  ('medium',   3, '미디엄',   0.15, 0.06, 0.20, 0.10, 0.00, 0.15,  2000),
  ('ultra',    4, '울트라',   0.25, 0.10, 0.30, 0.20, 0.05, 0.08,  5000),
  ('critical', 5, '크리티컬', 0.40, 0.15, 0.50, 0.30, 0.10, 0.02, 12000);

-- 4 캐릭터 × 5 등급 = 20 스킨
INSERT INTO skins (skin_id, char_id, grade, name)
SELECT c.char_id || '_' || g.grade, c.char_id, g.grade, c.name || ' ' || g.label_ko
FROM characters c CROSS JOIN skin_grades g;

INSERT INTO cards (card_id, category, name, description, is_rare, char_id) VALUES
  ('extra_shot',   'growth', '추가 장전',      '스테이지당 발사 +1',                          FALSE, NULL),
  ('skill_power',  'growth', '스킬 숙련',      '스킬 위력 +25%',                              FALSE, NULL),
  ('pierce',       'growth', '관통탄',         '모든 공룡볼 관통 +1',                         FALSE, NULL),
  ('sling_power',  'growth', '강한 고무줄',    '발사 속도 +10%',                              FALSE, NULL),
  ('double_skill', 'growth', '연속 스킬',      '스킬을 한 번 더 발동 가능',                   TRUE,  NULL),
  ('coco_split',   'growth', '코코: 더 많이',  '코코 분열 +2발',                              FALSE, 'coco'),
  ('papa_blast',   'growth', '아빠: 더 크게',  '아빠 폭발 반경 +30%',                         FALSE, 'papa'),
  ('lobi_dash',    'growth', '로비: 더 멀리',  '로비 돌진 시간 +50%',                         FALSE, 'lobi'),
  ('mama_boost',   'growth', '엄마: 더 빠르게','엄마 부스터 +30%',                            FALSE, 'mama'),
  ('scale_up',     'scale',  '몸집 키우기',    '탄환 크기 +15%',                              FALSE, NULL),
  ('giant',        'scale',  '거대화',         '탄환 크기 +30%',                              TRUE,  NULL),
  ('power_up',     'power',  '힘 세지기',      '공격력 +20%',                                 FALSE, NULL),
  ('crit_chance',  'power',  '급소 노리기',    '치명타 확률 +6%',                             FALSE, NULL),
  ('crit_mult',    'power',  '치명적인 한 방', '치명타 배율 +0.4',                            FALSE, NULL),
  ('shockwave',    'power',  '충격파',         '착탄 시 소형 충격파(반경 50)',                FALSE, NULL);

INSERT INTO achievements (ach_id, name, description, icon, sort_order) VALUES
  ('first_clear',   '첫 출격',          '스테이지 1 클리어',                 '🥚',  1),
  ('stage_5',       '수호대 신병',      '스테이지 5 돌파',                   '🎖️',  2),
  ('stage_10',      '대륙의 방패',      '스테이지 10 돌파',                  '🛡️',  3),
  ('stage_20',      '궤도 돌격대',      '스테이지 20 돌파',                  '🚀',  4),
  ('stage_30',      '은하 수호자',      '스테이지 30 돌파',                  '🌌',  5),
  ('first_boss',    '모선 격파',        '첫 보스 격파',                      '👾',  6),
  ('kills_100',     '외계인 사냥꾼',    '누적 외계인 처치 100',              '🎯',  7),
  ('kills_500',     '침공 저지자',      '누적 외계인 처치 500',              '⚔️',  8),
  ('kills_2000',    '전설의 수호대',    '누적 외계인 처치 2000',             '🏆',  9),
  ('score_50k',     '5만 점 돌파',      '한 런 점수 50,000',                 '⭐', 10),
  ('score_200k',    '20만 점 돌파',     '한 런 점수 200,000',                '🌟', 11),
  ('skins_5',       '옷장 정리',        '스킨 5종 보유',                     '👕', 12),
  ('skins_10',      '패셔니스타',       '스킨 10종 보유',                    '👗', 13),
  ('skins_20',      '완벽한 컬렉션',    '스킨 20종 모두 보유',               '💎', 14),
  ('critical_skin', '크리티컬!',        '크리티컬 등급 스킨 획득',           '🔥', 15),
  ('multikill_3',   '한 발 세 마리',    '한 번의 발사로 외계인 3마리 처치',  '💥', 16),
  ('last_shot',     '아슬아슬',         '마지막 발사로 스테이지 클리어',     '😅', 17);

-- 기본 난이도 (DESIGN §4.3)
INSERT INTO difficulty_config (id, params) VALUES (1, '{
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
}'::jsonb);

COMMIT;
