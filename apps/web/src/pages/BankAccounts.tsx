import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useI18n } from '../i18n';
import Modal from '../components/Modal';
import Icon from '../components/Icon';

type Currency = 'TWD' | 'USD' | 'JPY' | 'CNY' | 'HKD' | 'EUR' | 'GBP';
type AccType = 'checking' | 'savings' | 'credit' | 'cash' | 'investment';

interface Account {
  id: string;
  name: string;
  bank: string | null;
  currency: Currency;
  type: AccType;
  balance: number;
  isArchived: boolean;
  createdAt: string;
}

const CCY_LABELS: Record<string, string> = { TWD: 'NT$', USD: 'US$', JPY: '¥', CNY: '¥', HKD: 'HK$', EUR: '€', GBP: '£' };
const USD_TWD = 31.6525;  // 跟 holdings 同步
const HKD_TWD = 4.0391;   // 跟 (2).csv 同步
const CNY_TWD = 4.6735;   // 跟 (2).csv 同步
const toTwd = (n: number, c: string) => {
  if (c === 'TWD') return n;
  if (c === 'USD' || c === 'USDT') return n * USD_TWD;
  if (c === 'HKD') return n * HKD_TWD;
  if (c === 'CNY') return n * CNY_TWD;
  return n;
};

export default function BankAccounts() {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [editing, setEditing] = useState<Account | null>(null);
  const [creating, setCreating] = useState(false);
  const [batching, setBatching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ccyFilter, setCcyFilter] = useState<string>('ALL');

  const reload = async () => {
    try {
      const r = await api<{ data: Account[] }>('/api/accounts');
      const sorted = [...r.data].sort((a, b) => {
        // 負債先(type=credit)再資產
        if (a.type === 'credit' && b.type !== 'credit') return -1;
        if (a.type !== 'credit' && b.type === 'credit') return 1;
        if (a.currency !== b.currency) return a.currency.localeCompare(b.currency);
        return a.name.localeCompare(b.name);
      });
      setAccounts(sorted);
    } catch (e) { setError(String(e)); }
  };

  useEffect(() => { reload(); }, []);
  useEffect(() => {
    const h = () => reload();
    window.addEventListener('erp:devuser-changed', h);
    return () => window.removeEventListener('erp:devuser-changed', h);
  }, []);

  const save = async (body: Partial<Account>, id?: string) => {
    try {
      if (id) {
        await api(`/api/accounts/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      } else {
        await api(`/api/accounts`, { method: 'POST', body: JSON.stringify(body) });
      }
      setEditing(null); setCreating(false);
      await reload();
    } catch (e) { setError(String(e)); }
  };

  const saveBatch = async (batchAccounts: Partial<Account>[]) => {
    try {
      await api('/api/accounts/batch', { method: 'POST', body: JSON.stringify({ accounts: batchAccounts }) });
      setBatching(false);
      await reload();
    } catch (e) { setError(String(e)); throw e; }
  };

  const remove = async (a: Account) => {
    if (!confirm(t('bank.confirmDelete', { name: a.name }))) return;
    try {
      await api(`/api/accounts/${a.id}`, { method: 'DELETE' });
      await reload();
    } catch (e) { setError(String(e)); }
  };

  const exportCSV = () => {
    const header = ['id', 'name', 'bank', 'currency', 'type', 'balance', 'isArchived'].join(',');
    const rows = accounts.map(a => [
      a.id,
      `"${a.name.replace(/"/g, '""')}"`,
      `"${(a.bank || '').replace(/"/g, '""')}"`,
      a.currency,
      a.type,
      a.balance,
      a.isArchived
    ].join(','));
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bank_accounts_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // 統計(以 TWD 計算)
  const totalAssetsTwd = accounts.filter((a) => a.type !== 'credit' && !a.isArchived).reduce((s, a) => s + toTwd(a.balance, a.currency), 0);
  const totalLiabTwd = accounts.filter((a) => a.type === 'credit' && !a.isArchived).reduce((s, a) => s + Math.abs(toTwd(a.balance, a.currency)), 0);
  const netTwd = totalAssetsTwd - totalLiabTwd;

  // 分組(資產 / 負債)
  const filtered = ccyFilter === 'ALL' ? accounts : accounts.filter((a) => a.currency === ccyFilter);
  const assets = filtered.filter((a) => a.type !== 'credit');
  const liabs = filtered.filter((a) => a.type === 'credit');
  const currencies = Array.from(new Set(accounts.map((a) => a.currency)));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Icon name="bank" className="w-5 h-5 text-brand-600" />
          {t('bank.title')}
        </h2>
        <div className="flex items-center gap-2">
          <select value={ccyFilter} onChange={(e) => setCcyFilter(e.target.value)} className="text-sm border border-slate-200 rounded-md px-2 py-1.5 bg-white">
            <option value="ALL">{t('bank.allCcy')}</option>
            {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button onClick={exportCSV} className="btn-ghost flex items-center gap-1.5" title="Export CSV">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Export
          </button>
          <button onClick={() => setBatching(true)} className="btn-secondary flex items-center gap-1.5" title="Batch Edit / Import">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            Batch
          </button>
          <button onClick={() => setCreating(true)} className="btn-primary flex items-center gap-1.5">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            {t('bank.add')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('bank.stats.assets')}</div>
          <div className="text-2xl font-semibold text-emerald-600 mt-1">+{CCY_LABELS.TWD} {Math.round(totalAssetsTwd).toLocaleString()}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('bank.stats.liab')}</div>
          <div className="text-2xl font-semibold text-rose-600 mt-1">-{CCY_LABELS.TWD} {Math.round(totalLiabTwd).toLocaleString()}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">{t('bank.stats.net')}</div>
          <div className={`text-2xl font-semibold mt-1 ${netTwd >= 0 ? 'text-slate-800' : 'text-rose-600'}`}>
            {CCY_LABELS.TWD} {Math.round(netTwd).toLocaleString()}
          </div>
        </div>
      </div>

      {error && <div className="card p-3 border-rose-200 bg-rose-50 text-rose-700 text-sm">{error}</div>}

      {assets.length > 0 && (
        <Section
          title={t('bank.section.assets')}
          accounts={assets}
          onEdit={setEditing}
          onDelete={remove}
        />
      )}
      {liabs.length > 0 && (
        <Section
          title={t('bank.section.liab')}
          accounts={liabs}
          onEdit={setEditing}
          onDelete={remove}
          isDebt
        />
      )}

      {(editing || creating) && (
        <Editor
          initial={editing ?? {
            id: '', name: '', bank: '', currency: 'TWD', type: 'checking',
            balance: 0, isArchived: false, createdAt: '',
          }}
          onSave={(body) => save(body, editing?.id)}
          onCancel={() => { setEditing(null); setCreating(false); }}
        />
      )}
      
      {batching && (
        <BatchEditor
          accounts={accounts}
          onSave={saveBatch}
          onCancel={() => setBatching(false)}
        />
      )}
    </div>
  );
}

function Section({ title, accounts, onEdit, onDelete, isDebt }: {
  title: string;
  accounts: Account[];
  onEdit: (a: Account) => void;
  onDelete: (a: Account) => void;
  isDebt?: boolean;
}) {
  const { t } = useI18n();
  const sub = accounts.reduce((s, a) => s + toTwd(a.balance, a.currency), 0);
  return (
    <div>
      <div className="flex items-center justify-between mb-2 px-1">
        <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide">{title}</h3>
        <span className={`text-xs ${isDebt ? 'text-rose-600' : 'text-slate-400'}`}>
          {accounts.length} 筆 · {CCY_LABELS.TWD} {Math.round(sub).toLocaleString()}
        </span>
      </div>
      <div className="space-y-1.5">
        {accounts.map((a) => (
          <article
            key={a.id}
            className={`card p-3 flex items-center justify-between gap-3 ${a.isArchived ? 'opacity-60' : ''} ${isDebt ? 'border-rose-200 bg-rose-50/20' : ''}`}
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-slate-800 truncate">{a.name}</span>
                <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded uppercase">{a.type}</span>
                {a.isArchived && <span className="text-[10px] text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded">{t('bank.archived')}</span>}
              </div>
              {a.bank && <div className="text-xs text-slate-400 mt-0.5">{a.bank}</div>}
            </div>
            <div className="text-right shrink-0">
              <div className={`font-semibold ${isDebt ? 'text-rose-700' : 'text-slate-800'}`}>
                {isDebt ? '-' : ''}{CCY_LABELS[a.currency] ?? a.currency} {Math.abs(a.balance).toLocaleString()}
              </div>
              <div className="text-[10px] text-slate-400">{a.currency}</div>
            </div>
            <div className="flex gap-1.5 shrink-0">
              <button onClick={() => onEdit(a)} className="btn-ghost text-xs">{t('insurance.edit')}</button>
              <button onClick={() => onDelete(a)} className="btn-danger text-xs">{t('insurance.delete')}</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function Editor({
  initial, onSave, onCancel,
}: {
  initial: Account;
  onSave: (e: Partial<Account>) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [d, setD] = useState({
    name: initial.name ?? '',
    bank: initial.bank ?? '',
    currency: initial.currency ?? 'TWD',
    type: initial.type ?? 'checking',
    balance: initial.balance ?? 0,
    isArchived: initial.isArchived ?? false,
  });
  const isEdit = initial.id !== '';
  const submit = async () => {
    if (!d.name.trim()) return;
    await onSave({
      name: d.name.trim(),
      bank: d.bank || null,
      currency: d.currency,
      type: d.type,
      balance: Number(d.balance),
      isArchived: d.isArchived,
    });
  };
  return (
    <Modal open onClose={onCancel} title={isEdit ? t('bank.editTitle') : t('bank.addTitle')}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">{t('bank.field.name')}</span>
            <input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} className="input" />
          </label>
          <label className="block">
            <span className="label">{t('bank.field.bank')}</span>
            <input value={d.bank} onChange={(e) => setD({ ...d, bank: e.target.value })} className="input" />
          </label>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <label className="block">
            <span className="label">{t('bank.field.currency')}</span>
            <select value={d.currency} onChange={(e) => setD({ ...d, currency: e.target.value as Currency })} className="input">
              {Object.keys(CCY_LABELS).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">{t('bank.field.type')}</span>
            <select value={d.type} onChange={(e) => setD({ ...d, type: e.target.value as AccType })} className="input">
              <option value="checking">{t('bank.type.checking')}</option>
              <option value="savings">{t('bank.type.savings')}</option>
              <option value="credit">{t('bank.type.credit')}</option>
              <option value="cash">{t('bank.type.cash')}</option>
              <option value="investment">{t('bank.type.investment')}</option>
            </select>
          </label>
          <label className="block">
            <span className="label">{t('bank.field.balance')}</span>
            <input type="number" step="0.01" value={d.balance} onChange={(e) => setD({ ...d, balance: Number(e.target.value) })} className="input" />
          </label>
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={d.isArchived} onChange={(e) => setD({ ...d, isArchived: e.target.checked })} className="rounded" />
          <span className="text-sm text-slate-700">{t('bank.field.archived')}</span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onCancel} className="btn-secondary">{t('common.cancel')}</button>
          <button onClick={submit} className="btn-primary">{t('common.confirm')}</button>
        </div>
      </div>
    </Modal>
  );
}

function BatchEditor({
  accounts, onSave, onCancel,
}: {
  accounts: Account[];
  onSave: (accounts: Partial<Account>[]) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [csv, setCsv] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const header = ['id', 'name', 'bank', 'currency', 'type', 'balance', 'isArchived'].join(',');
    const rows = accounts.map(a => [
      a.id,
      `"${a.name.replace(/"/g, '""')}"`,
      `"${(a.bank || '').replace(/"/g, '""')}"`,
      a.currency,
      a.type,
      a.balance,
      a.isArchived
    ].join(','));
    setCsv([header, ...rows].join('\n'));
  }, [accounts]);

  // Very basic CSV parser that handles quoted strings
  const parseCSV = (str: string) => {
    const result: string[][] = [];
    let row: string[] = [];
    let inQuotes = false;
    let field = '';
    
    for (let i = 0; i < str.length; i++) {
      const char = str[i];
      if (char === '"') {
        if (inQuotes && str[i + 1] === '"') { field += '"'; i++; } // escaped quote
        else { inQuotes = !inQuotes; }
      } else if (char === ',' && !inQuotes) {
        row.push(field); field = '';
      } else if (char === '\n' && !inQuotes) {
        // Handle \r\n
        if (field.endsWith('\r')) field = field.slice(0, -1);
        row.push(field); result.push(row); row = []; field = '';
      } else {
        field += char;
      }
    }
    if (field.endsWith('\r')) field = field.slice(0, -1);
    row.push(field);
    if (row.length > 0 && row.some(x => x !== '')) result.push(row);
    return result;
  };

  const submit = async () => {
    try {
      setLoading(true);
      setError(null);
      const parsedRows = parseCSV(csv);
      if (parsedRows.length < 2) throw new Error('No data rows found');
      
      const firstRow = parsedRows[0];
      if (!firstRow) throw new Error('No data rows found');
      const headers = firstRow.map(h => h.trim());
      const expectedHeaders = ['id', 'name', 'bank', 'currency', 'type', 'balance', 'isArchived'];
      if (!expectedHeaders.every(h => headers.includes(h))) {
         throw new Error(`CSV must contain columns: ${expectedHeaders.join(', ')}`);
      }

      const updates: Partial<Account>[] = [];
      for (let i = 1; i < parsedRows.length; i++) {
        const row = parsedRows[i];
        if (!row) continue;
        if (row.every(cell => !cell.trim())) continue; // skip empty rows
        
        const obj: any = {};
        for (let j = 0; j < headers.length; j++) {
           const val = row[j] ?? '';
           const header = headers[j];
           if (header === 'id') obj.id = val;
           else if (header === 'name') obj.name = val;
           else if (header === 'bank') obj.bank = val || null;
           else if (header === 'currency') obj.currency = val as Currency;
           else if (header === 'type') obj.type = val as AccType;
           else if (header === 'balance') obj.balance = Number(val);
           else if (header === 'isArchived') obj.isArchived = val === 'true' || val === '1';
        }
        if (obj.name) updates.push(obj);
      }

      await onSave(updates);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open onClose={onCancel} title="Batch Edit / Import (CSV)">
      <div className="space-y-3">
        <p className="text-sm text-slate-500">
          Edit the CSV below. Leave <code>id</code> empty to create new accounts. 
          You can copy and paste from Excel.
        </p>
        {error && <div className="text-sm text-rose-600 bg-rose-50 p-2 rounded">{error}</div>}
        <textarea
          value={csv}
          onChange={(e) => setCsv(e.target.value)}
          className="w-full h-64 input font-mono text-xs whitespace-pre"
          spellCheck={false}
        />
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onCancel} className="btn-secondary" disabled={loading}>{t('common.cancel')}</button>
          <button onClick={submit} className="btn-primary" disabled={loading}>
            {loading ? 'Saving...' : t('common.confirm')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
