'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { RefreshCw, Download, Upload, Github } from 'lucide-react';

interface SyncStats {
  totalArticles?: number;
  syncedArticles?: number;
  unsyncedArticles?: number;
  totalComments?: number;
  githubComments?: number;
}

export function AdminSyncPage() {
  const [stats, setStats] = useState<SyncStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const push = (line: string) => setLog(l => [...l, `[${new Date().toLocaleTimeString('zh-CN')}] ${line}`]);

  const loadStats = async () => {
    setLoading(true);
    try {
      const res = await api.get<SyncStats>('/admin/sync/stats');
      if (res.success) setStats(res.data || null);
    } finally { setLoading(false); }
  };

  useEffect(() => { loadStats(); }, []);

  const importPosts = async () => {
    if (!confirm('从 GitHub 仓库导入现有 Hexo 文章到数据库？已存在的会跳过。')) return;
    setBusy('import');
    push('开始导入 Hexo 文章…');
    try {
      const res = await api.post<{ imported: number; skipped: number; total: number }>('/admin/sync/import-posts');
      if (res.success && res.data) push(`导入完成：新增 ${res.data.imported} 篇，跳过 ${res.data.skipped} 篇`);
      loadStats();
    } catch (err) { push(`导入失败：${err instanceof Error ? err.message : '未知错误'}`); }
    finally { setBusy(null); }
  };

  const syncComments = async () => {
    setBusy('comments');
    push('同步 GitHub Discussions 评论…');
    try {
      await api.post('/admin/sync/comments');
      push('评论同步完成');
      loadStats();
    } catch (err) { push(`评论同步失败：${err instanceof Error ? err.message : '未知错误'}`); }
    finally { setBusy(null); }
  };

  const syncAllArticles = async () => {
    if (!confirm('将数据库中所有已发布文章推送到 GitHub 仓库？')) return;
    setBusy('push');
    push('开始推送文章到 GitHub…');
    try {
      const res = await api.post<{ synced: number; failed: number }>('/admin/sync/push-articles');
      if (res.success && res.data) push(`推送完成：成功 ${res.data.synced}，失败 ${res.data.failed}`);
      loadStats();
    } catch (err) { push(`推送失败：${err instanceof Error ? err.message : '未知错误'}`); }
    finally { setBusy(null); }
  };

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto">
      <h1 className="text-xl sm:text-2xl font-bold mb-2">同步管理</h1>
      <p className="text-sm text-gray-500 mb-4 sm:mb-6">在 D1 数据库与 GitHub 仓库 / Discussions 之间同步数据</p>

      {!loading && stats && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-4 sm:mb-6">
          <StatCard label="文章总数" value={stats.totalArticles ?? 0} />
          <StatCard label="已同步" value={stats.syncedArticles ?? 0} good />
          <StatCard label="未同步" value={stats.unsyncedArticles ?? 0} warn={(stats.unsyncedArticles ?? 0) > 0} />
          <StatCard label="GitHub 评论" value={stats.githubComments ?? 0} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:gap-4 mb-4 sm:mb-6">
        <ActionCard icon={Download} title="导入现有文章" desc="从 GitHub 仓库读取 source/_posts/ 下的 Hexo 文章并导入数据库（按 slug 去重）" buttonText="开始导入" busy={busy === 'import'} onClick={importPosts} />
        <ActionCard icon={Upload} title="推送文章到 GitHub" desc="把数据库中已发布的文章写回 GitHub 仓库，触发 GitHub Pages 自动部署" buttonText="推送全部" busy={busy === 'push'} onClick={syncAllArticles} />
        <ActionCard icon={RefreshCw} title="同步评论" desc="从 GitHub Discussions 拉取最新评论，同步到 D1 数据库" buttonText="同步评论" busy={busy === 'comments'} onClick={syncComments} />
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 sm:p-5 mb-4 sm:mb-6">
        <div className="flex items-center gap-2 mb-3"><Github className="w-4 h-4" /><h2 className="font-semibold text-sm">仓库配置</h2></div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-gray-500">仓库</dt><dd className="font-mono text-xs">xfcnl/xfcnl.github.io</dd>
          <dt className="text-gray-500">分支</dt><dd className="font-mono text-xs">main</dd>
          <dt className="text-gray-500">文章路径</dt><dd className="font-mono text-xs">source/_posts/YYYY-MM-DD-slug.md</dd>
          <dt className="text-gray-500">部署</dt><dd className="font-mono text-xs">GitHub Actions → GitHub Pages</dd>
        </dl>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 sm:p-5">
        <h2 className="font-semibold text-sm mb-3">操作日志</h2>
        {log.length === 0 ? <p className="text-sm text-gray-500">暂无操作记录</p> : (
          <div className="bg-gray-950 text-gray-300 rounded-lg p-3 font-mono text-xs max-h-64 overflow-y-auto space-y-1">
            {log.map((line, i) => <div key={i}>{line}</div>)}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value, good, warn }: { label: string; value: number; good?: boolean; warn?: boolean }) {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-3 sm:p-4">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className={`text-xl sm:text-2xl font-bold ${good ? 'text-green-600 dark:text-green-400' : warn ? 'text-yellow-600 dark:text-yellow-400' : ''}`}>{value}</div>
    </div>
  );
}

function ActionCard({ icon: Icon, title, desc, buttonText, busy, onClick }: {
  icon: typeof Download; title: string; desc: string; buttonText: string; busy: boolean; onClick: () => void;
}) {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 sm:p-5 flex flex-col">
      <Icon className="w-5 h-5 text-brand-600 mb-2" />
      <h3 className="font-semibold text-sm mb-1">{title}</h3>
      <p className="text-xs text-gray-500 flex-1 mb-3">{desc}</p>
      <button onClick={onClick} disabled={busy} className="w-full py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium disabled:opacity-50 flex items-center justify-center gap-1">
        {busy ? <RefreshCw className="w-3 h-3 animate-spin" /> : null}
        {busy ? '处理中…' : buttonText}
      </button>
    </div>
  );
}