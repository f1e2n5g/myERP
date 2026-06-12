import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import type { PartnerEntry, FixedExpense, Currency } from '@erp/types';

const today = () => new Date().toISOString().slice(0, 10);
const PIN_KEY = 'erp.partnerPinHash';
const OPENING_KEY = 'erp.partnerOpening';
const CURRENCIES: Currency[] = ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP'];

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const fmt = (n: number, c = 'TWD') => new Intl.NumberFormat('zh-TW', { style: 'currency', currency: c, maximumFractionDigits: 0 }).format(n);

export default function Partner() {
  const [unlocked, setUnlocked] = useState(false);
  const hasPin = !!localStorage.getItem(PIN_KEY);
  return unlocked ? <PartnerVault /> : <PinGate hasPin={hasPin} onUnlock={() => setUnlocked(true)} />;
}

// ── PIN 鎖 ──
function PinGate({ hasPin, onUnlock }: { hasPin: boolean; onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    if (!hasPin) {
      if (pin.length < 4) return setErr('PIN 至少 4 碼');
      if (pin !== pin2) return setErr('兩次輸入不一致');
      localStorage.setItem(PIN_KEY, await sha256(pin));
      return onUnlock();
    }
    const stored = localStorage.getItem(PIN_KEY);
    if ((await sha256(pin)) === stored) onUnlock();
    else setErr('PIN 錯誤');
  };

  return (
    <div className="max-w-sm mx-auto mt-16">
      <div className="rounded-3xl p-8 text-center" style={{ background: 'radial-gradient(ellipse 80% 120% at 50% -10%, rgba(217,95,102,0.16), transparent 60%), linear-gradient(150deg,#16121A 0%,#0B0E15 70%)', border: '1px solid rgba(217,95,102,0.22)' }}>
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center mb-4">
          <Icon name="lock" className="w-7 h-7 text-rose-300" />
        </div>
        <h2 className="font-display text-xl font-semibold text-rose-100">壯壯專區</h2>
        <p className="text-xs text-slate-400 mt-1 mb-6">{hasPin ? '輸入 PIN 解鎖' : '首次進入,請設定 PIN 保護此區'}</p>
        <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && hasPin && submit()} placeholder="PIN" className="input text-center font-mono tracking-[0.4em] mb-3" autoFocus />
        {!hasPin && <input type="password" inputMode="numeric" value={pin2} onChange={(e) => setPin2(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="再次輸入" className="input text-center font-mono tracking-[0.4em] mb-3" />}
        {err && <p className="text-xs text-red-400 mb-3">{err}</p>}
        <button onClick={submit} className="btn-primary w-full justify-center">{hasPin ? '解鎖' : '設定並進入'}</button>
        <p className="text-[10px] text-slate-500 mt-4 leading-relaxed">此 PIN 僅在本機驗證以區隔顯示,並非伺服器端加密;資料仍儲存於你的 Cloudflare D1。</p>
      </div>
    </div>
  );
}

// ── 解鎖後的金庫 ──
function PartnerVault() {
  const [entries, setEntries] = useState<PartnerEntry[]>([]);
  const [fixed, setFixed] = useState<FixedExpense[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<number>(() => Number(localStorage.getItem(OPENING_KEY) ?? 0));

  const reloadE = useCallback(() => api<{ data: PartnerEntry[] }>('/api/partner/ledger').then((r) => setEntries(r.data)).catch((e) => setError(String(e))), []);
  const reloadF = useCallback(() => api<{ data: FixedExpense[] }>('/api/fixed-expenses?person=zhuang').then((r) => setFixed(r.data)).catch(() => {}), []);
  useEffect(() => { reloadE(); reloadF(); }, [reloadE, reloadF]);

  const income = entries.filter((e) => e.direction === 'income').reduce((a, b) => a + b.amount, 0);
  const expense = entries.filter((e) => e.direction === 'expense').reduce((a, b) => a + b.amount, 0);
  const balance = opening + income - expense;

  return (
    <div className="space-y-6">
      {/* 視覺區隔:玫瑰色頂條 */}
      <div className="flex items-center justify-between rounded-2xl px-5 py-3" style={{ background: 'linear-gradient(90deg, rgba(217,95,102,0.12), transparent)', border: '1px solid rgba(217,95,102,0.2)' }}>
        <div className="flex items-center gap-3">
          <Icon name="lock" className="w-5 h-5 text-rose-300" />
          <h2 className="font-display text-xl font-semibold text-rose-100">壯壯專區 · 現金流</h2>
        </div>
        <button onClick={() => location.reload()} className="btn-ghost text-xs text-rose-300/80">鎖定</button>
      </div>
      {error && <div className="p-3 bg-red-50 border border-red-200/80 rounded-lg text-sm text-red-700">{error}</div>}

      {/* 摘要 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SummaryCard label="目前餘額" value={fmt(balance)} accent />
        <SummaryCard label="累計收入" value={fmt(income)} color="text-emerald-600" />
        <SummaryCard label="累計支出" value={fmt(expense)} color="text-rose-500" />
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-400">
        期初餘額
        <input type="number" value={opening} onChange={(e) => { const v = Number(e.target.value); setOpening(v); localStorage.setItem(OPENING_KEY, String(v)); }} className="input font-mono w-36 py-1 text-sm" />
        <span className="text-slate-500">(僅存本機,用於對齊真實起始金額)</span>
      </label>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <LedgerList entries={entries} reload={reloadE} setError={setError} />
        <PartnerFixed fixed={fixed} reload={reloadF} setError={setError} />
      </div>
    </div>
  );
}

function SummaryCard({ label, value, color = 'text-slate-800', accent = false }: { label: string; value: string; color?: string; accent?: boolean }) {
  return (
    <div className="card p-5" style={accent ? { borderColor: 'rgba(217,95,102,0.3)', background: 'radial-gradient(ellipse 100% 140% at 0% 0%, rgba(217,95,102,0.08), transparent 55%), linear-gradient(180deg,#16121A,#0E1118)' } : undefined}>
      <p className="text-[10px] font-bold text-slate-400 tracking-[0.18em] uppercase">{label}</p>
      <p className={`font-mono font-bold text-2xl mt-1.5 ${accent ? 'text-rose-200' : color}`}>{value}</p>
    </div>
  );
}

// ── 帳本 ──
function LedgerList({ entries, reload, setError }: { entries: PartnerEntry[]; reload: () => void; setError: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ date: today(), direction: 'expense', amount: 0, currency: 'TWD' as Currency, category: '', note: '' });
  const add = async () => {
    if (!draft.amount) return;
    try { await api('/api/partner/ledger', { method: 'POST', body: JSON.stringify({ ...draft, category: draft.category || 'other', note: draft.note || null }) }); setOpen(false); setDraft({ date: today(), direction: 'expense', amount: 0, currency: 'TWD', category: '', note: '' }); reload(); }
    catch (e) { setError(String(e)); }
  };
  const del = async (id: string) => { if (!confirm('刪除此筆？')) return; await api(`/api/partner/ledger/${id}`, { method: 'DELETE' }); reload(); };

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Icon name="exchange" className="w-4 h-4 text-rose-400" /> 收支明細</h3>
        <button onClick={() => setOpen(true)} className="btn-secondary text-xs">記一筆</button>
      </div>
      <div className="card overflow-hidden divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
        {entries.map((e) => (
          <div key={e.id} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50/50 group">
            <div>
              <p className="text-sm font-medium text-slate-800">{e.category}{e.note ? ` · ${e.note}` : ''}</p>
              <p className="text-[11px] text-slate-400 font-mono">{e.date}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className={`font-mono font-semibold ${e.direction === 'income' ? 'text-emerald-600' : 'text-rose-500'}`}>{e.direction === 'income' ? '+' : '-'}{fmt(e.amount, e.currency)}</span>
              <button onClick={() => del(e.id)} className="btn-ghost text-[11px] px-2 py-1 text-red-500 opacity-0 group-hover:opacity-100">刪</button>
            </div>
          </div>
        ))}
        {entries.length === 0 && <p className="text-sm text-slate-400 text-center py-8">尚無紀錄,點「記一筆」開始</p>}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="記一筆現金流">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => setDraft({ ...draft, direction: 'expense' })} className={`py-2.5 rounded-xl border text-sm ${draft.direction === 'expense' ? 'bg-rose-50 border-rose-300 text-rose-600' : 'bg-slate-50 border-slate-200 text-slate-500'}`}>支出</button>
            <button onClick={() => setDraft({ ...draft, direction: 'income' })} className={`py-2.5 rounded-xl border text-sm ${draft.direction === 'income' ? 'bg-emerald-50 border-emerald-300 text-emerald-600' : 'bg-slate-50 border-slate-200 text-slate-500'}`}>收入</button>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label className="block"><span className="label">金額 *</span><input type="number" value={draft.amount || ''} onChange={(e) => setDraft({ ...draft, amount: Number(e.target.value) })} className="input font-mono" autoFocus /></label>
            <label className="block"><span className="label">幣別</span><select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value as Currency })} className="select">{CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label className="block"><span className="label">日期</span><input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className="input" /></label>
            <label className="block"><span className="label">分類</span><input value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} className="input" placeholder="餐飲/房租…" /></label>
          </div>
          <label className="block"><span className="label">備註</span><input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} className="input" placeholder="選填" /></label>
          <div className="flex gap-2 justify-end pt-2 border-t border-slate-100">
            <button onClick={() => setOpen(false)} className="btn-secondary">取消</button>
            <button onClick={add} disabled={!draft.amount} className="btn-primary">儲存</button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

// ── 壯壯固定開銷 ──
function PartnerFixed({ fixed, reload, setError }: { fixed: FixedExpense[]; reload: () => void; setError: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ name: '', amount: 0, currency: 'TWD' as Currency, cadence: 'monthly', category: 'other', dueDay: 1 });
  const add = async () => {
    if (!draft.name.trim() || !draft.amount) return;
    try { await api('/api/fixed-expenses', { method: 'POST', body: JSON.stringify({ ...draft, targetPerson: 'zhuang' }) }); setOpen(false); setDraft({ name: '', amount: 0, currency: 'TWD', cadence: 'monthly', category: 'other', dueDay: 1 }); reload(); }
    catch (e) { setError(String(e)); }
  };
  const del = async (id: string) => { if (!confirm('刪除？')) return; await api(`/api/fixed-expenses/${id}`, { method: 'DELETE' }); reload(); };
  const monthlyTotal = fixed.filter((f) => f.cadence === 'monthly').reduce((a, b) => a + b.amount, 0);

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Icon name="card" className="w-4 h-4 text-rose-400" /> 他那邊的固定開銷</h3>
        <button onClick={() => setOpen(true)} className="btn-secondary text-xs">新增</button>
      </div>
      <div className="card overflow-hidden divide-y divide-slate-100">
        {fixed.map((f) => (
          <div key={f.id} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50/50 group">
            <div>
              <p className="text-sm font-medium text-slate-800">{f.name}</p>
              <p className="text-[11px] text-slate-400">{f.cadence === 'monthly' ? `每月 ${f.dueDay ?? '?'} 號` : f.cadence}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono font-semibold text-slate-700">{fmt(f.amount, f.currency)}</span>
              <button onClick={() => del(f.id)} className="btn-ghost text-[11px] px-2 py-1 text-red-500 opacity-0 group-hover:opacity-100">刪</button>
            </div>
          </div>
        ))}
        {fixed.length === 0 && <p className="text-sm text-slate-400 text-center py-8">尚無固定開銷</p>}
        {fixed.length > 0 && <div className="px-4 py-3 flex items-center justify-between bg-slate-50/60"><span className="text-xs font-semibold text-slate-500">每月固定合計</span><span className="font-mono font-bold text-rose-500">{fmt(monthlyTotal)}</span></div>}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="新增固定開銷">
        <div className="space-y-4">
          <label className="block"><span className="label">名稱 *</span><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="input" autoFocus /></label>
          <div className="grid grid-cols-2 gap-4">
            <label className="block"><span className="label">金額 *</span><input type="number" value={draft.amount || ''} onChange={(e) => setDraft({ ...draft, amount: Number(e.target.value) })} className="input font-mono" /></label>
            <label className="block"><span className="label">幣別</span><select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value as Currency })} className="select">{CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label className="block"><span className="label">頻率</span><select value={draft.cadence} onChange={(e) => setDraft({ ...draft, cadence: e.target.value })} className="select"><option value="monthly">每月</option><option value="quarterly">每季</option><option value="yearly">每年</option><option value="once">一次</option></select></label>
            <label className="block"><span className="label">每月幾號</span><input type="number" min={1} max={31} value={draft.dueDay} onChange={(e) => setDraft({ ...draft, dueDay: Number(e.target.value) })} className="input font-mono" /></label>
          </div>
          <div className="flex gap-2 justify-end pt-2 border-t border-slate-100">
            <button onClick={() => setOpen(false)} className="btn-secondary">取消</button>
            <button onClick={add} disabled={!draft.name.trim() || !draft.amount} className="btn-primary">儲存</button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
