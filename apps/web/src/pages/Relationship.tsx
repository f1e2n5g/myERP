import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import type { Milestone, Reminder, CareMessage, MilestoneCategory } from '@erp/types';

const today = () => new Date().toISOString().slice(0, 10);

const CAT_LABEL: Record<string, string> = {
  reunion: '會師', training: '結訓', finance: '財務', relationship: '關係',
  cooldown: '冷靜期', anniversary: '紀念日', other: '其他',
};

export default function Relationship() {
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [messages, setMessages] = useState<CareMessage[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reloadM = useCallback(() => api<{ data: Milestone[] }>('/api/milestones').then((r) => setMilestones(r.data)).catch((e) => setError(String(e))), []);
  const reloadR = useCallback(() => api<{ data: Reminder[] }>('/api/reminders?person=zhuang').then((r) => setReminders(r.data)).catch(() => {}), []);
  const reloadC = useCallback(() => api<{ data: CareMessage[] }>('/api/care-messages').then((r) => setMessages(r.data)).catch(() => {}), []);
  useEffect(() => { reloadM(); reloadR(); reloadC(); }, [reloadM, reloadR, reloadC]);

  const reunions = milestones.filter((m) => m.category === 'reunion' && (m.daysLeft ?? 0) >= 0).sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
  const nextReunion = reunions[0];
  const timeline = milestones.filter((m) => ['relationship', 'anniversary', 'reunion', 'cooldown'].includes(m.category));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Icon name="heart" className="w-6 h-6 text-brand-600" />
          <h2 className="font-display text-2xl font-semibold text-gold">關係經營戰區</h2>
        </div>
      </div>
      {error && <div className="p-3 bg-red-50 border border-red-200/80 rounded-lg text-sm text-red-700">{error}</div>}

      {/* ── 會師倒數 ── */}
      <section
        className="relative overflow-hidden rounded-3xl p-8 text-center"
        style={{ background: 'radial-gradient(ellipse 80% 120% at 50% -10%, rgba(217,95,102,0.18), transparent 60%), linear-gradient(150deg,#16121A 0%,#0B0E15 70%)', border: '1px solid rgba(217,95,102,0.2)' }}
      >
        <p className="text-[10px] font-semibold uppercase tracking-[0.35em] text-rose-300/70 mb-2">距下次會師</p>
        {nextReunion ? (
          <>
            <p className="font-mono text-6xl font-black text-rose-200 leading-none">{nextReunion.daysLeft}</p>
            <p className="text-sm text-slate-400 mt-3">天 · {nextReunion.title}（{nextReunion.date}）</p>
          </>
        ) : (
          <p className="text-slate-400 text-sm py-4">尚未設定會師日期 — 在下方時間軸新增一個「會師」里程碑</p>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ── 關係里程碑時間軸 ── */}
        <MilestoneTimeline timeline={timeline} reload={reloadM} setError={setError} />

        {/* ── 壯壯關懷面板 ── */}
        <div className="space-y-6">
          <ZhuangReminders reminders={reminders} reload={reloadR} setError={setError} />
          <CareLibrary messages={messages} reload={reloadC} setError={setError} />
        </div>
      </div>
    </div>
  );
}

// ── 里程碑時間軸 ──
function MilestoneTimeline({ timeline, reload, setError }: { timeline: Milestone[]; reload: () => void; setError: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ title: '', date: today(), category: 'relationship' as MilestoneCategory, pinned: false });

  const add = async () => {
    if (!draft.title.trim()) return;
    try { await api('/api/milestones', { method: 'POST', body: JSON.stringify(draft) }); setOpen(false); setDraft({ title: '', date: today(), category: 'relationship', pinned: false }); reload(); }
    catch (e) { setError(String(e)); }
  };
  const del = async (id: string) => { if (!confirm('刪除此里程碑？')) return; await api(`/api/milestones/${id}`, { method: 'DELETE' }); reload(); };
  const togglePin = async (m: Milestone) => { await api(`/api/milestones/${m.id}`, { method: 'PATCH', body: JSON.stringify({ pinned: !m.pinned }) }); reload(); };

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Icon name="calendar" className="w-4 h-4 text-brand-600" /> 關係里程碑時間軸</h3>
        <button onClick={() => setOpen(true)} className="btn-secondary text-xs">新增</button>
      </div>
      <div className="card p-5">
        <div className="relative pl-5 space-y-5 before:absolute before:left-1.5 before:top-1 before:bottom-1 before:w-px before:bg-slate-200">
          {timeline.map((m) => (
            <div key={m.id} className="relative group">
              <span className="absolute -left-[15px] top-1 w-3 h-3 rounded-full bg-brand-500 border-2 border-white" />
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="badge bg-slate-100 text-slate-600">{CAT_LABEL[m.category]}</span>
                    <span className="text-sm font-semibold text-slate-800">{m.title}</span>
                  </div>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">{m.date} · {(m.daysLeft ?? 0) >= 0 ? `還有 ${m.daysLeft} 天` : `已過 ${-(m.daysLeft ?? 0)} 天`}</p>
                </div>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => togglePin(m)} className={`btn-ghost text-[11px] px-2 py-1 ${m.pinned ? 'text-brand-600' : ''}`}>{m.pinned ? '已釘' : '釘選'}</button>
                  <button onClick={() => del(m.id)} className="btn-ghost text-[11px] px-2 py-1 text-red-500">刪</button>
                </div>
              </div>
            </div>
          ))}
          {timeline.length === 0 && <p className="text-sm text-slate-400 text-center py-4">尚無里程碑</p>}
        </div>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="新增里程碑">
        <div className="space-y-4">
          <label className="block"><span className="label">標題 *</span><input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="input" autoFocus /></label>
          <div className="grid grid-cols-2 gap-4">
            <label className="block"><span className="label">日期</span><input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className="input" /></label>
            <label className="block"><span className="label">類別</span>
              <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as MilestoneCategory })} className="select">
                {Object.entries(CAT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={draft.pinned} onChange={(e) => setDraft({ ...draft, pinned: e.target.checked })} className="accent-brand-600" /> 釘選到戰情總覽倒數</label>
          <div className="flex gap-2 justify-end pt-2 border-t border-slate-100">
            <button onClick={() => setOpen(false)} className="btn-secondary">取消</button>
            <button onClick={add} disabled={!draft.title.trim()} className="btn-primary">建立</button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

// ── 壯壯補劑提醒 ──
function ZhuangReminders({ reminders, reload, setError }: { reminders: Reminder[]; reload: () => void; setError: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ title: '', type: 'supplement', cadence: 'daily' });
  const add = async () => {
    if (!draft.title.trim()) return;
    try { await api('/api/reminders', { method: 'POST', body: JSON.stringify({ ...draft, targetPerson: 'zhuang' }) }); setOpen(false); setDraft({ title: '', type: 'supplement', cadence: 'daily' }); reload(); }
    catch (e) { setError(String(e)); }
  };
  const markDone = async (r: Reminder) => { await api(`/api/reminders/${r.id}`, { method: 'PATCH', body: JSON.stringify({ lastDoneDate: today() }) }); reload(); };
  const del = async (id: string) => { if (!confirm('刪除提醒？')) return; await api(`/api/reminders/${id}`, { method: 'DELETE' }); reload(); };

  return (
    <section className="card p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Icon name="pill" className="w-4 h-4 text-rose-400" /> 壯壯關懷 · 補劑提醒</h3>
        <button onClick={() => setOpen(true)} className="btn-secondary text-xs">新增</button>
      </div>
      <div className="space-y-2">
        {reminders.map((r) => {
          const doneToday = r.lastDoneDate === today();
          return (
            <div key={r.id} className="flex items-center gap-3">
              <button onClick={() => markDone(r)} className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${doneToday ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 text-transparent'}`}><Icon name="check" className="w-4 h-4" /></button>
              <span className={`flex-1 text-sm ${doneToday ? 'text-slate-400' : 'text-slate-700'}`}>{r.title}</span>
              <span className="text-[10px] text-slate-400">{r.cadence === 'daily' ? '每日' : r.cadence}</span>
              <button onClick={() => del(r.id)} className="btn-ghost text-[11px] px-2 py-1 text-red-500">刪</button>
            </div>
          );
        })}
        {reminders.length === 0 && <p className="text-sm text-slate-400 text-center py-3">尚無提醒（護肝片 / 鋅 / 益生菌…）</p>}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="新增壯壯提醒">
        <div className="space-y-4">
          <label className="block"><span className="label">提醒內容 *</span><input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="input" placeholder="例：晚餐後吃護肝片" autoFocus /></label>
          <div className="grid grid-cols-2 gap-4">
            <label className="block"><span className="label">類型</span>
              <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })} className="select">
                <option value="supplement">補劑</option><option value="care">關心</option><option value="important_date">重要日</option><option value="other">其他</option>
              </select></label>
            <label className="block"><span className="label">頻率</span>
              <select value={draft.cadence} onChange={(e) => setDraft({ ...draft, cadence: e.target.value })} className="select">
                <option value="daily">每日</option><option value="weekly">每週</option><option value="monthly">每月</option><option value="once">一次</option>
              </select></label>
          </div>
          <div className="flex gap-2 justify-end pt-2 border-t border-slate-100">
            <button onClick={() => setOpen(false)} className="btn-secondary">取消</button>
            <button onClick={add} disabled={!draft.title.trim()} className="btn-primary">建立</button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

// ── 關心訊息草稿庫 ──
function CareLibrary({ messages, reload, setError }: { messages: CareMessage[]; reload: () => void; setError: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('general');
  const [copied, setCopied] = useState<string | null>(null);
  const CAT: Record<string, string> = { morning: '早安', night: '晚安', comfort: '安慰', flirt: '撩', general: '一般' };

  const add = async () => {
    if (!content.trim()) return;
    try { await api('/api/care-messages', { method: 'POST', body: JSON.stringify({ content, category }) }); setOpen(false); setContent(''); reload(); }
    catch (e) { setError(String(e)); }
  };
  const copy = async (m: CareMessage) => {
    try { await navigator.clipboard.writeText(m.content); } catch { /* ignore */ }
    setCopied(m.id); setTimeout(() => setCopied(null), 1500);
    api(`/api/care-messages/${m.id}/used`, { method: 'POST' }).then(reload).catch(() => {});
  };
  const del = async (id: string) => { if (!confirm('刪除訊息？')) return; await api(`/api/care-messages/${id}`, { method: 'DELETE' }); reload(); };

  return (
    <section className="card p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Icon name="chat" className="w-4 h-4 text-rose-400" /> 關心訊息草稿庫</h3>
        <button onClick={() => setOpen(true)} className="btn-secondary text-xs">新增</button>
      </div>
      <div className="space-y-2 max-h-72 overflow-y-auto">
        {messages.map((m) => (
          <div key={m.id} className="group p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm text-slate-700 leading-relaxed flex-1">{m.content}</p>
              <span className="badge bg-rose-50 text-rose-500 border border-rose-200 shrink-0">{CAT[m.category] ?? m.category}</span>
            </div>
            <div className="flex items-center justify-between mt-2">
              <span className="text-[10px] text-slate-400">用過 {m.usedCount} 次</span>
              <div className="flex gap-1">
                <button onClick={() => copy(m)} className="btn-ghost text-[11px] px-2 py-1">{copied === m.id ? '已複製 ✓' : '複製'}</button>
                <button onClick={() => del(m.id)} className="btn-ghost text-[11px] px-2 py-1 text-red-500">刪</button>
              </div>
            </div>
          </div>
        ))}
        {messages.length === 0 && <p className="text-sm text-slate-400 text-center py-3">尚無草稿，先存一些常用的關心句</p>}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="新增關心訊息">
        <div className="space-y-4">
          <label className="block"><span className="label">內容 *</span><textarea value={content} onChange={(e) => setContent(e.target.value)} className="input min-h-[100px]" autoFocus /></label>
          <label className="block"><span className="label">分類</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="select">
              {Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <div className="flex gap-2 justify-end pt-2 border-t border-slate-100">
            <button onClick={() => setOpen(false)} className="btn-secondary">取消</button>
            <button onClick={add} disabled={!content.trim()} className="btn-primary">儲存</button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
