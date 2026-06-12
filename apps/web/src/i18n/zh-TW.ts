// M4.1: 繁體中文字典
// 涵蓋 App.tsx + DevBanner + Plans + Dashboard 關鍵字串
export const zhTW = {
  // App / Nav
  'app.title': '個人 ERP',
  'nav.dashboard': '總覽',
  'nav.accounts': '帳戶',
  'nav.transactions': '交易',
  'nav.assets': '資產',
  'nav.positions': '部位',
  'nav.risk': '風控',
  'nav.journal': '日記',
  'nav.notes': '筆記',
  'nav.files': '檔案',
  'nav.charts': '命理',
  'nav.cultivation': '修煉',
  'nav.relationship': '關係',
  'nav.partner': '壯壯',
  'nav.decisions': '決策',
  'nav.plans': '方案',
  'footer.tagline': '單人系統 · 資料僅存於你的 Cloudflare D1',

  // DevBanner
  'dev.title': '本地 dev 模式',
  'dev.hint': '後端用 X-Dev-User header 識別身分;若 API 一直 401,請裝 ModHeader 帶同樣 header。',
  'dev.current': '目前 dev user:',
  'dev.rename': '改名',
  'dev.save': '儲存',

  // Plans
  'plans.title': '方案',
  'plans.current': '目前方案',
  'plans.currentBadge': '目前',
  'plans.usageTitle': '本月用量',
  'plans.feature.rate': 'Rate limit: {n} req/min',
  'plans.upgrade': '升級到 {plan}',
  'plans.upgrading': '處理中…',
  'plans.downgrade': '切換到 Free',
  'plans.confirmDowngrade': '降級到 Free 方案?',
  'plans.mockNote': '本機 dev 模式:沒設 STRIPE_SECRET_KEY 時,點「升級」會直接套用方案(模擬)。',
  'plans.usage.aiCall': 'AI 助理',
  'plans.usage.cronRun': 'Cron 風控',
  'plans.usage.quoteApi': '報價 API',
  'plans.usage.ragQuery': '語意搜尋',
  'plans.usage.remaining': '剩 {n}',

  // Common
  'common.loading': '載入中…',
  'common.cancel': '取消',
  'common.confirm': '確認',
  'common.error': '錯誤',
  'common.retry': '重試',
  'common.language': 'Language',
  'common.language.zh': '繁體中文',
  'common.language.en': 'English',
};

export type DictKey = keyof typeof zhTW;
