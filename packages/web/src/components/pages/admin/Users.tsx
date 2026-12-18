'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { User } from '@/types';
import { Shield, Trash2, Search } from 'lucide-react';

export function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const load = async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (search) params.append('search', search);
    try {
      const res = await api.get(`/admin/users?${params.toString()}`);
      if (res.success) { setUsers((res.data as User[]) || []); setTotalPages(res.meta?.pagination?.totalPages || 1); }
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [page]);

  const changeRole = async (id: string, role: string) => {
    if (!confirm(`确定将角色改为 ${role} 吗？`)) return;
    try { await api.patch(`/admin/users/${id}/role`, { role }); load(); }
    catch (err) { alert(err instanceof Error ? err.message : '操作失败'); }
  };

  const toggleStatus = async (id: string, banned: boolean) => {
    try {
      if (banned) await api.post(`/admin/users/${id}/unban`);
      else await api.post(`/admin/users/${id}/ban`, { reason: '管理员手动封禁' });
      load();
    } catch (err) { alert(err instanceof Error ? err.message : '操作失败'); }
  };

  const remove = async (id: string, username: string) => {
    if (!confirm(`确定删除用户 ${username} 吗？此操作不可恢复。`)) return;
    try { await api.delete(`/admin/users/${id}`); load(); }
    catch (err) { alert(err instanceof Error ? err.message : '删除失败'); }
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <h1 className="text-xl sm:text-2xl font-bold mb-4 sm:mb-6">用户管理</h1>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-3 sm:p-4 mb-4 flex flex-col gap-2">
        <input type="text" placeholder="搜索用户名或邮箱…" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === 'Enter' && (setPage(1), load())} className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm" />
        <button onClick={() => { setPage(1); load(); }} className="w-full sm:w-auto px-4 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-sm flex items-center justify-center gap-1"><Search className="w-4 h-4" /> 搜索</button>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 table-responsive">
        {loading ? <div className="p-8 text-center text-gray-500">加载中…</div> : (
          <table className="w-full text-sm min-w-[700px]">
            <thead className="border-b border-gray-200 dark:border-gray-800 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-3 py-2 text-left">用户</th>
                <th className="px-3 py-2 text-left hidden md:table-cell">邮箱</th>
                <th className="px-3 py-2 text-left hidden sm:table-cell">角色</th>
                <th className="px-3 py-2 text-left hidden lg:table-cell">注册时间</th>
                <th className="px-3 py-2 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
              {users.map(u => (
                <tr key={u.id}>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <img src={u.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${u.username}`} alt="" className="w-7 h-7 rounded-full" />
                      <div className="min-w-0"><div className="font-medium truncate">{u.displayName || u.username}</div><div className="text-xs text-gray-500 truncate">@{u.username}</div></div>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-gray-600 dark:text-gray-400 text-xs hidden md:table-cell">{u.email}</td>
                  <td className="px-3 py-2 hidden sm:table-cell"><span className={`inline-flex items-center px-2 py-0.5 rounded text-xs ${u.role === 'admin' ? 'bg-purple-50 dark:bg-purple-950/30 text-purple-700 dark:text-purple-400' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}>{u.role === 'admin' ? '管理员' : '用户'}</span></td>
                  <td className="px-3 py-2 text-xs text-gray-500 hidden lg:table-cell">{new Date(u.createdAt).toLocaleDateString('zh-CN')}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => changeRole(u.id, u.role === 'admin' ? 'user' : 'admin')} className="p-1.5 hover:bg-purple-50 dark:hover:bg-purple-950/30 rounded text-purple-600" title={u.role === 'admin' ? '降级为普通用户' : '提升为管理员'}><Shield className="w-3.5 h-3.5" /></button>
                      <button onClick={() => toggleStatus(u.id, u.status === 'banned')} className={`px-2 py-1 rounded text-xs ${u.status !== 'banned' ? 'bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400' : 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400'}`}>{u.status === 'banned' ? '已封禁' : '正常'}</button>
                      <button onClick={() => remove(u.id, u.username)} className="p-1.5 hover:bg-red-50 dark:hover:bg-red-950/30 rounded text-red-600" title="删除用户"><Trash2 className="w-3.5 h-3.5" /></button>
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