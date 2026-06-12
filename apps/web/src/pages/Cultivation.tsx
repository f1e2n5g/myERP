import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import type { DailyLog, Streak, SprintGoal, SupplementItem } from '@erp/types';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

const JADE = '#3DBA8B';
const GOLD = '#D4AF37';
const VERMILLION = '#D95F66';
const today = () => new Date().toISOString().slice(0, 10);

const WORKOUT_PARTS = ['胸', '背', '腿', '肩', '手臂', '核心', '有氧', '休息'];

// ── 環形進度 ──
function Ring({ value, max, size = 120, stroke = 10, color = JADE, label, sub }: { value: number; max: number; size?: number; stroke?: number; color?: string; label: string; sub: string }) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(1, max > 0 ? value / max : 0);
  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(212,175,55,0.1)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)} style={{ transition: 'stroke-dashoffset 0.6s ease' }} />
      </svg>
      <div className="absolute text-center">
        <div className="font-mono font-bold text-slate-800 text-lg leading-none">{label}</div>
        <div className="text-[10px] text-slate-400 mt-1">{sub}</div>
      </div>
    </div>
  );
}

export default function Cultivation() {
  const [log, setLog] = useState<DailyLog | null>(null);
  const [history, setHistory] = useState<DailyLog[]>([]);
  const [streaks, setStreaks] = useState<Streak[]>([]);
  const [goals, setGoals] = useState<SprintGoal[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reloadLog = useCallback(() => {
    api<{ data: DailyLog | null }>(`/api/daily-logs?date=${today()}`).then((r) => setLog(r.data)).catch((e) => setError(String(e)));
  }, []);
  const reloadHistory = useCallback(() => {
    const from = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
    api<{ data: DailyLog[] }>(`/api/daily-logs?from=${from}&to=${today()}`).then((r) => setHistory(r.data)).catch(() => {});
  }, []);
  const reloadStreaks = useCallback(() => api<{ data: Streak[] }>('/api/streaks').then((r) => setStreaks(r.data)).catch(() => {}), []);
  const reloadGoals = useCallback(() => api<{ data: SprintGoal[] }>('/api/sprint-goals').then((r) => setGoals(r.data)).catch(() => {}), []);

  useEffect(() => { reloadLog(); reloadHistory(); reloadStreaks(); reloadGoals(); }, [reloadLog, reloadHistory, reloadStreaks, reloadGoals]);

  const patchLog = async (patch: Partial<DailyLog> & { supplements?: SupplementItem[] }) => {
    try {
      const r = await api<{ data: DailyLog }>('/api/daily-logs', { method: 'PUT', body: JSON.stringify({ date: today(), ...patch }) });
      setLog(r.data);
      reloadHistory();
    } catch (e) { setError(String(e)); }
  };

  const water = log?.waterMl ?? 0;
  const supplements = log?.supplements ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Icon name="flame" className="w-6 h-6 text-brand-600" />
        <h2 className="font-display text-2xl font-semibold text-gold">自我修煉戰區</h2>
      </div>
      {error && <div className="p-3 bg-red-50 border border-red-200/80 rounded-lg text-sm text-red-700">{error}</div>}

      {/* ── 今日追蹤 ── */}
      <section className="card p-6">
        <h3 className="text-sm font-bold text-slate-800 mb-5 flex items-center gap-2"><Icon name="drop" className="w-4 h-4 text-brand-600" /> 今日追蹤 · {today()}</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
          {/* 水量環 */}
          <div className="flex flex-col items-center gap-3">
            <Ring value={water} max={3000} color={JADE} label={`${water}`} sub={`/ 3000 cc`} />
            <div className="flex gap-2">
              {[250, 500].map((n) => (
                <button key={n} onClick={() => patchLog({ waterMl: water + n })} className="btn-secondary text-xs px-3 py-1.5">+{n}</button>
              ))}
              <button onClick={() => patchLog({ waterMl: Math.max(0, water - 250) })} className="btn-ghost text-xs px-3 py-1.5">-250</button>
            </div>
          </div>

          {/* 健身 */}
          <div className="space-y-3">
            <button
              onClick={() => patchLog({ workoutDone: !log?.workoutDone })}
              className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl border transition-all ${log?.workoutDone ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-slate-50 border-slate-200 text-slate-500'}`}
            >
              <Icon name="dumbbell" className="w-5 h-5" />
              {log?.workoutDone ? '今日已重訓 ✓' : '尚未重訓'}
            </button>
            <select value={log?.workoutPart ?? ''} onChange={(e) => patchLog({ workoutPart: e.target.value || null })} className="select w-full text-sm">
              <option value="">選擇部位…</option>
              {WORKOUT_PARTS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          {/* 體重體脂能量 */}
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">體重 kg</span>
              <input type="number" step="0.1" defaultValue={log?.weightKg ?? ''} onBlur={(e) => e.target.value && patchLog({ weightKg: Number(e.target.value) })} className="input font-mono" /></label>
            <label className="block"><span className="label">體脂 %</span>
              <input type="number" step="0.1" defaultValue={log?.bodyFatPct ?? ''} onBlur={(e) => e.target.value && patchLog({ bodyFatPct: Number(e.target.value) })} className="input font-mono" /></label>
            <label className="block col-span-2"><span className="label">能量 / 情緒 (1-5)</span>
              <div className="flex gap-1.5 mt-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} onClick={() => patchLog({ energy: n })} className={`flex-1 py-1.5 rounded-lg text-xs font-mono border ${log?.energy === n ? 'bg-brand-100 border-brand-300 text-brand-700' : 'bg-slate-50 border-slate-200 text-slate-400'}`}>{n}</button>
                ))}
              </div>
            </label>
          </div>
        </div>
      </section>

      {/* ── 補劑 SOP ── */}
      <SupplementSOP supplements={supplements} onChange={(s) => patchLog({ supplements: s })} />

      {/* ── 紀律計數器 ── */}
      <StreakSection streaks={streaks} reload={reloadStreaks} setError={setError} />

      {/* ── 百日衝刺 ── */}
      <SprintSection goals={goals} reload={reloadGoals} setError={setError} />

      {/* ── 體重體脂趨勢 ── */}
      <section className="card p-6">
        <h3 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2"><Icon name="trending" className="w-4 h-4 text-brand-600" /> 體重 / 體脂趨勢</h3>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={[...history].reverse().filter((h) => h.weightKg != null || h.bodyFatPct != null)} margin={{ left: -10, right: 10, top: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(212,175,55,0.07)" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#7C8499' }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="w" tick={{ fontSize: 10, fill: '#7C8499' }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
              <YAxis yAxisId="bf" orientation="right" tick={{ fontSize: 10, fill: '#7C8499' }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
              <Tooltip contentStyle={{ borderRadius: 12, background: 'rgba(13,16,24,0.96)', border: '1px solid rgba(212,175,55,0.25)', color: '#E8EBF2' }} />
              <Line yAxisId="w" type="monotone" dataKey="weightKg" name="體重" stroke={GOLD} strokeWidth={2} dot={false} connectNulls />
              <Line yAxisId="bf" type="monotone" dataKey="bodyFatPct" name="體脂" stroke={VERMILLION} strokeWidth={2} dot={false} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}

// ── 補劑 SOP ──
function SupplementSOP({ supplements, onChange }: { supplements: SupplementItem[]; onChange: (s: SupplementItem[]) => void }) {
  const [name, setName] = useState('');
  const done = supplements.filter((s) => s.done).length;
  return (
    <section className="card p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Icon name="pill" className="w-4 h-4 text-brand-600" /> 補劑 SOP 清單</h3>
        <span className="text-xs font-mono text-slate-400">{done}/{supplements.length} 完成</span>
      </div>
      <div className="space-y-2">
        {supplements.map((s, i) => (
          <div key={i} className="flex items-center gap-3">
            <button onClick={() => onChange(supplements.map((x, j) => j === i ? { ...x, done: !x.done } : x))}
              className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${s.done ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 text-transparent'}`}>
              <Icon name="check" className="w-4 h-4" />
            </button>
            <span className={`flex-1 text-sm ${s.done ? 'line-through text-slate-400' : 'text-slate-700'}`}>{s.name}</span>
            <button onClick={() => onChange(supplements.filter((_, j) => j !== i))} className="btn-ghost text-xs px-2 py-1">移除</button>
          </div>
        ))}
        {supplements.length === 0 && <p className="text-sm text-slate-400 text-center py-3">尚未設定補劑（例：護肝片、鋅、益生菌）</p>}
      </div>
      <div className="flex gap-2 mt-4">
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) { onChange([...supplements, { name: name.trim(), done: false }]); setName(''); } }} placeholder="新增補劑後按 Enter" className="input flex-1 text-sm" />
        <button onClick={() => { if (name.trim()) { onChange([...supplements, { name: name.trim(), done: false }]); setName(''); } }} className="btn-secondary text-sm">新增</button>
      </div>
    </section>
  );
}

// ── 紀律計數器 ──
function StreakSection({ streaks, reload, setError }: { streaks: Streak[]; reload: () => void; setError: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [key, setKey] = useState<Streak['key']>('nofap');
  const PRESET: Record<string, string> = { nofap: 'NoFap', checkin: '連續打卡', cold_shower: '物理冷卻', custom: '自訂' };

  const add = async () => {
    try {
      await api('/api/streaks', { method: 'POST', body: JSON.stringify({ key, label: label || PRESET[key], startDate: today() }) });
      setOpen(false); setLabel(''); reload();
    } catch (e) { setError(String(e)); }
  };
  const reset = async (id: string) => { if (!confirm('結算目前天數並重新計算？')) return; await api(`/api/streaks/${id}/reset`, { method: 'POST' }); reload(); };
  const del = async (id: string) => { if (!confirm('刪除此計數器？')) return; await api(`/api/streaks/${id}`, { method: 'DELETE' }); reload(); };

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Icon name="target" className="w-4 h-4 text-brand-600" /> 紀律計數器</h3>
        <button onClick={() => setOpen(true)} className="btn-secondary text-xs">新增計數器</button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {streaks.map((s) => (
          <div key={s.id} className="card p-5 text-center relative group">
            <p className="text-[11px] font-semibold text-slate-400 tracking-wide">{s.label}</p>
            <p className="font-mono text-4xl font-black text-gold my-2 leading-none">{s.currentDays ?? 0}</p>
            <p className="text-[10px] text-slate-400">天 · 最佳 {s.bestDays}</p>
            <div className="flex gap-1 justify-center mt-3">
              <button onClick={() => reset(s.id)} className="btn-ghost text-[11px] px-2 py-1">重置</button>
              <button onClick={() => del(s.id)} className="btn-ghost text-[11px] px-2 py-1 text-red-500">刪</button>
            </div>
          </div>
        ))}
        {streaks.length === 0 && <p className="col-span-full text-sm text-slate-400 text-center py-6 card">尚無計數器，建立 NoFap / 連續打卡 / 物理冷卻</p>}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="新增紀律計數器">
        <div className="space-y-4">
          <label className="block"><span className="label">類型</span>
            <select value={key} onChange={(e) => setKey(e.target.value as Streak['key'])} className="select">
              {Object.entries(PRESET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="block"><span className="label">名稱（留空用預設）</span>
            <input value={label} onChange={(e) => setLabel(e.target.value)} className="input" placeholder={PRESET[key]} /></label>
          <div className="flex gap-2 justify-end pt-2 border-t border-slate-100">
            <button onClick={() => setOpen(false)} className="btn-secondary">取消</button>
            <button onClick={add} className="btn-primary">建立</button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

// ── 百日衝刺 + GitHub 熱力圖 ──
function SprintSection({ goals, reload, setError }: { goals: SprintGoal[]; reload: () => void; setError: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<SprintGoal['category']>('cert');
  const CAT: Record<string, string> = { cert: '證照備考', github: 'GitHub', python: 'Python 專案', fitness: '健身', other: '其他' };

  const add = async () => {
    if (!title.trim()) return;
    try { await api('/api/sprint-goals', { method: 'POST', body: JSON.stringify({ title, category }) }); setOpen(false); setTitle(''); reload(); }
    catch (e) { setError(String(e)); }
  };
  const setProgress = async (id: string, progress: number) => { await api(`/api/sprint-goals/${id}`, { method: 'PATCH', body: JSON.stringify({ progress, status: progress >= 100 ? 'done' : 'active' }) }); reload(); };
  const del = async (id: string) => { if (!confirm('刪除？')) return; await api(`/api/sprint-goals/${id}`, { method: 'DELETE' }); reload(); };

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Icon name="target" className="w-4 h-4 text-brand-600" /> 百日衝刺</h3>
        <button onClick={() => setOpen(true)} className="btn-secondary text-xs">新增目標</button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
        {goals.map((g) => (
          <div key={g.id} className="card p-5">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="badge bg-slate-100 text-slate-600">{CAT[g.category]}</span>
                <span className="text-sm font-semibold text-slate-800">{g.title}</span>
              </div>
              <button onClick={() => del(g.id)} className="btn-ghost text-[11px] px-2 py-0.5 text-red-500">刪</button>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden mb-2">
              <div className="h-full rounded-full transition-all duration-500" style={{ width: `${g.progress}%`, background: 'linear-gradient(90deg,#A8862F,#D4AF37,#E3C25C)' }} />
            </div>
            <div className="flex items-center justify-between">
              <input type="range" min={0} max={100} value={g.progress} onChange={(e) => setProgress(g.id, Number(e.target.value))} className="flex-1 accent-brand-600" />
              <span className="font-mono text-xs text-slate-500 w-10 text-right">{g.progress}%</span>
            </div>
          </div>
        ))}
        {goals.length === 0 && <p className="col-span-full text-sm text-slate-400 text-center py-6 card">尚無衝刺目標（證照 / GitHub / Python 里程碑）</p>}
      </div>
      <GithubHeatmap />
      <Modal open={open} onClose={() => setOpen(false)} title="新增衝刺目標">
        <div className="space-y-4">
          <label className="block"><span className="label">類別</span>
            <select value={category} onChange={(e) => setCategory(e.target.value as SprintGoal['category'])} className="select">
              {Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label className="block"><span className="label">標題 *</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="input" autoFocus /></label>
          <div className="flex gap-2 justify-end pt-2 border-t border-slate-100">
            <button onClick={() => setOpen(false)} className="btn-secondary">取消</button>
            <button onClick={add} disabled={!title.trim()} className="btn-primary">建立</button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

interface HeatDay { date: string; count: number; level: number }
function GithubHeatmap() {
  const [username, setUsername] = useState(() => localStorage.getItem('erp.githubUser') ?? '');
  const [days, setDays] = useState<HeatDay[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    if (!username.trim()) return;
    setLoading(true); setErr(null);
    localStorage.setItem('erp.githubUser', username.trim());
    try {
      const r = await api<{ data: { days: HeatDay[]; totalContributions: number } }>(`/api/github/heatmap?username=${encodeURIComponent(username.trim())}`);
      setDays(r.data.days); setTotal(r.data.totalContributions);
    } catch (e) { setErr(String(e)); } finally { setLoading(false); }
  };
  useEffect(() => { if (username) load(); /* eslint-disable-next-line */ }, []);

  const COLORS = ['rgba(212,175,55,0.08)', 'rgba(61,186,139,0.35)', 'rgba(61,186,139,0.55)', 'rgba(61,186,139,0.75)', '#3DBA8B'];
  // 補齊到 7 的倍數方便分週
  const padded = days.slice(-(7 * 20));

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
        <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Icon name="trending" className="w-4 h-4 text-brand-600" /> GitHub 提交熱力圖</h4>
        <div className="flex gap-2">
          <input value={username} onChange={(e) => setUsername(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} placeholder="GitHub 帳號" className="input text-xs py-1.5 w-36" />
          <button onClick={load} className="btn-secondary text-xs" disabled={loading}>{loading ? '載入…' : '查詢'}</button>
        </div>
      </div>
      {err && <p className="text-xs text-red-500 mb-2">{err}</p>}
      {padded.length > 0 ? (
        <>
          <div className="flex flex-wrap gap-[3px]" style={{ maxWidth: '100%' }}>
            {padded.map((d) => (
              <div key={d.date} title={`${d.date} · ${d.count} 次貢獻`} className="w-[11px] h-[11px] rounded-[2px]" style={{ background: COLORS[d.level] }} />
            ))}
          </div>
          <p className="text-[11px] text-slate-400 mt-3">近期共 <span className="font-mono text-slate-600">{total}</span> 次貢獻</p>
        </>
      ) : (
        <p className="text-xs text-slate-400 text-center py-4">輸入 GitHub 帳號查詢貢獻熱力圖（後端走真實 GitHub API）</p>
      )}
    </div>
  );
}
