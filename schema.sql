-- T06 Plan·Do·See — schema reference.
-- This file matches the five D1 tables already created in the Cloudflare console.
-- Existing records are NOT deleted. Do not run destructive DROP statements.
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
  FOREIGN KEY (plan_id) REFERENCES plans(id),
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
  FOREIGN KEY (plan_id) REFERENCES plans(id)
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
  FOREIGN KEY (task_id) REFERENCES tasks(id)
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
  FOREIGN KEY (plan_id) REFERENCES plans(id),
  CHECK (deviation_seconds = actual_seconds - estimated_seconds)
);
