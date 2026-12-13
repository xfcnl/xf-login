ALTER TABLE articles ADD COLUMN category TEXT NOT NULL DEFAULT 'tech'
  CHECK (category IN ('tech', 'life', 'note'));

-- 旧导入器未保存分类。按博客中已有的文件路径恢复 life 分类。
UPDATE articles SET category = 'life' WHERE github_file_path IN (
  'source/_posts/2026-02-22-把博客整回来了.md',
  'source/_posts/2026-03-22-我小时候都在qq空间里都发了什么.md',
  'source/_posts/2026-04-01-情人节快乐.md',
  'source/_posts/2026-04-22-旧事重提之甲沟炎手术.md',
  'source/_posts/2026-05-15-对学校制度的不满.md',
  'source/_posts/2026-05-31-我感觉今天好奇怪.md',
  'source/_posts/2026-06-02-今天好倒霉.md',
  'source/_posts/2026-06-14-好听的.md',
  'source/_posts/2026-06-27-记录一下第一次中考的经历.md',
  'source/_posts/2026-08-01-啊？.md',
  'source/_posts/2026-08-06-博客大更新.md',
  'source/_posts/2026-08-16-wdf，火车上有邪教！！！.md',
  'source/_posts/2026-08-28-ai-mtcv0szj.md',
  'source/_posts/2026-08-31-暑假最后一次写博客.md',
  'source/_posts/2026-09-13-两周的周记.md',
  'source/_posts/2026-09-27-依旧是很无聊的生活.md',
  'source/_posts/2026-10-04-第三次写周记.md',
  'source/_posts/2026-10-05-我就不该看FX的.md',
  'source/_posts/2026-10-16-关于因为第一次月考导致的我心情低落.md',
  'source/_posts/2026-10-17-记录一下我这普通的一天，顺便提前祝我的朋友生日快乐.md',
  'source/_posts/2026-10-20-介绍一个新的语言输入法.md',
  'source/_posts/2026-10-20-我咋没醒了.md',
  'source/_posts/2026-10-28-忆养龟.md',
  'source/_posts/2026-11-03-打开b站，莫名其妙就被骂.md',
  'source/_posts/2026-11-07-关于我的电脑莫名其妙的无法开机的修复记录.md',
  'source/_posts/2026-11-08-我今天真的真的很难过.md',
  'source/_posts/2026-11-12-初二上学期，我那本写小说的小册子和那个写小说的我.md',
  'source/_posts/2026-11-17-关于deepseek限制移动客户端和网页版用量的看法.md',
  'source/_posts/2026-11-24-这次期中考的结果以及马上运动会的安排.md',
  'source/_posts/2026-12-06-一个由AI自动收录文章引起的风波.md',
  'source/_posts/2026-12-10-没有老叶就没有占某，反之.md'
);
