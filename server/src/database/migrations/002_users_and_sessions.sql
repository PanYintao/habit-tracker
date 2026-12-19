-- 用户与会话表构成认证基础；Session 只保存 Token 哈希，不保存浏览器 Cookie 中的原始值。
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  email_key TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX ux_users_email_key ON users(email_key);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) STRICT;

CREATE UNIQUE INDEX ux_sessions_token_hash ON sessions(token_hash);
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);

-- SQLite 的 ADD COLUMN 无法安全地给已有数据直接增加 NOT NULL 约束，因此先允许为空并立即回填。
ALTER TABLE habits ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;

-- 旧版单用户数据先归属到一个不可登录的占位账号，由第一个注册的真实账号在同一事务中认领。
INSERT INTO users (id, email, email_key, password_hash, created_at)
SELECT
  '00000000-0000-0000-0000-000000000001',
  'legacy-owner@local.invalid',
  'legacy-owner@local.invalid',
  '!',
  '2026-12-19T00:00:00.000Z'
WHERE EXISTS (SELECT 1 FROM habits)
  AND NOT EXISTS (
    SELECT 1 FROM users WHERE id = '00000000-0000-0000-0000-000000000001'
  );

UPDATE habits
SET user_id = '00000000-0000-0000-0000-000000000001'
WHERE user_id IS NULL
  AND EXISTS (
    SELECT 1 FROM users WHERE id = '00000000-0000-0000-0000-000000000001'
  );

-- 名称唯一性从全局改为“同一用户内唯一”，不同用户可以使用相同习惯名称。
DROP INDEX ux_habits_name_key;
CREATE UNIQUE INDEX ux_habits_user_name_key ON habits(user_id, name_key);
CREATE INDEX idx_habits_user_created_at ON habits(user_id, created_at);

-- 触发器补足 SQLite 无法在已有表上直接增加 NOT NULL 的限制。
CREATE TRIGGER trg_habits_user_id_required_insert
BEFORE INSERT ON habits
WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'habits.user_id is required');
END;

CREATE TRIGGER trg_habits_user_id_required_update
BEFORE UPDATE OF user_id ON habits
WHEN NEW.user_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'habits.user_id is required');
END;
