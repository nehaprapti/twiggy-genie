import { useMemo, useRef, useEffect, useState, type FormEvent } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import {
  Send,
  Sparkles,
  Wrench,
  ChevronDown,
  ChevronRight,
  Loader2,
  Bot,
  User as UserIcon,
} from 'lucide-react';
import { apiUrl, type UserProfile } from '../lib/api';

interface GenieChatProps {
  token: string;
  user: UserProfile;
  onTurnComplete: () => Promise<void>;
}

const SUGGESTIONS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'Show me top-rated restaurants near me',
  'Get me a light lunch within my budget',
  'What is in my cart right now?',
];

function ToolCallBadge({ part }: { part: Record<string, unknown> }) {
  const [open, setOpen] = useState(false);
  const type = String(part.type || '');
  const toolName = type.replace(/^tool-/, '');
  const state = String(part.state || 'running');
  const isError = state === 'output-error';
  const isDone = state === 'output-available' || isError;

  return (
    <div className="my-1.5 rounded-xl border border-slate-200 bg-slate-50/90 overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-slate-100/80 transition text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isDone ? (
            <Wrench
              className={`w-3.5 h-3.5 shrink-0 ${
                isError ? 'text-red-500' : 'text-orange-500'
              }`}
            />
          ) : (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500 shrink-0" />
          )}
          <span className="font-mono font-semibold text-slate-700 truncate">
            {toolName}
          </span>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
              isError
                ? 'bg-red-100 text-red-700'
                : isDone
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-amber-100 text-amber-700'
            }`}
          >
            {isError ? 'blocked/error' : isDone ? 'done' : 'calling...'}
          </span>
        </div>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        )}
      </button>

      {open && (
        <div className="border-t border-slate-200 px-3 py-2 bg-white space-y-2 max-h-56 overflow-y-auto">
          {part.input !== undefined && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                Input
              </p>
              <pre className="text-[11px] font-mono text-slate-700 whitespace-pre-wrap break-all bg-slate-50 p-2 rounded-lg">
                {JSON.stringify(part.input, null, 2)}
              </pre>
            </div>
          )}
          {part.output !== undefined && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                Output
              </p>
              <pre className="text-[11px] font-mono text-slate-700 whitespace-pre-wrap break-all bg-slate-50 p-2 rounded-lg">
                {typeof part.output === 'string'
                  ? part.output
                  : JSON.stringify(part.output, null, 2)}
              </pre>
            </div>
          )}
          {part.errorText !== undefined && (
            <div className="text-[11px] font-mono text-red-600 bg-red-50 p-2 rounded-lg">
              {String(part.errorText)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function GenieChat({ token, user, onTurnComplete }: GenieChatProps) {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: apiUrl('/api/chat'),
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
    [token]
  );

  const { messages, sendMessage, status, error } = useChat({
    transport,
    onFinish: () => {
      onTurnComplete().catch(() => {});
    },
  });

  const isLoading = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, status]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || isLoading) return;
    setInput('');
    await sendMessage({ text });
  };

  const handleSuggestion = async (text: string) => {
    if (isLoading) return;
    await sendMessage({ text });
  };

  return (
    <div className="flex flex-col h-full rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-gradient-to-r from-orange-50/80 to-white">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center text-white shadow-xs">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Twiggy Genie</h2>
            <p className="text-[11px] text-slate-500">
              MCP-powered assistant · {user.city} · {user.diet}
              {user.allergens.length > 0 ? ` · no ${user.allergens.join(', ')}` : ''}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Guardrails Active
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center py-8 px-4">
            <div className="w-14 h-14 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mb-4">
              <Sparkles className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              What are you craving, {user.name.split(' ')[0]}?
            </h3>
            <p className="text-sm text-slate-500 max-w-md mt-1">
              I search real restaurants via MCP, block unsafe dishes automatically, and
              always confirm before placing an order.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-6 w-full max-w-lg">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleSuggestion(s)}
                  className="text-left rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-orange-50 hover:border-orange-300 px-3.5 py-2.5 text-xs font-medium text-slate-700 transition"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => {
          const isUser = m.role === 'user';
          return (
            <div
              key={m.id}
              className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && (
                <div className="w-7 h-7 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  isUser
                    ? 'bg-orange-500 text-white rounded-br-sm'
                    : 'bg-slate-100/80 text-slate-800 rounded-bl-sm border border-slate-200/60'
                }`}
              >
                {m.parts.map((part, idx) => {
                  if (part.type === 'text') {
                    return (
                      <div key={idx} className="whitespace-pre-wrap break-words">
                        {part.text}
                      </div>
                    );
                  }
                  if (part.type.startsWith('tool-')) {
                    return (
                      <ToolCallBadge
                        key={idx}
                        part={part as unknown as Record<string, unknown>}
                      />
                    );
                  }
                  return null;
                })}
              </div>

              {isUser && (
                <div className="w-7 h-7 rounded-lg bg-slate-800 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <UserIcon className="w-4 h-4" />
                </div>
              )}
            </div>
          );
        })}

        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 pl-10">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500" />
            <span>Genie is thinking...</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error.message}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-slate-100 bg-white flex items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Genie for food, edit your cart, or confirm an order..."
          disabled={isLoading}
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm focus:bg-white focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          className="inline-flex items-center justify-center rounded-xl bg-orange-500 px-4 py-2.5 text-white font-semibold hover:bg-orange-600 disabled:opacity-40 transition shadow-xs"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
