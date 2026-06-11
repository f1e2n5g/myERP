import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatTwd } from '../lib/format';
import Modal from '../components/Modal';
import type { Account, AccountType, Currency } from '@erp/types';

const CURRENCIES: Currency[] = ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP'];
const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: 'checking', label: '支票' },
  { value: 'savings', label: '活存/定存' },
  { value: 'credit', label: '信用卡' },
  { value: 'cash', label: '現金' },
  { value: 'investment', label: '投資帳戶' },
];

export default function Accounts() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Partial<Account>>({});

  const reload = () =>
    api<{ data: Account[] }>('/api/accounts')
      .then((r) => setAccounts(r.data))
      .catch((e) => setError(String(e)));

  useEffect(() => {
    reload();
  }, []);

  const submit = async () => {
    if (!draft.name || !draft.currency || !draft.type) return;
    try {
      await api('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          name: draft.name,
          bank: draft.bank ?? null,
          currency: draft.currency,
          type: draft.type,
          balance: Number(draft.balance ?? 0),
        }),
      });
      setOpen(false);
      setDraft({});
      reload();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-800">帳戶</h2>
        <button
          onClick={() => {
            setDraft({ currency: 'TWD', type: 'savings', balance: 0 });
            setOpen(true);
          }}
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

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">名稱</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">銀行</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">幣別</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">類型</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-slate-500">餘額</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/50 transition-colors">
                  <td className="px-4 py-3 font-medium text-slate-800">{a.name}</td>
                  <td className="px-4 py-3 text-slate-500">{a.bank ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className="badge bg-slate-100 text-slate-600 font-mono">{a.currency}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {ACCOUNT_TYPES.find((t) => t.value === a.type)?.label ?? a.type}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-medium text-slate-800">
                    {formatTwd(a.balance)}
                  </td>
                </tr>
              ))}
              {accounts.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400 text-sm">
                    尚未建立任何帳戶
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="新增帳戶">
        <div className="space-y-4">
          <Field label="名稱 *">
            <input
              value={draft.name ?? ''}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="input"
              autoFocus
              placeholder="例: 中國信託"
            />
          </Field>
          <Field label="銀行">
            <input
              value={draft.bank ?? ''}
              onChange={(e) => setDraft({ ...draft, bank: e.target.value || null })}
              className="input"
              placeholder="選填"
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="幣別 *">
              <select
                value={draft.currency ?? 'TWD'}
                onChange={(e) =>
                  setDraft({ ...draft, currency: e.target.value as Currency })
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
            <Field label="類型 *">
              <select
                value={draft.type ?? 'savings'}
                onChange={(e) =>
                  setDraft({ ...draft, type: e.target.value as AccountType })
                }
                className="select"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="初始餘額">
            <input
              type="number"
              step="0.01"
              value={draft.balance ?? 0}
              onChange={(e) =>
                setDraft({ ...draft, balance: Number(e.target.value) })
              }
              className="input font-mono"
            />
          </Field>
          <div className="flex gap-2 justify-end pt-2 border-t border-slate-100">
            <button onClick={() => setOpen(false)} className="btn-secondary">
              取消
            </button>
            <button
              onClick={submit}
              disabled={!draft.name}
              className="btn-primary"
            >
              儲存
            </button>
          </div>
        </div>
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
