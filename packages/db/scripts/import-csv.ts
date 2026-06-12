// One-off CSV import (2026-06-12):
//   - 5 個定期扣款 + 1 汽車保險 → fixed_expenses
//   - 6 筆壽險 → insurance_policies
// 全部 owner = f1e2n5g(同步日記的 owner)
//
// 用法:pnpm exec wrangler d1 execute erp-db --remote -c ../../workers/api/wrangler.jsonc --file=import-csv.sql
import { randomUUID } from 'crypto';

const UID = 'f1e2n5g';
const today = new Date().toISOString().slice(0, 10);

interface RecurringRow {
  name: string;
  monthlyTwd: number;
  category: 'subscription' | 'insurance';
  cadence: 'monthly' | 'yearly';
  paymentMethod: string;
  note?: string;
}

interface InsurancePolicyRow {
  company: string;
  policyName: string;
  annualPremium: number;
  nextDueDate: string;
}

// 來源:資產管理系統_20260318.csv L4-L9
const RECURRING: RecurringRow[] = [
  { name: 'World Gym',         monthlyTwd: 1188, category: 'subscription', cadence: 'monthly', paymentMethod: '遠東信用卡' },
  { name: '遠傳電信(99)',      monthlyTwd: 99,   category: 'subscription', cadence: 'monthly', paymentMethod: '台新信用卡' },
  { name: '遠傳電信(799)',     monthlyTwd: 799,  category: 'subscription', cadence: 'monthly', paymentMethod: '台新信用卡' },
  { name: 'Youtube Premium',   monthlyTwd: 303,  category: 'subscription', cadence: 'monthly', paymentMethod: '玉山信用卡' },
  { name: 'Google One',        monthlyTwd: 659,  category: 'subscription', cadence: 'monthly', paymentMethod: '玉山信用卡' },
  { name: '汽車丙式保險',      monthlyTwd: 1360, category: 'insurance',    cadence: 'yearly',  paymentMethod: '聯邦信用卡', note: '月攤 1,360 = 年繳 16,317 / 12' },
];

// 來源:資產管理系統_20260318.csv L14-L19
const POLICIES: InsurancePolicyRow[] = [
  { company: '遠雄人壽', policyName: '雄安心終身保險',          annualPremium: 565,    nextDueDate: '2026-09-17' },
  { company: '富邦人壽', policyName: '安富久久失能照護終身壽險', annualPremium: 23321,  nextDueDate: '2026-06-15' },
  { company: '元大人壽', policyName: '幸扶一生雙重照護終身保險', annualPremium: 9726,   nextDueDate: '2025-12-10' },
  { company: '全球人壽', policyName: '醫卡照85重大傷病定期健康', annualPremium: 10940,  nextDueDate: '2026-06-14' },
  { company: '台灣人壽', policyName: '新福滿人生終身壽險',      annualPremium: 10392,  nextDueDate: '2026-06-14' },
  { company: '台灣人壽', policyName: '好易寶一年定期壽險',      annualPremium: 3430,   nextDueDate: '2026-06-14' },
];

function esc(s: string | null | undefined): string {
  if (s == null) return 'NULL';
  return `'${String(s).replace(/'/g, "''")}'`;
}

const lines: string[] = [];
lines.push('BEGIN TRANSACTION;');

// 1. fixed_expenses (此表沒有 updated_at 欄位)
for (const r of RECURRING) {
  const id = randomUUID();
  const amount = r.monthlyTwd;
  const note = r.note ?? `扣款:${r.paymentMethod}`;
  lines.push(
    `INSERT INTO fixed_expenses (id,user_id,name,amount,currency,cadence,category,target_person,active,note,created_at) VALUES (${esc(id)},${esc(UID)},${esc(r.name)},${amount},'TWD',${esc(r.cadence)},${esc(r.category)},'self',1,${esc(note)},${esc(today)});`
  );
}

// 2. insurance_policies
for (const p of POLICIES) {
  const id = randomUUID();
  lines.push(
    `INSERT INTO insurance_policies (id,user_id,company,policy_name,annual_premium,next_due_date,active,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},${esc(p.company)},${esc(p.policyName)},${p.annualPremium},${esc(p.nextDueDate)},1,${esc(today)},${esc(today)});`
  );
}

lines.push('COMMIT;');
lines.push(`-- Total recurring: ${RECURRING.length} rows`);
lines.push(`-- Total policies: ${POLICIES.length} rows`);

console.log(lines.join('\n'));
