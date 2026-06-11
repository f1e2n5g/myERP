// lunar-javascript 沒有官方型別,自己宣告最小可用介面
// 參考:https://github.com/6tail/lunar-javascript

declare module 'lunar-javascript' {
  export class Solar {
    static fromDate(date: Date): Solar;
    static fromYmdHms(
      year: number,
      month: number,
      day: number,
      hour: number,
      minute: number,
      second: number,
    ): Solar;

    getYear(): number;
    getMonth(): number;
    getDay(): number;
    getHour(): number;
    getMinute(): number;
    getSecond(): number;

    toDate(): Date;
    nextDay(days: number): Solar;
    getLunar(): Lunar;
    getJieQiTable(): Record<string, Solar>;
    getXingZuo(): string;
    getXiu(): string;
  }

  export class Lunar {
    static fromDate(date: Date): Lunar;
    static fromYmdHms(
      year: number,
      month: number,
      day: number,
      hour: number,
      minute: number,
      second: number,
    ): Lunar;
    static fromSolar(solar: Solar): Lunar;

    getYear(): number;
    getMonth(): number;
    getDay(): number;
    getYearShengXiao(): string;
    getYearInChinese(): string;
    getMonthInChinese(): string;
    getDayInChinese(): string;
    getYearInGanZhi(): string;
    getMonthInGanZhi(): string;
    getDayInGanZhi(): string;
    getTimeInGanZhi(): string;
    getYearGanExact(): string;
    getMonthGanExact(): string;
    getDayGanExact(): string;
    getDayGan(): string;
    getYearZhiExact(): string;
    getMonthZhiExact(): string;
    getDayZhiExact(): string;
    getYearNaYin(): string;
    getMonthNaYin(): string;
    getDayNaYin(): string;
    getTimeNaYin(): string;
    getYearHideGan(): string;
    getMonthHideGan(): string;
    getDayHideGan(): string;
    getTimeHideGan(): string;
    getYearShiShenGan(): string;
    getMonthShiShenGan(): string;
    getDayShiShenGan(): string;
    getTimeShiShenGan(): string;
    getYearShiShenZhi(): string;
    getMonthShiShenZhi(): string;
    getDayShiShenZhi(): string;
    getTimeShiShenZhi(): string;
    getSolar(): Solar;
    getEightChar(): EightChar;
    getNextJie(): Lunar;
    getPrevJie(): Lunar;
  }

  export class EightChar {
    getYear(): string;
    getMonth(): string;
    getDay(): string;
    getTime(): string;
    getYearInGanZhi(): string;
    getMonthInGanZhi(): string;
    getDayInGanZhi(): string;
    getTimeInGanZhi(): string;
    getYearGan(): string;
    getMonthGan(): string;
    getDayGan(): string;
    getTimeGan(): string;
    getYearZhi(): string;
    getMonthZhi(): string;
    getDayZhi(): string;
    getTimeZhi(): string;
    getYearShiShenGan(): string;
    getMonthShiShenGan(): string;
    getDayShiShenGan(): string;
    getTimeShiShenGan(): string;
    getYearShiShenZhi(): string[];
    getMonthShiShenZhi(): string[];
    getDayShiShenZhi(): string[];
    getTimeShiShenZhi(): string[];
    getYearHideGan(): string[];
    getMonthHideGan(): string[];
    getDayHideGan(): string[];
    getTimeHideGan(): string[];
    getYun(gender: number, sect?: number): Yun;
  }

  export class Yun {
    isForward(): boolean;
    getStartYear(): number;
    getStartSolar(): Solar;
    getEndSolar(): Solar;
    getDaYun(): DaYun[];
  }

  export class DaYun {
    getStartAge(): number;
    getEndAge(): number;
    getStartYear(): number;
    getEndYear(): number;
    getGanZhi(): string;
    getIndex(): number;
  }

  export const Solar: typeof Solar;
  export const Lunar: typeof Lunar;
  export const EightChar: typeof EightChar;
  export const Yun: typeof Yun;
  export const DaYun: typeof DaYun;
}
