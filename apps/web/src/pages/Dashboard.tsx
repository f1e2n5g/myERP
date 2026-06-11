import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { formatTwd, formatNumber } from '../lib/format';
import type { NetWorthBreakdown, MonthlyCashflow, RiskAlert } from '@erp/types';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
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

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 5) return '🌃 祝你有個靜謐的夜晚';
    if (hour < 11) return '🌅 早安！開啟美好的一天';
    if (hour < 14) return '☀️ 午安！休息一下充個電';
    if (hour < 18) return '🌇 下午好！繼續保持專注';
    return '🌌 晚安！來回顧今天的收穫吧';
  };

  if (error) {
    return (
      <div className="p-5 bg-amber-50 border border-amber-200/80 rounded-2xl text-sm animate-fade-in">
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
          <span className="text-sm font-medium">載入數據中...</span>
        </div>
      </div>
    );
  }

  const unreadAlertsCount = data.counts.unackAlerts;

  return (
    <div className="space-y-6">
      {/* Welcome Premium Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-brand-600 via-brand-700 to-indigo-700 text-white p-6 sm:p-8 shadow-xl shadow-brand-500/10">
        <div className="absolute right-0 top-0 -mt-6 -mr-6 w-40 h-40 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="absolute left-1/3 bottom-0 -mb-10 w-60 h-60 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        
        <div className="relative z-10 space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-brand-200/80">控制台</span>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">{getGreeting()}</h2>
          <p className="text-sm text-brand-100/90 max-w-2xl leading-relaxed">
            這是您的個人財務與靈性 ERP 系統。目前您連結了 <span className="font-semibold text-white">{data.counts.accounts}</span> 個帳戶及 <span className="font-semibold text-white">{data.counts.assets}</span> 項固定資產。
            {unreadAlertsCount > 0 ? (
              <span className="ml-1 text-amber-300 font-medium">
                ⚠️ 注意：目前有 {unreadAlertsCount} 個未讀風控告警需要處理。
              </span>
            ) : (
              <span className="ml-1 text-emerald-300 font-medium">✨ 目前系統風控狀態良好，無未讀告警。</span>
            )}
          </p>
        </div>
      </div>

      {/* Major Financial Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <StatCard
          title="總淨值 (Net Worth)"
          value={formatTwd(data.networth.total)}
          icon="💼"
          gradient="from-brand-500/5 to-indigo-500/5 hover:border-brand-300/50"
          large
        />
        <StatCard
          title="金融帳戶總額"
          value={formatTwd(data.networth.accounts)}
          icon="🏦"
        />
        <StatCard
          title="固定資產總額"
          value={formatTwd(data.networth.assets)}
          icon="🏠"
        />
      </div>

      {/* Stats Counter Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
        <MiniStat label="個帳戶" value={data.counts.accounts} icon="🏦" />
        <MiniStat label="項資產" value={data.counts.assets} icon="🏠" />
        <MiniStat label="筆交易" value={data.counts.transactions} icon="💳" />
        <MiniStat label="個未平倉部位" value={data.counts.openPositions} icon="📈" />
        <MiniStat
          label="個未讀告警"
          value={unreadAlertsCount}
          icon="🔔"
          warn={unreadAlertsCount > 0}
        />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Net Worth Chart */}
        <section className="card p-6 card-glow-brand">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-800">近 30 天淨值趨勢</h3>
              <p className="text-xs text-slate-400 mt-0.5">以今日總淨值為終點往回推算</p>
            </div>
            <span className="px-2.5 py-1 text-xs font-semibold bg-brand-50 text-brand-700 rounded-lg">TWD</span>
          </div>
          
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.netWorth30d} margin={{ left: -10, right: 10, top: 10, bottom: 0 }}>
                <defs>
                  <linearGradient id="netWorthGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4c6ef5" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#4c6ef5" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 500 }}
                  interval="preserveStartEnd"
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 500 }}
                  tickFormatter={(v) => formatNumber(v)}
                  domain={['auto', 'auto']}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v: number) => [formatTwd(v), '總淨值']}
                  labelStyle={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}
                  contentStyle={{
                    borderRadius: '12px',
                    backgroundColor: 'rgba(255, 255, 255, 0.95)',
                    border: '1px solid rgba(226, 232, 240, 0.8)',
                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.05), 0 4px 6px -4px rgba(0, 0, 0, 0.05)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="#4c6ef5"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#netWorthGrad)"
                  activeDot={{ r: 5, fill: '#4c6ef5', stroke: '#fff', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Cashflow Chart */}
        <section className="card p-6 card-glow-brand">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-800">近 6 個月收支對比</h3>
              <p className="text-xs text-slate-400 mt-0.5">每月收入與支出統計</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-emerald-500 rounded-full" />
                <span className="text-xs text-slate-500 font-medium">收入</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-red-500 rounded-full" />
                <span className="text-xs text-slate-500 font-medium">支出</span>
              </div>
            </div>
          </div>
          
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.cashflow} barGap={6} margin={{ left: -10, right: 10, top: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: '#94a3b8', fontWeight: 500 }}
                  tickFormatter={(v) => formatNumber(v)}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v: number) => [formatTwd(v)]}
                  contentStyle={{
                    borderRadius: '12px',
                    backgroundColor: 'rgba(255, 255, 255, 0.95)',
                    border: '1px solid rgba(226, 232, 240, 0.8)',
                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.05), 0 4px 6px -4px rgba(0, 0, 0, 0.05)',
                  }}
                />
                <Bar dataKey="income" name="收入" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={30} />
                <Bar dataKey="expense" name="支出" fill="#f43f5e" radius={[5, 5, 0, 0]} maxBarSize={30} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Alerts + Journal Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Risk Alerts */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <span>🔔</span> 近期未讀告警
            </h3>
            <Link to="/risk" className="text-xs text-brand-600 hover:text-brand-700 font-semibold transition-colors">
              查看全部 →
            </Link>
          </div>
          <div className="card divide-y divide-slate-100/80 overflow-hidden">
            {data.unackAlerts.length === 0 ? (
              <div className="p-8 text-slate-400 text-center space-y-1">
                <span className="text-xl block">✨</span>
                <p className="text-xs font-medium">目前沒有任何未處理告警</p>
              </div>
            ) : (
              data.unackAlerts.map((a) => (
                <div
                  key={a.id}
                  className={`px-5 py-4 transition-colors hover:bg-slate-50/50 ${
                    a.severity === 'critical' ? 'bg-red-50/30' : 'bg-amber-50/30'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span className={`badge shrink-0 mt-0.5 ${
                      a.severity === 'critical'
                        ? 'bg-red-100 text-red-800 border border-red-200/50'
                        : 'bg-amber-100 text-amber-800 border border-amber-200/50'
                    }`}>
                      {a.severity === 'critical' ? '⚠️ 高風險' : 'ℹ️ 中風險'}
                    </span>
                    <span className="text-sm font-medium text-slate-700 leading-relaxed">{a.message}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Recent Journal Entries */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <span>📔</span> 最近日記
            </h3>
            <Link to="/journal" className="text-xs text-brand-600 hover:text-brand-700 font-semibold transition-colors">
              查看全部 →
            </Link>
          </div>
          <div className="card divide-y divide-slate-100/80 overflow-hidden">
            {data.recentJournal.length === 0 ? (
              <div className="p-8 text-slate-400 text-center space-y-1">
                <span className="text-xl block">📝</span>
                <p className="text-xs font-medium">尚無日記記錄，寫下今天的心情吧</p>
              </div>
            ) : (
              data.recentJournal.map((j) => (
                <div key={j.id} className="px-5 py-4 hover:bg-slate-50/40 transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-xs font-bold text-slate-400">{j.date}</p>
                    {j.tags && j.tags.length > 0 && (
                      <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded font-medium">
                        #{j.tags[0]}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">{j.content}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Notes Grid */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
            <span>📝</span> 最近筆記
          </h3>
          <Link to="/notes" className="text-xs text-brand-600 hover:text-brand-700 font-semibold transition-colors">
            查看全部 →
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {data.recentNotes.length === 0 ? (
            <div className="card p-8 text-slate-400 text-center col-span-3 space-y-1">
              <span className="text-xl block">📋</span>
              <p className="text-xs font-medium">尚無任何筆記</p>
            </div>
          ) : (
            data.recentNotes.map((n) => (
              <Link
                key={n.id}
                to="/notes"
                className="card p-5 hover:border-brand-300 hover:shadow-lg hover:shadow-slate-100/50 group transition-all duration-300 flex flex-col justify-between"
              >
                <div>
                  <h4 className="font-bold text-sm text-slate-800 group-hover:text-brand-600 transition-colors mb-1.5 line-clamp-1">
                    {n.title || '無標題筆記'}
                  </h4>
                  <p className="text-xs text-slate-500 line-clamp-3 leading-relaxed mb-4">{n.content}</p>
                </div>
                <div className="text-[10px] text-slate-400 font-semibold tracking-wide border-t border-slate-100/80 pt-2 flex items-center justify-between">
                  <span>更新於</span>
                  <span>{new Date(n.updatedAt).toLocaleDateString('zh-TW')}</span>
                </div>
              </Link>
            ))
          )}
        </div>
      </section>

      {/* Asset Allocation Percentage Bar */}
      <section>
        <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-1.5">
          <span>📊</span> 資產類別分佈
        </h3>
        <div className="card p-6 card-glow-brand">
          {Object.keys(data.networth.byCategory).length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">尚未有任何資產資料</p>
          ) : (
            <div className="space-y-4">
              {Object.entries(data.networth.byCategory).map(([k, v]) => {
                const total = Object.values(data.networth.byCategory).reduce((a, b) => a + b, 0);
                const pct = total > 0 ? (v / total) * 100 : 0;
                return (
                  <div key={k} className="group">
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <span className="text-slate-600 font-semibold flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-brand-500" />
                        {getCategoryLabel(k)}
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold text-slate-400 font-mono">{pct.toFixed(1)}%</span>
                        <span className="font-mono text-slate-800 font-bold">{formatTwd(v)}</span>
                      </div>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden shadow-inner">
                      <div
                        className="h-full bg-gradient-to-r from-brand-500 to-indigo-500 rounded-full transition-all duration-700 group-hover:from-brand-600 group-hover:to-indigo-600"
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

// Category translation helper
function getCategoryLabel(cat: string): string {
  const labels: Record<string, string> = {
    real_estate: '🏠 不動產',
    vehicle: '🚗 交通工具',
    valuable: '💎 貴重收藏',
    account: '🏦 金融帳戶',
    investment: '📈 投資部位',
    other: '📦 其他資產',
  };
  return labels[cat] ?? cat;
}

function StatCard({
  title,
  value,
  icon,
  gradient,
  large = false,
}: {
  title: string;
  value: string;
  icon: string;
  gradient?: string;
  large?: boolean;
}) {
  return (
    <div
      className={`card p-6 flex items-center justify-between ${
        large
          ? 'bg-gradient-to-br from-white to-brand-50/20 border-brand-200 shadow-lg shadow-brand-500/5'
          : ''
      } ${gradient ?? ''}`}
    >
      <div className="space-y-1.5">
        <p className="text-xs font-bold text-slate-400 tracking-wide uppercase">{title}</p>
        <p
          className={`font-extrabold text-slate-800 tracking-tight ${
            large ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
          }`}
        >
          {value}
        </p>
      </div>
      <div
        className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl shadow-inner ${
          large ? 'bg-brand-50 text-brand-600' : 'bg-slate-50 text-slate-500'
        }`}
      >
        {icon}
      </div>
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
      className={`card px-4 py-3 flex flex-col justify-between hover:-translate-y-0.5 ${
        warn
          ? 'border-red-200 bg-red-50/35 hover:border-red-300'
          : 'hover:border-slate-300/60'
      }`}
    >
      <div className="flex items-center gap-1.5 mb-2">
        <span className="text-sm shrink-0">{icon}</span>
        <p className="text-[11px] font-semibold text-slate-400 truncate">{label}</p>
      </div>
      <p
        className={`text-xl font-black font-mono leading-none ${
          warn ? 'text-red-600' : 'text-slate-800'
        }`}
      >
        {value}
      </p>
    </div>
  );
}
