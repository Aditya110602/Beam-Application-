'use client';

import { useMutation } from '@tanstack/react-query';
import { Bot, Send, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { Badge } from '@/components/ui/primitives';

interface ChatItem {
  role: 'user' | 'assistant';
  text: string;
  tools?: string[];
}

export function AiAssistantWidget({ enabled }: { enabled: boolean }) {
  const { user, apiFetch } = useAuth();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'query' | 'summary' | 'workload' | 'draft'>('query');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);

  const askMutation = useMutation({
    mutationFn: (payload: { prompt: string; mode: 'query' | 'summary' | 'workload' | 'draft' }) =>
      apiFetch<{ answer: string; toolsCalled: string[] }>('/ai/query', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.answer, tools: res.toolsCalled },
      ]);
    },
    onError: (err: Error) => {
      setMessages((prev) => [...prev, { role: 'assistant', text: err.message }]);
    },
  });

  if (!enabled || !user?.grants['ai.query']) {
    return null;
  }

  const send = () => {
    const trimmed = prompt.trim();
    if (!trimmed || askMutation.isPending) return;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setPrompt('');
    askMutation.mutate({ prompt: trimmed, mode });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Open OrgFlow AI Assistant"
        className="fixed bottom-6 right-6 z-40 flex h-12 items-center gap-2 rounded-full bg-brand-600 px-4 text-xs font-semibold text-white shadow-lg hover:bg-brand-700"
      >
        <Sparkles className="h-4 w-4" />
        <span>AI Assistant</span>
      </button>

      {open && (
        <div className="fixed bottom-20 right-6 z-50 flex h-[480px] w-[380px] max-w-[calc(100vw-2rem)] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-brand-600" />
              <div>
                <div className="text-xs font-semibold">BeamOptics AI Gateway</div>
                <div className="text-[10px] text-slate-500">Scoped to {user.primaryRoleCode}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex gap-1 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            {(['query', 'summary', 'workload', 'draft'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-lg px-2 py-1 text-[11px] font-medium capitalize ${
                  mode === m
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-indigo-300'
                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {messages.length === 0 && (
              <div className="rounded-xl bg-slate-50 p-3 text-slate-500 dark:bg-slate-800/50">
                Ask about your tasks, deadline risks, production anomalies, or request a draft.
                Replies strictly honor your role &amp; department scope.
              </div>
            )}
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-xl p-3 whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'ml-8 bg-brand-600 text-white'
                    : 'mr-4 bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {m.text}
                {m.tools && m.tools.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {m.tools.map((t) => (
                      <Badge key={t}>{t}</Badge>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-800">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && send()}
              placeholder="Ask within your scope..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-brand-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="button"
              onClick={send}
              disabled={askMutation.isPending}
              className="rounded-xl bg-brand-600 p-2 text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
