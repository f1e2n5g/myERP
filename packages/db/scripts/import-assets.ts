// One-off import (2026-06-12): 把資產管理系統 CSV 全部塞進 erp-db
//   - 562 筆台股零股(來自 (3).csv)
//   - 2 筆美股 (GOOG/NVDA) + 美股現金
//   - 10 筆台股 ETF/個股(來自 (2).csv,跟零股清單可能重疊)
//   - 3 筆混合 ETF (VOO/0050/00989A)
//   - 2 個 BTC 錢包 + USDT
//   - 22 家台幣銀行 + 5 家外幣銀行 + 5 個人民幣帳戶
//   - 2 筆負債(信貸+分期)→ 負值 account
// 全部 owner = f1e2n5g
//
// 用法:pnpm exec tsx packages/db/scripts/import-assets.ts > import-assets.sql
//     然後 sed 刪掉 transaction markers
//     wrangler d1 execute erp-db --remote --file=import-assets.sql
import { randomUUID } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';

const UID = 'f1e2n5g';
const today = new Date().toISOString().slice(0, 10);
const asOf = today;  // 報價日期 = 今日

// ----------------- helper -----------------
function esc(s: string | number | null | undefined): string {
  if (s == null) return 'NULL';
  return `'${String(s).replace(/'/g, "''")}'`;
}
function num(n: string | number | null | undefined, def = 0): number {
  if (n == null) return def;
  const v = typeof n === 'string' ? parseFloat(n.replace(/,/g, '')) : n;
  return isFinite(v) ? v : def;
}
function stripPct(s: string): number {
  return num(s.replace(/%/g, ''));
}
// 支援引號包欄位的 CSV 解析
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let buf = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') { buf += '"'; i++; }  // 雙引號 escape
        else inQ = false;
      } else buf += c;
    } else {
      if (c === ',') { out.push(buf); buf = ''; }
      else if (c === '"') inQ = true;
      else buf += c;
    }
  }
  out.push(buf);
  return out;
}
function parseCsv(filepath: string): string[][] {
  const text = readFileSync(filepath, 'utf8').replace(/^﻿/, '');
  return text.split(/\r?\n/).map((l) => parseCsvLine(l));
}

// ----------------- 1) 562 台股零股清單 -----------------
function parseZeroStocks(filepath: string) {
  const rows = parseCsv(filepath);
  const stocks: Array<{
    symbol: string; name: string; qty: number; cost: number;
    price: number; mkt: number; pnl: number; pnlPct: number; status: string;
  }> = [];
  for (let i = 3; i < rows.length; i++) {
    const cells = rows[i];
    if (cells.length < 10) continue;
    const [_, name, code, qty, cost, price, mkt, pnl, pnlPct, status] = cells;
    if (!code?.trim()) continue;
    if (name?.includes('國泰證券零股')) continue;  // skip 合計行
    if (status?.includes('%')) continue;          // skip L4 (status 是 %)
    stocks.push({
      symbol: code.trim(),
      name: name.trim().replace(/\((\d+)\)$/, ''),
      qty: num(qty, 0),
      cost: num(cost, 0),
      price: num(price, 0),
      mkt: num(mkt, 0),
      pnl: num(pnl, 0),
      pnlPct: stripPct(pnlPct ?? '0'),
      status: (status ?? '').trim(),
    });
  }
  return stocks;
}

// ----------------- 2) 解析 (2).csv 多區塊 -----------------
function parseDashboard(filepath: string) {
  const rows = parseCsv(filepath);
  return rows;
}

// ----------------- 開始組 SQL -----------------
const lines: string[] = [];

// 1) 台股零股
const zeroStocks = parseZeroStocks('C:/Users/f1e2n/Downloads/資產管理系統_20260318 (3).csv');
console.error(`Zero stocks: ${zeroStocks.length}`);
for (const s of zeroStocks) {
  const id = randomUUID();
  const note = `從資產管理系統_20260318 (3) 零股清單匯入,${s.status}`;
  lines.push(
    `INSERT INTO holdings (id,user_id,market,symbol,name,asset_class,quantity,cost_basis,cost_basis_ccy,current_price,market_value,market_value_ccy,pnl,pnl_pct,account,note,as_of_date,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},'TW',${esc(s.symbol)},${esc(s.name)},'stock',${s.qty},${s.cost},'TWD',${s.price},${s.mkt},'TWD',${s.pnl},${s.pnlPct},'國泰證券',${esc(note)},${esc(asOf)},${esc(today)},${esc(today)});`
  );
}

// 2) (2).csv 解析 — 美股、台股、混合ETF、BTC、銀行台/外/人民幣、儲蓄險、負債
const dash = parseDashboard('C:/Users/f1e2n/Downloads/資產管理系統_20260318 (2).csv');

// helper: 找區塊範圍
function findBlock(rows: string[][], headerText: string, nextHeaders: string[]): { start: number; end: number } | null {
  const start = rows.findIndex((r) => r.some((c) => c && c.includes(headerText)));
  if (start < 0) return null;
  let end = rows.length;
  for (const nh of nextHeaders) {
    const idx = rows.findIndex((r, i) => i > start && r.some((c) => c && c.includes(nh)));
    if (idx > 0 && idx < end) end = idx;
  }
  return { start, end };
}

// (a) 🇺🇸 美股 L11-16
{
  const block = findBlock(dash, '美股帳戶', ['台股', '混合ETF', '加密貨幣', '銀行']);
  if (block) {
    for (let i = block.start + 2; i < block.end; i++) {
      const r = dash[i];
      if (r.length < 8) continue;
      const [code, name, qty, priceUsd, mktUsd, mktTwd, costUsd, pnlTwd] = r;
      if (!code || code.includes('美股合計')) continue;
      if (code.includes('現金')) {
        // 現金結餘 — accounts 表(account type=cash)
        const id = randomUUID();
        lines.push(
          `INSERT INTO accounts (id,user_id,name,bank,currency,type,balance,is_archived,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},${esc('Firstrade 美股現金')},'Firstrade','USD','cash',${num(mktUsd)},0,${esc(today)},${esc(today)});`
        );
        continue;
      }
      const id = randomUUID();
      const note = `從資產管理系統_20260318 (2) 美股帳戶匯入`;
      lines.push(
        `INSERT INTO holdings (id,user_id,market,symbol,name,asset_class,quantity,cost_basis,cost_basis_ccy,current_price,market_value,market_value_ccy,pnl,pnl_pct,account,note,as_of_date,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},'US',${esc(code)},${esc(name)},'stock',${num(qty)},${num(costUsd)},'USD',${num(priceUsd)},${num(mktUsd)},'USD',${num(pnlTwd)},NULL,${esc('Firstrade')},${esc(note)},${esc(asOf)},${esc(today)},${esc(today)});`
      );
    }
  }
}

// (b) 🇹🇼 台股 (2).csv L18-30 (8 欄:代號,商品,股數,現價,市值,成本價,投資成本,未實現損益)
{
  const block = findBlock(dash, '台股', ['混合ETF', '加密貨幣', '銀行']);
  if (block) {
    for (let i = block.start + 2; i < block.end; i++) {
      const r = dash[i];
      if (r.length < 8) continue;
      const [code, name, qty, priceTwd, mktTwd, costTwd, costInvest, pnlTwd] = r;
      if (!code) continue;
      if (code.includes('台股合計')) continue;
      if (name?.includes('國泰證券零股')) continue;  // 已有
      const id = randomUUID();
      const note = `從資產管理系統_20260318 (2) 台股帳戶匯入`;
      lines.push(
        `INSERT INTO holdings (id,user_id,market,symbol,name,asset_class,quantity,cost_basis,cost_basis_ccy,current_price,market_value,market_value_ccy,pnl,pnl_pct,account,note,as_of_date,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},'TW',${esc(code)},${esc(name)},${esc(name?.includes('債') ? 'etf' : 'stock')},${num(qty)},${num(costInvest)},'TWD',${num(priceTwd)},${num(mktTwd)},'TWD',${num(pnlTwd)},NULL,${esc(name?.includes('國泰') ? '國泰證券' : '其他券商')},${esc(note)},${esc(asOf)},${esc(today)},${esc(today)});`
      );
    }
  }
}

// (c) 🌐 混合 ETF L32-37 (8 欄)
{
  const block = findBlock(dash, '混合ETF', ['加密貨幣', '銀行']);
  if (block) {
    for (let i = block.start + 2; i < block.end; i++) {
      const r = dash[i];
      if (r.length < 8) continue;
      const [code, name, qty, price, mktTwd, costTwd, costInvest, pnlTwd] = r;
      if (!code) continue;
      if (code.includes('混合ETF合計')) continue;
      const id = randomUUID();
      const note = `從資產管理系統_20260318 (2) 混合ETF匯入`;
      lines.push(
        `INSERT INTO holdings (id,user_id,market,symbol,name,asset_class,quantity,cost_basis,cost_basis_ccy,current_price,market_value,market_value_ccy,pnl,pnl_pct,account,note,as_of_date,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},'MIXED',${esc(code)},${esc(name)},'etf',${num(qty)},${num(costInvest)},'TWD',${num(price)},${num(mktTwd)},'TWD',${num(pnlTwd)},NULL,${esc('Firstrade/複委託')},${esc(note)},${esc(asOf)},${esc(today)},${esc(today)});`
      );
    }
  }
}

// (d) ₿ 加密貨幣 L39-45
{
  const block = findBlock(dash, '加密貨幣', ['銀行', '人民幣', '儲蓄險', '負債']);
  if (block) {
    for (let i = block.start + 2; i < block.end; i++) {
      const r = dash[i];
      if (r.length < 8) continue;
      const [exchange, coin, qty, btcUsd, mktTwd, costUsdt, costTwd, pnlTwd] = r;
      if (!exchange) continue;
      if (exchange.includes('BTC合計') || exchange.includes('初始投入')) continue;
      const isUsdt = coin === 'USTD' || coin === 'USDT';
      const id = randomUUID();
      const note = `從資產管理系統_20260318 (2) 加密貨幣匯入`;
      const symbol = isUsdt ? 'USDT' : (coin || 'BTC');
      const assetClass = isUsdt ? 'cash_equiv' : 'crypto';
      lines.push(
        `INSERT INTO holdings (id,user_id,market,symbol,name,asset_class,quantity,cost_basis,cost_basis_ccy,current_price,market_value,market_value_ccy,pnl,pnl_pct,account,note,as_of_date,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},'CRYPTO',${esc(symbol)},${esc(isUsdt ? 'USDT 穩定幣' : 'Bitcoin')},${esc(assetClass)},${num(qty)},${isUsdt ? num(costUsdt) : num(costUsdt)},${isUsdt ? "'USDT'" : "'USDT'"},${isUsdt ? 1 : num(btcUsd)},${isUsdt ? num(costTwd) : num(mktTwd)},${isUsdt ? "'TWD'" : "'TWD'"},${isUsdt ? 0 : num(pnlTwd)},NULL,${esc('Pionex')},${esc(note)},${esc(asOf)},${esc(today)},${esc(today)});`
      );
    }
  }
}

// (e) 🏦 台幣銀行 L48-74
{
  const block = findBlock(dash, '銀行現金（台幣）', ['人民幣', '儲蓄險', '負債']);
  if (block) {
    for (let i = block.start + 2; i < block.end; i++) {
      const r = dash[i];
      if (r.length < 3) continue;
      const [bank, balance, note] = r;
      if (!bank || bank.includes('台幣現金合計')) continue;
      const bal = num(balance);
      if (bal === 0) continue;  // 跳過 0 元的(可選)
      const id = randomUUID();
      lines.push(
        `INSERT INTO accounts (id,user_id,name,bank,currency,type,balance,is_archived,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},${esc(bank)},${esc(bank)},'TWD','checking',${bal},0,${esc(today)},${esc(today)});`
      );
    }
  }
}

// (f) 🏦 外幣銀行(從同一段 L48-74 的右半)
{
  const block = findBlock(dash, '銀行現金（台幣）', ['人民幣', '儲蓄險', '負債']);
  if (block) {
    for (let i = block.start + 2; i < block.end; i++) {
      const r = dash[i];
      if (r.length < 8) continue;
      const [bank, _twd, _note, _blank, fxBank, fxBalance, fxCcy, fxTwd] = r;
      if (!fxBank || fxBank.includes('外幣合計')) continue;
      const bal = num(fxBalance);
      if (bal === 0) continue;
      const id = randomUUID();
      lines.push(
        `INSERT INTO accounts (id,user_id,name,bank,currency,type,balance,is_archived,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},${esc(fxBank + ' (外幣)')},${esc(fxBank)},${esc(fxCcy || 'USD')},'checking',${bal},0,${esc(today)},${esc(today)});`
      );
    }
  }
}

// (g) 🇨🇳 人民幣 L76-83
{
  const block = findBlock(dash, '人民幣現金', ['儲蓄險', '負債']);
  if (block) {
    for (let i = block.start + 2; i < block.end; i++) {
      const r = dash[i];
      if (r.length < 3) continue;
      const [acct, cny, twd] = r;
      if (!acct || acct.includes('人民幣合計')) continue;
      const bal = num(cny);
      if (bal === 0) continue;
      const id = randomUUID();
      lines.push(
        `INSERT INTO accounts (id,user_id,name,bank,currency,type,balance,is_archived,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},${esc(acct)},${esc(acct)},'CNY','cash',${bal},0,${esc(today)},${esc(today)});`
      );
    }
  }
}

// (h) 💳 負債 L90-94(以負值 accounts 記錄)
{
  const block = findBlock(dash, '負債明細', []);
  if (block) {
    for (let i = block.start + 2; i < block.end; i++) {
      const r = dash[i];
      if (r.length < 8) continue;
      const [name, _orig, principal, _monthly, _rate, _due, creditCard, _note] = r;
      if (!name || name.includes('負債合計')) continue;
      const principalNum = num(principal);
      const id = randomUUID();
      lines.push(
        `INSERT INTO accounts (id,user_id,name,bank,currency,type,balance,is_archived,created_at,updated_at) VALUES (${esc(id)},${esc(UID)},${esc('負債: ' + name)},${esc(creditCard || '')},'TWD','credit',${-principalNum},0,${esc(today)},${esc(today)});`
      );
    }
  }
}

// 輸出
lines.push(`-- Summary:`);
lines.push(`--   零股: ${zeroStocks.length} rows`);
lines.push(`--   accounts: ${lines.filter((l) => l.includes('INSERT INTO accounts')).length} rows`);
lines.push(`--   holdings: ${lines.filter((l) => l.includes('INSERT INTO holdings')).length} rows`);

const sql = lines.join('\n');
writeFileSync('C:/Users/f1e2n/Desktop/import-assets.sql', sql);
console.error(`\nTotal INSERTs: ${lines.filter((l) => l.startsWith('INSERT')).length}`);
console.error(`Output: C:/Users/f1e2n/Desktop/import-assets.sql`);
