/// <reference path="./lunar-javascript.d.ts" />
// 八字(四柱命理)計算
// 用 lunar-javascript 計算年/月/日/時四柱
// 同時回傳天干、地支、藏干、十神、五行、納音、神煞等結構化資料
// 給 AI 助理層做解讀,或前端顯示

import { Solar, Lunar } from 'lunar-javascript';

export interface BaziInput {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  /** 性別(部分排盤用於大運順逆) */
  gender: 'male' | 'female';
}

type WuXing = '金' | '木' | '水' | '火' | '土';
type Stem = '甲' | '乙' | '丙' | '丁' | '戊' | '己' | '庚' | '辛' | '壬' | '癸';
type Branch = '子' | '丑' | '寅' | '卯' | '辰' | '巳' | '午' | '未' | '申' | '酉' | '戌' | '亥';

export interface BaziPillar {
  /** 天干(如 甲) */
  stem: string;
  /** 地支(如 子) */
  branch: string;
  /** 該柱天干五行 */
  stemElement: WuXing | '';
  /** 該柱地支五行 */
  branchElement: WuXing | '';
  /** 地支藏干(主要/中氣/餘氣) */
  hiddenStems: string[];
  /** 該柱納音(如 "海中金") */
  nayin: string;
  /** 該柱天干對日主的十神 */
  shishenGan: string;
  /** 該柱地支本氣對日主的十神 */
  shishenZhi: string;
}

export interface BaziLuckCycle {
  startAge: number;
  startYear: number;
  isForward: boolean;
  decades: Array<{
    startAge: number;
    endAge: number;
    startYear: number;
    endYear: number;
    ganZhi: string;
  }>;
}

export interface BaziChart {
  input: BaziInput;
  pillars: {
    year: BaziPillar;
    month: BaziPillar;
    day: BaziPillar;
    hour: BaziPillar;
  };
  dayMaster: string;
  dayMasterElement: WuXing | '';
  dayMasterYinYang: '陰' | '陽';
  baziString: string;
  nayin: string;
  wuXing: Record<WuXing, number>;
  wuXingMissing: WuXing[];
  lunar: {
    yearInChinese: string;
    monthInChinese: string;
    dayInChinese: string;
    yearShengXiao: string;
    isLeapMonth: boolean;
  };
  solarTerm: {
    currentJieQi: string;
    nextJieQi: string;
  };
  luckCycle: BaziLuckCycle;
}

const STEMS: readonly Stem[] = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const BRANCHES: readonly Branch[] = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

const STEM_ELEMENT: Record<Stem, WuXing> = {
  甲: '木', 乙: '木',
  丙: '火', 丁: '火',
  戊: '土', 己: '土',
  庚: '金', 辛: '金',
  壬: '水', 癸: '水',
};

const BRANCH_ELEMENT: Record<Branch, WuXing> = {
  子: '水', 亥: '水',
  寅: '木', 卯: '木',
  巳: '火', 午: '火',
  申: '金', 酉: '金',
  辰: '土', 戌: '土', 丑: '土', 未: '土',
};

const STEM_YINYANG: Record<Stem, '陽' | '陰'> = {
  甲: '陽', 丙: '陽', 戊: '陽', 庚: '陽', 壬: '陽',
  乙: '陰', 丁: '陰', 己: '陰', 辛: '陰', 癸: '陰',
};

const BRANCH_HIDDEN_STEMS: Record<Branch, string[]> = {
  子: ['癸'],
  丑: ['己', '癸', '辛'],
  寅: ['甲', '丙', '戊'],
  卯: ['乙'],
  辰: ['戊', '乙', '癸'],
  巳: ['丙', '戊', '庚'],
  午: ['丁', '己'],
  未: ['己', '丁', '乙'],
  申: ['庚', '壬', '戊'],
  酉: ['辛'],
  戌: ['戊', '辛', '丁'],
  亥: ['壬', '甲'],
};

function isStem(s: string): s is Stem {
  return (STEMS as readonly string[]).includes(s);
}

function isBranch(b: string): b is Branch {
  return (BRANCHES as readonly string[]).includes(b);
}

// 從 LunarUtil.ZHI_HIDE_GAN 解析(可能是字串或陣列)
function parseHiddenStems(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [String(raw)];
}

export function computeBazi(input: BaziInput): BaziChart {
  const solar = Solar.fromYmdHms(input.year, input.month, input.day, input.hour, input.minute, 0);
  const lunar: Lunar = solar.getLunar();

  // 直接從 Lunar 拿干支
  const yearGZ = lunar.getYearInGanZhi();
  const monthGZ = lunar.getMonthInGanZhi();
  const dayGZ = lunar.getDayInGanZhi();
  const timeGZ = lunar.getTimeInGanZhi();
  const dayMaster = lunar.getDayGanExact();

  // 拿納音(從 Lunar)
  const yearNaYin = lunar.getYearNaYin();
  const monthNaYin = lunar.getMonthNaYin();
  const dayNaYin = lunar.getDayNaYin();
  const timeNaYin = lunar.getTimeNaYin();

  // 藏干、十神都走 EightChar(Lunar 沒有這些 getter)
  const eightChar = lunar.getEightChar();
  const yearHide = parseHiddenStems(eightChar.getYearHideGan());
  const monthHide = parseHiddenStems(eightChar.getMonthHideGan());
  const dayHide = parseHiddenStems(eightChar.getDayHideGan());
  const timeHide = parseHiddenStems(eightChar.getTimeHideGan());

  const ssYearGan = eightChar.getYearShiShenGan();
  const ssMonthGan = eightChar.getMonthShiShenGan();
  const ssDayGan = eightChar.getDayShiShenGan(); // 日主: "日主"
  const ssTimeGan = eightChar.getTimeShiShenGan();

  // ShiShenZhi 回傳多藏干對應的十神陣列,我們只取本氣(第一個)
  const ssYearZhi = firstOr(eightChar.getYearShiShenZhi());
  const ssMonthZhi = firstOr(eightChar.getMonthShiShenZhi());
  const ssDayZhi = firstOr(eightChar.getDayShiShenZhi());
  const ssTimeZhi = firstOr(eightChar.getTimeShiShenZhi());

  function firstOr(arr: string[] | undefined, fallback = ''): string {
    if (!arr || arr.length === 0) return fallback;
    return arr[0] ?? fallback;
  }

  function buildPillar(
    gz: string,
    naYin: string,
    hideStems: string[],
    ssGan: string,
    ssZhi: string,
  ): BaziPillar {
    const stem = gz.charAt(0);
    const branch = gz.charAt(1);
    return {
      stem,
      branch,
      stemElement: isStem(stem) ? STEM_ELEMENT[stem] : '',
      branchElement: isBranch(branch) ? BRANCH_ELEMENT[branch] : '',
      hiddenStems: hideStems,
      nayin: naYin,
      shishenGan: ssGan,
      shishenZhi: ssZhi,
    };
  }

  const yearPillar = buildPillar(yearGZ, yearNaYin, yearHide, ssYearGan, ssYearZhi);
  const monthPillar = buildPillar(monthGZ, monthNaYin, monthHide, ssMonthGan, ssMonthZhi);
  const dayPillar = buildPillar(dayGZ, dayNaYin, dayHide, ssDayGan, ssDayZhi);
  const hourPillar = buildPillar(timeGZ, timeNaYin, timeHide, ssTimeGan, ssTimeZhi);

  // 五行統計
  const wuXing: Record<WuXing, number> = {
    金: 0, 木: 0, 水: 0, 火: 0, 土: 0,
  };
  for (const p of [yearPillar, monthPillar, dayPillar, hourPillar]) {
    if (p.stemElement) wuXing[p.stemElement] = (wuXing[p.stemElement] ?? 0) + 1;
    if (p.branchElement) wuXing[p.branchElement] = (wuXing[p.branchElement] ?? 0) + 1;
    for (const h of p.hiddenStems) {
      if (isStem(h)) {
        const e = STEM_ELEMENT[h];
        wuXing[e] = (wuXing[e] ?? 0) + 0.5;
      }
    }
  }
  const wuXingMissing: WuXing[] = (Object.entries(wuXing) as Array<[WuXing, number]>)
    .filter(([, v]) => v === 0)
    .map(([k]) => k);

  const baziString = [yearPillar, monthPillar, dayPillar, hourPillar]
    .map((p) => p.stem + p.branch)
    .join(' ');

  // 大運(getYun 在 EightChar 上,不在 Lunar 上)
  const yun = eightChar.getYun(input.gender === 'male' ? 1 : 0, 1);
  const isForward = yun.isForward();
  const startAge = yun.getStartYear();
  const startYear = yun.getStartSolar().getYear();

  const decades: BaziLuckCycle['decades'] = [];
  const daYunList = yun.getDaYun();
  for (let i = 0; i < Math.min(8, daYunList.length); i++) {
    const dy = daYunList[i];
    if (!dy) continue;
    decades.push({
      startAge: dy.getStartAge(),
      endAge: dy.getEndAge(),
      startYear: dy.getStartYear(),
      endYear: dy.getEndYear(),
      ganZhi: dy.getGanZhi(),
    });
  }

  // 節氣
  let currentJieQi = '';
  let nextJieQi = '';
  try {
    const jq = solar.getJieQiTable();
    const birthMs = solar.toDate().getTime();
    let prev: { name: string; ms: number } | null = null;
    let next: { name: string; ms: number } | null = null;
    for (const [name, s] of Object.entries(jq)) {
      if (!s) continue;
      const ms = s.toDate().getTime();
      if (ms <= birthMs && (!prev || ms > prev.ms)) prev = { name, ms };
      if (ms > birthMs && (!next || ms < next.ms)) next = { name, ms };
    }
    currentJieQi = prev?.name ?? '';
    nextJieQi = next?.name ?? '';
  } catch {
    // ignore
  }

  return {
    input,
    pillars: {
      year: yearPillar,
      month: monthPillar,
      day: dayPillar,
      hour: hourPillar,
    },
    dayMaster,
    dayMasterElement: isStem(dayMaster) ? STEM_ELEMENT[dayMaster] : '',
    dayMasterYinYang: isStem(dayMaster) ? STEM_YINYANG[dayMaster] : '陽',
    baziString,
    nayin: dayNaYin,
    wuXing,
    wuXingMissing,
    lunar: {
      yearInChinese: lunar.getYearInChinese(),
      monthInChinese: lunar.getMonthInChinese(),
      dayInChinese: lunar.getDayInChinese(),
      yearShengXiao: lunar.getYearShengXiao(),
      // lunar-javascript 沒有 isLeap(),getMonth() 為負表示閏月
      isLeapMonth: (lunar.getMonth() as number) < 0,
    },
    solarTerm: {
      currentJieQi,
      nextJieQi,
    },
    luckCycle: {
      startAge,
      startYear,
      isForward,
      decades,
    },
  };
}
