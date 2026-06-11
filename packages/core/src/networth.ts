import type {
  Account,
  Asset,
  AssetCategory,
  Currency,
  NetWorthBreakdown,
} from '@erp/types';
import { toTWD } from './fx.js';

export function computeNetWorth(
  accounts: Account[],
  assets: Asset[],
): NetWorthBreakdown {
  const activeAccounts = accounts.filter((a) => !a.isArchived);

  let accountsTotalTwd = 0;
  const byCurrency = {} as Record<Currency, number>;

  for (const acc of activeAccounts) {
    const inTwd = toTWD(acc.balance, acc.currency);
    accountsTotalTwd += inTwd;
    byCurrency[acc.currency] = (byCurrency[acc.currency] ?? 0) + acc.balance;
  }

  let assetsTotalTwd = 0;
  const byCategory = {} as Record<AssetCategory, number>;

  for (const asset of assets) {
    assetsTotalTwd += asset.currentValue;
    byCategory[asset.category] =
      (byCategory[asset.category] ?? 0) + asset.currentValue;
  }

  return {
    accounts: accountsTotalTwd,
    assets: assetsTotalTwd,
    total: accountsTotalTwd + assetsTotalTwd,
    byCategory,
    byCurrency,
  };
}
