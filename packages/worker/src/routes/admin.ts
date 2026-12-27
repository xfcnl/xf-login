import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { createAuthService } from '../services/auth';
import { createGitHubService } from '../services/github';
import { createRepositories } from '../db/repositories';
import { requireAuth, requireAdmin } from '../middleware/auth';
import type { CloudflareBindings, ApiResponse } from '../types';

const admin = new Hono<{ Bindings: CloudflareBindings }>();

// 所有管理路由需要管理员权限
admin.use('/*', requireAuth, requireAdmin);

const userQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
  role: z.enum(['user', 'admin']).optional(),
  status: z.enum(['active', 'banned', 'pending']).optional(),
  search: z.string().optional(),
});

const auditQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(50),
  userId: z.string().optional(),
  action: z.string().optional(),
  resourceType: z.string().optional(),
  startDate: z.coerce.number().optional(),
  endDate: z.coerce.number().optional(),
});

// ==================== 仪表盘统计 ====================
admin.get('/stats', async (c) => {
  const repos = createRepositories(c.env.DB);

  const [usersCount, articlesCount, commentsCount, publishedCount] = await Promise.all([
    repos.users.list({ page: 1, pageSize: 1 }),
    repos.articles.list({ page: 1, pageSize: 1 }),
    repos.comments.list({ page: 1, pageSize: 1 }),
    repos.articles.list({ page: 1, pageSize: 1, status: 'published' }),
  ]);

  return c.json<ApiResponse>({
    success: true,
    data: {
      users: { total: usersCount.total },
      articles: { total: articlesCount.total, published: publishedCount.total, drafts: articlesCount.total - publishedCount.total },
      comments: { total: commentsCount.total },
    },
  });
});

// ==================== 用户管理 ====================
// 用户列表
admin.get('/users', zValidator('query', userQuerySchema), async (c) => {
  const params = c.req.valid('query');
  const repos = createRepositories(c.env.DB);
  const result = await repos.users.list(params);

  return c.json<ApiResponse>({
    success: true,
    data: result.items.map(u => ({
      id: u.id,
      email: u.email,
      username: u.username,
      displayName: u.display_name,
      avatarUrl: u.avatar_url,
      role: u.role,
      status: u.status,
      emailVerified: u.email_verified === 1,
      lastLoginAt: u.last_login_at,
      createdAt: u.created_at,
    })),
    meta: {
      pagination: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: result.totalPages,
      },
    },
  });
});

// 封禁用户
admin.post('/users/:id/ban', zValidator('json', z.object({ reason: z.string().max(200).optional() })), async (c) => {
  const id = c.req.param('id');
  const auth = c.get('auth');
  const authService = createAuthService(c.env);
  const repos = createRepositories(c.env.DB);

  if (id === auth.user!.id) {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_ACTION', message: '不能封禁自己' } }, 400);
  }

  const user = await authService.banUser(id);
  if (!user) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '用户不存在' } }, 404);
  }

  // 吊销所有会话
  await repos.sessions.deleteByUserId(id);

  return c.json<ApiResponse>({ success: true, data: { message: '用户已封禁' } });
});

// 解封用户
admin.post('/users/:id/unban', async (c) => {
  const id = c.req.param('id');
  const authService = createAuthService(c.env);

  const user = await authService.unbanUser(id);
  if (!user) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '用户不存在' } }, 404);
  }

  return c.json<ApiResponse>({ success: true, data: { message: '用户已解封' } });
});

// 修改用户角色
admin.patch('/users/:id/role', zValidator('json', z.object({ role: z.enum(['user', 'admin']) })), async (c) => {
  const id = c.req.param('id');
  const auth = c.get('auth');
  const { role } = c.req.valid('json');
  const authService = createAuthService(c.env);

  if (id === auth.user!.id) {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_ACTION', message: '不能修改自己的角色' } }, 400);
  }

  const user = await authService.setUserRole(id, role);
  if (!user) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '用户不存在' } }, 404);
  }

  return c.json<ApiResponse>({ success: true, data: { message: `用户角色已修改为 ${role}` } });
});

// 删除用户
admin.delete('/users/:id', async (c) => {
  const id = c.req.param('id');
  const auth = c.get('auth');
  const repos = createRepositories(c.env.DB);

  if (id === auth.user!.id) {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_ACTION', message: '不能删除自己' } }, 400);
  }

  // 先吊销所有会话
  await repos.sessions.deleteByUserId(id);
  const success = await repos.users.delete(id);

  if (!success) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '用户不存在' } }, 404);
  }

  return c.json<ApiResponse>({ success: true, data: { message: '用户已删除' } });
});

// ==================== 评论管理 ====================
// 评论列表（所有）
admin.get('/comments', zValidator('query', z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
  articleId: z.string().optional(),
  authorId: z.string().optional(),
})), async (c) => {
  const params = c.req.valid('query');
  const repos = createRepositories(c.env.DB);
  const result = await repos.comments.list(params);

  // 获取关联文章信息
  const commentsWithArticle = await Promise.all(
    result.items.map(async (comment) => {
      const article = await repos.articles.findById(comment.article_id);
      return {
        ...comment,
        article: article ? { id: article.id, title: article.title, slug: article.slug } : null,
      };
    })
  );

  return c.json<ApiResponse>({
    success: true,
    data: commentsWithArticle,
    meta: {
      pagination: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: result.totalPages,
      },
    },
  });
});

// 删除评论
admin.delete('/comments/:id', async (c) => {
  const id = c.req.param('id');
  const repos = createRepositories(c.env.DB);
  const comment = await repos.comments.findById(id);

  if (!comment) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '评论不存在' } }, 404);
  }

  // 如果是 GitHub 评论，尝试删除
  if (comment.github_comment_id) {
    try {
      const github = createGitHubService(c.env);
      await github.deleteComment(comment.github_comment_id);
    } catch (error) {
      console.error('Failed to delete GitHub comment:', error);
    }
  }

  await repos.comments.delete(id);
  return c.json<ApiResponse>({ success: true, data: { message: '评论已删除' } });
});

// ==================== 同步管理 ====================
// 同步状态统计
admin.get('/sync/stats', async (c) => {
  const repos = createRepositories(c.env.DB);

  const all = await repos.articles.list({ page: 1, pageSize: 1 });
  const published = await repos.articles.list({ page: 1, pageSize: 1000, status: 'published' });
  const comments = await repos.comments.list({ page: 1, pageSize: 1 });

  const synced = published.items.filter(a => !!a.github_sha).length;

  return c.json<ApiResponse>({
    success: true,
    data: {
      totalArticles: all.total,
      syncedArticles: synced,
      unsyncedArticles: published.total - synced,
      totalComments: comments.total,
      githubComments: 0,
    },
  });
});

// 推送所有已发布文章到 GitHub
admin.post('/sync/push-articles', async (c) => {
  const github = createGitHubService(c.env);
  const repos = createRepositories(c.env.DB);

  const limit = Number(c.req.query('limit')) || 10;
  const result = await repos.articles.list({ page: 1, pageSize: limit, status: 'published' });
  let synced = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const article of result.items) {
    try {
      await Promise.race([
        github.syncArticleToGitHub(article),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 15000))
      ]);
      synced++;
    } catch (error) {
      failed++;
      errors.push(`${article.title}: ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }

  return c.json<ApiResponse>({
    success: true,
    data: { synced, failed, errors, message: `推送完成：成功 ${synced} 篇，失败 ${failed} 篇` },
  });
});

// 从 GitHub 仓库导入现有 Hexo 文章到 D1（一次性）
admin.post('/sync/import-posts', async (c) => {
  const auth = c.get('auth');
  const github = createGitHubService(c.env);

  try {
    const result = await github.importExistingHexoPosts(auth.user!.id);
    return c.json<ApiResponse>({
      success: true,
      data: {
        message: `导入完成：${result.imported} 篇新增，${result.skipped} 篇跳过`,
        imported: result.imported,
        skipped: result.skipped,
        errors: result.errors,
      },
    });
  } catch (error) {
    console.error('Import posts error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'IMPORT_FAILED', message: '导入失败' } }, 500);
  }
});

// 手动同步所有文章的评论
admin.post('/sync/comments', async (c) => {
  const github = createGitHubService(c.env);

  try {
    await github.syncAllPublishedArticlesComments();
    return c.json<ApiResponse>({ success: true, data: { message: '评论同步完成' } });
  } catch (error) {
    console.error('Sync comments error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'SYNC_FAILED', message: '同步失败' } }, 500);
  }
});

// 同步指定文章的评论
admin.post('/sync/comments/:articleId', async (c) => {
  const articleId = c.req.param('articleId');
  const repos = createRepositories(c.env.DB);
  const github = createGitHubService(c.env);

  const article = await repos.articles.findById(articleId);
  if (!article) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '文章不存在' } }, 404);
  }

  try {
    const discussion = await github.getDiscussionForArticle(article);
    if (!discussion) {
      return c.json<ApiResponse>({ success: false, error: { code: 'NO_DISCUSSION', message: '该文章没有对应的 Discussion' } }, 404);
    }
    await github.syncCommentsFromDiscussion(article, discussion);
    return c.json<ApiResponse>({ success: true, data: { message: '评论同步完成' } });
  } catch (error) {
    console.error('Sync article comments error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'SYNC_FAILED', message: '同步失败' } }, 500);
  }
});

// ==================== GitHub Discussions 评论管理（使用管理员自己的 GitHub 授权） ====================

/** 取出当前管理员保存的 GitHub OAuth 令牌（优先找有仓库权限的） */
async function getViewerGitHubToken(c: any): Promise<{ token: string; scope: string; login: string | null; accountId: string } | null> {
  const user = c.get('auth')?.user;
  if (!user) return null;
  const repos = createRepositories(c.env.DB);
  const accounts = await repos.oauthAccounts.findByUserId(user.id);
  const githubAccounts = accounts.filter((a) => a.provider === 'github' && a.access_token);
  if (!githubAccounts.length) return null;

  // 优先找有仓库写权限的 token (repo 或 public_repo)
  const wantedScope = c.env.GITHUB_REPO_SCOPE || 'public_repo';
  const repoAccount = githubAccounts.find((a) => {
    const scopes = (a.scope || '').split(/[,\s]+/).filter(Boolean);
    return scopes.includes('repo') || scopes.includes(wantedScope);
  });

  const gh = repoAccount ?? githubAccounts[0]!;
  return { token: gh.access_token as string, scope: gh.scope || '', login: gh.provider_username, accountId: gh.id };
}

function hasRepoScope(scope: string, env: CloudflareBindings): boolean {
  if (!scope) return false;
  const scopes = scope.split(/[,\s]+/).filter(Boolean);
  if (scopes.includes('repo')) return true;
  const wanted = env.GITHUB_REPO_SCOPE || 'public_repo';
  return scopes.includes(wanted);
}

/** GitHub 返回 401（Bad credentials）说明数据库里缓存的令牌已失效 */
function isGithubAuthError(error: unknown): boolean {
  return !!(error && typeof error === 'object' && 'status' in error && (error as { status?: unknown }).status === 401);
}

/** 统一处理 Discussion 路由的 GitHub 调用错误 */
async function handleGithubError(c: any, error: unknown, info: { accountId: string } | null, logLabel: string, fallbackMessage: string) {
  console.error(`${logLabel}:`, error);
  if (isGithubAuthError(error)) {
    if (info?.accountId) {
      try {
        const repos = createRepositories(c.env.DB);
        await repos.oauthAccounts.update(info.accountId, { access_token: null, scope: '' });
      } catch (e) {
        console.error('Failed to invalidate GitHub token:', e);
      }
    }
    return c.json({ success: false, error: { code: 'GITHUB_TOKEN_INVALID', message: 'GitHub 授权已失效（Bad credentials），请重新授权 GitHub 账号' } } satisfies ApiResponse, 403);
  }
  return c.json({ success: false, error: { code: 'GITHUB_API_ERROR', message: error instanceof Error ? error.message : fallbackMessage } } satisfies ApiResponse, 502);
}

// 当前管理员 GitHub 授权状态
admin.get('/discussions/status', async (c) => {
  const info = await getViewerGitHubToken(c);
  const configured = !!c.env.GITHUB_CLIENT_ID && !!c.env.GITHUB_REPO_OWNER;

  return c.json<ApiResponse>({
    success: true,
    data: {
      configured,
      authorized: !!info,
      canManage: !!info && hasRepoScope(info.scope, c.env),
      login: info?.login ?? null,
      scope: info?.scope ?? null,
      repo: `${c.env.GITHUB_REPO_OWNER}/${c.env.GITHUB_REPO_NAME}`,
      authorizeUrl: `${new URL(c.req.url).origin}/api/auth/github/authorize-repo`,
    },
  });
});

// 撤销 GitHub 仓库授权（删除带有 repo/public_repo scope 的 OAuth 账号）
admin.delete('/discussions/auth', async (c) => {
  const user = c.get('auth')?.user;
  if (!user) {
    return c.json<ApiResponse>({ success: false, error: { code: 'UNAUTHORIZED', message: '需要登录' } }, 401);
  }

  const repos = createRepositories(c.env.DB);
  const accounts = await repos.oauthAccounts.findByUserId(user.id);
  const githubAccounts = accounts.filter((a: any) => a.provider === 'github' && a.access_token);

  const wantedScope = c.env.GITHUB_REPO_SCOPE || 'public_repo';
  const repoAccounts = githubAccounts.filter((a: any) => {
    const scopes = (a.scope || '').split(/[,\s]+/).filter(Boolean);
    return scopes.includes('repo') || scopes.includes(wantedScope);
  });

  if (!repoAccounts.length) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '未找到可撤销的仓库授权' } }, 404);
  }

  for (const acc of repoAccounts) {
    await repos.oauthAccounts.delete(acc.id);
  }

  // 同步清理本地缓存的 GitHub 评论（可选）
  // await repos.comments.deleteByGithubDiscussionId(...);

  return c.json<ApiResponse>({ success: true, data: { message: `已撤销 ${repoAccounts.length} 个仓库授权` } });
});

// Discussion 列表
admin.get('/discussions', zValidator('query', z.object({
  first: z.coerce.number().int().positive().max(100).default(30),
  after: z.string().optional(),
  search: z.string().optional(),
})), async (c) => {
  const info = await getViewerGitHubToken(c);
  if (!info) {
    return c.json<ApiResponse>({ success: false, error: { code: 'GITHUB_AUTH_REQUIRED', message: '需要先用 GitHub 账号授权' } }, 401);
  }
  if (!hasRepoScope(info.scope, c.env)) {
    return c.json<ApiResponse>({ success: false, error: { code: 'GITHUB_SCOPE_REQUIRED', message: 'GitHub 授权缺少仓库权限，请重新授权' } }, 403);
  }

  const params = c.req.valid('query');
  try {
    const github = createGitHubService(c.env, info.token);
    const result = await github.listDiscussions(params);
    return c.json<ApiResponse>({ success: true, data: result.items, meta: { pagination: { page: 1, pageSize: result.items.length, total: result.total, totalPages: 1 } } });
  } catch (error) {
    return handleGithubError(c, error, info, 'List discussions error', 'GitHub API 调用失败');
  }
});

// 单个 Discussion 的评论
admin.get('/discussions/:id/comments', async (c) => {
  const info = await getViewerGitHubToken(c);
  if (!info) {
    return c.json<ApiResponse>({ success: false, error: { code: 'GITHUB_AUTH_REQUIRED', message: '需要先用 GitHub 账号授权' } }, 401);
  }

  const id = c.req.param('id');
  try {
    const github = createGitHubService(c.env, info.token);
    const result = await github.getDiscussionComments(id);
    if (!result) {
      return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: 'Discussion 不存在' } }, 404);
    }
    return c.json<ApiResponse>({ success: true, data: result });
  } catch (error) {
    return handleGithubError(c, error, info, 'Get discussion comments error', 'GitHub API 调用失败');
  }
});

// 在 Discussion 下发顶级评论
admin.post('/discussions/:id/comment', zValidator('json', z.object({
  body: z.string().min(1, '内容不能为空').max(10000),
})), async (c) => {
  const info = await getViewerGitHubToken(c);
  if (!info) {
    return c.json<ApiResponse>({ success: false, error: { code: 'GITHUB_AUTH_REQUIRED', message: '需要先用 GitHub 账号授权' } }, 401);
  }

  const id = c.req.param('id');
  const { body } = c.req.valid('json');
  try {
    const github = createGitHubService(c.env, info.token);
    const comment = await github.postCommentToDiscussion(id, body);
    return c.json<ApiResponse>({ success: true, data: { comment } });
  } catch (error) {
    return handleGithubError(c, error, info, 'Post discussion comment error', '发表评论失败');
  }
});

// 回复某条评论
admin.post('/discussions/comments/:commentId/reply', zValidator('json', z.object({
  body: z.string().min(1, '内容不能为空').max(10000),
})), async (c) => {
  const info = await getViewerGitHubToken(c);
  if (!info) {
    return c.json<ApiResponse>({ success: false, error: { code: 'GITHUB_AUTH_REQUIRED', message: '需要先用 GitHub 账号授权' } }, 401);
  }

  const commentId = c.req.param('commentId');
  const { body } = c.req.valid('json');
  try {
    const github = createGitHubService(c.env, info.token);
    const comment = await github.replyToComment(commentId, body);
    return c.json<ApiResponse>({ success: true, data: { comment } });
  } catch (error) {
    return handleGithubError(c, error, info, 'Reply comment error', '回复失败');
  }
});

// 删除评论
admin.delete('/discussions/comments/:commentId', async (c) => {
  const info = await getViewerGitHubToken(c);
  if (!info) {
    return c.json<ApiResponse>({ success: false, error: { code: 'GITHUB_AUTH_REQUIRED', message: '需要先用 GitHub 账号授权' } }, 401);
  }

  const commentId = c.req.param('commentId');
  try {
    const github = createGitHubService(c.env, info.token);
    await github.deleteComment(commentId);

    // 顺便同步本地缓存
    const repos = createRepositories(c.env.DB);
    const local = await repos.comments.findByGithubCommentId(commentId);
    if (local) await repos.comments.delete(local.id);

    return c.json<ApiResponse>({ success: true, data: { message: '评论已删除' } });
  } catch (error) {
    return handleGithubError(c, error, info, 'Delete discussion comment error', '删除失败');
  }
});

// ==================== 审计日志 ====================
admin.get('/audit-logs', zValidator('query', auditQuerySchema), async (c) => {
  const params = c.req.valid('query');
  const repos = createRepositories(c.env.DB);
  const result = await repos.auditLogs.list(params);

  return c.json<ApiResponse>({
    success: true,
    data: result.items,
    meta: {
      pagination: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: result.totalPages,
      },
    },
  });
});

export default admin;