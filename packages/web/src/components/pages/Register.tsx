'use client';

import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../AuthProvider';
import { Loader2 } from 'lucide-react';

export function RegisterPage() {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register } = useAuth();

  const redirect = searchParams.get('redirect') || '/';

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('密码至少 8 个字符'); return; }
    if (password !== confirmPassword) { setError('两次密码不一致'); return; }
    setLoading(true);
    try {
      await register(email, username, password, confirmPassword);
      navigate(redirect, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '注册失败');
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-3 py-8 bg-gradient-to-br from-brand-50 to-gray-50 dark:from-gray-950 dark:to-gray-900">
      <div className="w-full max-w-md">
        <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-xl p-6 sm:p-8">
          <div className="text-center mb-6 sm:mb-8">
            <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-brand-600 flex items-center justify-center text-white text-xl font-bold">X</div>
            <h1 className="text-xl sm:text-2xl font-bold">创建账号</h1>
            <p className="text-sm text-gray-500 mt-2">加入 xf-login，开启博客之旅</p>
          </div>
          {error && <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-sm">{error}</div>}
          <form onSubmit={onSubmit} className="space-y-4">
            <div><label className="block text-sm font-medium mb-1.5">邮箱</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} required className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="you@example.com" /></div>
            <div><label className="block text-sm font-medium mb-1.5">用户名</label><input type="text" value={username} onChange={e => setUsername(e.target.value.toLowerCase())} required minLength={3} maxLength={20} pattern="[a-zA-Z0-9_]+" className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="yourname" /><p className="text-xs text-gray-500 mt-1">3-20 个字符，仅限字母、数字和下划线</p></div>
            <div><label className="block text-sm font-medium mb-1.5">密码</label><input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="至少 8 个字符" /></div>
            <div><label className="block text-sm font-medium mb-1.5">确认密码</label><input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="再次输入密码" /></div>
            <button type="submit" disabled={loading} className="w-full py-2.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> 注册</button>
          </form>
          <p className="mt-6 text-center text-sm text-gray-600 dark:text-gray-400">已有账号？<Link to={`/login?redirect=${encodeURIComponent(redirect)}`} className="text-brand-600 hover:underline font-medium">立即登录</Link></p>
        </div>
      </div>
    </div>
  );
}