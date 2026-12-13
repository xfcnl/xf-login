import type { D1Database, KVNamespace, R2Bucket } from '@cloudflare/workers-types';

export interface CloudflareBindings {
  DB: D1Database;
  SESSIONS: KVNamespace;
  ASSETS: R2Bucket;
  // 环境变量
  ENVIRONMENT: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  JWT_SECRET: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  FRONTEND_URL: string;
  API_URL: string;
  GITHUB_REPO_OWNER: string;
  GITHUB_REPO_NAME: string;
  GITHUB_TOKEN: string;
  GITHUB_DISCUSSION_CATEGORY_ID?: string;
  /** 管理 Discussions 评论时向 GitHub 申请的 OAuth scope，默认 public_repo */
  GITHUB_REPO_SCOPE?: string;
}

export interface User {
  id: string;
  email: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  password_hash: string | null;
  email_verified: number;
  role: 'user' | 'admin';
  status: 'active' | 'banned' | 'pending';
  last_login_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface OAuthAccount {
  id: string;
  user_id: string;
  provider: 'github' | 'google';
  provider_user_id: string;
  provider_username: string | null;
  access_token: string | null;
  refresh_token: string | null;
  token_expires_at: number | null;
  scope: string | null;
  created_at: number;
  updated_at: number;
}

export interface Session {
  id: string;
  user_id: string;
  token_hash: string;
  user_agent: string | null;
  ip: string | null;
  expires_at: number;
  created_at: number;
}

export interface Article {
  category: 'tech' | 'life' | 'note';
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string;
  content_html: string | null;
  cover_image: string | null;
  status: 'draft' | 'published' | 'archived';
  visibility: 'public' | 'private' | 'password';
  password_hash: string | null;
  author_id: string;
  github_file_path: string | null;
  github_sha: string | null;
  published_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface Tag {
  id: string;
  name: string;
  slug: string;
  color: string;
  description: string | null;
  created_at: number;
}

export interface Comment {
  id: string;
  github_discussion_id: string | null;
  github_comment_id: string | null;
  article_id: string;
  author_id: string | null;
  author_name: string;
  author_avatar: string | null;
  author_url: string | null;
  content: string;
  content_html: string | null;
  parent_id: string | null;
  is_from_github: number;
  github_reaction_count: number;
  created_at: number;
  updated_at: number;
}

export interface ApiKey {
  id: string;
  name: string;
  key_hash: string;
  key_prefix: string;
  user_id: string;
  permissions: string; // JSON array
  allowed_origins: string | null; // JSON array
  rate_limit: number;
  last_used_at: number | null;
  expires_at: number | null;
  created_at: number;
}

export interface EmailVerification {
  id: string;
  email: string;
  code: string;
  type: 'register' | 'reset_password' | 'bind_email';
  attempts: number;
  expires_at: number;
  created_at: number;
}

export interface PasswordReset {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: number;
  used: number;
  created_at: number;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  old_data: string | null;
  new_data: string | null;
  ip: string | null;
  user_agent: string | null;
  created_at: number;
}

// JWT 载荷
export interface JWTPayload {
  sub: string; // user id
  email: string;
  username: string;
  role: string;
  iat: number;
  exp: number;
  iss: string;
  aud: string;
  jti: string; // JWT ID for revocation
}

// API 密钥权限
export type ApiPermission =
  | 'users:read'
  | 'users:write'
  | 'articles:read'
  | 'articles:write'
  | 'comments:read'
  | 'comments:write'
  | 'auth:verify'
  | 'auth:login';

// 请求上下文
export interface RequestContext {
  user: User | null;
  session: Session | null;
  apiKey: ApiKey | null;
}

// GitHub 相关类型
// REST API 返回的用户
export interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
  email: string | null;
  avatar_url: string;
  html_url: string;
}

// GraphQL API 返回的用户（Discussion 里用）
export interface GitHubGraphQLUser {
  id: string;
  login: string;
  name?: string | null;
  email?: string | null;
  avatarUrl: string;
  url: string;
}

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  html_url: string;
}

export interface GitHubFile {
  name: string;
  path: string;
  sha: string;
  size: number;
  url: string;
  html_url: string;
  git_url: string;
  download_url: string | null;
  type: 'file' | 'dir';
  content?: string;
  encoding?: string;
}

export interface GitHubDiscussion {
  id: string;
  number: number;
  title: string;
  body: string;
  bodyHTML: string;
  category: {
    id: string;
    name: string;
    emoji: string;
  };
  author: GitHubGraphQLUser;
  createdAt: string;
  updatedAt: string;
  url: string;
  comments: {
    totalCount: number;
    nodes: GitHubDiscussionComment[];
  };
}

export interface GitHubDiscussionComment {
  id: string;
  body: string;
  bodyHTML: string;
  author: GitHubGraphQLUser;
  createdAt: string;
  updatedAt: string;
  url: string;
  reactions: {
    totalCount: number;
  };
  replyTo?: GitHubDiscussionComment;
  isMinimized?: boolean;
}

// 评论管理用的 Discussion 摘要（服务端通过用户 OAuth 令牌获取）
export interface GitHubDiscussionSummary {
  id: string;
  number: number;
  title: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  closed: boolean;
  category: {
    id: string;
    name: string;
    emoji: string;
  };
  author: GitHubGraphQLUser | null;
  comments: {
    totalCount: number;
  };
}

// 表单验证类型
export interface RegisterForm {
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
}

export interface LoginForm {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface CreateArticleForm {
  title: string;
  category?: Article['category'];
  excerpt?: string;
  content: string;
  coverImage?: string;
  status: 'draft' | 'published';
  visibility: 'public' | 'private' | 'password';
  password?: string;
  tags?: string[];
}

export interface UpdateArticleForm extends Partial<CreateArticleForm> {}

export interface CreateCommentForm {
  articleId: string;
  content: string;
  parentId?: string;
}

export interface CreateApiKeyForm {
  name: string;
  permissions: ApiPermission[];
  allowedOrigins?: string[];
  expiresInDays?: number;
}

// 响应类型
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    pagination?: {
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
    };
  };
}

// 分页参数
export interface PaginationParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export type { PaginatedResult } from '../db/client';

// 文章查询参数
export interface ArticleQueryParams extends PaginationParams {
  status?: Article['status'];
  visibility?: Article['visibility'];
  authorId?: string;
  tag?: string;
  search?: string;
}

// 评论查询参数
export interface CommentQueryParams extends PaginationParams {
  articleId?: string;
  authorId?: string;
  parentId?: string | null;
}