'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '@/lib/api';
import { articleCategories, type Article } from '@/types';
import { useAuthStore } from '@/stores/auth';
import { useShallow } from 'zustand/react/shallow';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { Save, Eye, ArrowLeft, Loader2, X, AlertCircle } from 'lucide-react';

export function ArticleEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore(useShallow((state) => ({ user: state.user })));
  const isEdit = !!id;

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Article['category']>('tech');
  const [content, setContent] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    if (!isEdit) return;
    api.get(`/articles/${id}`).then(res => {
      if (res.success && res.data) {
        const a = res.data as Article;
        if (!user || (user.id !== a.author_id && user.role !== 'admin')) {
          setForbidden(true);
          setLoading(false);
          return;
        }
        setTitle(a.title);
        setCategory(a.category ?? 'tech');
        setContent(a.content);
        setStatus(a.status === 'published' ? 'published' : 'draft');
        setTags((a.tags || []).map(t => t.name));
      } else if (res.error?.code === 'FORBIDDEN' || res.error?.code === 'NOT_FOUND') {
        setForbidden(true);
      }
    }).finally(() => setLoading(false));
  }, [id, isEdit, user]);

  const pendingTag = tagInput.trim();
  const nextTags = pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;
  const tagError = pendingTag.length > 30 ? '标签最多 30 个字符' : nextTags.length > 10 ? '最多 10 个标签' : '';

  /** Base64 编码，避免中文在请求体中被 Cloudflare 边缘网络破坏 */
  const encode = (str: string) => btoa(unescape(encodeURIComponent(str)));

  const onSubmit = async (e: FormEvent, targetStatus: 'draft' | 'published') => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) { alert('标题和内容不能为空'); return; }
    if (tagError) { alert(tagError); return; }

    setSaving(true);
    try {
      const body = {
        title: encode(title.trim()),
        category,
        content: encode(content),
        status: targetStatus,
        visibility: 'public',
        tags: nextTags.map(encode),
        _encoded: true
      };
      if (isEdit) await api.put(`/articles/${id}`, body); else await api.post('/articles', body);
      navigate('/articles');
    } catch (err) { alert(err instanceof Error ? err.message : '保存失败'); }
    finally { setSaving(false); }
  };

  const renderedPreview = preview ? DOMPurify.sanitize(marked.parse(content, { async: false }) as string) : '';

  if (loading) return <div className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto" /></div>;

  if (forbidden) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <AlertCircle className="w-16 h-16 text-red-500 mb-4" />
        <h1 className="text-2xl font-bold text-red-600 dark:text-red-400 mb-2">无权访问</h1>
        <p className="text-gray-600 dark:text-gray-400 mb-6">您只能编辑自己的文章</p>
        <button onClick={() => navigate('/articles')} className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg">返回文章列表</button>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/articles')} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg"><ArrowLeft className="w-4 h-4" /></button>
          <h1 className="font-semibold text-base sm:text-lg">{isEdit ? '编辑文章' : '新建文章'}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setPreview(p => !p)} className={`px-3 py-1.5 rounded-lg text-sm flex items-center gap-1 ${preview ? 'bg-brand-50 dark:bg-brand-950 text-brand-600' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}><Eye className="w-4 h-4" /> 预览</button>
          <button type="button" onClick={(e) => onSubmit(e as unknown as FormEvent, 'draft')} disabled={saving} className="px-4 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 whitespace-nowrap">存草稿</button>
          <button type="button" onClick={(e) => onSubmit(e as unknown as FormEvent, 'published')} disabled={saving} className="px-4 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm flex items-center gap-1 disabled:opacity-50 whitespace-nowrap">{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {status === 'published' ? '更新' : '发布'}</button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-5xl mx-auto w-full">
        <div className="space-y-4">
          <input type="text" placeholder="文章标题" value={title} onChange={e => setTitle(e.target.value)} className="w-full text-2xl sm:text-3xl font-bold bg-transparent border-0 focus:outline-none placeholder-gray-400" />

          <div className="grid grid-cols-1 gap-4 p-4 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
            <fieldset>
              <legend className="text-xs font-medium text-gray-500 mb-2">分类</legend>
              <div className="flex flex-wrap gap-2">
                {articleCategories.map(name => (
                  <label key={name} className="cursor-pointer">
                    <input className="sr-only peer" type="radio" name="category" checked={category === name} onChange={() => setCategory(name)} />
                    <span className="block rounded-lg px-4 py-2 text-sm bg-gray-100 dark:bg-gray-800 peer-checked:bg-brand-600 dark:peer-checked:bg-brand-600 peer-checked:text-white peer-focus-visible:ring-2 ring-brand-400">{name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="min-w-0">
              <label htmlFor="article-tags" className="block text-xs font-medium text-gray-500 mb-2">标签（{tags.length}/10）</label>
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 border border-gray-300 dark:border-gray-700 rounded-lg focus-within:ring-2 focus-within:ring-brand-500">
                {tags.map(tag => (
                  <span key={tag} className="inline-flex items-center gap-1 rounded-md bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300 px-2 py-1 text-sm break-all">
                    {tag}
                    <button type="button" aria-label={`删除标签 ${tag}`} onClick={() => setTags(tags.filter(t => t !== tag))} className="hover:text-red-500"><X size={14} /></button>
                  </span>
                ))}
                <input id="article-tags" type="text" className="flex-1 min-w-[120px] px-1 py-1 text-sm bg-transparent outline-none" placeholder="输入标签，回车添加" value={tagInput} onChange={e => setTagInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!tagError) { setTags(nextTags); setTagInput(''); }
                    } else if (e.key === 'Backspace' && !tagInput && !e.repeat) {
                      e.preventDefault();
                      e.stopPropagation();
                      setTags(tags.slice(0, -1));
                    }
                  }}
                  enterKeyHint="done"
                  inputMode="text" />
              </div>
              {tagError && <p role="alert" className="text-xs text-red-500 mt-1">{tagError}</p>}
            </div>
          </div>

          {preview ? (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 sm:p-8 prose-custom" dangerouslySetInnerHTML={{ __html: renderedPreview }} />
          ) : (
            <textarea value={content} onChange={e => setContent(e.target.value)} placeholder="支持 Markdown…" className="w-full min-h-[50vh] sm:min-h-[60vh] p-4 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 font-mono text-sm resize-y focus:outline-none focus:ring-2 focus:ring-brand-500" />
          )}
        </div>
      </div>
    </div>
  );
}