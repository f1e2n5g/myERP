// M4.1: English dictionary
import type { DictKey } from './zh-TW';

export const en: Record<DictKey, string> = {
  // App / Nav
  'app.title': 'Personal ERP',
  'nav.dashboard': 'Dashboard',
  'nav.accounts': 'Accounts',
  'nav.transactions': 'Transactions',
  'nav.assets': 'Assets',
  'nav.positions': 'Positions',
  'nav.risk': 'Risk',
  'nav.journal': 'Journal',
  'nav.notes': 'Notes',
  'nav.files': 'Files',
  'nav.charts': 'Charts',
  'nav.cultivation': 'Cultivation',
  'nav.relationship': 'Bond',
  'nav.partner': 'Zhuang',
  'nav.decisions': 'Decisions',
  'nav.plans': 'Plans',
  'footer.tagline': 'Single-tenant system · Data lives in your Cloudflare D1',

  // DevBanner
  'dev.title': 'Local dev mode',
  'dev.hint': 'Backend uses X-Dev-User header to identify. If API returns 401, install ModHeader with the same header.',
  'dev.current': 'Current dev user:',
  'dev.rename': 'Rename',
  'dev.save': 'Save',

  // Plans
  'plans.title': 'Plans',
  'plans.current': 'Current plan',
  'plans.currentBadge': 'Current',
  'plans.usageTitle': 'This month',
  'plans.feature.rate': 'Rate limit: {n} req/min',
  'plans.upgrade': 'Upgrade to {plan}',
  'plans.upgrading': 'Processing…',
  'plans.downgrade': 'Switch to Free',
  'plans.confirmDowngrade': 'Downgrade to Free plan?',
  'plans.mockNote': 'Local dev mode: without STRIPE_SECRET_KEY, Upgrade applies directly (mock).',
  'plans.usage.aiCall': 'AI assistant',
  'plans.usage.cronRun': 'Cron risk',
  'plans.usage.quoteApi': 'Quote API',
  'plans.usage.ragQuery': 'Semantic search',
  'plans.usage.remaining': '{n} left',

  // Common
  'common.loading': 'Loading…',
  'common.cancel': 'Cancel',
  'common.confirm': 'Confirm',
  'common.error': 'Error',
  'common.retry': 'Retry',
  'common.language': 'Language',
  'common.language.zh': '繁體中文',
  'common.language.en': 'English',
};
