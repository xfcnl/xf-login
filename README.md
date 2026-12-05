# xf-login

博客账号系统 — Cloudflare Workers（后端）+ Astro（前端）+ D1/KV/R2。

为 [xfcnl.github.io](https://github.com/xfcnl/xfcnl.github.io)（Hexo 博客）提供：

- 账号系统（注册 / 登录 / OAuth / 邮箱验证 / 密码重置）
- 文章管理 CMS（Markdown 编辑器 → 自动同步到 GitHub 仓库 → 触发 Hexo 构建）
- 评论管理（与 GitHub Discussions 双向同步）
- 第三方可复用的 OAuth2 / API Key 授权服务
- 管理后台（用户管理、数据统计、同步管理、审计日志）

## 架构

```text
┌─────────────────┐      ┌──────────────────────┐      ┌─────────────────┐
│  Astro 前端     │ ───► │  Cloudflare Worker   │ ───► │  D1 (SQLite)    │
│  (Pages)        │      │  Hono + TypeScript   │      │  KV / R2        │
└─────────────────┘      └──────────┬───────────┘      └─────────────────┘
                                    │
                        ┌───────────▼───────────┐
                        │  GitHub API           │
                        │  · 文章 → _posts/*.md │
                        │  · 评论 ⇄ Discussions │
                        └───────────────────────┘
```

- **前端**：Astro 4 + React 18 Islands + Tailwind CSS
- **后端**：Hono 跑在 Cloudflare Workers
- **数据**：D1（主数据）+ KV（会话缓存）+ R2（资源）
- **密码**：PBKDF2-SHA256（100k 迭代，Web Crypto 原生，Workers 兼容）
- **令牌**：JWT HS256（jose）

## 目录结构

```text
xf-login/
├── packages/
│   ├── worker/                 # Cloudflare Worker 后端
│   │   ├── src/
│   │   │   ├── routes/         # auth / articles / comments / users / admin / oauth2
│   │   │   ├── services/       # auth / article / comment / github / email
│   │   │   ├── db/             # client + repositories
│   │   │   ├── middleware/     # auth / cors / rateLimit / auditLog
│   │   │   ├── utils/          # password / sanitize / base64 / uuid
│   │   │   └── types/
│   │   ├── migrations/         # D1 schema + seed
│   │   ├── scripts/gen-hash.mjs
│   │   ├── wrangler.toml
│   │   └── .dev.vars.example
│   └── web/                    # Astro 前端
│       ├── src/
│       │   ├── pages/index.astro
│       │   ├── layouts/MainLayout.astro
│       │   ├── components/     # App / Layout / ProtectedRoute / AuthProvider
│       │   │   └── pages/      # 各个页面（React 组件）
│       │   ├── lib/api.ts
│       │   ├── stores/auth.ts
│       │   └── styles/global.css
│       ├── astro.config.mjs
│       └── .env.example
└── .github/workflows/          # deploy-worker.yml / deploy-web.yml
```

## 快速开始

```bash
# 1. 安装依赖
npm run install:all          # 或分别 cd packages/worker && npm i；cd packages/web && npm i

# 2. 创建 D1 数据库
cd packages/worker
npx wrangler d1 create xf-login
# 把返回的 database_id 填进 wrangler.toml

# 3. 创建 KV / R2（可选，用于生产）
npx wrangler kv namespace create SESSIONS
npx wrangler r2 bucket create xf-login-assets

# 4. 跑迁移 + 种子数据
npx wrangler d1 migrations apply xf-login --local
npx wrangler d1 execute xf-login --local --file=migrations/seed.sql

# 5. 配置环境变量
cp .dev.vars.example .dev.vars   # 填写 JWT_SECRET 等

# 6. 启动
npm run dev:worker               # http://localhost:8787
npm run dev:web                  # http://localhost:5173
```

种子账号：`admin@xf-login.local` / `password123`（管理员），`test@xf-login.local` / `password123`

重新生成密码哈希：

```bash
cd packages/worker && node scripts/gen-hash.mjs 你的密码
```

## 环境变量

### Worker（`packages/worker/.dev.vars` 或 `wrangler secret put`）

| 变量                                        | 必填 | 说明                                  |
| ------------------------------------------- | ---- | ------------------------------------- |
| `JWT_SECRET`                                | ✅   | JWT 签名密钥，建议 48 字节随机串      |
| `JWT_ISSUER` / `JWT_AUDIENCE`               | ✅   | JWT 签发者 / 受众                     |
| `FRONTEND_URL`                              | ✅   | 前端地址，OAuth 回调后跳转目标        |
| `GITHUB_REPO_OWNER`                         | ✅   | 博客仓库 owner，如 `xfcnl`            |
| `GITHUB_REPO_NAME`                          | ✅   | 博客仓库名，如 `xfcnl.github.io`      |
| `GITHUB_TOKEN`                              | ✅   | PAT，需要 `repo` + `discussions` 权限 |
| `GITHUB_DISCUSSION_CATEGORY_ID`             | ⬜   | Discussions 分类 node ID              |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | ⬜   | GitHub OAuth App                      |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | ⬜   | Google OAuth                          |
| `RESEND_API_KEY`                            | ⬜   | 邮件发送（不填则跳过发信）            |

### 前端（`packages/web/.env` 或 Cloudflare Pages 环境变量）

| 变量             | 说明                                                         |
| ---------------- | ------------------------------------------------------------ |
| `PUBLIC_API_URL` | API 地址。本地留空走代理；生产填 `https://api.xfchannel.top` |

### GitHub Actions Secrets

| Secret                       | 说明                                             |
| ---------------------------- | ------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`       | Cloudflare API Token（Workers + Pages 编辑权限） |
| `CLOUDFLARE_ACCOUNT_ID`      | Cloudflare Account ID                            |
| `PUBLIC_API_URL`（Variable） | 前端 API 地址                                    |

## API 一览

| 前缀            | 说明                                                               |
| --------------- | ------------------------------------------------------------------ |
| `/api/auth`     | 注册、登录、登出、刷新令牌、验证码、密码重置、OAuth 入口与回调     |
| `/api/articles` | 文章 CRUD、标签、slug 查询、密码校验                               |
| `/api/comments` | 评论创建 / 列表 / 线程 / 更新 / 删除                               |
| `/api/users`    | 当前用户资料、会话、OAuth 绑定、API Key                            |
| `/api/admin`    | 用户管理、评论管理、统计、同步、审计日志                           |
| `/api/oauth2`   | 第三方接入：`/verify` `/introspect` `/userinfo` `/token` `/revoke` |
| `/health`       | 健康检查                                                           |

### 第三方接入示例

其他站点可以这样用 xf-login 做账号中心：

```js
// 1. 用 API Key 校验用户令牌
const res = await fetch("https://api.xfchannel.top/api/oauth2/verify", {
  method: "POST",
  headers: {
    Authorization: "Bearer xf_xxxxxxxx",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ token: userAccessToken }),
});
const { data } = await res.json();
// data → { valid: true, user: { id, username, ... } }
```

API Key 在「账号设置 → API 密钥」里创建，权限可选：
`users:read` `users:write` `articles:read` `articles:write` `comments:read` `comments:write` `auth:verify` `auth:login`

## Hexo 同步机制

- 文章发布时写入 `source/_posts/YYYY-MM-DD-slug.md`，Front Matter 形如：

```yaml
---
layout: post
title: "标题"
date: 2026-07-02
categories: [tech]
tags: ["技术", "教程"]
xf_login_id: "文章ID"
---
```

- 写入后推送到 `main` 分支，触发博客仓库的 GitHub Actions 构建部署。
- 首次迁移可调用 `POST /api/admin/sync/import-posts` 把已有文章导入 D1（按 slug 去重）。
- 评论存于 GitHub Discussions，定时（cron `0 3 * * *`）或手动 `POST /api/admin/sync/comments` 同步。

## 部署

```bash
npm run deploy:worker   # wrangler deploy
npm run deploy:web      # astro build + wrangler pages deploy
```

或推送 `main` 分支，由 `.github/workflows/` 自动部署。

## 安全说明

- 密码使用 PBKDF2-SHA256 100k 迭代 + 随机盐，常量时间比较
- API Key 仅存 SHA-256 哈希，明文只返回一次
- 文章内容经过白名单 HTML 清洗后渲染
- 登录 / 注册 / 发信有速率限制
- 管理操作写入 `audit_logs`

## License

Apache 2.0
