'use client';

import { Outlet, Link, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import {
  FileText, MessageSquare, Settings, Shield, LogOut,
  Home, Plus, Users, BarChart3, Key,
} from 'lucide-react';

export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();

  const handleLogout = async () => {
    await logout();
    window.location.href = '/login';
  };

  const navItems = [
    { path: '/', icon: Home, label: '仪表盘' },
    { path: '/articles', icon: FileText, label: '文章管理' },
    { path: '/comments', icon: MessageSquare, label: '评论管理' },
    { path: '/settings', icon: Settings, label: '账号设置' },
  ];

  const adminItems = user?.role === 'admin' ? [
    { path: '/admin/users', icon: Users, label: '用户管理' },
    { path: '/admin/sync', icon: Shield, label: '同步管理' },
  ] : [];

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-950">
      <aside className="w-60 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800 flex flex-col">
        <div className="p-4 border-b border-gray-200 dark:border-gray-800">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold">X</div>
            <div className="font-semibold">xf-login</div>
          </Link>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map(item => {
            const active = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  active
                    ? 'bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300 font-medium'
                    : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}

          {adminItems.length > 0 && (
            <>
              <div className="pt-4 pb-2 px-3 text-xs uppercase text-gray-500 dark:text-gray-400 font-medium">管理员</div>
              {adminItems.map(item => {
                const active = location.pathname.startsWith(item.path);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                      active
                        ? 'bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300 font-medium'
                        : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                    }`}
                  >
                    <item.icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}
            </>
          )}
        </nav>

        <div className="p-3 border-t border-gray-200 dark:border-gray-800">
          <Link to="/settings" className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
            <img src={user?.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.username || 'guest'}`} alt="" className="w-9 h-9 rounded-full" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium truncate">{user?.displayName || user?.username}</div>
              <div className="text-xs text-gray-500 truncate">@{user?.username}</div>
            </div>
          </Link>
          <button onClick={handleLogout} className="mt-1 w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30">
            <LogOut className="w-4 h-4" />
            退出登录
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  );
}