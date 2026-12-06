CREATE TABLE IF NOT EXISTS members (
 id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE,
 salt TEXT NOT NULL, verifier TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
 digest TEXT PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_member ON sessions(member_id);
CREATE TABLE IF NOT EXISTS studies (
 member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
 rule TEXT NOT NULL, changed_rule TEXT, reason TEXT, changed_at TEXT
);
CREATE TABLE IF NOT EXISTS days (
 member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 day TEXT NOT NULL, value INTEGER NOT NULL, note TEXT NOT NULL, recorded_at TEXT NOT NULL,
 PRIMARY KEY(member_id,day)
);
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner INTEGER REFERENCES members(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  planned_start TEXT NOT NULL,
  planned_end TEXT,
  estimated_minutes INTEGER NOT NULL,
  priority INTEGER NOT NULL DEFAULT 2,
  done_criteria TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS plan_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL,
  revision_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  planned_start TEXT NOT NULL,
  planned_end TEXT,
  estimated_minutes INTEGER NOT NULL,
  priority INTEGER NOT NULL,
  done_criteria TEXT NOT NULL,
  change_reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE,
  UNIQUE (plan_id, revision_number)
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'doing', 'done')),
  priority INTEGER NOT NULL DEFAULT 2
    CHECK (priority BETWEEN 1 AND 3),
  estimated_minutes INTEGER NOT NULL DEFAULT 30
    CHECK (estimated_minutes >= 0),
  due_at TEXT,
  tag TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS executions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  duration_seconds INTEGER
    CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  change_reason TEXT NOT NULL DEFAULT '',
  finish_token TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    (ended_at IS NULL AND duration_seconds IS NULL AND finish_token IS NULL)
    OR
    (ended_at IS NOT NULL AND duration_seconds IS NOT NULL AND finish_token IS NOT NULL)
  ),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS retrospectives (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL UNIQUE,
  estimated_seconds INTEGER NOT NULL
    CHECK (estimated_seconds >= 0),
  actual_seconds INTEGER NOT NULL
    CHECK (actual_seconds >= 0),
  deviation_seconds INTEGER NOT NULL,
  went_well TEXT NOT NULL DEFAULT '',
  problem TEXT NOT NULL DEFAULT '',
  top_improvement TEXT NOT NULL,
  next_plan_action TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE,
  CHECK (deviation_seconds = actual_seconds - estimated_seconds)
);
CREATE TABLE IF NOT EXISTS legacy_claim (
 digest TEXT PRIMARY KEY, claimed_by INTEGER REFERENCES members(id) ON DELETE SET NULL, used INTEGER NOT NULL DEFAULT 0
);
