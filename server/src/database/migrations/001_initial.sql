-- 关系模型用“行是否存在”表示某天是否完成，不再保存冗余的 completed 布尔值。
CREATE TABLE habits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

-- 名称规则由服务层规范化，数据库用唯一索引做最终兜底。
CREATE UNIQUE INDEX ux_habits_name_key ON habits(name_key);

CREATE TABLE completions (
  habit_id TEXT NOT NULL,
  date TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  PRIMARY KEY (habit_id, date),
  FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE,
  CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
) STRICT;

-- 联合主键适合按习惯查询；按日期读取当天进度需要独立的 date 索引。
CREATE INDEX idx_completions_date ON completions(date);


CREATE TABLE data_migrations (
  name TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
) STRICT;
