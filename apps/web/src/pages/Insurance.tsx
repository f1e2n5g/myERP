import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useI18n } from '../i18n';
import Modal from '../components/Modal';
import Icon from '../components/Icon';

interface InsurancePolicy {
  id: string;
  userId: string;
  company: string;
  policyName: string;
  annualPremium: number;
  nextDueDate: string | null;
  active: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PolicyResponse {
  data: InsurancePolicy[];
}

const today = () => new Date().toISOString().slice(0, 10);
const daysUntil = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z').getTime();
  return Math.round((d - Date.now()) / 86400000);
};
const fmtMoney = (n: number) =>
  new Intl.NumberFormat('zh-TW', { style: 'currency', currency: 'TWD', maximumFractionDigits: 0 }).format(n);

const emptyDraft: Omit<InsurancePolicy, 'id' | 'userId' | 'createdAt' | 'updatedAt'> = {
  company: '',
  policyName: '',
  annualPremium: 0,
  nextDueDate: null,
  active: true,
  note: null,
};

export default function Insurance() {
  const { t } = useI18n();
  const [policies, setPolicies] = useState<InsurancePolicy[]>([]);
  const [editing, setEditing] = useState<InsurancePolicy | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await api<PolicyResponse>('/api/insurance');
      // 過期 / 30 天內 / 正常 三組,過期排最上
      const sorted = [...r.data].sort((a, b) => {
        if (!a.nextDueDate) return 1;
        if (!b.nextDueDate) return -1;
        return a.nextDueDate.localeCompare(b.nextDueDate);
      });
      setPolicies(sorted);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, []);

  // 切換 dev user 後自動重新載入
  useEffect(() => {
    const handler = () => reload();
    window.addEventListener('erp:devuser-changed', handler);
    return () => window.removeEventListener('erp:devuser-changed', handler);
  }, []);

  const save = async (body: Partial<InsurancePolicy>, id?: string) => {
    setError(null);
    try {
      if (id) {
        const ok = await api<{ ok: boolean }>(`/api/insurance/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        if (!ok.ok) throw new Error('update returned ok:false');
      } else {
        await api<{ data: InsurancePolicy }>(`/api/insurance`, {
          method: 'POST',
          body: JSON.stringify(body),
        });
      }
      setEditing(null);
      setCreating(false);
      await reload();
    } catch (e) {
      setError(String(e));
    }
  };

  const remove = async (p: InsurancePolicy) => {
    if (!confirm(t('insurance.confirmDelete', { name: p.policyName }))) return;
    setError(null);
    try {
      const ok = await api<{ ok: boolean }>(`/api/insurance/${p.id}`, { method: 'DELETE' });
      if (!ok.ok) throw new Error('not found');
      await reload();
    } catch (e) {
      setError(String(e));
    }
  };

  const totalAnnual = policies.reduce((s, p) => s + (p.active ? p.annualPremium : 0), 0);
  const overdueCount = policies.filter((p) => p.active && p.nextDueDate && p.nextDueDate < today()).length;
  const upcomingCount = policies.filter((p) => {
    if (!p.active || !p.nextDueDate) return false;
    const d = daysUntil(p.nextDueDate);
    return d >= 0 && d <= 30;
  }).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Icon name="shield" className="w-5 h-5 text-brand-600" />
          {t('insurance.title')}
        </h2>
        <button
          onClick={() => setCreating(true)}
          className="btn-primary flex items-center gap-1.5"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {t('insurance.add')}
        </button>
      </div>

      {/* 統計卡 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('insurance.stats.totalAnnual')}</div>
          <div className="text-2xl font-semibold text-slate-800 mt-1">{fmtMoney(totalAnnual)}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('insurance.stats.overdue')}</div>
          <div className={`text-2xl font-semibold mt-1 ${overdueCount > 0 ? 'text-rose-600' : 'text-slate-800'}`}>
            {overdueCount}
          </div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('insurance.stats.upcoming30')}</div>
          <div className={`text-2xl font-semibold mt-1 ${upcomingCount > 0 ? 'text-amber-600' : 'text-slate-800'}`}>
            {upcomingCount}
          </div>
        </div>
      </div>

      {error && (
        <div className="card p-3 border-rose-200 bg-rose-50 text-rose-700 text-sm">{error}</div>
      )}

      {loading && policies.length === 0 ? (
        <div className="card p-8 text-center text-slate-400 text-sm">{t('common.loading')}</div>
      ) : policies.length === 0 ? (
        <div className="card p-8 text-center text-slate-400 text-sm">{t('insurance.empty')}</div>
      ) : (
        <div className="space-y-2">
          {policies.map((p) => {
            const days = p.nextDueDate ? daysUntil(p.nextDueDate) : null;
            const overdue = days !== null && days < 0;
            const upcoming = days !== null && days >= 0 && days <= 30;
            return (
              <article
                key={p.id}
                className={`card p-4 animate-slide-up ${
                  !p.active ? 'opacity-60' : overdue ? 'border-rose-300 bg-rose-50/30' : upcoming ? 'border-amber-200 bg-amber-50/20' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-slate-800 truncate">{p.policyName}</h3>
                      {!p.active && <span className="badge bg-slate-200 text-slate-600">{t('insurance.inactive')}</span>}
                      {overdue && <span className="badge bg-rose-100 text-rose-700">{t('insurance.overdueBadge')}</span>}
                      {upcoming && <span className="badge bg-amber-100 text-amber-700">{t('insurance.upcomingBadge')}</span>}
                    </div>
                    <div className="text-sm text-slate-500 mt-0.5">{p.company}</div>
                    {p.note && <div className="text-xs text-slate-400 mt-1 italic">{p.note}</div>}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-semibold text-slate-800">{fmtMoney(p.annualPremium)}</div>
                    <div className="text-[10px] text-slate-400">{t('insurance.perYear')}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between mt-3 gap-2">
                  <div className="text-xs text-slate-500">
                    {p.nextDueDate ? (
                      <>
                        {t('insurance.nextDue')}: <span className="font-mono">{p.nextDueDate}</span>
                        {days !== null && (
                          <span className={`ml-2 ${overdue ? 'text-rose-600' : upcoming ? 'text-amber-600' : 'text-slate-400'}`}>
                            ({overdue ? t('insurance.daysOverdue', { n: -days }) : t('insurance.daysLeft', { n: days })})
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-slate-400">{t('insurance.noDueDate')}</span>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => setEditing(p)}
                      className="btn-ghost text-xs"
                    >
                      {t('insurance.edit')}
                    </button>
                    <button
                      onClick={() => remove(p)}
                      className="btn-danger text-xs"
                    >
                      {t('insurance.delete')}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {(editing || creating) && (
        <Editor
          initial={editing ?? { ...emptyDraft, id: '' } as InsurancePolicy}
          onSave={async (body) => save(body, editing?.id)}
          onCancel={() => {
            setEditing(null);
            setCreating(false);
          }}
        />
      )}
    </div>
  );
}

function Editor({
  initial,
  onSave,
  onCancel,
}: {
  initial: InsurancePolicy | (InsurancePolicy & { id: '' });
  onSave: (e: Partial<InsurancePolicy>) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState({
    company: initial.company ?? '',
    policyName: initial.policyName ?? '',
    annualPremium: initial.annualPremium ?? 0,
    nextDueDate: initial.nextDueDate ?? '',
    active: initial.active ?? true,
    note: initial.note ?? '',
  });
  const isEdit = initial.id !== '';

  const submit = async () => {
    if (!draft.company.trim() || !draft.policyName.trim() || draft.annualPremium <= 0) return;
    await onSave({
      company: draft.company.trim(),
      policyName: draft.policyName.trim(),
      annualPremium: Number(draft.annualPremium),
      nextDueDate: draft.nextDueDate || null,
      active: draft.active,
      note: draft.note || null,
    });
  };

  return (
    <Modal open onClose={onCancel} title={isEdit ? t('insurance.editTitle') : t('insurance.addTitle')}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">{t('insurance.field.company')}</span>
            <input
              value={draft.company}
              onChange={(e) => setDraft({ ...draft, company: e.target.value })}
              className="input"
              placeholder={t('insurance.placeholder.company')}
            />
          </label>
          <label className="block">
            <span className="label">{t('insurance.field.premium')}</span>
            <input
              type="number"
              min="0"
              value={draft.annualPremium}
              onChange={(e) => setDraft({ ...draft, annualPremium: Number(e.target.value) })}
              className="input"
            />
          </label>
        </div>
        <label className="block">
          <span className="label">{t('insurance.field.policyName')}</span>
          <input
            value={draft.policyName}
            onChange={(e) => setDraft({ ...draft, policyName: e.target.value })}
            className="input"
            placeholder={t('insurance.placeholder.policyName')}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">{t('insurance.field.nextDueDate')}</span>
            <input
              type="date"
              value={draft.nextDueDate}
              onChange={(e) => setDraft({ ...draft, nextDueDate: e.target.value })}
              className="input"
            />
          </label>
          <label className="flex items-center gap-2 mt-6">
            <input
              type="checkbox"
              checked={draft.active}
              onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
              className="rounded"
            />
            <span className="text-sm text-slate-700">{t('insurance.field.active')}</span>
          </label>
        </div>
        <label className="block">
          <span className="label">{t('insurance.field.note')}</span>
          <textarea
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            className="input"
            rows={2}
            placeholder={t('insurance.placeholder.note')}
          />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onCancel} className="btn-secondary">{t('common.cancel')}</button>
          <button onClick={submit} className="btn-primary">{t('common.confirm')}</button>
        </div>
      </div>
    </Modal>
  );
}
