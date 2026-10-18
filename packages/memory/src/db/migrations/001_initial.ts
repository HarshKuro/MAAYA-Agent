export const version = '001_initial_schema';

export const up = `
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memories (
  id VARCHAR(64) PRIMARY KEY,
  domain VARCHAR(32) NOT NULL CHECK (domain IN ('work', 'personal', 'study', 'global')),
  type VARCHAR(32) NOT NULL,
  content TEXT NOT NULL,
  importance NUMERIC(4,3) NOT NULL DEFAULT 0.500,
  confidence NUMERIC(4,3) NOT NULL DEFAULT 1.000,
  source VARCHAR(64) NOT NULL DEFAULT 'conversation',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  related_entities JSONB NOT NULL DEFAULT '[]'::jsonb,
  project_relation VARCHAR(128),
  person_relation VARCHAR(128),
  embedding vector(1536),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_memories_domain ON memories(domain);
CREATE INDEX IF NOT EXISTS idx_memories_type ON memories(type);
CREATE INDEX IF NOT EXISTS idx_memories_confidence ON memories(confidence);
CREATE INDEX IF NOT EXISTS idx_memories_importance ON memories(importance);
CREATE INDEX IF NOT EXISTS idx_memories_created_at ON memories(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_memories_source ON memories(source);
CREATE INDEX IF NOT EXISTS idx_memories_trgm ON memories USING gin(content gin_trgm_ops);

CREATE TABLE IF NOT EXISTS correction_events (
  id VARCHAR(64) PRIMARY KEY,
  memory_id VARCHAR(64) NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  old_content TEXT NOT NULL,
  new_content TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  previous_confidence NUMERIC(4,3) NOT NULL,
  attenuated_source VARCHAR(64)
);

CREATE INDEX IF NOT EXISTS idx_correction_events_memory_id ON correction_events(memory_id);
CREATE INDEX IF NOT EXISTS idx_correction_events_created_at ON correction_events(created_at DESC);

CREATE TABLE IF NOT EXISTS usage_records (
  id VARCHAR(64) PRIMARY KEY,
  provider VARCHAR(64) NOT NULL,
  model VARCHAR(128) NOT NULL,
  input_tokens INT NOT NULL,
  output_tokens INT NOT NULL,
  token_count_type VARCHAR(32) NOT NULL CHECK (token_count_type IN ('provider', 'estimated')),
  latency_ms INT NOT NULL,
  task_type VARCHAR(64) NOT NULL,
  mode VARCHAR(32) NOT NULL,
  session_id VARCHAR(64),
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cost NUMERIC(12, 8)
);

CREATE INDEX IF NOT EXISTS idx_usage_records_timestamp ON usage_records(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_usage_records_provider ON usage_records(provider);
CREATE INDEX IF NOT EXISTS idx_usage_records_mode ON usage_records(mode);
`;

export const down = `
DROP TABLE IF EXISTS correction_events CASCADE;
DROP TABLE IF EXISTS usage_records CASCADE;
DROP TABLE IF EXISTS memories CASCADE;
DELETE FROM schema_migrations WHERE version = '001_initial_schema';
`;
