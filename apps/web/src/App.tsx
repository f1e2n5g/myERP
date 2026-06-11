import { NavLink, Outlet } from 'react-router-dom';
import ChatDrawer from './components/ChatDrawer';
import DevBanner from './components/DevBanner';

const navItems = [
  { to: '/', label: '總覽' },
  { to: '/accounts', label: '帳戶' },
  { to: '/transactions', label: '交易' },
  { to: '/assets', label: '資產' },
  { to: '/positions', label: '部位' },
  { to: '/risk', label: '風控' },
  { to: '/journal', label: '日記' },
  { to: '/notes', label: '筆記' },
  { to: '/files', label: '檔案' },
  { to: '/charts', label: '命理' },
  { to: '/plans', label: '方案' },
];

export default function App() {
  return (
    <div className="min-h-screen flex flex-col">
      <DevBanner />
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <h1 className="text-xl font-semibold">個人 ERP</h1>
          <nav className="flex gap-1 flex-wrap">
            {navItems.map((item) => (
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
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8">
        <Outlet />
      </main>
      <footer className="text-center text-xs text-slate-400 py-4">
        v0.2.0 · 單人系統 · 資料僅存於你的 Cloudflare D1
      </footer>
      <ChatDrawer />
    </div>
  );
}
