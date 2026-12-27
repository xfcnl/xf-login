'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError } from '@/lib/api';
import type { DiscussionSummary, DiscussionComment, DiscussionCommentsResult, GitHubStatus } from '@/types';
import { Github, MessageSquare, Trash2, Reply, RefreshCw, Search, ExternalLink, AlertTriangle, ShieldCheck, Loader2, Send, X, ChevronLeft, ChevronRight } from 'lucide-react';

export function CommentsPage() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [showList, setShowList] = useState(false);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await api.get<GitHubStatus>('/admin/discussions/status');
      if (res.success) setStatus(res.data || null);
    } catch { /* ignore */ }
    finally { setStatusLoading(false); }
  }, []);

  useEffect(() => { loadStatus(); }, [loadStatus, params.get('github')]);

  if (statusLoading) {
    return <div className="p-8 text-center text-gray-500"><Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />检查 GitHub 授权状态…</div>;
  }

  if (!status) {
    return <div className="p-4 max-w-3xl mx-auto"><ErrorBox message="无法获取授权状态，请确认你有管理员权限。" /></div>;
  }

  if (!status.configured) {
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <ErrorBox message="后端还没配置 GitHub OAuth（GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET），评论管理暂时不可用。" />
      </div>
    );
  }

  if (!status.authorized || !status.canManage) {
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 text-center">
          <div className="w-14 h-14 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-auto mb-4">
            <Github className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold mb-2">用 GitHub 账号管理评论</h1>
          <p className="text-sm text-gray-500 mb-1">
            博客的评论区由 <strong>giscus</strong> 提供，数据存放在 GitHub Discussions。
          </p>
          <p className="text-sm text-gray-500 mb-5">
            用你的 GitHub 账号授权后，就能在这里直接查看、回复、删除评论。
          </p>

          {status.authorized && !status.canManage && (
            <div className="mb-4 p-3 rounded-lg bg-yellow-50 dark:bg-yellow-950/30 text-yellow-800 dark:text-yellow-300 text-xs text-left">
              <AlertTriangle className="w-3.5 h-3.5 inline mr-1" />
              当前授权的权限不足（scope: <code>{status.scope || '无'}</code>），需要重新授权以获得仓库权限。
            </div>
          )}

          {params.get('error') === 'github_already_linked' && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs text-left">
              这个 GitHub 账号已经绑定了其他用户，换一个吧。
            </div>
          )}
          {params.get('error') === 'oauth_failed' && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs text-left">
              授权失败，请重试。
            </div>
          )}

          <a
            href={status.authorizeUrl}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gray-900 hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 dark:text-gray-900 text-white text-sm font-medium"
          >
            <Github className="w-4 h-4" />
            {status.authorized ? '重新授权 GitHub' : '授权 GitHub 管理评论'}
          </a>

          <p className="text-xs text-gray-400 mt-4">
            仓库：<code>{status.repo}</code> · 申请权限：<code>public_repo</code>
          </p>
        </div>
      </div>
    );
  }

  return <Manager status={status} showList={showList} setShowList={setShowList} />;
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-sm">
      <AlertTriangle className="w-4 h-4 inline mr-1" />{message}
    </div>
  );
}

function Manager({ status, showList, setShowList }: { status: GitHubStatus; showList: boolean; setShowList: (v: boolean) => void }) {
  const [discussions, setDiscussions] = useState<DiscussionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<DiscussionSummary | null>(null);
  const [detail, setDetail] = useState<DiscussionCommentsResult | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<DiscussionComment | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [tokenInvalid, setTokenInvalid] = useState(false);

  const markTokenInvalid = (e: unknown) => {
    if (e instanceof ApiError && e.code === 'GITHUB_TOKEN_INVALID') setTokenInvalid(true);
  };

  if (tokenInvalid) {
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 text-center">
          <div className="w-14 h-14 rounded-full bg-yellow-100 dark:bg-yellow-950/40 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-7 h-7 text-yellow-600 dark:text-yellow-400" />
          </div>
          <h1 className="text-xl font-bold mb-2">GitHub 授权已失效</h1>
          <p className="text-sm text-gray-500 mb-5">
            之前保存的 GitHub 令牌已经无效（可能在 GitHub 上撤销过授权），需要重新授权后才能管理评论。
          </p>
          <a
            href={status.authorizeUrl}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gray-900 hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 dark:text-gray-900 text-white text-sm font-medium"
          >
            <Github className="w-4 h-4" />
            重新授权 GitHub
          </a>
        </div>
      </div>
    );
  }

  const loadDiscussions = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const q = search ? `?search=${encodeURIComponent(search)}` : '';
      const res = await api.get<DiscussionSummary[]>(`/admin/discussions${q}`);
      if (res.success) setDiscussions(res.data || []);
      else setError(res.error?.message || '加载失败');
    } catch (e) {
      markTokenInvalid(e);
      setError(e instanceof Error ? e.message : '加载失败');
    }
    finally { setLoading(false); }
  }, [search]);

  useEffect(() => { loadDiscussions(); }, []);

  const openDiscussion = async (d: DiscussionSummary) => {
    setSelected(d); setDetail(null); setDetailLoading(true); setError(null); setReplyTo(null); setReplyText('');
    try {
      const res = await api.get<DiscussionCommentsResult>(`/admin/discussions/${encodeURIComponent(d.id)}/comments`);
      if (res.success) setDetail(res.data || null);
      else setError(res.error?.message || '加载评论失败');
    } catch (e) {
      markTokenInvalid(e);
      setError(e instanceof Error ? e.message : '加载评论失败');
    }
    finally { setDetailLoading(false); }
  };

  const reloadDetail = async () => {
    if (selected) await openDiscussion(selected);
    loadDiscussions();
  };

  const sendReply = async () => {
    if (!replyText.trim() || !detail) return;
    setSending(true); setError(null);
    try {
      if (replyTo) {
        await api.post(`/admin/discussions/comments/${encodeURIComponent(replyTo.id)}/reply`, { body: replyText.trim() });
      } else {
        await api.post(`/admin/discussions/${encodeURIComponent(detail.discussion.id)}/comment`, { body: replyText.trim() });
      }
      setReplyText(''); setReplyTo(null);
      await reloadDetail();
    } catch (e) {
      markTokenInvalid(e);
      setError(e instanceof Error ? e.message : '发送失败');
    }
    finally { setSending(false); }
  };

  const removeComment = async (c: DiscussionComment) => {
    if (!confirm(`确定删除这条评论吗？\n\n${stripHtml(c.bodyHTML || c.body).slice(0, 80)}`)) return;
    setError(null);
    try {
      await api.delete(`/admin/discussions/comments/${encodeURIComponent(c.id)}`);
      await reloadDetail();
    } catch (e) {
      markTokenInvalid(e);
      setError(e instanceof Error ? e.message : '删除失败');
    }
  };

  const roots = useMemo(() => {
    const list = detail?.comments || [];
    return list.filter(c => !c.replyTo).map(top => ({
      top,
      children: list.filter(c => c.replyTo?.id === top.id),
    }));
  }, [detail]);

  return (
    <div className="p-4 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold">评论管理</h1>
          {/* 移动端切换列表按钮 */}
          <button
            onClick={() => setShowList(!showList)}
            className="lg:hidden p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
            aria-label={showList ? '隐藏列表' : '显示列表'}
            aria-expanded={showList}
          >
            {showList ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
          </button>
        </div>
        <div className="flex items-center gap-2 text-xs text-gray-500 flex-wrap">
          <ShieldCheck className="w-3.5 h-3.5 text-green-600" />
          已授权为 <strong className="text-gray-700 dark:text-gray-300">@{status.login}</strong>
          <span className="text-gray-300">|</span>
          <code>{status.repo}</code>
        </div>
      </div>
      <p className="text-sm text-gray-500 mb-4">评论区由 giscus 提供，数据直接来自 GitHub Discussions，这里的改动会立刻同步到博客。</p>

      {error && <div className="mb-4"><ErrorBox message={error} /></div>}

      {/* 移动端：列表覆盖层 */}
      {showList && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/50" onClick={() => setShowList(false)} aria-hidden="true" />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 items-start relative">
        {/* 左侧：Discussion 列表 */}
        <aside
          className={`bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 z-50 lg:static lg:rounded-xl lg:border lg:overflow-hidden ${
            showList
              ? 'fixed inset-y-0 left-0 flex flex-col overflow-hidden shadow-xl animate-slide-in-left'
              : 'hidden lg:block'
          }`}
          style={{ width: '320px', maxWidth: '100vw' }}
        >
          <div className="p-3 border-b border-gray-200 dark:border-gray-800 flex gap-2 shrink-0">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && loadDiscussions()}
                placeholder="搜索文章标题…"
                className="w-full pl-8 pr-2 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800"
              />
            </div>
            <button onClick={loadDiscussions} className="px-2 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700" title="刷新">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800 lg:max-h-[70vh]">
            {loading ? (
              <div className="p-8 text-center text-gray-500 text-sm"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />加载中…</div>
            ) : discussions.length === 0 ? (
              <div className="p-8 text-center text-gray-500 text-sm">没有找到 Discussion</div>
            ) : discussions.map(d => (
              <button
                key={d.id}
                onClick={() => { openDiscussion(d); setShowList(false); }}
                className={`w-full text-left p-3 transition-colors ${selected?.id === d.id ? 'bg-brand-50 dark:bg-brand-950/40' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'}`}
              >
                <div className="text-sm font-medium line-clamp-2 mb-1">{d.title}</div>
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <MessageSquare className="w-3 h-3" />{d.comments.totalCount}
                  <span className="text-gray-300">·</span>
                  <span>{d.category.emoji} {d.category.name}</span>
                  {d.closed && <><span className="text-gray-300">·</span><span>已关闭</span></>}
                </div>
              </button>
            ))}
          </div>
        </aside>

        {/* 右侧：评论详情 */}
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 min-w-0">
          {!selected ? (
            <div className="p-12 text-center text-gray-400 text-sm">
              <MessageSquare className="w-8 h-8 mx-auto mb-3 opacity-40" />
              {showList ? '选一条 Discussion 查看评论' : '点击左侧按钮选择 Discussion'}
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-gray-200 dark:border-gray-800 flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <h2 className="font-semibold truncate">{selected.title}</h2>
                  <div className="text-xs text-gray-500 mt-0.5">
                    #{selected.number} · {selected.category.emoji} {selected.category.name} · 更新于 {new Date(selected.updatedAt).toLocaleString('zh-CN')}
                  </div>
                </div>
                <a href={selected.url} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500" title="在 GitHub 打开">
                  <ExternalLink className="w-4 h-4" />
                </a>
                <button onClick={reloadDetail} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500" title="刷新">
                  <RefreshCw className={`w-4 h-4 ${detailLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="p-4 max-h-[62vh] overflow-y-auto space-y-4">
                {detailLoading ? (
                  <div className="py-10 text-center text-gray-500 text-sm"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />加载评论…</div>
                ) : roots.length === 0 ? (
                  <div className="py-10 text-center text-gray-500 text-sm">还没有评论</div>
                ) : roots.map(({ top, children }) => (
                  <div key={top.id} className="space-y-2">
                    <CommentRow c={top} onReply={() => { setReplyTo(top); setReplyText(''); }} onDelete={() => removeComment(top)} />
                    {children.length > 0 && (
                      <div className="ml-4 pl-3 border-l-2 border-gray-100 dark:border-gray-800 space-y-2 sm:ml-6">
                        {children.map(ch => (
                          <CommentRow key={ch.id} c={ch} onReply={() => { setReplyTo(top); setReplyText(`@${ch.author?.login || 'user'} `); }} onDelete={() => removeComment(ch)} />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="p-4 border-t border-gray-200 dark:border-gray-800">
                {replyTo && (
                  <div className="flex items-center gap-2 mb-2 text-xs text-gray-500 flex-wrap">
                    <Reply className="w-3 h-3" />
                    回复 <strong>{replyTo.author?.login || '匿名'}</strong>
                    <button onClick={() => { setReplyTo(null); setReplyText(''); }} className="ml-auto text-gray-400 hover:text-gray-600"><X className="w-3.5 h-3.5" /></button>
                  </div>
                )}
                <textarea
                  value={replyText}
                  onChange={e => setReplyText(e.target.value)}
                  rows={3}
                  placeholder={replyTo ? '写回复（支持 Markdown）…' : '发表评论（支持 Markdown）…'}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 resize-y"
                />
                <div className="flex justify-end mt-2">
                  <button
                    onClick={sendReply}
                    disabled={sending || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium disabled:opacity-50"
                  >
                    {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    {sending ? '发送中…' : '发送'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function CommentRow({ c, onReply, onDelete }: { c: DiscussionComment; onReply: () => void; onDelete: () => void }) {
  const html = useMemo(() => sanitize(c.bodyHTML || ''), [c.bodyHTML]);

  return (
    <div className="p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/40">
      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
        {c.author?.avatarUrl
          ? <img src={c.author.avatarUrl} alt="" className="w-5 h-5 rounded-full" />
          : <div className="w-5 h-5 rounded-full bg-gray-300 dark:bg-gray-700" />}
        <span className="text-xs font-medium truncate">{c.author?.login || '已删除用户'}</span>
        <span className="text-xs text-gray-400 whitespace-nowrap">{new Date(c.createdAt).toLocaleString('zh-CN')}</span>
        <div className="ml-auto flex items-center gap-1 flex-shrink-0">
          <button onClick={onReply} className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500" title="回复"><Reply className="w-3.5 h-3.5" /></button>
          <button onClick={onDelete} className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950/40 text-red-500" title="删除"><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      </div>
      <div className="comment-body text-sm text-gray-700 dark:text-gray-300 break-words" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function sanitize(html: string): string {
  if (!html) return '';
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '');
}