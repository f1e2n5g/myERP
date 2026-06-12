import { useEffect, useState, useMemo } from 'react';
import { api } from '../lib/api';
import { useI18n } from '../i18n';
import Icon from '../components/Icon';
import Modal from '../components/Modal';

type Market = 'TW' | 'US' | 'MIXED' | 'CRYPTO';
type AssetClass = 'stock' | 'etf' | 'crypto' | 'cash_equiv';

interface Holding {
  id: string;
  market: Market;
  symbol: string;
  name: string;
  assetClass: AssetClass;
  quantity: number;
  costBasis: number;
  costBasisCcy: string;
  currentPrice: number | null;
  marketValue: number;
  marketValueCcy: string;
  pnl: number;
  pnlPct: number | null;
  account: string | null;
  note: string | null;
  asOfDate: string | null;
  createdAt: string;
  updatedAt: string;
}

interface HoldingsStats {
  totalCount: number;
  totalMarketValueTwd: number;
  totalPnlTwd: number;
  byMarket: Record<string, { count: number; valueTwd: number; pnlTwd: number }>;
  byAssetClass: Record<string, { count: number; valueTwd: number; pnlTwd: number }>;
}

const fmtTwd = (n: number) => new Intl.NumberFormat('zh-TW', { style: 'currency', currency: 'TWD', maximumFractionDigits: 0 }).format(n);
const fmtNum = (n: number, d = 2) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

const MARKET_LABELS: Record<Market, string> = { TW: '台股', US: '美股', MIXED: '混合', CRYPTO: '加密' };
const MARKET_ORDER: Market[] = ['TW', 'US', 'MIXED', 'CRYPTO'];

export default function Holdings() {
  const { t } = useI18n();
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [stats, setStats] = useState<HoldingsStats | null>(null);
  const [filterMarket, setFilterMarket] = useState<Market | 'all'>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'market_value' | 'pnl' | 'symbol'>('market_value');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState(50);
  const [page, setPage] = useState(0);
  // 多選 / 批次編輯
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkEditOpen, setBulkEditOpen] = useState(false);

  // 全選 / 取消
  const toggleAll = () => {
    if (selected.size === paged.length && paged.length > 0) setSelected(new Set());
    else setSelected(new Set(paged.map((h) => h.id)));
  };
  const toggleOne = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  const bulkDelete = async () => {
    if (!confirm(t('holdings.bulk.confirmDelete', { n: selected.size }))) return;
    setLoading(true);
    setError(null);
    try {
      let deleted = 0;
      for (const id of selected) {
        try {
          await api(`/api/holdings/${id}`, { method: 'DELETE' });
          deleted++;
        } catch (e) { console.warn(e); }
      }
      setSelected(new Set());
      await reload();
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  const reload = async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, st] = await Promise.all([
        api<{ data: Holding[] }>(`/api/holdings?sort=${sortBy}&limit=2000`),
        api<{ data: HoldingsStats }>(`/api/holdings?stats=true`),
      ]);
      setHoldings(list.data);
      setStats(st.data);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { reload(); }, [sortBy]);
  useEffect(() => {
    const h = () => reload();
    window.addEventListener('erp:devuser-changed', h);
    return () => window.removeEventListener('erp:devuser-changed', h);
  }, [sortBy]);

  // 過濾 + 分頁
  const filtered = useMemo(() => {
    let list = holdings;
    if (filterMarket !== 'all') list = list.filter((h) => h.market === filterMarket);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((h) => h.symbol.toLowerCase().includes(q) || h.name.toLowerCase().includes(q));
    }
    return list;
  }, [holdings, filterMarket, search]);

  const paged = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const totalPages = Math.ceil(filtered.length / pageSize);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Icon name="trending" className="w-5 h-5 text-brand-600" />
          {t('holdings.title')}
        </h2>
      </div>

      {/* 統計卡 */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="card p-3">
            <div className="text-xs text-slate-500">總持倉</div>
            <div className="text-xl font-semibold text-slate-800 mt-1">{stats.totalCount}</div>
          </div>
          <div className="card p-3">
            <div className="text-xs text-slate-500">市值 (TWD)</div>
            <div className="text-xl font-semibold text-slate-800 mt-1">{fmtTwd(stats.totalMarketValueTwd)}</div>
          </div>
          <div className="card p-3">
            <div className="text-xs text-slate-500">未實現損益</div>
            <div className={`text-xl font-semibold mt-1 ${stats.totalPnlTwd >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {fmtTwd(stats.totalPnlTwd)}
            </div>
          </div>
          <div className="card p-3">
            <div className="text-xs text-slate-500">報酬率</div>
            <div className={`text-xl font-semibold mt-1 ${stats.totalMarketValueTwd > 0 && stats.totalPnlTwd / (stats.totalMarketValueTwd - stats.totalPnlTwd) * 100 >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {stats.totalMarketValueTwd > 0
                ? ((stats.totalPnlTwd / (stats.totalMarketValueTwd - stats.totalPnlTwd)) * 100).toFixed(1) + '%'
                : '—'}
            </div>
          </div>
        </div>
      )}

      {/* 依市場分組小卡 */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {MARKET_ORDER.map((m) => {
            const s = stats.byMarket[m];
            if (!s) return null;
            return (
              <button
                key={m}
                onClick={() => { setFilterMarket(filterMarket === m ? 'all' : m); setPage(0); }}
                className={`card p-3 text-left transition ${filterMarket === m ? 'ring-2 ring-brand-600' : 'hover:shadow-md'}`}
              >
                <div className="text-xs text-slate-500">{MARKET_LABELS[m]}</div>
                <div className="text-sm font-semibold text-slate-800 mt-0.5">{s.count} 筆</div>
                <div className="text-xs text-slate-500">{fmtTwd(s.valueTwd)}</div>
                <div className={`text-xs ${s.pnlTwd >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {s.pnlTwd >= 0 ? '+' : ''}{fmtTwd(s.pnlTwd)}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 過濾列 */}
      <div className="card p-3 flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(0); }}
          placeholder="搜尋代號 / 名稱..."
          className="input flex-1 min-w-[180px]"
        />
        <select value={filterMarket} onChange={(e) => { setFilterMarket(e.target.value as any); setPage(0); }} className="input w-auto">
          <option value="all">全部市場</option>
          {MARKET_ORDER.map((m) => <option key={m} value={m}>{MARKET_LABELS[m]}</option>)}
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="input w-auto">
          <option value="market_value">市值排序</option>
          <option value="pnl">損益排序</option>
          <option value="symbol">代號排序</option>
        </select>
        <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(0); }} className="input w-auto">
          <option value={20}>20/頁</option>
          <option value={50}>50/頁</option>
          <option value={100}>100/頁</option>
        </select>
      </div>

      {error && <div className="card p-3 border-rose-200 bg-rose-50 text-rose-700 text-sm">{error}</div>}

      {/* Holdings 表格 */}
      {loading && holdings.length === 0 ? (
        <div className="card p-8 text-center text-slate-400 text-sm">{t('common.loading')}</div>
      ) : filtered.length === 0 ? (
        <div className="card p-8 text-center text-slate-400 text-sm">{t('holdings.empty')}</div>
      ) : (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2 w-8">
                    <input
                      type="checkbox"
                      checked={paged.length > 0 && selected.size === paged.length}
                      ref={(el) => { if (el) el.indeterminate = selected.size > 0 && selected.size < paged.length; }}
                      onChange={toggleAll}
                      className="rounded"
                    />
                  </th>
                  <th className="px-3 py-2 text-left">市場</th>
                  <th className="px-3 py-2 text-left">代號</th>
                  <th className="px-3 py-2 text-left">名稱</th>
                  <th className="px-3 py-2 text-right">數量</th>
                  <th className="px-3 py-2 text-right">成本</th>
                  <th className="px-3 py-2 text-right">現值 ({marketCcyLabel(filtered)})</th>
                  <th className="px-3 py-2 text-right">損益</th>
                  <th className="px-3 py-2 text-right">%</th>
                  <th className="px-3 py-2 text-left">券商</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((h) => {
                  const isProfit = h.pnl >= 0;
                  const isSel = selected.has(h.id);
                  return (
                    <tr key={h.id} className={`border-t border-slate-100 hover:bg-slate-50/50 ${isSel ? 'bg-brand-50/50' : ''}`}>
                      <td className="px-3 py-2">
                        <input type="checkbox" checked={isSel} onChange={() => toggleOne(h.id)} className="rounded" />
                      </td>
                      <td className="px-3 py-2"><span className="badge bg-slate-100 text-slate-600">{MARKET_LABELS[h.market]}</span></td>
                      <td className="px-3 py-2 font-mono text-slate-800">{h.symbol}</td>
                      <td className="px-3 py-2 text-slate-700 max-w-[200px] truncate" title={h.name}>{h.name}</td>
                      <td className="px-3 py-2 text-right text-slate-600 font-mono">{fmtNum(h.quantity, h.quantity < 1 ? 6 : 0)}</td>
                      <td className="px-3 py-2 text-right text-slate-600 font-mono">
                        {fmtNum(h.costBasis)} <span className="text-xs text-slate-400">{h.costBasisCcy}</span>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-800 font-mono">
                        {fmtNum(h.marketValue)} <span className="text-xs text-slate-400">{h.marketValueCcy}</span>
                      </td>
                      <td className={`px-3 py-2 text-right font-mono ${isProfit ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {isProfit ? '+' : ''}{fmtNum(h.pnl)}
                      </td>
                      <td className={`px-3 py-2 text-right font-mono ${isProfit ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {h.pnlPct != null ? (isProfit ? '+' : '') + h.pnlPct.toFixed(2) + '%' : '—'}
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-500 max-w-[120px] truncate" title={h.account ?? ''}>{h.account ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 批次操作 toolbar */}
          {selected.size > 0 && (
            <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white rounded-full shadow-2xl px-5 py-3 flex items-center gap-3 animate-slide-up">
              <span className="text-sm font-semibold">{t('holdings.bulk.selected', { n: selected.size })}</span>
              <button onClick={() => setBulkEditOpen(true)} className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 rounded-full text-sm font-medium transition">
                {t('holdings.bulk.edit')}
              </button>
              <button onClick={bulkDelete} className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 rounded-full text-sm font-medium transition">
                {t('holdings.bulk.delete')}
              </button>
              <button onClick={() => setSelected(new Set())} className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-full text-sm transition">
                {t('holdings.bulk.clear')}
              </button>
            </div>
          )}

          {bulkEditOpen && (
            <BulkEditModal
              selected={selected}
              onClose={() => setBulkEditOpen(false)}
              onSaved={() => {
                setBulkEditOpen(false);
                setSelected(new Set());
                reload();
              }}
            />
          )}

          {/* 分頁 */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between text-sm text-slate-600">
              <div>第 {page + 1} / {totalPages} 頁,共 {filtered.length} 筆</div>
              <div className="flex gap-2">
                <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className="btn-ghost text-xs disabled:opacity-30">← 上一頁</button>
                <button onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1} className="btn-ghost text-xs disabled:opacity-30">下一頁 →</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function marketCcyLabel(list: Holding[]): string {
  // 顯示用的通用 ccy 標籤(簡化)
  return list.some((h) => h.marketValueCcy === 'USD') ? 'USD' : 'TWD';
}

function BulkEditModal({
  selected, onClose, onSaved,
}: {
  selected: Set<string>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [account, setAccount] = useState('');
  const [note, setNote] = useState('');
  const [asOfDate, setAsOfDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!account && !note && !asOfDate) {
      setError(t('holdings.bulk.emptyPatch') as string);
      return;
    }
    if (!confirm(t('holdings.bulk.confirmApply', { n: selected.size }))) return;
    setSaving(true);
    setError(null);
    try {
      const patch: Record<string, unknown> = {};
      if (account) patch.account = account;
      if (note) patch.note = note;
      if (asOfDate) patch.asOfDate = asOfDate;
      let updated = 0;
      for (const id of selected) {
        try {
          await api(`/api/holdings/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
          updated++;
        } catch (e) { console.warn(e); }
      }
      onSaved();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={t('holdings.bulk.editTitle') as string}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">{t('holdings.bulk.willAffect', { n: selected.size })}</p>
        <label className="block">
          <span className="label">{t('holdings.bulk.field.account')}</span>
          <input
            value={account}
            onChange={(e) => setAccount(e.target.value)}
            placeholder={t('holdings.bulk.ph.account') as string}
            className="input"
          />
        </label>
        <label className="block">
          <span className="label">{t('holdings.bulk.field.note')}</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('holdings.bulk.ph.note') as string} className="input" />
        </label>
        <label className="block">
          <span className="label">{t('holdings.bulk.field.asOfDate')}</span>
          <input type="date" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} className="input" />
        </label>
        {error && <div className="text-sm text-rose-600">{error}</div>}
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn-secondary">{t('common.cancel')}</button>
          <button onClick={submit} disabled={saving} className="btn-primary">{saving ? t('common.loading') : t('common.confirm')}</button>
        </div>
      </div>
    </Modal>
  );
}
