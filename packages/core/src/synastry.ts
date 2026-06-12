// 雙人合盤(個人盤 + 壯壯盤)純函式 — 八字合盤 + 占星合盤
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
