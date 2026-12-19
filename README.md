# 今日习惯

一个 React + NestJS 的多用户习惯打卡应用。前端负责交互与用户级只读缓存，后端负责认证、权限隔离和 SQLite 持久化。

## 技术结构

- `src/`：React + Vite 前端
- `server/`：NestJS + Express API
- `server/src/auth/`：Argon2id 密码哈希、Session、Cookie 与认证守卫
- `server/src/database/`：SQLite 连接、迁移、旧数据导入
- `server/src/habits/`：按用户隔离的习惯和完成记录
- `server/data/habits.sqlite`：SQLite 数据库文件，首次启动时自动创建

前端通过 `HabitRepository` 访问数据：

- `ApiHabitRepository`：携带 Cookie 调用后端 API
- `CachedHabitRepository`：按用户 ID 隔离的只读缓存
- `LocalHabitRepository`：用于测试、演示和前端独立开发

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

首次打开前端会进入登录/注册页。第一个注册的账号会自动认领旧单用户数据。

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

## 数据库

数据库结构由 `server/src/database/migrations/` 下的 SQL 文件管理。

主要表：

```text
users
- id
- email
- email_key UNIQUE
- password_hash
- created_at

sessions
- id
- user_id
- token_hash UNIQUE
- expires_at
- created_at
- last_seen_at

habits
- id
- user_id
- name
- name_key
- created_at
UNIQUE(user_id, name_key)

completions
- habit_id
- date
- completed_at
PRIMARY KEY(habit_id, date)
```

说明：

- `completions` 通过 `habit_id` 继承归属，不重复保存 `user_id`
- 同一用户内习惯名称唯一，不同用户可以使用相同名称
- 删除用户或习惯时，通过外键级联清理关联记录
- SQLite 开启外键、WAL 和 `busy_timeout`
- 每个结构迁移都在事务中执行
- 旧 `habits.json` 首次导入时归属到占位账号，第一个真实注册账号会原子认领这部分历史数据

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

## 环境变量

后端在启动终端中设置：

- `PORT`：API 端口，默认 `3000`
- `CORS_ORIGIN`：允许的前端来源，多个值用逗号分隔
- `COOKIE_SECURE`：生产环境应设为 `true`
- `HABIT_DB_FILE`：SQLite 文件路径，默认 `server/data/habits.sqlite`
- `HABIT_DATA_FILE`：旧 JSON 文件路径，仅在首次数据迁移时读取

前端：

- `VITE_API_BASE_URL`：API 基础地址，默认 `http://localhost:3000/api`

生产部署需要 HTTPS，否则浏览器不会发送 `Secure` Cookie。跨设备访问还需要把前后端部署到可访问的域名，而不是仅运行在本机 `localhost`。

## 验证

```powershell
pnpm typecheck
pnpm test
pnpm build
```

## 当前阶段说明

- 已支持多用户、Session 登录和用户数据隔离
- 当前使用 SQLite，适合单实例部署
- 后续可迁移 PostgreSQL，并进一步增加邮箱验证、密码重置和账号管理
