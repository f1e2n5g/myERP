// 紫微斗數計算
// 用 iztro (TS 原生,可跑 Worker) 取得星盤
// 計算層只負責產出結構化資料,解讀交給 AI 助理層

import { astro } from 'iztro';

export interface ZiweiInput {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  gender: 'male' | 'female';
}

export interface ZiweiStarBrief {
  name: string;
  /** 主星/輔星/煞星/雜耀 等分類 */
  type: 'major' | 'minor' | 'adjective' | 'changsheng' | 'decade';
  /** 亮度(廟/旺/得/利/平/陷/不詳) */
  brightness?: string;
  /** 四化(祿/權/科/忌),可能為空 */
  mutagen?: '祿' | '權' | '科' | '忌' | null;
}

export interface ZiweiPalace {
  /** 宮位索引(0-11) */
  index: number;
  /** 宮位名(命宮/兄弟/夫妻/子女/財帛/疾厄/遷移/交友/官祿/田宅/福德/父母) */
  name: string;
  /** 是否身宮位 */
  isBodyPalace: boolean;
  /** 是否命宮位 */
  isOriginalPalace: boolean;
  /** 該宮天干 */
  heavenlyStem: string;
  /** 該宮地支 */
  earthlyBranch: string;
  /** 主星清單 */
  majorStars: ZiweiStarBrief[];
  /** 輔星清單 */
  minorStars: ZiweiStarBrief[];
  /** 雜耀清單(不區分主輔) */
  adjectiveStars: ZiweiStarBrief[];
  /** 12 長生位 */
  changsheng: string;
  /** 大限起始年齡與結束年齡 */
  decadal: {
    range: [number, number];
    heavenlyStem: string;
  };
  /** 流年齡數範圍 */
  ages: number[];
}

export interface ZiweiHoroscopeTarget {
  /** 目標日期(ISO) */
  date: string;
  /** 目標時辰(0-11) */
  timeIndex: number;
  /** 該日期的流年四化等 */
  mutagen: '祿' | '權' | '科' | '忌' | null;
}

export interface ZiweiChart {
  input: ZiweiInput;
  /** 陽曆日期字串(YYYY-M-D) */
  solarDate: string;
  /** 農曆日期字串 */
  lunarDate: string;
  /** 干支日期 */
  chineseDate: string;
  /** 時辰(子丑寅卯...) */
  time: string;
  /** 時辰範圍描述(23:00-01:00 等) */
  timeRange: string;
  /** 星座(西占) */
  sign: string;
  /** 生肖 */
  zodiac: string;
  /** 命宮所在支 */
  soulEarthlyBranch: string;
  /** 身宮所在支 */
  bodyEarthlyBranch: string;
  /** 命主星 */
  soul: string;
  /** 身主星 */
  body: string;
  /** 五行局(水二局/木三局/金四局/土五局/火六局) */
  fiveElementsClass: string;
  /** 12 宮位 */
  palaces: ZiweiPalace[];
  /** 版權/聲明(可忽略) */
  copyright: string;
  /** 當前流月/流日,供前端預設顯示(選填) */
  currentHoroscope?: ZiweiHoroscopeTarget;
}

/**
 * 將 0-23 小時轉為紫微時辰索引(0-12)
 * 紫微時辰:子(23-01)=0, 丑(01-03)=1, ..., 亥(21-23)=11, 子(23-01)=0
 */
function hourToTimeIndex(hour: number): number {
  if (hour === 23 || hour === 0) return 0;
  return Math.floor((hour + 1) / 2);
}

export function computeZiwei(input: ZiweiInput): ZiweiChart {
  const dateStr = `${input.year}-${input.month}-${input.day}`;
  const timeIndex = hourToTimeIndex(input.hour);
  const gender: '男' | '女' = input.gender === 'male' ? '男' : '女';

  const astrolabe = astro.bySolar(dateStr, timeIndex, gender, true, 'zh-TW');

  const palaces: ZiweiPalace[] = astrolabe.palaces.map((p) => ({
    index: p.index,
    name: p.name,
    isBodyPalace: p.isBodyPalace,
    isOriginalPalace: p.isOriginalPalace,
    heavenlyStem: p.heavenlyStem,
    earthlyBranch: p.earthlyBranch,
    majorStars: p.majorStars.map((s) => ({
      name: s.name,
      type: 'major' as const,
      brightness: s.brightness,
      mutagen: (s.mutagen as '祿' | '權' | '科' | '忌' | undefined) ?? null,
    })),
    minorStars: p.minorStars.map((s) => ({
      name: s.name,
      type: 'minor' as const,
      brightness: s.brightness,
      mutagen: (s.mutagen as '祿' | '權' | '科' | '忌' | undefined) ?? null,
    })),
    adjectiveStars: p.adjectiveStars.map((s) => ({
      name: s.name,
      type: 'adjective' as const,
      brightness: s.brightness,
      mutagen: (s.mutagen as '祿' | '權' | '科' | '忌' | undefined) ?? null,
    })),
    changsheng: p.changsheng12,
    decadal: {
      range: [p.decadal.range[0] ?? 0, p.decadal.range[1] ?? 0],
      heavenlyStem: p.decadal.heavenlyStem,
    },
    ages: p.ages,
  }));

  // 當前運限(以 today 為準)
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  const nowHour = now.getHours();
  const nowTimeIndex = hourToTimeIndex(nowHour);
  let currentHoroscope: ZiweiHoroscopeTarget | undefined;
  try {
    const horoscope = astrolabe.horoscope(todayStr, nowTimeIndex);
    currentHoroscope = {
      date: todayStr,
      timeIndex: nowTimeIndex,
      mutagen: null, // horoscope.decade.mutagen etc. 太細,這裡只給時間
    };
    // 取流年宮主星(可選填,給 AI 解讀用)
    void horoscope;
  } catch {
    currentHoroscope = undefined;
  }

  return {
    input,
    solarDate: astrolabe.solarDate,
    lunarDate: astrolabe.lunarDate,
    chineseDate: astrolabe.chineseDate,
    time: astrolabe.time,
    timeRange: astrolabe.timeRange,
    sign: astrolabe.sign,
    zodiac: astrolabe.zodiac,
    soulEarthlyBranch: astrolabe.earthlyBranchOfSoulPalace,
    bodyEarthlyBranch: astrolabe.earthlyBranchOfBodyPalace,
    soul: astrolabe.soul,
    body: astrolabe.body,
    fiveElementsClass: astrolabe.fiveElementsClass,
    palaces,
    copyright: astrolabe.copyright,
    currentHoroscope,
  };
}
