// 与 Hexo 的 Asia/Shanghai 时区一致，不依赖 Worker 所在地区。
export function postDate(timestamp: number): string {
  return new Date(timestamp + 8 * 3600_000).toISOString().slice(0, 10);
}

export function postSlug(title: string, timestamp: number): string {
  const name = title.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  // 给日期、重名后缀和 .md 预留文件名字节空间。
  let base = '';
  const encoder = new TextEncoder();
  let bytes = 0;
  for (const char of name) {
    bytes += encoder.encode(char).length;
    if (bytes > 230) break;
    base += char;
  }
  return `${postDate(timestamp)}-${base.replace(/-$/, '') || 'article'}`;
}
