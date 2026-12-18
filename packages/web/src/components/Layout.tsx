'use client';

import { useState, useEffect, useLayoutEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import {
  FileText, MessageSquare, Settings, Shield, LogOut,
  Home, Plus, Users, BarChart3, Key,
  Menu, X,
} from 'lucide-react';

export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // 锁定/解锁 body 滚动
  useLayoutEffect(() => {
    if (isMobile && sidebarOpen) {
      document.body.classList.add('sidebar-open');
      // 保存滚动位置
      const scrollY = window.scrollY;
      document.body.dataset.scrollY = String(scrollY);
      document.body.style.top = `-${scrollY}px`;
    } else {
      document.body.classList.remove('sidebar-open');
      // 恢复滚动位置
      const scrollY = parseInt(document.body.dataset.scrollY || '0', 10);
      document.body.style.top = '';
      window.scrollTo(0, scrollY);
    }
    return () => {
      document.body.classList.remove('sidebar-open');
      document.body.style.top = '';
      const scrollY = parseInt(document.body.dataset.scrollY || '0', 10);
      window.scrollTo(0, scrollY);
    };
  }, [isMobile, sidebarOpen]);

  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const closeSidebar = () => setSidebarOpen(false);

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
    <div className="flex min-h-screen bg-gray-50 dark:bg-gray-950">
      {/* 移动端遮罩层 */}
      {isMobile && sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={closeSidebar}
          aria-hidden="true"
        />
      )}

      {/* 侧边栏 */}
      <aside
        className={`w-60 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800 flex flex-col transition-transform duration-300 ease-in-out z-50 ${isMobile
          ? 'fixed inset-y-0 left-0 transform ' + (sidebarOpen ? 'translate-x-0' : '-translate-x-full')
          : 'flex-shrink-0'}`}
        aria-label="侧边栏导航"
      >
        {/* 移动端顶部关闭按钮 */}
        {isMobile && (
          <div className="p-3 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between lg:hidden safe-top">
            <Link to="/" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold">X</div>
              <div className="font-semibold">xf-login</div>
            </Link>
            <button
              onClick={closeSidebar}
              className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
              aria-label="关闭菜单"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* 桌面端 Logo */}
        {!isMobile && (
          <div className="p-4 border-b border-gray-200 dark:border-gray-800 flex-shrink-0">
            <Link to="/" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-brand-600 flex items-center justify-center text-white font-bold">X</div>
              <div className="font-semibold">xf-login</div>
            </Link>
          </div>
        )}

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map(item => {
            const active = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={closeSidebar}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors $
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
                    onClick={closeSidebar}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors $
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

        <div className="p-3 border-t border-gray-200 dark:border-gray-800 flex-shrink-0 safe-bottom">
          <Link to="/settings" onClick={closeSidebar} className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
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

      {/* 移动端顶部导航栏 - 汉堡菜单（抽屉打开时隐藏，避免标题重复） */}
      {isMobile && !sidebarOpen && (
        <header className="lg:hidden fixed top-0 left-0 right-0 h-14 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 z-40 flex items-center px-3 safe-top">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
            aria-label="打开菜单"
            aria-expanded={sidebarOpen}
            aria-controls="sidebar"
          >
            <Menu className="w-6 h-6" />
          </button>
          <div className="flex-1 text-center">
            <Link to="/" className="font-semibold text-base">xf-login</Link>
          </div>
          <div className="w-10" /> {/* 占位保持标题居中 */}
        </header>
      )}

      <main className="flex-1 overflow-y-auto pt-14 lg:pt-0 min-h-0">
        <Outlet />
      </main>
    </div>
  );
}