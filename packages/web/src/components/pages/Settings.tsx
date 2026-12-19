'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { useAuth } from '@/components/AuthProvider';
import { useShallow } from 'zustand/react/shallow';
import type { Session, OAuthAccount, ApiKey, User } from '@/types';
import { Github, Mail, Key, Trash2, Plus, Copy, Check, LogOut, User as UserIcon, Shield, ChevronDown } from 'lucide-react';

type Tab = 'profile' | 'security' | 'sessions' | 'oauth' | 'api-keys';

export function SettingsPage() {
  const { user, setUser } = useAuthStore(
    useShallow((state) => ({ user: state.user, setUser: state.setUser }))
  );
  const [tab, setTab] = useState<Tab>('profile');
  const [mobileTabOpen, setMobileTabOpen] = useState(false);

  const tabs: Array<{ id: Tab; label: string; icon: typeof UserIcon }> = [
    { id: 'profile', label: '个人资料', icon: UserIcon },
    { id: 'security', label: '账号安全', icon: Shield },
    { id: 'sessions', label: '登录设备', icon: LogOut },
    { id: 'oauth', label: '第三方绑定', icon: Github },
    { id: 'api-keys', label: 'API 密钥', icon: Key },
  ];

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 sm:mb-6">
        <h1 className="text-xl sm:text-2xl font-bold">账号设置</h1>
        {/* 移动端标签下拉选择 */}
        <div className="relative w-full sm:w-auto">
          <button
            onClick={() => setMobileTabOpen(!mobileTabOpen)}
            className="w-full sm:w-auto flex items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg text-sm text-left"
            aria-expanded={mobileTabOpen}
            aria-haspopup="listbox"
          >
            <span className="flex items-center gap-2">
              {(() => { const t = tabs.find(x => x.id === tab); return t?.icon ? <t.icon className="w-4 h-4" /> : null; })()}
              {tabs.find(t => t.id === tab)?.label}
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform ${mobileTabOpen ? 'rotate-180' : ''}`} />
          </button>
          {mobileTabOpen && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg shadow-lg z-10 overflow-hidden">
              {tabs.map(t => (
                <button
                  key={t.id}
                  onClick={() => { setTab(t.id); setMobileTabOpen(false); }}
                  className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors ${
                    tab === t.id ? 'bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300 font-medium' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}>
                  <t.icon className="w-4 h-4" />
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex gap-4 sm:gap-6">
        {/* 桌面端侧边栏标签 */}
        <nav className="hidden sm:block w-40 flex-shrink-0 space-y-1">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left transition-colors ${
              tab === t.id ? 'bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300 font-medium' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}><t.icon className="w-4 h-4" /> {t.label}</button>
          ))}
        </nav>

        <div className="flex-1 min-w-0">
          {tab === 'profile' && <ProfileTab user={user} setUser={setUser} />}
          {tab === 'security' && <SecurityTab />}
          {tab === 'sessions' && <SessionsTab />}
          {tab === 'oauth' && <OAuthTab />}
          {tab === 'api-keys' && <ApiKeysTab />}
        </div>
      </div>
    </div>
  );
}

function ProfileTab({ user, setUser }: { user: User | null; setUser: (u: User | null) => void }) {
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [username, setUsername] = useState(user?.username || '');
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const currentAvatar = avatarPreview || user?.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${username}`;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setMsg({ type: 'err', text: '只能上传图片' }); return; }
    if (file.size > 100 * 1024) { setMsg({ type: 'err', text: '头像不能超过 100KB' }); return; }
    const reader = new FileReader();
    reader.onload = () => setAvatarPreview(reader.result as string);
    reader.readAsDataURL(file);
    setMsg(null);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true); setMsg(null);
    try {
      let finalAvatarUrl = user?.avatarUrl;
      if (avatarPreview && avatarPreview !== user?.avatarUrl) {
        const fileRes = await fetch(avatarPreview);
        const blob = await fileRes.blob();
        const formData = new FormData();
        formData.append('avatar', new File([blob], 'avatar', { type: 'image/png' }));
        const uploadRes = await api.postForm<{ avatarUrl: string }>('/users/me/avatar', formData);
        if (!uploadRes.success) throw new Error(uploadRes.error?.message || '头像上传失败');
        finalAvatarUrl = uploadRes.data!.avatarUrl;
      }
      const res = await api.patch<{ user: Partial<User> }>('/users/me', { displayName, username, avatarUrl: finalAvatarUrl });
      if (res.success && res.data) {
        setUser({ ...user!, ...res.data.user });
        setMsg({ type: 'ok', text: '保存成功' });
      }
    } catch (err) { setMsg({ type: 'err', text: err instanceof Error ? err.message : '保存失败' }); }
    finally { setSaving(false); }
  };

  return (
    <form onSubmit={onSubmit} className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6 space-y-4">
      <h2 className="font-semibold mb-2">个人资料</h2>
      {msg && <div className={`p-3 rounded-lg text-sm ${msg.type === 'ok' ? 'bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300' : 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'}`}>{msg.text}</div>}
      <div className="flex items-center gap-4">
        <img src={currentAvatar} alt="" className="w-16 h-16 rounded-full" />
        <div className="flex-1 min-w-0">
          <label className="block text-xs font-medium text-gray-500 mb-1">上传头像（≤100KB，image/*）</label>
          <input type="file" accept="image/*" onChange={handleFileChange} className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" />
          <p className="text-xs text-gray-500 mt-1">选中后会即时预览，保存资料时一并上传</p>
        </div>
      </div>
      <div><label className="block text-sm font-medium mb-1.5">显示名称</label><input type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" /></div>
      <div><label className="block text-sm font-medium mb-1.5">用户名</label><input type="text" value={username} onChange={e => setUsername(e.target.value.toLowerCase())} className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" /></div>
      <div><label className="block text-sm font-medium mb-1.5">邮箱</label><input type="email" value={user?.email || ''} disabled className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 text-gray-500" /><p className="text-xs text-gray-500 mt-1">邮箱修改需要重新验证</p></div>
      <button type="submit" disabled={saving} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-medium disabled:opacity-50">{saving ? '保存中…' : '保存'}</button>
    </form>
  );
}

function SecurityTab() {
  const { logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) { setMsg({ type: 'err', text: '两次密码不一致' }); return; }
    setSaving(true); setMsg(null);
    try {
      await api.post('/auth/change-password', { currentPassword, password, confirmPassword });
      setMsg({ type: 'ok', text: '密码修改成功，请重新登录' });
      setTimeout(async () => { await logout(); }, 1500);
    } catch (err) { setMsg({ type: 'err', text: err instanceof Error ? err.message : '修改失败' }); }
    finally { setSaving(false); }
  };

  return (
    <form onSubmit={onSubmit} className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6 space-y-4">
      <h2 className="font-semibold mb-2">修改密码</h2>
      {msg && <div className={`p-3 rounded-lg text-sm ${msg.type === 'ok' ? 'bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300' : 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'}`}>{msg.text}</div>}
      <div><label className="block text-sm font-medium mb-1.5">当前密码</label><input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" /></div>
      <div><label className="block text-sm font-medium mb-1.5">新密码</label><input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" /></div>
      <div><label className="block text-sm font-medium mb-1.5">确认新密码</label><input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" /></div>
      <button type="submit" disabled={saving} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-medium disabled:opacity-50">{saving ? '修改中…' : '修改密码'}</button>
    </form>
  );
}

function SessionsTab() {
  const { logout } = useAuth();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => { api.get<Session[]>('/users/me/sessions').then(res => { if (res.success) setSessions(res.data || []); }).finally(() => setLoading(false)); };
  useEffect(load, []);

  const revoke = async (id: string) => { await api.delete(`/users/me/sessions/${id}`); load(); };
  const revokeAll = async () => {
    if (!confirm('确定登出所有设备吗？')) return;
    await api.post('/users/me/sessions/revoke-all');
    await logout();
  };

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6">
      <div className="flex items-center justify-between mb-4"><h2 className="font-semibold">登录设备</h2><button onClick={revokeAll} className="text-sm text-red-600 hover:underline">登出全部</button></div>
      {loading ? <div className="text-center text-gray-500 py-8">加载中…</div> : (
        <div className="space-y-3">
          {sessions.map(s => (
            <div key={s.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-lg border border-gray-200 dark:border-gray-800">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium truncate">{s.userAgent?.slice(0, 60) || '未知设备'}</span>
                  {s.current && <span className="px-1.5 py-0.5 rounded text-xs bg-green-50 dark:bg-green-950/30 text-green-600 dark:text-green-400 whitespace-nowrap">当前</span>}
                </div>
                <div className="text-xs text-gray-500 mt-1">IP: {s.ip || '未知'} · 登录于 {new Date(s.createdAt).toLocaleString('zh-CN')}</div>
              </div>
              {!s.current && <button onClick={() => revoke(s.id)} className="p-2 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg text-red-500" title="登出"><LogOut className="w-4 h-4" /></button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function OAuthTab() {
  const [accounts, setAccounts] = useState<{ github: boolean; google: boolean; accounts: OAuthAccount[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const apiBase = import.meta.env.PUBLIC_API_URL || '/api';

  const load = () => { api.get<{ github: boolean; google: boolean; accounts: OAuthAccount[] }>('/users/me/oauth').then(res => { if (res.success) setAccounts(res.data || null); }).finally(() => setLoading(false)); };
  useEffect(load, []);

  const unlink = async (provider: 'github' | 'google') => {
    if (!confirm(`确定解绑 ${provider} 吗？`)) return;
    try { await api.delete(`/users/me/oauth/${provider}`); load(); } catch (err) { alert(err instanceof Error ? err.message : '解绑失败'); }
  };

  if (loading) return <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-6 text-center text-gray-500">加载中…</div>;

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6">
      <h2 className="font-semibold mb-4">第三方账号绑定</h2>
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-lg border border-gray-200 dark:border-gray-800">
          <Github className="w-5 h-5" />
          <div className="flex-1"><div className="text-sm font-medium">GitHub</div><div className="text-xs text-gray-500">{accounts?.github ? '已绑定' : '未绑定'}</div></div>
          <div className="flex-shrink-0">{accounts?.github ? <button onClick={() => unlink('github')} className="text-sm text-red-600 hover:underline whitespace-nowrap">解绑</button> : <a href={`${apiBase}/auth/github`} className="text-sm text-brand-600 hover:underline whitespace-nowrap">绑定</a>}</div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-lg border border-gray-200 dark:border-gray-800">
          <Mail className="w-5 h-5" />
          <div className="flex-1"><div className="text-sm font-medium">Google</div><div className="text-xs text-gray-500">{accounts?.google ? '已绑定' : '未绑定'}</div></div>
          <div className="flex-shrink-0">{accounts?.google ? <button onClick={() => unlink('google')} className="text-sm text-red-600 hover:underline whitespace-nowrap">解绑</button> : <a href={`${apiBase}/auth/google`} className="text-sm text-brand-600 hover:underline whitespace-nowrap">绑定</a>}</div>
        </div>
      </div>
    </div>
  );
}

function ApiKeysTab() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState({ name: '', permissions: ['articles:read', 'users:read'] as string[], allowedOrigins: '', expiresInDays: 0 });

  const load = () => { api.get<ApiKey[]>('/users/me/api-keys').then(res => { if (res.success) setKeys(res.data || []); }).finally(() => setLoading(false)); };
  useEffect(load, []);

  const availablePerms = ['users:read', 'users:write', 'articles:read', 'articles:write', 'comments:read', 'comments:write', 'auth:verify', 'auth:login'];

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const body: Record<string, unknown> = { name: form.name, permissions: form.permissions };
      if (form.allowedOrigins.trim()) body.allowedOrigins = form.allowedOrigins.split(',').map(s => s.trim()).filter(Boolean);
      if (form.expiresInDays > 0) body.expiresInDays = form.expiresInDays;
      const res = await api.post<{ key: string }>('/users/me/api-keys', body);
      if (res.success && res.data) { setNewKey(res.data.key); setForm({ name: '', permissions: ['articles:read'], allowedOrigins: '', expiresInDays: 0 }); load(); }
    } catch (err) { alert(err instanceof Error ? err.message : '创建失败'); }
    finally { setCreating(false); }
  };

  const remove = async (id: string) => { if (!confirm('确定删除此密钥吗？')) return; await api.delete(`/users/me/api-keys/${id}`); load(); };
  const copy = async (text: string) => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); };

  return (
    <div className="space-y-4">
      {newKey && (
        <div className="bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800 rounded-xl p-4">
          <div className="font-medium text-yellow-800 dark:text-yellow-300 mb-2">⚠️ 请立刻保存密钥，它只会显示一次</div>
          <div className="flex items-center gap-2 bg-white dark:bg-gray-900 rounded-lg p-2 font-mono text-xs break-all">
            <code className="flex-1">{newKey}</code>
            <button onClick={() => copy(newKey)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded">{copied ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}</button>
          </div>
          <button onClick={() => setNewKey(null)} className="mt-2 text-xs text-yellow-700 dark:text-yellow-400 hover:underline">我已保存</button>
        </div>
      )}

      <form onSubmit={create} className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6 space-y-4">
        <h2 className="font-semibold flex items-center gap-2"><Plus className="w-4 h-4" /> 创建新密钥</h2>
        <div><label className="block text-sm font-medium mb-1.5">名称</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required placeholder="例如：评论系统接入" className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm" /></div>
        <div>
          <label className="block text-sm font-medium mb-2">权限</label>
          <div className="grid grid-cols-2 gap-2">
            {availablePerms.map(p => (
              <label key={p} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.permissions.includes(p)} onChange={e => {
                  if (e.target.checked) setForm({ ...form, permissions: [...form.permissions, p] });
                  else setForm({ ...form, permissions: form.permissions.filter(x => x !== p) });
                }} className="rounded" />
                <code className="text-xs">{p}</code>
              </label>
            ))}
          </div>
        </div>
        <div><label className="block text-sm font-medium mb-1.5">允许的域名（可选，逗号分隔）</label><input value={form.allowedOrigins} onChange={e => setForm({ ...form, allowedOrigins: e.target.value })} placeholder="https://blog.example.com, https://app.example.com" className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm" /></div>
        <div><label className="block text-sm font-medium mb-1.5">有效期（天，0 = 永久）</label><input type="number" min={0} max={3650} value={form.expiresInDays} onChange={e => setForm({ ...form, expiresInDays: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm" /></div>
        <button type="submit" disabled={creating || form.permissions.length === 0} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-medium disabled:opacity-50">{creating ? '创建中…' : '创建密钥'}</button>
      </form>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6">
        <h2 className="font-semibold mb-4">现有密钥</h2>
        {loading ? <div className="text-center text-gray-500 py-4">加载中…</div> : keys.length === 0 ? <div className="text-center text-gray-500 py-4">还没有创建任何密钥</div> : (
          <div className="space-y-2 table-responsive">
            <table className="w-full min-w-[600px]">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800">
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-400">名称 / 前缀</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-400 hidden md:table-cell">权限</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-400 hidden lg:table-cell">域名</th>
                  <th className="px-3 py-2 text-right text-xs font-semibold text-gray-600 dark:text-gray-400">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                {keys.map(k => (
                  <tr key={k.id}>
                    <td className="px-3 py-3">
                      <div className="font-medium text-sm">{k.name}</div>
                      <div className="text-xs text-gray-500 font-mono">{k.keyPrefix}…</div>
                    </td>
                    <td className="px-3 py-3 hidden md:table-cell text-xs text-gray-500">{k.permissions.join(', ')}</td>
                    <td className="px-3 py-3 hidden lg:table-cell text-xs text-gray-500">{k.allowedOrigins && k.allowedOrigins.length > 0 ? k.allowedOrigins.join(', ') : '—'}</td>
                    <td className="px-3 py-3 text-right"><button onClick={() => remove(k.id)} className="p-2 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg text-red-500"><Trash2 className="w-4 h-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}