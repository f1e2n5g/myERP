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
            + 新增解讀
          </button>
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
