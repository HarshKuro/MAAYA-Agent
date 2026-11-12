export const version = '006_proactive_intelligence';

export const up = `
CREATE TABLE IF NOT EXISTS proactive_notification_log (
  id VARCHAR(64) PRIMARY KEY,
  rule_id VARCHAR(64) NOT NULL,
  category VARCHAR(64) NOT NULL,
  evidence_type VARCHAR(64) NOT NULL,
  evidence_id VARCHAR(128) NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  active_mode VARCHAR(32) NOT NULL DEFAULT 'work',
  priority VARCHAR(16) NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  delivered BOOLEAN NOT NULL DEFAULT FALSE,
  delivery_channel VARCHAR(32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_proactive_log_rule_evidence ON proactive_notification_log(rule_id, evidence_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proactive_log_category ON proactive_notification_log(category);
CREATE INDEX IF NOT EXISTS idx_proactive_log_delivered ON proactive_notification_log(delivered);
CREATE INDEX IF NOT EXISTS idx_proactive_log_active_mode ON proactive_notification_log(active_mode);
CREATE INDEX IF NOT EXISTS idx_proactive_log_created_at ON proactive_notification_log(created_at DESC);

CREATE TABLE IF NOT EXISTS proactive_config (
  category VARCHAR(64) PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mode_scope TEXT[] NOT NULL DEFAULT '{"work"}',
  threshold_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export const down = `
DROP TABLE IF EXISTS proactive_config;
DROP TABLE IF EXISTS proactive_notification_log;
`;

