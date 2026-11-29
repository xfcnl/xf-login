import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { createAuthService } from '../services/auth';
import { createRepositories } from '../db/repositories';
import { requireApiPermission, requireAuth } from '../middleware/auth';
import type { CloudflareBindings, ApiResponse } from '../types';

// 这个路由用于向第三方网站提供账号认证服务
const oauth2 = new Hono<{ Bindings: CloudflareBindings }>();

const verifyTokenSchema = z.object({
  token: z.string().min(1, '请提供 token'),
});

const introspectSchema = z.object({
  token: z.string().min(1),
});

const exchangeSchema = z.object({
  apiKey: z.string().min(1),
  token: z.string().min(1),
});

// 验证 JWT token（供第三方后端调用）
oauth2.post('/verify', zValidator('json', verifyTokenSchema), async (c) => {
  const { token } = c.req.valid('json');
  const authService = createAuthService(c.env);

  const payload = await authService.verifyToken(token);
  if (!payload) {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_TOKEN', message: 'Token 无效或已过期' } }, 401);
  }

  const repos = createRepositories(c.env.DB);
  const user = await repos.users.findById(payload.sub);
  if (!user || user.status !== 'active') {
    return c.json<ApiResponse>({ success: false, error: { code: 'USER_INVALID', message: '用户不存在或已被禁用' } }, 401);
  }

  return c.json<ApiResponse>({
    success: true,
    data: {
      valid: true,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        displayName: user.display_name,
        avatarUrl: user.avatar_url,
        role: user.role,
        emailVerified: user.email_verified === 1,
      },
      token: {
        issuedAt: payload.iat,
        expiresAt: payload.exp,
        issuer: payload.iss,
        audience: payload.aud,
      },
    },
  });
});

// OAuth2 风格 introspect（需要 API Key）
oauth2.post('/introspect', requireApiPermission('auth:verify'), zValidator('json', introspectSchema), async (c) => {
  const { token } = c.req.valid('json');
  const authService = createAuthService(c.env);

  const payload = await authService.verifyToken(token);
  if (!payload) {
    return c.json({ active: false });
  }

  const repos = createRepositories(c.env.DB);
  const user = await repos.users.findById(payload.sub);

  return c.json({
    active: !!user && user.status === 'active',
    sub: payload.sub,
    username: payload.username,
    email: payload.email,
    role: payload.role,
    iss: payload.iss,
    aud: payload.aud,
    iat: payload.iat,
    exp: payload.exp,
    jti: payload.jti,
  });
});

// 获取当前用户信息（供第三方用 API Key 读取）
oauth2.get('/userinfo', requireApiPermission('users:read'), async (c) => {
  const auth = c.get('auth');
  const repos = createRepositories(c.env.DB);

  // 支持通过 ?userId= 查询其他用户
  const targetId = c.req.query('userId') || auth.user?.id;
  if (!targetId) {
    return c.json<ApiResponse>({ success: false, error: { code: 'BAD_REQUEST', message: '缺少 userId' } }, 400);
  }

  const user = await repos.users.findById(targetId);
  if (!user) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '用户不存在' } }, 404);
  }

  return c.json({
    sub: user.id,
    username: user.username,
    email: user.email,
    display_name: user.display_name,
    avatar_url: user.avatar_url,
    role: user.role,
    email_verified: user.email_verified === 1,
    created_at: user.created_at,
  });
});

// 通过 API Key 登录（服务器到服务器）
// 用 API Key 换取指定用户的 token
oauth2.post('/token', requireApiPermission('auth:login'), zValidator('json', z.object({ userId: z.string().min(1) })), async (c) => {
  const { userId } = c.req.valid('json');
  const authService = createAuthService(c.env);
  const repos = createRepositories(c.env.DB);

  const user = await repos.users.findById(userId);
  if (!user || user.status !== 'active') {
    return c.json<ApiResponse>({ success: false, error: { code: 'USER_INVALID', message: '用户不存在或已被禁用' } }, 404);
  }

  const { accessToken, refreshToken } = await authService.createSession(
    user,
    c.req.header('User-Agent') || null,
    c.req.header('CF-Connecting-IP') || null,
    false
  );

  return c.json({
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: 'Bearer',
    expires_in: 3600,
  });
});

// 吊销 token
oauth2.post('/revoke', requireApiPermission('auth:verify'), zValidator('json', introspectSchema), async (c) => {
  const { token } = c.req.valid('json');
  const authService = createAuthService(c.env);

  const payload = await authService.verifyToken(token);
  if (payload) {
    await authService.revokeSession(payload.jti);
  }

  // OAuth2 规范：无论成功与否都返回 200
  return c.json({ success: true });
});

export default oauth2;