'use client';

import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './AuthProvider';
import { ProtectedRoute } from './ProtectedRoute';
import { Layout } from './Layout';
import { LoginPage } from './pages/Login';
import { RegisterPage } from './pages/Register';
import { OAuthCallbackPage } from './pages/OAuthCallback';
import { DashboardPage } from './pages/Dashboard';
import { ArticlesPage } from './pages/Articles';
import { ArticleEditorPage } from './pages/ArticleEditor';
import { CommentsPage } from './pages/Comments';
import { SettingsPage } from './pages/Settings';
import { ForgotPasswordPage } from './pages/ForgotPassword';
import { AdminUsersPage } from './pages/admin/Users';
import { AdminSyncPage } from './pages/admin/Sync';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/auth/callback" element={<OAuthCallbackPage />} />
          <Route path="/auth/github/callback" element={<OAuthCallbackPage />} />
          <Route path="/auth/google/callback" element={<OAuthCallbackPage />} />

          <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/articles" element={<ArticlesPage />} />
            <Route path="/articles/new" element={<ArticleEditorPage />} />
            <Route path="/articles/:id/edit" element={<ArticleEditorPage />} />
            <Route path="/comments" element={<ProtectedRoute requireAdmin><CommentsPage /></ProtectedRoute>} />
            <Route path="/settings" element={<SettingsPage />} />

            <Route path="/admin/users" element={<ProtectedRoute requireAdmin><AdminUsersPage /></ProtectedRoute>} />
            <Route path="/admin/sync" element={<ProtectedRoute requireAdmin><AdminSyncPage /></ProtectedRoute>} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}