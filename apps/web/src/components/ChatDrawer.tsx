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
        const replyMsg: Message = {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: res.data.reply || '助理未回應，請確認 API Key 已設定並重啟 wrangler dev。',
        };
        setMessages((m) => [...m, replyMsg]);
        return;
      }
      setConversationId(newConvId);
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
          className="fixed bottom-6 right-6 w-12 h-12 rounded-full bg-brand-600 text-white shadow-lg
            hover:bg-brand-700 active:bg-brand-800 flex items-center justify-center transition-all duration-200 z-50
            hover:shadow-xl hover:scale-105"
          aria-label="開啟 AI 助理"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
        </button>
      )}

      {open && (
        <div className="fixed inset-y-0 right-0 w-96 max-w-full bg-white border-l border-slate-200/80 shadow-2xl flex flex-col z-50 animate-slide-in">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-brand-600 flex items-center justify-center text-white text-xs font-bold">
                AI
              </div>
              <h3 className="font-semibold text-slate-800">AI 助理</h3>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={startNew}
                className="btn-ghost text-xs px-2 py-1"
              >
                新對話
              </button>
              <button
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="關閉"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 && (
              <div className="text-center mt-12">
                <div className="w-12 h-12 rounded-2xl bg-brand-50 flex items-center justify-center text-brand-600 text-xl mx-auto mb-3">
                  💬
                </div>
                <p className="text-sm text-slate-500 mb-1">問我關於你財務、部位、風險的問題</p>
                <p className="text-xs text-slate-400">例如:「我現在總淨值多少?」</p>
              </div>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                    m.role === 'user'
                      ? 'bg-brand-600 text-white rounded-br-md'
                      : m.role === 'assistant'
                        ? 'bg-slate-100 text-slate-800 rounded-bl-md'
                        : m.role === 'tool'
                          ? 'bg-amber-50 text-xs text-amber-800 font-mono rounded-bl-md border border-amber-200/60'
                          : 'bg-slate-50 text-slate-600 rounded-bl-md'
                  }`}
                >
                  {m.role === 'tool' ? (
                    <details>
                      <summary className="cursor-pointer">工具回傳</summary>
                      <pre className="text-xs mt-1 whitespace-pre-wrap break-all opacity-70">
                        {m.content.slice(0, 500)}
                        {m.content.length > 500 ? '...' : ''}
                      </pre>
                    </details>
                  ) : (
                    <>
                      <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                      {m.toolCalls && m.toolCalls.length > 0 && (
                        <div className="mt-1.5 text-xs opacity-60">
                          呼叫:{m.toolCalls.map((tc) => tc.name).join(', ')}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="bg-slate-100 rounded-2xl rounded-bl-md px-4 py-3">
                  <div className="flex gap-1">
                    <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            )}
            {error && (
              <div className="p-3 bg-red-50 border border-red-200/60 rounded-xl text-xs text-red-600 animate-fade-in">
                {error}
              </div>
            )}
          </div>

          <div className="p-3 border-t border-slate-100">
            <div className="flex gap-2">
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
                className="input flex-1"
                disabled={sending}
              />
              <button
                onClick={send}
                disabled={sending || !input.trim()}
                className="btn-primary px-4"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
