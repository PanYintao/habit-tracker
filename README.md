# 今日习惯

一个 React + NestJS 的多用户习惯打卡应用。前端负责交互，后端负责认证、权限隔离和 PostgreSQL 持久化。

## 技术结构

- `src/`：React + Vite 前端
- `server/`：NestJS + Express API
- `server/src/auth/`：Argon2id 密码哈希、Session、Cookie 与认证守卫
- `server/src/database/`：PostgreSQL 连接池、SQL 迁移和迁移命令
- `server/src/habits/`：按用户隔离的习惯和完成记录

前端通过 `HabitRepository` 访问数据：

- `ApiHabitRepository`：携带 Cookie 调用后端 API
- `CachedHabitRepository`：按用户 ID 隔离的只读缓存
- `LocalHabitRepository`：目前保留用于测试和前端独立演示

写操作始终发送到 API，不会静默写入浏览器本地缓存。

## 环境要求

- Node.js 24 或更高版本
- pnpm
- PostgreSQL 16 或更高版本

本地 PostgreSQL 需要创建：

```sql
CREATE DATABASE habit_tracker;
CREATE DATABASE habit_tracker_test;
```

在 `server/.env.local` 中配置连接串。该文件已被 Git 忽略：

```dotenv
DATABASE_URL=postgresql://postgres:password@localhost:5432/habit_tracker
DATABASE_SSL=false
```

如果密码包含 `@`、`:`、`/` 等字符，需要先进行 URL 编码。

## 安装与数据库迁移

安装依赖：

```powershell
pnpm install
```

执行 PostgreSQL 迁移：

```powershell
pnpm --filter habit-tracker-api run db:migrate
```

API 启动时不会自动执行迁移。部署多个实例前，由发布流程单独执行一次迁移命令。

## 启动项目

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

## 认证与安全

- 密码使用 Argon2id 哈希，数据库不保存明文
- 登录状态使用服务端 Session
- 浏览器只保存随机的 `HttpOnly` Cookie
- 数据库只保存 Session Token 的 SHA-256 哈希
- Cookie 使用 `SameSite=Lax`，生产环境启用 `Secure`
- 非安全请求校验 `Origin`
- 登录与注册接口启用限流
- `AuthGuard` 默认保护所有接口，公开接口显式标记
- 所有习惯查询和修改均绑定当前 Session 用户
- 越权修改、删除或打卡统一返回 404
- 前端不保存 Token，也不使用 JWT Refresh Token

认证接口：

| Method | Path | 说明 |
|---|---|---|
| POST | `/api/auth/register` | 注册并自动登录 |
| POST | `/api/auth/login` | 登录并设置 Cookie |
| POST | `/api/auth/logout` | 注销当前 Session |
| GET | `/api/auth/me` | 获取当前登录用户 |

## PostgreSQL 数据模型

初始迁移位于：

```text
server/src/database/postgres-migrations/001_initial.sql
```

主要表：

```text
users
- id UUID PRIMARY KEY
- email TEXT
- email_key TEXT UNIQUE
- password_hash TEXT
- created_at TIMESTAMPTZ

sessions
- id UUID PRIMARY KEY
- user_id UUID REFERENCES users(id) ON DELETE CASCADE
- token_hash CHAR(64) UNIQUE
- expires_at TIMESTAMPTZ
- created_at TIMESTAMPTZ
- last_seen_at TIMESTAMPTZ

habits
- id UUID PRIMARY KEY
- user_id UUID REFERENCES users(id) ON DELETE CASCADE
- name TEXT
- name_key TEXT
- created_at TIMESTAMPTZ
- UNIQUE(user_id, name_key)

completions
- habit_id UUID REFERENCES habits(id) ON DELETE CASCADE
- date DATE
- completed_at TIMESTAMPTZ
- PRIMARY KEY(habit_id, date)
```

索引：

- `idx_habits_user_created_at`
- `idx_completions_date`
- `idx_sessions_user_id`
- `idx_sessions_expires_at`

## 习惯 API

以下接口均需要登录 Cookie：

| Method | Path | 说明 |
|---|---|---|
| GET | `/api/habits` | 获取当前用户的习惯 |
| POST | `/api/habits` | 新增习惯，Body：`{"name":"喝水"}` |
| PATCH | `/api/habits/:id` | 修改名称，Body：`{"name":"早起喝水"}` |
| DELETE | `/api/habits/:id` | 删除习惯及其完成记录 |
| GET | `/api/completions?date=YYYY-MM-DD` | 获取当前用户某天完成记录 |
| PUT | `/api/completions/:date/:habitId` | 标记完成，幂等 |
| DELETE | `/api/completions/:date/:habitId` | 取消完成，幂等 |

错误格式：

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "请先登录"
  }
}
```

## 数据迁移说明

旧 SQLite 数据已迁移到 PostgreSQL，一次性导入脚本和 SQLite 运行时代码已经归档到本地 `backups/` 目录，不再参与应用运行。

- 用户、密码哈希、习惯和完成记录保留原 ID
- Session 不迁移，切换数据库后需要重新登录
- 旧 SQLite/JSON 备份保留在 `backups/2026-12-19-stage1`
- 恢复和校验信息见备份目录中的 `README.txt` 与 `manifest.json`

## 环境变量

后端从 `server/.env.local` 或 `server/.env` 读取：

- `DATABASE_URL`：PostgreSQL 连接串，必需
- `DATABASE_SSL`：`false`、`true` 或 `no-verify`
- `DATABASE_POOL_MAX`：连接池上限，默认 `10`
- `PORT`：API 端口，默认 `3000`
- `CORS_ORIGIN`：允许的前端来源，多个值用逗号分隔
- `COOKIE_SECURE`：生产环境应设为 `true`

前端：

- `VITE_API_BASE_URL`：API 基础地址，默认 `http://localhost:3000/api`

## 验证

```powershell
pnpm typecheck
pnpm test
pnpm build
```

后端端到端测试使用独立的 `habit_tracker_test` 数据库，并在每个测试前清空表数据，不会操作生产库。

## 当前阶段说明

- 已使用 PostgreSQL 作为唯一运行数据库
- 已支持多用户、Session 登录和用户数据隔离
- 下一步将进行 React Router 改造、前端旧存储清理、日志、健康检查和部署配置
