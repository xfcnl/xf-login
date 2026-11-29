import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { createAuthService } from '../services/auth';
import { createRepositories } from '../db/repositories';
import { requireAuth } from '../middleware/auth';
import type { CloudflareBindings, ApiResponse, ApiPermission } from '../types';

const users = new Hono<{ Bindings: CloudflareBindings }>();

// 所有用户路由都需要登录
users.use('/*', requireAuth);

const updateProfileSchema = z.object({
  displayName: z.string().min(1).max(50).optional(),
  avatarUrl: z.string().url().optional().or(z.literal('')),
  email: z.string().email().optional(),
  username: z.string().min(3).max(20).regex(/^[a-zA-Z0-9_]+$/).optional(),
});

const createApiKeySchema = z.object({
  name: z.string().min(1, '请填写名称').max(50),
  permissions: z.array(z.enum([
    'users:read', 'users:write',
    'articles:read', 'articles:write',
    'comments:read', 'comments:write',
    'auth:verify', 'auth:login',
  ])).min(1, '至少选择一项权限'),
  allowedOrigins: z.array(z.string().url()).optional(),
  expiresInDays: z.number().int().positive().max(3650).optional(),
});

// 获取当前用户详细资料
users.get('/me', async (c) => {
  const auth = c.get('auth');
  const repos = createRepositories(c.env.DB);

  const oauthAccounts = await repos.oauthAccounts.findByUserId(auth.user!.id);
  const sessions = await repos.sessions.findByUserId(auth.user!.id);

  return c.json<ApiResponse>({
    success: true,
    data: {
      user: {
        id: auth.user!.id,
        email: auth.user!.email,
        username: auth.user!.username,
        displayName: auth.user!.display_name,
        avatarUrl: auth.user!.avatar_url,
        role: auth.user!.role,
        emailVerified: auth.user!.email_verified === 1,
        lastLoginAt: auth.user!.last_login_at,
        createdAt: auth.user!.created_at,
      },
      oauthAccounts: oauthAccounts.map(a => ({ provider: a.provider, username: a.provider_username, linkedAt: a.created_at })),
      sessions: sessions.map(s => ({
        id: s.id,
        userAgent: s.user_agent,
        ip: s.ip,
        createdAt: s.created_at,
        expiresAt: s.expires_at,
        current: s.id === auth.session?.id,
      })),
    },
  });
});

// 更新资料
users.patch('/me', zValidator('json', updateProfileSchema), async (c) => {
  const auth = c.get('auth');
  const data = c.req.valid('json');
  const authService = createAuthService(c.env);

  try {
    const updated = await authService.updateProfile(auth.user!.id, data);
    return c.json<ApiResponse>({
      success: true,
      data: {
        user: {
          id: updated!.id,
          email: updated!.email,
          username: updated!.username,
          displayName: updated!.display_name,
          avatarUrl: updated!.avatar_url,
          emailVerified: updated!.email_verified === 1,
        },
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'EMAIL_ALREADY_EXISTS') {
        return c.json<ApiResponse>({ success: false, error: { code: 'EMAIL_ALREADY_EXISTS', message: '邮箱已被使用' } }, 400);
      }
      if (error.message === 'USERNAME_ALREADY_EXISTS') {
        return c.json<ApiResponse>({ success: false, error: { code: 'USERNAME_ALREADY_EXISTS', message: '用户名已被占用' } }, 400);
      }
    }
    console.error('Update profile error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'INTERNAL_ERROR', message: '更新资料失败' } }, 500);
  }
});

// 获取会话列表
users.get('/me/sessions', async (c) => {
  const auth = c.get('auth');
  const repos = createRepositories(c.env.DB);
  const sessions = await repos.sessions.findByUserId(auth.user!.id);

  return c.json<ApiResponse>({
    success: true,
    data: sessions.map(s => ({
      id: s.id,
      userAgent: s.user_agent,
      ip: s.ip,
      createdAt: s.created_at,
      expiresAt: s.expires_at,
      current: s.id === auth.session?.id,
    })),
  });
});

// 吊销指定会话
users.delete('/me/sessions/:id', async (c) => {
  const auth = c.get('auth');
  const sessionId = c.req.param('id');
  const repos = createRepositories(c.env.DB);

  const sessions = await repos.sessions.findByUserId(auth.user!.id);
  const target = sessions.find(s => s.id === sessionId);
  if (!target) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '会话不存在' } }, 404);
  }

  await repos.sessions.delete(sessionId);
  return c.json<ApiResponse>({ success: true, data: { message: '会话已吊销' } });
});

// 吊销所有其他会话
users.post('/me/sessions/revoke-all', async (c) => {
  const auth = c.get('auth');
  const repos = createRepositories(c.env.DB);
  const count = await repos.sessions.deleteByUserId(auth.user!.id);

  return c.json<ApiResponse>({ success: true, data: { message: `已登出 ${count} 个会话` } });
});

// OAuth 绑定列表
users.get('/me/oauth', async (c) => {
  const auth = c.get('auth');
  const repos = createRepositories(c.env.DB);
  const accounts = await repos.oauthAccounts.findByUserId(auth.user!.id);

  return c.json<ApiResponse>({
    success: true,
    data: {
      github: accounts.some(a => a.provider === 'github'),
      google: accounts.some(a => a.provider === 'google'),
      accounts: accounts.map(a => ({ provider: a.provider, username: a.provider_username, linkedAt: a.created_at })),
    },
  });
});

// 解绑 OAuth
users.delete('/me/oauth/:provider', async (c) => {
  const auth = c.get('auth');
  const provider = c.req.param('provider');
  if (provider !== 'github' && provider !== 'google') {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_PROVIDER', message: '不支持的提供商' } }, 400);
  }

  const authService = createAuthService(c.env);
  const repos = createRepositories(c.env.DB);

  // 防止解绑后无法登录
  const accounts = await repos.oauthAccounts.findByUserId(auth.user!.id);
  if (accounts.length <= 1 && !auth.user!.password_hash) {
    return c.json<ApiResponse>({ success: false, error: { code: 'LAST_LOGIN_METHOD', message: '至少保留一种登录方式' } }, 400);
  }

  await authService.unlinkOAuthAccount(auth.user!.id, provider);
  return c.json<ApiResponse>({ success: true, data: { message: '已解绑' } });
});

// ==================== API Keys ====================
// 列出 API Keys
users.get('/me/api-keys', async (c) => {
  const auth = c.get('auth');
  const repos = createRepositories(c.env.DB);
  const keys = await repos.apiKeys.listByUserId(auth.user!.id);

  return c.json<ApiResponse>({
    success: true,
    data: keys.map(k => ({
      id: k.id,
      name: k.name,
      keyPrefix: k.key_prefix,
      permissions: JSON.parse(k.permissions),
      allowedOrigins: k.allowed_origins ? JSON.parse(k.allowed_origins) : null,
      rateLimit: k.rate_limit,
      lastUsedAt: k.last_used_at,
      expiresAt: k.expires_at,
      createdAt: k.created_at,
    })),
  });
});

// 创建 API Key
users.post('/me/api-keys', zValidator('json', createApiKeySchema), async (c) => {
  const auth = c.get('auth');
  const data = c.req.valid('json');
  const authService = createAuthService(c.env);

  try {
    const { apiKey, rawKey } = await authService.createApiKey(auth.user!.id, {
      name: data.name,
      permissions: data.permissions as ApiPermission[],
      allowedOrigins: data.allowedOrigins,
      expiresInDays: data.expiresInDays,
    });

    return c.json<ApiResponse>({
      success: true,
      data: {
        id: apiKey.id,
        name: apiKey.name,
        key: rawKey, // 只返回一次！
        keyPrefix: apiKey.key_prefix,
        permissions: data.permissions,
        allowedOrigins: data.allowedOrigins || null,
        expiresAt: apiKey.expires_at,
        message: '请立刻保存此密钥，它只会显示一次',
      },
    }, 201);
  } catch (error) {
    console.error('Create API key error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'INTERNAL_ERROR', message: '创建 API 密钥失败' } }, 500);
  }
});

// 删除 API Key
users.delete('/me/api-keys/:id', async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const repos = createRepositories(c.env.DB);

  const success = await repos.apiKeys.delete(id, auth.user!.id);
  if (!success) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '密钥不存在' } }, 404);
  }

  return c.json<ApiResponse>({ success: true, data: { message: '密钥已删除' } });
});

// 获取用户公开信息
users.get('/:username', async (c) => {
  const username = c.req.param('username');
  const repos = createRepositories(c.env.DB);
  const user = await repos.users.findByUsername(username);

  if (!user || user.status !== 'active') {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '用户不存在' } }, 404);
  }

  return c.json<ApiResponse>({
    success: true,
    data: {
      username: user.username,
      displayName: user.display_name,
      avatarUrl: user.avatar_url,
      createdAt: user.created_at,
    },
  });
});

// 上传头像（base64 存 D1，限制 100KB）
users.post('/me/avatar', async (c) => {
  const auth = c.get('auth');
  if (!auth.user) return c.json<ApiResponse>({ success: false, error: { code: 'UNAUTHORIZED', message: '未登录' } }, 401);

  const contentType = c.req.header('content-type') || '';
  if (!contentType.includes('multipart/form-data')) {
    return c.json<ApiResponse>({ success: false, error: { code: 'BAD_REQUEST', message: '需 multipart/form-data' } }, 400);
  }

  const formData = await c.req.formData();
  const file = formData.get('avatar') as File | null;
  if (!file) return c.json<ApiResponse>({ success: false, error: { code: 'BAD_REQUEST', message: '缺少 avatar 文件' } }, 400);

  // 限制大小 100KB
  const MAX_SIZE = 100 * 1024;
  if (file.size > MAX_SIZE) {
    return c.json<ApiResponse>({ success: false, error: { code: 'FILE_TOO_LARGE', message: `头像不能超过 ${MAX_SIZE / 1024}KB` } }, 400);
  }
  // 限制类型
  if (!file.type.startsWith('image/')) {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_FILE_TYPE', message: '只能上传图片' } }, 400);
  }

  const arrayBuffer = await file.arrayBuffer();
  const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
  const dataUri = `data:${file.type};base64,${base64}`;

  const repos = createRepositories(c.env.DB);
  const user = await repos.users.update(auth.user.id, { avatar_url: dataUri });

  return c.json<ApiResponse>({
    success: true,
    data: { avatarUrl: user!.avatar_url },
  });
});

export default users;