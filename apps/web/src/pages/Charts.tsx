import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type {
  Chart,
  ChartType,
  ChartGender,
  Reading,
  ReadingScope,
} from '@erp/types';

// 計算結果的型別(只取最常見的欄位)
interface BaziChartData {
  baziString: string;
  dayMaster: string;
  dayMasterElement: string;
  dayMasterYinYang: string;
  pillars: {
    year: { stem: string; branch: string; nayin: string; stemElement: string; branchElement: string; hiddenStems: string[]; shishenGan: string; shishenZhi: string };
    month: { stem: string; branch: string; nayin: string; stemElement: string; branchElement: string; hiddenStems: string[]; shishenGan: string; shishenZhi: string };
    day: { stem: string; branch: string; nayin: string; stemElement: string; branchElement: string; hiddenStems: string[]; shishenGan: string; shishenZhi: string };
    hour: { stem: string; branch: string; nayin: string; stemElement: string; branchElement: string; hiddenStems: string[]; shishenGan: string; shishenZhi: string };
  };
  wuXing: Record<string, number>;
  wuXingMissing: string[];
  lunar: { yearInChinese: string; monthInChinese: string; dayInChinese: string; yearShengXiao: string };
  luckCycle: {
    startAge: number;
    startYear: number;
    isForward: boolean;
    decades: Array<{ startAge: number; endAge: number; startYear: number; endYear: number; ganZhi: string }>;
  };
}

interface ZiweiChartData {
  fiveElementsClass: string;
  soul: string;
  body: string;
  earthlyBranchOfSoulPalace: string;
  earthlyBranchOfBodyPalace: string;
  palaces: Array<{
    index: number;
    name: string;
    heavenlyStem: string;
    earthlyBranch: string;
    isOriginalPalace: boolean;
    isBodyPalace: boolean;
    majorStars: Array<{ name: string; brightness?: string; mutagen?: string | null }>;
    minorStars: Array<{ name: string }>;
    adjectiveStars: Array<{ name: string }>;
    changsheng: string;
  }>;
}

interface AstrologyChartData {
  ascendant: { sign: string; signDegree: number };
  midheaven: { sign: string; signDegree: number };
  sunSign: string;
  planets: Array<{ key: string; label: string; sign: string; signDegree: number; house: number | null; isRetrograde: boolean }>;
  houses: Array<{ id: number; label: string; sign: string; signDegree: number }>;
  aspects: Array<{ point1: string; point2: string; aspect: string; orb: number }>;
}

const TYPE_LABEL: Record<ChartType, string> = {
  bazi: '八字',
  ziwei: '紫微',
  astrology: '占星',
};

const SCOPE_LABEL: Record<ReadingScope, string> = {
  natal: '本命',
  decade: '大限',
  yearly: '流年',
  monthly: '流月',
  daily: '流日',
  question: '問事',
};

export default function Charts() {
  const [charts, setCharts] = useState<Chart[]>([]);
  const [filter, setFilter] = useState<ChartType | 'all'>('all');
  const [editing, setEditing] = useState<Chart | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [view, setView] = useState<'list' | 'compare'>('list');

  const reload = () => {
    const url = filter === 'all' ? '/api/charts' : `/api/charts?type=${filter}`;
    api<{ data: Chart[] }>(url).then((r) => setCharts(r.data));
  };
  useEffect(() => {
    reload();
  }, [filter]);

  const del = async (id: string) => {
    if (!confirm('刪除此命盤?')) return;
    await api(`/api/charts/${id}`, { method: 'DELETE' });
    reload();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button onClick={() => setView('list')} className={`px-3 py-1.5 text-sm rounded-md ${view === 'list' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>命盤列表</button>
        <button onClick={() => setView('compare')} className={`px-3 py-1.5 text-sm rounded-md ${view === 'compare' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>雙人對照盤</button>
      </div>

      {view === 'compare' ? <Comparison /> : (
      <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold">命理</h2>
        <div className="flex gap-2">
          {(['all', 'bazi', 'ziwei', 'astrology'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setFilter(t)}
              className={`px-3 py-1.5 text-sm rounded-md ${
                filter === t
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t === 'all' ? '全部' : TYPE_LABEL[t]}
            </button>
          ))}
          <button
            onClick={() => {
              setEditing(null);
              setShowForm(true);
            }}
            className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded-md"
          >
            + 新增命盤
          </button>
        </div>
      </div>

      {showForm && (
        <ChartForm
          onClose={() => setShowForm(false)}
          onSaved={() => {
            setShowForm(false);
            reload();
          }}
        />
      )}

      {editing && <ChartDetail chart={editing} onClose={() => setEditing(null)} />}

      <div className="grid gap-3 md:grid-cols-2">
        {charts.length === 0 && (
          <p className="text-slate-500 text-sm col-span-2">尚未建立命盤</p>
        )}
        {charts.map((c) => (
          <article
            key={c.id}
            className="bg-white border border-slate-200 rounded-lg p-4"
          >
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="font-semibold">
                  {c.name}{' '}
                  <span className="text-sm text-slate-500 font-normal">
                    {TYPE_LABEL[c.type]}
                  </span>
                </h3>
                <p className="text-xs text-slate-500">
                  {c.birthDatetime} · {c.gender === 'male' ? '男' : '女'}
                  {c.location ? ` · ${c.location}` : ''}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setEditing(c)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  檢視
                </button>
                <button
                  onClick={() => del(c.id)}
                  className="text-xs text-red-500 hover:text-red-700"
                >
                  刪除
                </button>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              建立: {new Date(c.createdAt).toLocaleString('zh-TW')}
            </p>
          </article>
        ))}
      </div>
      </>
      )}
    </div>
  );
}

// === 雙人對照盤(個人盤 + 壯壯盤)===

interface BaziSynData {
  relations: Array<{ type: '六合' | '三合' | '六沖' | '六害'; aBranch: string; bBranch: string; aPillar: string; bPillar: string; note: string }>;
  complement: string[];
  harmonyScore: number;
}
interface ZiweiSynData {
  relations: Array<{ type: '同宮' | '三方' | '對宮'; aPalace: string; bPalace: string; aStars: string[]; bStars: string[]; note: string }>;
  complement: string[];
  harmonyScore: number;
}
interface AstroSynData {
  aspects: Array<{ aKey: string; aLabel: string; bKey: string; bLabel: string; aspect: string; orb: number; harmony: 'harmonious' | 'tense' | 'neutral' }>;
  harmonyScore: number;
}

const PLANET_ZH: Record<string, string> = {
  sun: '太陽', moon: '月亮', mercury: '水星', venus: '金星', mars: '火星',
  jupiter: '木星', saturn: '土星', ascendant: '上升',
};

interface Person { name: string; bazi?: Chart; ziwei?: Chart; astrology?: Chart }

function CompareRing({ score, label }: { score: number; label: string }) {
  const size = 88, stroke = 8, r = (size - stroke) / 2, circ = 2 * Math.PI * r;
  const color = score >= 70 ? '#3DBA8B' : score >= 50 ? '#D4AF37' : '#D95F66';
  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e5e7eb" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - score / 100)} />
      </svg>
      <div className="absolute text-center">
        <div className="font-mono font-bold text-slate-800 text-xl leading-none">{score}</div>
        <div className="text-[9px] text-slate-400 mt-0.5">{label}</div>
      </div>
    </div>
  );
}

function Comparison() {
  const [all, setAll] = useState<Chart[]>([]);
  const [aName, setAName] = useState('');
  const [bName, setBName] = useState('');
  const [bazi, setBazi] = useState<BaziSynData | null>(null);
  const [ziwei, setZiwei] = useState<ZiweiSynData | null>(null);
  const [astro, setAstro] = useState<AstroSynData | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ data: Chart[] }>('/api/charts').then((r) => setAll(r.data));
  }, []);

  // 依名稱分組成「人」
  const persons = new Map<string, Person>();
  for (const c of all) {
    const p = persons.get(c.name) ?? { name: c.name };
    if (c.type === 'bazi' && !p.bazi) p.bazi = c;
    if (c.type === 'ziwei' && !p.ziwei) p.ziwei = c;
    if (c.type === 'astrology' && !p.astrology) p.astrology = c;
    persons.set(c.name, p);
  }
  const personList = Array.from(persons.values());
  const A = persons.get(aName);
  const B = persons.get(bName);

  const compare = async () => {
    if (!A || !B) return;
    setBusy(true); setBazi(null); setZiwei(null); setAstro(null);
    try {
      const body: Record<string, string> = {};
      if (A.bazi && B.bazi) { body.baziA = A.bazi.id; body.baziB = B.bazi.id; }
      if (A.ziwei && B.ziwei) { body.ziweiA = A.ziwei.id; body.ziweiB = B.ziwei.id; }
      if (A.astrology && B.astrology) { body.astroA = A.astrology.id; body.astroB = B.astrology.id; }
      const r = await api<{ data: { bazi?: BaziSynData; ziwei?: ZiweiSynData; astro?: AstroSynData } }>('/api/charts/compare', { method: 'POST', body: JSON.stringify(body) });
      setBazi(r.data.bazi ?? null);
      setZiwei(r.data.ziwei ?? null);
      setAstro(r.data.astro ?? null);
    } catch (e) { alert(`對照失敗: ${String(e)}`); } finally { setBusy(false); }
  };

  const scores = [bazi?.harmonyScore, ziwei?.harmonyScore, astro?.harmonyScore].filter((x): x is number => x != null);
  const overall = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <p className="text-sm text-slate-500 mb-3">選擇兩個人對照（同名的多張盤會自動歸為同一人）。個人盤 + 壯壯盤。</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="block text-xs text-slate-500 mb-1">個人盤</span>
            <select value={aName} onChange={(e) => setAName(e.target.value)} className="border border-slate-200 rounded px-2 py-1.5 text-sm min-w-[140px]">
              <option value="">選擇…</option>
              {personList.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
            </select>
          </label>
          <span className="text-slate-300 pb-2">×</span>
          <label className="text-sm">
            <span className="block text-xs text-slate-500 mb-1">壯壯盤</span>
            <select value={bName} onChange={(e) => setBName(e.target.value)} className="border border-slate-200 rounded px-2 py-1.5 text-sm min-w-[140px]">
              <option value="">選擇…</option>
              {personList.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
            </select>
          </label>
          <button onClick={compare} disabled={!A || !B || aName === bName || busy} className="px-4 py-1.5 bg-slate-900 text-white text-sm rounded-md disabled:opacity-40">{busy ? '對照中…' : '開始對照'}</button>
        </div>
        {A && B && (
          <p className="text-xs text-slate-400 mt-2">
            可用系統：八字 {A.bazi && B.bazi ? '✓' : '—'} · 紫微 {A.ziwei && B.ziwei ? '✓' : '—'} · 占星 {A.astrology && B.astrology ? '✓' : '—'}
          </p>
        )}
      </div>

      {(bazi || ziwei || astro) && A && B && (
        <div className="space-y-4">
          {/* 綜合 */}
          {overall != null && (
            <div className="bg-gradient-to-br from-amber-50 to-white border border-amber-200 rounded-lg p-5 flex items-center gap-6">
              <CompareRing score={overall} label="綜合" />
              <div>
                <h3 className="font-semibold text-lg">{A.name} <span className="text-slate-400">×</span> {B.name}</h3>
                <p className="text-sm text-slate-500 mt-1">綜合和諧度 {overall} 分（八字 {bazi?.harmonyScore ?? '—'} · 紫微 {ziwei?.harmonyScore ?? '—'} · 占星 {astro?.harmonyScore ?? '—'}）</p>
              </div>
            </div>
          )}

          {/* 八字合盤 */}
          {bazi && (
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-4 mb-3">
                <CompareRing score={bazi.harmonyScore} label="八字" />
                <div>
                  <h4 className="font-semibold">八字合盤</h4>
                  <p className="text-xs text-slate-500">地支六合/三合為吉、相沖/相害為摩擦;日支為夫妻宮加權</p>
                </div>
              </div>
              {bazi.complement.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {bazi.complement.map((c, i) => <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">{c}</span>)}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {bazi.relations.length === 0 && <p className="text-sm text-slate-400">兩盤地支無明顯合沖關係</p>}
                {bazi.relations.map((r, i) => {
                  const tone = r.type === '六合' || r.type === '三合' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : r.type === '六沖' ? 'bg-red-50 text-red-600 border-red-200' : 'bg-amber-50 text-amber-700 border-amber-200';
                  return <span key={i} className={`text-xs px-2 py-1 rounded border ${tone}`} title={r.note}>{A.name}{r.aPillar}{r.aBranch} · {B.name}{r.bPillar}{r.bBranch} {r.type}</span>;
                })}
              </div>
            </div>
          )}

          {/* 紫微合盤 */}
          {ziwei && (
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-4 mb-3">
                <CompareRing score={ziwei.harmonyScore} label="紫微" />
                <div>
                  <h4 className="font-semibold">紫微合盤</h4>
                  <p className="text-xs text-slate-500">命宮主星同宮/三方為吉;五行局相生為輔</p>
                </div>
              </div>
              {ziwei.complement.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {ziwei.complement.map((c, i) => <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">{c}</span>)}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {ziwei.relations.length === 0 && <p className="text-sm text-slate-400">兩盤無明顯星曜互動</p>}
                {ziwei.relations.map((r, i) => {
                  const tone = r.type === '同宮' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : r.type === '三方' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-slate-50 text-slate-600 border-slate-200';
                  return <span key={i} className={`text-xs px-2 py-1 rounded border ${tone}`} title={r.note}>{A.name}{r.aPalace} · {B.name}{r.bPalace} {r.aStars.join('、')}</span>;
                })}
              </div>
            </div>
          )}

          {/* 占星合盤 */}
          {astro && (
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center gap-4 mb-3">
                <CompareRing score={astro.harmonyScore} label="占星" />
                <div>
                  <h4 className="font-semibold">占星合盤(synastry)</h4>
                  <p className="text-xs text-slate-500">雙人星體交角;三分/六分相和諧、四分/對分相緊張</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {astro.aspects.length === 0 && <p className="text-sm text-slate-400">主要星體間無顯著相位</p>}
                {astro.aspects.map((a, i) => {
                  const tone = a.harmony === 'harmonious' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : a.harmony === 'tense' ? 'bg-red-50 text-red-600 border-red-200' : 'bg-slate-50 text-slate-600 border-slate-200';
                  return <span key={i} className={`text-xs px-2 py-1 rounded border ${tone}`}>{A.name}{PLANET_ZH[a.aKey] ?? a.aLabel} {a.aspect} {B.name}{PLANET_ZH[a.bKey] ?? a.bLabel}</span>;
                })}
              </div>
            </div>
          )}

          {/* 流年大限時間軸 */}
          {A.bazi && B.bazi && <LuckTimeline a={A} b={B} />}
        </div>
      )}
    </div>
  );
}

interface Decade { startYear: number; endYear: number; ganZhi: string; startAge: number; endAge: number }
function LuckTimeline({ a, b }: { a: Person; b: Person }) {
  const decA = ((a.bazi!.chartData as { luckCycle?: { decades?: Decade[] } }).luckCycle?.decades) ?? [];
  const decB = ((b.bazi!.chartData as { luckCycle?: { decades?: Decade[] } }).luckCycle?.decades) ?? [];
  if (!decA.length || !decB.length) return null;
  const minY = Math.min(decA[0]!.startYear, decB[0]!.startYear);
  const maxY = Math.max(decA[decA.length - 1]!.endYear, decB[decB.length - 1]!.endYear);
  const span = Math.max(1, maxY - minY);
  const nowY = new Date().getFullYear();
  const row = (dec: Decade[], name: string, color: string) => (
    <div className="mb-3">
      <p className="text-xs text-slate-500 mb-1">{name}</p>
      <div className="relative h-8 bg-slate-50 rounded">
        {dec.map((d) => {
          const left = ((d.startYear - minY) / span) * 100;
          const width = ((d.endYear - d.startYear) / span) * 100;
          return (
            <div key={d.startYear} className="absolute top-0 h-8 flex items-center justify-center text-[10px] font-mono border-r border-white/60 overflow-hidden" style={{ left: `${left}%`, width: `${width}%`, background: color }} title={`${d.startYear}-${d.endYear} ${d.ganZhi}`}>
              {d.ganZhi}
            </div>
          );
        })}
      </div>
    </div>
  );
  const nowLeft = ((nowY - minY) / span) * 100;
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <h4 className="font-semibold mb-3">流年大限時間軸（{minY}–{maxY}）</h4>
      <div className="relative">
        {row(decA, a.name, 'rgba(212,175,55,0.25)')}
        {row(decB, b.name, 'rgba(217,95,102,0.22)')}
        {nowLeft >= 0 && nowLeft <= 100 && (
          <div className="absolute top-0 bottom-0 w-px bg-slate-800" style={{ left: `${nowLeft}%` }} title={`今年 ${nowY}`}>
            <span className="absolute -top-1 -left-3 text-[9px] text-slate-500">今</span>
          </div>
        )}
      </div>
    </div>
  );
}

// === 新增表單(支援即時 preview) ===

interface ChartFormData {
  type: ChartType;
  name: string;
  birthDate: string; // YYYY-MM-DD
  birthTime: string; // HH:MM
  gender: ChartGender;
  location: string;
  latitude: string;
  longitude: string;
  note: string;
}

function ChartForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState<ChartFormData>({
    type: 'bazi',
    name: '',
    birthDate: '1990-01-01',
    birthTime: '12:00',
    gender: 'male',
    location: '台北',
    latitude: '25.033',
    longitude: '121.5654',
    note: '',
  });
  const [preview, setPreview] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const onPreview = async () => {
    setBusy(true);
    try {
      const birthDatetime = `${draft.birthDate}T${draft.birthTime}:00.000Z`;
      const payload: Record<string, unknown> = {
        type: draft.type,
        name: draft.name || '未命名',
        birthDatetime,
        gender: draft.gender,
        location: draft.location,
        note: draft.note,
      };
      if (draft.type === 'astrology') {
        payload.latitude = Number(draft.latitude) || 25.033;
        payload.longitude = Number(draft.longitude) || 121.5654;
      }
      const r = await api<{ data: unknown }>('/api/charts/preview', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setPreview(r.data);
    } catch (e) {
      alert(`預覽失敗: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const onSave = async () => {
    setBusy(true);
    try {
      const birthDatetime = `${draft.birthDate}T${draft.birthTime}:00.000Z`;
      const payload: Record<string, unknown> = {
        type: draft.type,
        name: draft.name || '未命名',
        birthDatetime,
        gender: draft.gender,
        location: draft.location,
        note: draft.note,
      };
      if (draft.type === 'astrology') {
        payload.latitude = Number(draft.latitude) || 25.033;
        payload.longitude = Number(draft.longitude) || 121.5654;
      }
      await api('/api/charts', { method: 'POST', body: JSON.stringify(payload) });
      onSaved();
    } catch (e) {
      alert(`儲存失敗: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-3">
      <h3 className="font-semibold">新增命盤</h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <select
          value={draft.type}
          onChange={(e) => setDraft({ ...draft, type: e.target.value as ChartType })}
          className="border border-slate-200 rounded px-2 py-1 text-sm"
        >
          <option value="bazi">八字</option>
          <option value="ziwei">紫微</option>
          <option value="astrology">占星</option>
        </select>
        <input
          type="text"
          placeholder="顯示名 (我 / 對方 / 家人)"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          className="border border-slate-200 rounded px-2 py-1 text-sm"
        />
        <select
          value={draft.gender}
          onChange={(e) => setDraft({ ...draft, gender: e.target.value as ChartGender })}
          className="border border-slate-200 rounded px-2 py-1 text-sm"
        >
          <option value="male">男</option>
          <option value="female">女</option>
        </select>
        <input
          type="text"
          placeholder="地點 (選填)"
          value={draft.location}
          onChange={(e) => setDraft({ ...draft, location: e.target.value })}
          className="border border-slate-200 rounded px-2 py-1 text-sm"
        />
        <input
          type="date"
          value={draft.birthDate}
          onChange={(e) => setDraft({ ...draft, birthDate: e.target.value })}
          className="border border-slate-200 rounded px-2 py-1 text-sm"
        />
        <input
          type="time"
          value={draft.birthTime}
          onChange={(e) => setDraft({ ...draft, birthTime: e.target.value })}
          className="border border-slate-200 rounded px-2 py-1 text-sm"
        />
        {draft.type === 'astrology' && (
          <>
            <input
              type="text"
              placeholder="緯度"
              value={draft.latitude}
              onChange={(e) => setDraft({ ...draft, latitude: e.target.value })}
              className="border border-slate-200 rounded px-2 py-1 text-sm"
            />
            <input
              type="text"
              placeholder="經度"
              value={draft.longitude}
              onChange={(e) => setDraft({ ...draft, longitude: e.target.value })}
              className="border border-slate-200 rounded px-2 py-1 text-sm"
            />
          </>
        )}
      </div>
      <div className="flex gap-2">
        <button
          onClick={onPreview}
          disabled={busy}
          className="px-3 py-1.5 bg-amber-600 text-white text-sm rounded-md disabled:opacity-50"
        >
          {busy ? '計算中...' : '即時試算'}
        </button>
        <button
          onClick={onSave}
          disabled={busy}
          className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded-md disabled:opacity-50"
        >
          儲存
        </button>
        <button
          onClick={onClose}
          className="px-3 py-1.5 text-sm text-slate-600"
        >
          取消
        </button>
      </div>
      {preview ? (
        <ChartDataView
          type={draft.type}
          data={preview as BaziChartData | ZiweiChartData | AstrologyChartData}
        />
      ) : null}
    </div>
  );
}

// === 詳情檢視 + Readings ===

function ChartDetail({ chart, onClose }: { chart: Chart; onClose: () => void }) {
  const [readings, setReadings] = useState<Reading[]>([]);
  const [adding, setAdding] = useState(false);
  const [newReading, setNewReading] = useState({ scope: 'natal' as ReadingScope, period: '', title: '', interpretationMd: '' });
  const [genScope, setGenScope] = useState<ReadingScope>('natal');
  const [genPeriod, setGenPeriod] = useState('');
  const [genQuestion, setGenQuestion] = useState('');
  const [generating, setGenerating] = useState(false);

  const reload = () =>
    api<{ data: Reading[] }>(`/api/charts/${chart.id}/readings`).then((r) =>
      setReadings(r.data),
    );
  useEffect(() => {
    reload();
  }, [chart.id]);

  const saveReading = async () => {
    await api(`/api/charts/${chart.id}/readings`, {
      method: 'POST',
      body: JSON.stringify(newReading),
    });
    setAdding(false);
    setNewReading({ scope: 'natal', period: '', title: '', interpretationMd: '' });
    reload();
  };

  const generateReading = async () => {
    setGenerating(true);
    try {
      const body: Record<string, string> = { scope: genScope };
      if (genPeriod.trim()) body.period = genPeriod.trim();
      if (genScope === 'question') body.question = genQuestion.trim();
      await api(`/api/charts/${chart.id}/readings/generate`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setGenPeriod('');
      setGenQuestion('');
      reload();
    } catch (e) {
      alert(`AI 生成失敗：${String(e)}`);
    } finally {
      setGenerating(false);
    }
  };

  const delReading = async (id: string) => {
    if (!confirm('刪除此解讀?')) return;
    await api(`/api/charts/readings/${id}`, { method: 'DELETE' });
    reload();
  };

  return (
    <div className="bg-white border border-slate-300 rounded-lg p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-lg">
          {chart.name} ({TYPE_LABEL[chart.type]})
        </h3>
        <button
          onClick={onClose}
          className="text-sm text-slate-500 hover:text-slate-900"
        >
          關閉 ✕
        </button>
      </div>

      <ChartDataView type={chart.type} data={chart.chartData} />

      <div className="border-t pt-3">
        <div className="flex items-center justify-between mb-2">
          <h4 className="font-semibold">解讀 ({readings.length})</h4>
          <button
            onClick={() => setAdding(true)}
            className="text-xs px-2 py-1 bg-slate-900 text-white rounded"
          >
            + 手動新增
          </button>
        </div>

        {/* AI 一鍵生成解讀 */}
        <div className="bg-gradient-to-br from-amber-50 to-white border border-amber-200 rounded p-3 mb-3">
          <div className="flex items-center gap-1.5 mb-2">
            <span className="text-amber-600">✨</span>
            <span className="text-sm font-medium text-slate-800">AI 命理解讀</span>
            <span className="text-xs text-slate-400">— 由命理師 AI 依此盤生成</span>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs">
              <span className="block text-slate-500 mb-0.5">範圍</span>
              <select
                value={genScope}
                onChange={(e) => setGenScope(e.target.value as ReadingScope)}
                className="border border-slate-200 rounded px-2 py-1 text-sm"
              >
                {Object.entries(SCOPE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            {genScope === 'question' ? (
              <label className="text-xs flex-1 min-w-[180px]">
                <span className="block text-slate-500 mb-0.5">想問的問題</span>
                <input
                  type="text"
                  value={genQuestion}
                  onChange={(e) => setGenQuestion(e.target.value)}
                  placeholder="例如：今年適合換工作嗎？"
                  className="w-full border border-slate-200 rounded px-2 py-1 text-sm"
                />
              </label>
            ) : genScope !== 'natal' ? (
              <label className="text-xs">
                <span className="block text-slate-500 mb-0.5">時期（選填）</span>
                <input
                  type="text"
                  value={genPeriod}
                  onChange={(e) => setGenPeriod(e.target.value)}
                  placeholder={genScope === 'yearly' ? '2026' : genScope === 'monthly' ? '2026-06' : '時期'}
                  className="border border-slate-200 rounded px-2 py-1 text-sm w-28"
                />
              </label>
            ) : null}
            <button
              onClick={generateReading}
              disabled={generating || (genScope === 'question' && !genQuestion.trim())}
              className="px-3 py-1.5 bg-amber-600 text-white text-sm rounded-md disabled:opacity-40"
            >
              {generating ? '生成中…（約 10–20 秒）' : '✨ 生成解讀'}
            </button>
          </div>
        </div>

        {adding && (
          <div className="bg-amber-50 border border-amber-200 rounded p-3 space-y-2 mb-3">
            <div className="grid grid-cols-3 gap-2">
              <select
                value={newReading.scope}
                onChange={(e) =>
                  setNewReading({ ...newReading, scope: e.target.value as ReadingScope })
                }
                className="border border-slate-200 rounded px-2 py-1 text-sm"
              >
                {Object.entries(SCOPE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="時期 (e.g. 2026 / 2026-06)"
                value={newReading.period}
                onChange={(e) => setNewReading({ ...newReading, period: e.target.value })}
                className="border border-slate-200 rounded px-2 py-1 text-sm"
              />
              <input
                type="text"
                placeholder="標題"
                value={newReading.title}
                onChange={(e) => setNewReading({ ...newReading, title: e.target.value })}
                className="border border-slate-200 rounded px-2 py-1 text-sm"
              />
            </div>
            <textarea
              value={newReading.interpretationMd}
              onChange={(e) =>
                setNewReading({ ...newReading, interpretationMd: e.target.value })
              }
              rows={6}
              placeholder="解讀 Markdown..."
              className="w-full border border-slate-200 rounded px-2 py-1 text-sm font-mono"
            />
            <div className="flex gap-2">
              <button
                onClick={saveReading}
                disabled={!newReading.title || !newReading.interpretationMd}
                className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded disabled:opacity-50"
              >
                儲存
              </button>
              <button
                onClick={() => setAdding(false)}
                className="px-3 py-1.5 text-sm text-slate-600"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {readings.length === 0 && (
          <p className="text-sm text-slate-500">尚無解讀(可由 AI 對話中產生,或手動新增)</p>
        )}
        <div className="space-y-2">
          {readings.map((r) => (
            <div
              key={r.id}
              className="border border-slate-200 rounded p-3 text-sm"
            >
              <div className="flex items-center justify-between mb-1">
                <div>
                  <span className="text-xs px-1.5 py-0.5 bg-slate-100 rounded mr-2">
                    {SCOPE_LABEL[r.scope]}
                  </span>
                  <span className="font-medium">{r.title}</span>
                  {r.period && (
                    <span className="text-xs text-slate-500 ml-2">{r.period}</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <span className="text-xs text-slate-400">
                    {new Date(r.createdAt).toLocaleString('zh-TW')}
                  </span>
                  <button
                    onClick={() => delReading(r.id)}
                    className="text-xs text-red-500 hover:text-red-700"
                  >
                    刪除
                  </button>
                </div>
              </div>
              <pre className="whitespace-pre-wrap text-slate-700 font-sans">
                {r.interpretationMd}
              </pre>
              {r.modelUsed && (
                <p className="text-xs text-slate-400 mt-1">模型: {r.modelUsed}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// === 命盤資料視圖(根據 type 顯示) ===

function ChartDataView({ type, data }: { type: ChartType; data: unknown }) {
  if (type === 'bazi') return <BaziView data={data as BaziChartData} />;
  if (type === 'ziwei') return <ZiweiView data={data as ZiweiChartData} />;
  return <AstrologyView data={data as AstrologyChartData} />;
}

function PillarCell({ p, label }: { p: BaziChartData['pillars']['year']; label: string }) {
  return (
    <div className="border border-slate-200 rounded p-3 bg-white">
      <p className="text-xs text-slate-500 mb-1">{label}</p>
      <div className="flex gap-1 text-2xl font-serif">
        <span className="text-slate-900">{p.stem}</span>
        <span className="text-amber-700">{p.branch}</span>
      </div>
      <p className="text-xs text-slate-500 mt-1">{p.nayin}</p>
      <p className="text-xs">
        <span className="text-slate-500">{p.stemElement}/{p.branchElement}</span>
      </p>
      {p.hiddenStems.length > 0 && (
        <p className="text-xs text-slate-500">藏:{p.hiddenStems.join(' ')}</p>
      )}
      <p className="text-xs text-slate-500 mt-1">
        天干:{p.shishenGan || '—'} / 地支:{p.shishenZhi || '—'}
      </p>
    </div>
  );
}

function BaziView({ data }: { data: BaziChartData }) {
  return (
    <div className="space-y-3">
      <div className="bg-slate-50 rounded p-3 text-sm">
        <p>
          <span className="text-slate-500">日主:</span>{' '}
          <span className="font-semibold">{data.dayMaster}</span>
          <span className="text-slate-500"> ({data.dayMasterElement} · {data.dayMasterYinYang})</span>
        </p>
        <p>
          <span className="text-slate-500">八字:</span>{' '}
          <code className="font-mono">{data.baziString}</code>
        </p>
        <p>
          <span className="text-slate-500">農曆:</span>{' '}
          {data.lunar.yearInChinese}年 {data.lunar.monthInChinese}月 {data.lunar.dayInChinese}日
          {' '}({data.lunar.yearShengXiao}年)
        </p>
        <p>
          <span className="text-slate-500">五行:</span>{' '}
          {Object.entries(data.wuXing).map(([k, v]) => `${k} ${v}`).join(' · ')}
          {data.wuXingMissing.length > 0 && (
            <span className="ml-2 text-red-600">缺:{data.wuXingMissing.join(' ')}</span>
          )}
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <PillarCell p={data.pillars.year} label="年柱" />
        <PillarCell p={data.pillars.month} label="月柱" />
        <PillarCell p={data.pillars.day} label="日柱" />
        <PillarCell p={data.pillars.hour} label="時柱" />
      </div>

      <div>
        <h4 className="font-semibold text-sm mb-2">
          大運 ({data.luckCycle.isForward ? '順' : '逆'}) 起運 {data.luckCycle.startAge} 歲 (
          {data.luckCycle.startYear})
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="text-left p-1">年齡</th>
                <th className="text-left p-1">西元</th>
                <th className="text-left p-1">干支</th>
              </tr>
            </thead>
            <tbody>
              {data.luckCycle.decades.map((d) => (
                <tr key={d.startYear} className="border-t border-slate-100">
                  <td className="p-1 text-slate-500">
                    {d.startAge}-{d.endAge}
                  </td>
                  <td className="p-1 text-slate-500">
                    {d.startYear}-{d.endYear}
                  </td>
                  <td className="p-1 font-mono">{d.ganZhi}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function ZiweiView({ data }: { data: ZiweiChartData }) {
  return (
    <div className="space-y-3">
      <div className="bg-slate-50 rounded p-3 text-sm">
        <p>
          <span className="text-slate-500">五行局:</span>{' '}
          <span className="font-semibold">{data.fiveElementsClass}</span>
        </p>
        <p>
          <span className="text-slate-500">命主:</span> {data.soul} ({data.earthlyBranchOfSoulPalace})
        </p>
        <p>
          <span className="text-slate-500">身主:</span> {data.body} ({data.earthlyBranchOfBodyPalace})
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {data.palaces.map((p) => (
          <div
            key={p.index}
            className={`border rounded p-3 text-sm ${
              p.isOriginalPalace
                ? 'border-amber-400 bg-amber-50'
                : p.isBodyPalace
                  ? 'border-emerald-400 bg-emerald-50'
                  : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold">
                {p.name}{' '}
                {p.isOriginalPalace && <span className="text-xs text-amber-700">[命]</span>}
                {p.isBodyPalace && <span className="text-xs text-emerald-700">[身]</span>}
              </span>
              <span className="text-xs text-slate-500 font-mono">
                {p.heavenlyStem}{p.earthlyBranch}
              </span>
            </div>
            {p.majorStars.length > 0 && (
              <p className="text-slate-800">
                {p.majorStars.map((s) => (
                  <span key={s.name} className="mr-1">
                    {s.name}
                    {s.brightness && (
                      <span className="text-xs text-slate-500">({s.brightness})</span>
                    )}
                    {s.mutagen && <span className="text-xs text-amber-600">{s.mutagen}</span>}
                  </span>
                ))}
              </p>
            )}
            {p.minorStars.length > 0 && (
              <p className="text-xs text-slate-500">
                輔:{p.minorStars.map((s) => s.name).join(' ')}
              </p>
            )}
            {p.adjectiveStars.length > 0 && (
              <p className="text-xs text-slate-400">
                雜:{p.adjectiveStars.map((s) => s.name).join(' ')}
              </p>
            )}
            <p className="text-xs text-slate-500 mt-1">長生:{p.changsheng}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function AstrologyView({ data }: { data: AstrologyChartData }) {
  return (
    <div className="space-y-3">
      <div className="bg-slate-50 rounded p-3 text-sm">
        <p>
          <span className="text-slate-500">上升:</span>{' '}
          <span className="font-semibold">{data.ascendant.sign}</span>{' '}
          {data.ascendant.signDegree.toFixed(1)}°
        </p>
        <p>
          <span className="text-slate-500">天頂:</span> {data.midheaven.sign}{' '}
          {data.midheaven.signDegree.toFixed(1)}°
        </p>
        <p>
          <span className="text-slate-500">太陽:</span> {data.sunSign}
        </p>
      </div>

      <div>
        <h4 className="font-semibold text-sm mb-2">行星位置</h4>
        <table className="w-full text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="text-left p-1">行星</th>
              <th className="text-left p-1">星座</th>
              <th className="text-right p-1">度數</th>
              <th className="text-right p-1">宮</th>
              <th className="text-left p-1">備註</th>
            </tr>
          </thead>
          <tbody>
            {data.planets.map((p) => (
              <tr key={p.key} className="border-t border-slate-100">
                <td className="p-1">{p.label}</td>
                <td className="p-1">{p.sign}</td>
                <td className="p-1 text-right font-mono">{p.signDegree.toFixed(1)}°</td>
                <td className="p-1 text-right">{p.house ?? '—'}</td>
                <td className="p-1">
                  {p.isRetrograde && <span className="text-xs text-amber-600">逆行</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <h4 className="font-semibold text-sm mb-2">宮位</h4>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-1 text-xs">
          {data.houses.map((h) => (
            <div key={h.id} className="border border-slate-200 rounded p-2">
              <span className="font-semibold">第{h.id}宮</span>{' '}
              <span className="text-slate-500">{h.sign}</span>
            </div>
          ))}
        </div>
      </div>

      {data.aspects.length > 0 && (
        <div>
          <h4 className="font-semibold text-sm mb-2">主要相位 ({data.aspects.length})</h4>
          <ul className="text-xs space-y-1 max-h-48 overflow-y-auto">
            {data.aspects.slice(0, 30).map((a, i) => (
              <li key={i} className="text-slate-600">
                {a.point1} <span className="text-amber-600">{a.aspect}</span> {a.point2}(
                {a.orb.toFixed(1)}°)
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
