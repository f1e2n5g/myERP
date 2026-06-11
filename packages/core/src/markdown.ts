// Markdown 輕量工具:產生 excerpt / 計算字數 / 找日期
// 不引入第三方依賴,維持 Workers 相容

export function wordCount(md: string): number {
  // 中英混合:中文每字算 1,英文以空白切
  const cjk = (md.match(/[一-鿿]/g) ?? []).length;
  const en = (md.match(/[A-Za-z]+/g) ?? []).length;
  return cjk + en;
}

export function excerpt(md: string, max = 200): string {
  const plain = md
    .replace(/```[\s\S]*?```/g, '') // code block
    .replace(/`[^`]*`/g, '') // inline code
    .replace(/!\[.*?\]\(.*?\)/g, '') // image
    .replace(/\[([^\]]*)\]\(.*?\)/g, '$1') // link
    .replace(/[#>*_~]+/g, '') // 標點
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= max) return plain;
  return plain.slice(0, max) + '...';
}

// 用於 RAG / 搜尋的 chunk 切分
// 簡化版:按段落切,每段最多 800 字(中文),重疊 100 字
export function chunkMarkdown(md: string, maxChunk = 800, overlap = 100): string[] {
  const paragraphs = md.split(/\n\s*\n/);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if ((current + para).length > maxChunk && current) {
      chunks.push(current.trim());
      // 保留 overlap
      current = current.slice(-overlap) + '\n\n' + para;
    } else {
      current += (current ? '\n\n' : '') + para;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

export function normalizeTag(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 50);
}
