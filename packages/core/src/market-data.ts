// 報價資料提供者抽象層
// - YahooFinanceProvider: 走 Yahoo Finance 公開 quote + option chain
// - 之後可加 AlphaVantage / Polygon
//
// 注意: Yahoo Finance 非官方,可能會被擋或改 API,實作保持薄 + 自動降級
import type { Quote } from '@erp/types';
import { impliedVol } from './options.js';

export interface MarketDataProvider {
  name: string;
  getQuote(symbol: string): Promise<Quote>;
  getQuotes(symbols: string[]): Promise<Quote[]>;
  getOptionChain?(symbol: string, expiry: string): Promise<OptionChain | null>;
}

export interface OptionContract {
  strike: number;
  type: 'call' | 'put';
  bid: number;
  ask: number;
  last: number;
  iv: number | null;
}

export interface OptionChain {
  symbol: string;
  expiry: string;
  underlyingPrice: number;
  contracts: OptionContract[];
}

// v7 quote endpoint 已被 Yahoo 停掉免認證存取(回 401),改走 v8 chart endpoint:
// GET /v8/finance/chart/<SYMBOL> 仍可匿名存取,price 在 result[0].meta.regularMarketPrice
const CHART_ENDPOINT = 'https://query1.finance.yahoo.com/v8/finance/chart';
const OPTIONS_ENDPOINT = 'https://query1.finance.yahoo.com/v7/finance/options';
// option chain 端點現已要求 crumb+cookie 認證(quote v8 chart 不需要):
// GET fc.yahoo.com 取 A3 cookie → GET getcrumb(帶 cookie)→ options 帶 cookie + ?crumb
const COOKIE_ENDPOINT = 'https://fc.yahoo.com/';
const CRUMB_ENDPOINT = 'https://query1.finance.yahoo.com/v1/test/getcrumb';
const AUTH_TTL_MS = 20 * 60 * 1000; // cookie+crumb 重用 20 分鐘
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

interface YahooAuth {
  cookie: string;
  crumb: string;
  fetchedAt: number;
}
// 模組層級快取(同一 isolate 內跨 request 重用,避免每次 risk run 都重抓 cookie/crumb)
let cachedAuth: YahooAuth | null = null;

/** 測試用:清掉 cookie/crumb 快取,讓每個 case 從 cold state 開始 */
export function __resetYahooAuthForTest(): void {
  cachedAuth = null;
}

// 取 Yahoo crumb+cookie;任一步失敗回 null(呼叫端 fallback,不拋)
async function getYahooAuth(forceRefresh = false): Promise<YahooAuth | null> {
  if (!forceRefresh && cachedAuth && Date.now() - cachedAuth.fetchedAt < AUTH_TTL_MS) {
    return cachedAuth;
  }
  try {
    // fc.yahoo.com 常回 404,但仍會帶 Set-Cookie(A3),照用
    const cookieRes = await fetch(COOKIE_ENDPOINT, { headers: { 'User-Agent': USER_AGENT } });
    const h = cookieRes.headers as Headers & { getSetCookie?: () => string[] };
    let pairs: string[] = typeof h.getSetCookie === 'function' ? h.getSetCookie() : [];
    if (pairs.length === 0) {
      const sc = cookieRes.headers.get('set-cookie');
      if (sc) pairs = [sc];
    }
    const cookie = pairs.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
    if (!cookie) return null;

    const crumbRes = await fetch(CRUMB_ENDPOINT, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/plain', Cookie: cookie },
    });
    if (!crumbRes.ok) return null;
    const crumb = (await crumbRes.text()).trim();
    // crumb 應是短字串;若是 HTML/空表示認證失敗
    if (!crumb || crumb.length > 32 || crumb.includes('<')) return null;

    cachedAuth = { cookie, crumb, fetchedAt: Date.now() };
    return cachedAuth;
  } catch (e) {
    console.warn(`[yahoo] getYahooAuth failed: ${String(e)}`);
    return null;
  }
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
      };
    }>;
    error?: unknown;
  };
}

interface YahooOptionsResponse {
  optionChain?: {
    result?: Array<{
      underlyingSymbol: string;
      expirationDates?: number[];
      strikes?: number[];
      quote?: { regularMarketPrice?: number };
      options?: Array<{
        expirationDate: number;
        calls?: Array<{
          strike: number;
          bid?: number;
          ask?: number;
          lastPrice?: number;
          impliedVolatility?: number;
        }>;
        puts?: Array<{
          strike: number;
          bid?: number;
          ask?: number;
          lastPrice?: number;
          impliedVolatility?: number;
        }>;
      }>;
    }>;
    error?: unknown;
  };
}

export class YahooFinanceProvider implements MarketDataProvider {
  name = 'yahoo';

  // 從 v8 chart endpoint 取單一標的現價(匿名可存取)
  private async fetchChartPrice(symbol: string): Promise<number> {
    const url = `${CHART_ENDPOINT}/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Yahoo Finance HTTP ${res.status} for ${symbol}`);
    }
    const json = (await res.json()) as YahooChartResponse;
    const meta = json.chart?.result?.[0]?.meta;
    const price = meta?.regularMarketPrice ?? meta?.chartPreviousClose;
    if (price == null) {
      throw new Error(`Yahoo Finance: no price for ${symbol}`);
    }
    return price;
  }

  async getQuote(symbol: string): Promise<Quote> {
    const price = await this.fetchChartPrice(symbol);
    return {
      symbol,
      price,
      source: 'yahoo',
      ts: new Date().toISOString(),
    };
  }

  // v8 chart 是 per-symbol,平行抓;單一標的失敗不影響其他(略過)
  async getQuotes(symbols: string[]): Promise<Quote[]> {
    if (symbols.length === 0) return [];
    const settled = await Promise.all(
      symbols.map(async (symbol): Promise<Quote | null> => {
        try {
          const price = await this.fetchChartPrice(symbol);
          return { symbol, price, source: 'yahoo' as const, ts: new Date().toISOString() };
        } catch (e) {
          console.warn(`[yahoo] getQuote ${symbol} failed: ${String(e)}`);
          return null;
        }
      }),
    );
    return settled.filter((q): q is Quote => q !== null);
  }

  // 帶 crumb+cookie 打 options 端點;遇 401/403(crumb 過期)刷新認證重試一次
  private async optionsFetch(url: string): Promise<Response | null> {
    let auth = await getYahooAuth();
    if (!auth) return null;
    const withCrumb = (a: YahooAuth) =>
      fetch(`${url}${url.includes('?') ? '&' : '?'}crumb=${encodeURIComponent(a.crumb)}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', Cookie: a.cookie },
      });
    let res = await withCrumb(auth);
    if (res.status === 401 || res.status === 403) {
      auth = await getYahooAuth(true);
      if (!auth) return null;
      res = await withCrumb(auth);
    }
    return res;
  }

  // 取指定到期日的 option chain
  // date=YYYY-MM-DD 或 unix ts(秒)
  async getOptionChain(symbol: string, expiry: string): Promise<OptionChain | null> {
    try {
      // 1. 先抓 options 不帶 date 取得可用到期日
      const rootRes = await this.optionsFetch(
        `${OPTIONS_ENDPOINT}/${encodeURIComponent(symbol)}`,
      );
      if (!rootRes || !rootRes.ok) {
        console.warn(`[yahoo] options HTTP ${rootRes?.status ?? 'no-auth'} for ${symbol}`);
        return null;
      }
      const rootJson = (await rootRes.json()) as YahooOptionsResponse;
      const root = rootJson.optionChain?.result?.[0];
      if (!root) return null;

      // 2. 找最接近的到期日
      const target = new Date(expiry).getTime() / 1000;
      const expDates = root.expirationDates ?? [];
      if (expDates.length === 0) return null;
      let bestTs = expDates[0]!;
      let bestDiff = Math.abs(bestTs - target);
      for (const ts of expDates) {
        const d = Math.abs(ts - target);
        if (d < bestDiff) {
          bestDiff = d;
          bestTs = ts;
        }
      }
      if (bestDiff > 30 * 24 * 60 * 60) {
        // 差距超過 30 天,放棄
        return null;
      }

      // 3. 抓指定到期日的 chain
      const chainRes = await this.optionsFetch(
        `${OPTIONS_ENDPOINT}/${encodeURIComponent(symbol)}?date=${bestTs}`,
      );
      if (!chainRes || !chainRes.ok) return null;
      const chainJson = (await chainRes.json()) as YahooOptionsResponse;
      const result = chainJson.optionChain?.result?.[0];
      const optSet = result?.options?.[0];
      if (!optSet) return null;

      const underlyingPrice = result?.quote?.regularMarketPrice ?? 0;
      const contracts: OptionContract[] = [];

      for (const c of optSet.calls ?? []) {
        contracts.push({
          strike: c.strike,
          type: 'call',
          bid: c.bid ?? 0,
          ask: c.ask ?? 0,
          last: c.lastPrice ?? 0,
          iv: c.impliedVolatility ?? null,
        });
      }
      for (const p of optSet.puts ?? []) {
        contracts.push({
          strike: p.strike,
          type: 'put',
          bid: p.bid ?? 0,
          ask: p.ask ?? 0,
          last: p.lastPrice ?? 0,
          iv: p.impliedVolatility ?? null,
        });
      }

      return {
        symbol,
        expiry: new Date(bestTs * 1000).toISOString().slice(0, 10),
        underlyingPrice,
        contracts,
      };
    } catch (e) {
      console.warn(`[yahoo] getOptionChain ${symbol}/${expiry} failed: ${String(e)}`);
      return null;
    }
  }
}

// 報價快取包裝(寫 D1 quote_cache;讀時先查快取)
export class CachedProvider implements MarketDataProvider {
  name = 'cached';
  constructor(
    private inner: MarketDataProvider,
    private cacheGet: (symbol: string) => Promise<Quote | null>,
    private cachePut: (q: Quote) => Promise<void>,
    private ttlMs = 60_000, // 60 秒內不算過期
  ) {}

  async getQuote(symbol: string): Promise<Quote> {
    const cached = await this.cacheGet(symbol);
    if (cached && Date.now() - new Date(cached.ts).getTime() < this.ttlMs) {
      return { ...cached, source: 'cache' };
    }
    const fresh = await this.inner.getQuote(symbol);
    await this.cachePut(fresh);
    return fresh;
  }

  async getQuotes(symbols: string[]): Promise<Quote[]> {
    const results: Quote[] = [];
    const missing: string[] = [];
    for (const s of symbols) {
      const c = await this.cacheGet(s);
      if (c && Date.now() - new Date(c.ts).getTime() < this.ttlMs) {
        results.push({ ...c, source: 'cache' });
      } else {
        missing.push(s);
      }
    }
    if (missing.length > 0) {
      const fresh = await this.inner.getQuotes(missing);
      for (const q of fresh) await this.cachePut(q);
      results.push(...fresh);
    }
    return results;
  }

  async getOptionChain(symbol: string, expiry: string) {
    if (this.inner.getOptionChain) {
      return this.inner.getOptionChain(symbol, expiry);
    }
    return null;
  }
}

// 從 chain 找最接近的 contract,回傳 mid 價
export function midPrice(contract: OptionContract): number {
  if (contract.bid > 0 && contract.ask > 0) return (contract.bid + contract.ask) / 2;
  return contract.last;
}

// 從 chain 找指定 (strike, type) 的合約,回傳 mid 與 iv
export function lookupContract(
  chain: OptionChain,
  strike: number,
  type: 'call' | 'put',
): { mid: number; iv: number | null } | null {
  if (chain.contracts.length === 0) return null;

  // 計算最大允許差距:取「strike range 的 50%」與「最小 strike 的 20%」之較大者
  // 避免查詢超出 chain 涵蓋範圍的 strike 時,誤抓邊緣合約
  let minStrike = Infinity;
  let maxStrike = -Infinity;
  for (const c of chain.contracts) {
    if (c.type !== type) continue;
    if (c.strike < minStrike) minStrike = c.strike;
    if (c.strike > maxStrike) maxStrike = c.strike;
  }
  if (minStrike === Infinity) return null;
  const strikeRange = maxStrike - minStrike;
  const maxAllowedDiff = Math.max(strikeRange * 0.5, minStrike * 0.2);

  // 找最接近 strike 的合約
  let best: OptionContract | null = null;
  let bestDiff = Infinity;
  for (const c of chain.contracts) {
    if (c.type !== type) continue;
    const d = Math.abs(c.strike - strike);
    if (d < bestDiff) {
      bestDiff = d;
      best = c;
    }
  }
  if (!best) return null;
  // 差距超過閾值,視為找不到
  if (bestDiff > maxAllowedDiff) return null;
  return { mid: midPrice(best), iv: best.iv };
}

// 從 chain 計算的 mid 反推 IV(若 chain 沒給 iv)
export function deriveIV(
  mid: number,
  spot: number,
  strike: number,
  expiry: string,
  type: 'call' | 'put',
  rate = 0,
): number {
  const tte = Math.max(0, (new Date(expiry).getTime() - Date.now()) / (365 * 24 * 60 * 60 * 1000));
  if (tte <= 0) return 0;
  if (mid <= 0) return 0.3; // fallback
  return impliedVol(mid, spot, strike, tte, rate, type);
}
