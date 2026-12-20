# 今日习惯

一个 React + NestJS 的多用户习惯打卡应用。前端使用 React Router，后端使用 Session Cookie 认证和 PostgreSQL 持久化。

## 技术结构

- `src/`：React + Vite 前端
  - `/login`：登录页
  - `/register`：注册页
  - `/`：受保护的习惯主页
  - `*`：404 页面
- `src/AuthContext.tsx`：当前用户状态与登录/退出操作
- `src/router.tsx`：公共路由、受保护路由和 404 路由
- `src/apiHabitRepository.ts`：唯一的浏览器数据访问实现
- `server/`：NestJS + Express API
- `server/src/auth/`：Argon2id、Session、Cookie 与全局认证 Guard
- `server/src/database/`：PostgreSQL 连接池、迁移器和迁移命令
- `server/src/health/`：存活检查和数据库就绪检查
- `server/src/habits/`：按用户隔离的习惯和完成记录

生产前端不再使用 `localStorage`、本地 Repository 或离线缓存。组件测试使用纯内存测试替身。

## 环境要求

- Node.js 24 或更高版本
- pnpm 12
- PostgreSQL 16 或更高版本

本地 PostgreSQL 需要创建：

```sql
CREATE DATABASE habit_tracker;
CREATE DATABASE habit_tracker_test;
```

在 `server/.env.local` 中配置。该文件已被 Git 忽略：

```dotenv
DATABASE_URL=postgresql://postgres:password@localhost:5432/habit_tracker
DATABASE_SSL=false
```

## 安装与数据库迁移

```powershell
pnpm install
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

- 密码使用 Argon2id 哈希
- 登录状态使用服务端 Session
- 浏览器只保存随机的 `HttpOnly` Cookie
- 数据库只保存 Session Token 的 SHA-256 哈希
- Cookie 使用 `SameSite=Lax`，生产环境启用 `Secure`
- 非安全请求校验 `Origin`
- 登录与注册接口启用限流
- `AuthGuard` 默认保护所有接口，公开接口显式标记
- 所有习惯查询和修改均绑定当前 Session 用户
- 越权操作统一返回 404
- 前端不保存 Token，路由守卫只负责用户体验，后端 Guard 才是安全边界

认证接口：

| Method | Path | 说明 |
|---|---|---|
| POST | `/api/auth/register` | 注册并自动登录 |
| POST | `/api/auth/login` | 登录并设置 Cookie |
| POST | `/api/auth/logout` | 注销当前 Session |
| GET | `/api/auth/me` | 获取当前登录用户 |

## 运维接口与日志

健康检查：

| Method | Path | 说明 |
|---|---|---|
| GET | `/api/health/live` | 仅确认 API 进程存活 |
| GET | `/api/health/ready` | 执行 `SELECT 1` 检查 PostgreSQL |

日志：

- 每个 HTTP 请求输出结构化 JSON
- 包含请求 ID、方法、路径、状态码、耗时和可选用户 ID
- 不记录 Cookie、密码、Session Token 或请求体
- API 请求超过 500ms 记录警告
- 数据库查询或事务超过 `SLOW_QUERY_MS` 记录慢查询警告
- 响应头返回 `x-request-id`，便于日志关联

## PostgreSQL 数据模型

迁移文件：

```text
server/src/database/postgres-migrations/001_initial.sql
```

主要表：

- `users`
- `sessions`
- `habits`
- `completions`

约束与索引：

- `users.email_key` 唯一
- `sessions.token_hash` 唯一
- `habits(user_id, name_key)` 联合唯一
- 删除用户/习惯时通过外键级联删除关联记录
- `idx_completions_date`
- `idx_habits_user_created_at`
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

## 数据迁移说明

旧 SQLite 数据已经迁移到 PostgreSQL：

- 用户：1
- 习惯：1
- 完成记录：2
- Session 不迁移，切换数据库后需要重新登录
- 旧 SQLite、JSON、导入脚本和前端本地存储实现已归档到 `backups/2026-12-19-stage1`
- 运行代码中只保留 PostgreSQL 数据路径

## 环境变量

后端从 `server/.env.local` 或 `server/.env` 读取：

- `DATABASE_URL`：PostgreSQL 连接串，必需
- `DATABASE_SSL`：`false`、`true` 或 `no-verify`
- `DATABASE_POOL_MAX`：连接池上限，默认 `10`
- `PORT`：API 端口，默认 `3000`
- `CORS_ORIGIN`：允许的前端来源，多个值用逗号分隔
- `COOKIE_SECURE`：生产环境应设为 `true`
- `TRUST_PROXY`：反向代理层数，例如 `1`
- `SLOW_QUERY_MS`：慢查询阈值，默认 `200`

前端：

- `VITE_API_BASE_URL`：API 基础地址，默认 `http://localhost:3000/api`

## CI

`.github/workflows/ci.yml` 在 GitHub Actions 中运行：

1. PostgreSQL 17 Service Container
2. `pnpm install --frozen-lockfile`
3. `pnpm typecheck`
4. `pnpm test`
5. `pnpm build`

后端测试只使用 `habit_tracker_test`，不会操作生产数据库。

## 验证

```powershell
pnpm typecheck
pnpm test
pnpm build
```

## Docker 部署

仓库已包含：

- API 多阶段 Dockerfile：`docker/api.Dockerfile`
- 前端与 Nginx 多阶段 Dockerfile：`docker/web.Dockerfile`
- Compose 编排：`compose.yaml`
- HTTP 初始配置：`docker/nginx/http.conf`
- HTTPS 生产配置：`docker/nginx/https.conf`
- 生产环境模板：`.env.production.example`
- 部署脚本：`scripts/deploy.sh`
- 数据库备份：`scripts/backup-postgres.sh`
- 证书申请与续期：`scripts/request-cert.sh`、`scripts/renew-cert.sh`

阿里云 ECS 的完整安装、启动、数据迁入、HTTPS 和备份步骤见 [DEPLOYMENT.md](./DEPLOYMENT.md)。
## 部署前待办

- 选择托管平台与自定义域名
- 为前后端配置同一主域名或 `/api` 反向代理
- 配置 HTTPS、`COOKIE_SECURE=true` 和精确 `CORS_ORIGIN`
- 在发布流程中执行 `db:migrate`
- 配置托管平台 Secrets 与自动部署
- 配置 Vercel/Netlify/Nginx 的 SPA fallback
