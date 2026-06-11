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
    <div className="min-h-screen flex flex-col bg-slate-50/50">
      <DevBanner />

      <div className="flex flex-1">
        {/* Mobile overlay */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 lg:hidden animate-fade-in"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 w-64 bg-white/90 backdrop-blur-md border-r border-slate-200/50 shadow-sidebar
            transform transition-transform duration-300 ease-in-out
            lg:sticky lg:translate-x-0 lg:shadow-none lg:bg-white/60
            ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          {/* Sidebar Header */}
          <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-100/80">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-brand-600 to-indigo-600 flex items-center justify-center text-white text-base font-bold shadow-lg shadow-brand-500/20 transform hover:rotate-6 transition-transform duration-200">
              E
            </div>
            <div>
              <h1 className="text-sm font-bold bg-gradient-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent">
                {t('app.title')}
              </h1>
              <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Personal ERP</span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="p-4 space-y-1 overflow-y-auto h-[calc(100vh-77px)]">
            {navKeys.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:translate-x-1 ${
                    isActive
                      ? 'nav-item-active text-brand-700'
                      : 'text-slate-600 hover:bg-slate-100/60 hover:text-slate-900'
                  }`
                }
              >
                <span className="text-base transform group-hover:scale-110 transition-transform duration-200">{item.icon}</span>
                <span className="tracking-wide">{t(item.labelKey)}</span>
              </NavLink>
            ))}
          </nav>
        </aside>

        {/* Main content */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile header */}
          <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-slate-200/50 lg:hidden">
            <div className="flex items-center justify-between px-4 py-3">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="p-2 rounded-xl bg-slate-50 border border-slate-200/40 hover:bg-slate-100 transition-colors"
                  aria-label="選單"
                >
                  <svg className="w-5 h-5 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                </button>
                <h1 className="text-base font-bold bg-gradient-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent">
                  {t('app.title')}
                </h1>
              </div>
            </div>
          </header>

          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 lg:py-8 animate-fade-in">
            <Outlet />
          </main>

          <footer className="text-center text-xs text-slate-400/80 py-6 border-t border-slate-100/50 mt-10">
            {t('footer.tagline')}
          </footer>
        </div>
      </div>

      <ChatDrawer />
    </div>
  );
}
