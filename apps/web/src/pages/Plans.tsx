// FE.2: 方案頁
// 三張卡片(Free/Pro/Trader)+ 當前方案徽章 + Upgrade 按鈕
// Upgrade 按鈕呼叫 POST /api/billing/checkout(沒設 STRIPE_SECRET_KEY 時回 mock URL)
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

  // 從 ?upgraded= 偵測剛升級完成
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
    return <div className="text-slate-500">載入中…</div>;
  }

  const current = data.data.plan;
  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-semibold">方案</h2>
        <div className="text-sm text-slate-500">
          目前方案:
          <span className="ml-2 px-2 py-0.5 bg-slate-900 text-white rounded font-mono">
            {current}
          </span>
        </div>
      </div>

      {message && (
        <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded text-blue-900 text-sm">
          {message}
        </div>
      )}

      {usage && (
        <div className="mb-6 p-4 bg-white border border-slate-200 rounded">
          <h3 className="text-sm font-medium mb-2">本月用量({usage.data.period})</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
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
              className={`p-6 rounded-lg border-2 ${
                isCurrent
                  ? 'border-slate-900 bg-slate-50'
                  : p.id === 'trader'
                  ? 'border-purple-300 bg-white'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xl font-semibold">{p.name}</h3>
                {isCurrent && (
                  <span className="px-2 py-0.5 bg-slate-900 text-white text-xs rounded">目前</span>
                )}
              </div>
              <div className="text-3xl font-bold mb-1">
                {p.priceTwd === 0 ? '免費' : `NT$ ${p.priceTwd}`}
                {p.priceTwd > 0 && <span className="text-sm text-slate-500 font-normal"> /月</span>}
              </div>
              {p.priceUsd > 0 && (
                <div className="text-sm text-slate-500 mb-4">USD ${p.priceUsd} /月</div>
              )}
              {p.priceTwd === 0 && <div className="text-sm text-slate-500 mb-4">&nbsp;</div>}
              <ul className="text-sm space-y-1.5 mb-6 text-slate-700">
                {p.features.map((f, i) => (
                  <li key={i} className="flex gap-1.5">
                    <span className="text-emerald-600">✓</span>
                    <span>{f}</span>
                  </li>
                ))}
                <li className="text-xs text-slate-500 pt-2 border-t border-slate-100 mt-2">
                  Rate limit: {p.ratePerMin} req/min
                </li>
              </ul>
              {isCurrent ? (
                <button
                  disabled
                  className="w-full py-2 bg-slate-200 text-slate-500 rounded cursor-not-allowed"
                >
                  目前方案
                </button>
              ) : isPaid ? (
                <button
                  onClick={() => upgrade(p.id as 'pro' | 'trader')}
                  disabled={loading === p.id}
                  className="w-full py-2 bg-slate-900 text-white rounded hover:bg-slate-700 disabled:opacity-50"
                >
                  {loading === p.id ? '處理中…' : `升級到 ${p.name}`}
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
                  className="w-full py-2 border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
                >
                  切換到 Free
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-8 p-4 bg-slate-50 border border-slate-200 rounded text-sm text-slate-600">
        <strong>本機 dev 模式:</strong> 沒設 <code>STRIPE_SECRET_KEY</code> 時,點「升級」會直接套用方案(模擬)。
        若要測真實 Stripe Checkout,需在 <code>.dev.vars</code> 設 <code>STRIPE_SECRET_KEY</code>、<code>STRIPE_PRICE_PRO</code>、<code>STRIPE_PRICE_TRADER</code>。
        Webhook 需 <code>STRIPE_WEBHOOK_SECRET</code>(staging 環境才能實測)。
      </div>
    </div>
  );
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit === 0 ? 0 : Math.min(100, Math.round((used / limit) * 100));
  const remaining = Math.max(0, limit - used);
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="font-medium">{label}</span>
        <span className="text-slate-500">
          {used.toLocaleString()} / {limit === 0 ? '—' : limit.toLocaleString()}
        </span>
      </div>
      <div className="h-1.5 bg-slate-200 rounded overflow-hidden">
        <div
          className={`h-full ${pct > 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="text-xs text-slate-400 mt-0.5">剩 {remaining.toLocaleString()}</div>
    </div>
  );
}
