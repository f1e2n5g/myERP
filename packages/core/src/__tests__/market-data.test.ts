import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  YahooFinanceProvider,
  midPrice,
  lookupContract,
  deriveIV,
  __resetYahooAuthForTest,
  type OptionChain,
} from '../market-data.js';

describe('midPrice', () => {
  it('bid/ask 各 > 0 時取平均', () => {
    expect(
      midPrice({ strike: 100, type: 'call', bid: 1, ask: 3, last: 2, iv: 0.3 }),
    ).toBe(2);
  });
  it('bid 為 0 時回 last', () => {
    expect(
      midPrice({ strike: 100, type: 'call', bid: 0, ask: 0, last: 2.5, iv: null }),
    ).toBe(2.5);
  });
});

describe('lookupContract', () => {
  const chain: OptionChain = {
    symbol: 'AAPL',
    expiry: '2027-01-15',
    underlyingPrice: 200,
    contracts: [
      { strike: 195, type: 'call', bid: 10, ask: 11, last: 10.5, iv: 0.3 },
      { strike: 200, type: 'call', bid: 7, ask: 8, last: 7.5, iv: 0.28 },
      { strike: 205, type: 'call', bid: 4, ask: 5, last: 4.5, iv: 0.32 },
      { strike: 195, type: 'put', bid: 3, ask: 4, last: 3.5, iv: 0.35 },
    ],
  };
  it('找最近 strike 的 call', () => {
    const c = lookupContract(chain, 201, 'call');
    expect(c?.mid).toBe(7.5);
  });
  it('put 不會混到 call', () => {
    const c = lookupContract(chain, 195, 'put');
    expect(c?.mid).toBe(3.5);
  });
  it('找不到回 null', () => {
    expect(lookupContract(chain, 300, 'call')).toBeNull();
  });
});

describe('deriveIV', () => {
  it('mid=0 → 預設 0.3', () => {
    expect(deriveIV(0, 100, 100, '2099-12-31', 'call')).toBe(0.3);
  });
  it('有 mid 時反推', () => {
    const iv = deriveIV(5, 100, 100, '2027-12-31', 'call');
    expect(iv).toBeGreaterThan(0.1);
    expect(iv).toBeLessThan(1.5);
  });
});

describe('YahooFinanceProvider.getQuotes (v8 chart)', () => {
  let originalFetch: typeof fetch;
  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const chartResp = (symbol: string, price: number) =>
    new Response(
      JSON.stringify({ chart: { result: [{ meta: { symbol, regularMarketPrice: price } }] } }),
      { status: 200 },
    );

  it('用 chart meta.regularMarketPrice 解析現價', async () => {
    globalThis.fetch = vi.fn(async (url: string) =>
      chartResp(url.includes('NVDA') ? 'NVDA' : 'GOOG', url.includes('NVDA') ? 204.87 : 356.56),
    ) as unknown as typeof fetch;

    const p = new YahooFinanceProvider();
    const quotes = await p.getQuotes(['NVDA', 'GOOG']);
    expect(quotes).toHaveLength(2);
    expect(quotes.find((q) => q.symbol === 'NVDA')?.price).toBe(204.87);
    expect(quotes.find((q) => q.symbol === 'GOOG')?.price).toBe(356.56);
  });

  it('單一標的 HTTP 失敗時略過,不影響其他', async () => {
    globalThis.fetch = vi.fn(async (url: string) =>
      url.includes('NVDA') ? new Response('err', { status: 401 }) : chartResp('GOOG', 356.56),
    ) as unknown as typeof fetch;

    const p = new YahooFinanceProvider();
    const quotes = await p.getQuotes(['NVDA', 'GOOG']);
    expect(quotes).toHaveLength(1);
    expect(quotes[0]?.symbol).toBe('GOOG');
  });
});

describe('YahooFinanceProvider.getOptionChain', () => {
  let originalFetch: typeof fetch;
  beforeEach(() => {
    originalFetch = globalThis.fetch;
    __resetYahooAuthForTest();
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // crumb+cookie 認證步驟的 mock(fc.yahoo.com 帶 set-cookie / getcrumb 回 crumb 文字)
  const authResponse = (url: string): Response | null => {
    if (url.includes('fc.yahoo.com')) {
      return new Response('', { status: 404, headers: { 'set-cookie': 'A3=testcookie; Path=/' } });
    }
    if (url.includes('getcrumb')) return new Response('testcrumb', { status: 200 });
    return null;
  };

  it('解析 options 端點', async () => {
    const fakeFetch = vi.fn(async (url: string) => {
      const a = authResponse(url);
      if (a) return a;
      if (url.includes('?date=')) {
        return new Response(
          JSON.stringify({
            optionChain: {
              result: [
                {
                  underlyingSymbol: 'AAPL',
                  quote: { regularMarketPrice: 200 },
                  expirationDate: 1896124800, // 2030-01-25
                  options: [
                    {
                      expirationDate: 1896124800, // 2030-01-25
                      calls: [
                        { strike: 195, bid: 10, ask: 11, lastPrice: 10.5, impliedVolatility: 0.3 },
                      ],
                      puts: [
                        { strike: 195, bid: 3, ask: 4, lastPrice: 3.5, impliedVolatility: 0.35 },
                      ],
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          optionChain: {
            result: [
              {
                underlyingSymbol: 'AAPL',
                expirationDates: [1896124800, 1896393600],
                strikes: [195, 200],
              },
            ],
          },
        }),
        { status: 200 },
      );
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const p = new YahooFinanceProvider();
    const chain = await p.getOptionChain('AAPL', '2030-01-15');
    expect(chain).not.toBeNull();
    expect(chain?.symbol).toBe('AAPL');
    expect(chain?.underlyingPrice).toBe(200);
    expect(chain?.contracts).toHaveLength(2);
    expect(chain?.contracts.some((c) => c.type === 'call' && c.strike === 195)).toBe(true);
  });

  it('差距過大的到期日回 null', async () => {
    const fakeFetch = vi.fn(async (url: string) => {
      const a = authResponse(url);
      if (a) return a;
      return new Response(
        JSON.stringify({
          optionChain: {
            result: [
              { underlyingSymbol: 'AAPL', expirationDates: [1577836800] }, // 2020
            ],
          },
        }),
        { status: 200 },
      );
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const p = new YahooFinanceProvider();
    const chain = await p.getOptionChain('AAPL', '2099-12-31');
    expect(chain).toBeNull();
  });

  it('options HTTP 失敗回 null(不拋)', async () => {
    const fakeFetch = vi.fn(async (url: string) => {
      const a = authResponse(url);
      if (a) return a;
      return new Response('error', { status: 500 });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const p = new YahooFinanceProvider();
    const chain = await p.getOptionChain('AAPL', '2027-12-31');
    expect(chain).toBeNull();
  });

  it('認證失敗(拿不到 cookie)回 null', async () => {
    // fc.yahoo.com 不帶 set-cookie → getYahooAuth 回 null → 不打 options
    const fakeFetch = vi.fn(async () => new Response('', { status: 200 }));
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const p = new YahooFinanceProvider();
    const chain = await p.getOptionChain('AAPL', '2027-12-31');
    expect(chain).toBeNull();
  });
});
