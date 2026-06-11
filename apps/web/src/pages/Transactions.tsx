import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatTwd } from '../lib/format';
import Modal from '../components/Modal';
import type { Transaction, TransactionCategory, Currency, TransactionDirection } from '@erp/types';

const CATEGORIES: { value: TransactionCategory; label: string }[] = [
  { value: 'salary', label: '薪資' },
  { value: 'food', label: '餐飲' },
  { value: 'transport', label: '交通' },
  { value: 'housing', label: '住房' },
  { value: 'utilities', label: '水電網路' },
  { value: 'entertainment', label: '娛樂' },
  { value: 'health', label: '醫療' },
  { value: 'shopping', label: '購物' },
  { value: 'transfer', label: '轉帳' },
  { value: 'investment', label: '投資' },
  { value: 'tax', label: '稅務' },
  { value: 'other', label: '其他' },
];

const CURRENCIES: Currency[] = ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP'];

const today = () => new Date().toISOString().slice(0, 10);

export default function Transactions() {
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [open, setOpen] = useState(false);

  const reload = () =>
    api<{ data: Transaction[] }>('/api/transactions?limit=50')
      .then((r) => setTxs(r.data))
      .catch((e) => setError(String(e)));

  useEffect(() => {
    reload();
    api<{ data: Array<{ id: string; name: string }> }>('/api/accounts')
      .then((r) => setAccounts(r.data.map((a) => ({ id: a.id, name: a.name }))))
      .catch(() => {});
  }, []);

  const newDraft = (): Transaction => ({
    id: '',
    accountId: accounts[0]?.id ?? '',
    date: today(),
    amount: 0,
    currency: 'TWD',
    direction: 'expense',
    category: 'food',
    merchant: null,
    note: null,
    createdAt: '',
  });

  const save = async () => {
    if (!editing || !editing.accountId || !editing.amount || !editing.date) return;
    const body = {
      accountId: editing.accountId,
      date: editing.date,
      amount: Math.abs(Number(editing.amount)),
      currency: editing.currency,
      direction: editing.direction,
      category: editing.category,
      merchant: editing.merchant || null,
      note: editing.note || null,
    };
    try {
      if (editing.id) {
        await api(`/api/transactions/${editing.id}`, { method: 'DELETE' });
      }
      await api('/api/transactions', { method: 'POST', body: JSON.stringify(body) });
      setOpen(false);
      setEditing(null);
      reload();
    } catch (e) {
      setError(String(e));
    }
  };

  const del = async (id: string) => {
    if (!confirm('刪除此交易?')) return;
    try {
      await api(`/api/transactions/${id}`, { method: 'DELETE' });
      reload();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-800">交易</h2>
        <button
          onClick={() => {
            setEditing(newDraft());
            setOpen(true);
          }}
          disabled={accounts.length === 0}
          className="btn-primary"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          新增
        </button>
      </div>
      {error && (
        <div className="p-3 bg-red-50 border border-red-200/80 rounded-lg text-sm text-red-700 animate-fade-in">
          {error}
        </div>
      )}
      {accounts.length === 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200/80 rounded-lg text-sm text-amber-700">
          請先建立至少一個帳戶
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">日期</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">帳戶</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">分類</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">商家</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-slate-500">金額</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">備註</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-slate-500"></th>
              </tr>
            </thead>
            <tbody>
              {txs.map((t) => (
                <tr key={t.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/50 transition-colors">
                  <td className="px-4 py-3 font-mono text-slate-600 text-xs">{t.date}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {accounts.find((a) => a.id === t.accountId)?.name ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className="badge bg-slate-100 text-slate-600">
                      {CATEGORIES.find((c) => c.value === t.category)?.label ?? t.category}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{t.merchant ?? '—'}</td>
                  <td
                    className={`px-4 py-3 text-right font-mono font-medium ${
                      t.direction === 'income'
                        ? 'text-emerald-600'
                        : t.direction === 'expense'
                          ? 'text-red-500'
                          : 'text-slate-500'
                    }`}
                  >
                    {t.direction === 'income' ? '+' : t.direction === 'expense' ? '-' : ''}
                    {formatTwd(t.amount)}
                  </td>
                  <td className="px-4 py-3 text-slate-400 text-xs">{t.note ?? '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => del(t.id)}
                      className="btn-danger text-xs px-2 py-1"
                    >
                      刪除
                    </button>
                  </td>
                </tr>
              ))}
              {txs.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400 text-sm">
                    尚無交易紀錄
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="新增交易">
        {editing && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <Field label="日期 *">
                <input
                  type="date"
                  value={editing.date}
                  onChange={(e) => setEditing({ ...editing, date: e.target.value })}
                  className="input"
                />
              </Field>
              <Field label="帳戶 *">
                <select
                  value={editing.accountId}
                  onChange={(e) => setEditing({ ...editing, accountId: e.target.value })}
                  className="select"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="方向 *">
                <select
                  value={editing.direction}
                  onChange={(e) =>
                    setEditing({ ...editing, direction: e.target.value as TransactionDirection })
                  }
                  className="select"
                >
                  <option value="expense">支出</option>
                  <option value="income">收入</option>
                  <option value="transfer">轉帳</option>
                </select>
              </Field>
              <Field label="分類 *">
                <select
                  value={editing.category}
                  onChange={(e) =>
                    setEditing({ ...editing, category: e.target.value as TransactionCategory })
                  }
                  className="select"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="金額 *">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editing.amount}
                  onChange={(e) =>
                    setEditing({ ...editing, amount: Number(e.target.value) })
                  }
                  className="input font-mono"
                />
              </Field>
              <Field label="幣別 *">
                <select
                  value={editing.currency}
                  onChange={(e) =>
                    setEditing({ ...editing, currency: e.target.value as Currency })
                  }
                  className="select"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="商家">
              <input
                value={editing.merchant ?? ''}
                onChange={(e) =>
                  setEditing({ ...editing, merchant: e.target.value || null })
                }
                className="input"
                placeholder="選填"
              />
            </Field>
            <Field label="備註">
              <input
                value={editing.note ?? ''}
                onChange={(e) =>
                  setEditing({ ...editing, note: e.target.value || null })
                }
                className="input"
                placeholder="選填"
              />
            </Field>
            <div className="flex gap-2 justify-end pt-2 border-t border-slate-100">
              <button onClick={() => setOpen(false)} className="btn-secondary">
                取消
              </button>
              <button
                onClick={save}
                disabled={!editing.accountId || !editing.amount}
                className="btn-primary"
              >
                儲存
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}
