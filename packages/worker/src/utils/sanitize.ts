/**
 * 轻量 HTML 清洗（Workers 环境，不依赖 jsdom）
 * 白名单策略：只允许安全的标签和属性，去掉 script/style/事件处理器等
 */

const ALLOWED_TAGS = new Set([
  'a', 'abbr', 'b', 'blockquote', 'br', 'code', 'del', 'div', 'em',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd',
  'li', 'ol', 'p', 'pre', 's', 'span', 'strong', 'sub', 'sup', 'table',
  'tbody', 'td', 'th', 'thead', 'tr', 'ul', 'input',
]);

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'title', 'rel', 'target']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'loading']),
  input: new Set(['type', 'checked', 'disabled']),
};

const GLOBAL_ATTRS = new Set(['class', 'id']);

function escapeAttr(v: string): string {
  return v.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  if (trimmed.startsWith('javascript:') || trimmed.startsWith('data:text/html')) return false;
  if (trimmed.startsWith('vbscript:')) return false;
  return true;
}

export function sanitizeHtml(html: string): string {
  // 移除 script / style / iframe 等危险块（含内容）
  let out = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[^>]*\/?>/gi, '');

  // 逐标签过滤
  out = out.replace(/<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^>]*?)?)\/?>/g, (match, rawTag, rawAttrs) => {
    const tag = String(rawTag).toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';

    const isClosing = match.startsWith('</');
    if (isClosing) return `</${tag}>`;

    // 解析属性
    const attrRegex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
    const allowed = ALLOWED_ATTRS[tag] ?? new Set<string>();
    const kept: string[] = [];
    let m: RegExpExecArray | null;

    while ((m = attrRegex.exec(rawAttrs || '')) !== null) {
      const name = m[1]!.toLowerCase();
      const value = m[3] ?? m[4] ?? m[5] ?? '';

      // 事件处理器一律丢弃
      if (name.startsWith('on')) continue;
      if (!GLOBAL_ATTRS.has(name) && !allowed.has(name)) continue;

      if ((name === 'href' || name === 'src') && !isSafeUrl(value)) continue;

      // 外链加固
      kept.push(`${name}="${escapeAttr(value)}"`);
    }

    // a 标签外链加 rel/target
    if (tag === 'a') {
      if (!kept.some(k => k.startsWith('rel='))) kept.push('rel="noopener noreferrer nofollow"');
      if (!kept.some(k => k.startsWith('target='))) kept.push('target="_blank"');
    }
    if (tag === 'img' && !kept.some(k => k.startsWith('loading='))) {
      kept.push('loading="lazy"');
    }

    const selfClosing = tag === 'img' || tag === 'br' || tag === 'hr' || tag === 'input';
    return `<${tag}${kept.length ? ' ' + kept.join(' ') : ''}${selfClosing ? ' /' : ''}>`;
  });

  return out;
}

export function renderMarkdown(markdown: string): string {
  // 延迟加载 marked，避免启动开销
  // 这里同步实现，调用方已 import marked
  return markdown;
}
