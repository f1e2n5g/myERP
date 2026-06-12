import { useEffect, useState } from 'react';
import { getDevUser, setDevUser } from '../lib/api';
import { useI18n, type Locale } from '../i18n';

// 唯一持有真實日記資料的 dev user(由 api/src/sync.ts:runScheduledSync 的 DIARY_OWNER_USER_ID 對應)
const DIARY_OWNER = 'f1e2n5g';

export default function DevBanner() {
  const [user, setUser] = useState(getDevUser());
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState(user);
  const { t, locale, setLocale } = useI18n();

  useEffect(() => {
    const handler = (e: Event) => setUser((e as CustomEvent<string>).detail);
    window.addEventListener('erp:devuser-changed', handler);
    return () => window.removeEventListener('erp:devuser-changed', handler);
  }, []);

  const save = () => {
    const v = input.trim();
    if (v) {
      setDevUser(v);
      setEditing(false);
    }
  };

  return (
    <div className="bg-gradient-to-r from-amber-50 to-orange-50 border-b border-amber-200/60 text-amber-800 px-4 py-2 text-sm">
      <div className="max-w-6xl mx-auto flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="w-5 h-5 rounded bg-amber-200 flex items-center justify-center text-xs">⚡</span>
          <span className="font-semibold">{t('dev.title')}</span>
          <span className="text-amber-600 hidden sm:inline">{t('dev.hint')}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-amber-600">{t('dev.current')}</span>
          {editing ? (
            <div className="flex items-center gap-1.5">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && save()}
                className="px-2 py-1 border border-amber-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                style={{ width: 120 }}
              />
              <button
                onClick={save}
                className="px-2.5 py-1 bg-amber-600 text-white rounded-lg text-sm hover:bg-amber-700 transition-colors"
              >
                {t('dev.save')}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <code className="bg-amber-100/80 px-2 py-0.5 rounded-lg font-mono text-xs">{user}</code>
              {user !== DIARY_OWNER && (
                <button
                  onClick={() => { setDevUser(DIARY_OWNER); setUser(DIARY_OWNER); }}
                  className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-sm hover:bg-emerald-700 transition-colors"
                  title="切換到 f1e2n5g(同步外部日記的 owner,才有資料)"
                >
                  ← {DIARY_OWNER}
                </button>
              )}
              <button
                onClick={() => {
                  setInput(user);
                  setEditing(true);
                }}
                className="px-2.5 py-1 bg-amber-600 text-white rounded-lg text-sm hover:bg-amber-700 transition-colors"
              >
                {t('dev.rename')}
              </button>
            </div>
          )}
          <select
            value={locale}
            onChange={(e) => setLocale(e.target.value as Locale)}
            className="px-2 py-1 border border-amber-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400/40"
            title={t('common.language')}
          >
            <option value="zh-TW">繁中</option>
            <option value="en">EN</option>
          </select>
        </div>
      </div>
    </div>
  );
}
