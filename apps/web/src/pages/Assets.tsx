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
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-2xl font-semibold">資產</h2>
        <button
          onClick={() => {
            setDraft(emptyDraft());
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
              <th className="text-left px-4 py-2">類別</th>
              <th className="text-right px-4 py-2">成本</th>
              <th className="text-right px-4 py-2">現值</th>
              <th className="text-right px-4 py-2">損益</th>
              <th className="text-right px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {assets.map((a) => {
              const pnl = a.currentValue - a.cost;
              return (
                <tr key={a.id} className="border-t border-slate-100">
                  <td className="px-4 py-2 font-medium">{a.name}</td>
                  <td className="px-4 py-2 text-slate-600">
                    {CATEGORIES.find((c) => c.value === a.category)?.label ?? a.category}
                  </td>
                  <td className="px-4 py-2 text-right font-mono">
                    {formatTwd(a.cost)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono">
                    {formatTwd(a.currentValue)}
                  </td>
                  <td
                    className={`px-4 py-2 text-right font-mono ${
                      pnl >= 0 ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {pnl >= 0 ? '+' : ''}
                    {formatTwd(pnl)}
                  </td>
                  <td className="px-4 py-2 text-right">
                    <button
                      onClick={() => {
                        setDraft(a);
                        setOpen(true);
                      }}
                      className="text-xs text-slate-500 hover:text-slate-900 mr-2"
                    >
                      編輯
                    </button>
                    <button
                      onClick={() => del(a.id)}
                      className="text-xs text-red-500 hover:text-red-700"
                    >
                      刪除
                    </button>
                  </td>
                </tr>
              );
            })}
            {assets.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  尚未建立任何資產
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={draft.id ? '編輯資產' : '新增資產'}>
        <div className="space-y-3">
          <Field label="名稱 *">
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
              autoFocus
            />
          </Field>
          <Field label="類別 *">
            <select
              value={draft.category}
              onChange={(e) =>
                setDraft({ ...draft, category: e.target.value as AssetCategory })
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
          <div className="grid grid-cols-2 gap-3">
            <Field label="成本">
              <input
                type="number"
                step="0.01"
                value={draft.cost}
                onChange={(e) => setDraft({ ...draft, cost: Number(e.target.value) })}
                className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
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
                className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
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
              className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm"
            />
          </Field>
          <Field label="備註">
            <input
              value={draft.note ?? ''}
              onChange={(e) => setDraft({ ...draft, note: e.target.value || null })}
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