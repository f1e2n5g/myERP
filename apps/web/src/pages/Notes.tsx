import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { excerpt } from '../lib/markdown';
import type { Note, SearchHit } from '@erp/types';

export default function Notes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [semanticHits, setSemanticHits] = useState<SearchHit[]>([]);
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<'keyword' | 'semantic'>('keyword');
  const [editing, setEditing] = useState<Note | null>(null);

  const reload = () => {
    const params = new URLSearchParams();
    if (q) {
      params.set('q', q);
      if (mode === 'semantic') params.set('semantic', 'true');
    }
    const qs = params.toString();
    api<{ data: Note[] | SearchHit[]; mode: 'keyword' | 'semantic' }>(
      `/api/notes${qs ? `?${qs}` : ''}`,
    ).then((r) => {
      if (r.mode === 'semantic') {
        setSemanticHits(r.data as SearchHit[]);
        setNotes([]);
      } else {
        setNotes(r.data as Note[]);
        setSemanticHits([]);
      }
    });
  };
  useEffect(() => {
    reload();
  }, [q, mode]);

  const save = async (n: Note) => {
    if (n.id) {
      await api(`/api/notes/${n.id}`, { method: 'PATCH', body: JSON.stringify(n) });
    } else {
      await api('/api/notes', { method: 'POST', body: JSON.stringify(n) });
    }
    setEditing(null);
    reload();
  };

  const del = async (id: string) => {
    if (!confirm('刪除此筆記?')) return;
    await api(`/api/notes/${id}`, { method: 'DELETE' });
    reload();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-2xl font-semibold">筆記</h2>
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
            placeholder={mode === 'semantic' ? '語意搜尋...' : '搜尋標題/內容...'}
            className="border border-slate-200 rounded-md px-3 py-1.5 text-sm"
          />
          <button
            onClick={() =>
              setEditing({
                id: '',
                title: '',
                contentMd: '',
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

      {editing && <Editor note={editing} onSave={save} onCancel={() => setEditing(null)} />}

      {mode === 'semantic' && q ? (
        <div className="grid gap-3 md:grid-cols-2">
          {semanticHits.length === 0 && (
            <p className="text-slate-500 text-sm col-span-2">
              沒有符合的筆記(可能 Vectorize 尚未同步)
            </p>
          )}
          {semanticHits.map((h) => (
            <article
              key={h.id}
              className="bg-white border border-slate-200 rounded-lg p-4"
            >
              <div className="flex items-center justify-between mb-1">
                <h3 className="font-semibold">{h.title || '(無標題)'}</h3>
                <span className="text-xs px-1.5 py-0.5 bg-amber-50 text-amber-700 rounded">
                  score {(h.score * 100).toFixed(0)}%
                </span>
              </div>
              <p className="text-sm text-slate-600">{excerpt(h.snippet, 200)}</p>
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
        <div className="grid gap-3 md:grid-cols-2">
          {notes.length === 0 && <p className="text-slate-500 text-sm">沒有筆記</p>}
          {notes.map((n) => (
            <article
              key={n.id}
              className="bg-white border border-slate-200 rounded-lg p-4"
            >
              <h3 className="font-semibold mb-1">{n.title || '(無標題)'}</h3>
              <p className="text-xs text-slate-500 mb-2">
                {new Date(n.updatedAt).toLocaleString('zh-TW')}
              </p>
              <p className="text-sm text-slate-600">{excerpt(n.contentMd, 200)}</p>
              <div className="flex gap-1 mt-2">
                {n.tags.map((t) => (
                  <span
                    key={t}
                    className="text-xs px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded"
                  >
                    {t}
                  </span>
                ))}
              </div>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setEditing(n)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  編輯
                </button>
                <button
                  onClick={() => del(n.id)}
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
  note,
  onSave,
  onCancel,
}: {
  note: Note;
  onSave: (n: Note) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(note);
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-2">
      <input
        type="text"
        placeholder="標題"
        value={draft.title}
        onChange={(e) => setDraft({ ...draft, title: e.target.value })}
        className="w-full border border-slate-200 rounded px-2 py-1 text-sm"
      />
      <input
        type="text"
        placeholder="標籤(逗號分隔)"
        value={draft.tags.join(', ')}
        onChange={(e) =>
          setDraft({ ...draft, tags: e.target.value.split(',').map((t) => t.trim()) })
        }
        className="w-full border border-slate-200 rounded px-2 py-1 text-sm w-full"
      />
      <textarea
        value={draft.contentMd}
        onChange={(e) => setDraft({ ...draft, contentMd: e.target.value })}
        rows={10}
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
