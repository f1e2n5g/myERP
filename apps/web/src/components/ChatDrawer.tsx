import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  toolCalls?: Array<{ name: string; args: Record<string, unknown> }> | null;
}

export default function ChatDrawer() {
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    if (!conversationId || conversationId.trim() === '') {
      setMessages([]);
      return;
    }
    let cancelled = false;
    api<{ data: Message[] }>(`/api/chat/conversations/${conversationId}/messages`)
      .then((r) => {
        if (!cancelled) setMessages(r.data);
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [open, conversationId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 9999, behavior: 'smooth' });
  }, [messages]);

  const send = async () => {
    if (!input.trim() || sending) return;
    setError(null);
    setSending(true);
    const userMsg: Message = {
      id: `tmp-${Date.now()}`,
      role: 'user',
      content: input,
    };
    setMessages((m) => [...m, userMsg]);
    const text = input;
    setInput('');
    try {
      const res = await api<{
        data: { conversationId: string; reply: string; toolCalls: unknown[] };
      }>('/api/chat', {
        method: 'POST',
        body: JSON.stringify({ conversationId: conversationId ?? undefined, userMessage: text }),
      });
      const newConvId = res.data.conversationId;
      if (!newConvId) {
        // API key 未設定或後端錯誤，直接顯示 reply
        const replyMsg: Message = {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: res.data.reply || '⚠️ 助理未回應，請確認 API Key 已設定並重啟 wrangler dev。',
        };
        setMessages((m) => [...m, replyMsg]);
        return;
      }
      setConversationId(newConvId);
      // 重新載入（取得完整 assistant + tool 訊息）
      const ms = await api<{ data: Message[] }>(
        `/api/chat/conversations/${newConvId}/messages`,
      );
      setMessages(ms.data);
    } catch (e) {
      setError(String(e));
    } finally {
      setSending(false);
    }
  };

  const startNew = () => {
    setConversationId(null);
    setMessages([]);
  };

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-6 w-14 h-14 rounded-full bg-slate-900 text-white shadow-lg hover:bg-slate-800 flex items-center justify-center text-xl z-50"
          aria-label="開啟 AI 助理"
        >
          💬
        </button>
      )}

      {open && (
        <div className="fixed inset-y-0 right-0 w-96 max-w-full bg-white border-l border-slate-200 shadow-xl flex flex-col z-50">
          <div className="flex items-center justify-between p-3 border-b border-slate-200">
            <h3 className="font-semibold">AI 助理</h3>
            <div className="flex gap-2">
              <button
                onClick={startNew}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                新對話
              </button>
              <button
                onClick={() => setOpen(false)}
                className="text-slate-500 hover:text-slate-900"
                aria-label="關閉"
              >
                ✕
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-2">
            {messages.length === 0 && (
              <p className="text-sm text-slate-500 text-center mt-8">
                問我關於你財務、部位、風險的問題。<br />
                (例如:「我現在總淨值多少?」)
              </p>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                className={`p-2 rounded-lg text-sm ${
                  m.role === 'user'
                    ? 'bg-slate-100 ml-8'
                    : m.role === 'assistant'
                      ? 'bg-blue-50 mr-8'
                      : m.role === 'tool'
                        ? 'bg-amber-50 text-xs text-amber-800 font-mono'
                        : 'bg-slate-50'
                }`}
              >
                {m.role === 'tool' ? (
                  <details>
                    <summary>🔧 工具回傳</summary>
                    <pre className="text-xs mt-1 whitespace-pre-wrap break-all">
                      {m.content.slice(0, 500)}
                      {m.content.length > 500 ? '...' : ''}
                    </pre>
                  </details>
                ) : (
                  <>
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    {m.toolCalls && m.toolCalls.length > 0 && (
                      <div className="mt-1 text-xs text-slate-500">
                        呼叫:{m.toolCalls.map((tc) => tc.name).join(', ')}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
            {sending && (
              <p className="text-sm text-slate-400">思考中...</p>
            )}
            {error && (
              <p className="text-xs text-red-600 p-2 bg-red-50 rounded">{error}</p>
            )}
          </div>

          <div className="p-3 border-t border-slate-200 flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="輸入訊息..."
              className="flex-1 border border-slate-200 rounded-md px-3 py-2 text-sm"
              disabled={sending}
            />
            <button
              onClick={send}
              disabled={sending || !input.trim()}
              className="px-4 py-2 bg-slate-900 text-white text-sm rounded-md disabled:opacity-50"
            >
              送出
            </button>
          </div>
        </div>
      )}
    </>
  );
}
