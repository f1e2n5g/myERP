import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import type { Decision, DailyHexagram } from '@erp/types';

const today = () => new Date().toISOString().slice(0, 10);

interface DailyOracle extends DailyHexagram {
  baziDay: { stem: string; branch: string } | null;
}

const emptyDraft = (): Decision => ({
  id: '', title: '', date: today(), rationalMd: '', mysticalMd: '', choice: '', expectedOutcome: '',
  status: 'pending', actualOutcome: null, accuracyScore: null, aiReviewMd: null, reviewedAt: null, createdAt: '', updatedAt: '',
});

export default function Decisions() {
  const [oracle, setOracle] = useState<DailyOracle | null>(null);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Decision>(emptyDraft());
  const [reviewing, setReviewing] = useState(false);

  const reload = useCallback(() => api<{ data: Decision[] }>('/api/decisions').then((r) => setDecisions(r.data)).catch((e) => setError(String(e))), []);
  useEffect(() => {
    api<{ data: DailyOracle }>('/api/hexagram/daily').then((r) => setOracle(r.data)).catch(() => {});
    reload();
  }, [reload]);

  const openNew = () => { setDraft(emptyDraft()); setOpen(true); };
  const openEdit = (d: Decision) => { setDraft(d); setOpen(true); };

  const save = async () => {
    if (!draft.title.trim()) return;
    try {
      if (draft.id) {
        const body = { title: draft.title, date: draft.date, rationalMd: draft.rationalMd, mysticalMd: draft.mysticalMd, choice: draft.choice, expectedOutcome: draft.expectedOutcome, actualOutcome: draft.actualOutcome };
        const r = await api<{ data: Decision }>(`/api/decisions/${draft.id}`, { method: 'PATCH', body: JSON.stringify(body) });
        setDraft(r.data);
      } else {
        const body = { title: draft.title, date: draft.date, rationalMd: draft.rationalMd, mysticalMd: draft.mysticalMd, choice: draft.choice, expectedOutcome: draft.expectedOutcome };
        await api('/api/decisions', { method: 'POST', body: JSON.stringify(body) });
        setOpen(false);
      }
      reload();
    } catch (e) { setError(String(e)); }
  };

  const runReview = async () => {
    if (!draft.id || !draft.actualOutcome?.trim()) { setError('請先填寫並儲存「實際結果」再評分'); return; }
    setReviewing(true); setError(null);
    try {
      // 先存實際結果,再評分
      await api(`/api/decisions/${draft.id}`, { method: 'PATCH', body: JSON.stringify({ actualOutcome: draft.actualOutcome }) });
      const r = await api<{ data: Decision }>(`/api/decisions/${draft.id}/review`, { method: 'POST' });
      setDraft(r.data); reload();
    } catch (e) { setError(String(e)); } finally { setReviewing(false); }
  };

  const del = async (id: string) => { if (!confirm('刪除此決策？')) return; await api(`/api/decisions/${id}`, { method: 'DELETE' }); setOpen(false); reload(); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3"><Icon name="scale" className="w-6 h-6 text-brand-600" /><h2 className="font-display text-2xl font-semibold text-gold">玄學決策戰區</h2></div>
        <button onClick={openNew} className="btn-primary"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>新決策</button>
      </div>
      {error && <div className="p-3 bg-red-50 border border-red-200/80 rounded-lg text-sm text-red-700">{error}</div>}

      {/* ── 每日卦象面板 ── */}
      {oracle && (
        <section className="relative overflow-hidden rounded-3xl p-6 sm:p-7" style={{ background: 'radial-gradient(ellipse 90% 120% at 85% -20%, rgba(138,99,210,0.16), transparent 55%), linear-gradient(150deg,#13111D 0%,#0B0E15 70%)', border: '1px solid rgba(138,99,210,0.2)' }}>
          <div className="flex items-center gap-6">
            <div className="text-center shrink-0">
              <div className="text-6xl leading-none text-purple-200" style={{ fontFamily: 'serif' }}>{oracle.symbol}</div>
              <p className="font-display text-lg text-purple-100 mt-2">{oracle.name}</p>
            </div>
            <div className="min-w-0 space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-purple-300/70">今日卦象 · {oracle.date}</p>
              <p className="text-sm text-slate-300">上卦 <span className="text-purple-200 font-semibold">{oracle.upper}</span> · 下卦 <span className="text-purple-200 font-semibold">{oracle.lower}</span>{oracle.baziDay && <> · 流日 <span className="text-purple-200 font-semibold font-mono">{oracle.baziDay.stem}{oracle.baziDay.branch}</span></>}</p>
              <p className="text-sm text-slate-400 leading-relaxed">{oracle.judgement}</p>
              <p className="text-sm text-purple-100/90 leading-relaxed pt-1">◆ {oracle.advice}</p>
            </div>
          </div>
        </section>
      )}

      {/* ── 決策日誌 ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {decisions.map((d) => (
          <button key={d.id} onClick={() => openEdit(d)} className="card p-5 text-left hover:border-brand-300 transition-colors">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold text-slate-800">{d.title}</span>
              {d.status === 'verified'
                ? <span className="badge bg-purple-50 text-purple-600 border border-purple-200">已驗證 {d.accuracyScore}分</span>
                : <span className="badge bg-amber-50 text-amber-600 border border-amber-200">待驗證</span>}
            </div>
            <p className="text-[11px] text-slate-400 font-mono mb-2">{d.date}</p>
            {d.choice && <p className="text-xs text-slate-500 line-clamp-2"><span className="text-slate-400">選擇：</span>{d.choice}</p>}
            {d.status === 'verified' && (
              <div className="mt-3 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${d.accuracyScore ?? 0}%`, background: 'linear-gradient(90deg,#6D5BBA,#8A63D2)' }} />
              </div>
            )}
          </button>
        ))}
        {decisions.length === 0 && <p className="col-span-full text-sm text-slate-400 text-center py-10 card">尚無決策紀錄。重大決策同時記下「理性分析」與「命理依據」,事後讓 AI 評準確度。</p>}
      </div>

      {/* ── 決策詳情 / 新增 ── */}
      <Modal open={open} onClose={() => setOpen(false)} title={draft.id ? '決策詳情' : '記錄新決策'}>
        <div className="space-y-4">
          <label className="block"><span className="label">標題 *</span><input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="input" autoFocus /></label>
          <label className="block"><span className="label">日期</span><input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className="input" /></label>
          <label className="block"><span className="label">理性分析</span><textarea value={draft.rationalMd} onChange={(e) => setDraft({ ...draft, rationalMd: e.target.value })} className="input min-h-[70px]" placeholder="數據、邏輯、利弊…" /></label>
          <label className="block"><span className="label">命理依據</span><textarea value={draft.mysticalMd} onChange={(e) => setDraft({ ...draft, mysticalMd: e.target.value })} className="input min-h-[70px]" placeholder="卦象、八字流日、紫微…" /></label>
          <div className="grid grid-cols-1 gap-4">
            <label className="block"><span className="label">當時的選擇</span><input value={draft.choice} onChange={(e) => setDraft({ ...draft, choice: e.target.value })} className="input" /></label>
            <label className="block"><span className="label">預期結果</span><input value={draft.expectedOutcome} onChange={(e) => setDraft({ ...draft, expectedOutcome: e.target.value })} className="input" /></label>
          </div>

          {draft.id && (
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <label className="block"><span className="label">實際結果（事後填寫）</span><textarea value={draft.actualOutcome ?? ''} onChange={(e) => setDraft({ ...draft, actualOutcome: e.target.value })} className="input min-h-[70px]" placeholder="事情後來怎麼發展？" /></label>
              {draft.status === 'verified' && draft.aiReviewMd && (
                <div className="rounded-xl p-4 bg-purple-50/60 border border-purple-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-purple-700">AI 覆盤</span>
                    <span className="font-mono font-bold text-purple-700 text-lg">{draft.accuracyScore} / 100</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">{draft.aiReviewMd}</p>
                </div>
              )}
              <button onClick={runReview} disabled={reviewing || !draft.actualOutcome?.trim()} className="btn-primary w-full justify-center">
                {reviewing ? 'AI 評分中…' : draft.status === 'verified' ? '重新 AI 評分' : 'AI 事後驗證評分'}
              </button>
            </div>
          )}

          <div className="flex gap-2 justify-between pt-2 border-t border-slate-100">
            {draft.id ? <button onClick={() => del(draft.id)} className="btn-danger">刪除</button> : <span />}
            <div className="flex gap-2">
              <button onClick={() => setOpen(false)} className="btn-secondary">關閉</button>
              <button onClick={save} disabled={!draft.title.trim()} className="btn-primary">{draft.id ? '儲存' : '建立'}</button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
