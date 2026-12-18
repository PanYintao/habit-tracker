# 今日习惯

一个 React + NestJS 的习惯打卡应用。前端负责交互与只读缓存，后端负责权威数据和持久化。

## 技术结构

- `src/`：React + Vite 前端
- `server/`：NestJS + Express API
- `server/data/habits.json`：本地 JSON 持久化文件，首次写入时自动创建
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

## API

| Method | Path | 说明 |
|---|---|---|
| GET | `/api/habits` | 获取习惯列表 |
| POST | `/api/habits` | 新增习惯，Body：`{"name":"喝水"}` |
| PATCH | `/api/habits/:id` | 修改名称，Body：`{"name":"早起喝水"}` |
| DELETE | `/api/habits/:id` | 删除习惯及其完成记录 |
| GET | `/api/completions?date=YYYY-MM-DD` | 获取某天完成记录 |
| PUT | `/api/completions/:date/:habitId` | 标记完成 |
| DELETE | `/api/completions/:date/:habitId` | 取消完成 |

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

后端：

- `PORT`：API 端口，默认 `3000`
- `CORS_ORIGIN`：允许的前端来源，多个值用逗号分隔
- `HABIT_DATA_FILE`：JSON 数据文件路径

前端：

- `VITE_API_BASE_URL`：API 基础地址，默认 `http://localhost:3000/api`

可复制 `.env.example` 并按需修改。

## 验证

```powershell
pnpm typecheck
pnpm test
pnpm build
```

## 当前阶段说明

- 当前是单用户 API，没有身份认证
- JSON 文件采用串行写入和临时文件原子替换
- 下一阶段可以在保持 API 契约不变的情况下接入数据库和认证
