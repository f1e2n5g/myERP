import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useI18n } from '../i18n';
import Modal from '../components/Modal';
import Icon from '../components/Icon';

type Cadence = 'once' | 'daily' | 'weekly' | 'monthly' | 'yearly';

interface Reminder {
  id: string;
  title: string;
  type: 'insurance' | 'bill' | 'health' | 'family' | 'work' | 'other';
  cadence: Cadence;
  dueDate: string | null;
  targetPerson: 'self' | 'partner' | 'family' | 'other';
  lastDoneDate: string | null;
  active: boolean;
  note: string | null;
  createdAt: string;
}

const TYPES: Reminder['type'][] = ['insurance', 'bill', 'health', 'family', 'work', 'other'];
const CADENCES: Cadence[] = ['once', 'daily', 'weekly', 'monthly', 'yearly'];
const PEOPLE: Reminder['targetPerson'][] = ['self', 'partner', 'family', 'other'];

const today = () => new Date().toISOString().slice(0, 10);
const daysUntil = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z').getTime();
  return Math.round((d - Date.now()) / 86400000);
};

export default function Reminders() {
  const { t } = useI18n();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(true);

  const reload = async () => {
    setError(null);
    try {
      const r = await api<{ data: Reminder[] }>('/api/reminders');
      // 排序:啟用先,過期/將到期先
      const sorted = [...r.data].sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return 0;
      });
      setReminders(sorted);
    } catch (e) { setError(String(e)); }
  };

  useEffect(() => { reload(); }, []);
  useEffect(() => {
    const h = () => reload();
    window.addEventListener('erp:devuser-changed', h);
    return () => window.removeEventListener('erp:devuser-changed', h);
  }, []);

  const save = async (body: Partial<Reminder>, id?: string) => {
    try {
      if (id) {
        await api(`/api/reminders/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      } else {
        await api(`/api/reminders`, { method: 'POST', body: JSON.stringify(body) });
      }
      setEditing(null); setCreating(false);
      await reload();
    } catch (e) { setError(String(e)); }
  };

  const remove = async (r: Reminder) => {
    if (!confirm(t('reminder.confirmDelete', { title: r.title }))) return;
    try {
      await api(`/api/reminders/${r.id}`, { method: 'DELETE' });
      await reload();
    } catch (e) { setError(String(e)); }
  };

  const markDone = async (r: Reminder) => {
    const todayStr = today();
    try {
      await api(`/api/reminders/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ lastDoneDate: todayStr }),
      });
      await reload();
    } catch (e) { setError(String(e)); }
  };

  const filtered = reminders.filter((r) => showDone || r.active);
  const overdueCount = reminders.filter((r) => r.active && r.dueDate && r.dueDate < today()).length;
  const upcomingCount = reminders.filter((r) => {
    if (!r.active || !r.dueDate) return false;
    const d = daysUntil(r.dueDate);
    return d >= 0 && d <= 7;
  }).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Icon name="bell" className="w-5 h-5 text-brand-600" />
          {t('reminder.title')}
        </h2>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="rounded" />
            {t('reminder.showDone')}
          </label>
          <button onClick={() => setCreating(true)} className="btn-primary flex items-center gap-1.5">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            {t('reminder.add')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('reminder.stats.total')}</div>
          <div className="text-2xl font-semibold text-slate-800 mt-1">{reminders.filter((r) => r.active).length}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('reminder.stats.overdue')}</div>
          <div className={`text-2xl font-semibold mt-1 ${overdueCount > 0 ? 'text-rose-600' : 'text-slate-800'}`}>{overdueCount}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('reminder.stats.upcoming7')}</div>
          <div className={`text-2xl font-semibold mt-1 ${upcomingCount > 0 ? 'text-amber-600' : 'text-slate-800'}`}>{upcomingCount}</div>
        </div>
      </div>

      {error && <div className="card p-3 border-rose-200 bg-rose-50 text-rose-700 text-sm">{error}</div>}

      {filtered.length === 0 ? (
        <div className="card p-8 text-center text-slate-400 text-sm">{t('reminder.empty')}</div>
      ) : (
        <div className="space-y-2">
          {filtered.map((r) => {
            const days = r.dueDate ? daysUntil(r.dueDate) : null;
            const overdue = days !== null && days < 0;
            const upcoming = days !== null && days >= 0 && days <= 7;
            return (
              <article
                key={r.id}
                className={`card p-4 flex items-center gap-3 ${!r.active ? 'opacity-60' : overdue ? 'border-rose-300 bg-rose-50/30' : upcoming ? 'border-amber-200 bg-amber-50/20' : ''}`}
              >
                <button
                  onClick={() => markDone(r)}
                  disabled={!r.active}
                  className="shrink-0 w-7 h-7 rounded-full border-2 border-slate-300 hover:border-brand-600 hover:bg-brand-50 transition-colors flex items-center justify-center disabled:opacity-30"
                  title={t('reminder.markDone')}
                >
                  {r.lastDoneDate && (
                    <svg className="w-4 h-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-slate-800 truncate">{r.title}</span>
                    <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded uppercase">{t(`reminder.type.${r.type}`)}</span>
                    {overdue && <span className="text-[10px] text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">{t('reminder.overdueBadge')}</span>}
                    {upcoming && <span className="text-[10px] text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">{t('reminder.upcomingBadge')}</span>}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {r.dueDate ? (
                      <>
                        {r.dueDate}
                        {days !== null && (
                          <span className={`ml-2 ${overdue ? 'text-rose-600' : upcoming ? 'text-amber-600' : 'text-slate-400'}`}>
                            ({overdue ? t('reminder.daysOverdue', { n: -days }) : t('reminder.daysLeft', { n: days })})
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-slate-400">{t(`reminder.cadence.${r.cadence}`)}</span>
                    )}
                    {r.lastDoneDate && <span className="ml-2 text-emerald-600">✓ {r.lastDoneDate}</span>}
                  </div>
                  {r.note && <div className="text-xs text-slate-400 mt-1 italic truncate">{r.note}</div>}
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button onClick={() => setEditing(r)} className="btn-ghost text-xs">{t('insurance.edit')}</button>
                  <button onClick={() => remove(r)} className="btn-danger text-xs">{t('insurance.delete')}</button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {(editing || creating) && (
        <Editor
          initial={editing ?? {
            id: '', title: '', type: 'other', cadence: 'once', dueDate: null,
            targetPerson: 'self', lastDoneDate: null, active: true, note: null, createdAt: '',
          }}
          onSave={(body) => save(body, editing?.id)}
          onCancel={() => { setEditing(null); setCreating(false); }}
        />
      )}
    </div>
  );
}

function Editor({
  initial, onSave, onCancel,
}: {
  initial: Reminder;
  onSave: (e: Partial<Reminder>) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [d, setD] = useState({
    title: initial.title ?? '',
    type: initial.type ?? 'other',
    cadence: initial.cadence ?? 'once',
    dueDate: initial.dueDate ?? '',
    targetPerson: initial.targetPerson ?? 'self',
    active: initial.active ?? true,
    note: initial.note ?? '',
  });
  const isEdit = initial.id !== '';
  const submit = async () => {
    if (!d.title.trim()) return;
    await onSave({
      title: d.title.trim(),
      type: d.type,
      cadence: d.cadence,
      dueDate: d.dueDate || null,
      targetPerson: d.targetPerson,
      active: d.active,
      note: d.note || null,
    });
  };
  return (
    <Modal open onClose={onCancel} title={isEdit ? t('reminder.editTitle') : t('reminder.addTitle')}>
      <div className="space-y-3">
        <label className="block">
          <span className="label">{t('reminder.field.title')}</span>
          <input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} className="input" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">{t('reminder.field.type')}</span>
            <select value={d.type} onChange={(e) => setD({ ...d, type: e.target.value as Reminder['type'] })} className="input">
              {TYPES.map((c) => <option key={c} value={c}>{t(`reminder.type.${c}`)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">{t('reminder.field.cadence')}</span>
            <select value={d.cadence} onChange={(e) => setD({ ...d, cadence: e.target.value as Cadence })} className="input">
              {CADENCES.map((c) => <option key={c} value={c}>{t(`reminder.cadence.${c}`)}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">{t('reminder.field.dueDate')}</span>
            <input type="date" value={d.dueDate} onChange={(e) => setD({ ...d, dueDate: e.target.value })} className="input" />
          </label>
          <label className="block">
            <span className="label">{t('reminder.field.targetPerson')}</span>
            <select value={d.targetPerson} onChange={(e) => setD({ ...d, targetPerson: e.target.value as Reminder['targetPerson'] })} className="input">
              {PEOPLE.map((p) => <option key={p} value={p}>{t(`reminder.people.${p}`)}</option>)}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="label">{t('reminder.field.note')}</span>
          <textarea value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} className="input" rows={2} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} className="rounded" />
          <span className="text-sm text-slate-700">{t('reminder.field.active')}</span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onCancel} className="btn-secondary">{t('common.cancel')}</button>
          <button onClick={submit} className="btn-primary">{t('common.confirm')}</button>
        </div>
      </div>
    </Modal>
  );
}
