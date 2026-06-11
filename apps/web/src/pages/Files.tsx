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
      // 1. 取得 upload URL
      const urlRes = await api<{ data: FileUploadUrl }>('/api/files/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mime: file.type || 'application/octet-stream',
          size: file.size,
        }),
      });
      // 2. PUT binary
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-semibold">檔案</h2>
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
            className="px-3 py-1.5 bg-slate-900 text-white text-sm rounded-md disabled:opacity-50"
          >
            {uploading ? '上傳中...' : '+ 上傳'}
          </button>
        </div>
      </div>
      {msg && (
        <div className="p-2 bg-slate-50 border border-slate-200 rounded text-sm">{msg}</div>
      )}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        {files.length === 0 && (
          <p className="p-6 text-center text-slate-400 text-sm">尚未上傳任何檔案</p>
        )}
        {files.map((f) => (
          <div key={f.id} className="p-3 flex items-center justify-between">
            <div>
              <p className="font-medium text-sm">{f.filename}</p>
              <p className="text-xs text-slate-500">
                {f.mime} · {(f.size / 1024).toFixed(1)} KB · {f.createdAt}
              </p>
            </div>
            <button
              onClick={() => del(f.id)}
              className="text-xs text-red-500 hover:text-red-700"
            >
              刪除
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
