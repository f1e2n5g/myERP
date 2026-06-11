export function formatTwd(n: number): string {
  // 統一交給 Intl 處理負數(輸出 -$12,500 形式)
  return new Intl.NumberFormat('zh-TW', {
    style: 'currency',
    currency: 'TWD',
    maximumFractionDigits: 0,
  }).format(n);
}

export function formatSigned(n: number): string {
  // 帶顯式正負號的金額(+NT$1,000 / -NT$500)
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  return sign + formatTwd(Math.abs(n));
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 }).format(n);
}
