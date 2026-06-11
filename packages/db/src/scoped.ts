// M1.3: 多租戶 repo 工具
// 規則:
//   * assertUserId() 在 userId 為空時直接 throw(fail-closed)
//   * scopedWhere() 構造 where(table.userId, userId) 子句,給 Drizzle 查詢用
import { eq, and, type SQL } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

export function assertUserId(userId: string | undefined | null): string {
  if (!userId || typeof userId !== 'string' || userId === 'undefined' || userId === 'null') {
    throw new Error('userId is required (multi-tenant invariant)');
  }
  return userId;
}

/** 構造 userId 等於過濾器;若傳入其他條件可 and 起來 */
export function scopedWhere(userId: string, column: AnySQLiteColumn, extra?: SQL): SQL {
  const u = eq(column, assertUserId(userId));
  return extra ? and(u, extra)! : u;
}
