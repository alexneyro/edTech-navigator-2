import React, { useState, useEffect, useRef } from 'react';
import { askAITutor, ChatMessage } from '../services/aiService';
import { incrementTaskAIRequests, logAIDialogPair } from '../services/dbService';
import { AISettings, Lesson, Task } from '../types';
import {
  Send,
  Bot,
  User as UserIcon,
  Loader,
  X,
  Clock,
  AlertCircle,
  Code2,
  PanelRightClose,
} from 'lucide-react';

const COOLDOWN_SECONDS = 15;

const QUICK_PROMPTS = [
  'Помоги составить план',
  'Проверь мой чек-лист',
  'Не понимаю, с чего начать',
] as const;

interface AIChatProps {
  userId: string;
  selectedLesson: Lesson | null;
  activeTask: Task | null;
  settings: AISettings | null;
  isOpen?: boolean;
  onToggleOpen?: (nextOpen: boolean) => void;
  onClearActiveTask?: () => void;
  onAIRequestLogged?: (taskId: string, nextCount: number) => void;
}

function renderInlineFormatted(text: string, isUser: boolean): React.ReactNode[] {
  const tokens = text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className={`px-1.5 py-0.5 rounded font-mono text-[12px] ${
            isUser
              ? 'bg-indigo-700/80 text-indigo-50 border border-indigo-400/30'
              : 'bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-zinc-100 border border-zinc-200/80 dark:border-white/10'
          }`}
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      return (
        <em key={idx} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function renderTextSegment(text: string, isUser: boolean, keyPrefix: string): React.ReactNode {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(
          <li key={`${keyPrefix}-li-${i}`}>
            {renderInlineFormatted(lines[i].trim().replace(/^[-*•]\s+/, ''), isUser)}
          </li>
        );
        i++;
      }
      nodes.push(
        <ul key={`${keyPrefix}-ul-${i}`} className="list-disc pl-4 space-y-0.5 my-1">
          {items}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(
          <li key={`${keyPrefix}-oli-${i}`}>
            {renderInlineFormatted(lines[i].trim().replace(/^\d+\.\s+/, ''), isUser)}
          </li>
        );
        i++;
      }
      nodes.push(
        <ol key={`${keyPrefix}-ol-${i}`} className="list-decimal pl-4 space-y-0.5 my-1">
          {items}
        </ol>
      );
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      nodes.push(
        <p key={`${keyPrefix}-h-${i}`} className="font-semibold my-1">
          {renderInlineFormatted(headingMatch[1], isUser)}
        </p>
      );
      i++;
      continue;
    }

    nodes.push(
      <p key={`${keyPrefix}-p-${i}`} className="whitespace-pre-wrap my-0.5 first:mt-0 last:mb-0">
        {renderInlineFormatted(line, isUser)}
      </p>
    );
    i++;
  }

  return nodes;
}

function ChatMessageContent({ content, isUser }: { content: string; isUser: boolean }) {
  const normalized = (content || '').replace(/\r\n/g, '\n');
  const codeBlockRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = codeBlockRegex.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      const before = normalized.slice(lastIndex, match.index);
      parts.push(
        <React.Fragment key={`txt-${partIdx++}`}>
          {renderTextSegment(before, isUser, `t-${partIdx}`)}
        </React.Fragment>
      );
    }

    const language = (match[1] || '').trim();
    const code = match[2].replace(/\n$/, '');

    parts.push(
      <div
        key={`code-${partIdx++}`}
        className={`my-1.5 rounded-lg overflow-hidden border ${
          isUser
            ? 'bg-indigo-950/75 border-indigo-400/30 text-indigo-50'
            : 'bg-zinc-900 dark:bg-[#0B0F17] border-zinc-800 dark:border-white/10 text-zinc-100'
        }`}
      >
        {language && (
          <div
            className={`px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider border-b ${
              isUser
                ? 'bg-indigo-950/90 border-indigo-400/20 text-indigo-200/80'
                : 'bg-zinc-800/80 dark:bg-white/[0.04] border-zinc-700/80 dark:border-white/10 text-zinc-400'
            }`}
          >
            {language}
          </div>
        )}
        <pre className="p-2.5 overflow-x-auto custom-scrollbar text-[12px] leading-relaxed font-mono">
          <code>{code}</code>
        </pre>
      </div>
    );

    lastIndex = codeBlockRegex.lastIndex;
  }

  if (lastIndex < normalized.length) {
    const rest = normalized.slice(lastIndex);
    parts.push(
      <React.Fragment key={`txt-${partIdx++}`}>
        {renderTextSegment(rest, isUser, `t-${partIdx}`)}
      </React.Fragment>
    );
  }

  return <div className="space-y-0.5 break-words">{parts}</div>;
}

export default function AIChat({
  userId,
  selectedLesson,
  activeTask,
  settings,
  isOpen: controlledIsOpen,
  onToggleOpen,
  onClearActiveTask,
  onAIRequestLogged,
}: AIChatProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalOpen;

  const setOpen = (next: boolean) => {
    if (onToggleOpen) {
      onToggleOpen(next);
    } else {
      setInternalOpen(next);
    }
  };

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, loading]);

  useEffect(() => {
    if (!cooldownUntil) {
      setCooldownSeconds(0);
      return;
    }

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSeconds(remaining);
      if (remaining === 0) {
        setCooldownUntil(null);
      }
    };

    updateRemaining();
    const timer = window.setInterval(updateRemaining, 250);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const startCooldown = () => {
    setCooldownUntil(Date.now() + COOLDOWN_SECONDS * 1000);
    setCooldownSeconds(COOLDOWN_SECONDS);
  };

  const sendMessageText = async (rawMessage: string) => {
    const userMessage = rawMessage.trim();
    if (!userMessage || loading || cooldownSeconds > 0) return;

    setErrorMessage('');
    setInput('');

    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: 'user', content: userMessage },
    ];
    setMessages(nextMessages);
    setLoading(true);

    const targetLessonId = selectedLesson?.id ?? null;
    const targetTaskId = activeTask?.id ?? null;
    const targetTaskStatus = activeTask?.status ?? 'todo';
    const currentAICount = activeTask?.ai_requests_count ?? 0;

    try {
      const reply = await askAITutor({
        messages: nextMessages,
        systemPrompt: settings?.system_prompt || '',
        modelPrimary: settings?.model_primary || '',
        modelFallback: settings?.model_fallback || '',
        hiddenContext:
          selectedLesson?.hidden_context || selectedLesson?.description || '',
        taskTitle: activeTask?.title || '',
        taskStatus: targetTaskStatus,
        subtasks: activeTask?.subtasks || [],
      });

      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
      startCooldown();

      // Digital footprint logging (non-blocking for user chat reply)
      try {
        await logAIDialogPair({
          userId,
          lessonId: targetLessonId,
          taskId: targetTaskId,
          taskStatus: targetTaskStatus,
          userMessage,
          assistantMessage: reply,
        });
      } catch (logError) {
        console.error('Error logging AI dialog to ai_logs:', logError);
      }

      if (targetTaskId) {
        try {
          const nextCount = await incrementTaskAIRequests(
            targetTaskId,
            currentAICount
          );
          onAIRequestLogged?.(targetTaskId, nextCount);
        } catch (counterError) {
          console.error('Error incrementing ai_requests_count:', counterError);
        }
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Не удалось получить ответ от ИИ-наставника.';
      setErrorMessage(message);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMessageText(input);
  };

  const handleQuickPrompt = async (promptText: string) => {
    if (loading || cooldownSeconds > 0) {
      setInput(promptText);
      textareaRef.current?.focus();
      return;
    }
    await sendMessageText(promptText);
  };

  const handleInsertCodeTemplate = () => {
    const template = '```python\n\n```';
    const el = textareaRef.current;

    if (!el) {
      setInput((prev) => (prev ? `${prev}\n${template}` : template));
      return;
    }

    const start = el.selectionStart ?? input.length;
    const end = el.selectionEnd ?? input.length;
    const before = input.slice(0, start);
    const after = input.slice(end);
    const prefix = before && !before.endsWith('\n') ? '\n' : '';
    const nextValue = `${before}${prefix}${template}${after}`;
    const caretPos = before.length + prefix.length + '```python\n'.length;

    setInput(nextValue);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(caretPos, caretPos);
    });
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!loading && cooldownSeconds === 0 && input.trim()) {
        sendMessageText(input);
      }
    }
  };

  const isCoolingDown = cooldownSeconds > 0;
  const isSendDisabled = loading || isCoolingDown || !input.trim();
  const isAIConfigured = Boolean(settings?.model_primary || settings?.system_prompt);
  const showQuickPrompts = messages.length === 0 || Boolean(activeTask);

  return (
    <>
      {/* Mobile backdrop when slide-over drawer is open */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-[1px] z-[90] lg:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Docked collapsible panel on lg+, slide-over drawer on mobile/tablet */}
      <aside
        className={`flex flex-col bg-white dark:bg-zinc-900/95 border-l border-zinc-200/80 dark:border-white/10 transition-all duration-200 ease-out overflow-hidden flex-shrink-0 fixed top-0 right-0 h-screen z-[100] lg:sticky lg:top-14 lg:h-[calc(100vh-56px)] lg:z-20 ${
          isOpen
            ? 'w-80 sm:w-96 lg:w-[348px] xl:w-[368px] translate-x-0 shadow-2xl lg:shadow-none opacity-100'
            : 'w-80 sm:w-96 translate-x-full pointer-events-none lg:w-0 lg:translate-x-0 lg:border-l-0 lg:opacity-0'
        }`}
      >
        <div className="w-80 sm:w-96 lg:w-[348px] xl:w-[368px] h-full flex flex-col">
          {/* Header */}
          <div className="h-[52px] px-4 bg-white dark:bg-zinc-900/95 border-b border-zinc-200/80 dark:border-white/10 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200/70 dark:border-indigo-500/30 rounded-lg flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                <Bot size={15} />
              </div>
              <div className="min-w-0">
                <h3 className="font-semibold text-zinc-900 dark:text-zinc-100 text-[13px] leading-tight">
                  ИИ-наставник
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-tight truncate">
                  {isAIConfigured ? 'Готов помочь' : 'Ожидает настройки'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1.5 hover:bg-zinc-100 dark:hover:bg-white/10 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors shrink-0"
              title="Свернуть панель ИИ-наставника"
              aria-label="Свернуть панель ИИ-наставника"
            >
              <PanelRightClose size={16} className="hidden lg:block" />
              <X size={16} className="lg:hidden" />
            </button>
          </div>

          {/* Context Indicator Bar */}
          <div className="px-4 py-2 bg-zinc-50/90 dark:bg-white/[0.03] border-b border-zinc-200/80 dark:border-white/10 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0 flex-1 truncate">
              <span className="text-zinc-500 dark:text-zinc-400">Контекст: </span>
              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                {activeTask ? activeTask.title : 'Общий вопрос по уроку'}
              </span>
            </div>
            {activeTask && onClearActiveTask && (
              <button
                type="button"
                onClick={onClearActiveTask}
                className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded transition-colors shrink-0"
                title="Переключиться на общий вопрос по уроку"
                aria-label="Сбросить контекст задачи"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F8FAFC] dark:bg-[#0B0F17]/70 custom-scrollbar">
            {messages.length === 0 && (
              <div className="text-center text-zinc-500 dark:text-zinc-400 mt-10 px-4">
                <div className="w-10 h-10 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 flex items-center justify-center mx-auto mb-3 shadow-xs">
                  <Bot size={18} className="text-indigo-600 dark:text-indigo-400" />
                </div>
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Задай вопрос по уроку
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                  Опиши, что уже пробовал сделать, или вставь фрагмент кода через кнопку &lt;/&gt;.
                </p>
              </div>
            )}

            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={idx}
                  className={`flex gap-2 ${isUser ? 'flex-row-reverse' : ''}`}
                >
                  <div
                    className={`w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${
                      isUser
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 text-indigo-600 dark:text-indigo-400'
                    }`}
                  >
                    {isUser ? <UserIcon size={13} /> : <Bot size={13} />}
                  </div>
                  <div
                    className={`max-w-[86%] min-w-0 px-3 py-2 rounded-xl text-[13px] leading-relaxed ${
                      isUser
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-white dark:bg-zinc-900/90 border border-zinc-200/80 dark:border-white/10 text-zinc-800 dark:text-zinc-100'
                    }`}
                  >
                    <ChatMessageContent content={msg.content} isUser={isUser} />
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex gap-2">
                <div className="w-6 h-6 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0">
                  <Bot size={13} />
                </div>
                <div className="bg-white dark:bg-zinc-900/90 border border-zinc-200/80 dark:border-white/10 px-3 py-2 rounded-xl flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <Loader size={13} className="animate-spin text-indigo-600 dark:text-indigo-400" />
                  Думаю над подсказкой...
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                className="flex items-start gap-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 px-3 py-2 rounded-lg text-xs"
                role="alert"
              >
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input, Quick Prompts & Anti-Impulsivity Cooldown Button */}
          <div className="p-3 pb-3.5 bg-white dark:bg-zinc-900/95 border-t border-zinc-200/80 dark:border-white/10 flex-shrink-0 space-y-2">
            {showQuickPrompts && (
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((promptText) => (
                  <button
                    key={promptText}
                    type="button"
                    disabled={loading}
                    onClick={() => handleQuickPrompt(promptText)}
                    className="px-2 py-1 rounded-md border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] hover:bg-indigo-50 dark:hover:bg-indigo-500/15 hover:border-indigo-200 dark:hover:border-indigo-500/30 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors disabled:opacity-50"
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleSend} className="space-y-2">
              <div className="flex items-end gap-1.5">
                <textarea
                  ref={textareaRef}
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder="Опиши вопрос... (Shift+Enter — перенос)"
                  className="flex-1 min-w-0 py-2 px-3 bg-zinc-50 dark:bg-[#0B0F17]/70 border border-zinc-200 dark:border-white/10 rounded-lg text-[13px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-colors disabled:opacity-50 resize-none font-sans leading-snug custom-scrollbar"
                  disabled={loading}
                />
                <button
                  type="button"
                  onClick={handleInsertCodeTemplate}
                  disabled={loading}
                  className="h-[36px] w-[36px] shrink-0 inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-zinc-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 hover:border-indigo-200 dark:hover:border-indigo-500/30 transition-colors disabled:opacity-50"
                  title="Вставить блок кода Python"
                  aria-label="Вставить блок кода Python"
                >
                  <Code2 size={15} />
                </button>
              </div>
              <button
                type="submit"
                disabled={isSendDisabled}
                className={`w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-medium transition-colors tabular-nums ${
                  isCoolingDown
                    ? 'bg-zinc-100 dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-300 border border-zinc-200/80 dark:border-white/10 cursor-not-allowed'
                    : 'bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-500 text-white shadow-xs disabled:opacity-45 disabled:cursor-not-allowed'
                }`}
              >
                {isCoolingDown ? (
                  <>
                    <Clock size={13} className="shrink-0" />
                    <span>Подумай над подсказкой: {cooldownSeconds} с...</span>
                  </>
                ) : (
                  <>
                    <Send size={13} className="shrink-0" />
                    <span>Отправить</span>
                  </>
                )}
              </button>
            </form>
            <p className="text-[11px] text-center text-zinc-400 dark:text-zinc-500">
              ИИ может ошибаться. Проверяйте ответы.
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile-only floating launcher when closed */}
      {!isOpen && (
        <button
          onClick={() => setOpen(true)}
          className="lg:hidden fixed bottom-5 right-5 w-11 h-11 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-lg flex items-center justify-center transition-colors z-40"
          title="Открыть ИИ-наставника"
          aria-label="Открыть ИИ-наставника"
        >
          <Bot size={20} />
        </button>
      )}
    </>
  );
}
