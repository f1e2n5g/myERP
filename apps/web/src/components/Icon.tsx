// 細線 SVG 圖示集 — 1.5px stroke、currentColor，取代表情符號的設計語言
// 用法: <Icon name="bank" className="w-4 h-4" />

const PATHS: Record<string, JSX.Element> = {
  // 儀表板：羅盤星
  dashboard: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2" />
      <path d="M14.5 9.5 12 12l-3.5 3.5L11 12z" fill="currentColor" stroke="none" />
    </>
  ),
  // 帳戶：銀行柱廊
  bank: (
    <>
      <path d="M3 9.5 12 4l9 5.5" />
      <path d="M5 10v7M9.5 10v7M14.5 10v7M19 10v7" />
      <path d="M3 20h18" />
    </>
  ),
  // 交易：雙向流
  exchange: (
    <>
      <path d="M4 7h13l-3-3" />
      <path d="M20 17H7l3 3" />
    </>
  ),
  // 資產：宅邸
  home: (
    <>
      <path d="M4 11 12 4l8 7" />
      <path d="M6 10v10h12V10" />
      <path d="M10 20v-5h4v5" />
    </>
  ),
  // 部位：趨勢
  trending: (
    <>
      <path d="M3 17 9 11l4 4 7-7" />
      <path d="M16 8h4v4" />
    </>
  ),
  // 風控：盾
  shield: (
    <>
      <path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z" />
      <path d="M12 8v4M12 15.5v.5" />
    </>
  ),
  // 日記：書
  book: (
    <>
      <path d="M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2z" />
      <path d="M5 17a2 2 0 0 1 2-2h11" />
      <path d="M9 8h6" />
    </>
  ),
  // 筆記：羽筆
  pen: (
    <>
      <path d="m16 4 4 4L8 20l-5 1 1-5z" />
      <path d="m14 6 4 4" />
    </>
  ),
  // 檔案：資料夾
  folder: (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </>
  ),
  // 命理：八芒星
  star: (
    <>
      <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
  // 方案：寶石
  gem: (
    <>
      <path d="M7 4h10l4 5-9 11L3 9z" />
      <path d="M3 9h18M7 4l5 5 5-5M12 9l0 11" />
    </>
  ),
  // 錢包（總淨值）
  wallet: (
    <>
      <path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path d="M16 12h4v3h-4a1.5 1.5 0 0 1 0-3z" />
    </>
  ),
  // 鈴鐺（告警）
  bell: (
    <>
      <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </>
  ),
  // 卡片（交易計數）
  card: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18" />
    </>
  ),
  // 對話
  chat: (
    <>
      <path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z" />
      <path d="M9 11h6M9 14h3" />
    </>
  ),
  // 關係：心
  heart: (
    <>
      <path d="M12 20s-7-4.5-9.2-8.5C1.3 8.5 2.8 5.5 6 5.5c2 0 3.2 1.3 4 2.5.8-1.2 2-2.5 4-2.5 3.2 0 4.7 3 3.2 6C19 15.5 12 20 12 20z" />
    </>
  ),
  // 修煉：火焰
  flame: (
    <>
      <path d="M12 3c1 3-2 4-2 7a2 2 0 0 0 4 0c0-1 0-1.5-.3-2.2C16 10 17 12.5 17 15a5 5 0 0 1-10 0c0-4 3-6 5-12z" />
    </>
  ),
  // 水量：水滴
  drop: (
    <>
      <path d="M12 3.5c3.5 4 6 7 6 10a6 6 0 0 1-12 0c0-3 2.5-6 6-10z" />
    </>
  ),
  // 健身：啞鈴
  dumbbell: (
    <>
      <path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12" />
    </>
  ),
  // 目標：靶心
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.8" fill="currentColor" stroke="none" />
    </>
  ),
  // 鎖（壯壯隱私）
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      <path d="M12 15v2" />
    </>
  ),
  // 決策：天秤
  scale: (
    <>
      <path d="M12 4v16M7 20h10M5 8h14M5 8l-2.5 5a3 3 0 0 0 5 0z" />
      <path d="M19 8l-2.5 5a3 3 0 0 0 5 0z" />
      <path d="M5 8l7-2 7 2" />
    </>
  ),
  // 月曆
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="16" rx="2" />
      <path d="M4 9h16M8 3v4M16 3v4" />
    </>
  ),
  // 勾選
  check: (
    <>
      <path d="M4 12.5 9 17l11-11" />
    </>
  ),
  // 補劑：膠囊
  pill: (
    <>
      <rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(45 12 12)" />
      <path d="M9 9l6 6" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export default function Icon({
  name,
  className = 'w-4 h-4',
}: {
  name: string;
  className?: string;
}) {
  const path = PATHS[name];
  if (!path) return null;
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {path}
    </svg>
  );
}
