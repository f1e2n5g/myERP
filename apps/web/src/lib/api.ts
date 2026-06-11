// FE.1: 自動注入 dev user header
// 從 localStorage 讀 devUser,fetch 時自動帶 X-Dev-User
// 沒設時送 'anonymous',讓使用者至少能看出哪些請求因 401 失敗
const DEV_USER_KEY = 'erp.devUser';

export function getDevUser(): string {
  if (typeof window === 'undefined') return 'anonymous';
  return window.localStorage.getItem(DEV_USER_KEY) ?? 'anonymous';
}

export function setDevUser(name: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(DEV_USER_KEY, name);
  // 觸發自訂事件讓 DevBanner 同步顯示
  window.dispatchEvent(new CustomEvent('erp:devuser-changed', { detail: name }));
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const devUser = getDevUser();
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Dev-User': devUser,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let body = '';
    try {
      body = await res.text();
    } catch {
      // 忽略
    }
    throw new Error(`API ${path} failed: ${res.status} ${body}`);
  }
  return (await res.json()) as T;
}
