'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useAuthStore } from '@/stores/auth';
import { useShallow } from 'zustand/react/shallow';

interface AuthContextType {
  user: ReturnType<typeof useAuthStore.getState>['user'];
  isLoading: boolean;
  isAuthenticated: boolean;
  login: ReturnType<typeof useAuthStore.getState>['login'];
  register: ReturnType<typeof useAuthStore.getState>['register'];
  logout: ReturnType<typeof useAuthStore.getState>['logout'];
  fetchMe: ReturnType<typeof useAuthStore.getState>['fetchMe'];
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { user, isLoading, isAuthenticated, login, register, logout, fetchMe } = useAuthStore(
    useShallow((state) => ({
      user: state.user,
      isLoading: state.isLoading,
      isAuthenticated: state.isAuthenticated,
      login: state.login,
      register: state.register,
      logout: state.logout,
      fetchMe: state.fetchMe,
    }))
  );

  useEffect(() => {
    // Always validate token on mount, even if persisted state says authenticated
    // This handles expired tokens and ensures fresh user data
    fetchMe();
  }, [fetchMe]);

  return (
    <AuthContext.Provider value={{ user, isLoading, isAuthenticated, login, register, logout, fetchMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}