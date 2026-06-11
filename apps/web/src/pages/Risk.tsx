import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatTwd } from '../lib/format';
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
        <h2 className="text-2xl font-semibold">風控告警</h2>
        <label className="text-sm text-slate-600 flex items-center gap-2">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => setShowAll(e.target.checked)}
          />
          顯示已確認
        </label>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        {alerts.length === 0 && (
          <p className="p-6 text-center text-slate-400 text-sm">目前沒有告警</p>
        )}
        {alerts.map((a) => (
          <div
            key={a.id}
            className={`p-3 flex items-start justify-between gap-3 ${
              a.severity === 'critical'
                ? 'bg-red-50'
                : a.severity === 'warn'
                  ? 'bg-amber-50'
                  : ''
            }`}
          >
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span
                  className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                    a.severity === 'critical'
                      ? 'bg-red-200 text-red-900'
                      : a.severity === 'warn'
                        ? 'bg-amber-200 text-amber-900'
                        : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {a.severity.toUpperCase()}
                </span>
                <span className="text-xs text-slate-500 font-mono">{a.rule}</span>
                <span className="text-xs text-slate-400">
                  {new Date(a.ts).toLocaleString('zh-TW')}
                </span>
              </div>
              <p className="text-sm">{a.message}</p>
            </div>
            {!a.acknowledged && (
              <button
                onClick={() => ack(a.id)}
                className="text-xs px-2 py-1 text-slate-600 hover:bg-slate-200 rounded"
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
