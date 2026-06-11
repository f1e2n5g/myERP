/** @type {import('tailwindcss').Config} */
// ── 黑曜石天文台 (Obsidian Observatory) 設計系統 ──
// 深空墨黑 × 香檳金 × 翡翠/朱砂損益色。
// 重要：本檔對整個調色盤做「語意反轉」——
//   *-50/100  = 深色帶色調的底面（原本是淺色 tint）
//   *-200/300 = 深色邊框
//   *-600~900 = 在深底上可讀的亮色文字（原本是深色文字）
//   white     = 抬升面板色（非純白）
// 既有頁面的 class（如 text-slate-800 / bg-amber-50）因此自動適配深色主題，無須逐頁修改。
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // 抬升面板（卡片底）
        white: '#10131B',
        // 主結構色：墨黑 → 月光白
        slate: {
          50: '#141823',
          100: '#1A1F2C',
          200: '#252B3B',
          300: '#323950',
          400: '#7C8499',
          500: '#9AA1B4',
          600: '#B8BECE',
          700: '#D2D7E2',
          800: '#E8EBF2',
          900: '#F4F6FA',
        },
        // 品牌色：香檳金
        brand: {
          50: '#1D1A10',
          100: '#2A2414',
          200: '#4A3D1E',
          300: '#6E5A28',
          400: '#A8862F',
          500: '#C9A227',
          600: '#D4AF37',
          700: '#E3C25C',
          800: '#EDD58A',
          900: '#F6E7B8',
        },
        // 古銅（與 brand 搭配做漸層）
        indigo: {
          50: '#1B1712',
          100: '#251E16',
          200: '#3D311F',
          300: '#5A4528',
          400: '#8C6B33',
          500: '#B08A3E',
          600: '#C09A4A',
          700: '#D3B26C',
          800: '#E2C994',
          900: '#F0DFBE',
        },
        // 警示：暗琥珀
        amber: {
          50: '#221B10',
          100: '#2E2414',
          200: '#4A3A1C',
          300: '#6E5526',
          400: '#C28E2E',
          500: '#DBA32F',
          600: '#E7B64D',
          700: '#F0C86E',
          800: '#F6D78F',
          900: '#FBE5B2',
        },
        orange: {
          50: '#231A10',
          100: '#2F2214',
          200: '#4C351C',
          300: '#704D26',
          400: '#C57F2E',
          500: '#DE9433',
          600: '#E8A852',
          700: '#F1BD74',
          800: '#F7D096',
          900: '#FBE2BB',
        },
        // 損失/危險：朱砂
        red: {
          50: '#241316',
          100: '#31191D',
          200: '#4C2329',
          300: '#6B2F36',
          400: '#C24F58',
          500: '#D95F66',
          600: '#E57A7E',
          700: '#EE9698',
          800: '#F5B3B3',
          900: '#FAD0CF',
        },
        rose: {
          50: '#241318',
          100: '#311920',
          200: '#4C232E',
          300: '#6B2F3F',
          400: '#C24F6B',
          500: '#D95F7C',
          600: '#E57A93',
          700: '#EE96AA',
          800: '#F5B3C2',
          900: '#FAD0D9',
        },
        // 收益/安全：翡翠
        emerald: {
          50: '#10201A',
          100: '#152A21',
          200: '#1F4032',
          300: '#2A5944',
          400: '#34A47B',
          500: '#3DBA8B',
          600: '#5BCB9E',
          700: '#7FDAB4',
          800: '#A5E7CA',
          900: '#CCF2E0',
        },
        green: {
          50: '#112016',
          100: '#162A1D',
          200: '#20402C',
          300: '#2B593C',
          400: '#36A465',
          500: '#3FBA74',
          600: '#5DCB8C',
          700: '#81DAA7',
          800: '#A7E7C3',
          900: '#CDF2DD',
        },
        // 資訊：暗夜藍
        blue: {
          50: '#131A26',
          100: '#18222F',
          200: '#243447',
          300: '#324863',
          400: '#5B8AC2',
          500: '#6F9DD4',
          600: '#8AB1E0',
          700: '#A6C5EA',
          800: '#C2D8F2',
          900: '#DDEAF9',
        },
        sky: {
          50: '#121B24',
          100: '#17242F',
          200: '#223747',
          300: '#2F4D63',
          400: '#5494C2',
          500: '#68A8D4',
          600: '#84BBE0',
          700: '#A1CDEA',
          800: '#BFDEF2',
          900: '#DCEEF9',
        },
        // 神祕：暗紫（命理模組）
        purple: {
          50: '#1B1424',
          100: '#241A31',
          200: '#37274C',
          300: '#4D366B',
          400: '#8A5FC2',
          500: '#9D73D9',
          600: '#B18BE5',
          700: '#C4A6EE',
          800: '#D7C2F5',
          900: '#E9DCFA',
        },
        violet: {
          50: '#181424',
          100: '#201A31',
          200: '#30274C',
          300: '#43366B',
          400: '#7A5FC2',
          500: '#8E73D9',
          600: '#A48BE5',
          700: '#BAA6EE',
          800: '#D0C2F5',
          900: '#E5DCFA',
        },
      },
      fontFamily: {
        display: ['"Cormorant Garamond"', '"Noto Serif TC"', 'Georgia', 'serif'],
        sans: ['"Space Grotesk"', '"Noto Sans TC"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 0 0 rgba(212, 175, 55, 0.04) inset, 0 4px 24px -8px rgba(0, 0, 0, 0.5)',
        'card-hover':
          '0 1px 0 0 rgba(212, 175, 55, 0.10) inset, 0 8px 32px -8px rgba(0, 0, 0, 0.65), 0 0 24px -12px rgba(212, 175, 55, 0.25)',
        sidebar: '4px 0 24px -8px rgba(0, 0, 0, 0.6)',
        'glow-gold': '0 0 20px -4px rgba(212, 175, 55, 0.35)',
      },
      animation: {
        'fade-in': 'fadeIn 0.25s ease-out',
        'slide-in': 'slideIn 0.25s ease-out',
        'slide-up': 'slideUp 0.25s ease-out',
        twinkle: 'twinkle 4s ease-in-out infinite',
        shimmer: 'shimmer 2.5s linear infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideIn: {
          '0%': { opacity: '0', transform: 'translateX(-8px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        twinkle: {
          '0%, 100%': { opacity: '0.3' },
          '50%': { opacity: '1' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
    },
  },
  plugins: [],
};
