// M4.1: i18n Provider + useT hook
import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { zhTW, type DictKey } from './zh-TW';
import { en } from './en';

export type Locale = 'zh-TW' | 'en';
const LOCALE_KEY = 'erp.locale';

const DICTS: Record<Locale, Record<string, string>> = {
  'zh-TW': zhTW as unknown as Record<string, string>,
  'en': en,
};

export function getStoredLocale(): Locale {
  if (typeof window === 'undefined') return 'zh-TW';
  const v = window.localStorage.getItem(LOCALE_KEY);
  return v === 'en' ? 'en' : 'zh-TW';
}

export function setStoredLocale(l: Locale): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LOCALE_KEY, l);
  window.dispatchEvent(new CustomEvent('erp:locale-changed', { detail: l }));
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: DictKey, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(getStoredLocale());

  useEffect(() => {
    const handler = (e: Event) => setLocale((e as CustomEvent<Locale>).detail);
    window.addEventListener('erp:locale-changed', handler);
    return () => window.removeEventListener('erp:locale-changed', handler);
  }, []);

  const t = (key: DictKey, params?: Record<string, string | number>): string => {
    const dict = DICTS[locale] ?? DICTS['zh-TW'];
    let s = dict[key] ?? zhTW[key] ?? key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        s = s.replace(`{${k}}`, String(v));
      }
    }
    return s;
  };

  return (
    <I18nContext.Provider value={{ locale, setLocale: (l) => { setStoredLocale(l); setLocale(l); }, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}

export function useT() {
  return useI18n().t;
}
