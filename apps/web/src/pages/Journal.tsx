import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { excerpt } from '../lib/markdown';
import type { JournalEntry, SearchHit } from '@erp/types';

export default function Journal() {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [semanticHits, setSemanticHits] = useState<SearchHit[]>([]);
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<'keyword' | 'semantic'>('keyword');
  const [editing, setEditing] = useState<JournalEntry | null>(null);

  const reload = () => {
    const params = new URLSearchParams();
    if (q) {
      params.set('q', q);
      if (mode === 'semantic') params.set('semantic', 'true');
    }
    const qs = params.toString();
    api<{ data: JournalEntry[] | SearchHit[]; mode: 'keyword' | 'semantic' }>(
      `/api/journal${qs ? `?${qs}` : ''}`,
    ).then((r) => {
      if (r.mode === 'semantic') {
        setSemanticHits(r.data as SearchHit[]);
        setEntries([]);
      } else {
        setEntries(r.data as JournalEntry[]);
        setSemanticHits([]);
      }
    });
  };

  useEffect(() => {
    reload();
  }, [q, mode]);

  const save = async (e: JournalEntry) => {
    if (e.id) {
      await api(`/api/journal/${e.id}`, { method: 'PATCH', body: JSON.stringify(e) });
    } else {
      await api('/api/journal', { method: 'POST', body: JSON.stringify(e) });
    }
    setEditing(null);
    reload();
  };

  const del = async (id: string) => {
    if (!confirm('刪除此日記?')) return;
    await api(`/api/journal/${id}`, { method: 'DELETE' });
    reload();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-2xl font-semibold">日記</h2>
        <div className="flex items-center gap-2">
          <div className="flex border border-slate-200 rounded-md overflow-hidden text-sm">
            <button
              onClick={() => setMode('keyword')}
              className={`px-2 py-1.5 ${mode === 'keyword' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
            >
              關鍵字
            </button>
            <button
              onClick={() => setMode('semantic')}
              className={`px-2 py-1.5 ${mode === 'semantic' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
            >
              語意
            </button>
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={mode === 'semantic' ? '語意搜尋(需 Workers AI 啟用)...' : '搜尋內容...'}
            className="border border-slate-200 rounded-md px-3 py-1.5 text-sm"
          />
          <button
            onClick={() =>
              setEditing({
                id: '',
                date: new Date().toISOString().slice(0, 10),
                contentMd: '',
                mood: null,
                weather: null,
                tags: [],
                createdAt: '',
                updatedAt: '',
              })
            }
            className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded-md"
          >
            + 新增
          </button>
        </div>
      </div>

      {editing && <Editor entry={editing} onSave={save} onCancel={() => setEditing(null)} />}

      {mode === 'semantic' && q ? (
        <div className="space-y-2">
          {semanticHits.length === 0 && (
            <p className="text-slate-500 text-sm">沒有符合的日記(可能 Vectorize 尚未同步)</p>
          )}
          {semanticHits.map((h) => (
            <article
              key={h.id}
              className="bg-white border border-slate-200 rounded-lg p-4"
            >
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-mono text-sm text-slate-500">{h.title}</h3>
                <span className="text-xs px-1.5 py-0.5 bg-amber-50 text-amber-700 rounded">
                  score {(h.score * 100).toFixed(0)}%
                </span>
              </div>
              <p className="text-sm whitespace-pre-wrap">{excerpt(h.snippet, 300)}</p>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => del(h.id)}
                  className="text-xs text-red-500 hover:text-red-700"
                >
                  刪除
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {entries.length === 0 && <p className="text-slate-500 text-sm">沒有日記</p>}
          {entries.map((e) => (
            <article
              key={e.id}
              className="bg-white border border-slate-200 rounded-lg p-4"
            >
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-mono text-sm text-slate-500">{e.date}</h3>
                <div className="flex gap-1">
                  {e.tags.map((t) => (
                    <span
                      key={t}
                      className="text-xs px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
              <p className="text-sm whitespace-pre-wrap">
                {editing?.id === e.id ? editing.contentMd : excerpt(e.contentMd, 300)}
              </p>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setEditing(e)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  編輯
                </button>
                <button
                  onClick={() => del(e.id)}
                  className="text-xs text-red-500 hover:text-red-700"
                >
                  刪除
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function Editor({
  entry,
  onSave,
  onCancel,
}: {
  entry: JournalEntry;
  onSave: (e: JournalEntry) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(entry);
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-2">
      <input
        type="date"
        value={draft.date}
        onChange={(e) => setDraft({ ...draft, date: e.target.value })}
        className="border border-slate-200 rounded px-2 py-1 text-sm"
      />
      <input
        type="text"
        placeholder="標籤(逗號分隔)"
        value={draft.tags.join(', ')}
        onChange={(e) =>
          setDraft({ ...draft, tags: e.target.value.split(',').map((t) => t.trim()) })
        }
        className="border border-slate-200 rounded px-2 py-1 text-sm w-full"
      />
      <textarea
        value={draft.contentMd}
        onChange={(e) => setDraft({ ...draft, contentMd: e.target.value })}
        rows={8}
        className="w-full border border-slate-200 rounded px-2 py-1 text-sm font-mono"
        placeholder="Markdown 內容..."
      />
      <div className="flex gap-2">
        <button
          onClick={() => onSave(draft)}
          className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded-md"
        >
          儲存
        </button>
        <button
          onClick={onCancel}
          className="px-3 py-1.5 text-sm text-slate-600"
        >
          取消
        </button>
      </div>
    </div>
  );
}
