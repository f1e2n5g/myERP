import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { formatTwd, formatNumber } from '../lib/format';
import type { NetWorthBreakdown, MonthlyCashflow, RiskAlert } from '@erp/types';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

interface RecentJournal {
  id: string;
  date: string;
  content: string;
  tags: string[];
}
interface RecentNote {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}

interface DashboardData {
  networth: NetWorthBreakdown;
  cashflow: MonthlyCashflow[];
  netWorth30d: Array<{ date: string; value: number }>;
  counts: {
    accounts: number;
    assets: number;
    transactions: number;
    openPositions: number;
    unackAlerts: number;
  };
  unackAlerts: RiskAlert[];
  recentJournal: RecentJournal[];
  recentNotes: RecentNote[];
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ data: DashboardData }>('/api/dashboard')
      .then((r) => setData(r.data))
      .catch((e) => setError(String(e)));
  }, []);

  if (error) {
    return (
      <div className="p-5 bg-amber-50 border border-amber-200/80 rounded-xl text-sm animate-fade-in">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-amber-500 text-lg">⚠</span>
          <p className="font-medium text-amber-900">API 連線失敗</p>
        </div>
        <p className="text-amber-700">
          確認 Worker 正在 <code className="px-1.5 py-0.5 bg-amber-100 rounded text-xs font-mono">wrangler dev</code> 跑 (port 8787),然後重整。
        </p>
        <p className="mt-2 text-amber-600 text-xs font-mono">{error}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-3 text-slate-500">
          <div className="w-5 h-5 border-2 border-slate-300 border-t-brand-600 rounded-full animate-spin" />
          <span className="text-sm">載入中...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-800">淨值總覽</h2>
        <p className="text-sm text-slate-500 mt-0.5">所有金額已換算為 TWD</p>
      </div>

      {/* 主要數字卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard title="總淨值" value={formatTwd(data.networth.total)} large />
        <StatCard title="帳戶總額" value={formatTwd(data.networth.accounts)} />
        <StatCard title="資產總額" value={formatTwd(data.networth.assets)} />
      </div>

      {/* 統計小卡 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        <MiniStat label="帳戶" value={data.counts.accounts} icon="🏦" />
        <MiniStat label="資產" value={data.counts.assets} icon="🏠" />
        <MiniStat label="交易" value={data.counts.transactions} icon="💳" />
        <MiniStat label="未平倉" value={data.counts.openPositions} icon="📈" />
        <MiniStat
          label="未讀告警"
          value={data.counts.unackAlerts}
          icon="🔔"
          warn={data.counts.unackAlerts > 0}
        />
      </div>

      {/* 圖表區域 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="card p-5">
          <h3 className="text-sm font-semibold text-slate-700 mb-3">近 30 天淨值曲線</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.netWorth30d}>
                <defs>
                  <linearGradient id="netWorthGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4c6ef5" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="#4c6ef5" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  interval="preserveStartEnd"
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  tickFormatter={(v) => formatNumber(v)}
                  domain={['auto', 'auto']}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v: number) => formatTwd(v)}
                  labelStyle={{ fontSize: 12, color: '#64748b' }}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="#4c6ef5"
                  strokeWidth={2.5}
                  dot={false}
                  activeDot={{ r: 4, fill: '#4c6ef5', stroke: '#fff', strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs text-slate-400 mt-2">
            以今日總淨值為終點,依近 30 天現金流回推(資產價值變動未計入)
          </p>
        </section>

        <section className="card p-5">
          <h3 className="text-sm font-semibold text-slate-700 mb-3">近 6 個月現金流</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.cashflow} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  tickFormatter={(v) => formatNumber(v)}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v: number) => formatTwd(v)}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                  }}
                />
                <Bar dataKey="income" name="收入" fill="#22c55e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="支出" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* 告警 + 日記 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-700">近期未讀告警</h3>
            <Link to="/risk" className="text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors">
              全部 →
            </Link>
          </div>
          <div className="card divide-y divide-slate-100">
            {data.unackAlerts.length === 0 ? (
              <p className="p-5 text-sm text-slate-400 text-center">目前沒有告警</p>
            ) : (
              data.unackAlerts.map((a) => (
                <div
                  key={a.id}
                  className={`px-4 py-3 text-sm ${
                    a.severity === 'critical' ? 'bg-red-50/60' : 'bg-amber-50/60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`badge ${
                      a.severity === 'critical'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}>
                      {a.severity}
                    </span>
                    <span className="text-slate-700">{a.message}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-700">最近日記</h3>
            <Link to="/journal" className="text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors">
              全部 →
            </Link>
          </div>
          <div className="card divide-y divide-slate-100">
            {data.recentJournal.length === 0 ? (
              <p className="p-5 text-sm text-slate-400 text-center">尚無日記</p>
            ) : (
              data.recentJournal.map((j) => (
                <div key={j.id} className="px-4 py-3">
                  <p className="text-xs text-slate-400 mb-1">{j.date}</p>
                  <p className="text-sm text-slate-700 line-clamp-2">{j.content}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* 筆記 */}
      <section>
        <h3 className="text-sm font-semibold text-slate-700 mb-3">最近筆記</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {data.recentNotes.length === 0 ? (
            <p className="text-sm text-slate-400 col-span-3 text-center">尚無筆記</p>
          ) : (
            data.recentNotes.map((n) => (
              <Link
                key={n.id}
                to="/notes"
                className="card p-4 hover:border-brand-200 group"
              >
                <p className="font-medium text-sm text-slate-800 group-hover:text-brand-700 transition-colors mb-1">
                  {n.title || '(無標題)'}
                </p>
                <p className="text-xs text-slate-500 line-clamp-2">{n.content}</p>
              </Link>
            ))
          )}
        </div>
      </section>

      {/* 資產分佈 */}
      <section>
        <h3 className="text-sm font-semibold text-slate-700 mb-3">資產分佈</h3>
        <div className="card p-5">
          {Object.keys(data.networth.byCategory).length === 0 ? (
            <p className="text-sm text-slate-400">尚未有資產資料</p>
          ) : (
            <div className="space-y-2">
              {Object.entries(data.networth.byCategory).map(([k, v]) => {
                const total = Object.values(data.networth.byCategory).reduce((a, b) => a + b, 0);
                const pct = total > 0 ? (v / total) * 100 : 0;
                return (
                  <div key={k} className="group">
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="text-slate-600">{k}</span>
                      <span className="font-mono text-slate-800 font-medium">{formatTwd(v)}</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-brand-500 rounded-full transition-all duration-500 group-hover:bg-brand-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function StatCard({
  title,
  value,
  large = false,
}: {
  title: string;
  value: string;
  large?: boolean;
}) {
  return (
    <div className={`card p-5 ${large ? 'ring-1 ring-brand-100 bg-gradient-to-br from-white to-brand-50/30' : ''}`}>
      <p className="text-xs font-medium text-slate-500 mb-1">{title}</p>
      <p className={large ? 'text-2xl font-bold text-slate-800' : 'text-xl font-bold text-slate-800'}>
        {value}
      </p>
    </div>
  );
}

function MiniStat({
  label,
  value,
  icon,
  warn,
}: {
  label: string;
  value: number;
  icon: string;
  warn?: boolean;
}) {
  return (
    <div
      className={`card px-4 py-3 ${
        warn ? 'border-amber-200 bg-amber-50/40' : ''
      }`}
    >
      <div className="flex items-center gap-2 mb-1">
        <span className="text-sm">{icon}</span>
        <p className="text-xs text-slate-500">{label}</p>
      </div>
      <p className={`text-lg font-bold ${warn ? 'text-amber-700' : 'text-slate-800'}`}>{value}</p>
    </div>
  );
}
