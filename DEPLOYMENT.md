# 阿里云 ECS Docker 部署手册

目标服务器：

- Ubuntu 22.04
- 2 核 CPU / 2GB 内存 / 40GB 磁盘
- 域名：`panyintao.bond`、`www.panyintao.bond`
- 部署目录：`/opt/habit-tracker`

## 1. 服务器初始化

### 1.1 安全组

阿里云安全组只开放：

- `22/tcp`：只允许自己的 IP
- `80/tcp`：备案完成或只允许自己的 IP 测试时开放
- `443/tcp`：备案完成或只允许自己的 IP 测试时开放

不要开放：

- `3000`
- `5432`

### 1.2 添加 2GB Swap

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=20' | sudo tee /etc/sysctl.d/99-habit-swap.conf
sudo sysctl --system
swapon --show
free -h
```

### 1.3 安装 Docker Engine 和 Compose v2

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker $USER
```

重新登录 SSH 后验证：

```bash
docker version
docker compose version
```

中国大陆网络访问 Docker Hub 较慢时，需要配置阿里云容器镜像加速器或 ACR 镜像。

## 2. 上传项目

建议目录：

```text
/opt/habit-tracker
```

可以通过 Git Clone 或 `rsync/scp` 上传当前项目。不要上传：

- `node_modules`
- `dist`
- `server/dist`
- `backups`
- 本地 `.env.local`

## 3. 创建生产环境文件

```bash
cd /opt/habit-tracker
cp .env.production.example .env.production
chmod 600 .env.production
```

生成随机密码：

```bash
openssl rand -base64 32 | tr -d '/+=' | cut -c1-32
```

把同一个密码填入：

- `POSTGRES_PASSWORD`
- `DATABASE_URL` 中的密码部分

修改邮箱：

```dotenv
CERTBOT_EMAIL=你的邮箱
```

首次部署保持：

```dotenv
NGINX_CONFIG=./docker/nginx/http.conf
```

## 4. 首次启动

构建并启动：

```bash
cd /opt/habit-tracker
bash scripts/deploy.sh
```

脚本会依次：

1. 构建 API 和前端 Nginx 镜像
2. 启动 PostgreSQL
3. 执行 PostgreSQL 迁移
4. 启动 API 和 Nginx
5. 等待 `/api/health/ready`

检查：

```bash
docker compose --env-file .env.production ps
docker compose --env-file .env.production logs --tail=100 api
curl http://127.0.0.1/api/health/live
curl http://127.0.0.1/api/health/ready
curl -I http://127.0.0.1/
```

此时可以测试前端登录页和 API。生产环境使用 `COOKIE_SECURE=true`，浏览器只有在 HTTPS 下才会发送 Cookie，因此正式浏览器登录需要在 HTTPS 配好后验证。

如果备案未完成、只想通过公网 IP 做临时 HTTP 登录测试，可临时在 `.env.production` 设置：

```dotenv
COOKIE_SECURE=false
CORS_ORIGIN=http://39.105.84.231,http://panyintao.bond,http://www.panyintao.bond
```

同时安全组 80 端口仅放行你的 IP。测试完成、启用 HTTPS 前必须恢复：

```dotenv
COOKIE_SECURE=true
CORS_ORIGIN=https://panyintao.bond,https://www.panyintao.bond
```

## 5. 迁入本机 PostgreSQL 数据

在本地机器上停止 API 写入，然后执行数据导出。Windows 示例：

```powershell
& 'D:\Program Files\PostgreSQL\19\bin\pg_dump.exe' `
  --dbname='postgresql://postgres:密码@localhost:5432/habit_tracker' `
  --data-only `
  --format=custom `
  --no-owner `
  --no-privileges `
  --exclude-table-data=sessions `
  --exclude-table-data=schema_migrations `
  --file='habit_tracker-data.dump'
```

上传：

```bash
scp habit_tracker-data.dump root@39.105.84.231:/opt/habit-tracker/
```

在服务器导入已迁移的空表：

```bash
cd /opt/habit-tracker
docker compose --env-file .env.production exec -T postgres \
  pg_restore --username=habit_app --dbname=habit_tracker \
  --data-only --no-owner --no-privileges < habit_tracker-data.dump
```

核对数据：

```bash
docker compose --env-file .env.production exec -T postgres \
  psql -U habit_app -d habit_tracker -c \
  "SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM habits) AS habits, (SELECT COUNT(*) FROM completions) AS completions;"
```

核对完成后重新登录应用验证原有习惯。

## 6. 域名与 HTTPS

ICP 备案通过并且 DNS 已生效后再申请证书。备案未完成时，80/443 可以在安全组中仅放行自己的 IP 做测试。

```bash
cd /opt/habit-tracker
bash scripts/request-cert.sh
```

证书成功后修改 `.env.production`：

```dotenv
NGINX_CONFIG=./docker/nginx/https.conf
```

重新创建 Nginx：

```bash
docker compose --env-file .env.production up -d --force-recreate nginx
```

验证：

```bash
curl -I http://panyintao.bond
curl -I https://panyintao.bond
curl https://panyintao.bond/api/health/ready
```

## 7. 自动续期证书

```bash
crontab -e
```

加入：

```cron
15 4 * * * cd /opt/habit-tracker && bash scripts/renew-cert.sh >> backups/certbot.log 2>&1
```

## 8. 每日数据库备份

```bash
crontab -e
```

加入：

```cron
0 3 * * * cd /opt/habit-tracker && bash scripts/backup-postgres.sh >> backups/backup.log 2>&1
```

备份写入 `/opt/habit-tracker/backups`，默认保留 30 天。建议后续再同步到阿里云 OSS。

手动备份：

```bash
cd /opt/habit-tracker
bash scripts/backup-postgres.sh
```

## 9. 更新部署

```bash
cd /opt/habit-tracker
git pull
bash scripts/deploy.sh
```

部署脚本先运行迁移，再更新服务。多个 API 实例时也应由单独发布步骤执行迁移。

## 10. 查看日志

```bash
cd /opt/habit-tracker
docker compose --env-file .env.production logs -f api
docker compose --env-file .env.production logs -f nginx
```

Compose 已为容器配置 JSON 日志轮转：单文件 10MB，最多保留 3 个文件。

## 11. 常见问题

### API 不健康

```bash
docker compose --env-file .env.production logs api
docker compose --env-file .env.production exec postgres pg_isready -U habit_app -d habit_tracker
```

### 刷新 /login 返回 404

确认 Nginx 使用了仓库中的配置，其中 `try_files $uri $uri/ /index.html` 负责 React Router 回退。

### 登录成功但后续请求 401

- 确认访问的是 HTTPS
- 确认 `COOKIE_SECURE=true` 且浏览器使用 HTTPS
- 确认 `CORS_ORIGIN` 包含实际访问域名
- 确认通过 `https://panyintao.bond/api` 访问 API，而不是直接访问 3000 端口

### 2GB 内存不足

```bash
free -h
docker stats --no-stream
```

确认 Swap 已启用，且 Compose 中的内存限制生效。
