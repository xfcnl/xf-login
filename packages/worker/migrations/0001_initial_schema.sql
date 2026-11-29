-- 初始数据库结构
-- 用户表
CREATE TABLE users (
    id TEXT PRIMARY KEY,                    -- UUID
    email TEXT UNIQUE NOT NULL,             -- 邮箱（唯一）
    username TEXT UNIQUE NOT NULL,          -- 用户名（唯一）
    display_name TEXT,                      -- 显示名称
    avatar_url TEXT,                        -- 头像 URL
    password_hash TEXT,                     -- 密码哈希（本地账号）
    email_verified INTEGER DEFAULT 0,       -- 邮箱是否验证
    role TEXT DEFAULT 'user',               -- 角色：user, admin
    status TEXT DEFAULT 'active',           -- 状态：active, banned, pending
    last_login_at INTEGER,                  -- 最后登录时间戳
    created_at INTEGER NOT NULL,            -- 创建时间
    updated_at INTEGER NOT NULL             -- 更新时间
);

-- OAuth 账号关联表
CREATE TABLE oauth_accounts (
    id TEXT PRIMARY KEY,                    -- UUID
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,                 -- github, google, etc.
    provider_user_id TEXT NOT NULL,         -- OAuth 提供商的用户 ID
    provider_username TEXT,                 -- OAuth 提供商的用户名
    access_token TEXT,                      -- 加密存储的访问令牌
    refresh_token TEXT,                     -- 加密存储的刷新令牌
    token_expires_at INTEGER,               -- 令牌过期时间
    scope TEXT,                             -- 授权范围
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(provider, provider_user_id)
);

-- 会话表
CREATE TABLE sessions (
    id TEXT PRIMARY KEY,                    -- UUID
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,               -- 会话令牌哈希
    user_agent TEXT,                        -- User-Agent
    ip TEXT,                                -- IP 地址
    expires_at INTEGER NOT NULL,            -- 过期时间
    created_at INTEGER NOT NULL
);

-- 文章表
CREATE TABLE articles (
    id TEXT PRIMARY KEY,                    -- UUID
    slug TEXT UNIQUE NOT NULL,              -- URL slug
    title TEXT NOT NULL,                    -- 标题
    excerpt TEXT,                           -- 摘要
    content TEXT NOT NULL,                  -- Markdown 内容
    content_html TEXT,                      -- 渲染后的 HTML
    cover_image TEXT,                       -- 封面图
    status TEXT DEFAULT 'draft',            -- draft, published, archived
    visibility TEXT DEFAULT 'public',       -- public, private, password
    password_hash TEXT,                     -- 密码保护时的密码哈希
    author_id TEXT NOT NULL REFERENCES users(id),
    github_file_path TEXT,                  -- GitHub 仓库中的文件路径
    github_sha TEXT,                        -- GitHub 文件 SHA
    published_at INTEGER,                   -- 发布时间
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

-- 文章标签表
CREATE TABLE tags (
    id TEXT PRIMARY KEY,                    -- UUID
    name TEXT UNIQUE NOT NULL,              -- 标签名
    slug TEXT UNIQUE NOT NULL,              -- URL slug
    color TEXT DEFAULT '#6366f1',           -- 标签颜色
    description TEXT,                       -- 描述
    created_at INTEGER NOT NULL
);

-- 文章-标签关联表
CREATE TABLE article_tags (
    article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (article_id, tag_id)
);

-- 评论表（同步自 GitHub Discussions）
CREATE TABLE comments (
    id TEXT PRIMARY KEY,                    -- UUID
    github_discussion_id TEXT UNIQUE,       -- GitHub Discussion ID
    github_comment_id TEXT UNIQUE,          -- GitHub Comment ID
    article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
    author_id TEXT REFERENCES users(id) ON DELETE SET NULL, -- 本地用户（如果已登录）
    author_name TEXT NOT NULL,              -- 作者名称
    author_avatar TEXT,                     -- 作者头像
    author_url TEXT,                        -- 作者主页
    content TEXT NOT NULL,                  -- 评论内容（Markdown）
    content_html TEXT,                      -- 渲染后的 HTML
    parent_id TEXT REFERENCES comments(id) ON DELETE CASCADE, -- 父评论
    is_from_github INTEGER DEFAULT 1,       -- 是否来自 GitHub
    github_reaction_count INTEGER DEFAULT 0, -- GitHub 反应数
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

-- 邮件验证码表
CREATE TABLE email_verifications (
    id TEXT PRIMARY KEY,                    -- UUID
    email TEXT NOT NULL,                    -- 邮箱
    code TEXT NOT NULL,                     -- 验证码
    type TEXT NOT NULL,                     -- register, reset_password, bind_email
    attempts INTEGER DEFAULT 0,             -- 尝试次数
    expires_at INTEGER NOT NULL,            -- 过期时间
    created_at INTEGER NOT NULL
);

-- 密码重置令牌表
CREATE TABLE password_resets (
    id TEXT PRIMARY KEY,                    -- UUID
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,               -- 令牌哈希
    expires_at INTEGER NOT NULL,            -- 过期时间
    used INTEGER DEFAULT 0,                 -- 是否已使用
    created_at INTEGER NOT NULL
);

-- API 密钥表（用于第三方网站接入 auth）
CREATE TABLE api_keys (
    id TEXT PRIMARY KEY,                    -- UUID
    name TEXT NOT NULL,                     -- 密钥名称
    key_hash TEXT NOT NULL,                 -- 密钥哈希
    key_prefix TEXT NOT NULL,               -- 密钥前缀（用于识别）
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permissions TEXT NOT NULL,              -- JSON 权限数组
    allowed_origins TEXT,                   -- 允许的域名（JSON 数组）
    rate_limit INTEGER DEFAULT 1000,        -- 每小时请求限制
    last_used_at INTEGER,                   -- 最后使用时间
    expires_at INTEGER,                     -- 过期时间（可选）
    created_at INTEGER NOT NULL
);

-- 审计日志表
CREATE TABLE audit_logs (
    id TEXT PRIMARY KEY,                    -- UUID
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,                   -- 操作类型
    resource_type TEXT,                     -- 资源类型
    resource_id TEXT,                       -- 资源 ID
    old_data TEXT,                          -- 旧数据（JSON）
    new_data TEXT,                          -- 新数据（JSON）
    ip TEXT,                                -- IP 地址
    user_agent TEXT,                        -- User-Agent
    created_at INTEGER NOT NULL
);

-- 索引
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_username ON users(username);
CREATE INDEX idx_oauth_accounts_user_id ON oauth_accounts(user_id);
CREATE INDEX idx_oauth_accounts_provider ON oauth_accounts(provider, provider_user_id);
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);
CREATE INDEX idx_articles_slug ON articles(slug);
CREATE INDEX idx_articles_author_id ON articles(author_id);
CREATE INDEX idx_articles_status ON articles(status);
CREATE INDEX idx_articles_published_at ON articles(published_at);
CREATE INDEX idx_tags_slug ON tags(slug);
CREATE INDEX idx_comments_article_id ON comments(article_id);
CREATE INDEX idx_comments_author_id ON comments(author_id);
CREATE INDEX idx_comments_parent_id ON comments(parent_id);
CREATE INDEX idx_comments_github_discussion_id ON comments(github_discussion_id);
CREATE INDEX idx_email_verifications_email ON email_verifications(email, type);
CREATE INDEX idx_password_resets_user_id ON password_resets(user_id);
CREATE INDEX idx_password_resets_token_hash ON password_resets(token_hash);
CREATE INDEX idx_api_keys_user_id ON api_keys(user_id);
CREATE INDEX idx_api_keys_key_hash ON api_keys(key_hash);
CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);