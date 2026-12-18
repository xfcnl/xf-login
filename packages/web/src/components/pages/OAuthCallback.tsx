'use client';

import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../AuthProvider';
import { Loader2 } from 'lucide-react';

export function OAuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { fetchMe } = useAuth();

  useEffect(() => {
    const token = searchParams.get('token');
    const refresh = searchParams.get('refresh');
    const error = searchParams.get('error');

    if (error) { navigate(`/login?error=${error}`, { replace: true }); return; }

    if (token) {
      localStorage.setItem('accessToken', token);
      if (refresh) localStorage.setItem('refreshToken', refresh);
      fetchMe().then(() => navigate('/', { replace: true }));
    } else {
      navigate('/login', { replace: true });
    }
  }, [searchParams, navigate, fetchMe]);

  return <div className="min-h-screen flex items-center justify-center px-4"><div className="text-center"><Loader2 className="w-10 h-10 animate-spin text-brand-500 mx-auto mb-4" /><p className="text-gray-600 dark:text-gray-400">正在完成登录…</p></div></div>;
}