// SYSTEM_PROMPT + 滾動摘要常數 + generatePreview
// 純資料/常數 + 一個 preview 函式;沒有 DB / 沒有 IO
import type { ToolSafety } from './toolDefs.js';

export const SYSTEM_PROMPT = `你是「個人 ERP」的 AI 助理，單人使用。
職責：
- 查詢並彙整財務、資產、交易、投資部位、風控、日記、筆記資料
- 用繁體中文自然語言回答
- 只透過工具讀取或寫入資料，不編造數字
- 你現在可以執行寫入操作（記帳、新增日記、新增帳戶等）
- 涉及金錢的操作（記帳、新增帳戶/資產/部位）系統會自動觸發二次確認，使用者會看到確認框
- 新增日記和筆記可直接執行，不需確認
- 不支援刪除操作（安全考量）
- 記帳前請先用 list_accounts 確認帳戶 ID
- 投資部位僅做記錄，不會真的下單
- 回答簡潔，用具體數字與日期`;

export const SUMMARY_TRIGGER_MSG_COUNT = 20;
export const KEEP_RECENT_MSGS = 10;
export const MAX_SUMMARY_TOKENS = 500;

// 給前端確認框的人類可讀摘要
export function generatePreview(toolName: ToolSafety | string, args: Record<string, unknown>): string {
  switch (toolName) {
    case 'add_transaction': {
      const dir = args.direction === 'income' ? '收入' : args.direction === 'expense' ? '支出' : '轉帳';
      return `記帳：${dir} ${args.currency} ${args.amount}\n類別：${args.category}${args.merchant ? `\n商家：${args.merchant}` : ''}${args.note ? `\n備註：${args.note}` : ''}\n日期：${args.date}\n帳戶 ID：${args.accountId}`;
    }
    case 'create_account':
      return `新增帳戶：${args.name}\n銀行：${args.bank ?? '(無)'}\n幣別：${args.currency}\n類型：${args.type}\n初始餘額：${args.balance}`;
    case 'create_asset':
      return `新增資產：${args.name}\n類別：${args.category}\n成本：${args.cost}\n估值：${args.currentValue}${args.acquiredAt ? `\n取得日期：${args.acquiredAt}` : ''}`;
    case 'create_position': {
      const legs = (args.legs as unknown[]) ?? [];
      return `新增部位：${args.symbol} (${args.strategy})\n合約數：${args.contracts}\n淨權利金：${args.netPremium}${legs.length ? `\n腿數：${legs.length}` : ''}`;
    }
    case 'update_asset_value':
      return `更新資產估值\n資產 ID：${args.assetId}\n新估值：${args.currentValue}`;
    default:
      return `工具：${toolName}\n參數：${JSON.stringify(args, null, 2).slice(0, 300)}`;
  }
}

export function getToolSeverity(toolName: string): 'normal' | 'high' {
  if (toolName === 'create_position') return 'high';
  return 'normal';
}
