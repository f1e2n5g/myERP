import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { FileMeta, FileUploadUrl } from '@erp/types';

export default function Files() {
  const [files, setFiles] = useState<FileMeta[]>([]);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const reload = () =>
    api<{ data: FileMeta[] }>('/api/files').then((r) => setFiles(r.data));
  useEffect(() => {
    reload();
  }, []);

  const onUpload = async (file: File) => {
    setUploading(true);
    setMsg(null);
    try {
      const urlRes = await api<{ data: FileUploadUrl }>('/api/files/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mime: file.type || 'application/octet-stream',
          size: file.size,
        }),
      });
      const putRes = await fetch(urlRes.data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      if (!putRes.ok) throw new Error(`upload failed: ${putRes.status}`);
      setMsg(`已上傳: ${file.name}`);
      reload();
    } catch (e) {
      setMsg(`失敗: ${String(e)}`);
    } finally {
      setUploading(false);
    }
  };

  const del = async (id: string) => {
    if (!confirm('刪除此檔案?')) return;
    await api(`/api/files/${id}`, { method: 'DELETE' });
    reload();
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-800">檔案</h2>
        <div>
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUpload(f);
            }}
          />
          <button
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="btn-primary"
          >
            {uploading ? (
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
            )}
            {uploading ? '上傳中...' : '上傳'}
          </button>
        </div>
      </div>
      {msg && (
        <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-lg text-sm text-slate-700 animate-fade-in">
          {msg}
        </div>
      )}
      <div className="card divide-y divide-slate-100">
        {files.length === 0 && (
          <div className="p-8 text-center text-slate-400 text-sm">
            尚未上傳任何檔案
          </div>
        )}
        {files.map((f) => (
          <div key={f.id} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50/50 transition-colors">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-brand-50 flex items-center justify-center text-brand-600 text-sm">
                📄
              </div>
              <div>
                <p className="font-medium text-sm text-slate-800">{f.filename}</p>
                <p className="text-xs text-slate-400">
                  {f.mime} · {formatSize(f.size)} · {f.createdAt}
                </p>
              </div>
            </div>
            <button
              onClick={() => del(f.id)}
              className="btn-danger text-xs"
            >
              刪除
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
