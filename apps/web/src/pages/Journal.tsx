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
  const [syncing, setSyncing] = useState(false);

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

  const handleSync = async () => {
    try {
      setSyncing(true);
      await api('/api/journal/sync-external', { method: 'POST' });
      alert('已在背景啟動外部日記同步，系統正非同步生成向量索引(Embeddings)，請稍候 1-2 分鐘並重新整理頁面。');
    } catch (err) {
      alert('同步失敗: ' + String(err));
    } finally {
      setSyncing(false);
      reload();
    }
  };

  useEffect(() => {
    reload();
  }, [q, mode]);

  // 切換 dev user 後自動重新載入(避免手動 F5)
  useEffect(() => {
    const handler = () => reload();
    window.addEventListener('erp:devuser-changed', handler);
    return () => window.removeEventListener('erp:devuser-changed', handler);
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
        <h2 className="text-xl font-bold text-slate-800">日記</h2>
        <div className="flex items-center gap-2">
          <div className="flex border border-slate-200 rounded-lg overflow-hidden text-sm bg-white">
            <button
              onClick={() => setMode('keyword')}
              className={`px-3 py-1.5 font-medium transition-colors ${
                mode === 'keyword' ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              關鍵字
            </button>
            <button
              onClick={() => setMode('semantic')}
              className={`px-3 py-1.5 font-medium transition-colors ${
                mode === 'semantic' ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              語意
            </button>
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={mode === 'semantic' ? '語意搜尋(需 Workers AI 啟用)...' : '搜尋內容...'}
            className="input w-48"
          />
          <button
            onClick={handleSync}
            disabled={syncing}
            className="btn-secondary flex items-center gap-1.5"
          >
            <svg className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.253 8H18.2" />
            </svg>
            {syncing ? '同步中...' : '同步外部日記'}
          </button>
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
            className="btn-primary"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            新增
          </button>
        </div>
      </div>

      {editing && <Editor entry={editing} onSave={save} onCancel={() => setEditing(null)} />}

      {mode === 'semantic' && q ? (
        <div className="space-y-3">
          {semanticHits.length === 0 && (
            <div className="card p-8 text-center text-slate-400 text-sm">
              沒有符合的日記(可能 Vectorize 尚未同步)
            </div>
          )}
          {semanticHits.map((h) => (
            <article
              key={h.id}
              className="card p-4 animate-slide-up"
            >
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-mono text-sm text-slate-500">{h.title}</h3>
                <span className="badge bg-amber-50 text-amber-700">
                  score {(h.score * 100).toFixed(0)}%
                </span>
              </div>
              <p className="text-sm text-slate-700 whitespace-pre-wrap">{excerpt(h.snippet, 300)}</p>
              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => del(h.id)}
                  className="btn-danger text-xs"
                >
                  刪除
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {entries.length === 0 && (
            <div className="card p-8 text-center text-slate-400 text-sm">
              沒有日記
            </div>
          )}
          {entries.map((e) => (
            <article
              key={e.id}
              className="card p-4 animate-slide-up"
            >
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-mono text-sm text-slate-500">{e.date}</h3>
                <div className="flex gap-1">
                  {e.tags.map((t) => (
                    <span
                      key={t}
                      className="badge bg-slate-100 text-slate-600"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
              <p className="text-sm text-slate-700 whitespace-pre-wrap">
                {editing?.id === e.id ? editing.contentMd : excerpt(e.contentMd, 300)}
              </p>
              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => setEditing(e)}
                  className="btn-ghost text-xs"
                >
                  編輯
                </button>
                <button
                  onClick={() => del(e.id)}
                  className="btn-danger text-xs"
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
    <div className="card p-5 border-brand-200 bg-brand-50/20 animate-slide-up space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="label">日期</span>
          <input
            type="date"
            value={draft.date}
            onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            className="input"
          />
        </label>
        <label className="block">
          <span className="label">標籤</span>
          <input
            type="text"
            placeholder="逗號分隔"
            value={draft.tags.join(', ')}
            onChange={(e) =>
              setDraft({ ...draft, tags: e.target.value.split(',').map((t) => t.trim()) })
            }
            className="input"
          />
        </label>
      </div>
      <label className="block">
        <span className="label">內容</span>
        <textarea
          value={draft.contentMd}
          onChange={(e) => setDraft({ ...draft, contentMd: e.target.value })}
          rows={8}
          className="input font-mono resize-y"
          placeholder="Markdown 內容..."
        />
      </label>
      <div className="flex gap-2 justify-end pt-1">
        <button onClick={onCancel} className="btn-secondary">
          取消
        </button>
        <button onClick={() => onSave(draft)} className="btn-primary">
          儲存
        </button>
      </div>
    </div>
  );
}
