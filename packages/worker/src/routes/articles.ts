import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { createArticleService } from '../services/article';
import { requireAuth, requireAdmin, optionalAuthMiddleware } from '../middleware/auth';
import type { CloudflareBindings, CreateArticleForm, UpdateArticleForm, ArticleQueryParams, ApiResponse } from '../types';

const articles = new Hono<{ Bindings: CloudflareBindings }>();

// 验证模式
const createArticleSchema = z.object({
  title: z.string().min(1, '标题不能为空').max(200, '标题过长'),
  slug: z.string().max(100, 'Slug 过长').regex(/^[\p{Script=Han}a-z0-9-]+$/u, 'Slug 只能包含汉字、小写英文字母、数字和连字符').optional().or(z.literal('')),
  excerpt: z.string().max(500, '摘要过长').optional(),
  content: z.string().min(1, '内容不能为空'),
  coverImage: z.string().url('封面图必须是有效 URL').optional().or(z.literal('')),
  status: z.enum(['draft', 'published']).default('draft'),
  visibility: z.enum(['public', 'private', 'password']).default('public'),
  password: z.string().min(4, '密码至少 4 位').max(50, '密码过长').optional().or(z.literal('')),
  tags: z.array(z.string().min(1).max(30)).max(10, '最多 10 个标签').optional(),
});

const updateArticleSchema = createArticleSchema.partial();

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  visibility: z.enum(['public', 'private', 'password']).optional(),
  authorId: z.string().optional(),
  tag: z.string().optional(),
  search: z.string().optional(),
  sortBy: z.enum(['created_at', 'updated_at', 'published_at', 'title']).default('created_at'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

// Base64 解码辅助函数
const decodeIfEncoded = (data: Record<string, unknown>): Record<string, unknown> => {
  if (!data['_encoded']) return data;
  const decode = (str: string) => decodeURIComponent(escape(atob(str)));
  const fieldsToDecode = ['title', 'content', 'excerpt', 'coverImage'];
  const result: Record<string, unknown> = { ...data };
  for (const field of fieldsToDecode) {
    if (typeof result[field] === 'string') {
      try {
        result[field] = decode(result[field] as string);
      } catch {
        // 解码失败保留原值
      }
    }
  }
  // 解码 tags 数组
  if (Array.isArray(result['tags'])) {
    result['tags'] = result['tags'].map((tag: unknown) => {
      if (typeof tag === 'string') {
        try {
          return decode(tag);
        } catch {
          return tag;
        }
      }
      return tag;
    });
  }
  delete result['_encoded'];
  return result;
};

// 创建文章（需要登录）
articles.post('/', requireAuth, requireAdmin, async (c) => {
  const auth = c.get('auth');
  const rawData = await c.req.json();
  const data = decodeIfEncoded(rawData);
  // 验证
  const validated = createArticleSchema.parse(data) as CreateArticleForm;
  const articleService = createArticleService(c.env);

  try {
    const article = await articleService.createArticle(auth.user!.id, validated);
    return c.json<ApiResponse>({
      success: true,
      data: article,
    }, 201);
  } catch (error) {
    console.error('Create article error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'INTERNAL_ERROR', message: '创建文章失败' } }, 500);
  }
});

// 获取文章列表（公开文章，可选认证）
articles.get('/', optionalAuthMiddleware, zValidator('query', querySchema), async (c) => {
  const auth = c.get('auth');
  const params = c.req.valid('query');
  const articleService = createArticleService(c.env);

  // 非管理员只能看公开已发布文章
  let queryParams: ArticleQueryParams = { ...params };
  if (!auth.user || auth.user.role !== 'admin') {
    queryParams.status = 'published';
    queryParams.visibility = 'public';
  } else if (auth.user.role === 'admin' && !params.status) {
    // 管理员默认看所有状态
    delete queryParams.status;
  }

  const result = await articleService.listArticles(queryParams);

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

// 获取热门标签
articles.get('/tags/popular', async (c) => {
  const articleService = createArticleService(c.env);
  const tags = await articleService.getPopularTags(20);
  return c.json<ApiResponse>({ success: true, data: tags });
});

// 获取所有标签
articles.get('/tags', async (c) => {
  const articleService = createArticleService(c.env);
  const tags = await articleService.getAllTags();
  return c.json<ApiResponse>({ success: true, data: tags });
});

// 获取单篇文章（通过 slug）
articles.get('/slug/:slug', optionalAuthMiddleware, async (c) => {
  const slug = c.req.param('slug');
  const auth = c.get('auth');
  const articleService = createArticleService(c.env);

  const article = await articleService.getArticleBySlug(slug);
  if (!article) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '文章不存在' } }, 404);
  }

  // 权限检查
  if (article.status !== 'published' || article.visibility === 'private') {
    if (!auth.user || (auth.user.id !== article.author_id && auth.user.role !== 'admin')) {
      return c.json<ApiResponse>({ success: false, error: { code: 'FORBIDDEN', message: '无权访问' } }, 403);
    }
  }

  if (article.visibility === 'password') {
    const password = c.req.query('password');
    if (!password) {
      return c.json<ApiResponse>({ success: false, error: { code: 'PASSWORD_REQUIRED', message: '文章需要密码访问' } }, 401);
    }
    const valid = await articleService.verifyArticlePassword(article.id, password);
    if (!valid) {
      return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_PASSWORD', message: '密码错误' } }, 401);
    }
  }

  return c.json<ApiResponse>({ success: true, data: article });
});

// 获取单篇文章（通过 ID）
articles.get('/:id', optionalAuthMiddleware, async (c) => {
  const id = c.req.param('id');
  const auth = c.get('auth');
  const articleService = createArticleService(c.env);

  const article = await articleService.getArticleById(id);
  if (!article) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '文章不存在' } }, 404);
  }

  // 权限检查
  if (article.status !== 'published' || article.visibility === 'private') {
    if (!auth.user || (auth.user.id !== article.author_id && auth.user.role !== 'admin')) {
      return c.json<ApiResponse>({ success: false, error: { code: 'FORBIDDEN', message: '无权访问' } }, 403);
    }
  }

  if (article.visibility === 'password') {
    const password = c.req.query('password');
    if (!password) {
      return c.json<ApiResponse>({ success: false, error: { code: 'PASSWORD_REQUIRED', message: '文章需要密码访问' } }, 401);
    }
    const valid = await articleService.verifyArticlePassword(article.id, password);
    if (!valid) {
      return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_PASSWORD', message: '密码错误' } }, 401);
    }
  }

  return c.json<ApiResponse>({ success: true, data: article });
});

// 更新文章
articles.put('/:id', requireAuth, requireAdmin, async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const rawData = await c.req.json();
  const data = decodeIfEncoded(rawData);
  const validated = updateArticleSchema.parse(data) as UpdateArticleForm;
  const articleService = createArticleService(c.env);

  try {
    const article = await articleService.updateArticle(id, auth.user!.id, auth.user!.role, validated);
    if (!article) {
      return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '文章不存在' } }, 404);
    }
    return c.json<ApiResponse>({ success: true, data: article });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return c.json<ApiResponse>({ success: false, error: { code: 'FORBIDDEN', message: '无权修改' } }, 403);
    }
    console.error('Update article error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'INTERNAL_ERROR', message: '更新文章失败' } }, 500);
  }
});

// 删除文章
articles.delete('/:id', requireAuth, async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const articleService = createArticleService(c.env);

  try {
    const success = await articleService.deleteArticle(id, auth.user!.id, auth.user!.role);
    if (!success) {
      return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '文章不存在' } }, 404);
    }
    return c.json<ApiResponse>({ success: true, data: { message: '文章已删除' } });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return c.json<ApiResponse>({ success: false, error: { code: 'FORBIDDEN', message: '无权删除' } }, 403);
    }
    console.error('Delete article error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'INTERNAL_ERROR', message: '删除文章失败' } }, 500);
  }
});

// 验证文章密码
articles.post('/:id/verify-password', zValidator('json', z.object({ password: z.string().min(1) })), async (c) => {
  const id = c.req.param('id');
  const { password } = c.req.valid('json');
  const articleService = createArticleService(c.env);

  const valid = await articleService.verifyArticlePassword(id, password);
  if (!valid) {
    return c.json<ApiResponse>({ success: false, error: { code: 'INVALID_PASSWORD', message: '密码错误' } }, 401);
  }

  return c.json<ApiResponse>({ success: true, data: { message: '密码验证成功' } });
});

export default articles;