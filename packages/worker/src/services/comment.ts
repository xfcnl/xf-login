import { marked } from 'marked';
import { sanitizeHtml } from '../utils/sanitize';
import type { CloudflareBindings, Comment, CreateCommentForm, CommentQueryParams, PaginatedResult, Article } from '../types';
import { createRepositories, Repositories, now } from '../db/repositories';
import { createGitHubService } from './github';

export class CommentService {
  private repos: Repositories;
  private github: ReturnType<typeof createGitHubService>;
  private env: CloudflareBindings;

  constructor(env: CloudflareBindings) {
    this.env = env;
    this.repos = createRepositories(env.DB);
    this.github = createGitHubService(env);
  }

  // 创建评论（本地用户）
  async createComment(authorId: string | null, data: CreateCommentForm, authorInfo?: { name: string; avatar: string; url: string }): Promise<Comment> {
    const article = await this.repos.articles.findById(data.articleId);
    if (!article) throw new Error('ARTICLE_NOT_FOUND');

    if (article.visibility === 'private') throw new Error('ARTICLE_PRIVATE');
    if (article.visibility === 'password') throw new Error('ARTICLE_PASSWORD_PROTECTED');

    // 如果是回复，检查父评论是否存在
    if (data.parentId) {
      const parent = await this.repos.comments.findById(data.parentId);
      if (!parent) throw new Error('PARENT_COMMENT_NOT_FOUND');
      if (parent.article_id !== data.articleId) throw new Error('INVALID_PARENT_COMMENT');
    }

    let authorName = '匿名用户';
    let authorAvatar = 'https://api.dicebear.com/7.x/avataaars/svg?seed=anonymous';
    let authorUrl = '';

    if (authorId) {
      const user = await this.repos.users.findById(authorId);
      if (user) {
        authorName = user.display_name || user.username;
        authorAvatar = user.avatar_url || authorAvatar;
        authorUrl = `${this.env.FRONTEND_URL}/user/${user.username}`;
      }
    } else if (authorInfo) {
      authorName = authorInfo.name;
      authorAvatar = authorInfo.avatar;
      authorUrl = authorInfo.url;
    }

    const contentHtml = this.renderMarkdown(data.content);

    const comment = await this.repos.comments.create({
      github_discussion_id: null,
      github_comment_id: null,
      article_id: data.articleId,
      author_id: authorId,
      author_name: authorName,
      author_avatar: authorAvatar,
      author_url: authorUrl,
      content: data.content,
      content_html: contentHtml,
      parent_id: data.parentId || null,
      is_from_github: 0,
      github_reaction_count: 0,
    });

    // 如果文章有 GitHub Discussion，同步发布到 GitHub
    if (article.github_file_path) {
      try {
        const discussion = await this.github.getDiscussionForArticle(article);
        if (discussion) {
          let ghComment;
          if (data.parentId) {
            const parentComment = await this.repos.comments.findById(data.parentId);
            if (parentComment?.github_comment_id) {
              ghComment = await this.github.replyToComment(parentComment.github_comment_id, data.content);
            }
          }
          if (!ghComment) {
            ghComment = await this.github.postCommentToDiscussion(discussion.id, data.content);
          }

          // 更新本地评论的 GitHub 信息
          await this.repos.comments.update(comment.id, {
            github_discussion_id: discussion.id,
            github_comment_id: ghComment.id,
            is_from_github: 1,
          });
        }
      } catch (error) {
        console.error('Failed to sync comment to GitHub:', error);
      }
    }

    return comment;
  }

  // 获取评论详情
  async getCommentById(id: string): Promise<Comment | null> {
    return this.repos.comments.findById(id);
  }

  // 更新评论（仅作者可编辑）
  async updateComment(id: string, authorId: string, content: string): Promise<Comment | null> {
    const comment = await this.repos.comments.findById(id);
    if (!comment) return null;

    if (comment.author_id !== authorId) throw new Error('FORBIDDEN');
    if (comment.is_from_github) throw new Error('CANNOT_EDIT_GITHUB_COMMENT');

    const contentHtml = this.renderMarkdown(content);
    return this.repos.comments.update(id, { content, content_html: contentHtml });
  }

  // 删除评论
  async deleteComment(id: string, authorId: string, isAdmin = false): Promise<boolean> {
    const comment = await this.repos.comments.findById(id);
    if (!comment) return false;

    if (!isAdmin && comment.author_id !== authorId) throw new Error('FORBIDDEN');

    // 如果是 GitHub 评论，尝试在 GitHub 删除
    if (comment.github_comment_id) {
      try {
        await this.github.deleteComment(comment.github_comment_id);
      } catch (error) {
        console.error('Failed to delete comment from GitHub:', error);
      }
    }

    return this.repos.comments.delete(id);
  }

  // 获取文章的评论列表（分页，扁平结构）
  async getArticleComments(articleId: string, params: CommentQueryParams = {}): Promise<PaginatedResult<Comment>> {
    return this.repos.comments.list({ ...params, articleId });
  }

  // 获取文章的评论树（用于前端展示）
  async getArticleCommentTree(articleId: string): Promise<Comment[]> {
    return this.repos.comments.getThread(articleId);
  }

  // 同步 GitHub Discussion 评论到本地
  async syncGitHubComments(article: Article): Promise<void> {
    if (!article.github_file_path) return;

    const discussion = await this.github.getDiscussionForArticle(article);
    if (discussion) {
      await this.github.syncCommentsFromDiscussion(article, discussion);
    }
  }

  // 管理员获取所有评论
  async listAllComments(params: CommentQueryParams = {}): Promise<PaginatedResult<Comment>> {
    return this.repos.comments.list(params);
  }

  // 渲染 Markdown 为 HTML
  private renderMarkdown(content: string): string {
    const html = marked.parse(content, { async: false }) as string;
    return sanitizeHtml(html);
  }
}

export function createCommentService(env: CloudflareBindings): CommentService {
  return new CommentService(env);
}