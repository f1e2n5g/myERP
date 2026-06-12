// Insurance policies CRUD
// 壽險保費明細,補充 fixed_expenses 無法表達的保險公司/保單名稱等欄位
import { getDb, schema, assertUserId } from '@erp/db';
import { eq, and } from 'drizzle-orm';

export interface InsurancePolicy {
  id: string;
  userId: string;
  company: string;
  policyName: string;
  annualPremium: number;
  nextDueDate: string | null;
  active: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function listInsurancePolicies(
  d1: D1Database,
  userId: string,
  opts: { activeOnly?: boolean } = {},
): Promise<InsurancePolicy[]> {
  const uid = assertUserId(userId);
  const conds = [eq(schema.insurancePolicies.userId, uid)];
  if (opts.activeOnly) conds.push(eq(schema.insurancePolicies.active, true));
  const rows = await getDb(d1)
    .select()
    .from(schema.insurancePolicies)
    .where(and(...conds))
    .all();
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId ?? uid,
    company: r.company,
    policyName: r.policyName,
    annualPremium: r.annualPremium,
    nextDueDate: r.nextDueDate,
    active: r.active,
    note: r.note,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
}

export async function createInsurancePolicy(
  d1: D1Database,
  userId: string,
  data: { company: string; policyName: string; annualPremium: number; nextDueDate?: string | null; note?: string | null },
): Promise<InsurancePolicy> {
  const uid = assertUserId(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await getDb(d1).insert(schema.insurancePolicies).values({
    id,
    userId: uid,
    company: data.company,
    policyName: data.policyName,
    annualPremium: data.annualPremium,
    nextDueDate: data.nextDueDate ?? null,
    active: true,
    note: data.note ?? null,
    createdAt: now,
    updatedAt: now,
  });
  return {
    id,
    userId: uid,
    company: data.company,
    policyName: data.policyName,
    annualPremium: data.annualPremium,
    nextDueDate: data.nextDueDate ?? null,
    active: true,
    note: data.note ?? null,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateInsurancePolicy(
  d1: D1Database,
  userId: string,
  id: string,
  patch: Record<string, unknown>,
): Promise<boolean> {
  const uid = assertUserId(userId);
  const safePatch = { ...patch, updatedAt: new Date().toISOString() };
  const res = await getDb(d1)
    .update(schema.insurancePolicies)
    .set(safePatch)
    .where(and(eq(schema.insurancePolicies.userId, uid), eq(schema.insurancePolicies.id, id)));
  return (res as { meta?: { changes?: number } }).meta?.changes !== 0;
}

export async function deleteInsurancePolicy(
  d1: D1Database,
  userId: string,
  id: string,
): Promise<boolean> {
  const uid = assertUserId(userId);
  const res = await getDb(d1)
    .delete(schema.insurancePolicies)
    .where(and(eq(schema.insurancePolicies.userId, uid), eq(schema.insurancePolicies.id, id)));
  return (res as { meta?: { changes?: number } }).meta?.changes !== 0;
}

// 找出過期或近 30 天到期的保單
export async function listUpcomingDuePolicies(
  d1: D1Database,
  userId: string,
  withinDays = 30,
): Promise<InsurancePolicy[]> {
  const all = await listInsurancePolicies(d1, userId, { activeOnly: true });
  const today = new Date();
  const horizon = new Date();
  horizon.setDate(horizon.getDate() + withinDays);
  return all.filter((p) => {
    if (!p.nextDueDate) return false;
    const due = new Date(p.nextDueDate);
    return due <= horizon;
  });
}
