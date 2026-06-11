import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import ChatDrawer from './components/ChatDrawer';
import DevBanner from './components/DevBanner';
import { useT } from './i18n';
import type { DictKey } from './i18n/zh-TW';

const navKeys: Array<{ to: string; labelKey: DictKey; icon: string }> = [
  { to: '/', labelKey: 'nav.dashboard', icon: '📊' },
  { to: '/accounts', labelKey: 'nav.accounts', icon: '🏦' },
  { to: '/transactions', labelKey: 'nav.transactions', icon: '💳' },
  { to: '/assets', labelKey: 'nav.assets', icon: '🏠' },
  { to: '/positions', labelKey: 'nav.positions', icon: '📈' },
  { to: '/risk', labelKey: 'nav.risk', icon: '⚠️' },
  { to: '/journal', labelKey: 'nav.journal', icon: '📔' },
  { to: '/notes', labelKey: 'nav.notes', icon: '📝' },
  { to: '/files', labelKey: 'nav.files', icon: '📁' },
  { to: '/charts', labelKey: 'nav.charts', icon: '🔮' },
  { to: '/plans', labelKey: 'nav.plans', icon: '💎' },
];

export default function App() {
  const t = useT();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <DevBanner />

      <div className="flex flex-1">
        {/* Mobile overlay */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-black/30 z-40 lg:hidden animate-fade-in"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 w-60 bg-white border-r border-slate-200/80 shadow-sidebar
            transform transition-transform duration-300 ease-in-out
            lg:sticky lg:translate-x-0 lg:shadow-none
            ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100">
            <div className="w-8 h-8 rounded-lg bg-brand-600 flex items-center justify-center text-white text-sm font-bold">
              E
            </div>
            <h1 className="text-base font-semibold text-slate-800">{t('app.title')}</h1>
          </div>

          <nav className="p-3 space-y-0.5 overflow-y-auto h-[calc(100vh-65px)]">
            {navKeys.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 ${
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                <span className="text-base">{item.icon}</span>
                <span>{t(item.labelKey)}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        {/* Main content */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile header */}
          <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-slate-200/60 lg:hidden">
            <div className="flex items-center gap-3 px-4 py-3">
              <button
                onClick={() => setSidebarOpen(true)}
                className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
                aria-label="選單"
              >
                <svg className="w-5 h-5 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <h1 className="text-base font-semibold">{t('app.title')}</h1>
            </div>
          </header>

          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 lg:py-8 animate-fade-in">
            <Outlet />
          </main>

          <footer className="text-center text-xs text-slate-400 py-4 border-t border-slate-100">
            {t('footer.tagline')}
          </footer>
        </div>
      </div>

      <ChatDrawer />
    </div>
  );
}
