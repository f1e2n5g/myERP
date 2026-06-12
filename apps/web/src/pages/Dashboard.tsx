import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { formatTwd, formatNumber } from '../lib/format';
import Icon from '../components/Icon';
import type { NetWorthBreakdown, MonthlyCashflow, RiskAlert, Milestone, TodoTask, Streak, DailyHexagram } from '@erp/types';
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

interface DueItem { kind: string; title: string; date: string; daysLeft: number; person: string }
interface CommandData {
  pinnedMilestones: Milestone[];
  todayTasks: TodoTask[];
  streaks: Streak[];
  water: { ml: number; goalMl: number };
  hexagram: DailyHexagram;
  dueSoon: DueItem[];
  optionsPnl: number | null;
  pnlSource: string;
}

// ── 圖表色彩（黑曜石天文台）──
const GOLD = '#D4AF37';
const GOLD_LIGHT = '#E3C25C';
const JADE = '#3DBA8B';
const VERMILLION = '#D95F66';
const GRID = 'rgba(212, 175, 55, 0.07)';
const TICK = '#7C8499';

const tooltipStyle = {
  borderRadius: '12px',
  backgroundColor: 'rgba(13, 16, 24, 0.96)',
  border: '1px solid rgba(212, 175, 55, 0.25)',
  boxShadow: '0 12px 32px -8px rgba(0, 0, 0, 0.8)',
  color: '#E8EBF2',
};
const tooltipLabelStyle = { fontSize: 11, color: '#9AA1B4', fontWeight: 600 };
const tooltipItemStyle = { color: '#E8EBF2', fontSize: 12 };

// ── 真實月相計算（朔望月 29.53059 天，基準 2000-01-06 18:14 UTC 新月）──
function getMoonPhase(d = new Date()): { phase: number; name: string } {
  const SYNODIC = 29.53058867;
  const ref = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
  const days = d.getTime() / 86400000 - ref;
  const phase = (((days % SYNODIC) + SYNODIC) % SYNODIC) / SYNODIC;
  const names = ['新月', '眉月', '上弦月', '盈凸月', '滿月', '虧凸月', '下弦月', '殘月'];
  return { phase, name: names[Math.round(phase * 8) % 8] ?? '新月' };
}

// 月相 SVG：暗盤 + 受光面
function MoonDial({ phase, size = 44 }: { phase: number; size?: number }) {
  const r = size / 2 - 3;
  const c = size / 2;
  const litSweep = phase < 0.5 ? 1 : 0;
  const termRx = Math.abs(r * Math.cos(2 * Math.PI * phase));
  const termSweep = phase % 0.5 < 0.25 ? 1 - litSweep : litSweep;
  const litPath = `M ${c} ${c - r} A ${r} ${r} 0 1 ${litSweep} ${c} ${c + r} A ${termRx} ${r} 0 1 ${termSweep} ${c} ${c - r} Z`;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={c} cy={c} r={r} fill="#161A26" stroke="rgba(212,175,55,0.35)" strokeWidth="1" />
      <path d={litPath} fill="url(#moonLit)" />
      <defs>
        <radialGradient id="moonLit" cx="40%" cy="35%">
          <stop offset="0%" stopColor="#F6E7B8" />
          <stop offset="100%" stopColor="#C9A227" />
        </radialGradient>
      </defs>
    </svg>
  );
}

// 星座連線裝飾（北斗七星意象）
function Constellation() {
  const pts = [
    [12, 58], [26, 44], [42, 40], [58, 34], [70, 20], [86, 16], [97, 26],
  ];
  return (
    <svg
      className="absolute right-4 top-3 w-48 h-20 pointer-events-none opacity-70 hidden sm:block"
      viewBox="0 0 110 70"
      fill="none"
      aria-hidden="true"
    >
      <polyline
        points={pts.map((p) => p.join(',')).join(' ')}
        stroke="rgba(212,175,55,0.3)"
        strokeWidth="0.6"
      />
      {pts.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={i % 3 === 0 ? 1.6 : 1.1}
          fill={i % 2 === 0 ? '#E3C25C' : '#F4F6FA'}
          className="animate-twinkle"
          style={{ animationDelay: `${i * 0.55}s` }}
        />
      ))}
    </svg>
  );
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [cmd, setCmd] = useState<CommandData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCmd = () =>
    api<{ data: CommandData }>('/api/dashboard/command')
      .then((r) => setCmd(r.data))
      .catch(() => {});

  useEffect(() => {
    api<{ data: DashboardData }>('/api/dashboard')
      .then((r) => setData(r.data))
      .catch((e) => setError(String(e)));
    loadCmd();
  }, []);

  const toggleTask = async (t: TodoTask) => {
    try {
      await api(`/api/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ done: !t.done }) });
      loadCmd();
    } catch (e) { setError(String(e)); }
  };

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 5) return '夜深星垂，靜謐如鏡';
    if (hour < 11) return '晨光初啟，諸事可期';
    if (hour < 14) return '日正當中，沉著以對';
    if (hour < 18) return '午後光斜，穩步前行';
    return '暮色四合，回望今日';
  };

  if (error) {
    return (
      <div className="p-5 bg-amber-50 border border-amber-200 rounded-2xl text-sm animate-fade-in">
        <div className="flex items-center gap-2 mb-2">
          <Icon name="shield" className="w-4 h-4 text-amber-500" />
          <p className="font-medium text-amber-800">API 連線失敗</p>
        </div>
        <p className="text-amber-600">
          確認 Worker 正在 <code className="px-1.5 py-0.5 bg-amber-100 rounded text-xs font-mono">wrangler dev</code> 跑 (port 8787)，然後重整。
        </p>
        <p className="mt-2 text-amber-500 text-xs font-mono">{error}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-3 text-slate-500">
          <div className="w-5 h-5 border-2 border-slate-300 border-t-brand-600 rounded-full animate-spin" />
          <span className="text-sm font-medium">觀測數據載入中⋯</span>
        </div>
      </div>
    );
  }

  const unreadAlertsCount = data.counts.unackAlerts;
  const moon = getMoonPhase();
  const today = new Date();

  return (
    <div className="space-y-6">
      {/* ── 天文台主面板 ── */}
      <div
        className="relative overflow-hidden rounded-3xl p-6 sm:p-8 starfield"
        style={{
          background:
            'radial-gradient(ellipse 90% 120% at 15% -20%, rgba(212,175,55,0.12), transparent 55%), linear-gradient(150deg, #11141D 0%, #0B0E15 70%)',
          border: '1px solid rgba(212, 175, 55, 0.14)',
        }}
      >
        <Constellation />

        <div className="relative z-10 flex items-start gap-5">
          <div className="shrink-0 mt-1 hidden sm:block">
            <MoonDial phase={moon.phase} />
            <p className="text-[10px] text-center mt-1.5 tracking-[0.2em] text-brand-700 font-medium">
              {moon.name}
            </p>
          </div>

          <div className="space-y-2 min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.35em] text-slate-400">
              {today.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-gold tracking-wide">
              {getGreeting()}
            </h2>
            <p className="text-sm text-slate-500 max-w-2xl leading-relaxed pt-1">
              已連結 <span className="font-mono font-semibold text-slate-800">{data.counts.accounts}</span> 個帳戶、
              <span className="font-mono font-semibold text-slate-800">{data.counts.assets}</span> 項資產。
              {unreadAlertsCount > 0 ? (
                <span className="ml-1 text-amber-600 font-medium">
                  {unreadAlertsCount} 則風控告警待處理。
                </span>
              ) : (
                <span className="ml-1 text-emerald-600 font-medium">風控星盤無異象，諸位安好。</span>
              )}
            </p>
            {cmd?.hexagram && (
              <div className="flex items-center gap-2 pt-2">
                <span className="text-2xl leading-none text-purple-200" style={{ fontFamily: 'serif' }}>{cmd.hexagram.symbol}</span>
                <p className="text-sm text-purple-100/90">
                  <span className="font-display text-purple-100">{cmd.hexagram.name}</span>
                  <span className="text-slate-400"> · {cmd.hexagram.advice}</span>
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 里程碑倒數 ── */}
      {cmd && cmd.pinnedMilestones.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {cmd.pinnedMilestones.slice(0, 5).map((m) => (
            <Link key={m.id} to="/relationship" className="card p-4 text-center group">
              <p className="text-[10px] font-semibold text-slate-400 tracking-wide truncate">{m.title}</p>
              <p className={`font-mono text-3xl font-black my-1 leading-none ${(m.daysLeft ?? 0) <= 7 ? 'text-rose-300' : 'text-gold'}`}>
                {Math.abs(m.daysLeft ?? 0)}
              </p>
              <p className="text-[10px] text-slate-400">{(m.daysLeft ?? 0) >= 0 ? '天後' : '天前'} · {m.date.slice(5)}</p>
            </Link>
          ))}
        </div>
      )}

      {/* ── 四大核心數據 ── */}
      {cmd && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <CoreRing
            title="總淨資產"
            value={formatTwd(data.networth.total)}
            ringValue={1} ringMax={1} color="#D4AF37"
            centerLabel={shortMoney(data.networth.total)} centerSub="TWD"
            to="/assets"
          />
          <CoreRing
            title="期權浮動損益"
            value={cmd.optionsPnl == null ? '尚無快照' : formatTwd(cmd.optionsPnl)}
            ringValue={cmd.optionsPnl == null ? 0 : Math.min(1, Math.abs(cmd.optionsPnl) / 100000)} ringMax={1}
            color={cmd.optionsPnl != null && cmd.optionsPnl < 0 ? '#D95F66' : '#3DBA8B'}
            centerLabel={cmd.optionsPnl == null ? '—' : shortMoney(cmd.optionsPnl)} centerSub={cmd.pnlSource === 'snapshot' ? '即時' : '無'}
            to="/risk"
          />
          {(() => {
            const nofap = cmd.streaks.find((s) => s.key === 'nofap');
            return (
              <CoreRing
                title="NoFap 天數"
                value={nofap ? `最佳 ${nofap.bestDays} 天` : '尚未建立'}
                ringValue={nofap?.currentDays ?? 0} ringMax={Math.max(30, (nofap?.bestDays ?? 0) || 30)}
                color="#8A63D2"
                centerLabel={`${nofap?.currentDays ?? 0}`} centerSub="天"
                to="/cultivation"
              />
            );
          })()}
          <CoreRing
            title="今日水量"
            value={`${cmd.water.ml} / ${cmd.water.goalMl} cc`}
            ringValue={cmd.water.ml} ringMax={cmd.water.goalMl} color="#3DBA8B"
            centerLabel={`${Math.round((cmd.water.ml / cmd.water.goalMl) * 100)}%`} centerSub="達標"
            to="/cultivation"
          />
        </div>
      )}

      {/* ── 今日關鍵任務 + 到期提醒 ── */}
      {cmd && (cmd.todayTasks.length > 0 || cmd.dueSoon.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <section className="card p-5">
            <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2"><Icon name="check" className="w-4 h-4 text-brand-600" /> 今日關鍵任務</h3>
            <div className="space-y-2">
              {cmd.todayTasks.slice(0, 5).map((t) => (
                <div key={t.id} className="flex items-center gap-3">
                  <button onClick={() => toggleTask(t)} className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${t.done ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 text-transparent'}`}><Icon name="check" className="w-3.5 h-3.5" /></button>
                  <span className={`text-sm ${t.done ? 'line-through text-slate-400' : 'text-slate-700'}`}>{t.title}</span>
                </div>
              ))}
              {cmd.todayTasks.length === 0 && <p className="text-sm text-slate-400 text-center py-3">今日無待辦任務</p>}
            </div>
          </section>
          <section className="card p-5">
            <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2"><Icon name="bell" className="w-4 h-4 text-amber-500" /> 近期到期(保費/帳單/重要日)</h3>
            <div className="space-y-2">
              {cmd.dueSoon.slice(0, 6).map((d, i) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="text-slate-700 flex items-center gap-2">
                    {d.person === 'zhuang' && <Icon name="heart" className="w-3.5 h-3.5 text-rose-400" />}
                    {d.title}
                  </span>
                  <span className={`font-mono text-xs ${d.daysLeft <= 3 ? 'text-red-500 font-bold' : 'text-slate-400'}`}>{d.daysLeft === 0 ? '今天' : `${d.daysLeft} 天`}</span>
                </div>
              ))}
              {cmd.dueSoon.length === 0 && <p className="text-sm text-slate-400 text-center py-3">14 天內無到期項目</p>}
            </div>
          </section>
        </div>
      )}

      {/* ── 核心財務指標 ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <StatCard
          title="總淨值 · Net Worth"
          value={formatTwd(data.networth.total)}
          icon="wallet"
          hero
        />
        <StatCard title="金融帳戶總額" value={formatTwd(data.networth.accounts)} icon="bank" />
        <StatCard title="固定資產總額" value={formatTwd(data.networth.assets)} icon="home" />
      </div>

      {/* ── 計數列 ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
        <MiniStat label="帳戶" value={data.counts.accounts} icon="bank" />
        <MiniStat label="資產" value={data.counts.assets} icon="home" />
        <MiniStat label="交易" value={data.counts.transactions} icon="card" />
        <MiniStat label="未平倉部位" value={data.counts.openPositions} icon="trending" />
        <MiniStat label="未讀告警" value={unreadAlertsCount} icon="bell" warn={unreadAlertsCount > 0} />
      </div>

      {/* ── 圖表 ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 淨值趨勢 */}
        <section className="card p-6 card-glow-brand">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-800">近 30 天淨值軌跡</h3>
              <p className="text-xs text-slate-400 mt-0.5">以今日總淨值為終點往回推算</p>
            </div>
            <span className="px-2.5 py-1 text-xs font-semibold bg-brand-50 text-brand-700 rounded-lg border border-brand-200">
              TWD
            </span>
          </div>

          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.netWorth30d} margin={{ left: -10, right: 10, top: 10, bottom: 0 }}>
                <defs>
                  <linearGradient id="netWorthGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={GOLD} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={GOLD} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: TICK, fontWeight: 500 }}
                  interval="preserveStartEnd"
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: TICK, fontWeight: 500 }}
                  tickFormatter={(v) => formatNumber(v)}
                  domain={['auto', 'auto']}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v: number) => [formatTwd(v), '總淨值']}
                  labelStyle={tooltipLabelStyle}
                  itemStyle={tooltipItemStyle}
                  contentStyle={tooltipStyle}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke={GOLD_LIGHT}
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#netWorthGrad)"
                  activeDot={{ r: 4.5, fill: GOLD_LIGHT, stroke: '#0A0C12', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 收支對比 */}
        <section className="card p-6 card-glow-brand">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-800">近 6 個月收支</h3>
              <p className="text-xs text-slate-400 mt-0.5">每月收入與支出統計</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: JADE }} />
                <span className="text-xs text-slate-500 font-medium">收入</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: VERMILLION }} />
                <span className="text-xs text-slate-500 font-medium">支出</span>
              </div>
            </div>
          </div>

          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.cashflow} barGap={6} margin={{ left: -10, right: 10, top: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 10, fill: TICK, fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: TICK, fontWeight: 500 }}
                  tickFormatter={(v) => formatNumber(v)}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v: number) => [formatTwd(v)]}
                  cursor={{ fill: 'rgba(212, 175, 55, 0.05)' }}
                  labelStyle={tooltipLabelStyle}
                  itemStyle={tooltipItemStyle}
                  contentStyle={tooltipStyle}
                />
                <Bar dataKey="income" name="收入" fill={JADE} radius={[5, 5, 0, 0]} maxBarSize={30} />
                <Bar dataKey="expense" name="支出" fill={VERMILLION} radius={[5, 5, 0, 0]} maxBarSize={30} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* ── 告警 + 日記 ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Icon name="bell" className="w-4 h-4 text-brand-600" /> 近期未讀告警
            </h3>
            <Link to="/risk" className="text-xs text-brand-600 hover:text-brand-800 font-semibold transition-colors">
              查看全部 →
            </Link>
          </div>
          <div className="card divide-y divide-slate-100 overflow-hidden">
            {data.unackAlerts.length === 0 ? (
              <div className="p-8 text-slate-400 text-center space-y-2">
                <Icon name="shield" className="w-5 h-5 mx-auto text-emerald-500" />
                <p className="text-xs font-medium">目前沒有任何未處理告警</p>
              </div>
            ) : (
              data.unackAlerts.map((a) => (
                <div
                  key={a.id}
                  className={`px-5 py-4 transition-colors hover:bg-slate-50 ${
                    a.severity === 'critical' ? 'bg-red-50/60' : 'bg-amber-50/60'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`badge shrink-0 mt-0.5 ${
                        a.severity === 'critical'
                          ? 'bg-red-100 text-red-700 border border-red-200'
                          : 'bg-amber-100 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {a.severity === 'critical' ? '高風險' : '中風險'}
                    </span>
                    <span className="text-sm font-medium text-slate-700 leading-relaxed">{a.message}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Icon name="book" className="w-4 h-4 text-brand-600" /> 最近日記
            </h3>
            <Link to="/journal" className="text-xs text-brand-600 hover:text-brand-800 font-semibold transition-colors">
              查看全部 →
            </Link>
          </div>
          <div className="card divide-y divide-slate-100 overflow-hidden">
            {data.recentJournal.length === 0 ? (
              <div className="p-8 text-slate-400 text-center space-y-2">
                <Icon name="pen" className="w-5 h-5 mx-auto text-slate-400" />
                <p className="text-xs font-medium">尚無日記記錄，寫下今天的心情吧</p>
              </div>
            ) : (
              data.recentJournal.map((j) => (
                <div key={j.id} className="px-5 py-4 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-xs font-bold font-mono text-brand-600">{j.date}</p>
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

      {/* ── 筆記 ── */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Icon name="pen" className="w-4 h-4 text-brand-600" /> 最近筆記
          </h3>
          <Link to="/notes" className="text-xs text-brand-600 hover:text-brand-800 font-semibold transition-colors">
            查看全部 →
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {data.recentNotes.length === 0 ? (
            <div className="card p-8 text-slate-400 text-center col-span-3 space-y-2">
              <Icon name="folder" className="w-5 h-5 mx-auto text-slate-400" />
              <p className="text-xs font-medium">尚無任何筆記</p>
            </div>
          ) : (
            data.recentNotes.map((n) => (
              <Link
                key={n.id}
                to="/notes"
                className="card p-5 group flex flex-col justify-between"
              >
                <div>
                  <h4 className="font-bold text-sm text-slate-800 group-hover:text-brand-700 transition-colors mb-1.5 line-clamp-1">
                    {n.title || '無標題筆記'}
                  </h4>
                  <p className="text-xs text-slate-500 line-clamp-3 leading-relaxed mb-4">{n.content}</p>
                </div>
                <div className="text-[10px] text-slate-400 font-semibold tracking-wide border-t border-slate-100 pt-2 flex items-center justify-between">
                  <span>更新於</span>
                  <span className="font-mono">{new Date(n.updatedAt).toLocaleDateString('zh-TW')}</span>
                </div>
              </Link>
            ))
          )}
        </div>
      </section>

      {/* ── 資產分佈 ── */}
      <section>
        <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
          <Icon name="gem" className="w-4 h-4 text-brand-600" /> 資產類別分佈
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
                      <span className="text-slate-600 font-semibold flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-brand-600" />
                        {getCategoryLabel(k)}
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold text-slate-400 font-mono">{pct.toFixed(1)}%</span>
                        <span className="font-mono text-slate-800 font-bold">{formatTwd(v)}</span>
                      </div>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-700"
                        style={{
                          width: `${pct}%`,
                          background: 'linear-gradient(90deg, #A8862F, #D4AF37, #E3C25C)',
                        }}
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

// 大數字精簡顯示(萬/億),保留正負號
function shortMoney(n: number): string {
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  if (a >= 1e8) return `${sign}${(a / 1e8).toFixed(1)}億`;
  if (a >= 1e4) return `${sign}${Math.round(a / 1e4)}萬`;
  return `${sign}${Math.round(a)}`;
}

function CoreRing({
  title, value, ringValue, ringMax, color, centerLabel, centerSub, to,
}: {
  title: string; value: string; ringValue: number; ringMax: number; color: string;
  centerLabel: string; centerSub: string; to: string;
}) {
  const size = 96, stroke = 8;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(1, ringMax > 0 ? ringValue / ringMax : 0);
  return (
    <Link to={to} className="card p-5 flex flex-col items-center gap-3 group">
      <p className="text-[10px] font-bold text-slate-400 tracking-[0.16em] uppercase self-start">{title}</p>
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(212,175,55,0.1)" strokeWidth={stroke} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)} style={{ transition: 'stroke-dashoffset 0.6s ease' }} />
        </svg>
        <div className="absolute text-center">
          <div className="font-mono font-bold text-slate-800 text-base leading-none">{centerLabel}</div>
          <div className="text-[9px] text-slate-400 mt-1">{centerSub}</div>
        </div>
      </div>
      <p className="text-xs font-medium text-slate-500 text-center">{value}</p>
    </Link>
  );
}

function getCategoryLabel(cat: string): string {
  const labels: Record<string, string> = {
    real_estate: '不動產',
    vehicle: '交通工具',
    valuable: '貴重收藏',
    account: '金融帳戶',
    investment: '投資部位',
    other: '其他資產',
  };
  return labels[cat] ?? cat;
}

function StatCard({
  title,
  value,
  icon,
  hero = false,
}: {
  title: string;
  value: string;
  icon: string;
  hero?: boolean;
}) {
  return (
    <div
      className="card p-6 flex items-center justify-between"
      style={
        hero
          ? {
              background:
                'radial-gradient(ellipse 100% 140% at 0% 0%, rgba(212,175,55,0.10), transparent 55%), linear-gradient(180deg, #12151F 0%, #0E1118 100%)',
              borderColor: 'rgba(212, 175, 55, 0.28)',
            }
          : undefined
      }
    >
      <div className="space-y-1.5 min-w-0">
        <p className="text-[10px] font-bold text-slate-400 tracking-[0.18em] uppercase">{title}</p>
        <p
          className={`font-mono font-bold tracking-tight truncate ${
            hero ? 'text-2xl sm:text-3xl text-gold' : 'text-xl sm:text-2xl text-slate-800'
          }`}
        >
          {value}
        </p>
      </div>
      <div
        className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
          hero
            ? 'bg-brand-100 text-brand-700 border border-brand-200'
            : 'bg-slate-50 text-slate-500 border border-slate-200'
        }`}
      >
        <Icon name={icon} className="w-5 h-5" />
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
      className={`card px-4 py-3 flex flex-col justify-between ${
        warn ? 'border-red-300 bg-red-50' : ''
      }`}
    >
      <div className="flex items-center gap-1.5 mb-2">
        <Icon name={icon} className={`w-3.5 h-3.5 shrink-0 ${warn ? 'text-red-500' : 'text-brand-600'}`} />
        <p className="text-[11px] font-semibold text-slate-400 truncate">{label}</p>
      </div>
      <p className={`text-xl font-black font-mono leading-none ${warn ? 'text-red-600' : 'text-slate-800'}`}>
        {value}
      </p>
    </div>
  );
}
