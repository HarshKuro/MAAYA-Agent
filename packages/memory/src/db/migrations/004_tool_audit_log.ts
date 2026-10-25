export const version = '004_tool_audit_log';

export const up = `
CREATE TABLE IF NOT EXISTS tool_audit_log (
  id VARCHAR(64) PRIMARY KEY,
  tool_name TEXT NOT NULL,
  arguments JSONB NOT NULL DEFAULT '{}'::jsonb,
  permission_classes TEXT[] NOT NULL DEFAULT '{}',
  user_approval VARCHAR(32) NOT NULL CHECK (user_approval IN ('auto', 'granted', 'denied')),
  status VARCHAR(32) NOT NULL CHECK (status IN ('success', 'failure', 'denied')),
  active_mode VARCHAR(32) NOT NULL DEFAULT 'work',
  result JSONB,
  error TEXT,
  execution_time_ms INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tool_audit_tool_name ON tool_audit_log(tool_name);
CREATE INDEX IF NOT EXISTS idx_tool_audit_status ON tool_audit_log(status);
CREATE INDEX IF NOT EXISTS idx_tool_audit_active_mode ON tool_audit_log(active_mode);
CREATE INDEX IF NOT EXISTS idx_tool_audit_created_at ON tool_audit_log(created_at DESC);
`;

export const down = `
DROP TABLE IF EXISTS tool_audit_log;
`;
