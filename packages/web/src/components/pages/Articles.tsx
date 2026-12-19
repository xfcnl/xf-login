'use client';

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import type { Article } from '@/types';
import { useAuthStore } from '@/stores/auth';
import { useShallow } from 'zustand/react/shallow';
import { Plus, Search, Trash2, Edit2, Eye, Loader2, Calendar } from 'lucide-react';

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

export function ArticlesPage() {
  const { user } = useAuthStore(useShallow((state) => ({ user: state.user })));
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const load = async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), pageSize: '20', sortBy: 'created_at', sortOrder: 'desc' });
    if (search) params.append('search', search);
    if (status) params.append('status', status);
    try {
      const res = await api.get(`/articles?${params.toString()}`);
      if (res.success) { setArticles((res.data as Article[]) || []); setTotalPages(res.meta?.pagination?.totalPages || 1); }
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [page, status]);

  const onSearch = () => { setPage(1); load(); };
  const onDelete = async (id: string, title: string) => {
    if (!confirm(`确定删除文章《${title}》吗？这将同时删除 GitHub 仓库中的文件。`)) return;
    try { await api.delete(`/articles/${id}`); load(); } catch (err) { alert(err instanceof Error ? err.message : '删除失败'); }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 sm:mb-6">
        <h1 className="text-xl sm:text-2xl font-bold">文章管理</h1>
        <Link to="/articles/new" className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-medium whitespace-nowrap"><Plus className="w-4 h-4" /> 写文章</Link>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-3 sm:p-4 mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1 flex gap-2">
          <input type="text" placeholder="搜索标题或内容…" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === 'Enter' && onSearch()} className="flex-1 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm" />
          <button onClick={onSearch} className="px-4 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-sm whitespace-nowrap"><Search className="w-4 h-4" /></button>
        </div>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }} className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm w-full sm:w-auto">
          <option value="">全部状态</option>
          <option value="published">已发布</option>
          <option value="draft">草稿</option>
          <option value="archived">已归档</option>
        </select>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 table-responsive">
        {loading ? <div className="p-12 text-center text-gray-500">加载中…</div> : articles.length === 0 ? <div className="p-12 text-center text-gray-500">没有找到文章</div> : (
          <table className="w-full min-w-[700px]">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-800">
                <th className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider hidden sm:table-cell">文章</th>
                <th className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider hidden md:table-cell">状态</th>
                <th className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider hidden lg:table-cell">分类/标签</th>
                <th className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider hidden sm:table-cell">时间</th>
                <th className="px-3 sm:px-4 py-3 text-right text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
              {articles.map(article => (
                <tr key={article.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <td className="px-3 sm:px-4 py-3">
                    <div className="font-medium text-sm truncate max-w-[300px] sm:max-w-none">{article.title}</div>
                    {article.excerpt && <p className="text-xs text-gray-500 mt-1 line-clamp-1 sm:line-clamp-2">{article.excerpt}</p>}
                  </td>
                  <td className="px-3 sm:px-4 py-3 hidden md:table-cell">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                      article.status === 'published' ? 'bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400' :
                      article.status === 'draft' ? 'bg-yellow-50 dark:bg-yellow-950/30 text-yellow-700 dark:text-yellow-400' :
                      'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                    }`}>{article.status === 'published' ? '已发布' : article.status === 'draft' ? '草稿' : '已归档'}</span>
                    {article.visibility !== 'public' && <span className="ml-1 text-xs text-gray-500">{article.visibility === 'private' ? '私密' : '密码保护'}</span>}
                    {article.github_sha && <span className="ml-1 text-xs text-gray-400">已同步</span>}
                  </td>
                  <td className="px-3 sm:px-4 py-3 hidden lg:table-cell text-sm text-gray-600 dark:text-gray-400">
                    <div>{article.category || BLOG_CATEGORY}</div>
                    {article.tags && article.tags.length > 0 && (
                      <div className="flex gap-1 mt-1 flex-wrap">{article.tags.slice(0, 3).map(tag => <span key={tag.id} className="px-1.5 py-0.5 rounded text-xs" style={{ backgroundColor: `${tag.color}20`, color: tag.color }}>{tag.name}</span>)}</div>
                    )}
                  </td>
                  <td className="px-3 sm:px-4 py-3 hidden sm:table-cell text-xs text-gray-500 whitespace-nowrap">
                    {article.status === 'published' && article.published_at
                      ? formatDate(article.published_at)
                      : formatDate(article.created_at)}
                  </td>
                  <td className="px-3 sm:px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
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
                      {user && (user.id === article.author_id || user.role === 'admin') && (
                        <>
                          <Link to={`/articles/${article.id}/edit`} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg text-gray-500" title="编辑"><Edit2 className="w-4 h-4" /></Link>
                          <button onClick={() => onDelete(article.id, article.title)} className="p-2 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg text-red-500" title="删除"><Trash2 className="w-4 h-4" /></button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex justify-center gap-2">
          <button disabled={page === 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 text-sm disabled:opacity-50">上一页</button>
          <span className="px-3 py-1.5 text-sm text-gray-600">{page} / {totalPages}</span>
          <button disabled={page === totalPages} onClick={() => setPage(p => p + 1)} className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 text-sm disabled:opacity-50">下一页</button>
        </div>
      )}
    </div>
  );
}