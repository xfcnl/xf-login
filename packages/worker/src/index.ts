import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { ZodError } from 'zod';
import { prettyJSON } from 'hono/pretty-json';
import { secureHeaders } from 'hono/secure-headers';
import { HTTPException } from 'hono/http-exception';

import authRoutes from './routes/auth';
import articleRoutes from './routes/articles';
import commentRoutes from './routes/comments';
import userRoutes from './routes/users';
import adminRoutes from './routes/admin';
import oauth2Routes from './routes/oauth2';

import { repositoriesMiddleware, authMiddleware } from './middleware/auth';
import type { CloudflareBindings, ApiResponse } from './types';

const app = new Hono<{ Bindings: CloudflareBindings }>();

// ==================== 全局中间件 ====================
// 不记录查询参数，避免 OAuth 回调中的授权码进入应用日志。
app.use('*', async (c, next) => {
  await next();
  console.log(`${c.req.method} ${c.req.path} ${c.res.status}`);
});
app.use('*', prettyJSON());
app.use('*', secureHeaders());

// CORS
app.use('*', cors({
  origin: (origin, c) => {
    const allowed = [
      c.env.FRONTEND_URL,
      'http://localhost:5173',
      'http://localhost:3000',
    ].filter(Boolean);

    if (c.env.ENVIRONMENT === 'development') return origin || '*';
    if (allowed.includes(origin)) return origin;
    // 允许第三方通过 API Key 调用（无 origin 或 origin 在 key 白名单内）
    return origin || '*';
  },
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Guest-Name'],
  exposeHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
  maxAge: 86400,
  credentials: true,
}));

// 仓库和认证服务注入
app.use('*', repositoriesMiddleware);
app.use('*', authMiddleware);

// ==================== 健康检查 ====================
app.get('/', (c) => {
  return c.json({
    name: 'xf-login-api',
    version: '0.0.1',
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

app.get('/health', async (c) => {
  // 检查 D1 连接
  let dbOk = false;
  try {
    await c.env.DB.prepare('SELECT 1').first();
    dbOk = true;
  } catch {
    dbOk = false;
  }

  return c.json({
    status: dbOk ? 'healthy' : 'degraded',
    services: {
      database: dbOk ? 'ok' : 'error',
    },
    timestamp: new Date().toISOString(),
  }, dbOk ? 200 : 503);
});

// ==================== API 路由 ====================
app.route('/api/auth', authRoutes);
app.route('/api/articles', articleRoutes);
app.route('/api/comments', commentRoutes);
app.route('/api/users', userRoutes);
app.route('/api/admin', adminRoutes);
app.route('/api/oauth2', oauth2Routes);

// ==================== 错误处理 ====================
app.notFound((c) => {
  return c.json<ApiResponse>({
    success: false,
    error: { code: 'NOT_FOUND', message: `路径 ${c.req.path} 不存在` },
  }, 404);
});

app.onError((err, c) => {
  if (err instanceof ZodError && c.req.path.startsWith('/api/articles')) {
    const issue = err.issues[0];
    return c.json<ApiResponse>({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: issue ? `${issue.path.join('.')}: ${issue.message}` : '文章参数无效' },
    }, 400);
  }
  if (err instanceof HTTPException) {
    return c.json<ApiResponse>({
      success: false,
      error: { code: 'HTTP_ERROR', message: err.message },
    }, err.status);
  }

  console.error('Unhandled error:', err);
  return c.json<ApiResponse>({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: c.env.ENVIRONMENT === 'development' ? err.message : '服务器内部错误',
    },
  }, 500);
});

// ==================== 定时任务 ====================
export default {
  fetch: app.fetch,

  // Cron 触发器：每天同步 GitHub 评论
  async scheduled(event: ScheduledEvent, env: CloudflareBindings, ctx: ExecutionContext): Promise<void> {
    console.log('[Cron] Starting daily sync...');

    const { createGitHubService } = await import('./services/github');
    const { createRepositories } = await import('./db/repositories');

    ctx.waitUntil((async () => {
      try {
        const github = createGitHubService(env);
        await github.syncAllPublishedArticlesComments();
        console.log('[Cron] Comments sync completed');

        // 清理过期会话
        const repos = createRepositories(env.DB);
        const deleted = await repos.sessions.deleteExpired();
        console.log(`[Cron] Cleaned ${deleted} expired sessions`);
      } catch (error) {
        console.error('[Cron] Sync failed:', error);
      }
    })());
  },
};