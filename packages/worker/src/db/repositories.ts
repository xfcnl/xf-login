import type { D1Database } from '@cloudflare/workers-types';
import { v4 as uuidv4 } from '../utils/uuid';
import type {
  User, OAuthAccount, Session, Article, Tag, Comment, ApiKey,
  EmailVerification, PasswordReset, AuditLog,
} from '../types';
import { queryOne, queryAll, execute, paginate, PaginatedResult } from './client';

export function genId(prefix = ''): string {
  return prefix + uuidv4().replace(/-/g, '');
}

export function now(): number {
  return Date.now();
}

// 通用 update 构造器（避免类型问题）
function buildUpdate(
  data: Record<string, unknown>,
  allowedFields: string[]
): { fields: string[]; values: unknown[] } {
  const fields: string[] = [];
  const values: unknown[] = [];
  for (const f of allowedFields) {
    if (data[f] !== undefined) {
      fields.push(`${f} = ?`);
      values.push(data[f]);
    }
  }
  return { fields, values };
}

// 通用删除
async function doDelete(db: D1Database, table: string, where: string, params: unknown[]): Promise<number> {
  const result = await execute(db, `DELETE FROM ${table} WHERE ${where}`, params);
  return (result.meta?.changes ?? 0) as number;
}

// ==================== User ====================
export class UserRepository {
  constructor(private db: D1Database) {}

  async create(user: Omit<User, 'id' | 'created_at' | 'updated_at'>): Promise<User> {
    const id = genId('usr_');
    const ts = now();
    await execute(this.db, `
      INSERT INTO users (id, email, username, display_name, avatar_url, password_hash, email_verified, role, status, last_login_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, user.email, user.username, user.display_name, user.avatar_url, user.password_hash, user.email_verified, user.role, user.status, user.last_login_at, ts, ts]);
    return (await this.findById(id))!;
  }

  async findById(id: string): Promise<User | null> {
    return queryOne<User>(this.db, 'SELECT * FROM users WHERE id = ?', [id]);
  }
  async findByEmail(email: string): Promise<User | null> {
    return queryOne<User>(this.db, 'SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);
  }
  async findByUsername(username: string): Promise<User | null> {
    return queryOne<User>(this.db, 'SELECT * FROM users WHERE username = ?', [username.toLowerCase()]);
  }
  async findByEmailOrUsername(identifier: string): Promise<User | null> {
    const lower = identifier.toLowerCase();
    return queryOne<User>(this.db, 'SELECT * FROM users WHERE email = ? OR username = ?', [lower, lower]);
  }

  async update(id: string, data: Record<string, unknown>): Promise<User | null> {
    const { fields, values } = buildUpdate(data, [
      'email', 'username', 'display_name', 'avatar_url',
      'password_hash', 'email_verified', 'role', 'status', 'last_login_at',
    ]);
    if (fields.length === 0) return this.findById(id);
    fields.push('updated_at = ?');
    values.push(now(), id);
    await execute(this.db, `UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }

  async updateLastLogin(id: string): Promise<void> {
    await execute(this.db, 'UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', [now(), now(), id]);
  }

  async delete(id: string): Promise<boolean> {
    return (await doDelete(this.db, 'users', 'id = ?', [id])) > 0;
  }

  async list(opts: { page?: number; pageSize?: number; role?: string; status?: string; search?: string } = {}): Promise<PaginatedResult<User>> {
    const { page = 1, pageSize = 20, role, status, search } = opts;
    const conds: string[] = [];
    const vals: unknown[] = [];
    if (role) { conds.push('role = ?'); vals.push(role); }
    if (status) { conds.push('status = ?'); vals.push(status); }
    if (search) {
      conds.push('(email LIKE ? OR username LIKE ? OR display_name LIKE ?)');
      const like = `%${search}%`;
      vals.push(like, like, like);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    return paginate<User>(this.db,
      `SELECT * FROM users ${where} ORDER BY created_at DESC`,
      `SELECT COUNT(*) as total FROM users ${where}`,
      vals, page, pageSize,
    );
  }
}

// ==================== OAuthAccount ====================
export class OAuthAccountRepository {
  constructor(private db: D1Database) {}

  async create(a: Omit<OAuthAccount, 'id' | 'created_at' | 'updated_at'>): Promise<OAuthAccount> {
    const id = genId('oauth_');
    const ts = now();
    await execute(this.db, `
      INSERT INTO oauth_accounts (id, user_id, provider, provider_user_id, provider_username, access_token, refresh_token, token_expires_at, scope, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, a.user_id, a.provider, a.provider_user_id, a.provider_username, a.access_token, a.refresh_token, a.token_expires_at, a.scope, ts, ts]);
    return (await this.findById(id))!;
  }

  async findById(id: string): Promise<OAuthAccount | null> {
    return queryOne<OAuthAccount>(this.db, 'SELECT * FROM oauth_accounts WHERE id = ?', [id]);
  }
  async findByProvider(provider: string, providerUserId: string): Promise<OAuthAccount | null> {
    return queryOne<OAuthAccount>(this.db, 'SELECT * FROM oauth_accounts WHERE provider = ? AND provider_user_id = ?', [provider, providerUserId]);
  }
  async findByUserId(userId: string): Promise<OAuthAccount[]> {
    return queryAll<OAuthAccount>(this.db, 'SELECT * FROM oauth_accounts WHERE user_id = ?', [userId]);
  }
  async update(id: string, data: Record<string, unknown>): Promise<OAuthAccount | null> {
    const { fields, values } = buildUpdate(data, ['provider_username', 'access_token', 'refresh_token', 'token_expires_at', 'scope']);
    if (fields.length === 0) return this.findById(id);
    fields.push('updated_at = ?');
    values.push(now(), id);
    await execute(this.db, `UPDATE oauth_accounts SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }
  async delete(id: string): Promise<boolean> {
    return (await doDelete(this.db, 'oauth_accounts', 'id = ?', [id])) > 0;
  }
  async deleteByUserId(userId: string): Promise<number> {
    return doDelete(this.db, 'oauth_accounts', 'user_id = ?', [userId]);
  }
}

// ==================== Session ====================
export class SessionRepository {
  constructor(private db: D1Database) {}

  async create(s: Omit<Session, 'id' | 'created_at'>): Promise<Session> {
    const id = genId('sess_');
    const ts = now();
    await execute(this.db, `
      INSERT INTO sessions (id, user_id, token_hash, user_agent, ip, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [id, s.user_id, s.token_hash, s.user_agent, s.ip, s.expires_at, ts]);
    return (await this.findById(id))!;
  }
  async findById(id: string): Promise<Session | null> {
    return queryOne<Session>(this.db, 'SELECT * FROM sessions WHERE id = ?', [id]);
  }
  async findByTokenHash(tokenHash: string): Promise<Session | null> {
    return queryOne<Session>(this.db, 'SELECT * FROM sessions WHERE token_hash = ? AND expires_at > ?', [tokenHash, now()]);
  }
  async findByUserId(userId: string): Promise<Session[]> {
    return queryAll<Session>(this.db, 'SELECT * FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC', [userId, now()]);
  }
  async delete(id: string): Promise<boolean> {
    return (await doDelete(this.db, 'sessions', 'id = ?', [id])) > 0;
  }
  async deleteByUserId(userId: string): Promise<number> {
    return doDelete(this.db, 'sessions', 'user_id = ?', [userId]);
  }
  async deleteExpired(): Promise<number> {
    return doDelete(this.db, 'sessions', 'expires_at <= ?', [now()]);
  }

  async updateTokenHash(id: string, tokenHash: string): Promise<void> {
    await execute(this.db, 'UPDATE sessions SET token_hash = ? WHERE id = ?', [tokenHash, id]);
  }
}

// ==================== Article ====================
export class ArticleRepository {
  constructor(private db: D1Database) {}

  async create(a: Omit<Article, 'id' | 'created_at' | 'updated_at'>): Promise<Article> {
    const id = genId('art_');
    const ts = now();
    await execute(this.db, `
      INSERT INTO articles (id, slug, category, title, excerpt, content, content_html, cover_image, status, visibility, password_hash, author_id, github_file_path, github_sha, published_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, a.slug, a.category, a.title, a.excerpt, a.content, a.content_html, a.cover_image, a.status, a.visibility, a.password_hash, a.author_id, a.github_file_path, a.github_sha, a.published_at, ts, ts]);
    return (await this.findById(id))!;
  }
  async findById(id: string): Promise<Article | null> {
    return queryOne<Article>(this.db, 'SELECT * FROM articles WHERE id = ?', [id]);
  }
  async findByPath(path: string): Promise<Article | null> {
    return queryOne<Article>(this.db, 'SELECT * FROM articles WHERE github_file_path = ?', [path]);
  }
  async findBySlug(slug: string): Promise<Article | null> {
    return queryOne<Article>(this.db, 'SELECT * FROM articles WHERE slug = ?', [slug]);
  }
  async update(id: string, data: Record<string, unknown>): Promise<Article | null> {
    const { fields, values } = buildUpdate(data, [
      'slug', 'category', 'title', 'excerpt', 'content', 'content_html', 'cover_image',
      'status', 'visibility', 'password_hash', 'github_file_path', 'github_sha', 'published_at',
    ]);
    if (fields.length === 0) return this.findById(id);
    fields.push('updated_at = ?');
    values.push(now(), id);
    await execute(this.db, `UPDATE articles SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }
  async delete(id: string): Promise<boolean> {
    return (await doDelete(this.db, 'articles', 'id = ?', [id])) > 0;
  }

  async list(opts: {
    page?: number; pageSize?: number;
    status?: Article['status']; visibility?: Article['visibility'];
    authorId?: string; tag?: string; search?: string;
    sortBy?: string; sortOrder?: 'asc' | 'desc';
  } = {}): Promise<PaginatedResult<Article & { tags: Tag[] }>> {
    const { page = 1, pageSize = 20, status, visibility, authorId, tag, search, sortBy = 'created_at', sortOrder = 'desc' } = opts;
    const conds: string[] = [];
    const vals: unknown[] = [];
    if (status) { conds.push('a.status = ?'); vals.push(status); }
    if (visibility) { conds.push('a.visibility = ?'); vals.push(visibility); }
    if (authorId) { conds.push('a.author_id = ?'); vals.push(authorId); }
    if (search) {
      conds.push('(a.title LIKE ? OR a.content LIKE ? OR a.excerpt LIKE ?)');
      const like = `%${search}%`;
      vals.push(like, like, like);
    }
    if (tag) {
      conds.push('EXISTS (SELECT 1 FROM article_tags at JOIN tags t ON at.tag_id = t.id WHERE at.article_id = a.id AND t.slug = ?)');
      vals.push(tag);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const allowedSort = ['created_at', 'updated_at', 'published_at', 'title'];
    const sb = allowedSort.includes(sortBy) ? sortBy : 'created_at';
    const so = sortOrder === 'asc' ? 'ASC' : 'DESC';

    const base = `SELECT a.* FROM articles a ${where} ORDER BY a.${sb} ${so}`;
    const count = `SELECT COUNT(*) as total FROM articles a ${where}`;
    const result = await paginate<Article>(this.db, base, count, vals, page, pageSize);

    const items = await Promise.all(result.items.map(async a => ({
      ...a, tags: await this.getTagsByArticleId(a.id),
    })));
    return { ...result, items };
  }

  async getTagsByArticleId(articleId: string): Promise<Tag[]> {
    return queryAll<Tag>(this.db, `
      SELECT t.* FROM tags t
      JOIN article_tags at ON t.id = at.tag_id
      WHERE at.article_id = ?
      ORDER BY t.name
    `, [articleId]);
  }

  async setTags(articleId: string, tagIds: string[]): Promise<void> {
    await execute(this.db, 'DELETE FROM article_tags WHERE article_id = ?', [articleId]);
    if (tagIds.length > 0) {
      const stmts = tagIds.map(tid => this.db.prepare('INSERT INTO article_tags (article_id, tag_id) VALUES (?, ?)').bind(articleId, tid));
      await this.db.batch(stmts);
    }
  }
}

// ==================== Tag ====================
export class TagRepository {
  constructor(private db: D1Database) {}

  async create(t: Omit<Tag, 'id' | 'created_at'>): Promise<Tag> {
    const id = genId('tag_');
    const ts = now();
    await execute(this.db, `
      INSERT INTO tags (id, name, slug, color, description, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [id, t.name, t.slug, t.color, t.description, ts]);
    return (await this.findById(id))!;
  }
  async findById(id: string): Promise<Tag | null> {
    return queryOne<Tag>(this.db, 'SELECT * FROM tags WHERE id = ?', [id]);
  }
  async findBySlug(slug: string): Promise<Tag | null> {
    return queryOne<Tag>(this.db, 'SELECT * FROM tags WHERE slug = ?', [slug]);
  }
  async findByName(name: string): Promise<Tag | null> {
    return queryOne<Tag>(this.db, 'SELECT * FROM tags WHERE name = ?', [name]);
  }
  async update(id: string, data: Record<string, unknown>): Promise<Tag | null> {
    const { fields, values } = buildUpdate(data, ['name', 'slug', 'color', 'description']);
    if (fields.length === 0) return this.findById(id);
    values.push(id);
    await execute(this.db, `UPDATE tags SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }
  async delete(id: string): Promise<boolean> {
    return (await doDelete(this.db, 'tags', 'id = ?', [id])) > 0;
  }
  async list(): Promise<Tag[]> {
    return queryAll<Tag>(this.db, 'SELECT * FROM tags ORDER BY name');
  }
  async getPopular(limit = 20): Promise<Array<Tag & { count: number }>> {
    return queryAll<Tag & { count: number }>(this.db, `
      SELECT t.*, COUNT(at.article_id) as count
      FROM tags t
      JOIN article_tags at ON t.id = at.tag_id
      JOIN articles a ON at.article_id = a.id
      WHERE a.status = 'published'
      GROUP BY t.id
      ORDER BY count DESC
      LIMIT ?
    `, [limit]);
  }
}

// ==================== Comment ====================
export class CommentRepository {
  constructor(private db: D1Database) {}

  async create(cm: Omit<Comment, 'id' | 'created_at' | 'updated_at'>): Promise<Comment> {
    const id = genId('cmt_');
    const ts = now();
    await execute(this.db, `
      INSERT INTO comments (id, github_discussion_id, github_comment_id, article_id, author_id, author_name, author_avatar, author_url, content, content_html, parent_id, is_from_github, github_reaction_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, cm.github_discussion_id, cm.github_comment_id, cm.article_id, cm.author_id, cm.author_name, cm.author_avatar, cm.author_url, cm.content, cm.content_html, cm.parent_id, cm.is_from_github, cm.github_reaction_count, ts, ts]);
    return (await this.findById(id))!;
  }
  async findById(id: string): Promise<Comment | null> {
    return queryOne<Comment>(this.db, 'SELECT * FROM comments WHERE id = ?', [id]);
  }
  async findByGithubDiscussionId(discussionId: string): Promise<Comment[]> {
    return queryAll<Comment>(this.db, 'SELECT * FROM comments WHERE github_discussion_id = ? ORDER BY created_at ASC', [discussionId]);
  }
  async findByGithubCommentId(commentId: string): Promise<Comment | null> {
    return queryOne<Comment>(this.db, 'SELECT * FROM comments WHERE github_comment_id = ?', [commentId]);
  }
  async update(id: string, data: Record<string, unknown>): Promise<Comment | null> {
    const { fields, values } = buildUpdate(data, ['content', 'content_html', 'github_reaction_count', 'github_discussion_id', 'github_comment_id', 'is_from_github']);
    if (fields.length === 0) return this.findById(id);
    fields.push('updated_at = ?');
    values.push(now(), id);
    await execute(this.db, `UPDATE comments SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }
  async delete(id: string): Promise<boolean> {
    return (await doDelete(this.db, 'comments', 'id = ?', [id])) > 0;
  }

  async list(opts: {
    page?: number; pageSize?: number;
    articleId?: string; authorId?: string; parentId?: string | null; isFromGithub?: boolean;
  } = {}): Promise<PaginatedResult<Comment>> {
    const { page = 1, pageSize = 20, articleId, authorId, parentId, isFromGithub } = opts;
    const conds: string[] = [];
    const vals: unknown[] = [];
    if (articleId) { conds.push('article_id = ?'); vals.push(articleId); }
    if (authorId) { conds.push('author_id = ?'); vals.push(authorId); }
    if (parentId !== undefined) {
      if (parentId === null) conds.push('parent_id IS NULL');
      else { conds.push('parent_id = ?'); vals.push(parentId); }
    }
    if (isFromGithub !== undefined) { conds.push('is_from_github = ?'); vals.push(isFromGithub ? 1 : 0); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    return paginate<Comment>(this.db,
      `SELECT * FROM comments ${where} ORDER BY created_at DESC`,
      `SELECT COUNT(*) as total FROM comments ${where}`,
      vals, page, pageSize,
    );
  }

  async getThread(articleId: string): Promise<Comment[]> {
    const all = await queryAll<Comment>(this.db, 'SELECT * FROM comments WHERE article_id = ? ORDER BY created_at ASC', [articleId]);
    const map = new Map<string, Comment & { children: Comment[] }>();
    all.forEach(c => map.set(c.id, { ...c, children: [] }));
    const roots: Array<Comment & { children: Comment[] }> = [];
    all.forEach(c => {
      const node = map.get(c.id)!;
      if (c.parent_id) {
        const parent = map.get(c.parent_id);
        if (parent) parent.children.push(node);
      } else {
        roots.push(node);
      }
    });
    return roots;
  }
}

// ==================== ApiKey ====================
export class ApiKeyRepository {
  constructor(private db: D1Database) {}

  async create(k: Omit<ApiKey, 'id' | 'key_hash' | 'key_prefix' | 'created_at' | 'last_used_at'> & { rawKey: string }): Promise<{ apiKey: ApiKey; rawKey: string }> {
    const id = genId('key_');
    const ts = now();
    const rawKey = k.rawKey;
    const prefix = rawKey.slice(0, 8);
    const hash = await hashKey(rawKey);

    await execute(this.db, `
      INSERT INTO api_keys (id, name, key_hash, key_prefix, user_id, permissions, allowed_origins, rate_limit, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, k.name, hash, prefix, k.user_id, k.permissions, k.allowed_origins, k.rate_limit, k.expires_at, ts]);

    const created = (await this.findById(id))!;
    return { apiKey: created, rawKey };
  }

  async findById(id: string): Promise<ApiKey | null> {
    return queryOne<ApiKey>(this.db, 'SELECT * FROM api_keys WHERE id = ?', [id]);
  }
  async findByKeyPrefix(prefix: string): Promise<ApiKey | null> {
    return queryOne<ApiKey>(this.db, 'SELECT * FROM api_keys WHERE key_prefix = ?', [prefix]);
  }
  async verifyKey(rawKey: string): Promise<ApiKey | null> {
    const prefix = rawKey.slice(0, 8);
    const key = await this.findByKeyPrefix(prefix);
    if (!key) return null;
    const valid = await verifyKey(rawKey, key.key_hash);
    if (!valid) return null;
    if (key.expires_at && key.expires_at < now()) return null;
    return key;
  }
  async updateLastUsed(id: string): Promise<void> {
    await execute(this.db, 'UPDATE api_keys SET last_used_at = ? WHERE id = ?', [now(), id]);
  }
  async listByUserId(userId: string): Promise<ApiKey[]> {
    return queryAll<ApiKey>(this.db, 'SELECT * FROM api_keys WHERE user_id = ? ORDER BY created_at DESC', [userId]);
  }
  async delete(id: string, userId: string): Promise<boolean> {
    return (await doDelete(this.db, 'api_keys', 'id = ? AND user_id = ?', [id, userId])) > 0;
  }
}

// ==================== EmailVerification ====================
export class EmailVerificationRepository {
  constructor(private db: D1Database) {}

  async create(v: Omit<EmailVerification, 'id' | 'created_at' | 'attempts'>): Promise<EmailVerification> {
    const id = genId('ver_');
    const ts = now();
    await execute(this.db, `
      INSERT INTO email_verifications (id, email, code, type, attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, 0, ?, ?)
    `, [id, v.email.toLowerCase(), v.code, v.type, v.expires_at, ts]);
    return (await this.findById(id))!;
  }
  async findByEmailAndType(email: string, type: EmailVerification['type']): Promise<EmailVerification | null> {
    return queryOne<EmailVerification>(this.db, 'SELECT * FROM email_verifications WHERE email = ? AND type = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 1', [email.toLowerCase(), type, now()]);
  }
  async findById(id: string): Promise<EmailVerification | null> {
    return queryOne<EmailVerification>(this.db, 'SELECT * FROM email_verifications WHERE id = ?', [id]);
  }
  async incrementAttempts(id: string): Promise<void> {
    await execute(this.db, 'UPDATE email_verifications SET attempts = attempts + 1 WHERE id = ?', [id]);
  }
  async markUsed(id: string): Promise<void> {
    await doDelete(this.db, 'email_verifications', 'id = ?', [id]);
  }
  async deleteExpired(): Promise<number> {
    return doDelete(this.db, 'email_verifications', 'expires_at <= ?', [now()]);
  }
}

// ==================== PasswordReset ====================
export class PasswordResetRepository {
  constructor(private db: D1Database) {}

  async create(r: Omit<PasswordReset, 'id' | 'created_at' | 'used'>): Promise<PasswordReset> {
    const id = genId('pwd_');
    const ts = now();
    await execute(this.db, `
      INSERT INTO password_resets (id, user_id, token_hash, expires_at, used, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `, [id, r.user_id, r.token_hash, r.expires_at, ts]);
    return (await this.findById(id))!;
  }
  async findById(id: string): Promise<PasswordReset | null> {
    return queryOne<PasswordReset>(this.db, 'SELECT * FROM password_resets WHERE id = ?', [id]);
  }
  async findByTokenHash(tokenHash: string): Promise<PasswordReset | null> {
    return queryOne<PasswordReset>(this.db, 'SELECT * FROM password_resets WHERE token_hash = ? AND expires_at > ? AND used = 0', [tokenHash, now()]);
  }
  async findByUserId(userId: string): Promise<PasswordReset[]> {
    return queryAll<PasswordReset>(this.db, 'SELECT * FROM password_resets WHERE user_id = ? ORDER BY created_at DESC', [userId]);
  }
  async markUsed(id: string): Promise<void> {
    await execute(this.db, 'UPDATE password_resets SET used = 1 WHERE id = ?', [id]);
  }
  async deleteExpired(): Promise<number> {
    return doDelete(this.db, 'password_resets', 'expires_at <= ?', [now()]);
  }
}

// ==================== AuditLog ====================
export class AuditLogRepository {
  constructor(private db: D1Database) {}

  async create(l: Omit<AuditLog, 'id' | 'created_at'>): Promise<AuditLog> {
    const id = genId('aud_');
    const ts = now();
    await execute(this.db, `
      INSERT INTO audit_logs (id, user_id, action, resource_type, resource_id, old_data, new_data, ip, user_agent, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, l.user_id, l.action, l.resource_type, l.resource_id, l.old_data, l.new_data, l.ip, l.user_agent, ts]);
    return (await this.findById(id))!;
  }
  async findById(id: string): Promise<AuditLog | null> {
    return queryOne<AuditLog>(this.db, 'SELECT * FROM audit_logs WHERE id = ?', [id]);
  }
  async list(opts: {
    page?: number; pageSize?: number;
    userId?: string; action?: string; resourceType?: string;
    startDate?: number; endDate?: number;
  } = {}): Promise<PaginatedResult<AuditLog>> {
    const { page = 1, pageSize = 50, userId, action, resourceType, startDate, endDate } = opts;
    const conds: string[] = [];
    const vals: unknown[] = [];
    if (userId) { conds.push('user_id = ?'); vals.push(userId); }
    if (action) { conds.push('action = ?'); vals.push(action); }
    if (resourceType) { conds.push('resource_type = ?'); vals.push(resourceType); }
    if (startDate) { conds.push('created_at >= ?'); vals.push(startDate); }
    if (endDate) { conds.push('created_at <= ?'); vals.push(endDate); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    return paginate<AuditLog>(this.db,
      `SELECT * FROM audit_logs ${where} ORDER BY created_at DESC`,
      `SELECT COUNT(*) as total FROM audit_logs ${where}`,
      vals, page, pageSize,
    );
  }
}

// ==================== helpers ====================
async function hashKey(key: string): Promise<string> {
  const data = new TextEncoder().encode(key);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function verifyKey(key: string, hash: string): Promise<boolean> {
  return (await hashKey(key)) === hash;
}

export function createRepositories(db: D1Database) {
  return {
    users: new UserRepository(db),
    oauthAccounts: new OAuthAccountRepository(db),
    sessions: new SessionRepository(db),
    articles: new ArticleRepository(db),
    tags: new TagRepository(db),
    comments: new CommentRepository(db),
    apiKeys: new ApiKeyRepository(db),
    emailVerifications: new EmailVerificationRepository(db),
    passwordResets: new PasswordResetRepository(db),
    auditLogs: new AuditLogRepository(db),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;