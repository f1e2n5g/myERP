import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { RiskAlert } from '@erp/types';

export default function Risk() {
  const [alerts, setAlerts] = useState<RiskAlert[]>([]);
  const [showAll, setShowAll] = useState(false);

  const reload = () =>
    api<{ data: RiskAlert[] }>(
      `/api/risk/alerts?acknowledged=${showAll ? '' : 'false'}`,
    ).then((r) => setAlerts(r.data));

  useEffect(() => {
    reload();
  }, [showAll]);

  const ack = async (id: string) => {
    await api(`/api/risk/alerts/${id}/ack`, { method: 'POST' });
    reload();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-800">風控告警</h2>
        <label className="text-sm text-slate-600 flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => setShowAll(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          顯示已確認
        </label>
      </div>

      <div className="card divide-y divide-slate-100">
        {alerts.length === 0 && (
          <div className="p-8 text-center text-slate-400 text-sm">
            目前沒有告警
          </div>
        )}
        {alerts.map((a) => (
          <div
            key={a.id}
            className={`px-4 py-3 flex items-start justify-between gap-3 transition-colors ${
              a.severity === 'critical'
                ? 'bg-red-50/60'
                : a.severity === 'warn'
                  ? 'bg-amber-50/60'
                  : ''
            }`}
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span
                  className={`badge ${
                    a.severity === 'critical'
                      ? 'bg-red-100 text-red-700'
                      : a.severity === 'warn'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {a.severity.toUpperCase()}
                </span>
                <span className="text-xs text-slate-400 font-mono">{a.rule}</span>
                <span className="text-xs text-slate-400">
                  {new Date(a.ts).toLocaleString('zh-TW')}
                </span>
              </div>
              <p className="text-sm text-slate-700">{a.message}</p>
            </div>
            {!a.acknowledged && (
              <button
                onClick={() => ack(a.id)}
                className="btn-ghost text-xs px-2 py-1 shrink-0"
              >
                標記已讀
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
