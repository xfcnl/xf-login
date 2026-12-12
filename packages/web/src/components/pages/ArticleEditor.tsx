'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '@/lib/api';
import type { Article, Tag } from '@/types';
import { useAuthStore } from '@/stores/auth';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { Save, Eye, ArrowLeft, Loader2, Github, AlertCircle } from 'lucide-react';

export function ArticleEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isEdit = !!id;

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [visibility, setVisibility] = useState<'public' | 'private' | 'password'>('public');
  const [password, setPassword] = useState('');
  const [tags, setTags] = useState('');
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    api.get('/articles/tags').then(res => { if (res.success) setAllTags((res.data as Tag[]) || []); });
  }, []);

  useEffect(() => {
    if (!isEdit) return;
    api.get(`/articles/${id}`).then(res => {
      if (res.success && res.data) {
        const a = res.data as Article;
        // 权限检查：只能编辑自己的文章（管理员除外）
        if (!user || (user.id !== a.author_id && user.role !== 'admin')) {
          setForbidden(true);
          setLoading(false);
          return;
        }
        setTitle(a.title);
        setSlug(a.slug);
        setExcerpt(a.excerpt || '');
        setContent(a.content);
        setCoverImage(a.cover_image || '');
        setStatus(a.status === 'published' ? 'published' : 'draft');
        setVisibility(a.visibility);
        setTags((a.tags || []).map(t => t.name).join(', '));
      } else if (res.error?.code === 'FORBIDDEN' || res.error?.code === 'NOT_FOUND') {
        setForbidden(true);
      }
    }).finally(() => setLoading(false));
  }, [id, isEdit, user]);

  useEffect(() => {
    if (!isEdit && title && !slug) {
      const generated = title.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').trim();
      setSlug(generated);
    }
  }, [title, isEdit, slug]);

  /** Base64 编码，避免中文在请求体中被 Cloudflare 边缘网络破坏 */
  const encode = (str: string) => btoa(unescape(encodeURIComponent(str)));

  const onSubmit = async (e: FormEvent, targetStatus: 'draft' | 'published') => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) { alert('标题和内容不能为空'); return; }
    if (visibility === 'password' && !password && !isEdit) { alert('请设置密码'); return; }

    setSaving(true);
    try {
      const encodedTags = tags.split(',').map(t => t.trim()).filter(Boolean).map(encode);
      const body = { 
        title: encode(title), 
        slug: slug || undefined, 
        excerpt: excerpt ? encode(excerpt) : undefined, 
        content: encode(content), 
        coverImage: coverImage ? encode(coverImage) : undefined, 
        status: targetStatus, 
        visibility, 
        password: visibility === 'password' ? password : undefined, 
        tags: encodedTags,
        _encoded: true 
      };
      if (isEdit) await api.put(`/articles/${id}`, body); else await api.post('/articles', body);
      navigate('/articles');
    } catch (err) { alert(err instanceof Error ? err.message : '保存失败'); }
    finally { setSaving(false); }
  };

  const renderedPreview = preview ? DOMPurify.sanitize(marked.parse(content, { async: false }) as string) : '';

  if (loading) return <div className="p-12 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;

  if (forbidden) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-12 text-center">
        <AlertCircle className="w-16 h-16 text-red-500 mb-4" />
        <h1 className="text-2xl font-bold text-red-600 dark:text-red-400 mb-2">无权访问</h1>
        <p className="text-gray-600 dark:text-gray-400 mb-6">您只能编辑自己的文章</p>
        <button onClick={() => navigate('/articles')} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg">返回文章列表</button>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/articles')} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"><ArrowLeft className="w-4 h-4" /></button>
          <h1 className="font-semibold">{isEdit ? '编辑文章' : '新建文章'}</h1>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPreview(p => !p)} className={`px-3 py-1.5 rounded-lg text-sm flex items-center gap-1 ${preview ? 'bg-brand-50 dark:bg-brand-950 text-brand-600' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}><Eye className="w-4 h-4" /> 预览</button>
          <button onClick={(e) => onSubmit(e as unknown as FormEvent, 'draft')} disabled={saving} className="px-4 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">存草稿</button>
          <button onClick={(e) => onSubmit(e as unknown as FormEvent, 'published')} disabled={saving} className="px-4 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm flex items-center gap-1 disabled:opacity-50">{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {status === 'published' ? '更新' : '发布'}</button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-5xl mx-auto space-y-4">
          <input type="text" placeholder="文章标题" value={title} onChange={e => setTitle(e.target.value)} className="w-full text-3xl font-bold bg-transparent border-0 focus:outline-none placeholder-gray-400" />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
            <div><label className="block text-xs font-medium text-gray-500 mb-1">URL Slug</label><input type="text" value={slug} onChange={e => setSlug(e.target.value)} placeholder="my-article" className="w-full px-2 py-1 text-sm rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" /></div>
            <div><label className="block text-xs font-medium text-gray-500 mb-1">封面图 URL</label><input type="url" value={coverImage} onChange={e => setCoverImage(e.target.value)} placeholder="https://…" className="w-full px-2 py-1 text-sm rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" /></div>
            <div><label className="block text-xs font-medium text-gray-500 mb-1">可见性</label><select value={visibility} onChange={e => setVisibility(e.target.value as typeof visibility)} className="w-full px-2 py-1 text-sm rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800"><option value="public">公开</option><option value="private">私密</option><option value="password">密码保护</option></select></div>
            <div><label className="block text-xs font-medium text-gray-500 mb-1">标签（逗号分隔）</label><input type="text" value={tags} onChange={e => setTags(e.target.value)} placeholder="技术, 随笔, 教程" list="tag-suggestions" className="w-full px-2 py-1 text-sm rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" /><datalist id="tag-suggestions">{allTags.map(t => <option key={t.id} value={t.name} />)}</datalist></div>
            {visibility === 'password' && <div className="md:col-span-2"><label className="block text-xs font-medium text-gray-500 mb-1">访问密码</label><input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder={isEdit ? '留空表示不修改' : '设置密码'} className="w-full px-2 py-1 text-sm rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" /></div>}
            <div className="md:col-span-2"><label className="block text-xs font-medium text-gray-500 mb-1">摘要（可选，留空自动生成）</label><textarea value={excerpt} onChange={e => setExcerpt(e.target.value)} rows={2} placeholder="一句话简介" className="w-full px-2 py-1 text-sm rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800" /></div>
          </div>

          {preview ? (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-8 prose-custom" dangerouslySetInnerHTML={{ __html: renderedPreview }} />
          ) : (
            <textarea value={content} onChange={e => setContent(e.target.value)} placeholder="支持 Markdown…" className="w-full min-h-[60vh] p-4 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 font-mono text-sm resize-y focus:outline-none focus:ring-2 focus:ring-brand-500" />
          )}
        </div>
      </div>
    </div>
  );
}