// 西洋占星本命盤計算
// 用 circular-natal-horoscope-js (含 Moshier 星曆)
// 注意:本套件 moment/moment-timezone 體積較大,Worker 打包會增加 ~80KB
// 計算結果回傳結構化資料,解讀交給 AI 助理層

import { Origin, Horoscope } from 'circular-natal-horoscope-js';

export interface AstrologyInput {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  latitude: number; // -90 ~ 90
  longitude: number; // -180 ~ 180
}

export interface AstrologyCusp {
  /** 宮位 ID 1-12 */
  id: number;
  /** 宮位名(First House / Second House / ...) */
  label: string;
  /** 起始黃道度數 */
  startDegree: number;
  /** 起始星座(若 whole-sign 則一定是該星座) */
  sign: string;
  /** 起始星座度數(在該星座內) */
  signDegree: number;
}

export interface AstrologyPlanet {
  key: string; // sun, moon, mercury, ...
  label: string; // Sun, Moon, ...
  sign: string; // 所在星座
  signDegree: number; // 該星座內度數
  /** 黃道度數(0-360) */
  eclipticDegree: number;
  /** 所在宮位(1-12) */
  house: number | null;
  /** 是否逆行 */
  isRetrograde: boolean;
}

export interface AstrologyAspect {
  point1: string;
  point2: string;
  aspect: string; // conjunction / opposition / trine / square / sextile / ...
  /** 與理想角度的差距(度數) */
  orb: number;
  /** 是否為主要相位 */
  isMajor: boolean;
}

export interface AstrologyChart {
  input: AstrologyInput;
  /** 使用的宮位系統 */
  houseSystem: 'placidus';
  /** 黃道系統 */
  zodiac: 'tropical' | 'sidereal';
  /** 上升星座 */
  ascendant: {
    sign: string;
    signDegree: number;
    eclipticDegree: number;
  };
  /** 天頂(MC)星座 */
  midheaven: {
    sign: string;
    signDegree: number;
    eclipticDegree: number;
  };
  /** 太陽星座 */
  sunSign: string;
  /** 行星星座與位置 */
  planets: AstrologyPlanet[];
  /** 月交點/莉莉絲等 */
  points: AstrologyPlanet[];
  /** 12 宮位資料 */
  houses: AstrologyCusp[];
  /** 主要相位(只取 major) */
  aspects: AstrologyAspect[];
  /** UTC 時間(供儲存重現) */
  utcTime: string;
  /** 當地時區(由經緯度反推) */
  timezone: string;
}

export function computeAstrology(input: AstrologyInput): AstrologyChart {
  const origin = new Origin({
    year: input.year,
    month: input.month - 1, // 0-indexed (0=Jan, 11=Dec)
    date: input.day,
    hour: input.hour,
    minute: input.minute,
    latitude: input.latitude,
    longitude: input.longitude,
  });

  const horoscope = new Horoscope({
    origin,
    houseSystem: 'placidus',
    zodiac: 'tropical',
    aspectPoints: ['bodies', 'points', 'angles'],
    aspectWithPoints: ['bodies', 'points', 'angles'],
    aspectTypes: ['major'],
    customOrbs: {},
    language: 'en',
  });

  const asc = horoscope.Ascendant;
  const mc = horoscope.Midheaven;

  const planets: AstrologyPlanet[] = horoscope.CelestialBodies.all.map((b: {
    key: string;
    label: string;
    Sign?: { label: string; ZodiacStart?: number };
    ChartPosition: { Ecliptic: { DecimalDegrees: number } };
    House?: { id: number };
    isRetrograde: boolean;
  }) => ({
    key: b.key,
    label: b.label,
    sign: b.Sign?.label ?? '',
    signDegree: b.Sign
      ? parseFloat((b.ChartPosition.Ecliptic.DecimalDegrees - (b.Sign.ZodiacStart ?? 0)).toFixed(2))
      : 0,
    eclipticDegree: parseFloat(b.ChartPosition.Ecliptic.DecimalDegrees.toFixed(4)),
    house: b.House?.id ?? null,
    isRetrograde: b.isRetrograde,
  }));

  const points: AstrologyPlanet[] = horoscope.CelestialPoints.all.map((p: {
    key: string;
    label: string;
    Sign?: { label: string; ZodiacStart?: number };
    ChartPosition: { Ecliptic: { DecimalDegrees: number } };
    House?: { id: number };
  }) => ({
    key: p.key,
    label: p.label,
    sign: p.Sign?.label ?? '',
    signDegree: p.Sign
      ? parseFloat((p.ChartPosition.Ecliptic.DecimalDegrees - (p.Sign.ZodiacStart ?? 0)).toFixed(2))
      : 0,
    eclipticDegree: parseFloat(p.ChartPosition.Ecliptic.DecimalDegrees.toFixed(4)),
    house: p.House?.id ?? null,
    isRetrograde: false,
  }));

  const houses: AstrologyCusp[] = horoscope.Houses.map((h: {
    id: number;
    label: string;
    ChartPosition?: { Ecliptic?: { DecimalDegrees?: number } };
    Sign?: { label: string; ZodiacStart?: number };
  }) => {
    const startDeg = h.ChartPosition?.Ecliptic?.DecimalDegrees ?? 0;
    const signStart = h.Sign?.ZodiacStart ?? 0;
    return {
      id: h.id,
      label: h.label,
      startDegree: parseFloat(startDeg.toFixed(4)),
      sign: h.Sign?.label ?? '',
      signDegree: parseFloat((startDeg - signStart).toFixed(2)),
    };
  });

  const aspects: AstrologyAspect[] = horoscope.Aspects.all.map((a) => ({
    point1: a.point1Label,
    point2: a.point2Label,
    aspect: a.label,
    orb: parseFloat(a.orb.toFixed(2)),
    isMajor: a.aspectLevel === 'major',
  }));

  return {
    input,
    houseSystem: 'placidus',
    zodiac: 'tropical',
    ascendant: {
      sign: asc.Sign?.label ?? '',
      signDegree: parseFloat(((asc.ChartPosition?.Ecliptic?.DecimalDegrees ?? 0) - (asc.Sign?.ZodiacStart ?? 0)).toFixed(2)),
      eclipticDegree: parseFloat((asc.ChartPosition?.Ecliptic?.DecimalDegrees ?? 0).toFixed(4)),
    },
    midheaven: {
      sign: mc.Sign?.label ?? '',
      signDegree: parseFloat(((mc.ChartPosition?.Ecliptic?.DecimalDegrees ?? 0) - (mc.Sign?.ZodiacStart ?? 0)).toFixed(2)),
      eclipticDegree: parseFloat((mc.ChartPosition?.Ecliptic?.DecimalDegrees ?? 0).toFixed(4)),
    },
    sunSign: horoscope.SunSign?.label ?? '',
    planets,
    points,
    houses,
    aspects,
    utcTime: origin.utcTimeFormatted,
    timezone: origin.timezone,
  };
}
