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
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-2xl font-semibold">帳戶</h2>
        <button
          onClick={() => {
            setDraft({ currency: 'TWD', type: 'savings', balance: 0 });
            setOpen(true);
          }}
          className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded-md hover:bg-slate-800"
        >
          + 新增
        </button>
      </div>
      {error && <p className="text-sm text-red-600 mb-2">{error}</p>}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="text-left px-4 py-2">名稱</th>
              <th className="text-left px-4 py-2">銀行</th>
              <th className="text-left px-4 py-2">幣別</th>
              <th className="text-left px-4 py-2">類型</th>
              <th className="text-right px-4 py-2">餘額</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id} className="border-t border-slate-100">
                <td className="px-4 py-2 font-medium">{a.name}</td>
                <td className="px-4 py-2 text-slate-600">{a.bank ?? '—'}</td>
                <td className="px-4 py-2 text-slate-600">{a.currency}</td>
                <td className="px-4 py-2 text-slate-600">
                  {ACCOUNT_TYPES.find((t) => t.value === a.type)?.label ?? a.type}
                </td>
                <td className="px-4 py-2 text-right font-mono">
                  {formatTwd(a.balance)}
                </td>
              </tr>
            ))}
            {accounts.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                  尚未建立任何帳戶
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="新增帳戶">
        <div className="space-y-3">
          <Field label="名稱 *">
            <input
              value={draft.name ?? ''}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
              autoFocus
            />
          </Field>
          <Field label="銀行">
            <input
              value={draft.bank ?? ''}
              onChange={(e) => setDraft({ ...draft, bank: e.target.value || null })}
              className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="幣別 *">
              <select
                value={draft.currency ?? 'TWD'}
                onChange={(e) =>
                  setDraft({ ...draft, currency: e.target.value as Currency })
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
            <Field label="類型 *">
              <select
                value={draft.type ?? 'savings'}
                onChange={(e) =>
                  setDraft({ ...draft, type: e.target.value as AccountType })
                }
                className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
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
              onClick={submit}
              disabled={!draft.name}
              className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded-md disabled:opacity-50"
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
      <span className="block text-xs text-slate-600 mb-1">{label}</span>
      {children}
    </label>
  );
}