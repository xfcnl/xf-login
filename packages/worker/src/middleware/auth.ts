import { createMiddleware } from 'hono/factory';
import { getCookie } from 'hono/cookie';
import type { CloudflareBindings, JWTPayload, User, Session, ApiKey, RequestContext, ApiPermission } from '../types';
import { createAuthService } from '../services/auth';
import { createRepositories, Repositories } from '../db/repositories';

// 扩展 Hono 的 Context 类型
declare module 'hono' {
  interface ContextVariableMap {
    auth: RequestContext;
    repos: Repositories;
    authService: ReturnType<typeof createAuthService>;
  }
}

// 获取仓库实例中间件
export const repositoriesMiddleware = createMiddleware<{ Bindings: CloudflareBindings }>(async (c, next) => {
  const repos = createRepositories(c.env.DB);
  c.set('repos', repos);
  c.set('authService', createAuthService(c.env));
  await next();
});

// JWT 认证中间件
export const authMiddleware = createMiddleware<{ Bindings: CloudflareBindings }>(async (c, next) => {
  const authHeader = c.req.header('Authorization');
  const authService = c.get('authService');

  let user: User | null = null;
  let session: Session | null = null;
  let apiKey: ApiKey | null = null;

  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);

    // 先尝试作为 API Key 验证（以 xf_ 开头）
    if (token.startsWith('xf_')) {
      const result = await authService.verifyApiKey(token);
      if (result) {
        apiKey = result.apiKey;
        user = result.user;
      }
    } else {
      // 作为 JWT 验证
      const payload = await authService.verifyToken(token);
      if (payload) {
        user = await authService.repos.users.findById(payload.sub);
        if (user && user.status === 'active') {
          // 查找对应的会话
          const sessions = await authService.repos.sessions.findByUserId(user.id);
          session = sessions.find(s => s.id === payload.jti) || null;
        } else {
          user = null;
        }
      }
    }
  }

  // 也支持从 Cookie 读取（用于 Web 端）
  if (!user && !apiKey) {
    const sessionCookie = getCookie(c, 'session');
    if (sessionCookie) {
      const result = await authService.validateSession(sessionCookie);
      if (result) {
        user = result.user;
        session = result.session;
      }
    }
  }

  c.set('auth', { user, session, apiKey });
  await next();
});

// 可选认证中间件（不强制要求登录）
export const optionalAuthMiddleware = createMiddleware<{ Bindings: CloudflareBindings }>(async (c, next) => {
  const authHeader = c.req.header('Authorization');
  const authService = c.get('authService');

  let user: User | null = null;
  let session: Session | null = null;
  let apiKey: ApiKey | null = null;

  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);

    if (token.startsWith('xf_')) {
      const result = await authService.verifyApiKey(token);
      if (result) {
        apiKey = result.apiKey;
        user = result.user;
      }
    } else {
      const payload = await authService.verifyToken(token);
      if (payload) {
        user = await authService.repos.users.findById(payload.sub);
        if (user && user.status === 'active') {
          const sessions = await authService.repos.sessions.findByUserId(user.id);
          session = sessions.find(s => s.id === payload.jti) || null;
        } else {
          user = null;
        }
      }
    }
  }

  if (!user && !apiKey) {
    const sessionCookie = getCookie(c, 'session');
    if (sessionCookie) {
      const result = await authService.validateSession(sessionCookie);
      if (result) {
        user = result.user;
        session = result.session;
      }
    }
  }

  c.set('auth', { user, session, apiKey });
  await next();
});

// 要求登录中间件
export const requireAuth = createMiddleware<{ Bindings: CloudflareBindings }>(async (c, next) => {
  const auth = c.get('auth');
  if (!auth.user && !auth.apiKey) {
    return c.json({ success: false, error: { code: 'UNAUTHORIZED', message: '需要登录' } }, 401);
  }
  await next();
});

// 要求管理员权限中间件
export const requireAdmin = createMiddleware<{ Bindings: CloudflareBindings }>(async (c, next) => {
  const auth = c.get('auth');
  if (!auth.user || auth.user.role !== 'admin') {
    return c.json({ success: false, error: { code: 'FORBIDDEN', message: '需要管理员权限' } }, 403);
  }
  await next();
});

// API Key 权限检查中间件
export const requireApiPermission = (permission: ApiPermission) =>
  createMiddleware<{ Bindings: CloudflareBindings }>(async (c, next) => {
    const auth = c.get('auth');
    const authService = c.get('authService');

    if (!auth.apiKey) {
      return c.json({ success: false, error: { code: 'FORBIDDEN', message: '需要 API Key 认证' } }, 403);
    }

    const hasPermission = await authService.checkApiPermission(auth.apiKey, permission);
    if (!hasPermission) {
      return c.json({ success: false, error: { code: 'FORBIDDEN', message: `缺少权限: ${permission}` } }, 403);
    }

    // 检查域名白名单
    if (auth.apiKey.allowed_origins) {
      const allowedOrigins = JSON.parse(auth.apiKey.allowed_origins) as string[];
      const origin = c.req.header('Origin') || c.req.header('Referer');
      if (origin && !allowedOrigins.some(o => origin.startsWith(o))) {
        return c.json({ success: false, error: { code: 'FORBIDDEN', message: '域名不在白名单中' } }, 403);
      }
    }

    await next();
  });

// CORS 中间件
export const corsMiddleware = createMiddleware<{ Bindings: CloudflareBindings }>(async (c, next) => {
  const origin = c.req.header('Origin');
  const frontendUrl = c.env.FRONTEND_URL;

  // 允许的源
  const allowedOrigins = [
    frontendUrl,
    'http://localhost:5173',
    'http://localhost:3000',
    'https://xf-login.pages.dev',
  ].filter(Boolean);

  if (origin && (allowedOrigins.includes(origin) || c.env.ENVIRONMENT === 'development')) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Credentials', 'true');
  }

  c.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  c.header('Access-Control-Max-Age', '86400');

  if (c.req.method === 'OPTIONS') {
    return c.newResponse(null, 204);
  }

  await next();
});

// 速率限制中间件（简单实现，生产环境建议用 KV）
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

export const rateLimitMiddleware = (maxRequests = 100, windowMs = 60 * 1000) =>
  createMiddleware<{ Bindings: CloudflareBindings }>(async (c, next) => {
    const ip = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || 'unknown';
    const key = `ratelimit:${ip}`;
    const now = Date.now();

    const record = rateLimitMap.get(key);
    if (!record || now > record.resetAt) {
      rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    } else if (record.count >= maxRequests) {
      return c.json({ success: false, error: { code: 'RATE_LIMITED', message: '请求过于频繁，请稍后再试' } }, 429);
    } else {
      record.count++;
    }

    c.header('X-RateLimit-Limit', maxRequests.toString());
    c.header('X-RateLimit-Remaining', Math.max(0, maxRequests - (record?.count || 0)).toString());
    c.header('X-RateLimit-Reset', Math.ceil((record?.resetAt || now + windowMs) / 1000).toString());

    await next();
  });

// 审计日志中间件
export const auditLogMiddleware = (action: string, resourceType: string) =>
  createMiddleware<{ Bindings: CloudflareBindings }>(async (c, next) => {
    const auth = c.get('auth');
    const repos = c.get('repos');

    // 记录请求前的状态（如果是更新操作）
    const resourceId = c.req.param('id') || c.req.query('id');

    await next();

    // 记录操作日志
    if (auth.user || auth.apiKey) {
      await repos.auditLogs.create({
        user_id: auth.user?.id || auth.apiKey?.user_id || null,
        action,
        resource_type: resourceType,
        resource_id: resourceId || null,
        old_data: null, // 可以在具体路由中设置
        new_data: null,
        ip: c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || null,
        user_agent: c.req.header('User-Agent') || null,
      });
    }
  });