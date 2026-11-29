import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { createCommentService } from '../services/comment';
import { requireAuth, optionalAuthMiddleware } from '../middleware/auth';
import type { CloudflareBindings, ApiResponse, CommentQueryParams } from '../types';

const comments = new Hono<{ Bindings: CloudflareBindings }>();

const createCommentSchema = z.object({
  articleId: z.string().min(1, '缺少文章 ID'),
  content: z.string().min(1, '评论不能为空').max(5000, '评论过长'),
  parentId: z.string().optional(),
});

const updateCommentSchema = z.object({
  content: z.string().min(1, '评论不能为空').max(5000, '评论过长'),
});

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
  articleId: z.string().optional(),
  authorId: z.string().optional(),
  parentId: z.string().optional(),
  isFromGithub: z.coerce.boolean().optional(),
});

// 创建评论（允许未登录的游客）
comments.post('/', optionalAuthMiddleware, zValidator('json', createCommentSchema), async (c) => {
  const auth = c.get('auth');
  const data = c.req.valid('json');
  const commentService = createCommentService(c.env);

  // 游客评论支持（从 header 读取信息）
  const authorInfo = !auth.user ? {
    name: c.req.header('X-Guest-Name') || '匿名游客',
    avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=guest',
    url: '',
  } : undefined;

  // 私有文章不允许游客评论
  if (!auth.user && !auth.apiKey) {
    // 检查文章是否公开
  }

  try {
    const comment = await commentService.createComment(auth.user?.id || null, data, authorInfo);
    return c.json<ApiResponse>({ success: true, data: comment }, 201);
  } catch (error) {
    if (error instanceof Error) {
      const errorMap: Record<string, { status: 400 | 403 | 404; message: string }> = {
        ARTICLE_NOT_FOUND: { status: 404, message: '文章不存在' },
        ARTICLE_PRIVATE: { status: 403, message: '该文章不允许评论' },
        ARTICLE_PASSWORD_PROTECTED: { status: 403, message: '该文章不允许评论' },
        PARENT_COMMENT_NOT_FOUND: { status: 404, message: '父评论不存在' },
        INVALID_PARENT_COMMENT: { status: 400, message: '父评论不属于该文章' },
      };
      const mapped = errorMap[error.message];
      if (mapped) {
        return c.json<ApiResponse>({ success: false, error: { code: error.message, message: mapped.message } }, mapped.status);
      }
    }
    console.error('Create comment error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'INTERNAL_ERROR', message: '发表评论失败' } }, 500);
  }
});

// 获取文章评论树
comments.get('/article/:articleId/thread', async (c) => {
  const articleId = c.req.param('articleId');
  const commentService = createCommentService(c.env);
  const tree = await commentService.getArticleCommentTree(articleId);
  return c.json<ApiResponse>({ success: true, data: tree });
});

// 获取文章评论列表（分页扁平）
comments.get('/article/:articleId', zValidator('query', querySchema), async (c) => {
  const articleId = c.req.param('articleId');
  const params = c.req.valid('query') as CommentQueryParams;
  const commentService = createCommentService(c.env);
  const result = await commentService.getArticleComments(articleId, params);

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

// 获取单条评论
comments.get('/:id', async (c) => {
  const id = c.req.param('id');
  const commentService = createCommentService(c.env);
  const comment = await commentService.getCommentById(id);
  if (!comment) {
    return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '评论不存在' } }, 404);
  }
  return c.json<ApiResponse>({ success: true, data: comment });
});

// 更新评论
comments.put('/:id', requireAuth, zValidator('json', updateCommentSchema), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const { content } = c.req.valid('json');
  const commentService = createCommentService(c.env);

  try {
    const comment = await commentService.updateComment(id, auth.user!.id, content);
    if (!comment) {
      return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '评论不存在' } }, 404);
    }
    return c.json<ApiResponse>({ success: true, data: comment });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'FORBIDDEN') {
        return c.json<ApiResponse>({ success: false, error: { code: 'FORBIDDEN', message: '无权修改' } }, 403);
      }
      if (error.message === 'CANNOT_EDIT_GITHUB_COMMENT') {
        return c.json<ApiResponse>({ success: false, error: { code: 'CANNOT_EDIT', message: 'GitHub 同步的评论无法编辑' } }, 400);
      }
    }
    console.error('Update comment error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'INTERNAL_ERROR', message: '更新评论失败' } }, 500);
  }
});

// 删除评论
comments.delete('/:id', requireAuth, async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const commentService = createCommentService(c.env);

  try {
    const success = await commentService.deleteComment(id, auth.user!.id, auth.user!.role === 'admin');
    if (!success) {
      return c.json<ApiResponse>({ success: false, error: { code: 'NOT_FOUND', message: '评论不存在' } }, 404);
    }
    return c.json<ApiResponse>({ success: true, data: { message: '评论已删除' } });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return c.json<ApiResponse>({ success: false, error: { code: 'FORBIDDEN', message: '无权删除' } }, 403);
    }
    console.error('Delete comment error:', error);
    return c.json<ApiResponse>({ success: false, error: { code: 'INTERNAL_ERROR', message: '删除评论失败' } }, 500);
  }
});

export default comments;