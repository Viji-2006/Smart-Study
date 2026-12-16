-- Smart Study AI — PostgreSQL schema (PostgreSQL 13+)
-- Idempotent: safe to run more than once.

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------- users ----------
CREATE TABLE IF NOT EXISTS users (
  id               SERIAL PRIMARY KEY,
  name             VARCHAR(80)  NOT NULL,
  email            VARCHAR(254) NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash    TEXT         NOT NULL,
  college          VARCHAR(150),
  course           VARCHAR(100),
  year_of_study    SMALLINT CHECK (year_of_study BETWEEN 1 AND 6),
  bio              VARCHAR(500),
  theme            VARCHAR(10)  NOT NULL DEFAULT 'system' CHECK (theme IN ('light','dark','system')),
  notify_email     BOOLEAN      NOT NULL DEFAULT TRUE,
  notify_reminders BOOLEAN      NOT NULL DEFAULT TRUE,
  token_version    INTEGER      NOT NULL DEFAULT 0,   -- bumped on logout/password change to revoke JWTs
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------- uploaded_documents ----------
CREATE TABLE IF NOT EXISTS uploaded_documents (
  id                 SERIAL PRIMARY KEY,
  user_id            INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_name      VARCHAR(255) NOT NULL,
  mime_type          VARCHAR(120),
  size_bytes         INTEGER      NOT NULL CHECK (size_bytes > 0),
  extracted_text     TEXT         NOT NULL,
  char_count         INTEGER      NOT NULL,
  summary            TEXT,
  key_points         JSONB        NOT NULL DEFAULT '[]'::jsonb,
  qa_conversation_id UUID         NOT NULL DEFAULT gen_random_uuid(),
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------- study_sessions ----------
CREATE TABLE IF NOT EXISTS study_sessions (
  id               SERIAL PRIMARY KEY,
  user_id          INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject          VARCHAR(100) NOT NULL,
  topic            VARCHAR(150),
  duration_minutes INTEGER      NOT NULL CHECK (duration_minutes BETWEEN 1 AND 1440),
  session_date     DATE         NOT NULL DEFAULT current_date,
  notes            VARCHAR(1000),
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------- study_notes ----------
CREATE TABLE IF NOT EXISTS study_notes (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id INTEGER      REFERENCES uploaded_documents(id) ON DELETE SET NULL,
  title       VARCHAR(200) NOT NULL,
  topic       VARCHAR(200),
  source_type VARCHAR(10)  NOT NULL DEFAULT 'manual' CHECK (source_type IN ('topic','content','document','manual')),
  content     TEXT         NOT NULL DEFAULT '',
  summary     TEXT,
  key_points  JSONB        NOT NULL DEFAULT '[]'::jsonb,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------- quizzes ----------
CREATE TABLE IF NOT EXISTS quizzes (
  id             SERIAL PRIMARY KEY,
  user_id        INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id    INTEGER      REFERENCES uploaded_documents(id) ON DELETE SET NULL,
  title          VARCHAR(200) NOT NULL,
  topic          VARCHAR(200),
  source_type    VARCHAR(10)  NOT NULL CHECK (source_type IN ('topic','content','document')),
  difficulty     VARCHAR(10)  NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  question_count SMALLINT     NOT NULL CHECK (question_count > 0),
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------- quiz_questions ----------
CREATE TABLE IF NOT EXISTS quiz_questions (
  id            SERIAL PRIMARY KEY,
  quiz_id       INTEGER  NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  position      SMALLINT NOT NULL,
  question      TEXT     NOT NULL,
  options       JSONB    NOT NULL CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) = 4),
  correct_index SMALLINT NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  explanation   TEXT     NOT NULL DEFAULT '',
  UNIQUE (quiz_id, position)
);

-- ---------- quiz_attempts ----------
CREATE TABLE IF NOT EXISTS quiz_attempts (
  id                 SERIAL PRIMARY KEY,
  quiz_id            INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answers            JSONB   NOT NULL,
  score              INTEGER NOT NULL CHECK (score >= 0),
  total              INTEGER NOT NULL CHECK (total > 0),
  percentage         NUMERIC(5,2) GENERATED ALWAYS AS (score * 100.0 / total) STORED,
  time_taken_seconds INTEGER CHECK (time_taken_seconds >= 0),
  completed_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (score <= total)
);

-- ---------- study_tasks ----------
CREATE TABLE IF NOT EXISTS study_tasks (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject      VARCHAR(100) NOT NULL,
  topic        VARCHAR(150),
  description  VARCHAR(1000),
  task_type    VARCHAR(12)  NOT NULL DEFAULT 'study' CHECK (task_type IN ('study','revision','assignment','exam')),
  task_date    DATE,                -- day it's scheduled in the planner
  due_date     TIMESTAMPTZ,         -- deadline / exam time
  priority     VARCHAR(6)   NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  status       VARCHAR(10)  NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
  completed_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);

-- ---------- chat_history ----------
CREATE TABLE IF NOT EXISTS chat_history (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id UUID        NOT NULL,
  document_id     INTEGER     REFERENCES uploaded_documents(id) ON DELETE CASCADE, -- set for document Q&A
  role            VARCHAR(5)  NOT NULL CHECK (role IN ('user','model')),
  content         TEXT        NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- indexes ----------
CREATE INDEX IF NOT EXISTS idx_sessions_user_date ON study_sessions (user_id, session_date);
CREATE INDEX IF NOT EXISTS idx_notes_user        ON study_notes (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quizzes_user      ON quizzes (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_questions_quiz    ON quiz_questions (quiz_id, position);
CREATE INDEX IF NOT EXISTS idx_attempts_user     ON quiz_attempts (user_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_attempts_quiz     ON quiz_attempts (quiz_id);
CREATE INDEX IF NOT EXISTS idx_tasks_user_status ON study_tasks (user_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_chat_convo        ON chat_history (user_id, conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_chat_document     ON chat_history (document_id) WHERE document_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_docs_user         ON uploaded_documents (user_id, created_at DESC);

-- ---------- updated_at triggers ----------
DROP TRIGGER IF EXISTS trg_users_updated ON users;
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_notes_updated ON study_notes;
CREATE TRIGGER trg_notes_updated BEFORE UPDATE ON study_notes FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_tasks_updated ON study_tasks;
CREATE TRIGGER trg_tasks_updated BEFORE UPDATE ON study_tasks FOR EACH ROW EXECUTE FUNCTION set_updated_at();
