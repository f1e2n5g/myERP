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
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-2xl font-semibold">交易</h2>
        <button
          onClick={() => {
            setEditing(newDraft());
            setOpen(true);
          }}
          disabled={accounts.length === 0}
          className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded-md hover:bg-slate-800 disabled:opacity-50"
        >
          + 新增
        </button>
      </div>
      {error && <p className="text-sm text-red-600 mb-2">{error}</p>}
      {accounts.length === 0 && (
        <p className="text-sm text-amber-700 mb-2">請先建立至少一個帳戶</p>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="text-left px-4 py-2">日期</th>
              <th className="text-left px-4 py-2">帳戶</th>
              <th className="text-left px-4 py-2">分類</th>
              <th className="text-left px-4 py-2">商家</th>
              <th className="text-right px-4 py-2">金額</th>
              <th className="text-left px-4 py-2">備註</th>
              <th className="text-right px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {txs.map((t) => (
              <tr key={t.id} className="border-t border-slate-100">
                <td className="px-4 py-2 font-mono">{t.date}</td>
                <td className="px-4 py-2 text-slate-600">
                  {accounts.find((a) => a.id === t.accountId)?.name ?? '—'}
                </td>
                <td className="px-4 py-2 text-slate-600">
                  {CATEGORIES.find((c) => c.value === t.category)?.label ?? t.category}
                </td>
                <td className="px-4 py-2">{t.merchant ?? '—'}</td>
                <td
                  className={`px-4 py-2 text-right font-mono ${
                    t.direction === 'income'
                      ? 'text-emerald-600'
                      : t.direction === 'expense'
                        ? 'text-red-600'
                        : 'text-slate-500'
                  }`}
                >
                  {t.direction === 'income' ? '+' : t.direction === 'expense' ? '-' : ''}
                  {formatTwd(t.amount)}
                </td>
                <td className="px-4 py-2 text-slate-500">{t.note ?? '—'}</td>
                <td className="px-4 py-2 text-right">
                  <button
                    onClick={() => del(t.id)}
                    className="text-xs text-red-500 hover:text-red-700"
                  >
                    刪除
                  </button>
                </td>
              </tr>
            ))}
            {txs.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                  尚無交易紀錄
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="新增交易">
        {editing && (
          <div className="space-y-3">
            <Field label="日期 *">
              <input
                type="date"
                value={editing.date}
                onChange={(e) => setEditing({ ...editing, date: e.target.value })}
                className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
              />
            </Field>
            <Field label="帳戶 *">
              <select
                value={editing.accountId}
                onChange={(e) => setEditing({ ...editing, accountId: e.target.value })}
                className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="方向 *">
                <select
                  value={editing.direction}
                  onChange={(e) =>
                    setEditing({ ...editing, direction: e.target.value as TransactionDirection })
                  }
                  className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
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
                  className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="金額 *">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editing.amount}
                  onChange={(e) =>
                    setEditing({ ...editing, amount: Number(e.target.value) })
                  }
                  className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
                />
              </Field>
              <Field label="幣別 *">
                <select
                  value={editing.currency}
                  onChange={(e) =>
                    setEditing({ ...editing, currency: e.target.value as Currency })
                  }
                  className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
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
                className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
              />
            </Field>
            <Field label="備註">
              <input
                value={editing.note ?? ''}
                onChange={(e) =>
                  setEditing({ ...editing, note: e.target.value || null })
                }
                className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
              />
            </Field>
            <div className="flex gap-2 justify-end pt-2">
              <button
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 text-sm text-slate-600"
              >
                取消
              </button>
              <button
                onClick={save}
                disabled={!editing.accountId || !editing.amount}
                className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded-md disabled:opacity-50"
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
      <span className="block text-xs text-slate-600 mb-1">{label}</span>
      {children}
    </label>
  );
}