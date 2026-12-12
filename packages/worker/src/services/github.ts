import { Octokit } from 'octokit';
import type { CloudflareBindings, GitHubUser, GitHubFile, GitHubDiscussion, GitHubDiscussionComment, GitHubDiscussionSummary, Article, Comment, Tag } from '../types';
import { createRepositories, Repositories } from '../db/repositories';
import { utf8ToBase64, base64ToUtf8 } from '../utils/base64';

export class GitHubService {
  private octokit: Octokit;
  private repos: Repositories;
  private env: CloudflareBindings;

  /**
   * @param env Cloudflare 绑定
   * @param tokenOverride 可选的 GitHub 访问令牌（例如某个用户 OAuth 授权得到的 token）
   */
  constructor(env: CloudflareBindings, tokenOverride?: string) {
    this.env = env;
    this.repos = createRepositories(env.DB);
    this.octokit = new Octokit({ auth: tokenOverride || env.GITHUB_TOKEN });
  }

  // ==================== 仓库操作 ====================
  async getRepo() {
    const { data } = await this.octokit.rest.repos.get({
      owner: this.env.GITHUB_REPO_OWNER,
      repo: this.env.GITHUB_REPO_NAME,
    });
    return data;
  }

  async getFile(path: string): Promise<GitHubFile | null> {
    try {
      const { data } = await this.octokit.rest.repos.getContent({
        owner: this.env.GITHUB_REPO_OWNER,
        repo: this.env.GITHUB_REPO_NAME,
        path,
      });
      return data as GitHubFile;
    } catch (error: unknown) {
      if (error && typeof error === 'object' && 'status' in error && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  async createOrUpdateFile(
    path: string,
    content: string,
    message: string,
    sha?: string
  ): Promise<{ sha: string; html_url: string }> {
    const { data } = await this.octokit.rest.repos.createOrUpdateFileContents({
      owner: this.env.GITHUB_REPO_OWNER,
      repo: this.env.GITHUB_REPO_NAME,
      path,
      message,
      content: utf8ToBase64(content),
      sha,
    });
    return { sha: data.content?.sha ?? '', html_url: data.content?.html_url ?? '' };
  }

  async deleteFile(path: string, message: string, sha: string): Promise<void> {
    await this.octokit.rest.repos.deleteFile({
      owner: this.env.GITHUB_REPO_OWNER,
      repo: this.env.GITHUB_REPO_NAME,
      path,
      message,
      sha,
    });
  }

  // 从 GitHub 删除文章文件
  async deleteArticleFromGitHub(article: Article): Promise<void> {
    if (!article.github_file_path || !article.github_sha) return;
    await this.deleteFile(article.github_file_path, `Delete article: ${article.title}`, article.github_sha);
  }

  // ==================== 文章同步 ====================
  // 将文章同步到 GitHub 仓库（Hexo Markdown 文件）
  async syncArticleToGitHub(article: Article & { tags: Tag[] }): Promise<{ sha: string; path: string }> {
    const frontMatter = this.generateHexoFrontMatter(article);
    const markdownContent = `${frontMatter}\n\n${article.content}`;
    const path = article.github_file_path || this.buildHexoPath(article);

    const message = article.github_sha ? `Update article: ${article.title}` : `Add article: ${article.title}`;
    const result = await this.createOrUpdateFile(path, markdownContent, message, article.github_sha || undefined);

    // 更新数据库中的 GitHub 信息
    await this.repos.articles.update(article.id, {
      github_file_path: path,
      github_sha: result.sha,
    });

    return { sha: result.sha, path };
  }

  // 构造 Hexo 文章路径 source/_posts/YYYY-MM-DD-slug.md
  private buildHexoPath(article: Article): string {
    const ts = article.published_at || article.created_at;
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    // 中文 slug 对文件名不友好，这里用 slug（要求 slug 为 ASCII）
    return `source/_posts/${y}-${m}-${day}-${article.slug}.md`;
  }

  // 生成 Hexo Front Matter
  private generateHexoFrontMatter(article: Article & { tags: Tag[] }): string {
    const ts = article.published_at || article.created_at;
    const dateStr = new Date(ts).toISOString().slice(0, 10);
    // Hexo 默认分类（标签既当 tag 也作为 categories）
    const categories = ['tech'];
    const tags = article.tags.map(t => `"${t.name.replace(/"/g, '\\"')}"`);

    const lines = [
      '---',
      'layout: post',
      `title: "${article.title.replace(/"/g, '\\"')}"`,
      `date: ${dateStr}`,
      `categories: [${categories.join(', ')}]`,
      `tags: [${tags.join(', ')}]`,
    ];
    if (article.cover_image) lines.push(`cover: "${article.cover_image}"`);
    if (article.excerpt) lines.push(`excerpt: "${article.excerpt.replace(/"/g, '\\"')}"`);
    // 记录 xf-login 文章 ID，方便回调
    lines.push(`xf_login_id: "${article.id}"`);
    lines.push('---');
    return lines.join('\n');
  }

  // 解析 Hexo Front Matter
  parseFrontMatter(content: string): { data: Record<string, unknown>; body: string } {
    const match = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (!match) return { data: {}, body: content };

    const frontMatter = match[1] ?? '';
    const body = match[2] ?? '';
    const data: Record<string, unknown> = {};

    frontMatter.split('\n').forEach(line => {
      const colonIndex = line.indexOf(':');
      if (colonIndex > 0) {
        const key = line.slice(0, colonIndex).trim();
        const raw = line.slice(colonIndex + 1).trim();
        let value: unknown = raw;
        if (raw.startsWith('"') && raw.endsWith('"')) {
          value = raw.slice(1, -1);
        } else if (raw.startsWith('[') && raw.endsWith(']')) {
          try {
            value = JSON.parse(raw);
          } catch {
            value = raw.slice(1, -1).split(',').map(v => v.trim().replace(/"/g, '')).filter(Boolean);
          }
        } else if (raw === 'true' || raw === 'false') {
          value = raw === 'true';
        } else if (raw !== '' && !isNaN(Number(raw))) {
          value = Number(raw);
        }
        data[key] = value;
      }
    });

    return { data, body };
  }

  // 从 GitHub 拉取所有 Hexo 文章导入到 D1（一次性导入）
  async importExistingHexoPosts(authorId: string): Promise<{ imported: number; skipped: number; errors: string[] }> {
    const { data: tree } = await this.octokit.rest.git.getTree({
      owner: this.env.GITHUB_REPO_OWNER,
      repo: this.env.GITHUB_REPO_NAME,
      tree_sha: 'main',
      recursive: '1',
    });

    const postFiles = tree.tree.filter(item =>
      item.type === 'blob' && item.path?.startsWith('source/_posts/') && item.path.endsWith('.md')
    );

    let imported = 0, skipped = 0;
    const errors: string[] = [];

    for (const file of postFiles) {
      try {
        const fileData = await this.getFile(file.path!);
        if (!fileData?.content) { skipped++; continue; }
        const markdown = base64ToUtf8(fileData.content);
        const { data: fm, body } = this.parseFrontMatter(markdown);

        // 从文件名提取 slug: YYYY-MM-DD-slug.md
        const filename = file.path!.split('/').pop()!;
        const slugFromName = filename.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.md$/, '');
        const slug = (fm['slug'] as string) || slugFromName;

        // 如果已存在（按 slug），跳过
        const existing = await this.repos.articles.findBySlug(slug);
        if (existing) { skipped++; continue; }

        const title = (fm['title'] as string) || slug;
        const excerpt = (fm['excerpt'] as string) || null;
        const coverImage = (fm['cover'] as string) || null;
        const dateStr = (fm['date'] as string) || '';
        const publishedAt = dateStr ? new Date(dateStr).getTime() : Date.now();

        const article = await this.repos.articles.create({
          slug,
          title,
          excerpt,
          content: body.trim(),
          content_html: null,
          cover_image: coverImage,
          status: 'published',
          visibility: 'public',
          password_hash: null,
          author_id: authorId,
          github_file_path: file.path!,
          github_sha: fileData.sha,
          published_at: publishedAt,
        });

        // 处理标签
        const tags = (fm['tags'] as string[]) || [];
        if (Array.isArray(tags) && tags.length) {
          const tagIds: string[] = [];
          for (const name of tags) {
            let tag = await this.repos.tags.findByName(name);
            if (!tag) {
              const tagSlug = name.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-') || `tag-${Math.random().toString(36).slice(2, 8)}`;
              tag = await this.repos.tags.create({
                name,
                slug: tagSlug,
                color: '#6366f1',
                description: null,
              });
            }
            tagIds.push(tag.id);
          }
          await this.repos.articles.setTags(article.id, tagIds);
        }

        imported++;
      } catch (err) {
        errors.push(`${file.path}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return { imported, skipped, errors };
  }

  // ==================== GitHub Discussions 评论同步 ====================
  // 获取文章对应的 Discussion
  async getDiscussionForArticle(article: Article): Promise<GitHubDiscussion | null> {
    // 通过标题或 slug 查找 Discussion
    // 这里使用 GraphQL 查询
    const query = `
      query($owner: String!, $repo: String!, $search: String!) {
        repository(owner: $owner, name: $repo) {
          discussions(first: 10, categoryId: "${this.getDiscussionCategoryId()}", search: $search) {
            nodes {
              id
              number
              title
              body
              bodyHTML
              category { id name emoji }
              author { id login email avatarUrl url ... on User { name } }
              createdAt
              updatedAt
              url
              comments(first: 100) {
                totalCount
                nodes {
                  id
                  body
                  bodyHTML
                  author { id login email avatarUrl url ... on User { name } }
                  createdAt
                  updatedAt
                  url
                  reactions { totalCount }
                  replyTo { id }
                }
              }
            }
          }
        }
      }
    `;

    const searchTerm = `in:title ${article.slug} OR in:title "${article.title}"`;
    const data = await this.octokit.graphql<{ repository: { discussions: { nodes: GitHubDiscussion[] } } }>(query, {
      owner: this.env.GITHUB_REPO_OWNER,
      repo: this.env.GITHUB_REPO_NAME,
      search: searchTerm,
    });

    const discussions = data.repository.discussions.nodes;
    return discussions.find(d => d.title.includes(article.slug) || d.title === article.title) || null;
  }

  // 为文章创建 Discussion
  async createDiscussionForArticle(article: Article): Promise<GitHubDiscussion> {
    const mutation = `
      mutation($owner: String!, $repo: String!, $title: String!, $body: String!, $categoryId: ID!) {
        createDiscussion(input: { repositoryId: $repo, title: $title, body: $body, categoryId: $categoryId }) {
          discussion {
            id
            number
            title
            body
            bodyHTML
            category { id name emoji }
            author { id login email avatarUrl url ... on User { name } }
            createdAt
            updatedAt
            url
            comments { totalCount nodes { id body bodyHTML author { id login email avatarUrl url ... on User { name } } createdAt updatedAt url reactions { totalCount } replyTo { id } } }
          }
        }
      }
    `;

    const body = `## ${article.title}\n\n${article.excerpt || ''}\n\n---\n\n${article.content}\n\n---\n\n*此评论区同步自博客文章 [${article.title}](${this.env.FRONTEND_URL}/article/${article.slug})*`;

    const data = await this.octokit.graphql<{ createDiscussion: { discussion: GitHubDiscussion } }>(mutation, {
      owner: this.env.GITHUB_REPO_OWNER,
      repo: this.env.GITHUB_REPO_NAME,
      title: `[博客] ${article.title}`,
      body,
      categoryId: this.getDiscussionCategoryId(),
    });

    return data.createDiscussion.discussion;
  }

  // 同步评论到本地数据库
  async syncCommentsFromDiscussion(article: Article, discussion: GitHubDiscussion): Promise<void> {
    // 获取现有评论
    const existingComments = await this.repos.comments.findByGithubDiscussionId(discussion.id);
    const existingCommentMap = new Map(existingComments.map(c => [c.github_comment_id, c]));

    // 处理所有评论（包括回复）
    const allComments = this.flattenComments(discussion.comments.nodes);

    for (const ghComment of allComments) {
      const existing = existingCommentMap.get(ghComment.id);
      const parentComment = ghComment.replyTo ? await this.repos.comments.findByGithubCommentId(ghComment.replyTo.id) : null;

      const commentData = {
        github_discussion_id: discussion.id,
        github_comment_id: ghComment.id,
        article_id: article.id,
        author_id: null, // GitHub 用户通常没有本地账号
        author_name: ghComment.author.name || ghComment.author.login,
        author_avatar: ghComment.author.avatarUrl,
        author_url: ghComment.author.url,
        content: ghComment.body,
        content_html: ghComment.bodyHTML,
        parent_id: parentComment?.id || null,
        is_from_github: 1,
        github_reaction_count: ghComment.reactions.totalCount,
      };

      if (existing) {
        await this.repos.comments.update(existing.id, {
          content: commentData.content,
          content_html: commentData.content_html,
          github_reaction_count: commentData.github_reaction_count,
        });
      } else {
        await this.repos.comments.create(commentData);
      }
    }
  }

  // 扁平化评论树
  private flattenComments(comments: GitHubDiscussionComment[]): GitHubDiscussionComment[] {
    const result: GitHubDiscussionComment[] = [];
    const process = (comment: GitHubDiscussionComment) => {
      result.push(comment);
      // 注意：GitHub GraphQL 返回的 comments.nodes 通常已经是扁平的
      // 但如果有回复，需要递归处理
    };
    comments.forEach(process);
    return result;
  }

  // 从本地发布评论到 GitHub Discussion
  async postCommentToDiscussion(discussionId: string, body: string): Promise<GitHubDiscussionComment> {
    const mutation = `
      mutation($discussionId: ID!, $body: String!) {
        addDiscussionComment(input: { discussionId: $discussionId, body: $body }) {
          comment {
            id
            body
            bodyHTML
            author { id login email avatarUrl url ... on User { name } }
            createdAt
            updatedAt
            url
            reactions { totalCount }
          }
        }
      }
    `;

    const data = await this.octokit.graphql<{ addDiscussionComment: { comment: GitHubDiscussionComment } }>(mutation, {
      discussionId,
      body,
    });

    return data.addDiscussionComment.comment;
  }

  // 回复评论
  async replyToComment(commentId: string, body: string): Promise<GitHubDiscussionComment> {
    const mutation = `
      mutation($commentId: ID!, $body: String!) {
        addDiscussionComment(input: { commentId: $commentId, body: $body }) {
          comment {
            id
            body
            bodyHTML
            author { id login email avatarUrl url ... on User { name } }
            createdAt
            updatedAt
            url
            reactions { totalCount }
          }
        }
      }
    `;

    const data = await this.octokit.graphql<{ addDiscussionComment: { comment: GitHubDiscussionComment } }>(mutation, {
      commentId,
      body,
    });

    return data.addDiscussionComment.comment;
  }

  // 删除评论
  async deleteComment(commentId: string): Promise<void> {
    const mutation = `
      mutation($commentId: ID!) {
        deleteDiscussionComment(input: { commentId: $commentId }) {
          clientMutationId
        }
      }
    `;

    await this.octokit.graphql(mutation, { commentId });
  }

  // ==================== 评论管理（使用当前用户 OAuth 令牌） ====================

  /** 获取当前令牌对应的 GitHub 用户与可见仓库 */
  async getViewerInfo(): Promise<{ login: string; name: string | null; avatarUrl: string; scopes: string[] }> {
    const { data, headers } = await this.octokit.rest.users.getAuthenticated();
    const scopeHeader = (headers as Record<string, string>)['x-oauth-scopes'] || '';
    return {
      login: data.login,
      name: data.name,
      avatarUrl: data.avatar_url,
      scopes: scopeHeader ? scopeHeader.split(',').map(s => s.trim()).filter(Boolean) : [],
    };
  }

  /** 列出仓库中的 Discussion（giscus 评论区） */
  async listDiscussions(opts: { first?: number; after?: string | null; search?: string } = {}) {
    const first = Math.min(Math.max(opts.first ?? 30, 1), 100);
    const categoryId = this.env.GITHUB_DISCUSSION_CATEGORY_ID;
    const hasCategory = !!categoryId && categoryId.startsWith('DIC_');

    const query = `
      query($owner: String!, $repo: String!, $first: Int!, $after: String, $categoryId: ID) {
        repository(owner: $owner, name: $repo) {
          discussions(first: $first, after: $after, categoryId: $categoryId, orderBy: { field: UPDATED_AT, direction: DESC }) {
            totalCount
            pageInfo { hasNextPage endCursor }
            nodes {
              id
              number
              title
              url
              createdAt
              updatedAt
              closed
              category { id name emoji }
              author { login avatarUrl url ... on User { name } }
              comments { totalCount }
            }
          }
        }
      }
    `;

    const data = await this.octokit.graphql<{
      repository: {
        discussions: {
          totalCount: number;
          pageInfo: { hasNextPage: boolean; endCursor: string | null };
          nodes: GitHubDiscussionSummary[];
        };
      };
    }>(query, {
      owner: this.env.GITHUB_REPO_OWNER,
      repo: this.env.GITHUB_REPO_NAME,
      first,
      after: opts.after ?? null,
      categoryId: hasCategory ? categoryId : null,
    });

    let nodes = data.repository.discussions.nodes;
    if (opts.search) {
      const kw = opts.search.toLowerCase();
      nodes = nodes.filter(n => n.title.toLowerCase().includes(kw));
    }

    return {
      total: data.repository.discussions.totalCount,
      pageInfo: data.repository.discussions.pageInfo,
      items: nodes,
    };
  }

  /** 获取某个 Discussion 下的全部评论（已展开回复） */
  async getDiscussionComments(discussionId: string) {
    const query = `
      query($id: ID!) {
        node(id: $id) {
          ... on Discussion {
            id
            number
            title
            url
            createdAt
            updatedAt
            closed
            category { id name emoji }
            author { login avatarUrl url ... on User { name } }
            comments(first: 100) {
              totalCount
              nodes {
                id
                body
                bodyHTML
                createdAt
                updatedAt
                url
                isMinimized
                author { login avatarUrl url ... on User { name } }
                reactions { totalCount }
                replyTo { id }
                replies(first: 100) {
                  totalCount
                  nodes {
                    id
                    body
                    bodyHTML
                    createdAt
                    updatedAt
                    url
                    isMinimized
                    author { login avatarUrl url ... on User { name } }
                    reactions { totalCount }
                    replyTo { id }
                  }
                }
              }
            }
          }
        }
      }
    `;

    const data = await this.octokit.graphql<{
      node: (GitHubDiscussionSummary & {
        comments: { totalCount: number; nodes: Array<GitHubDiscussionComment & { replies?: { totalCount: number; nodes: GitHubDiscussionComment[] } }> };
      }) | null;
    }>(query, { id: discussionId });

    if (!data.node) return null;

    const flat: GitHubDiscussionComment[] = [];
    for (const top of data.node.comments.nodes) {
      flat.push({ ...top, replies: undefined } as GitHubDiscussionComment);
      for (const child of top.replies?.nodes ?? []) {
        flat.push(child);
      }
    }

    return { discussion: data.node, comments: flat, totalCount: data.node.comments.totalCount };
  }

  // ==================== OAuth ====================
  async getGitHubUser(accessToken: string): Promise<GitHubUser> {
    const octokit = new Octokit({ auth: accessToken });
    const { data } = await octokit.rest.users.getAuthenticated();
    return data as GitHubUser;
  }
  async getGitHubUserEmails(accessToken: string): Promise<Array<{ email: string; primary: boolean; verified: boolean }>> {
    const octokit = new Octokit({ auth: accessToken });
    const { data } = await octokit.rest.users.listEmailsForAuthenticated();
    return data;
  }

  // ==================== 工具方法 ====================
  private getDiscussionCategoryId(): string {
    // 这个 ID 需要在 GitHub 仓库设置中获取
    // 可以通过 GraphQL 查询获取
    return this.env.GITHUB_DISCUSSION_CATEGORY_ID || 'DIC_kwDOxxxx'; // 占位符
  }

  // 定时任务：同步所有已发布文章的评论
  /** 获取仓库的 Discussion 分类列表 */
  async getDiscussionCategories() {
    const query = `
      query($owner: String!, $repo: String!) {
        repository(owner: $owner, name: $repo) {
          discussionCategories(first: 20) {
            nodes {
              id
              name
              emoji
              isAnswerable
            }
          }
        }
      }
    `;
    const data = await this.octokit.graphql<{
      repository: {
        discussionCategories: {
          nodes: Array<{ id: string; name: string; emoji: string; isAnswerable: boolean }>;
        };
      };
    }>(query, {
      owner: this.env.GITHUB_REPO_OWNER,
      repo: this.env.GITHUB_REPO_NAME,
    });
    return data.repository.discussionCategories.nodes;
  }

  async syncAllPublishedArticlesComments(): Promise<void> {
    const articles = await this.repos.articles.list({ status: 'published', pageSize: 100 });

    for (const article of articles.items) {
      try {
        const discussion = await this.getDiscussionForArticle(article);
        if (discussion) {
          await this.syncCommentsFromDiscussion(article, discussion);
        }
      } catch (error) {
        console.error(`Failed to sync comments for article ${article.id}:`, error);
      }
    }
  }
}

export function createGitHubService(env: CloudflareBindings, tokenOverride?: string): GitHubService {
  return new GitHubService(env, tokenOverride);
}