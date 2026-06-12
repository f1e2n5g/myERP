import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import ChatDrawer from './components/ChatDrawer';
import DevBanner from './components/DevBanner';
import Icon from './components/Icon';
import { useT } from './i18n';
import type { DictKey } from './i18n/zh-TW';

const navKeys: Array<{ to: string; labelKey: DictKey; icon: string }> = [
  { to: '/', labelKey: 'nav.dashboard', icon: 'dashboard' },
  { to: '/accounts', labelKey: 'nav.accounts', icon: 'bank' },
  { to: '/transactions', labelKey: 'nav.transactions', icon: 'exchange' },
  { to: '/assets', labelKey: 'nav.assets', icon: 'home' },
  { to: '/positions', labelKey: 'nav.positions', icon: 'trending' },
  { to: '/risk', labelKey: 'nav.risk', icon: 'shield' },
  { to: '/partner', labelKey: 'nav.partner', icon: 'lock' },
  { to: '/cultivation', labelKey: 'nav.cultivation', icon: 'flame' },
  { to: '/relationship', labelKey: 'nav.relationship', icon: 'heart' },
  { to: '/charts', labelKey: 'nav.charts', icon: 'star' },
  { to: '/decisions', labelKey: 'nav.decisions', icon: 'scale' },
  { to: '/journal', labelKey: 'nav.journal', icon: 'book' },
  { to: '/notes', labelKey: 'nav.notes', icon: 'pen' },
  { to: '/files', labelKey: 'nav.files', icon: 'folder' },
  { to: '/plans', labelKey: 'nav.plans', icon: 'gem' },
  { to: '/insurance', labelKey: 'nav.insurance', icon: 'shield' },
  { to: '/fixed-expenses', labelKey: 'nav.fixedExpenses', icon: 'exchange' },
  { to: '/holdings', labelKey: 'nav.holdings', icon: 'trending' },
  { to: '/reminders', labelKey: 'nav.reminders', icon: 'bell' },
  { to: '/bank-accounts', labelKey: 'nav.bank', icon: 'bank' },
];

// 品牌印記：八芒星羅盤
function Sigil({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="18" cy="18" r="16" stroke="url(#sigilGold)" strokeWidth="1" opacity="0.5" />
      <path
        d="M18 4v28M4 18h28M8.1 8.1l19.8 19.8M27.9 8.1 8.1 27.9"
        stroke="url(#sigilGold)"
        strokeWidth="0.75"
        opacity="0.55"
      />
      <circle cx="18" cy="18" r="5.5" fill="#0A0C12" stroke="url(#sigilGold)" strokeWidth="1.25" />
      <circle cx="18" cy="18" r="1.8" fill="#D4AF37" />
      <defs>
        <linearGradient id="sigilGold" x1="0" y1="0" x2="36" y2="36">
          <stop offset="0%" stopColor="#F6E7B8" />
          <stop offset="50%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#A8862F" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function App() {
  const t = useT();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // 切換 dev user 後,整個 SPA 重新 mount 觸發所有 page 重新 fetch
  // (比每個 page 各自訂閱更可靠;同一個 SPA,worker 都在原地)
  useEffect(() => {
    const handler = () => setReloadKey((k) => k + 1);
    window.addEventListener('erp:devuser-changed', handler);
    return () => window.removeEventListener('erp:devuser-changed', handler);
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <DevBanner />

      <div className="flex flex-1">
        {/* Mobile overlay */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-40 lg:hidden animate-fade-in"
            style={{ background: 'rgba(4, 5, 9, 0.7)', backdropFilter: 'blur(4px)' }}
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar — 天文台檯面 */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 w-64 shadow-sidebar
            transform transition-transform duration-300 ease-in-out
            lg:sticky lg:top-0 lg:h-screen lg:translate-x-0
            ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
          style={{
            background: 'linear-gradient(180deg, #0D1018 0%, #0A0C12 100%)',
            borderRight: '1px solid rgba(212, 175, 55, 0.08)',
          }}
        >
          {/* 印記 + 名稱 */}
          <div className="flex items-center gap-3 px-5 py-5">
            <Sigil />
            <div>
              <h1 className="font-display text-lg font-semibold text-gold leading-tight">
                {t('app.title')}
              </h1>
              <span className="text-[9px] font-semibold tracking-[0.3em] text-slate-400 uppercase">
                Obsidian&nbsp;ERP
              </span>
            </div>
          </div>

          <div className="hairline-gold mx-5 mb-3" />

          {/* Navigation */}
          <nav className="px-3 space-y-0.5 overflow-y-auto" style={{ height: 'calc(100% - 140px)' }}>
            {navKeys.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] tracking-wide transition-all duration-200 ${
                    isActive
                      ? 'nav-item-active'
                      : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                  }`
                }
              >
                <Icon name={item.icon} className="w-[17px] h-[17px] shrink-0" />
                <span>{t(item.labelKey)}</span>
              </NavLink>
            ))}
          </nav>

          {/* 底部刻度 */}
          <div className="absolute bottom-0 inset-x-0 px-5 py-4">
            <div className="hairline-gold mb-3" />
            <p className="text-[9px] tracking-[0.25em] text-slate-400/70 uppercase text-center font-mono">
              ◆ Est. MMXXVI ◆
            </p>
          </div>
        </aside>

        {/* Main content */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile header */}
          <header
            className="sticky top-0 z-30 lg:hidden"
            style={{
              background: 'rgba(10, 12, 18, 0.85)',
              backdropFilter: 'blur(12px)',
              borderBottom: '1px solid rgba(212, 175, 55, 0.08)',
            }}
          >
            <div className="flex items-center justify-between px-4 py-3">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="p-2 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors"
                  aria-label="選單"
                >
                  <svg className="w-5 h-5 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                </button>
                <h1 className="font-display text-base font-semibold text-gold">{t('app.title')}</h1>
              </div>
            </div>
          </header>

          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 lg:py-8 animate-fade-in">
            <Outlet key={reloadKey} />
          </main>

          <footer className="text-center py-6 mt-10">
            <div className="hairline-gold max-w-xs mx-auto mb-4" />
            <p className="text-[10px] tracking-[0.2em] text-slate-400/80 uppercase">
              {t('footer.tagline')}
            </p>
          </footer>
        </div>
      </div>

      <ChatDrawer />
    </div>
  );
}
