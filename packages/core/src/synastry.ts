// 雙人合盤(個人盤 + 壯壯盤)純函式 — 八字合盤 + 紫微合盤 + 占星合盤
// 不依賴 DB / Workers,給前端「雙人對照盤」直接使用

// ===================== 八字合盤 =====================

export interface BaziSide {
  yearBranch: string;
  monthBranch: string;
  dayBranch: string;
  hourBranch: string;
  wuXing: Record<string, number>; // 木火土金水 計數
  wuXingMissing: string[];
}

export type BranchRelationType = '六合' | '三合' | '六沖' | '六害';
export interface BranchRelation {
  type: BranchRelationType;
  aBranch: string;
  bBranch: string;
  aPillar: string; // 年/月/日/時
  bPillar: string;
  note: string;
}

export interface BaziSynastry {
  relations: BranchRelation[];
  complement: string[]; // 「壯壯補你的水」這類描述
  harmonyScore: number; // 0-100
}

const SAN_HE_GROUPS: string[][] = [
  ['申', '子', '辰'], ['寅', '午', '戌'], ['亥', '卯', '未'], ['巳', '酉', '丑'],
];
const LIU_HE: [string, string][] = [
  ['子', '丑'], ['寅', '亥'], ['卯', '戌'], ['辰', '酉'], ['巳', '申'], ['午', '未'],
];
const LIU_CHONG: [string, string][] = [
  ['子', '午'], ['丑', '未'], ['寅', '申'], ['卯', '酉'], ['辰', '戌'], ['巳', '亥'],
];
const LIU_HAI: [string, string][] = [
  ['子', '未'], ['丑', '午'], ['寅', '巳'], ['卯', '辰'], ['申', '亥'], ['酉', '戌'],
];

const PILLAR_LABEL: Record<string, string> = { year: '年', month: '月', day: '日', hour: '時' };

function pairMatches(pairs: [string, string][], a: string, b: string): boolean {
  return pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
function sameSanHe(a: string, b: string): boolean {
  return SAN_HE_GROUPS.some((g) => g.includes(a) && g.includes(b) && a !== b);
}

export function baziSynastry(a: BaziSide, b: BaziSide): BaziSynastry {
  const relations: BranchRelation[] = [];
  const pillars = ['year', 'month', 'day', 'hour'] as const;
  const aB: Record<string, string> = { year: a.yearBranch, month: a.monthBranch, day: a.dayBranch, hour: a.hourBranch };
  const bB: Record<string, string> = { year: b.yearBranch, month: b.monthBranch, day: b.dayBranch, hour: b.hourBranch };

  for (const pa of pillars) {
    for (const pb of pillars) {
      const x = aB[pa]!, y = bB[pb]!;
      if (!x || !y) continue;
      const base = { aBranch: x, bBranch: y, aPillar: PILLAR_LABEL[pa]!, bPillar: PILLAR_LABEL[pb]! };
      if (pairMatches(LIU_HE, x, y)) relations.push({ ...base, type: '六合', note: `${x}${y} 六合 — 親近相合` });
      else if (sameSanHe(x, y)) relations.push({ ...base, type: '三合', note: `${x}${y} 三合 — 同氣相求` });
      if (pairMatches(LIU_CHONG, x, y)) relations.push({ ...base, type: '六沖', note: `${x}${y} 相沖 — 動盪刺激` });
      if (pairMatches(LIU_HAI, x, y)) relations.push({ ...base, type: '六害', note: `${x}${y} 相害 — 暗耗摩擦` });
    }
  }

  // 五行互補:一方所缺、另一方旺(>=2)
  const complement: string[] = [];
  for (const el of a.wuXingMissing) {
    if ((b.wuXing[el] ?? 0) >= 2) complement.push(`壯壯的${el}補你所缺`);
  }
  for (const el of b.wuXingMissing) {
    if ((a.wuXing[el] ?? 0) >= 2) complement.push(`你的${el}補壯壯所缺`);
  }

  const he = relations.filter((r) => r.type === '六合' || r.type === '三合').length;
  const chong = relations.filter((r) => r.type === '六沖').length;
  const hai = relations.filter((r) => r.type === '六害').length;
  // 日支(夫妻宮)相合/沖額外加權
  const dayHe = pairMatches(LIU_HE, a.dayBranch, b.dayBranch) || sameSanHe(a.dayBranch, b.dayBranch);
  const dayChong = pairMatches(LIU_CHONG, a.dayBranch, b.dayBranch);
  let score = 60 + he * 7 - chong * 7 - hai * 4 + complement.length * 5 + (dayHe ? 10 : 0) - (dayChong ? 8 : 0);
  score = Math.max(0, Math.min(100, score));

  return { relations, complement, harmonyScore: score };
}

// ===================== 紫微合盤 =====================

export interface ZiweiSide {
  fiveElementsClass: string; // 水二局/木三局/金四局/土五局/火六局
  palaces: Array<{
    name: string;
    heavenlyStem: string;
    earthlyBranch: string;
    majorStars: Array<{ name: string; brightness?: string; mutagen?: string | null }>;
    minorStars: Array<{ name: string }>;
    isOriginalPalace: boolean;
    isBodyPalace: boolean;
  }>;
}

export type PalaceRelationType = '同宮' | '三方' | '對宮';
export interface PalaceRelation {
  type: PalaceRelationType;
  aPalace: string;
  bPalace: string;
  aStars: string[];
  bStars: string[];
  note: string;
}

export interface ZiweiSynastry {
  relations: PalaceRelation[];
  complement: string[];
  harmonyScore: number; // 0-100
}

// 三方四正:命宮(三方=官祿+財帛,四正=遷移)
const SAN_FANG: Record<string, [string, string, string]> = {
  命宮: ['財帛宮', '官祿宮', '遷移宮'],
  夫妻宮: ['福德宮', '遷移宮', '官祿宮'],
  財帛宮: ['命宮', '官祿宮', '田宅宮'],
  官祿宮: ['命宮', '財帛宮', '遷移宮'],
  福德宮: ['夫妻宮', '遷移宮', '田宅宮'],
  遷移宮: ['命宮', '官祿宮', '福德宮'],
  田宅宮: ['財帛宮', '福德宮', '子女宮'],
  子女宮: ['田宅宮', '交友宮', '疾厄宮'],
  交友宮: ['子女宮', '疾厄宮', '父母宮'],
  疾厄宮: ['子女宮', '交友宮', '父母宮'],
  父母宮: ['交友宮', '疾厄宮', '福德宮'],
};

// 主星分組(用於判斷互補)
const STAR_GROUPS: Record<string, string[]> = {
  紫微系: ['紫微', '天機', '太陽', '武曲', '天同', '廉貞'],
  天府系: ['天府', '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '破軍'],
  桃花星: ['貪狼', '廉貞', '太陰', '天同'],
  事業星: ['紫微', '天府', '武曲', '天相'],
  財星: ['武曲', '太陰', '祿存'],
};

function findPalace(palaces: ZiweiSide['palaces'], name: string) {
  return palaces.find((p) => p.name === name);
}

function getStarNames(stars: Array<{ name: string }>): string[] {
  return stars.map((s) => s.name);
}

function hasOverlap(aStars: string[], bStars: string[]): string[] {
  return aStars.filter((s) => bStars.includes(s));
}

export function ziweiSynastry(a: ZiweiSide, b: ZiweiSide): ZiweiSynastry {
  const relations: PalaceRelation[] = [];
  const complement: string[] = [];

  // 關鍵宮位:命宮(核心)、夫妻宮(感情)、財帛宮(財運)、官祿宮(事業)、福德宮(精神)
  const keyPalaces = ['命宮', '夫妻宮', '財帛宮', '官祿宮', '福德宮'];

  for (const palaceName of keyPalaces) {
    const aPalace = findPalace(a.palaces, palaceName);
    const bPalace = findPalace(b.palaces, palaceName);
    if (!aPalace || !bPalace) continue;

    const aMajor = getStarNames(aPalace.majorStars);
    const bMajor = getStarNames(bPalace.majorStars);
    const aMinor = getStarNames(aPalace.minorStars);
    const bMinor = getStarNames(bPalace.minorStars);
    const aAll = [...aMajor, ...aMinor];
    const bAll = [...bMajor, ...bMinor];

    // 同宮:雙方在同一宮位有相同主星
    const overlap = hasOverlap(aMajor, bMajor);
    if (overlap.length > 0) {
      relations.push({
        type: '同宮',
        aPalace: palaceName,
        bPalace: palaceName,
        aStars: overlap,
        bStars: overlap,
        note: `${palaceName}同見${overlap.join('、')}`,
      });
    }

    // 三方:檢查三方宮位是否有互補
    const sanFang = SAN_FANG[palaceName];
    if (sanFang) {
      for (const sfName of sanFang) {
        const aSf = findPalace(a.palaces, sfName);
        const bSf = findPalace(b.palaces, sfName);
        if (!aSf || !bSf) continue;

        const aSfStars = getStarNames(aSf.majorStars);
        const bSfStars = getStarNames(bSf.majorStars);
        const sfOverlap = hasOverlap(aSfStars, bSfStars);

        if (sfOverlap.length > 0) {
          relations.push({
            type: '三方',
            aPalace: palaceName,
            bPalace: sfName,
            aStars: sfOverlap,
            bStars: sfOverlap,
            note: `${palaceName}三方(${sfName})同見${sfOverlap.join('、')}`,
          });
        }
      }
    }
  }

  // 五行局互補
  const aElement = a.fiveElementsClass.charAt(0);
  const bElement = b.fiveElementsClass.charAt(0);
  const elementCycle: Record<string, string> = { 水: '木', 木: '火', 火: '土', 土: '金', 金: '水' };
  if (elementCycle[aElement] === bElement) {
    complement.push(`${aElement}生${bElement}，相生有情`);
  } else if (elementCycle[bElement] === aElement) {
    complement.push(`${bElement}生${aElement}，相生有情`);
  }

  // 命宮主星互補分析
  const aMing = findPalace(a.palaces, '命宮');
  const bMing = findPalace(b.palaces, '命宮');
  if (aMing && bMing) {
    const aMingStars = getStarNames(aMing.majorStars);
    const bMingStars = getStarNames(bMing.majorStars);

    // 紫微天府互補
    if (aMingStars.includes('紫微') && bMingStars.includes('天府')) {
      complement.push('紫微天府相會，帝相搭配');
    } else if (aMingStars.includes('天府') && bMingStars.includes('紫微')) {
      complement.push('天府紫微相會，帝相搭配');
    }

    // 太陽太陰互補
    if (aMingStars.includes('太陽') && bMingStars.includes('太陰')) {
      complement.push('日月並明，陰陽調和');
    } else if (aMingStars.includes('太陰') && bMingStars.includes('太陽')) {
      complement.push('日月並明，陰陽調和');
    }
  }

  // 計算和諧分數
  const heCount = relations.filter((r) => r.type === '同宮').length;
  const sanFangCount = relations.filter((r) => r.type === '三方').length;

  let score = 55 + heCount * 8 + sanFangCount * 4 + complement.length * 6;

  // 命宮同見主星特別加分
  const mingRelation = relations.find((r) => r.aPalace === '命宮' && r.type === '同宮');
  if (mingRelation && mingRelation.aStars.length > 0) score += 10;

  // 夫妻宮同見特別加分
  const spouseRelation = relations.find((r) => r.aPalace === '夫妻宮' && r.type === '同宮');
  if (spouseRelation && spouseRelation.aStars.length > 0) score += 8;

  score = Math.max(0, Math.min(100, score));

  return { relations, complement, harmonyScore: score };
}

// ===================== 占星合盤(synastry)=====================

export interface AstroBody {
  key: string; // sun, moon, venus, mars...
  label: string;
  eclipticDegree: number; // 0-360 絕對黃經
}

export type SynAspect = '合相' | '六分相' | '四分相' | '三分相' | '對分相';
export interface InterAspect {
  aKey: string;
  aLabel: string;
  bKey: string;
  bLabel: string;
  aspect: SynAspect;
  orb: number;
  harmony: 'harmonious' | 'tense' | 'neutral';
}

export interface AstroSynastry {
  aspects: InterAspect[];
  harmonyScore: number; // 0-100
}

const ASPECT_DEFS: Array<{ angle: number; name: SynAspect; harmony: InterAspect['harmony'] }> = [
  { angle: 0, name: '合相', harmony: 'neutral' },
  { angle: 60, name: '六分相', harmony: 'harmonious' },
  { angle: 90, name: '四分相', harmony: 'tense' },
  { angle: 120, name: '三分相', harmony: 'harmonious' },
  { angle: 180, name: '對分相', harmony: 'tense' },
];
// 關係最相關的星體
const SYNASTRY_KEYS = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'ascendant'];

function angularDiff(a: number, b: number): number {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

export function astrologySynastry(aBodies: AstroBody[], bBodies: AstroBody[], orb = 6): AstroSynastry {
  const aFiltered = aBodies.filter((x) => SYNASTRY_KEYS.includes(x.key) && Number.isFinite(x.eclipticDegree));
  const bFiltered = bBodies.filter((x) => SYNASTRY_KEYS.includes(x.key) && Number.isFinite(x.eclipticDegree));
  const aspects: InterAspect[] = [];
  for (const pa of aFiltered) {
    for (const pb of bFiltered) {
      const diff = angularDiff(pa.eclipticDegree, pb.eclipticDegree);
      for (const def of ASPECT_DEFS) {
        const delta = Math.abs(diff - def.angle);
        if (delta <= orb) {
          aspects.push({
            aKey: pa.key, aLabel: pa.label, bKey: pb.key, bLabel: pb.label,
            aspect: def.name, orb: parseFloat(delta.toFixed(1)), harmony: def.harmony,
          });
          break;
        }
      }
    }
  }
  const harmonious = aspects.filter((a) => a.harmony === 'harmonious').length;
  const tense = aspects.filter((a) => a.harmony === 'tense').length;
  let score = 55 + harmonious * 6 - tense * 5;
  // 日月互動(關係核心)額外加權
  const sunMoon = aspects.some((a) => (a.aKey === 'sun' && a.bKey === 'moon') || (a.aKey === 'moon' && a.bKey === 'sun'));
  const venusMars = aspects.some((a) => (a.aKey === 'venus' && a.bKey === 'mars') || (a.aKey === 'mars' && a.bKey === 'venus'));
  if (sunMoon) score += 8;
  if (venusMars) score += 6;
  score = Math.max(0, Math.min(100, score));
  return { aspects, harmonyScore: score };
}
