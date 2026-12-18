'use client';

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/components/AuthProvider';
import { api } from '@/lib/api';
import type { Article } from '@/types';
import { FileText, MessageSquare, Users, Plus, Eye, Edit2, Loader2, Calendar } from 'lucide-react';

const BLOG_URL = import.meta.env.PUBLIC_BLOG_URL || 'https://xfchannel.top';
const BLOG_CATEGORY = import.meta.env.PUBLIC_BLOG_CATEGORY || 'tech';

function formatDate(timestamp: number | null | undefined): string {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<{ users: { total: number }; articles: { total: number; published: number; drafts: number }; comments: { total: number } } | null>(null);
  const [recentArticles, setRecentArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      user?.role === 'admin' ? api.get('/admin/stats') : Promise.resolve(null),
      api.get<{ items?: Article[] }>('/articles?page=1&pageSize=5&sortBy=created_at&sortOrder=desc'),
    ]).then(([statsRes, articlesRes]) => {
      if (statsRes?.success) setStats(statsRes.data as typeof stats);
      if (articlesRes.success && articlesRes.data) setRecentArticles((articlesRes.data as unknown as Article[]) || []);
    }).finally(() => setLoading(false));
  }, [user]);

  if (loading) return <div className="p-8 text-center"><Loader2 className="w-8 h-8 animate-spin mx-auto text-brand-500" /></div>;

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto">
      <div className="mb-6 sm:mb-8">
        <h1 className="text-xl sm:text-2xl font-bold">欢迎回来，{user?.displayName || user?.username}</h1>
        <p className="text-gray-600 dark:text-gray-400 mt-1 text-sm">这是你的博客仪表盘</p>
      </div>

      {stats && (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div className="bg-white dark:bg-gray-900 rounded-xl p-4 sm:p-5 border border-gray-200 dark:border-gray-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/30 flex items-center justify-center text-blue-600 dark:text-blue-400"><FileText className="w-5 h-5" /></div>
              <div><div className="text-xl sm:text-2xl font-bold">{stats.articles.total}</div><div className="text-xs text-gray-500">总文章（{stats.articles.published} 已发布 / {stats.articles.drafts} 草稿）</div></div>
            </div>
          </div>
          <div className="bg-white dark:bg-gray-900 rounded-xl p-4 sm:p-5 border border-gray-200 dark:border-gray-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-green-50 dark:bg-green-950/30 flex items-center justify-center text-green-600 dark:text-green-400"><MessageSquare className="w-5 h-5" /></div>
              <div><div className="text-xl sm:text-2xl font-bold">{stats.comments.total}</div><div className="text-xs text-gray-500">评论总数</div></div>
            </div>
          </div>
          <div className="bg-white dark:bg-gray-900 rounded-xl p-4 sm:p-5 border border-gray-200 dark:border-gray-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-purple-50 dark:bg-purple-950/30 flex items-center justify-center text-purple-600 dark:text-purple-400"><Users className="w-5 h-5" /></div>
              <div><div className="text-xl sm:text-2xl font-bold">{stats.users.total}</div><div className="text-xs text-gray-500">注册用户</div></div>
            </div>
          </div>
        </div>
      )}

      <div className="mb-6 sm:mb-8 flex flex-col sm:flex-row gap-3">
        <Link to="/articles/new" className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-medium"><Plus className="w-4 h-4" /> 写新文章</Link>
        <Link to="/articles" className="inline-flex items-center justify-center gap-2 px-4 py-2 border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 rounded-lg text-sm font-medium"><FileText className="w-4 h-4" /> 管理文章</Link>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
        <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-semibold text-base sm:text-lg">最近文章</h2>
          <Link to="/articles" className="text-sm text-brand-600 hover:underline whitespace-nowrap">查看全部</Link>
        </div>
        {recentArticles.length === 0 ? (
          <div className="p-6 sm:p-8 text-center text-gray-500">还没有文章，<Link to="/articles/new" className="text-brand-600 hover:underline">开始写第一篇</Link></div>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-gray-800">
            {recentArticles.map(article => (
              <div key={article.id} className="px-4 sm:px-5 py-3 sm:py-4 flex items-center gap-3 sm:gap-4 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm sm:text-base truncate">{article.title}</div>
                  <div className="text-xs text-gray-500 mt-1 flex items-center gap-2 sm:gap-3 flex-wrap">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs ${
                      article.status === 'published' ? 'bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                    }`}>{article.status === 'published' ? '已发布' : '草稿'}</span>
                    <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{article.status === 'published' && article.published_at ? formatDate(article.published_at) : formatDate(article.created_at)}</span>
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  {article.status === 'published' && (
                    <a
                      href={`${BLOG_URL}/${article.category || BLOG_CATEGORY}/${encodeURIComponent(article.github_file_path?.split('/').pop()?.replace(/\.md$/, '') || article.slug)}/`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-gray-500"
                      title="查看"
                    >
                      <Eye className="w-4 h-4" />
                    </a>
                  )}
                  <Link to={`/articles/${article.id}/edit`} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-gray-500" title="编辑"><Edit2 className="w-4 h-4" /></Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}