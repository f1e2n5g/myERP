import { NavLink, Outlet } from 'react-router-dom';
import ChatDrawer from './components/ChatDrawer';
import DevBanner from './components/DevBanner';
import { useT } from './i18n';
import type { DictKey } from './i18n/zh-TW';

const navKeys: Array<{ to: string; labelKey: DictKey }> = [
  { to: '/', labelKey: 'nav.dashboard' },
  { to: '/accounts', labelKey: 'nav.accounts' },
  { to: '/transactions', labelKey: 'nav.transactions' },
  { to: '/assets', labelKey: 'nav.assets' },
  { to: '/positions', labelKey: 'nav.positions' },
  { to: '/risk', labelKey: 'nav.risk' },
  { to: '/journal', labelKey: 'nav.journal' },
  { to: '/notes', labelKey: 'nav.notes' },
  { to: '/files', labelKey: 'nav.files' },
  { to: '/charts', labelKey: 'nav.charts' },
  { to: '/plans', labelKey: 'nav.plans' },
];

export default function App() {
  const t = useT();
  return (
    <div className="min-h-screen flex flex-col">
      <DevBanner />
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <h1 className="text-xl font-semibold">{t('app.title')}</h1>
          <nav className="flex gap-1 flex-wrap">
            {navKeys.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-md text-sm ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`
                }
              >
                {t(item.labelKey)}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8">
        <Outlet />
      </main>
      <footer className="text-center text-xs text-slate-400 py-4">
        {t('footer.tagline')}
      </footer>
      <ChatDrawer />
    </div>
  );
}
