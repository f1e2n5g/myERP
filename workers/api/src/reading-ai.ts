// AI 命理解讀生成
// 把已算好的結構化命盤(chartData)交給 LLM,用命理師 persona 產出 Markdown 解讀。
// 計算層(bazi/ziwei/astrology)只負責「排盤」,本模組負責「解盤」。
// Provider 解析沿用 assistant.chat() 的優先序:ANTHROPIC_API_KEY → MINIMAX_API_KEY。
import type { Env } from './types.js';
import type { Chart, ChartType, ReadingScope } from '@erp/types';

export interface GeneratedReading {
  title: string;
  interpretationMd: string;
  modelUsed: string;
}

const SCOPE_LABEL: Record<ReadingScope, string> = {
  natal: '本命',
  decade: '大限/大運',
  yearly: '流年',
  monthly: '流月',
  daily: '流日',
  question: '問事',
};

// 解讀正文上限;推理模型(MiniMax-M3)會先輸出 <think> 思考,需留足空間給思考+正文,
// 否則正文寫不完就被截斷
const MAX_TOKENS = 8000;

// === Provider 抽象:(systemPrompt, userMessage) => { 文字, 是否被截斷 } ===
interface ProviderResult {
  text: string;
  truncated: boolean;
}
type ProviderCall = (systemPrompt: string, userMessage: string) => Promise<ProviderResult>;

/** 剝除推理模型的 <think>…</think> 區塊(MiniMax-M3 等會把思考過程寫進 content) */
function stripReasoning(text: string): string {
  // 1) 移除成對的 <think>…</think>
  let out = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  // 2) 殘留未閉合的 <think>(被 max_tokens 截斷在思考中)→ 砍掉其後全部,正文視為空
  const open = out.search(/<think>/i);
  if (open !== -1) out = out.slice(0, open).trim();
  // 3) 有些模型用 ```thinking 或前綴,保險起見也清掉開頭殘留標記
  return out.replace(/^<\/think>/i, '').trim();
}

function resolveProvider(env: Env): { call: ProviderCall; modelUsed: string } | null {
  const anthropicKey = env.ANTHROPIC_API_KEY;
  const minimaxKey = env.MINIMAX_API_KEY;

  if (anthropicKey) {
    const model = env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-6';
    return {
      modelUsed: model,
      call: async (sp, um) => {
        const r = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'x-api-key': anthropicKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
          body: JSON.stringify({ model, system: sp, messages: [{ role: 'user', content: um }], max_tokens: MAX_TOKENS }),
        });
        if (!r.ok) throw new Error(`anthropic ${r.status}: ${(await r.text()).slice(0, 300)}`);
        const j = (await r.json()) as { content: Array<{ type: string; text?: string }>; stop_reason?: string };
        const text = (j.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n').trim();
        return { text, truncated: j.stop_reason === 'max_tokens' };
      },
    };
  }

  if (minimaxKey) {
    const model = env.MINIMAX_MODEL ?? 'M3';
    const baseUrl = (env.MINIMAX_BASE_URL ?? 'https://api.minimax.chat/v1').replace(/\/$/, '');
    return {
      modelUsed: model,
      call: async (sp, um) => {
        const r = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'authorization': `Bearer ${minimaxKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model, messages: [{ role: 'system', content: sp }, { role: 'user', content: um }], max_tokens: MAX_TOKENS }),
        });
        if (!r.ok) throw new Error(`minimax ${r.status}: ${(await r.text()).slice(0, 300)}`);
        const j = (await r.json()) as {
          choices: Array<{ message: { content: string; reasoning_content?: string }; finish_reason?: string }>;
        };
        const choice = j.choices?.[0];
        return { text: (choice?.message?.content ?? '').trim(), truncated: choice?.finish_reason === 'length' };
      },
    };
  }

  return null;
}

// === chartData 摘要:把結構化 JSON 轉成 LLM 易讀的命盤摘要 ===

function digestBazi(cd: Record<string, unknown>): string {
  const lines: string[] = [];
  const pillars = cd.pillars as Record<string, {
    stem: string; branch: string; nayin: string; stemElement: string; branchElement: string;
    hiddenStems: string[]; shishenGan: string; shishenZhi: string;
  }> | undefined;
  lines.push(`八字:${cd.baziString ?? ''}`);
  lines.push(`日主:${cd.dayMaster ?? ''}(${cd.dayMasterElement ?? ''}·${cd.dayMasterYinYang ?? ''})`);
  if (pillars) {
    for (const [key, label] of [['year', '年柱'], ['month', '月柱'], ['day', '日柱'], ['hour', '時柱']] as const) {
      const p = pillars[key];
      if (!p) continue;
      lines.push(`${label}:${p.stem}${p.branch} 納音${p.nayin} 五行${p.stemElement}/${p.branchElement} 藏干[${(p.hiddenStems ?? []).join('')}] 十神(干${p.shishenGan || '—'}/支${p.shishenZhi || '—'})`);
    }
  }
  const wuXing = cd.wuXing as Record<string, number> | undefined;
  if (wuXing) lines.push(`五行分布:${Object.entries(wuXing).map(([k, v]) => `${k}${v}`).join(' ')}`);
  const missing = cd.wuXingMissing as string[] | undefined;
  if (missing && missing.length) lines.push(`五行缺:${missing.join(' ')}`);
  const lunar = cd.lunar as { yearShengXiao?: string; yearInChinese?: string } | undefined;
  if (lunar) lines.push(`生肖:${lunar.yearShengXiao ?? ''} 農曆年:${lunar.yearInChinese ?? ''}`);
  const luck = cd.luckCycle as { isForward?: boolean; startAge?: number; decades?: Array<{ startAge: number; endAge: number; startYear: number; endYear: number; ganZhi: string }> } | undefined;
  if (luck?.decades?.length) {
    lines.push(`大運(${luck.isForward ? '順行' : '逆行'},起運${luck.startAge}歲):${luck.decades.map((d) => `${d.ganZhi}(${d.startAge}-${d.endAge}歲/${d.startYear}-${d.endYear})`).join(' → ')}`);
  }
  return lines.join('\n');
}

function digestZiwei(cd: Record<string, unknown>): string {
  const lines: string[] = [];
  lines.push(`五行局:${cd.fiveElementsClass ?? ''} 命主:${cd.soul ?? ''} 身主:${cd.body ?? ''}`);
  const palaces = cd.palaces as Array<{
    name: string; heavenlyStem: string; earthlyBranch: string; isOriginalPalace: boolean; isBodyPalace: boolean;
    majorStars: Array<{ name: string; brightness?: string; mutagen?: string | null }>;
    minorStars: Array<{ name: string }>;
  }> | undefined;
  if (palaces) {
    for (const p of palaces) {
      const flags = `${p.isOriginalPalace ? '[命宮]' : ''}${p.isBodyPalace ? '[身宮]' : ''}`;
      const major = (p.majorStars ?? []).map((s) => `${s.name}${s.brightness ? `(${s.brightness})` : ''}${s.mutagen ? `化${s.mutagen}` : ''}`).join('、');
      const minor = (p.minorStars ?? []).map((s) => s.name).join('、');
      lines.push(`${p.name}${flags} ${p.heavenlyStem}${p.earthlyBranch}:主星[${major || '空'}]${minor ? ` 輔[${minor}]` : ''}`);
    }
  }
  return lines.join('\n');
}

function digestAstrology(cd: Record<string, unknown>): string {
  const lines: string[] = [];
  const asc = cd.ascendant as { sign?: string; signDegree?: number } | undefined;
  const mc = cd.midheaven as { sign?: string; signDegree?: number } | undefined;
  lines.push(`上升:${asc?.sign ?? ''} ${asc?.signDegree?.toFixed(1) ?? ''}° 天頂:${mc?.sign ?? ''} 太陽星座:${cd.sunSign ?? ''}`);
  const planets = cd.planets as Array<{ label: string; sign: string; signDegree: number; house: number | null; isRetrograde: boolean }> | undefined;
  if (planets) {
    lines.push('行星:');
    for (const p of planets) {
      lines.push(`  ${p.label} 在 ${p.sign} ${p.signDegree.toFixed(1)}° 第${p.house ?? '?'}宮${p.isRetrograde ? ' 逆行' : ''}`);
    }
  }
  const aspects = cd.aspects as Array<{ point1: string; point2: string; aspect: string; orb: number }> | undefined;
  if (aspects?.length) {
    lines.push(`主要相位:${aspects.slice(0, 20).map((a) => `${a.point1}${a.aspect}${a.point2}(${a.orb.toFixed(1)}°)`).join('、')}`);
  }
  return lines.join('\n');
}

function digestChart(type: ChartType, cd: Record<string, unknown>): string {
  if (type === 'bazi') return digestBazi(cd);
  if (type === 'ziwei') return digestZiwei(cd);
  return digestAstrology(cd);
}

// === Persona / system prompt ===

const PERSONA: Record<ChartType, string> = {
  bazi: '你是一位資深的子平八字命理師,精通十神、五行旺衰、格局與大運流年。',
  ziwei: '你是一位精通紫微斗數(三合派與飛星)的命理老師,熟悉十四主星、四化與十二宮。',
  astrology: '你是一位專業的西洋占星師,精通行星、星座、宮位與相位的整合解讀。',
};

function buildSystemPrompt(type: ChartType): string {
  return [
    PERSONA[type],
    '',
    '請依照「使用者提供的、已經排好的命盤資料」進行解讀。重要規則:',
    '1. 只根據提供的命盤資料推論,不要自行假設或更動出生資訊。',
    '2. 用繁體中文、Markdown 格式輸出,分段清楚(用 ## 小標題與條列)。',
    '3. 解讀要具體、扣緊盤面元素(指出是哪一柱/哪一宮/哪顆星/哪個相位),避免空泛的通用話術。',
    '4. 語氣中立、具建設性、強調自由意志與成長,不宿命、不製造恐懼。',
    '5. 涉及健康、財務、重大人生決定時,提醒命理僅供參考,專業問題請諮詢專業人士。',
    '6. 篇幅適中(約 600–900 字),重點優先,不要冗長堆砌。',
    '7. 直接輸出解讀正文,不要附上思考過程、排盤推導、前言或自我說明,開頭就是解讀內容。',
  ].join('\n');
}

function buildUserMessage(
  chart: Chart,
  scope: ReadingScope,
  opts: { period?: string; question?: string },
): string {
  const digest = digestChart(chart.type, chart.chartData);
  const parts: string[] = [];
  parts.push(`【命主】${chart.name}(${chart.gender === 'male' ? '男' : '女'})`);
  parts.push(`【出生】${chart.birthDatetime}${chart.location ? ` 於 ${chart.location}` : ''}`);
  parts.push('');
  parts.push('【命盤資料】');
  parts.push(digest);
  parts.push('');

  // scope 對應的解讀框架
  switch (scope) {
    case 'natal':
      parts.push('【解讀範圍】本命盤整體。請涵蓋:性格特質、天賦才華、事業財運傾向、感情人際、需注意的課題,以及給命主的具體建議。');
      break;
    case 'decade':
      parts.push(`【解讀範圍】大限/大運。${opts.period ? `聚焦時期:${opts.period}。` : '請聚焦目前所行的大運。'}分析這步運的主題、機會與挑戰。`);
      break;
    case 'yearly':
      parts.push(`【解讀範圍】流年運勢。年份:${opts.period || '今年'}。請分析事業、財運、感情、健康四大面向的流年走勢與趨吉避凶建議。`);
      break;
    case 'monthly':
      parts.push(`【解讀範圍】流月運勢。月份:${opts.period || '本月'}。請給出該月的重點提醒與行動建議。`);
      break;
    case 'daily':
      parts.push(`【解讀範圍】流日運勢。日期:${opts.period || '今日'}。請給出當日宜忌與心態提醒。`);
      break;
    case 'question':
      parts.push(`【問事占斷】命主想問:「${opts.question ?? ''}」。請結合盤面,針對此問題給出分析與建議。`);
      break;
  }
  return parts.join('\n');
}

function buildTitle(scope: ReadingScope, opts: { period?: string; question?: string }): string {
  if (scope === 'question' && opts.question) {
    const q = opts.question.trim();
    return `問事:${q.length > 18 ? q.slice(0, 18) + '…' : q}`;
  }
  const label = SCOPE_LABEL[scope];
  if (opts.period) return `${opts.period} ${label}解讀`;
  return `${label}解讀`;
}

/**
 * 生成 AI 命理解讀。Provider 未設定時拋錯(由 route 轉成 503)。
 */
export async function generateReading(
  env: Env,
  chart: Chart,
  scope: ReadingScope,
  opts: { period?: string; question?: string } = {},
): Promise<GeneratedReading> {
  const provider = resolveProvider(env);
  if (!provider) {
    throw new Error('NO_AI_PROVIDER');
  }
  const systemPrompt = buildSystemPrompt(chart.type);
  const userMessage = buildUserMessage(chart, scope, opts);
  const { text, truncated } = await provider.call(systemPrompt, userMessage);
  const interpretationMd = stripReasoning(text);

  // 截斷在思考中 → 剝完只剩空字串;或正文本身被砍斷 → 報錯讓使用者重試,不存半截解讀
  if (!interpretationMd) {
    throw new Error('AI 僅輸出思考內容(可能被截斷),請重試');
  }
  if (truncated) {
    throw new Error('AI 解讀超出長度被截斷,請重試(或縮短問題)');
  }
  return {
    title: buildTitle(scope, opts),
    interpretationMd,
    modelUsed: provider.modelUsed,
  };
}
