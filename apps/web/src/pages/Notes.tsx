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
        <h2 className="text-xl font-bold text-slate-800">筆記</h2>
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
            placeholder={mode === 'semantic' ? '語意搜尋...' : '搜尋標題/內容...'}
            className="input w-48"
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
            className="btn-primary"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            新增
          </button>
        </div>
      </div>

      {editing && <Editor note={editing} onSave={save} onCancel={() => setEditing(null)} />}

      {mode === 'semantic' && q ? (
        <div className="grid gap-3 md:grid-cols-2">
          {semanticHits.length === 0 && (
            <div className="card p-8 text-center text-slate-400 text-sm col-span-2">
              沒有符合的筆記(可能 Vectorize 尚未同步)
            </div>
          )}
          {semanticHits.map((h) => (
            <article
              key={h.id}
              className="card p-4 animate-slide-up"
            >
              <div className="flex items-center justify-between mb-1">
                <h3 className="font-semibold text-slate-800">{h.title || '(無標題)'}</h3>
                <span className="badge bg-amber-50 text-amber-700">
                  score {(h.score * 100).toFixed(0)}%
                </span>
              </div>
              <p className="text-sm text-slate-600">{excerpt(h.snippet, 200)}</p>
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
        <div className="grid gap-3 md:grid-cols-2">
          {notes.length === 0 && (
            <div className="card p-8 text-center text-slate-400 text-sm col-span-2">
              沒有筆記
            </div>
          )}
          {notes.map((n) => (
            <article
              key={n.id}
              className="card p-4 animate-slide-up"
            >
              <h3 className="font-semibold text-slate-800 mb-1">{n.title || '(無標題)'}</h3>
              <p className="text-xs text-slate-400 mb-2">
                {new Date(n.updatedAt).toLocaleString('zh-TW')}
              </p>
              <p className="text-sm text-slate-600">{excerpt(n.contentMd, 200)}</p>
              <div className="flex gap-1 mt-2">
                {n.tags.map((t) => (
                  <span
                    key={t}
                    className="badge bg-slate-100 text-slate-600"
                  >
                    {t}
                  </span>
                ))}
              </div>
              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => setEditing(n)}
                  className="btn-ghost text-xs"
                >
                  編輯
                </button>
                <button
                  onClick={() => del(n.id)}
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
    <div className="card p-5 border-brand-200 bg-brand-50/20 animate-slide-up space-y-3">
      <label className="block">
        <span className="label">標題</span>
        <input
          type="text"
          placeholder="標題"
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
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
      <label className="block">
        <span className="label">內容</span>
        <textarea
          value={draft.contentMd}
          onChange={(e) => setDraft({ ...draft, contentMd: e.target.value })}
          rows={10}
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
