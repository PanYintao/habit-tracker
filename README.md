# 今日习惯

一个 React + NestJS 的习惯打卡应用。前端负责交互与只读缓存，后端负责权威数据和 SQLite 持久化。

## 技术结构

- `src/`：React + Vite 前端
- `server/`：NestJS + Express API
- `server/src/database/`：SQLite 连接、迁移和旧数据导入
- `server/data/habits.sqlite`：SQLite 数据库文件，首次启动时自动创建
- 前端通过 `HabitRepository` 访问数据：
  - `ApiHabitRepository`：调用后端 API
  - `CachedHabitRepository`：缓存成功读取的数据；网络不可用时允许只读降级
  - `LocalHabitRepository`：保留用于测试、演示和前端独立开发

写操作始终发送到 API，不会静默写入浏览器本地缓存。

## 启动项目

首次安装：

```powershell
pnpm install
```

终端一，启动 API：

```powershell
pnpm dev:api
```

API 地址：`http://localhost:3000/api`

终端二，启动前端：

```powershell
pnpm dev
```

前端地址：`http://localhost:5173`

## 数据库

后端使用 Node.js 内置 `node:sqlite`，当前按显式 SQL 组织数据访问，便于理解关系模型。

```sql
habits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
)

completions (
  habit_id TEXT NOT NULL,
  date TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  PRIMARY KEY (habit_id, date),
  FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
)

CREATE INDEX idx_completions_date ON completions(date);
```

说明：

- `completions` 通过“行是否存在”表示完成状态，不保存冗余的 `completed` 字段
- 删除习惯时，数据库通过外键级联删除对应完成记录
- SQLite 开启外键、WAL 和 `busy_timeout`
- 数据库结构由 `server/src/database/migrations/` 下的 SQL 文件管理
- 每次结构迁移都在事务中执行
- 如果存在旧版 `server/data/habits.json`，首次启动会在一个事务中导入 SQLite，并记录迁移标记
- 旧 JSON 文件会保留作为备份，不会被自动删除

## API

| Method | Path | 说明 |
|---|---|---|
| GET | `/api/habits` | 获取习惯列表 |
| POST | `/api/habits` | 新增习惯，Body：`{"name":"喝水"}` |
| PATCH | `/api/habits/:id` | 修改名称，Body：`{"name":"早起喝水"}` |
| DELETE | `/api/habits/:id` | 删除习惯及其完成记录 |
| GET | `/api/completions?date=YYYY-MM-DD` | 获取某天完成记录 |
| PUT | `/api/completions/:date/:habitId` | 标记完成，幂等 |
| DELETE | `/api/completions/:date/:habitId` | 取消完成，幂等 |

错误格式：

```json
{
  "error": {
    "code": "DUPLICATE_NAME",
    "message": "这个习惯已经存在"
  }
}
```

## 环境变量

后端在启动终端中设置：

- `PORT`：API 端口，默认 `3000`
- `CORS_ORIGIN`：允许的前端来源，多个值用逗号分隔
- `HABIT_DB_FILE`：SQLite 文件路径，默认 `server/data/habits.sqlite`
- `HABIT_DATA_FILE`：旧版 JSON 文件路径，仅在首次数据迁移时读取

前端：

- `VITE_API_BASE_URL`：API 基础地址，默认 `http://localhost:3000/api`

## 验证

```powershell
pnpm typecheck
pnpm test
pnpm build
```

## 当前阶段说明

- 当前是单用户 API，没有身份认证
- 使用 SQLite 单文件数据库，适合本地和单实例部署
- 下一阶段可以接入数据库迁移到 PostgreSQL，并增加用户与认证
