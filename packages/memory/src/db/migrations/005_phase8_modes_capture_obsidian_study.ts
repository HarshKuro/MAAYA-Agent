export const version = '005_phase8_modes_capture_obsidian_study';

export const up = `
CREATE TABLE IF NOT EXISTS inbox_items (
  id VARCHAR(64) PRIMARY KEY,
  raw_text TEXT NOT NULL,
  active_mode VARCHAR(32) NOT NULL DEFAULT 'work',
  source VARCHAR(32) NOT NULL DEFAULT 'cli',
  status VARCHAR(32) NOT NULL DEFAULT 'unsorted' CHECK (status IN ('unsorted', 'filed', 'discarded')),
  destination_type VARCHAR(64),
  destination_id VARCHAR(128),
  triage_suggestion JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inbox_items_status ON inbox_items(status);
CREATE INDEX IF NOT EXISTS idx_inbox_items_mode ON inbox_items(active_mode);
CREATE INDEX IF NOT EXISTS idx_inbox_items_created_at ON inbox_items(created_at DESC);

CREATE TABLE IF NOT EXISTS study_subjects (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(128) NOT NULL UNIQUE,
  description TEXT,
  notes TEXT,
  coverage_level NUMERIC(5,2) NOT NULL DEFAULT 0.0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_subjects_name ON study_subjects(name);

CREATE TABLE IF NOT EXISTS study_cards (
  id VARCHAR(64) PRIMARY KEY,
  subject_id VARCHAR(64) REFERENCES study_subjects(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  answer TEXT NOT NULL,
  fact TEXT,
  example TEXT,
  misconception TEXT,
  citations TEXT[] NOT NULL DEFAULT '{}',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  repetitions INT NOT NULL DEFAULT 0,
  interval_days INT NOT NULL DEFAULT 1,
  ease_factor NUMERIC(4,2) NOT NULL DEFAULT 2.50,
  due_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_cards_subject ON study_cards(subject_id);
CREATE INDEX IF NOT EXISTS idx_study_cards_due_at ON study_cards(due_at);

CREATE TABLE IF NOT EXISTS study_quiz_results (
  id VARCHAR(64) PRIMARY KEY,
  subject_id VARCHAR(64) REFERENCES study_subjects(id) ON DELETE CASCADE,
  total_questions INT NOT NULL,
  correct_answers INT NOT NULL,
  accuracy NUMERIC(5,2) NOT NULL,
  details JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_quiz_subject ON study_quiz_results(subject_id);
CREATE INDEX IF NOT EXISTS idx_study_quiz_created_at ON study_quiz_results(created_at DESC);

CREATE TABLE IF NOT EXISTS obsidian_sync_state (
  id VARCHAR(64) PRIMARY KEY,
  file_path VARCHAR(512) NOT NULL UNIQUE,
  content_hash VARCHAR(64) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(128) NOT NULL,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_status VARCHAR(32) NOT NULL DEFAULT 'synced' CHECK (last_status IN ('synced', 'drift_detected', 'removed'))
);

CREATE INDEX IF NOT EXISTS idx_obsidian_sync_entity ON obsidian_sync_state(entity_id);
CREATE INDEX IF NOT EXISTS idx_obsidian_sync_file ON obsidian_sync_state(file_path);
`;

export const down = `
DROP TABLE IF EXISTS obsidian_sync_state;
DROP TABLE IF EXISTS study_quiz_results;
DROP TABLE IF EXISTS study_cards;
DROP TABLE IF EXISTS study_subjects;
DROP TABLE IF EXISTS inbox_items;
`;
