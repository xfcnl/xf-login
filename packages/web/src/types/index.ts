// 与 worker 端类型保持一致（前端版本）

export interface User {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: 'user' | 'admin';
  status?: 'active' | 'banned' | 'pending';
  emailVerified: boolean;
  lastLoginAt?: number | null;
  createdAt: number;
}

export const articleCategories = ['tech', 'life', 'note'] as const;

export interface Article {
  category: typeof articleCategories[number];
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string;
  content_html: string | null;
  cover_image: string | null;
  status: 'draft' | 'published' | 'archived';
  visibility: 'public' | 'private' | 'password';
  password_hash?: string | null;
  author_id: string;
  github_file_path: string | null;
  github_sha: string | null;
  published_at: number | null;
  created_at: number;
  updated_at: number;
  tags?: Tag[];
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
  article_id: string;
  author_id: string | null;
  author_name: string;
  author_avatar: string | null;
  author_url: string | null;
  content: string;
  content_html: string | null;
  parent_id: string | null;
  is_from_github: number;
  created_at: number;
  children?: Comment[];
  article?: { id: string; title: string; slug: string } | null;
}

export interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  permissions: string[];
  allowedOrigins: string[] | null;
  rateLimit: number;
  lastUsedAt: number | null;
  expiresAt: number | null;
  createdAt: number;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
  meta?: { pagination?: { page: number; pageSize: number; total: number; totalPages: number } };
}

export interface Session {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: number;
  expiresAt: number;
  current: boolean;
}

export interface OAuthAccount {
  provider: 'github' | 'google';
  username: string | null;
  linkedAt: number;
}

// ==================== GitHub Discussions 评论管理 ====================
export interface GitHubAuthor {
  login: string;
  name?: string | null;
  avatarUrl: string;
  url: string;
}

export interface DiscussionSummary {
  id: string;
  number: number;
  title: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  closed: boolean;
  category: { id: string; name: string; emoji: string };
  author: GitHubAuthor | null;
  comments: { totalCount: number };
}

export interface DiscussionComment {
  id: string;
  body: string;
  bodyHTML: string;
  createdAt: string;
  updatedAt: string;
  url: string;
  isMinimized?: boolean;
  author: GitHubAuthor | null;
  reactions: { totalCount: number };
  replyTo?: { id: string } | null;
}

export interface DiscussionCommentsResult {
  discussion: DiscussionSummary;
  comments: DiscussionComment[];
  totalCount: number;
}

export interface GitHubStatus {
  configured: boolean;
  authorized: boolean;
  canManage: boolean;
  login: string | null;
  scope: string | null;
  repo: string;
  authorizeUrl: string;
}