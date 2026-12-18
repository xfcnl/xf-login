'use client';

import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../AuthProvider';
import { Github, Loader2, Mail } from 'lucide-react';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login } = useAuth();

  const redirect = searchParams.get('redirect') || '/';
  const apiBase = import.meta.env.PUBLIC_API_URL || '/api';

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password, rememberMe);
      navigate(redirect, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-3 py-8 bg-gradient-to-br from-brand-50 to-gray-50 dark:from-gray-950 dark:to-gray-900">
      <div className="w-full max-w-md">
        <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-xl p-6 sm:p-8">
          <div className="text-center mb-6 sm:mb-8">
            <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-brand-600 flex items-center justify-center text-white text-xl font-bold">X</div>
            <h1 className="text-xl sm:text-2xl font-bold">欢迎回来</h1>
            <p className="text-sm text-gray-500 mt-2">登录到你的 xf-login 账号</p>
          </div>

          {error && <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-sm">{error}</div>}

          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1.5">邮箱或用户名</label>
              <input type="text" value={email} onChange={e => setEmail(e.target.value)} required className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="you@example.com" />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium">密码</label>
                <Link to="/forgot-password" className="text-xs text-brand-600 hover:underline">忘记密码？</Link>
              </div>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} required className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-brand-500" placeholder="••••••••" />
            </div>
            <div className="flex items-center">
              <input type="checkbox" id="remember" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)} className="w-4 h-4 rounded border-gray-300 text-brand-600" />
              <label htmlFor="remember" className="ml-2 text-sm text-gray-600 dark:text-gray-400">30 天内保持登录</label>
            </div>
            <button type="submit" disabled={loading} className="w-full py-2.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              登录
            </button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700"></div>
            <span className="text-xs text-gray-500">或</span>
            <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700"></div>
          </div>

          <div className="space-y-3">
            <a href={`${apiBase}/auth/github`} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-sm font-medium"><Github className="w-4 h-4" /> 使用 GitHub 登录</a>
            <a href={`${apiBase}/auth/google`} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-sm font-medium"><Mail className="w-4 h-4" /> 使用 Google 登录</a>
          </div>

          <p className="mt-6 text-center text-sm text-gray-600 dark:text-gray-400">还没有账号？<Link to={`/register?redirect=${encodeURIComponent(redirect)}`} className="text-brand-600 hover:underline font-medium">立即注册</Link></p>
        </div>
      </div>
    </div>
  );
}