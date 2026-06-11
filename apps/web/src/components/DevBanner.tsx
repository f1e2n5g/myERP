// FE.1 + M4.1: 本地 dev 模式提示 banner
// 顯示當前 devUser、提示裝 ModHeader、可改名 + 語言切換
import { useEffect, useState } from 'react';
import { getDevUser, setDevUser } from '../lib/api';
import { useI18n, type Locale } from '../i18n';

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
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-sm">
      <div className="max-w-6xl mx-auto flex items-center justify-between gap-3 flex-wrap">
        <div>
          <span className="font-semibold">{t('dev.title')}</span>
          <span className="ml-2 text-amber-700">{t('dev.hint')}</span>
        </div>
        <div className="flex items-center gap-2">
          <span>{t('dev.current')}</span>
          {editing ? (
            <>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && save()}
                className="px-2 py-0.5 border border-amber-300 rounded text-sm bg-white"
                style={{ width: 120 }}
              />
              <button
                onClick={save}
                className="px-2 py-0.5 bg-amber-600 text-white rounded text-sm hover:bg-amber-700"
              >
                {t('dev.save')}
              </button>
            </>
          ) : (
            <>
              <code className="bg-amber-100 px-2 py-0.5 rounded font-mono">{user}</code>
              <button
                onClick={() => {
                  setInput(user);
                  setEditing(true);
                }}
                className="px-2 py-0.5 bg-amber-600 text-white rounded text-sm hover:bg-amber-700"
              >
                {t('dev.rename')}
              </button>
            </>
          )}
          <select
            value={locale}
            onChange={(e) => setLocale(e.target.value as Locale)}
            className="px-2 py-0.5 border border-amber-300 rounded text-sm bg-white"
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
