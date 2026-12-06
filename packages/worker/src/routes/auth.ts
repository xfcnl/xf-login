import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';

// 获取根域名用于跨子域 Cookie 共享 (如 xfchannel.top -> .xfchannel.top)
function getCookieDomain(env: CloudflareBindings): string {
  try {
    const url = new URL(env.API_URL);
    const hostname = url.hostname;
    const parts = hostname.split('.');
    if (parts.length >= 2) {
      // 取后两段作为根域名 (如 api.xfchannel.top -> xfchannel.top)
      const rootDomain = parts.slice(-2).join('.');
      return `.${rootDomain}`;
    }
    return hostname;
  } catch {
    return '';
  }
}
import { createAuthService } from '../services/auth';
import { createEmailService } from '../services/email';
import { rateLimitMiddleware } from '../middleware/auth';
import type { CloudflareBindings, RegisterForm, LoginForm, ApiResponse } from '../types';

const auth = new Hono<{ Bindings: CloudflareBindings }>();

// 验证模式
const registerSchema = z.object({
  email: z.string().email('邮箱格式不正确'),
  username: z.string().min(3, '用户名至少 3 个字符').max(20, '用户名最多 20 个字符').regex(/^[a-zA-Z0-9_]+$/, '用户名只能包含字母、数字和下划线'),
  password: z.string().min(8, '密码至少 8 个字符').max(128, '密码过长'),
  confirmPassword: z.string(),
}).refine(data => data.password === data.confirmPassword, {
  message: '两次密码不一致',
  path: ['confirmPassword'],
});

const loginSchema = z.object({
  email: z.string().min(1, '请输入邮箱或用户名'),
  password: z.string().min(1, '请输入密码'),
  rememberMe: z.boolean().optional(),
});

const sendCodeSchema = z.object({
  email: z.string().email('邮箱格式不正确'),
  type: z.enum(['register', 'reset_password', 'bind_email']),
});

const verifyCodeSchema = z.object({
  email: z.string().email('邮箱格式不正确'),
  code: z.string().length(6, '验证码必须是 6 位数字'),
  type: z.enum(['register', 'reset_password', 'bind_email']),
});

const resetPasswordSchema = z.object({
  email: z.string().email('邮箱格式不正确'),
  code: z.string().length(6, '验证码必须是 6 位数字'),
  password: z.string().min(8, '密码至少 8 个字符').max(128, '密码过长'),
  confirmPassword: z.string(),
}).refine(data => data.password === data.confirmPassword, {
  message: '两次密码不一致',
  path: ['confirmPassword'],
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码'),
  password: z.string().min(8, '新密码至少 8 个字符').max(128, '密码过长'),
  confirmPassword: z.string(),
}).refine(data => data.password === data.confirmPassword, {
  message: '两次密码不一致',
  path: ['confirmPassword'],
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, '请提供刷新令牌'),
});

// 注册
auth.post('/register', rateLimitMiddleware(5, 60 * 1000), zValidator('json', registerSchema), async (c) => {
  const { email, username, password } = c.req.valid('json');
  const authService = createAuthService(c.env);

  try {
    const { user, session, accessToken, refreshToken } = await authService.register({ email, username, password });

    // 发送欢迎邮件（后台异步，不阻塞响应）
    const emailService = createEmailService(c.env);
    c.executionCtx?.waitUntil(emailService.sendWelcomeEmail(user.email, user.username));

    // 设置 Cookie
    const cookieDomain = getCookieDomain(c.env);
    c.header('Set-Cookie', `session=${session.id}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}; Domain=${cookieDomain}`);

    return c.json<ApiResponse>({
      success: true,
      data: {
        user: { id: user.id, email: user.email, username: user.username, displayName: user.display_name, avatarUrl: user.avatar_url, role: user.role },
        accessToken,
        refreshToken,
      },
    }, 201);
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'EMAIL_ALREADY_EXISTS') {
        return c.json<ApiResponse>({ success: false, error: { code: 'EMAIL_ALREADY_EXISTS', message: '邮箱已被注册' } }, 400);
      }
      if (error.message === 'USERNAME_ALREADY_EXISTS') {
        return c.json<ApiResponse>({ success: false, error: { code: 'USERNAME_ALREADY_EXISTS', message: '用户名已被占用' } }, 400);
      }
    }
    console.error('Register error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'INTERNAL_ERROR', message: '注册失败' } }, 500);
  }
});

// 登录
auth.post('/login', rateLimitMiddleware(10, 60 * 1000), zValidator('json', loginSchema), async (c) => {
  const { email, password, rememberMe } = c.req.valid('json');
  const authService = createAuthService(c.env);
  const userAgent = c.req.header('User-Agent') || null;
  const ip = c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For') || null;

  try {
    const { user, session, accessToken, refreshToken } = await authService.login(email, password, userAgent, ip, rememberMe);

    // 发送登录提醒邮件（后台异步，不阻塞响应）
    const emailService = createEmailService(c.env);
    c.executionCtx?.waitUntil(emailService.sendLoginAlertEmail(user.email, user.username, ip || 'unknown', userAgent || 'unknown'));

    // 设置 Cookie
    const maxAge = rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 24 * 7;
    const cookieDomain = getCookieDomain(c.env);
    c.header('Set-Cookie', `session=${session.id}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}; Domain=${cookieDomain}`);

    return c.json<ApiResponse>({
      success: true,
      data: {
        user: { id: user.id, email: user.email, username: user.username, displayName: user.display_name, avatarUrl: user.avatar_url, role: user.role },
        accessToken,
        refreshToken,
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'INVALID_CREDENTIALS') {
        return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_CREDENTIALS', message: '邮箱/用户名或密码错误' } }, 401);
      }
      if (error.message === 'ACCOUNT_DISABLED') {
        return c.json<ApiResponse>({ success: false, error: { code: 'ACCOUNT_DISABLED', message: '账号已被禁用' } }, 403);
      }
      if (error.message === 'OAUTH_ONLY_ACCOUNT') {
        return c.json<ApiResponse>({ success: false, error: { code: 'OAUTH_ONLY_ACCOUNT', message: '该账号仅支持 OAuth 登录' } }, 400);
      }
    }
    console.error('Login error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'INTERNAL_ERROR', message: '登录失败' } }, 500);
  }
});

// 登出
auth.post('/logout', async (c) => {
  const auth = c.get('auth');
  const authService = createAuthService(c.env);

  if (auth.session) {
    await authService.logout(auth.session.id);
  }

  // 清除 Cookie
  const cookieDomain = getCookieDomain(c.env);
  c.header('Set-Cookie', `session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Domain=${cookieDomain}`);

  return c.json<ApiResponse>({ success: true, data: { message: '已登出' } });
});

// 刷新访问令牌
auth.post('/refresh', zValidator('json', refreshTokenSchema), async (c) => {
  const { refreshToken } = c.req.valid('json');
  const authService = createAuthService(c.env);

  const result = await authService.refreshAccessToken(refreshToken);
  if (!result) {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_REFRESH_TOKEN', message: '刷新令牌无效或已过期' } }, 401);
  }

  return c.json<ApiResponse>({
    success: true,
    data: { accessToken: result.accessToken, user: { id: result.user.id, email: result.user.email, username: result.user.username, displayName: result.user.display_name, avatarUrl: result.user.avatar_url, role: result.user.role } },
  });
});

// 获取当前用户信息
auth.get('/me', async (c) => {
  const auth = c.get('auth');

  if (!auth.user) {
    return c.json<ApiResponse>({ success: false, error: { code: 'UNAUTHORIZED', message: '未登录' } }, 401);
  }

  const user = auth.user;
  return c.json<ApiResponse>({
    success: true,
    data: {
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        displayName: user.display_name,
        avatarUrl: user.avatar_url,
        role: user.role,
        emailVerified: user.email_verified === 1,
        createdAt: user.created_at,
      },
    },
  });
});

// 发送验证码
auth.post('/send-code', rateLimitMiddleware(3, 60 * 1000), zValidator('json', sendCodeSchema), async (c) => {
  const { email, type } = c.req.valid('json');
  const authService = createAuthService(c.env);

  await authService.sendVerificationEmail(email, type);

  return c.json<ApiResponse>({ success: true, data: { message: '验证码已发送' } });
});

// 验证验证码
auth.post('/verify-code', zValidator('json', verifyCodeSchema), async (c) => {
  const { email, code, type } = c.req.valid('json');
  const authService = createAuthService(c.env);

  const verified = await authService.verifyEmailCode(email, code, type);
  if (!verified) {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_CODE', message: '验证码错误或已过期' } }, 400);
  }

  // 如果是注册验证，标记邮箱已验证
  if (type === 'register') {
    const user = await authService.repos.users.findByEmail(email);
    if (user) {
      await authService.verifyUserEmail(user.id);
    }
  }

  return c.json<ApiResponse>({ success: true, data: { message: '验证成功' } });
});

// 请求重置密码
auth.post('/forgot-password', rateLimitMiddleware(3, 60 * 60 * 1000), zValidator('json', z.object({ email: z.string().email() })), async (c) => {
  const { email } = c.req.valid('json');
  const authService = createAuthService(c.env);

  await authService.requestPasswordReset(email);

  // 始终返回成功，防止邮箱枚举
  return c.json<ApiResponse>({ success: true, data: { message: '如果该邮箱存在，重置链接已发送' } });
});

// 重置密码
auth.post('/reset-password', zValidator('json', resetPasswordSchema), async (c) => {
  const { email, code, password } = c.req.valid('json');
  const authService = createAuthService(c.env);

  const success = await authService.resetPassword(email, code, password);
  if (!success) {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_CODE', message: '验证码错误或已过期' } }, 400);
  }

  return c.json<ApiResponse>({ success: true, data: { message: '密码重置成功，请重新登录' } });
});

// 修改密码（已登录用户）
auth.post('/change-password', zValidator('json', changePasswordSchema), async (c) => {
  const auth = c.get('auth');
  if (!auth.user) {
    return c.json<ApiResponse>({ success: false, error: { code: 'UNAUTHORIZED', message: '需要登录' } }, 401);
  }

  const { currentPassword, password } = c.req.valid('json');
  const authService = createAuthService(c.env);

  const success = await authService.changePassword(auth.user.id, currentPassword, password);
  if (!success) {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_PASSWORD', message: '当前密码错误' } }, 400);
  }

  return c.json<ApiResponse>({ success: true, data: { message: '密码修改成功，请重新登录' } });
});

// GitHub 仓库授权入口（用于用你的 GitHub 账号管理 Discussions 评论）
auth.get('/github/authorize-repo', (c) => {
  const clientId = c.env.GITHUB_CLIENT_ID;
  if (!clientId) {
    return c.json<ApiResponse>({ success: false, error: { code: 'OAUTH_NOT_CONFIGURED', message: 'GitHub OAuth 未配置' } }, 500);
  }

  const auth = c.get('auth');
  if (!auth?.user) {
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=login_required`);
  }
  if (auth.user.role !== 'admin') {
    return c.redirect(`${c.env.FRONTEND_URL}/comments?error=admin_required`);
  }

  const redirectUri = `${new URL(c.env.API_URL).origin}/api/auth/github/callback`;
  // 管理 Discussions 需要仓库写权限；公有博客仓库用 public_repo 就够了
  const scope = c.env.GITHUB_REPO_SCOPE || 'public_repo';
  const state = crypto.randomUUID();
  const secure = new URL(c.env.FRONTEND_URL).protocol === 'https:';
  const cookieDomain = getCookieDomain(c.env);

  // OAuth state cookies need SameSite=None to survive cross-site redirect from GitHub
  setCookie(c, 'oauth_repo_state', state, {
    path: '/', httpOnly: true, secure, sameSite: 'None', maxAge: 600,
    domain: cookieDomain,
  });
  setCookie(c, 'oauth_repo_user', auth.user.id, {
    path: '/', httpOnly: true, secure, sameSite: 'None', maxAge: 600,
    domain: cookieDomain,
  });

  const url = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&state=${state}`;
  return c.redirect(url);
});

// GitHub OAuth 登录入口
auth.get('/github', (c) => {
  const clientId = c.env.GITHUB_CLIENT_ID;
  if (!clientId) {
    return c.json<ApiResponse>({ success: false, error: { code: 'OAUTH_NOT_CONFIGURED', message: 'GitHub OAuth 未配置' } }, 500);
  }

  const redirectUri = `${new URL(c.env.API_URL).origin}/api/auth/github/callback`;
  const scope = 'read:user user:email';
  const state = crypto.randomUUID();

  // 将 state 存储到 KV 或 Cookie 中，这里简化处理
  const cookieDomain = getCookieDomain(c.env);
  // OAuth state cookies need SameSite=None to survive cross-site redirect from GitHub
  c.header('Set-Cookie', `oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=600; Domain=${cookieDomain}`);

  const url = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${scope}&state=${state}`;
  return c.redirect(url);
});

// GitHub OAuth 回调（同时处理登录与仓库授权）
auth.get('/github/callback', async (c) => {
  const code = c.req.query('code');
  const state = c.req.query('state');
  const loginState = getCookie(c, 'oauth_state');
  const repoState = getCookie(c, 'oauth_repo_state');
  const repoUserId = getCookie(c, 'oauth_repo_user');

  const isRepoFlow = !!repoState && !!state && state === repoState;
  const isLoginFlow = !!loginState && !!state && state === loginState;

  if (!code || !state || (!isLoginFlow && !isRepoFlow)) {
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=invalid_oauth_state`);
  }

  // 清理 state cookie
  const cookieDomain = getCookieDomain(c.env);
  deleteCookie(c, 'oauth_state', { path: '/', domain: cookieDomain });
  deleteCookie(c, 'oauth_repo_state', { path: '/', domain: cookieDomain });
  deleteCookie(c, 'oauth_repo_user', { path: '/', domain: cookieDomain });

  try {
    const clientId = c.env.GITHUB_CLIENT_ID!;
    const clientSecret = c.env.GITHUB_CLIENT_SECRET!;
    
    console.log('[GitHub OAuth] Starting token exchange', { code: code?.slice(0, 10) });

    // 交换 access token
    const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code }),
    });

    const tokenText = await tokenResponse.text();
    console.log('[GitHub OAuth] Raw token response:', tokenText.slice(0, 1000));
    let tokenData;
    try {
      tokenData = JSON.parse(tokenText) as { access_token?: string; scope?: string; error?: string; error_description?: string };
    } catch (e) {
      console.error('[GitHub OAuth] Failed to parse token response:', e);
      throw new Error('Invalid token response from GitHub: ' + tokenText.slice(0, 200));
    }
    console.log('[GitHub OAuth] Token response', { error: tokenData.error, hasToken: !!tokenData.access_token, scope: tokenData.scope, tokenLength: tokenData.access_token?.length });
    if (tokenData.error) throw new Error(tokenData.error_description);

    const accessToken = tokenData.access_token!;

    // 获取用户信息
    const userResponse = await fetch('https://api.github.com/user', {
      headers: { 'Authorization': `Bearer ${accessToken}`, 'Accept': 'application/vnd.github+json', 'User-Agent': 'xf-login' },
    });
    const userText = await userResponse.text();
    console.log('[GitHub OAuth] Raw user response:', userText.slice(0, 500));
    let githubUser;
    try {
      githubUser = JSON.parse(userText) as { id: number; login: string; name?: string; avatar_url?: string };
    } catch (e) {
      console.error('[GitHub OAuth] Failed to parse user response:', e);
      throw new Error('Invalid user response from GitHub: ' + userText.slice(0, 200));
    }
    console.log('[GitHub OAuth] Got user', { id: githubUser.id, login: githubUser.login });
    // Test the access token with a simple API call
    try {
      const testRes = await fetch('https://api.github.com/user', {
        headers: { 'Authorization': `Bearer ${accessToken}`, 'Accept': 'application/vnd.github+json', 'User-Agent': 'xf-login' },
      });
      console.log('[GitHub OAuth] User API test status:', testRes.status);
      if (!testRes.ok) {
        const errText = await testRes.text();
        console.log('[GitHub OAuth] User API error response:', errText.slice(0, 500));
      }
    } catch (e) {
      console.log('[GitHub OAuth] User API test failed:', e);
    }

    // ========== 仓库授权回流（不新建会话，只保存令牌） ==========
    if (isRepoFlow) {
      const currentUser = c.get('auth')?.user;
      const targetUserId = currentUser?.id || repoUserId;
      if (!targetUserId) {
        return c.redirect(`${c.env.FRONTEND_URL}/login?error=login_required`);
      }

      const repos = c.get('repos');
      const githubIdStr = githubUser.id.toString();
      const existing = await repos.oauthAccounts.findByProvider('github', githubIdStr);

      const scope = tokenData.scope || (c.env.GITHUB_REPO_SCOPE || 'public_repo');

      if (existing) {
        if (existing.user_id !== targetUserId) {
          return c.redirect(`${c.env.FRONTEND_URL}/comments?error=github_already_linked`);
        }
        await repos.oauthAccounts.update(existing.id, {
          provider_username: githubUser.login,
          access_token: accessToken,
          scope,
        });
      } else {
        await repos.oauthAccounts.create({
          user_id: targetUserId,
          provider: 'github',
          provider_user_id: githubIdStr,
          provider_username: githubUser.login,
          access_token: accessToken,
          refresh_token: null,
          token_expires_at: null,
          scope,
        });
      }

      return c.redirect(`${c.env.FRONTEND_URL}/comments?github=authorized`);
    }

    // ========== 正常登录流程 ==========
    // 获取邮箱
    const emailsResponse = await fetch('https://api.github.com/user/emails', {
      headers: { 'Authorization': `Bearer ${accessToken}`, 'Accept': 'application/vnd.github+json', 'User-Agent': 'xf-login' },
    });
    const emails = await emailsResponse.json() as Array<{ primary: boolean; verified: boolean; email: string }>;
    const primaryEmail = emails.find((e) => e.primary && e.verified)?.email;

    const authService = createAuthService(c.env);
    const user = await authService.findOrCreateOAuthUser('github', {
      id: githubUser.id.toString(),
      username: githubUser.login,
      email: primaryEmail,
      name: githubUser.name,
      avatar_url: githubUser.avatar_url,
    });

    // 记录 OAuth 令牌（供评论管理等需要仓库权限的功能使用）
    const repos = c.get('repos');
    const oauthRow = await repos.oauthAccounts.findByProvider('github', githubUser.id.toString());
    if (oauthRow) {
      await repos.oauthAccounts.update(oauthRow.id, {
        access_token: accessToken,
        scope: tokenData.scope || 'read:user user:email',
      });
    }

    // 创建会话
    const { session, accessToken: jwtAccessToken, refreshToken } = await authService.createSession(user, c.req.header('User-Agent') || null, c.req.header('CF-Connecting-IP') || null, true);

    const cookieDomain = getCookieDomain(c.env);
    setCookie(c, 'session', session.id, {
      path: '/', httpOnly: true,
      secure: new URL(c.env.FRONTEND_URL).protocol === 'https:',
      sameSite: 'Lax', maxAge: 60 * 60 * 24 * 30,
      domain: cookieDomain,
    });

    return c.redirect(`${c.env.FRONTEND_URL}/auth/callback?token=${jwtAccessToken}&refresh=${refreshToken}`);
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    console.error('GitHub OAuth error:', { message: errorMsg, stack: errorStack, isRepoFlow });
    if (isRepoFlow) {
      return c.redirect(`${c.env.FRONTEND_URL}/comments?error=oauth_failed&details=${encodeURIComponent(errorMsg.slice(0, 100))}`);
    }
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=oauth_failed&details=${encodeURIComponent(errorMsg.slice(0, 100))}`);
  }
});

// Google OAuth 登录入口
auth.get('/google', (c) => {
  const clientId = c.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return c.json<ApiResponse>({ success: false, error: { code: 'OAUTH_NOT_CONFIGURED', message: 'Google OAuth 未配置' } }, 500);
  }

  const redirectUri = `${new URL(c.env.API_URL).origin}/api/auth/google/callback`;
  const scope = 'openid email profile';
  const state = crypto.randomUUID();

  const cookieDomain = getCookieDomain(c.env);
  // OAuth state cookies need SameSite=None to survive cross-site redirect from GitHub
  c.header('Set-Cookie', `oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=600; Domain=${cookieDomain}`);

  const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&response_type=code&state=${state}&access_type=offline&prompt=consent`;
  return c.redirect(url);
});

// Google OAuth 回调
auth.get('/google/callback', async (c) => {
  const code = c.req.query('code');
  const state = c.req.query('state');
  const storedState = getCookie(c, 'oauth_state');

  if (!code || !state || state !== storedState) {
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=invalid_oauth_state`);
  }

  const cookieDomain = getCookieDomain(c.env);
  c.header('Set-Cookie', `oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Domain=${cookieDomain}`);

  try {
    const clientId = c.env.GOOGLE_CLIENT_ID!;
    const clientSecret = c.env.GOOGLE_CLIENT_SECRET!;
    const redirectUri = `${new URL(c.env.API_URL).origin}/api/auth/google/callback`;

    // 交换 access token
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
    });

    const tokenData = await tokenResponse.json() as { access_token?: string; id_token?: string; error?: string; error_description?: string };
    if (tokenData.error) throw new Error(tokenData.error_description);

    const accessToken = tokenData.access_token!;

    // 获取用户信息
    const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { 'Authorization': `Bearer ${accessToken}` },
    });
    const googleUser = await userInfoResponse.json() as { sub: string; email?: string; name?: string; picture?: string };

    const authService = createAuthService(c.env);
    const user = await authService.findOrCreateOAuthUser('google', {
      id: googleUser.sub,
      username: googleUser.email?.split('@')[0] || `google_${googleUser.sub.slice(0, 8)}`,
      email: googleUser.email,
      name: googleUser.name,
      avatar_url: googleUser.picture,
    });

    const { session, accessToken: jwtAccessToken, refreshToken } = await authService.createSession(user, c.req.header('User-Agent') || null, c.req.header('CF-Connecting-IP') || null, true);

    const cookieDomain = getCookieDomain(c.env);
    c.header('Set-Cookie', `session=${session.id}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}; Domain=${cookieDomain}`);

    return c.redirect(`${c.env.FRONTEND_URL}/auth/callback?token=${jwtAccessToken}&refresh=${refreshToken}`);
  } catch (error) {
    console.error('Google OAuth error:', error);
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=oauth_failed`);
  }
});

export default auth;
// Test endpoint for GitHub API connectivity
auth.get('/test-github-api', async (c) => {
  const testToken = c.env.GITHUB_TOKEN_TEST;
  if (!testToken) {
    return c.json({ error: 'GITHUB_TOKEN_TEST not set' }, 500);
  }
  
  try {
    const res = await fetch('https://api.github.com/user', {
      headers: { 
        'Authorization': `Bearer ${testToken}`, 
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'xf-login'
      },
    });
    const text = await res.text();
    return c.json({ 
      status: res.status, 
      ok: res.ok,
      response: text.slice(0, 500),
      headers: Object.fromEntries(res.headers.entries())
    });
  } catch (e) {
    return c.json({ error: String(e) }, 500);
  }
});
