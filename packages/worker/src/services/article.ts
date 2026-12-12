import { marked } from 'marked';
import { sanitizeHtml } from '../utils/sanitize';
import { hashPassword as hashPasswordUtil, verifyPassword as verifyPasswordUtil } from '../utils/password';
import type { CloudflareBindings, Article, Tag, CreateArticleForm, UpdateArticleForm, ArticleQueryParams, PaginatedResult } from '../types';
import { createRepositories, Repositories, now } from '../db/repositories';
import { createGitHubService } from './github';

export class ArticleService {
  private repos: Repositories;
  private github: ReturnType<typeof createGitHubService>;
  private env: CloudflareBindings;

  constructor(env: CloudflareBindings) {
    this.env = env;
    this.repos = createRepositories(env.DB);
    this.github = createGitHubService(env);
  }

  // 创建文章
  async createArticle(authorId: string, data: CreateArticleForm): Promise<Article> {
    // 生成 slug
    const slug = data.slug || this.generateSlug(data.title);
    const uniqueSlug = await this.ensureUniqueSlug(slug);

    // 处理标签
    const tagIds = await this.processTags(data.tags || []);

    // 密码保护
    let passwordHash: string | null = null;
    if (data.visibility === 'password' && data.password) {
      passwordHash = await hashPasswordUtil(data.password);
    }

    // 渲染 HTML
    const contentHtml = this.renderMarkdown(data.content);

    const article = await this.repos.articles.create({
      slug: uniqueSlug,
      title: data.title,
      excerpt: data.excerpt || this.generateExcerpt(data.content),
      content: data.content,
      content_html: contentHtml,
      cover_image: data.coverImage || null,
      status: data.status,
      visibility: data.visibility,
      password_hash: passwordHash,
      author_id: authorId,
      github_file_path: null,
      github_sha: null,
      published_at: data.status === 'published' ? now() : null,
    });

    // 关联标签
    if (tagIds.length > 0) {
      await this.repos.articles.setTags(article.id, tagIds);
    }

    // 如果是发布状态，同步到 GitHub
    if (data.status === 'published') {
      try {
        const articleWithTags = await this.getArticleById(article.id);
        if (articleWithTags) {
          await this.github.syncArticleToGitHub(articleWithTags);
        }
      } catch (error) {
        console.error('Failed to sync article to GitHub:', error);
      }
    }

    return article;
  }

  // 获取文章详情（包含标签）
  async getArticleById(id: string): Promise<(Article & { tags: Tag[] }) | null> {
    const article = await this.repos.articles.findById(id);
    if (!article) return null;
    const tags = await this.repos.articles.getTagsByArticleId(id);
    return { ...article, tags };
  }

  // 通过 slug 获取文章
  async getArticleBySlug(slug: string): Promise<(Article & { tags: Tag[] }) | null> {
    const article = await this.repos.articles.findBySlug(slug);
    if (!article) return null;
    const tags = await this.repos.articles.getTagsByArticleId(article.id);
    return { ...article, tags };
  }

  // 更新文章
  async updateArticle(id: string, userId: string, userRole: string, data: UpdateArticleForm): Promise<Article | null> {
    const article = await this.repos.articles.findById(id);
    if (!article) return null;

    // 权限检查：管理员可以更新任何文章，普通用户只能更新自己的文章
    if (article.author_id !== userId && userRole !== 'admin') {
      throw new Error('FORBIDDEN');
    }

    const updateData: Partial<Article> = {};

    if (data.title !== undefined) updateData.title = data.title;
    if (data.excerpt !== undefined) updateData.excerpt = data.excerpt;
    if (data.content !== undefined) {
      updateData.content = data.content;
      updateData.content_html = this.renderMarkdown(data.content);
      if (!data.excerpt) updateData.excerpt = this.generateExcerpt(data.content);
    }
    if (data.coverImage !== undefined) updateData.cover_image = data.coverImage;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.visibility !== undefined) updateData.visibility = data.visibility;

    // 处理密码保护
    if (data.visibility === 'password' && data.password) {
      updateData.password_hash = await hashPasswordUtil(data.password);
    } else if (data.visibility !== 'password') {
      updateData.password_hash = null;
    }

    // 处理 slug 变更
    if (data.slug !== undefined && data.slug !== article.slug) {
      const uniqueSlug = await this.ensureUniqueSlug(data.slug, id);
      updateData.slug = uniqueSlug;
    }

    // 处理标签
    if (data.tags !== undefined) {
      const tagIds = await this.processTags(data.tags);
      await this.repos.articles.setTags(id, tagIds);
    }

    const updated = await this.repos.articles.update(id, updateData);

    // 同步到 GitHub
    if (updated && (data.status === 'published' || article.status === 'published')) {
      try {
        const articleWithTags = await this.getArticleById(id);
        if (articleWithTags) {
          if (updated.status === 'published') {
            await this.github.syncArticleToGitHub(articleWithTags);
          } else {
            await this.github.deleteArticleFromGitHub(updated);
          }
        }
      } catch (error) {
        console.error('Failed to sync article to GitHub:', error);
      }
    }

    return updated;
  }

  // 删除文章
  async deleteArticle(id: string, userId: string, userRole?: string): Promise<boolean> {
    const article = await this.repos.articles.findById(id);
    if (!article) return false;

    // 管理员可以删除任何文章，普通用户只能删除自己的文章
    if (article.author_id !== userId && userRole !== 'admin') {
      throw new Error('FORBIDDEN');
    }

    // 从 GitHub 删除
    if (article.github_file_path && article.github_sha) {
      try {
        await this.github.deleteArticleFromGitHub(article);
      } catch (error) {
        console.error('Failed to delete article from GitHub:', error);
      }
    }

    return this.repos.articles.delete(id);
  }

  // 文章列表
  async listArticles(params: ArticleQueryParams = {}): Promise<PaginatedResult<Article & { tags: Tag[] }>> {
    return this.repos.articles.list(params);
  }

  // 获取公开文章（用于前端展示）
  async getPublicArticles(params: ArticleQueryParams = {}): Promise<PaginatedResult<Article & { tags: Tag[] }>> {
    return this.repos.articles.list({
      ...params,
      status: 'published',
      visibility: 'public',
    });
  }

  // 验证文章密码
  async verifyArticlePassword(articleId: string, password: string): Promise<boolean> {
    const article = await this.repos.articles.findById(articleId);
    if (!article || article.visibility !== 'password' || !article.password_hash) {
      return false;
    }
    return verifyPasswordUtil(password, article.password_hash);
  }

  // 生成 slug
  private generateSlug(title: string): string {
    const slug = title
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim();
    // 如果标题全是中文/特殊字符导致 slug 为空，生成随机 slug
    return slug || `article-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  // 确保 slug 唯一
  private async ensureUniqueSlug(slug: string, excludeId?: string): Promise<string> {
    let uniqueSlug = slug;
    let counter = 1;

    while (true) {
      const existing = await this.repos.articles.findBySlug(uniqueSlug);
      if (!existing || existing.id === excludeId) break;
      uniqueSlug = `${slug}-${counter}`;
      counter++;
    }

    return uniqueSlug;
  }

  // 处理标签（查找或创建）
  private async processTags(tagNames: string[]): Promise<string[]> {
    const tagIds: string[] = [];

    for (const name of tagNames) {
      const trimmed = name.trim();
      if (!trimmed) continue;

      let tag = await this.repos.tags.findByName(trimmed);
      if (!tag) {
        const slug = this.generateSlug(trimmed);
        const uniqueSlug = await this.ensureUniqueTagSlug(slug);
        tag = await this.repos.tags.create({
          name: trimmed,
          slug: uniqueSlug,
          color: this.generateRandomColor(),
          description: null,
        });
      }
      tagIds.push(tag.id);
    }

    return tagIds;
  }

  private async ensureUniqueTagSlug(slug: string): Promise<string> {
    // 如果 slug 为空（如纯中文标签），生成随机 slug
    if (!slug) {
      slug = `tag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    }
    let uniqueSlug = slug;
    let counter = 1;

    while (await this.repos.tags.findBySlug(uniqueSlug)) {
      uniqueSlug = `${slug}-${counter}`;
      counter++;
    }

    return uniqueSlug;
  }

  private generateRandomColor(): string {
    const colors = [
      '#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#ec4899',
      '#06b6d4', '#ef4444', '#84cc16', '#f97316', '#6366f1',
    ];
    return colors[Math.floor(Math.random() * colors.length)] ?? '#6366f1';
  }

  // 生成摘要
  private generateExcerpt(content: string, maxLength = 200): string {
    // 移除 Markdown 语法
    const plainText = content
      .replace(/#{1,6}\s/g, '')
      .replace(/\*\*/g, '')
      .replace(/\*/g, '')
      .replace(/`[^`]+`/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
      .replace(/\n+/g, ' ')
      .trim();

    if (plainText.length <= maxLength) return plainText;
    return plainText.slice(0, maxLength).trim() + '...';
  }

  // 渲染 Markdown 为 HTML
  private renderMarkdown(content: string): string {
    const html = marked.parse(content, { async: false }) as string;
    return sanitizeHtml(html);
  }

  // 获取热门标签
  async getPopularTags(limit = 20): Promise<Array<Tag & { count: number }>> {
    return this.repos.tags.getPopular(limit);
  }

  // 获取所有标签
  async getAllTags(): Promise<Tag[]> {
    return this.repos.tags.list();
  }
}

export function createArticleService(env: CloudflareBindings): ArticleService {
  return new ArticleService(env);
}