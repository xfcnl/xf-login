-- 开发环境种子数据
-- 密码均为: password123（PBKDF2，与 src/utils/password.ts 兼容）
-- 重新生成: node scripts/gen-hash.mjs <password>

-- 创建管理员用户
INSERT OR IGNORE INTO users (id, email, username, display_name, password_hash, email_verified, role, status, created_at, updated_at)
VALUES (
    'admin-001',
    'admin@xf-login.local',
    'admin',
    '管理员',
    'pbkdf2$100000$rTOC6m5GAqxZi93Oc9hQaA==$ts6YIRjCQlxnB0hK+eytglXSIih+UBUa94lUrsQ8l7w=', -- password123
    1,
    'admin',
    'active',
    strftime('%s', 'now') * 1000,
    strftime('%s', 'now') * 1000
);

-- 创建测试用户
INSERT OR IGNORE INTO users (id, email, username, display_name, password_hash, email_verified, role, status, created_at, updated_at)
VALUES (
    'user-001',
    'test@xf-login.local',
    'testuser',
    '测试用户',
    'pbkdf2$100000$1lwVBmJ2zziMaHUQFUFcKw==$gFcqiJ0/Ooie4YSYWubZw0s3aAV5nZGKgkFY6KcnscE=', -- password123
    1,
    'user',
    'active',
    strftime('%s', 'now') * 1000,
    strftime('%s', 'now') * 1000
);

-- 创建默认标签
INSERT OR IGNORE INTO tags (id, name, slug, color, description, created_at)
VALUES
    ('tag-001', '技术', 'tech', '#3b82f6', '技术相关文章', strftime('%s', 'now') * 1000),
    ('tag-002', '生活', 'life', '#22c55e', '生活随笔', strftime('%s', 'now') * 1000),
    ('tag-003', '随笔', 'essay', '#f59e0b', '碎碎念', strftime('%s', 'now') * 1000),
    ('tag-004', '教程', 'tutorial', '#8b5cf6', '教程指南', strftime('%s', 'now') * 1000);

-- 创建示例文章
INSERT OR IGNORE INTO articles (id, slug, title, excerpt, content, content_html, status, visibility, author_id, published_at, created_at, updated_at)
VALUES (
    'article-001',
    'welcome-to-xf-login',
    '欢迎使用 xf-login',
    '这是一个基于 Cloudflare Workers + Pages 的博客账号系统',
    '# 欢迎使用 xf-login\n\n这是一个基于 Cloudflare Workers + Pages 的博客账号系统。\n\n## 功能特性\n\n- 🔐 完整的账号认证系统\n- 📝 文章管理（支持 GitHub 同步）\n- 💬 评论管理（基于 GitHub Discussions）\n- 🔑 API 密钥（提供给第三方网站）\n- 🌐 OAuth 登录（GitHub, Google）\n\n```js\nconsole.log("Hello, xf-login!");\n```',
    '<h1>欢迎使用 xf-login</h1><p>这是一个基于 Cloudflare Workers + Pages 的博客账号系统。</p><h2>功能特性</h2><ul><li>🔐 完整的账号认证系统</li><li>📝 文章管理（支持 GitHub 同步）</li><li>💬 评论管理（基于 GitHub Discussions）</li><li>🔑 API 密钥（提供给第三方网站）</li><li>🌐 OAuth 登录（GitHub, Google）</li></ul><pre><code>console.log("Hello, xf-login!");</code></pre>',
    'published',
    'public',
    'admin-001',
    strftime('%s', 'now') * 1000,
    strftime('%s', 'now') * 1000,
    strftime('%s', 'now') * 1000
);

-- 关联文章标签
INSERT OR IGNORE INTO article_tags (article_id, tag_id)
VALUES ('article-001', 'tag-001'), ('article-001', 'tag-004');