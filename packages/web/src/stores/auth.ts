import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api } from '@/lib/api';
import type { User } from '@/types';

interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  register: (email: string, username: string, password: string, confirmPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  fetchMe: () => Promise<void>;
  setUser: (user: User | null) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isLoading: true,
      isAuthenticated: false,

      async login(email, password, rememberMe = false) {
        const res = await api.post<{ user: User; accessToken: string; refreshToken: string }>('/auth/login', {
          email, password, rememberMe,
        });
        if (res.success && res.data) {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('accessToken', res.data.accessToken);
            localStorage.setItem('refreshToken', res.data.refreshToken);
          }
          set({ user: res.data.user, isAuthenticated: true, isLoading: false });
        } else {
          throw new Error(res.error?.message || '登录失败');
        }
      },

      async register(email, username, password, confirmPassword) {
        const res = await api.post<{ user: User; accessToken: string; refreshToken: string }>('/auth/register', {
          email, username, password, confirmPassword,
        });
        if (res.success && res.data) {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('accessToken', res.data.accessToken);
            localStorage.setItem('refreshToken', res.data.refreshToken);
          }
          set({ user: res.data.user, isAuthenticated: true, isLoading: false });
        } else {
          throw new Error(res.error?.message || '注册失败');
        }
      },

      async logout() {
        try {
          await api.post('/auth/logout');
        } catch { /* ignore */ }
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          // 显式清除 persist 持久化的认证状态
          localStorage.removeItem('xf-login-auth');
        }
        set({ user: null, isAuthenticated: false, isLoading: false });
      },

      async fetchMe() {
        if (typeof localStorage === 'undefined') {
          set({ user: null, isAuthenticated: false, isLoading: false });
          return;
        }
        const token = localStorage.getItem('accessToken');
        if (!token) {
          set({ user: null, isAuthenticated: false, isLoading: false });
          return;
        }
        try {
          const res = await api.get<{ user: User }>('/auth/me');
          if (res.success && res.data) {
            set({ user: res.data.user, isAuthenticated: true, isLoading: false });
          } else if (res.error?.code === 'UNAUTHORIZED') {
            // Token expired and refresh failed - api.ts already cleared tokens
            set({ user: null, isAuthenticated: false, isLoading: false });
          } else {
            set({ user: null, isAuthenticated: false, isLoading: false });
          }
        } catch (err) {
          // Network error or refresh failed
          if (err instanceof Error && err.message.includes('UNAUTHORIZED')) {
            set({ user: null, isAuthenticated: false, isLoading: false });
          } else {
            // Network error - keep previous state, don't log out
            set({ isLoading: false });
          }
        }
      },

      setUser(user) {
        set({ user, isAuthenticated: !!user });
      },
    }),
    {
      name: 'xf-login-auth',
      partialize: (state) => ({ user: state.user, isAuthenticated: state.isAuthenticated }),
    }
  )
);