// 工具定義表(LLM 看得見的 schema)+ 安全等級
// 新增工具:在 READ_ONLY_TOOLS 或 WRITE_TOOLS 追加一筆,然後在 executors.ts 補上 case
import type { ToolDefinition } from '@erp/types';

export type ToolSafety = 'auto' | 'confirm';

export const READ_ONLY_TOOLS: ToolDefinition[] = [
  {
    name: 'get_net_worth',
    description: '取得目前總淨值（含帳戶與資產，以 TWD 計算）',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'list_accounts',
    description: '列出所有銀行帳戶',
    parameters: {
      type: 'object',
      properties: { includeArchived: { type: 'boolean', description: '是否含已封存帳戶' } },
    },
  },
  {
    name: 'list_transactions',
    description: '列出最近的交易記錄',
    parameters: {
      type: 'object',
      properties: {
        accountId: { type: 'string', description: '帳戶 ID（選填）' },
        limit: { type: 'number', description: '筆數上限，預設 20' },
      },
    },
  },
  {
    name: 'list_positions',
    description: '列出投資/期權部位',
    parameters: {
      type: 'object',
      properties: { status: { type: 'string', enum: ['open', 'closed', 'expired', 'assigned'] } },
    },
  },
  {
    name: 'list_risk_alerts',
    description: '列出風控告警',
    parameters: {
      type: 'object',
      properties: { acknowledged: { type: 'boolean' }, limit: { type: 'number' } },
    },
  },
  {
    name: 'search_journal',
    description: '搜尋日記（關鍵字）',
    parameters: {
      type: 'object',
      properties: { q: { type: 'string', description: '搜尋關鍵字' } },
      required: ['q'],
    },
  },
  {
    name: 'search_notes',
    description: '搜尋筆記（標題或內容）',
    parameters: {
      type: 'object',
      properties: { q: { type: 'string', description: '搜尋關鍵字' } },
      required: ['q'],
    },
  },
  {
    name: 'list_charts',
    description: '列出已建立的命盤（八字/紫微/占星）',
    parameters: {
      type: 'object',
      properties: { type: { type: 'string', enum: ['bazi', 'ziwei', 'astrology'] } },
    },
  },
  {
    name: 'get_chart',
    description: '取特定命盤完整資料（含計算後的柱位/宮位/星曜）',
    parameters: {
      type: 'object',
      properties: { chartId: { type: 'string', description: '命盤 ID' } },
      required: ['chartId'],
    },
  },
  {
    name: 'compute_chart_preview',
    description: '試算命盤（不存 DB），回傳計算後的命盤資料',
    parameters: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['bazi', 'ziwei', 'astrology'] },
        name: { type: 'string' },
        birthDatetime: { type: 'string', description: 'ISO 8601' },
        gender: { type: 'string', enum: ['male', 'female'] },
        latitude: { type: 'number' },
        longitude: { type: 'number' },
      },
      required: ['type', 'name', 'birthDatetime', 'gender'],
    },
  },
  {
    name: 'list_readings',
    description: '列出某命盤的解讀（natal / 流年 / 流月 / 流日 / 問事）',
    parameters: {
      type: 'object',
      properties: {
        chartId: { type: 'string' },
        scope: { type: 'string', enum: ['natal', 'decade', 'yearly', 'monthly', 'daily', 'question'] },
        limit: { type: 'number' },
      },
      required: ['chartId'],
    },
  },
];

export const WRITE_TOOLS: ToolDefinition[] = [
  {
    name: 'add_transaction',
    description: '新增一筆交易記錄（記帳）。會自動更新帳戶餘額。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        accountId: { type: 'string', description: '帳戶 ID（先用 list_accounts 查）' },
        date: { type: 'string', description: '日期 YYYY-MM-DD' },
        amount: { type: 'number', description: '金額（正數）' },
        currency: { type: 'string', enum: ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP'] },
        direction: { type: 'string', enum: ['income', 'expense', 'transfer'] },
        category: {
          type: 'string',
          enum: ['salary', 'food', 'transport', 'housing', 'utilities', 'entertainment', 'health', 'shopping', 'transfer', 'investment', 'tax', 'other'],
        },
        merchant: { type: 'string', description: '商家名稱（選填）' },
        note: { type: 'string', description: '備註（選填）' },
      },
      required: ['accountId', 'date', 'amount', 'currency', 'direction', 'category'],
    },
  },
  {
    name: 'add_journal_entry',
    description: '新增一篇日記',
    parameters: {
      type: 'object',
      properties: {
        date: { type: 'string', description: '日期 YYYY-MM-DD' },
        contentMd: { type: 'string', description: '日記內容（Markdown）' },
        mood: { type: 'number', description: '心情 1-5（選填）' },
        tags: { type: 'array', items: { type: 'string' }, description: '標籤（選填）' },
      },
      required: ['date', 'contentMd'],
    },
  },
  {
    name: 'add_note',
    description: '新增一則筆記',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '標題' },
        contentMd: { type: 'string', description: '內容（Markdown）' },
        tags: { type: 'array', items: { type: 'string' }, description: '標籤（選填）' },
      },
      required: ['title', 'contentMd'],
    },
  },
  {
    name: 'create_account',
    description: '新增一個銀行/金融帳戶。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '帳戶名稱' },
        bank: { type: 'string', description: '銀行名稱（選填）' },
        currency: { type: 'string', enum: ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP'] },
        type: { type: 'string', enum: ['checking', 'savings', 'credit', 'cash', 'investment'] },
        balance: { type: 'number', description: '初始餘額' },
      },
      required: ['name', 'currency', 'type', 'balance'],
    },
  },
  {
    name: 'create_asset',
    description: '新增一項資產（不動產、車輛、貴重物品等）。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '資產名稱' },
        category: { type: 'string', enum: ['real_estate', 'vehicle', 'valuable', 'account', 'investment', 'other'] },
        cost: { type: 'number', description: '取得成本' },
        currentValue: { type: 'number', description: '目前估值' },
        acquiredAt: { type: 'string', description: '取得日期 YYYY-MM-DD（選填）' },
        note: { type: 'string', description: '備註（選填）' },
      },
      required: ['name', 'category', 'cost', 'currentValue'],
    },
  },
  {
    name: 'create_position',
    description: '新增一個投資/期權部位記錄（僅記錄，不會真的下單）。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        symbol: { type: 'string', description: '標的代碼' },
        strategy: {
          type: 'string',
          enum: ['long_call', 'long_put', 'short_call', 'short_put', 'vertical_spread', 'iron_condor', 'straddle', 'strangle', 'butterfly', 'custom'],
        },
        contracts: { type: 'number', description: '合約數' },
        netPremium: { type: 'number', description: '淨權利金（正=收到, 負=付出）' },
        underlyingPriceAtOpen: { type: 'number', description: '建倉時標的價格（選填）' },
        note: { type: 'string', description: '備註（選填）' },
        legs: {
          type: 'array',
          description: '期權腿',
          items: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['buy', 'sell'] },
              optionType: { type: 'string', enum: ['call', 'put'] },
              strike: { type: 'number' },
              expiry: { type: 'string', description: 'YYYY-MM-DD' },
              premium: { type: 'number' },
              quantity: { type: 'number' },
            },
            required: ['action', 'optionType', 'strike', 'expiry', 'premium', 'quantity'],
          },
        },
      },
      required: ['symbol', 'strategy', 'contracts', 'netPremium'],
    },
  },
  {
    name: 'update_asset_value',
    description: '更新某項資產的目前估值。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        assetId: { type: 'string', description: '資產 ID' },
        currentValue: { type: 'number', description: '新的估值' },
      },
      required: ['assetId', 'currentValue'],
    },
  },

  // ──── 以下為 M-Phase 2 補強:任意 CRUD + 批次編輯 ────
  {
    name: 'find_id',
    description:
      '用自然語言(名稱/標題/代號)反查資源的 ID。回傳 [{id, name, ...summary}] 陣列(最多 20 筆)。' +
      '例:「找 World Gym 的 fixed_expense id」、「找 NVDA 的 holding id」。',
    parameters: {
      type: 'object',
      properties: {
        resource: {
          type: 'string',
          enum: [
            'holdings', 'accounts', 'fixed_expenses', 'insurance_policies', 'reminders',
            'journal_entries', 'notes', 'assets', 'transactions', 'positions', 'charts',
          ],
          description: '要查的資源類型',
        },
        search: { type: 'string', description: '搜尋關鍵字(名稱/代號/標題)' },
      },
      required: ['resource', 'search'],
    },
  },
  {
    name: 'update_holding',
    description: '修改一個持倉(股票/ETF/加密幣)的任意欄位。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        holdingId: { type: 'string', description: '持倉 ID(用 find_id 查)' },
        name: { type: 'string' },
        quantity: { type: 'number' },
        costBasis: { type: 'number' },
        currentPrice: { type: 'number' },
        marketValue: { type: 'number' },
        pnl: { type: 'number' },
        pnlPct: { type: 'number' },
        account: { type: 'string' },
        note: { type: 'string' },
        asOfDate: { type: 'string', description: 'YYYY-MM-DD' },
      },
      required: ['holdingId'],
    },
  },
  {
    name: 'update_account',
    description: '修改一個銀行/金融帳戶。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        accountId: { type: 'string' },
        name: { type: 'string' },
        bank: { type: 'string' },
        currency: { type: 'string', enum: ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP', 'CNY'] },
        type: { type: 'string', enum: ['checking', 'savings', 'credit', 'cash', 'investment'] },
        balance: { type: 'number' },
        isArchived: { type: 'boolean' },
      },
      required: ['accountId'],
    },
  },
  {
    name: 'update_fixed_expense',
    description: '修改一筆固定開銷(World Gym, 遠傳, 保險等)。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        expenseId: { type: 'string' },
        name: { type: 'string' },
        amount: { type: 'number' },
        currency: { type: 'string', enum: ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP', 'CNY'] },
        cadence: { type: 'string', enum: ['monthly', 'quarterly', 'yearly', 'once'] },
        category: { type: 'string', enum: ['insurance', 'rent', 'subscription', 'remittance', 'utility', 'other'] },
        dueDay: { type: 'number' },
        nextDueDate: { type: 'string' },
        active: { type: 'boolean' },
        note: { type: 'string' },
      },
      required: ['expenseId'],
    },
  },
  {
    name: 'update_insurance_policy',
    description: '修改壽險保單(年繳保費、下次繳費日、是否啟用)。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        policyId: { type: 'string' },
        company: { type: 'string' },
        policyName: { type: 'string' },
        annualPremium: { type: 'number' },
        nextDueDate: { type: 'string' },
        active: { type: 'boolean' },
        note: { type: 'string' },
      },
      required: ['policyId'],
    },
  },
  {
    name: 'update_reminder',
    description: '修改一筆提醒(標題、到期日、是否完成、是否啟用)。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        reminderId: { type: 'string' },
        title: { type: 'string' },
        type: { type: 'string', enum: ['insurance', 'bill', 'health', 'family', 'work', 'other'] },
        dueDate: { type: 'string' },
        cadence: { type: 'string', enum: ['once', 'daily', 'weekly', 'monthly', 'yearly'] },
        lastDoneDate: { type: 'string' },
        active: { type: 'boolean' },
        note: { type: 'string' },
      },
      required: ['reminderId'],
    },
  },
  {
    name: 'update_journal_entry',
    description: '修改一篇日記(內容、心情、日期、標籤)。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        entryId: { type: 'string' },
        date: { type: 'string' },
        contentMd: { type: 'string' },
        mood: { type: 'number', description: '1-5' },
        weather: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['entryId'],
    },
  },
  {
    name: 'bulk_update_holdings',
    description: '批次修改多個持倉。需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        filter: {
          type: 'object',
          description: '篩選要更新的持倉',
          properties: {
            market: { type: 'string', enum: ['TW', 'US', 'MIXED', 'CRYPTO'] },
            account: { type: 'string' },
            assetClass: { type: 'string' },
            symbolContains: { type: 'string' },
          },
        },
        patch: {
          type: 'object',
          description: '要更新的欄位(只填要改的)',
          properties: {
            account: { type: 'string' },
            note: { type: 'string' },
            asOfDate: { type: 'string' },
            active: { type: 'boolean' },
          },
        },
        dryRun: { type: 'boolean', description: 'true 只回傳將影響幾筆,不真的改。預設 true 安全。' },
      },
      required: ['filter', 'patch'],
    },
  },
  {
    name: 'delete_record',
    description: '刪除一筆資料(保單/開銷/持倉/帳戶/提醒/日記/筆記)。高風險,需要二次確認。',
    parameters: {
      type: 'object',
      properties: {
        resource: {
          type: 'string',
          enum: ['holdings', 'accounts', 'fixed_expenses', 'insurance_policies', 'reminders', 'journal_entries', 'notes', 'assets'],
        },
        recordId: { type: 'string' },
      },
      required: ['resource', 'recordId'],
    },
  },
];

export const ALL_TOOLS: ToolDefinition[] = [...READ_ONLY_TOOLS, ...WRITE_TOOLS];

// 工具安全等級:讀取 / 寫日記/筆記 = auto;金融寫入 / 刪除 / 批次 = confirm
export const TOOL_SAFETY: Record<string, ToolSafety> = {
  get_net_worth: 'auto',
  list_accounts: 'auto',
  list_transactions: 'auto',
  list_positions: 'auto',
  list_risk_alerts: 'auto',
  search_journal: 'auto',
  search_notes: 'auto',
  list_charts: 'auto',
  get_chart: 'auto',
  compute_chart_preview: 'auto',
  list_readings: 'auto',
  add_journal_entry: 'auto',
  add_note: 'auto',
  add_transaction: 'confirm',
  create_account: 'confirm',
  create_asset: 'confirm',
  create_position: 'confirm',
  update_asset_value: 'confirm',
};

// 未知工具預設 confirm(安全側;新工具若忘記列入,使用前會被確認)
export function getToolSafety(name: string): ToolSafety {
  return TOOL_SAFETY[name] ?? 'confirm';
}
