// M5.2: B2B API key 工具
// 設計:key 形如 erp_live_xxxxx(前 8 碼為 prefix,後面 32 碼為 secret)
// key_hash 用 SHA-256(full_key) 存 DB;原 key 只在 create 時回傳一次
import { getDb, schema } from '@erp/db';
import { eq } from 'drizzle-orm';
import type { B2BScope } from '@erp/db';

const KEY_PREFIX = 'erp_live_';
const KEY_RANDOM_BYTES = 24; // 32 hex chars

async function sha256Hex(s: string): Promise<string> {
  const buf = new TextEncoder().encode(s);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface CreateApiKeyArgs {
  customerId: string;
  name: string;
  scopes: B2BScope[];
  rateLimitPerMin?: number;
  monthlyQuota?: number;
  expiresAt?: string | null;
  metadata?: Record<string, unknown>;
}

export interface CreatedApiKey {
  id: string;
  key: string; // 完整 key,只回傳這一次
  keyPrefix: string;
  name: string;
  scopes: B2BScope[];
}

export interface ApiKeyRecord {
  id: string;
  customerId: string;
  name: string;
  keyPrefix: string;
  scopes: B2BScope[];
  rateLimitPerMin: number;
  monthlyQuota: number;
  status: 'active' | 'disabled' | 'revoked';
  lastUsedAt: string | null;
  createdAt: string;
  expiresAt: string | null;
  metadata: Record<string, unknown>;
}

/** 建立 API key(回傳完整 key 只此一次) */
export async function createApiKey(
  d1: D1Database,
  args: CreateApiKeyArgs,
): Promise<CreatedApiKey> {
  const db = getDb(d1);
  const id = crypto.randomUUID();
  const secret = randomHex(KEY_RANDOM_BYTES);
  const key = `${KEY_PREFIX}${secret}`;
  const keyPrefix = key.slice(0, 8); // "erp_live" + 0~3 chars
  const keyHash = await sha256Hex(key);
  const now = new Date().toISOString();
  await db.insert(schema.b2bApiKeys).values({
    id,
    customerId: args.customerId,
    name: args.name,
    keyPrefix,
    keyHash,
    scopesJson: JSON.stringify(args.scopes),
    rateLimitPerMin: args.rateLimitPerMin ?? 600,
    monthlyQuota: args.monthlyQuota ?? 50000,
    status: 'active',
    lastUsedAt: null,
    createdAt: now,
    expiresAt: args.expiresAt ?? null,
    metadataJson: JSON.stringify(args.metadata ?? {}),
  });
  return {
    id,
    key,
    keyPrefix,
    name: args.name,
    scopes: args.scopes,
  };
}

/** 從 Authorization header 或 X-B2B-Key 解析出 key record(比對 hash) */
export async function verifyApiKey(
  d1: D1Database,
  rawKey: string,
): Promise<ApiKeyRecord | null> {
  if (!rawKey || !rawKey.startsWith(KEY_PREFIX)) return null;
  const keyHash = await sha256Hex(rawKey);
  const db = getDb(d1);
  const row = await db
    .select()
    .from(schema.b2bApiKeys)
    .where(eq(schema.b2bApiKeys.keyHash, keyHash))
    .get();
  if (!row) return null;
  if (row.status !== 'active') return null;
  if (row.expiresAt && new Date(row.expiresAt) < new Date()) return null;
  // 更新 lastUsedAt(async fire-and-forget,失敗不擋請求)
  db.update(schema.b2bApiKeys)
    .set({ lastUsedAt: new Date().toISOString() })
    .where(eq(schema.b2bApiKeys.id, row.id))
    .catch((e) => console.warn(`[b2b] lastUsedAt update failed: ${String(e)}`));
  return {
    id: row.id,
    customerId: row.customerId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes: JSON.parse(row.scopesJson) as B2BScope[],
    rateLimitPerMin: row.rateLimitPerMin,
    monthlyQuota: row.monthlyQuota,
    status: row.status as ApiKeyRecord['status'],
    lastUsedAt: row.lastUsedAt,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    metadata: JSON.parse(row.metadataJson) as Record<string, unknown>,
  };
}

export async function listApiKeys(d1: D1Database, customerId?: string): Promise<ApiKeyRecord[]> {
  const db = getDb(d1);
  const where = customerId ? eq(schema.b2bApiKeys.customerId, customerId) : undefined;
  const rows = await db
    .select()
    .from(schema.b2bApiKeys)
    .where(where)
    .all();
  return rows.map((row) => ({
    id: row.id,
    customerId: row.customerId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes: JSON.parse(row.scopesJson) as B2BScope[],
    rateLimitPerMin: row.rateLimitPerMin,
    monthlyQuota: row.monthlyQuota,
    status: row.status as ApiKeyRecord['status'],
    lastUsedAt: row.lastUsedAt,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    metadata: JSON.parse(row.metadataJson) as Record<string, unknown>,
  }));
}

export async function revokeApiKey(d1: D1Database, id: string): Promise<void> {
  const db = getDb(d1);
  await db
    .update(schema.b2bApiKeys)
    .set({ status: 'revoked' })
    .where(eq(schema.b2bApiKeys.id, id));
}
