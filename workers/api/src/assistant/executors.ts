// 工具執行器(280 行 switch 抽離)
// M1.3:每個 case 都收 userId 並 assertUserId,確保寫入不漏 userId 過濾
import { assertUserId, type D1Database } from '@erp/db';
import { computeNetWorth } from '@erp/core';
import * as repo from '../repo.js';
import * as positions from '../positions.js';
import * as journal from '../journal.js';
import * as insurance from '../insurance.js';
import * as holdings from '../holdings.js';
import * as cc from '../commandCenter.js';
import * as charts from '../charts.js';
import { listAlerts } from '../risk.js';
import type { Account, Asset, OptionStrategy, Transaction } from '@erp/types';

export async function executeTool(
  d1: D1Database,
  userId: string,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const uid = assertUserId(userId);
  switch (name) {
    case 'get_net_worth': {
      const [accs, assets] = await Promise.all([
        repo.listAccounts(d1, uid),
        repo.listAssets(d1, uid),
      ]);
      return computeNetWorth(accs, assets);
    }
    case 'list_accounts': {
      const all = await repo.listAccounts(d1, uid);
      return args.includeArchived === true ? all : all.filter((a) => !a.isArchived);
    }
    case 'list_transactions':
      return repo.listTransactions(d1, uid, {
        accountId: args.accountId as string | undefined,
        limit: (args.limit as number | undefined) ?? 20,
      });
    case 'list_positions':
      return positions.listPositions(d1, uid, {
        status: args.status as 'open' | 'closed' | 'expired' | 'assigned' | undefined,
      });
    case 'list_risk_alerts':
      return listAlerts(d1, uid, {
        acknowledged: args.acknowledged as boolean | undefined,
        limit: (args.limit as number | undefined) ?? 10,
      });
    case 'search_journal':
      return journal.listJournal(d1, uid, { q: args.q as string, limit: 10 });
    case 'search_notes':
      return journal.listNotes(d1, uid, { q: args.q as string, limit: 10 });
    case 'list_charts':
      return charts.listCharts(d1, uid, {
        type: args.type as 'bazi' | 'ziwei' | 'astrology' | undefined,
      });
    case 'get_chart': {
      const r = await charts.getChart(d1, uid, args.chartId as string);
      if (!r) throw new Error(`chart not found: ${args.chartId}`);
      return r;
    }
    case 'compute_chart_preview':
      return charts.computeChartPreview({
        type: args.type as 'bazi' | 'ziwei' | 'astrology',
        name: args.name as string,
        birthDatetime: args.birthDatetime as string,
        gender: args.gender as 'male' | 'female',
        latitude: args.latitude as number | undefined,
        longitude: args.longitude as number | undefined,
      });
    case 'list_readings':
      return charts.listReadings(d1, uid, {
        chartId: args.chartId as string,
        scope: args.scope as 'natal' | 'decade' | 'yearly' | 'monthly' | 'daily' | 'question' | undefined,
        limit: (args.limit as number | undefined) ?? 20,
      });
    case 'add_transaction':
      return repo.createTransaction(d1, uid, {
        accountId: args.accountId as string,
        date: args.date as string,
        amount: args.amount as number,
        currency: (args.currency as string ?? 'TWD') as Transaction['currency'],
        direction: args.direction as 'income' | 'expense' | 'transfer',
        category: args.category as Transaction['category'],
        merchant: (args.merchant as string) ?? null,
        note: (args.note as string) ?? null,
      });
    case 'add_journal_entry':
      return journal.createJournal(d1, uid, {
        date: args.date as string,
        contentMd: args.contentMd as string,
        mood: (args.mood as number) ?? null,
        weather: null,
        tags: (args.tags as string[]) ?? [],
      });
    case 'add_note':
      return journal.createNote(d1, uid, {
        title: args.title as string,
        contentMd: args.contentMd as string,
        tags: (args.tags as string[]) ?? [],
      });
    case 'create_account':
      return repo.createAccount(d1, uid, {
        name: args.name as string,
        bank: (args.bank as string) ?? null,
        currency: args.currency as Account['currency'],
        type: args.type as Account['type'],
        balance: args.balance as number,
      });
    case 'create_asset':
      return repo.createAsset(d1, uid, {
        name: args.name as string,
        category: args.category as Asset['category'],
        cost: args.cost as number,
        currentValue: args.currentValue as number,
        acquiredAt: (args.acquiredAt as string) ?? '',
        note: (args.note as string) ?? null,
      });
    case 'create_position': {
      const rawLegs = (args.legs as Array<{
        action: string; optionType: string; strike: number;
        expiry: string; premium: number; quantity: number;
      }>) ?? [];
      return positions.createPosition(d1, uid, {
        symbol: args.symbol as string,
        strategy: args.strategy as string as OptionStrategy,
        openedAt: new Date().toISOString().slice(0, 10),
        contracts: args.contracts as number,
        netPremium: args.netPremium as number,
        underlyingPriceAtOpen: (args.underlyingPriceAtOpen as number) ?? null,
        note: (args.note as string) ?? null,
        legs: rawLegs.map((leg, i) => ({
          legIndex: i,
          action: leg.action as 'buy' | 'sell',
          optionType: leg.optionType as 'call' | 'put',
          strike: leg.strike,
          expiry: leg.expiry,
          premium: leg.premium,
          quantity: leg.quantity,
          id: '',
          positionId: '',
        })),
      });
    }
    case 'update_asset_value': {
      const updated = await repo.updateAsset(d1, uid, args.assetId as string, {
        currentValue: args.currentValue as number,
      });
      if (!updated) throw new Error(`asset not found: ${args.assetId}`);
      return updated;
    }

    // ──── M-Phase 2: 智慧找 ID + 任意 CRUD + 批次 ────
    case 'find_id': {
      const resource = args.resource as string;
      const search = (args.search as string ?? '').toLowerCase();
      const limit = 20;
      switch (resource) {
        case 'holdings': {
          const all = await holdings.listHoldings(d1, uid, { search });
          return all.slice(0, limit).map((h) => ({ id: h.id, symbol: h.symbol, name: h.name, market: h.market, account: h.account, marketValue: h.marketValue }));
        }
        case 'accounts': {
          const all = await repo.listAccounts(d1, uid);
          return all.filter((a) => a.name.toLowerCase().includes(search) || (a.bank ?? '').toLowerCase().includes(search)).slice(0, limit).map((a) => ({ id: a.id, name: a.name, bank: a.bank, currency: a.currency, balance: a.balance }));
        }
        case 'fixed_expenses': {
          const all = await cc.listFixedExpenses(d1, uid);
          return all.filter((e) => e.name.toLowerCase().includes(search)).slice(0, limit).map((e) => ({ id: e.id, name: e.name, amount: e.amount, category: e.category }));
        }
        case 'insurance_policies': {
          const all = await insurance.listInsurancePolicies(d1, uid);
          return all.filter((p) => p.company.toLowerCase().includes(search) || p.policyName.toLowerCase().includes(search)).slice(0, limit).map((p) => ({ id: p.id, company: p.company, policyName: p.policyName, annualPremium: p.annualPremium, nextDueDate: p.nextDueDate }));
        }
        case 'reminders': {
          const all = await cc.listReminders(d1, uid);
          return all.filter((r) => r.title.toLowerCase().includes(search)).slice(0, limit).map((r) => ({ id: r.id, title: r.title, dueDate: r.dueDate, active: r.active }));
        }
        case 'journal_entries': {
          const all = await journal.listJournal(d1, uid, { limit: 200 });
          return all.filter((e) => e.contentMd.toLowerCase().includes(search) || (e.date ?? '').includes(search)).slice(0, limit).map((e) => ({ id: e.id, date: e.date, mood: e.mood }));
        }
        case 'notes': {
          const all = await journal.listNotes(d1, uid, { limit: 200 });
          return all.filter((n) => n.title.toLowerCase().includes(search) || n.contentMd.toLowerCase().includes(search)).slice(0, limit).map((n) => ({ id: n.id, title: n.title }));
        }
        case 'assets': {
          const all = await repo.listAssets(d1, uid);
          return all.filter((a) => a.name.toLowerCase().includes(search)).slice(0, limit).map((a) => ({ id: a.id, name: a.name, category: a.category, currentValue: a.currentValue }));
        }
        case 'transactions': {
          const all = await repo.listTransactions(d1, uid, { limit: 200 });
          return all.filter((t) => t.category.toLowerCase().includes(search) || (t.merchant ?? '').toLowerCase().includes(search) || t.note?.toLowerCase().includes(search)).slice(0, limit).map((t) => ({ id: t.id, date: t.date, amount: t.amount, category: t.category }));
        }
        case 'positions': {
          const all = await positions.listPositions(d1, uid);
          return all.filter((p) => p.symbol.toLowerCase().includes(search)).slice(0, limit).map((p) => ({ id: p.id, symbol: p.symbol, strategy: p.strategy, status: p.status }));
        }
        case 'charts': {
          const all = await charts.listCharts(d1, uid);
          return all.filter((c: { name: string; type: string }) => c.name.toLowerCase().includes(search) || c.type.toLowerCase().includes(search)).slice(0, limit).map((c: { id: string; name: string; type: string }) => ({ id: c.id, name: c.name, type: c.type }));
        }
        default:
          throw new Error(`find_id: unknown resource ${resource}`);
      }
    }
    case 'update_holding': {
      const { holdingId, ...patch } = args as { holdingId: string; [k: string]: unknown };
      const ok = await holdings.updateHolding(d1, uid, holdingId, patch);
      if (!ok) throw new Error(`holding not found: ${holdingId}`);
      return await holdings.getHolding(d1, uid, holdingId);
    }
    case 'update_account': {
      const { accountId, ...patch } = args as { accountId: string; [k: string]: unknown };
      const ok = await repo.updateAccount(d1, uid, accountId, patch);
      if (!ok) throw new Error(`account not found: ${accountId}`);
      return await repo.getAccount(d1, uid, accountId);
    }
    case 'update_fixed_expense': {
      const { expenseId, ...patch } = args as { expenseId: string; [k: string]: unknown };
      const ok = await cc.updateFixedExpense(d1, uid, expenseId, patch);
      if (!ok) throw new Error(`fixed expense not found: ${expenseId}`);
      return { updated: true, expenseId };
    }
    case 'update_insurance_policy': {
      const { policyId, ...patch } = args as { policyId: string; [k: string]: unknown };
      const ok = await insurance.updateInsurancePolicy(d1, uid, policyId, patch);
      if (!ok) throw new Error(`insurance policy not found: ${policyId}`);
      return { updated: true, policyId };
    }
    case 'update_reminder': {
      const { reminderId, ...patch } = args as { reminderId: string; [k: string]: unknown };
      const ok = await cc.updateReminder(d1, uid, reminderId, patch);
      if (!ok) throw new Error(`reminder not found: ${reminderId}`);
      return { updated: true, reminderId };
    }
    case 'update_journal_entry': {
      const { entryId, ...patch } = args as { entryId: string; [k: string]: unknown };
      const ok = await journal.updateJournal(d1, uid, entryId, patch as Parameters<typeof journal.updateJournal>[3]);
      if (!ok) throw new Error(`journal entry not found: ${entryId}`);
      return { updated: true, entryId };
    }
    case 'bulk_update_holdings': {
      const filter = (args.filter ?? {}) as { market?: string; account?: string; assetClass?: string; symbolContains?: string };
      const patch = (args.patch ?? {}) as Record<string, unknown>;
      const dryRun = (args.dryRun ?? true) as boolean;
      const all = await holdings.listHoldings(d1, uid);
      const matches = all.filter((h) => {
        if (filter.market && h.market !== filter.market) return false;
        if (filter.account && h.account !== filter.account) return false;
        if (filter.assetClass && h.assetClass !== filter.assetClass) return false;
        if (filter.symbolContains && !h.symbol.toLowerCase().includes(filter.symbolContains.toLowerCase())) return false;
        return true;
      });
      if (dryRun) {
        return { dryRun: true, matched: matches.length, willPatch: patch, sample: matches.slice(0, 5).map((h) => ({ id: h.id, symbol: h.symbol, name: h.name })) };
      }
      let updated = 0;
      for (const h of matches) {
        const ok = await holdings.updateHolding(d1, uid, h.id, patch);
        if (ok) updated++;
      }
      return { dryRun: false, matched: matches.length, updated };
    }
    case 'delete_record': {
      const resource = args.resource as string;
      const recordId = args.recordId as string;
      try {
        switch (resource) {
          case 'holdings': await holdings.deleteHolding(d1, uid, recordId); break;
          case 'accounts': await repo.deleteAccount(d1, uid, recordId); break;
          case 'fixed_expenses': await cc.deleteFixedExpense(d1, uid, recordId); break;
          case 'insurance_policies': await insurance.deleteInsurancePolicy(d1, uid, recordId); break;
          case 'reminders': await cc.deleteReminder(d1, uid, recordId); break;
          case 'journal_entries': await journal.deleteJournal(d1, uid, recordId); break;
          case 'notes': await journal.deleteNote(d1, uid, recordId); break;
          case 'assets': await repo.deleteAsset(d1, uid, recordId); break;
          default: throw new Error(`delete_record: unknown resource ${resource}`);
        }
      } catch (e) {
        throw new Error(`${resource} delete failed: ${(e as Error).message}`);
      }
      return { deleted: true, resource, recordId };
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
