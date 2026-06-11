import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';

interface PlanConfig {
  id: 'free' | 'pro' | 'trader';
  name: string;
  priceTwd: number;
  priceUsd: number;
  ratePerMin: number;
  monthlyLimits: { aiCall: number; cronRun: number; quoteApi: number; ragQuery: number };
  features: string[];
}

interface PlanResponse {
  data: { plan: PlanConfig['id']; config: PlanConfig; available: PlanConfig[] };
}

interface UsageResponse {
  data: {
    plan: PlanConfig['id'];
    period: string;
    usage: { ai_call: number; cron_run: number; quote_api: number; rag_query: number };
    limits: PlanConfig['monthlyLimits'];
    remaining: { ai_call: number; cron_run: number; quote_api: number; rag_query: number };
  };
}

export default function Plans() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<PlanResponse | null>(null);
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = async () => {
    try {
      const [p, u] = await Promise.all([api<PlanResponse>('/api/plan'), api<UsageResponse>('/api/usage')]);
      setData(p);
      setUsage(u);
    } catch (e) {
      setMessage(String(e));
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (searchParams.get('upgraded')) {
      setMessage(`已升級到 ${searchParams.get('upgraded')} 方案!`);
      searchParams.delete('upgraded');
      setSearchParams(searchParams, { replace: true });
      load();
    }
  }, [searchParams]);

  const upgrade = async (plan: 'pro' | 'trader') => {
    setLoading(plan);
    setMessage(null);
    try {
      const res = await api<{
        data: { mock: boolean; redirectUrl?: string; plan: string; message?: string };
      }>(`/api/billing/checkout?plan=${plan}`, { method: 'POST' });
      if (res.data.redirectUrl) {
        window.location.href = res.data.redirectUrl;
      } else {
        setMessage(res.data.message ?? '升級成功');
        load();
      }
    } catch (e) {
      setMessage(String(e));
    } finally {
      setLoading(null);
    }
  };

  if (!data) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-3 text-slate-500">
          <div className="w-5 h-5 border-2 border-slate-300 border-t-brand-600 rounded-full animate-spin" />
          <span className="text-sm">載入中...</span>
        </div>
      </div>
    );
  }

  const current = data.data.plan;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-800">方案</h2>
        <div className="text-sm text-slate-500">
          目前方案:
          <span className="ml-2 badge bg-brand-600 text-white font-mono">
            {current}
          </span>
        </div>
      </div>

      {message && (
        <div className="p-3 bg-brand-50 border border-brand-200/80 rounded-lg text-brand-700 text-sm animate-fade-in">
          {message}
        </div>
      )}

      {usage && (
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-slate-700 mb-3">本月用量({usage.data.period})</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <UsageBar label="AI 助理" used={usage.data.usage.ai_call} limit={usage.data.limits.aiCall} />
            <UsageBar label="Cron 風控" used={usage.data.usage.cron_run} limit={usage.data.limits.cronRun} />
            <UsageBar label="報價 API" used={usage.data.usage.quote_api} limit={usage.data.limits.quoteApi} />
            <UsageBar label="語意搜尋" used={usage.data.usage.rag_query} limit={usage.data.limits.ragQuery} />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {data.data.available.map((p) => {
          const isCurrent = p.id === current;
          const isPaid = p.id !== 'free';
          return (
            <div
              key={p.id}
              className={`card p-6 ${
                isCurrent
                  ? 'ring-2 ring-brand-500 border-brand-200'
                  : p.id === 'trader'
                    ? 'border-purple-200'
                    : ''
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xl font-bold text-slate-800">{p.name}</h3>
                {isCurrent && (
                  <span className="badge bg-brand-600 text-white">目前</span>
                )}
              </div>
              <div className="text-3xl font-bold text-slate-800 mb-1">
                {p.priceTwd === 0 ? '免費' : `NT$ ${p.priceTwd}`}
                {p.priceTwd > 0 && <span className="text-sm text-slate-500 font-normal"> /月</span>}
              </div>
              {p.priceUsd > 0 && (
                <div className="text-sm text-slate-500 mb-4">USD ${p.priceUsd} /月</div>
              )}
              {p.priceTwd === 0 && <div className="text-sm text-slate-500 mb-4">&nbsp;</div>}
              <ul className="text-sm space-y-2 mb-6 text-slate-700">
                {p.features.map((f, i) => (
                  <li key={i} className="flex gap-2">
                    <svg className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>{f}</span>
                  </li>
                ))}
                <li className="text-xs text-slate-400 pt-2 border-t border-slate-100 mt-2">
                  Rate limit: {p.ratePerMin} req/min
                </li>
              </ul>
              {isCurrent ? (
                <button
                  disabled
                  className="w-full py-2.5 bg-slate-100 text-slate-400 rounded-lg cursor-not-allowed text-sm font-medium"
                >
                  目前方案
                </button>
              ) : isPaid ? (
                <button
                  onClick={() => upgrade(p.id as 'pro' | 'trader')}
                  disabled={loading === p.id}
                  className="w-full btn-primary py-2.5"
                >
                  {loading === p.id ? '處理中...' : `升級到 ${p.name}`}
                </button>
              ) : (
                <button
                  onClick={async () => {
                    if (!confirm('降級到 Free 方案?')) return;
                    try {
                      await api('/api/dev/set-plan?plan=free', { method: 'POST' });
                      load();
                    } catch (e) {
                      setMessage(String(e));
                    }
                  }}
                  className="w-full btn-secondary py-2.5"
                >
                  切換到 Free
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="card p-4 text-sm text-slate-600">
        <strong>本機 dev 模式:</strong> 沒設 <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs font-mono">STRIPE_SECRET_KEY</code> 時,點「升級」會直接套用方案(模擬)。
        若要測真實 Stripe Checkout,需在 <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs font-mono">.dev.vars</code> 設相關變數。
      </div>
    </div>
  );
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit === 0 ? 0 : Math.min(100, Math.round((used / limit) * 100));
  const remaining = Math.max(0, limit - used);
  return (
    <div>
      <div className="flex justify-between text-xs mb-1.5">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="text-slate-500">
          {used.toLocaleString()} / {limit === 0 ? '—' : limit.toLocaleString()}
        </span>
      </div>
      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            pct > 80 ? 'bg-amber-500' : 'bg-emerald-500'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="text-xs text-slate-400 mt-1">剩 {remaining.toLocaleString()}</div>
    </div>
  );
}
