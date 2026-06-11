import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatSigned } from '../lib/format';
import type { Position, OptionLeg } from '@erp/types';

interface PositionWithLegs extends Position {
  legs: OptionLeg[];
}

export default function Positions() {
  const [positions, setPositions] = useState<PositionWithLegs[]>([]);
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const reload = () =>
    api<{ data: Position[] }>('/api/positions')
      .then(async (r) => {
        const detail = await Promise.all(
          r.data.map((p) =>
            api<{ data: PositionWithLegs }>(`/api/positions/${p.id}`).then(
              (x) => x.data,
            ),
          ),
        );
        setPositions(detail);
      })
      .catch((e) => setMsg(`載入失敗: ${String(e)}`));

  useEffect(() => {
    reload();
  }, []);

  const onCreate = async () => {
    const symbol = prompt('標的代號 (e.g. AAPL)');
    if (!symbol) return;
    const strategy = prompt(
      '策略 (long_call / long_put / vertical_spread / iron_condor / custom)',
      'long_call',
    );
    if (!strategy) return;
    const strikeStr = prompt('履約價');
    if (!strikeStr) return;
    const expiry = prompt('到期日 (YYYY-MM-DD)');
    if (!expiry) return;
    const premiumStr = prompt('權利金 (per share)');
    if (!premiumStr) return;
    const action = (prompt('買/賣 (buy/sell)', 'buy') ?? 'buy') as 'buy' | 'sell';
    const type = (prompt('call/put', 'call') ?? 'call') as 'call' | 'put';

    await api('/api/positions', {
      method: 'POST',
      body: JSON.stringify({
        symbol: symbol.toUpperCase(),
        strategy,
        openedAt: new Date().toISOString().slice(0, 10),
        netPremium: Number(premiumStr),
        contracts: 1,
        underlyingPriceAtOpen: null,
        note: null,
        legs: [
          {
            legIndex: 0,
            action,
            optionType: type,
            strike: Number(strikeStr),
            expiry,
            premium: Number(premiumStr),
            quantity: 1,
          },
        ],
      }),
    });
    reload();
  };

  const onRunRisk = async () => {
    setRunning(true);
    setMsg(null);
    try {
      const r = await api<{ data: { positions: number; snapshots: number; alerts: number; errors: string[] } }>(
        '/api/risk/run',
        { method: 'POST', body: JSON.stringify({}) },
      );
      const e = r.data.errors.length ? ` (錯誤:${r.data.errors.join('; ')})` : '';
      setMsg(`完成:${r.data.snapshots} 快照,${r.data.alerts} 告警${e}`);
      reload();
    } catch (e) {
      setMsg(`失敗:${String(e)}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-800">投資部位</h2>
        <div className="flex gap-2">
          <button
            onClick={onRunRisk}
            disabled={running}
            className="btn-secondary border-amber-200 text-amber-700 hover:bg-amber-50"
          >
            {running ? (
              <div className="w-4 h-4 border-2 border-amber-300 border-t-amber-600 rounded-full animate-spin" />
            ) : (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )}
            {running ? '跑風控中...' : '跑一次風控'}
          </button>
          <button
            onClick={onCreate}
            className="btn-primary"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            新增部位
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-lg text-sm text-slate-700 animate-fade-in">
          {msg}
        </div>
      )}

      <div className="space-y-3">
        {positions.length === 0 && (
          <div className="card p-8 text-center text-slate-400 text-sm">
            尚未建立部位
          </div>
        )}
        {positions.map((p) => (
          <div
            key={p.id}
            className="card p-5 animate-slide-up"
          >
            <div className="flex items-start justify-between mb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-800">
                  {p.symbol}
                  <span className="ml-2 text-sm font-normal text-slate-500">
                    {p.strategy} · {p.status}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  開倉 {p.openedAt} · {p.contracts} 張
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-400">淨權利金</p>
                <p className="font-mono font-medium text-slate-800">{formatSigned(p.netPremium * 100)}</p>
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50">
                    <th className="text-left px-3 py-2 text-xs font-medium text-slate-500">#</th>
                    <th className="text-left px-3 py-2 text-xs font-medium text-slate-500">方向</th>
                    <th className="text-left px-3 py-2 text-xs font-medium text-slate-500">類型</th>
                    <th className="text-right px-3 py-2 text-xs font-medium text-slate-500">履約價</th>
                    <th className="text-left px-3 py-2 text-xs font-medium text-slate-500">到期</th>
                    <th className="text-right px-3 py-2 text-xs font-medium text-slate-500">權利金</th>
                    <th className="text-right px-3 py-2 text-xs font-medium text-slate-500">張數</th>
                  </tr>
                </thead>
                <tbody>
                  {p.legs.map((l) => (
                    <tr key={l.id} className="border-t border-slate-50">
                      <td className="px-3 py-2 text-slate-500">{l.legIndex}</td>
                      <td
                        className={`px-3 py-2 font-medium ${
                          l.action === 'buy' ? 'text-emerald-600' : 'text-red-500'
                        }`}
                      >
                        {l.action === 'buy' ? '買入' : '賣出'}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{l.optionType}</td>
                      <td className="px-3 py-2 text-right font-mono text-slate-800">{l.strike}</td>
                      <td className="px-3 py-2 font-mono text-slate-500 text-xs">{l.expiry}</td>
                      <td className="px-3 py-2 text-right font-mono text-slate-800">{l.premium}</td>
                      <td className="px-3 py-2 text-right text-slate-600">{l.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
