import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useI18n } from '../i18n';
import Modal from '../components/Modal';
import Icon from '../components/Icon';

type Currency = 'TWD' | 'USD' | 'JPY' | 'CNY' | 'HKD';
type Cadence = 'monthly' | 'quarterly' | 'yearly' | 'once';
type Category = 'insurance' | 'rent' | 'subscription' | 'remittance' | 'utility' | 'other';

interface FixedExpense {
  id: string;
  name: string;
  amount: number;
  currency: Currency;
  cadence: Cadence;
  category: Category;
  dueDay: number | null;
  nextDueDate: string | null;
  targetPerson: 'self' | 'partner' | 'family' | 'other';
  active: boolean;
  note: string | null;
  createdAt: string;
}

const fmtMoney = (n: number, ccy: Currency) =>
  new Intl.NumberFormat('zh-TW', { style: 'currency', currency: ccy, maximumFractionDigits: 0 }).format(n);

const CURRENCIES: Currency[] = ['TWD', 'USD', 'JPY', 'CNY', 'HKD'];
const CADENCES: Cadence[] = ['monthly', 'quarterly', 'yearly', 'once'];
const CATEGORIES: Category[] = ['insurance', 'rent', 'subscription', 'remittance', 'utility', 'other'];

export default function FixedExpenses() {
  const { t } = useI18n();
  const [expenses, setExpenses] = useState<FixedExpense[]>([]);
  const [editing, setEditing] = useState<FixedExpense | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await api<{ data: FixedExpense[] }>('/api/fixed-expenses');
      // 排序:啟用先,同類型按名稱
      const sorted = [...r.data].sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        if (a.category !== b.category) return a.category.localeCompare(b.category);
        return a.name.localeCompare(b.name);
      });
      setExpenses(sorted);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { reload(); }, []);
  useEffect(() => {
    const h = () => reload();
    window.addEventListener('erp:devuser-changed', h);
    return () => window.removeEventListener('erp:devuser-changed', h);
  }, []);

  const save = async (body: Partial<FixedExpense>, id?: string) => {
    setError(null);
    try {
      if (id) {
        const ok = await api<{ ok: boolean }>(`/api/fixed-expenses/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        if (!ok.ok) throw new Error('update failed');
      } else {
        await api(`/api/fixed-expenses`, { method: 'POST', body: JSON.stringify(body) });
      }
      setEditing(null);
      setCreating(false);
      await reload();
    } catch (e) {
      setError(String(e));
    }
  };

  const remove = async (e: FixedExpense) => {
    if (!confirm(t('fixed.confirmDelete', { name: e.name }))) return;
    try {
      await api(`/api/fixed-expenses/${e.id}`, { method: 'DELETE' });
      await reload();
    } catch (err) {
      setError(String(err));
    }
  };

  // 統計
  const monthlyTwd = expenses
    .filter((e) => e.active)
    .reduce((s, e) => {
      const ntd = e.currency === 'TWD' ? e.amount : e.currency === 'USD' ? e.amount * 31.5 : e.amount;
      const monthly = e.cadence === 'monthly' ? ntd : e.cadence === 'quarterly' ? ntd / 3 : e.cadence === 'yearly' ? ntd / 12 : 0;
      return s + monthly;
    }, 0);
  const yearlyTwd = monthlyTwd * 12;
  const activeCount = expenses.filter((e) => e.active).length;

  // 分組 by category
  const grouped: Record<Category, FixedExpense[]> = {
    insurance: [], rent: [], subscription: [], remittance: [], utility: [], other: [],
  };
  for (const e of expenses) {
    if (grouped[e.category]) grouped[e.category].push(e);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Icon name="exchange" className="w-5 h-5 text-brand-600" />
          {t('fixed.title')}
        </h2>
        <button onClick={() => setCreating(true)} className="btn-primary flex items-center gap-1.5">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {t('fixed.add')}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('fixed.stats.monthly')}</div>
          <div className="text-2xl font-semibold text-slate-800 mt-1">{fmtMoney(monthlyTwd, 'TWD')}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('fixed.stats.yearly')}</div>
          <div className="text-2xl font-semibold text-slate-800 mt-1">{fmtMoney(yearlyTwd, 'TWD')}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('fixed.stats.active')}</div>
          <div className="text-2xl font-semibold text-slate-800 mt-1">{activeCount}</div>
        </div>
      </div>

      {error && <div className="card p-3 border-rose-200 bg-rose-50 text-rose-700 text-sm">{error}</div>}

      {loading && expenses.length === 0 ? (
        <div className="card p-8 text-center text-slate-400 text-sm">{t('common.loading')}</div>
      ) : expenses.length === 0 ? (
        <div className="card p-8 text-center text-slate-400 text-sm">{t('fixed.empty')}</div>
      ) : (
        <div className="space-y-4">
          {CATEGORIES.map((cat) => {
            const list = grouped[cat];
            if (list.length === 0) return null;
            const subTotal = list.filter((e) => e.active).reduce((s, e) => s + e.amount, 0);
            return (
              <div key={cat}>
                <div className="flex items-center justify-between mb-2 px-1">
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide">
                    {t(`fixed.cat.${cat}`)}
                  </h3>
                  <span className="text-xs text-slate-400">
                    {list.length} 筆 · {fmtMoney(subTotal, 'TWD')}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {list.map((e) => (
                    <article
                      key={e.id}
                      className={`card p-3 flex items-center justify-between gap-3 ${!e.active ? 'opacity-60' : ''}`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-slate-800 truncate">{e.name}</span>
                          {e.dueDay && (
                            <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                              {t('fixed.dueDay', { day: e.dueDay })}
                            </span>
                          )}
                          {!e.active && (
                            <span className="text-[10px] text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded">
                              {t('fixed.inactive')}
                            </span>
                          )}
                        </div>
                        {e.note && <div className="text-xs text-slate-400 mt-0.5 truncate">{e.note}</div>}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold text-slate-800">{fmtMoney(e.amount, e.currency)}</div>
                        <div className="text-[10px] text-slate-400">{t(`fixed.cadence.${e.cadence}`)}</div>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <button onClick={() => setEditing(e)} className="btn-ghost text-xs">
                          {t('insurance.edit')}
                        </button>
                        <button onClick={() => remove(e)} className="btn-danger text-xs">
                          {t('insurance.delete')}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(editing || creating) && (
        <Editor
          initial={editing ?? {
            id: '', name: '', amount: 0, currency: 'TWD', cadence: 'monthly', category: 'subscription',
            dueDay: null, nextDueDate: null, targetPerson: 'self', active: true, note: null, createdAt: '',
          }}
          onSave={(body) => save(body, editing?.id)}
          onCancel={() => { setEditing(null); setCreating(false); }}
        />
      )}
    </div>
  );
}

function Editor({
  initial,
  onSave,
  onCancel,
}: {
  initial: FixedExpense;
  onSave: (e: Partial<FixedExpense>) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [d, setD] = useState({
    name: initial.name ?? '',
    amount: initial.amount ?? 0,
    currency: initial.currency ?? 'TWD',
    cadence: initial.cadence ?? 'monthly',
    category: initial.category ?? 'subscription',
    dueDay: initial.dueDay ?? null,
    targetPerson: initial.targetPerson ?? 'self',
    active: initial.active ?? true,
    note: initial.note ?? '',
  });
  const isEdit = initial.id !== '';
  const submit = async () => {
    if (!d.name.trim() || d.amount <= 0) return;
    await onSave({
      name: d.name.trim(),
      amount: Number(d.amount),
      currency: d.currency,
      cadence: d.cadence,
      category: d.category,
      dueDay: d.dueDay,
      targetPerson: d.targetPerson,
      active: d.active,
      note: d.note || null,
    });
  };
  return (
    <Modal open onClose={onCancel} title={isEdit ? t('fixed.editTitle') : t('fixed.addTitle')}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <label className="col-span-2 block">
            <span className="label">{t('fixed.field.name')}</span>
            <input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} className="input" />
          </label>
          <label className="block">
            <span className="label">{t('fixed.field.dueDay')}</span>
            <input type="number" min="1" max="31" value={d.dueDay ?? ''} onChange={(e) => setD({ ...d, dueDay: e.target.value ? Number(e.target.value) : null })} className="input" />
          </label>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <label className="block">
            <span className="label">{t('fixed.field.amount')}</span>
            <input type="number" min="0" value={d.amount} onChange={(e) => setD({ ...d, amount: Number(e.target.value) })} className="input" />
          </label>
          <label className="block">
            <span className="label">{t('fixed.field.currency')}</span>
            <select value={d.currency} onChange={(e) => setD({ ...d, currency: e.target.value as Currency })} className="input">
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">{t('fixed.field.cadence')}</span>
            <select value={d.cadence} onChange={(e) => setD({ ...d, cadence: e.target.value as Cadence })} className="input">
              {CADENCES.map((c) => <option key={c} value={c}>{t(`fixed.cadence.${c}`)}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">{t('fixed.field.category')}</span>
            <select value={d.category} onChange={(e) => setD({ ...d, category: e.target.value as Category })} className="input">
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`fixed.cat.${c}`)}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 mt-6">
            <input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} className="rounded" />
            <span className="text-sm text-slate-700">{t('fixed.field.active')}</span>
          </label>
        </div>
        <label className="block">
          <span className="label">{t('fixed.field.note')}</span>
          <textarea value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} className="input" rows={2} />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onCancel} className="btn-secondary">{t('common.cancel')}</button>
          <button onClick={submit} className="btn-primary">{t('common.confirm')}</button>
        </div>
      </div>
    </Modal>
  );
}
