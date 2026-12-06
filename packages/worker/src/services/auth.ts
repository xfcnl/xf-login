import { SignJWT, jwtVerify } from 'jose';
import { v4 as uuidv4 } from '../utils/uuid';
import type { CloudflareBindings, User, Session, JWTPayload, ApiKey, ApiPermission } from '../types';
import { createRepositories, Repositories, now } from '../db/repositories';
import { hashPassword as hashPasswordUtil, verifyPassword as verifyPasswordUtil } from '../utils/password';

// JWT 密钥管理：Workers 上用 HS256，密钥从环境变量读
async function getHS256Secret(env: CloudflareBindings): Promise<Uint8Array> {
  const secret = env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET not configured');
  }
  return new TextEncoder().encode(secret);
}

export class AuthService {
  public repos: Repositories;
  private env: CloudflareBindings;

  constructor(env: CloudflareBindings) {
    this.env = env;
    this.repos = createRepositories(env.DB);
  }

  // ==================== 密码管理 ====================
  async hashPassword(password: string): Promise<string> {
    return hashPasswordUtil(password);
  }

  async verifyPassword(password: string, hash: string): Promise<boolean> {
    return verifyPasswordUtil(password, hash);
  }

  // ==================== JWT 令牌管理 ====================
  async createAccessToken(user: User, sessionId: string): Promise<string> {
    const secret = await getHS256Secret(this.env);
    const jwtId = uuidv4();

    const payload: JWTPayload = {
      sub: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60 * 60, // 1 小时
      iss: this.env.JWT_ISSUER,
      aud: this.env.JWT_AUDIENCE,
      jti: jwtId,
    };

    return new SignJWT(payload as unknown as Record<string, unknown>)
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuedAt()
      .setExpirationTime('1h')
      .setJti(jwtId)
      .sign(secret);
  }

  async createRefreshToken(user: User, sessionId: string): Promise<string> {
    const secret = await getHS256Secret(this.env);
    const jwtId = uuidv4();

    const payload: JWTPayload = {
      sub: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30, // 30 天
      iss: this.env.JWT_ISSUER,
      aud: this.env.JWT_AUDIENCE,
      jti: jwtId,
    };

    return new SignJWT(payload as unknown as Record<string, unknown>)
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuedAt()
      .setExpirationTime('30d')
      .setJti(jwtId)
      .sign(secret);
  }

  async verifyToken(token: string): Promise<JWTPayload | null> {
    try {
      const secret = await getHS256Secret(this.env);
      const { payload } = await jwtVerify(token, secret, {
        issuer: this.env.JWT_ISSUER,
        audience: this.env.JWT_AUDIENCE,
      });
      return payload as unknown as JWTPayload;
    } catch {
      return null;
    }
  }

  // ==================== 会话管理 ====================
  async createSession(user: User, userAgent: string | null, ip: string | null, rememberMe = false): Promise<{ session: Session; accessToken: string; refreshToken: string }> {
    const expiresAt = now() + (rememberMe ? 60 * 60 * 24 * 30 * 1000 : 60 * 60 * 24 * 7 * 1000); // 30天 或 7天

    // 先创建会话获取 ID，再用 ID 生成 token_hash
    const session = await this.repos.sessions.create({
      user_id: user.id,
      token_hash: '', // 临时占位，稍后更新
      user_agent: userAgent,
      ip,
      expires_at: expiresAt,
    });

    // 使用会话 ID 生成 token_hash 并更新
    const tokenHash = await this.hashToken(session.id);
    await this.repos.sessions.updateTokenHash(session.id, tokenHash);
    session.token_hash = tokenHash;

    const accessToken = await this.createAccessToken(user, session.id);
    const refreshToken = await this.createRefreshToken(user, session.id);

    return { session, accessToken, refreshToken };
  }

  async validateSession(token: string): Promise<{ user: User; session: Session } | null> {
    const tokenHash = await this.hashToken(token);
    const session = await this.repos.sessions.findByTokenHash(tokenHash);

    if (!session) return null;

    const user = await this.repos.users.findById(session.user_id);
    if (!user || user.status !== 'active') return null;

    return { user, session };
  }

  async refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; user: User } | null> {
    const payload = await this.verifyToken(refreshToken);
    if (!payload) return null;

    const user = await this.repos.users.findById(payload.sub);
    if (!user || user.status !== 'active') return null;

    const accessToken = await this.createAccessToken(user, payload.jti);
    return { accessToken, user };
  }

  async revokeSession(sessionId: string): Promise<boolean> {
    return this.repos.sessions.delete(sessionId);
  }

  async revokeAllUserSessions(userId: string): Promise<number> {
    return this.repos.sessions.deleteByUserId(userId);
  }

  private async hashToken(token: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(token);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ==================== 用户注册/登录 ====================
  async register(data: { email: string; username: string; password: string; displayName?: string }): Promise<{ user: User; session: Session; accessToken: string; refreshToken: string }> {
    // 检查邮箱和用户名是否已存在
    const existingEmail = await this.repos.users.findByEmail(data.email);
    if (existingEmail) {
      throw new Error('EMAIL_ALREADY_EXISTS');
    }

    const existingUsername = await this.repos.users.findByUsername(data.username);
    if (existingUsername) {
      throw new Error('USERNAME_ALREADY_EXISTS');
    }

    const passwordHash = await this.hashPassword(data.password);

    const user = await this.repos.users.create({
      email: data.email.toLowerCase(),
      username: data.username.toLowerCase(),
      display_name: data.displayName || data.username,
      avatar_url: `https://api.dicebear.com/7.x/avataaars/svg?seed=${data.username}`,
      password_hash: passwordHash,
      email_verified: 0,
      role: 'user',
      status: 'active',
      last_login_at: null,
    });

    // 创建会话
    const { session, accessToken, refreshToken } = await this.createSession(user, null, null, true);

    return { user, session, accessToken, refreshToken };
  }

  async login(email: string, password: string, userAgent: string | null, ip: string | null, rememberMe = false): Promise<{ user: User; session: Session; accessToken: string; refreshToken: string }> {
    const user = await this.repos.users.findByEmailOrUsername(email);
    if (!user) {
      throw new Error('INVALID_CREDENTIALS');
    }

    if (user.status !== 'active') {
      throw new Error('ACCOUNT_DISABLED');
    }

    if (!user.password_hash) {
      throw new Error('OAUTH_ONLY_ACCOUNT');
    }

    const isValid = await this.verifyPassword(password, user.password_hash);
    if (!isValid) {
      throw new Error('INVALID_CREDENTIALS');
    }

    // 更新最后登录时间
    await this.repos.users.updateLastLogin(user.id);

    const { session, accessToken, refreshToken } = await this.createSession(user, userAgent, ip, rememberMe);

    return { user, session, accessToken, refreshToken };
  }

  async logout(sessionId: string): Promise<void> {
    await this.repos.sessions.delete(sessionId);
  }

  // ==================== 邮箱验证 ====================
  async sendVerificationEmail(email: string, type: 'register' | 'reset_password' | 'bind_email'): Promise<void> {
    // 生成 6 位验证码
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = now() + 15 * 60 * 1000; // 15 分钟

    await this.repos.emailVerifications.create({
      email: email.toLowerCase(),
      code,
      type,
      expires_at: expiresAt,
    });

    // 发送邮件（使用 Resend 或其他服务）
    await this.sendEmail(email, type, code);
  }

  async verifyEmailCode(email: string, code: string, type: 'register' | 'reset_password' | 'bind_email'): Promise<boolean> {
    const verification = await this.repos.emailVerifications.findByEmailAndType(email, type);
    if (!verification) return false;

    if (verification.attempts >= 5) {
      await this.repos.emailVerifications.markUsed(verification.id);
      return false;
    }

    if (verification.code !== code) {
      await this.repos.emailVerifications.incrementAttempts(verification.id);
      return false;
    }

    await this.repos.emailVerifications.markUsed(verification.id);
    return true;
  }

  private async sendEmail(email: string, type: string, code: string): Promise<void> {
    if (!this.env.RESEND_API_KEY) {
      console.log(`[DEV] Email to ${email} (${type}): ${code}`);
      return;
    }

    const subjects: Record<string, string> = {
      register: '欢迎注册 xf-login - 验证您的邮箱',
      reset_password: 'xf-login - 重置密码验证码',
      bind_email: 'xf-login - 绑定邮箱验证码',
    };

    const templates: Record<string, string> = {
      register: `欢迎使用 xf-login！\n\n您的验证码是：${code}\n\n此验证码将在 15 分钟内过期。`,
      reset_password: `您正在重置 xf-login 密码。\n\n您的验证码是：${code}\n\n此验证码将在 15 分钟内过期。`,
      bind_email: `您正在绑定邮箱到 xf-login 账号。\n\n您的验证码是：${code}\n\n此验证码将在 15 分钟内过期。`,
    };

    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'xf-login <noreply@xf-login.com>',
        to: email,
        subject: subjects[type],
        text: templates[type],
      }),
    });
  }

  // ==================== 密码重置 ====================
  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.repos.users.findByEmail(email);
    if (!user) {
      // 为了安全，不透露邮箱是否存在
      return;
    }

    await this.sendVerificationEmail(email, 'reset_password');
  }

  async resetPassword(email: string, code: string, newPassword: string): Promise<boolean> {
    const verified = await this.verifyEmailCode(email, code, 'reset_password');
    if (!verified) return false;

    const user = await this.repos.users.findByEmail(email);
    if (!user) return false;

    const passwordHash = await this.hashPassword(newPassword);
    await this.repos.users.update(user.id, { password_hash: passwordHash });

    // 登出所有会话
    await this.repos.sessions.deleteByUserId(user.id);

    return true;
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<boolean> {
    const user = await this.repos.users.findById(userId);
    if (!user || !user.password_hash) return false;

    const isValid = await this.verifyPassword(currentPassword, user.password_hash);
    if (!isValid) return false;

    const passwordHash = await this.hashPassword(newPassword);
    await this.repos.users.update(userId, { password_hash: passwordHash });

    // 登出其他会话（保留当前会话可选）
    await this.repos.sessions.deleteByUserId(userId);

    return true;
  }

  // ==================== OAuth ====================
  async findOrCreateOAuthUser(provider: 'github' | 'google', providerUser: { id: string; username?: string; email?: string; name?: string; avatar_url?: string }): Promise<User> {
    // 查找现有 OAuth 账号
    const oauthAccount = await this.repos.oauthAccounts.findByProvider(provider, providerUser.id);
    if (oauthAccount) {
      const user = await this.repos.users.findById(oauthAccount.user_id);
      if (user) return user;
    }

    // 查找是否有相同邮箱的用户
    if (providerUser.email) {
      const existingUser = await this.repos.users.findByEmail(providerUser.email);
      if (existingUser) {
        // 关联 OAuth 账号
        await this.repos.oauthAccounts.create({
          user_id: existingUser.id,
          provider,
          provider_user_id: providerUser.id,
          provider_username: providerUser.username || null,
          access_token: null,
          refresh_token: null,
          token_expires_at: null,
          scope: null,
        });
        return existingUser;
      }
    }

    // 创建新用户
    const username = providerUser.username || providerUser.email?.split('@')[0] || `user_${providerUser.id.slice(0, 8)}`;
    const baseUsername = username.toLowerCase().replace(/[^a-z0-9_]/g, '');
    let finalUsername = baseUsername;
    let counter = 1;

    while (await this.repos.users.findByUsername(finalUsername)) {
      finalUsername = `${baseUsername}_${counter}`;
      counter++;
    }

    const user = await this.repos.users.create({
      email: (providerUser.email || `${providerUser.id}@${provider}.local`).toLowerCase(),
      username: finalUsername,
      display_name: providerUser.name || finalUsername,
      avatar_url: providerUser.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${finalUsername}`,
      password_hash: null,
      email_verified: providerUser.email ? 1 : 0,
      role: 'user',
      status: 'active',
      last_login_at: null,
    });

    await this.repos.oauthAccounts.create({
      user_id: user.id,
      provider,
      provider_user_id: providerUser.id,
      provider_username: providerUser.username || null,
      access_token: null,
      refresh_token: null,
      token_expires_at: null,
      scope: null,
    });

    return user;
  }

  async linkOAuthAccount(userId: string, provider: 'github' | 'google', providerUser: { id: string; username?: string; email?: string; name?: string; avatar_url?: string }): Promise<void> {
    const existing = await this.repos.oauthAccounts.findByProvider(provider, providerUser.id);
    if (existing) {
      throw new Error('OAUTH_ALREADY_LINKED');
    }

    await this.repos.oauthAccounts.create({
      user_id: userId,
      provider,
      provider_user_id: providerUser.id,
      provider_username: providerUser.username || null,
      access_token: null,
      refresh_token: null,
      token_expires_at: null,
      scope: null,
    });
  }

  async unlinkOAuthAccount(userId: string, provider: 'github' | 'google'): Promise<void> {
    const accounts = await this.repos.oauthAccounts.findByUserId(userId);
    const account = accounts.find(a => a.provider === provider);
    if (account) {
      await this.repos.oauthAccounts.delete(account.id);
    }
  }

  // ==================== API Key 认证 ====================
  async createApiKey(userId: string, data: { name: string; permissions: ApiPermission[]; allowedOrigins?: string[]; expiresInDays?: number }): Promise<{ apiKey: ApiKey; rawKey: string }> {
    const rawKey = `xf_${uuidv4().replace(/-/g, '')}${uuidv4().replace(/-/g, '')}`;
    const expiresAt = data.expiresInDays ? now() + data.expiresInDays * 24 * 60 * 60 * 1000 : null;

    return this.repos.apiKeys.create({
      name: data.name,
      user_id: userId,
      permissions: JSON.stringify(data.permissions),
      allowed_origins: data.allowedOrigins ? JSON.stringify(data.allowedOrigins) : null,
      rate_limit: 1000,
      expires_at: expiresAt,
      rawKey,
    });
  }

  async verifyApiKey(rawKey: string): Promise<{ apiKey: ApiKey; user: User } | null> {
    const apiKey = await this.repos.apiKeys.verifyKey(rawKey);
    if (!apiKey) return null;

    const user = await this.repos.users.findById(apiKey.user_id);
    if (!user || user.status !== 'active') return null;

    await this.repos.apiKeys.updateLastUsed(apiKey.id);
    return { apiKey, user };
  }

  async checkApiPermission(apiKey: ApiKey, permission: ApiPermission): Promise<boolean> {
    const permissions = JSON.parse(apiKey.permissions) as Array<ApiPermission | '*'>;
    return permissions.includes(permission) || permissions.includes('*');
  }

  // ==================== 用户资料管理 ====================
  async updateProfile(userId: string, data: { displayName?: string; avatarUrl?: string; email?: string; username?: string }): Promise<User | null> {
    const updateData: Partial<User> = {};

    if (data.displayName !== undefined) updateData.display_name = data.displayName;
    if (data.avatarUrl !== undefined) updateData.avatar_url = data.avatarUrl;

    if (data.email !== undefined) {
      const existing = await this.repos.users.findByEmail(data.email);
      if (existing && existing.id !== userId) throw new Error('EMAIL_ALREADY_EXISTS');
      updateData.email = data.email.toLowerCase();
      updateData.email_verified = 0; // 修改邮箱需要重新验证
    }

    if (data.username !== undefined) {
      const existing = await this.repos.users.findByUsername(data.username);
      if (existing && existing.id !== userId) throw new Error('USERNAME_ALREADY_EXISTS');
      updateData.username = data.username.toLowerCase();
    }

    return this.repos.users.update(userId, updateData);
  }

  async verifyUserEmail(userId: string): Promise<User | null> {
    return this.repos.users.update(userId, { email_verified: 1 });
  }

  // ==================== 管理员功能 ====================
  async banUser(userId: string, reason?: string): Promise<User | null> {
    return this.repos.users.update(userId, { status: 'banned' });
  }

  async unbanUser(userId: string): Promise<User | null> {
    return this.repos.users.update(userId, { status: 'active' });
  }

  async setUserRole(userId: string, role: 'user' | 'admin'): Promise<User | null> {
    return this.repos.users.update(userId, { role });
  }
}

export function createAuthService(env: CloudflareBindings): AuthService {
  return new AuthService(env);
}