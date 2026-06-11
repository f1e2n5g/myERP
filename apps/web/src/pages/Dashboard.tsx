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
      <div className="p-6 bg-amber-50 border border-amber-200 rounded-lg text-sm">
        <p className="font-medium text-amber-900 mb-2">API 連線失敗</p>
        <p className="text-amber-800">
          確認 Worker 正在 <code>wrangler dev</code> 跑 (port 8787),然後重整。
        </p>
        <p className="mt-2 text-amber-700 text-xs">{error}</p>
      </div>
    );
  }
  if (!data) return <p className="text-slate-500">載入中...</p>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold mb-1">淨值總覽</h2>
        <p className="text-sm text-slate-500">所有金額已換算為 TWD</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card title="總淨值" value={formatTwd(data.networth.total)} large />
        <Card title="帳戶總額" value={formatTwd(data.networth.accounts)} />
        <Card title="資產總額" value={formatTwd(data.networth.assets)} />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm text-slate-600">
        <Stat label="帳戶" value={data.counts.accounts} />
        <Stat label="資產" value={data.counts.assets} />
        <Stat label="交易" value={data.counts.transactions} />
        <Stat label="未平倉" value={data.counts.openPositions} />
        <Stat
          label="未讀告警"
          value={data.counts.unackAlerts}
          warn={data.counts.unackAlerts > 0}
        />
      </div>

      <section>
        <h3 className="text-lg font-semibold mb-3">近 30 天淨值曲線</h3>
        <div className="bg-white border border-slate-200 rounded-lg p-4 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.netWorth30d}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
              <YAxis
                tick={{ fontSize: 11 }}
                tickFormatter={(v) => formatNumber(v)}
                domain={['auto', 'auto']}
              />
              <Tooltip
                formatter={(v: number) => formatTwd(v)}
                labelStyle={{ fontSize: 12 }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="#0f172a"
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-slate-400 mt-1">
          以今日總淨值為終點,依近 30 天現金流回推(資產價值變動未計入)
        </p>
      </section>

      <section>
        <h3 className="text-lg font-semibold mb-3">近 6 個月現金流</h3>
        <div className="bg-white border border-slate-200 rounded-lg p-4 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.cashflow}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
              <YAxis
                tick={{ fontSize: 12 }}
                tickFormatter={(v) => formatNumber(v)}
              />
              <Tooltip formatter={(v: number) => formatTwd(v)} />
              <Bar dataKey="income" name="收入" fill="#10b981" />
              <Bar dataKey="expense" name="支出" fill="#ef4444" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-lg font-semibold">近期未讀告警</h3>
            <Link to="/risk" className="text-xs text-slate-500 hover:text-slate-900">
              全部 →
            </Link>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
            {data.unackAlerts.length === 0 ? (
              <p className="p-4 text-sm text-slate-400 text-center">目前沒有告警</p>
            ) : (
              data.unackAlerts.map((a) => (
                <div
                  key={a.id}
                  className={`p-3 text-sm ${
                    a.severity === 'critical' ? 'bg-red-50' : 'bg-amber-50'
                  }`}
                >
                  <span className="text-xs font-mono mr-2">{a.severity}</span>
                  {a.message}
                </div>
              ))
            )}
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-lg font-semibold">最近日記</h3>
            <Link to="/journal" className="text-xs text-slate-500 hover:text-slate-900">
              全部 →
            </Link>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
            {data.recentJournal.length === 0 ? (
              <p className="p-4 text-sm text-slate-400 text-center">尚無日記</p>
            ) : (
              data.recentJournal.map((j) => (
                <div key={j.id} className="p-3 text-sm">
                  <p className="text-xs text-slate-500 mb-1">{j.date}</p>
                  <p className="line-clamp-2">{j.content}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <section>
        <h3 className="text-lg font-semibold mb-3">最近筆記</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {data.recentNotes.length === 0 ? (
            <p className="text-sm text-slate-400 col-span-3 text-center">尚無筆記</p>
          ) : (
            data.recentNotes.map((n) => (
              <Link
                key={n.id}
                to="/notes"
                className="block bg-white border border-slate-200 rounded-lg p-3 hover:border-slate-400"
              >
                <p className="font-medium text-sm mb-1">{n.title || '(無標題)'}</p>
                <p className="text-xs text-slate-500 line-clamp-2">{n.content}</p>
              </Link>
            ))
          )}
        </div>
      </section>

      <section>
        <h3 className="text-lg font-semibold mb-3">資產分佈</h3>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          {Object.keys(data.networth.byCategory).length === 0 ? (
            <p className="text-sm text-slate-500">尚未有資產資料</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {Object.entries(data.networth.byCategory).map(([k, v]) => (
                <li
                  key={k}
                  className="flex justify-between border-b border-slate-100 pb-1.5"
                >
                  <span className="text-slate-600">{k}</span>
                  <span className="font-mono">{formatTwd(v)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function Card({
  title,
  value,
  large = false,
}: {
  title: string;
  value: string;
  large?: boolean;
}) {
  return (
    <div
      className={`bg-white border border-slate-200 rounded-lg p-5 ${
        large ? 'md:col-span-1 ring-1 ring-slate-200' : ''
      }`}
    >
      <p className="text-xs text-slate-500 mb-1">{title}</p>
      <p className={large ? 'text-3xl font-semibold' : 'text-xl font-semibold'}>
        {value}
      </p>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div
      className={`px-3 py-2 rounded border ${
        warn ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'
      }`}
    >
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-lg font-semibold ${warn ? 'text-amber-900' : ''}`}>{value}</p>
    </div>
  );
}
