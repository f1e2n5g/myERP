import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatTwd } from '../lib/format';
import Modal from '../components/Modal';
import type { Asset, AssetCategory } from '@erp/types';

const CATEGORIES: { value: AssetCategory; label: string }[] = [
  { value: 'real_estate', label: '不動產' },
  { value: 'vehicle', label: '車輛' },
  { value: 'valuable', label: '貴重物品' },
  { value: 'account', label: '帳戶' },
  { value: 'investment', label: '投資' },
  { value: 'stock_tw', label: '台股' },
  { value: 'etf', label: 'ETF' },
  { value: 'crypto', label: '加密貨幣' },
  { value: 'insurance', label: '儲蓄險/定存' },
  { value: 'fixed_expense', label: '固定開銷' },
  { value: 'other', label: '其他' },
];


const emptyDraft = (): Asset => ({
  id: '',
  name: '',
  category: 'real_estate',
  cost: 0,
  acquiredAt: '',
  currentValue: 0,
  note: null,
  createdAt: '',
  updatedAt: '',
});

export default function Assets() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Asset>(emptyDraft());

  const reload = () =>
    api<{ data: Asset[] }>('/api/assets')
      .then((r) => setAssets(r.data))
      .catch((e) => setError(String(e)));

  useEffect(() => {
    reload();
  }, []);

  const save = async () => {
    if (!draft.name) return;
    const body = {
      name: draft.name,
      category: draft.category,
      cost: Number(draft.cost),
      acquiredAt: draft.acquiredAt || null,
      currentValue: Number(draft.currentValue),
      note: draft.note || null,
    };
    try {
      if (draft.id) {
        await api(`/api/assets/${draft.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      } else {
        await api('/api/assets', { method: 'POST', body: JSON.stringify(body) });
      }
      setOpen(false);
      setDraft(emptyDraft());
      reload();
    } catch (e) {
      setError(String(e));
    }
  };

  const del = async (id: string) => {
    if (!confirm('刪除此資產?')) return;
    try {
      await api(`/api/assets/${id}`, { method: 'DELETE' });
      reload();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-800">資產</h2>
        <button
          onClick={() => {
            setDraft(emptyDraft());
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
                <th className="text-left px-4 py-3 text-xs font-medium text-slate-500">類別</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-slate-500">成本</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-slate-500">現值</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-slate-500">損益</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-slate-500"></th>
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => {
                const pnl = a.currentValue - a.cost;
                return (
                  <tr key={a.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/50 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-800">{a.name}</td>
                    <td className="px-4 py-3">
                      <span className="badge bg-slate-100 text-slate-600">
                        {CATEGORIES.find((c) => c.value === a.category)?.label ?? a.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">
                      {formatTwd(a.cost)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-slate-800">
                      {formatTwd(a.currentValue)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-medium ${
                        pnl >= 0 ? 'text-emerald-600' : 'text-red-500'
                      }`}
                    >
                      {pnl >= 0 ? '+' : ''}
                      {formatTwd(pnl)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => {
                            setDraft(a);
                            setOpen(true);
                          }}
                          className="btn-ghost text-xs px-2 py-1"
                        >
                          編輯
                        </button>
                        <button
                          onClick={() => del(a.id)}
                          className="btn-danger text-xs px-2 py-1"
                        >
                          刪除
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {assets.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400 text-sm">
                    尚未建立任何資產
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={draft.id ? '編輯資產' : '新增資產'}>
        <div className="space-y-4">
          <Field label="名稱 *">
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="input"
              autoFocus
            />
          </Field>
          <Field label="類別 *">
            <select
              value={draft.category}
              onChange={(e) =>
                setDraft({ ...draft, category: e.target.value as AssetCategory })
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
          <div className="grid grid-cols-2 gap-4">
            <Field label="成本">
              <input
                type="number"
                step="0.01"
                value={draft.cost}
                onChange={(e) => setDraft({ ...draft, cost: Number(e.target.value) })}
                className="input font-mono"
              />
            </Field>
            <Field label="現值 *">
              <input
                type="number"
                step="0.01"
                value={draft.currentValue}
                onChange={(e) =>
                  setDraft({ ...draft, currentValue: Number(e.target.value) })
                }
                className="input font-mono"
              />
            </Field>
          </div>
          <Field label="取得日期">
            <input
              type="date"
              value={draft.acquiredAt ?? ''}
              onChange={(e) =>
                setDraft({ ...draft, acquiredAt: e.target.value || '' })
              }
              className="input"
            />
          </Field>
          <Field label="備註">
            <input
              value={draft.note ?? ''}
              onChange={(e) => setDraft({ ...draft, note: e.target.value || null })}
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
