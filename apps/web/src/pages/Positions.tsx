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
        <h2 className="text-2xl font-semibold">投資部位</h2>
        <div className="flex gap-2">
          <button
            onClick={onRunRisk}
            disabled={running}
            className="px-3 py-1.5 bg-amber-500 text-white text-sm rounded-md hover:bg-amber-600 disabled:opacity-50"
          >
            {running ? '跑風控中...' : '▶ 跑一次風控'}
          </button>
          <button
            onClick={onCreate}
            className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded-md hover:bg-slate-800"
          >
            + 新增部位
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3 bg-slate-50 border border-slate-200 rounded text-sm">
          {msg}
        </div>
      )}

      <div className="space-y-3">
        {positions.length === 0 && (
          <p className="text-slate-500 text-sm">尚未建立部位</p>
        )}
        {positions.map((p) => (
          <div
            key={p.id}
            className="bg-white border border-slate-200 rounded-lg p-4"
          >
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="font-semibold text-lg">
                  {p.symbol}{' '}
                  <span className="text-sm text-slate-500 font-normal">
                    {p.strategy} · {p.status}
                  </span>
                </h3>
                <p className="text-xs text-slate-500">
                  開倉 {p.openedAt} · {p.contracts} 張
                </p>
              </div>
              <div className="text-right text-sm">
                <p className="text-slate-500">淨權利金</p>
                <p className="font-mono">{formatSigned(p.netPremium * 100)}</p>
              </div>
            </div>
            <table className="w-full text-sm mt-2">
              <thead className="text-slate-500 text-xs">
                <tr>
                  <th className="text-left py-1">#</th>
                  <th className="text-left py-1">方向</th>
                  <th className="text-left py-1">類型</th>
                  <th className="text-right py-1">履約價</th>
                  <th className="text-left py-1">到期</th>
                  <th className="text-right py-1">權利金</th>
                  <th className="text-right py-1">張數</th>
                </tr>
              </thead>
              <tbody>
                {p.legs.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100">
                    <td className="py-1">{l.legIndex}</td>
                    <td
                      className={`py-1 ${
                        l.action === 'buy' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {l.action}
                    </td>
                    <td className="py-1">{l.optionType}</td>
                    <td className="py-1 text-right font-mono">{l.strike}</td>
                    <td className="py-1 font-mono text-slate-600">{l.expiry}</td>
                    <td className="py-1 text-right font-mono">{l.premium}</td>
                    <td className="py-1 text-right">{l.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}
