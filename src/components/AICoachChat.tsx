import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BatteryCharging,
  Dumbbell,
  Flame,
  Footprints,
  Loader2,
  Moon,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { sendCoachChatApi } from '../services/aiApi';
import type {
  ChatMessage,
  ChatRole,
  DayType,
  MealEntry,
  SleepLog,
  UserProfile,
  WorkoutAdaptation,
  WorkoutPlan,
} from '../types/app';
import {
  QUICK_CHAT_CHIPS,
  buildCoachChatContext,
  formatChatTime,
  formatCoachContextForPrompt,
  trimChatHistoryForApi,
} from '../utils/chatContext';
import type { DailyNutritionSummary } from '../utils/nutrition';

interface AICoachChatProps {
  todayKey: string;
  dayType?: DayType;
  profile: UserProfile;
  nutritionSummary: DailyNutritionSummary;
  todayMeals: MealEntry[];
  todaySteps: number;
  latestSleep: SleepLog | null;
  workoutPlan: WorkoutPlan | null;
  todayAdaptation: WorkoutAdaptation | null;
  messages: ChatMessage[];
  onAddMessage: (role: ChatRole, content: string) => Promise<ChatMessage>;
  onClearHistory: () => Promise<void>;
}

/**
 * Renders assistant responses safely as React elements (bold spans, paragraphs, bullet lists)
 * without any raw HTML injection.
 */
function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((segment, index) => {
    if (segment.startsWith('**') && segment.endsWith('**') && segment.length > 4) {
      return (
        <strong key={index} className="font-semibold text-white">
          {segment.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={index}>{segment}</React.Fragment>;
  });
}

const FormattedChatMessage: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`list-${keyPrefix}`} className="space-y-1.5 pl-4 list-disc marker:text-[#22D3EE]">
        {listItems.map((item, i) => (
          <li key={i} className="leading-relaxed">
            {renderInlineBold(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(`empty-${idx}`);
      return;
    }
    const bulletMatch = trimmed.match(/^(?:[-•*]|\d+\.)\s+(.*)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
      return;
    }
    flushList(`para-${idx}`);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInlineBold(trimmed)}
      </p>
    );
  });
  flushList('end');

  return <div className="space-y-2">{blocks}</div>;
};

export const AICoachChat: React.FC<AICoachChatProps> = ({
  todayKey,
  dayType = 'training',
  profile,
  nutritionSummary,
  todayMeals,
  todaySteps,
  latestSleep,
  workoutPlan,
  todayAdaptation,
  messages,
  onAddMessage,
  onClearHistory,
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const contextPayload = useMemo(
    () =>
      buildCoachChatContext({
        dateKey: todayKey,
        dayType,
        profile,
        nutritionSummary,
        todayMeals,
        todaySteps,
        latestSleep,
        workoutPlan,
        todayAdaptation,
      }),
    [
      todayKey,
      dayType,
      profile,
      nutritionSummary,
      todayMeals,
      todaySteps,
      latestSleep,
      workoutPlan,
      todayAdaptation,
    ]
  );

  const contextSummaryText = useMemo(
    () => formatCoachContextForPrompt(contextPayload),
    [contextPayload]
  );

  // Smooth auto-scroll whenever messages change or panel opens
  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
    return () => window.cancelAnimationFrame(id);
  }, [open, messages.length, sending]);

  // Lock background body scroll while open on mobile so iPhone scrolling stays smooth
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const sendMessage = async (rawText: string) => {
    const cleanText = rawText.trim();
    if (!cleanText || sending) return;

    setErrorMessage(null);
    setDraft('');
    setSending(true);

    const historyBeforeSend = trimChatHistoryForApi(messages);

    try {
      await onAddMessage('user', cleanText);
      const response = await sendCoachChatApi({
        message: cleanText,
        history: historyBeforeSend,
        contextSummary: contextSummaryText,
      });
      await onAddMessage('assistant', response.reply);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Nie udało się uzyskać odpowiedzi od PULSEFORGE AI Coach.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(draft);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(draft);
    }
  };

  const handleClearChat = async () => {
    if (clearing || sending || messages.length === 0) return;
    setClearing(true);
    setErrorMessage(null);
    try {
      await onClearHistory();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Nie udało się wyczyścić historii rozmowy.'
      );
    } finally {
      setClearing(false);
    }
  };

  const activeDayShort = contextPayload.workoutPlan?.activeDayName
    ? contextPayload.workoutPlan.activeDayName.split(':')[0]
    : 'Plan';

  return (
    <>
      {/* Floating Action Button safely positioned above iPhone bottom nav */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Otwórz czat PULSEFORGE AI Coach"
          className="fixed right-4 lg:right-6 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 z-40 group h-14 px-4 rounded-2xl flex items-center gap-2.5 font-semibold text-sm transition-transform active:scale-95 hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
          style={{
            background: 'var(--pf-fab-gradient)',
            color: 'var(--pf-fab-text)',
            boxShadow: 'var(--pf-fab-shadow)',
          }}
        >
          <Sparkles
            className="w-5 h-5 text-white shrink-0"
            aria-hidden="true"
          />
          <span className="hidden sm:inline tracking-tight whitespace-nowrap">AI Coach</span>
        </button>
      )}

      {/* Slide-over / Bottom Sheet Glassmorphism Chat Panel */}
      {open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-coach-chat-title"
            className="fixed inset-0 z-[70] flex items-end sm:items-stretch sm:justify-end bg-black/75 backdrop-blur-md"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setOpen(false);
              }
            }}
          >
            <div className="glass-card w-full sm:w-[440px] h-[89dvh] sm:h-[calc(100dvh-2rem)] sm:m-4 rounded-t-3xl sm:rounded-3xl border-white/[0.12] flex flex-col overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
              {/* Top Header */}
              <div className="px-4 pt-4 pb-3 border-b border-white/[0.08] space-y-3 shrink-0 bg-[#0D0D12]/80">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        background:
                          'linear-gradient(135deg, rgba(255,94,58,0.22) 0%, rgba(168,85,247,0.26) 55%, rgba(6,182,212,0.24) 100%)',
                        border: '1px solid rgba(168,85,247,0.45)',
                      }}
                    >
                      <Sparkles className="w-4 h-4 text-[#22D3EE]" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h2
                        id="ai-coach-chat-title"
                        className="text-sm sm:text-base font-extrabold tracking-tight text-white truncate font-display"
                      >
                        PULSEFORGE AI Coach
                      </h2>
                      <p className="text-[11px] text-zinc-400 truncate">
                        Widzi Twój cel, dietę, kroki, sen i plan FBW
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleClearChat()}
                      disabled={clearing || sending || messages.length === 0}
                      title="Wyczyść / Nowy czat"
                      aria-label="Wyczyść / Nowy czat"
                      className="min-h-[38px] px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.09] text-[11px] font-medium text-zinc-300 hover:text-white flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[#FF5E3A] shrink-0" aria-hidden="true" />
                      <span>Nowy czat</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Zamknij czat AI Coach"
                      className="min-h-[38px] min-w-[38px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors shrink-0"
                    >
                      <X className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Live Context Summary Bar (compact, transparent reference of today's state) */}
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-[11px] text-zinc-300 font-mono tabular-nums">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border whitespace-nowrap shrink-0 ${
                      contextPayload.dayType === 'rest'
                        ? 'bg-[#22D3EE]/12 border-[#22D3EE]/35 text-[#67E8F9]'
                        : 'bg-[#FF5E3A]/12 border-[#FF5E3A]/35 text-[#FF9B82]'
                    }`}
                  >
                    {contextPayload.dayType === 'rest' ? (
                      <BatteryCharging className="w-3 h-3 text-[#22D3EE]" aria-hidden="true" />
                    ) : (
                      <Dumbbell className="w-3 h-3 text-[#FF5E3A]" aria-hidden="true" />
                    )}
                    <span>
                      {contextPayload.dayType === 'rest' ? 'Nietreningowy' : 'Treningowy'}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-black/45 border border-white/[0.07] whitespace-nowrap shrink-0">
                    <Flame className="w-3 h-3 text-[#FF5E3A]" aria-hidden="true" />
                    <span>
                      {contextPayload.nutritionToday.eatenKcal}/{contextPayload.nutritionToday.goalKcal} kcal
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-black/45 border border-white/[0.07] whitespace-nowrap shrink-0">
                    <Footprints className="w-3 h-3 text-[#22D3EE]" aria-hidden="true" />
                    <span>{contextPayload.stepsToday.steps.toLocaleString('pl-PL')} kr.</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-black/45 border border-white/[0.07] whitespace-nowrap shrink-0">
                    <Moon className="w-3 h-3 text-[#10B981]" aria-hidden="true" />
                    <span>
                      {contextPayload.latestSleep
                        ? `${contextPayload.latestSleep.recoveryScore}/10`
                        : 'Brak snu'}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-black/45 border border-white/[0.07] whitespace-nowrap shrink-0">
                    <Dumbbell className="w-3 h-3 text-[#A855F7]" aria-hidden="true" />
                    <span>{activeDayShort}</span>
                  </span>
                </div>
              </div>

              {/* Scrollable Chat Messages Area (iOS smooth momentum scrolling) */}
              <div
                className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3.5"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                {messages.length === 0 ? (
                  <div className="rounded-2xl bg-black/40 border border-white/[0.08] p-4 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-bold text-white">
                      <Sparkles className="w-4 h-4 text-[#FF5E3A] shrink-0" aria-hidden="true" />
                      <span>Cześć, {profile.displayName}! W czym dziś pomóc?</span>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Mam wgląd w Twój cel ({profile.weightKg} kg, {profile.heightCm} cm), dzisiejsze makro
                      (zostało{' '}
                      <span className="font-mono text-[#FF5E3A] font-semibold">
                        {Math.max(0, contextPayload.nutritionToday.remainingKcal)} kcal
                      </span>{' '}
                      i{' '}
                      <span className="font-mono text-[#A855F7] font-semibold">
                        {Math.max(0, Math.round(contextPayload.nutritionToday.remainingProtein))}g białka
                      </span>
                      ), kroki, regenerację i Twój plan{' '}
                      <span className="text-white font-medium">
                        {contextPayload.workoutPlan?.activeDayName || 'treningowy'}
                      </span>
                      .
                    </p>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Zapytaj o konkretny posiłek na domknięcie dnia, korektę dzisiejszego FBW, zamiennik zajętej
                      maszyny, sen albo suplementację — albo kliknij jedną z podpowiedzi poniżej.
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm ${
                            isUser
                              ? 'text-white rounded-br-md border border-[#FF5E3A]/35'
                              : 'bg-black/50 border border-white/[0.09] text-zinc-200 rounded-bl-md'
                          }`}
                          style={
                            isUser
                              ? {
                                  background:
                                    'linear-gradient(135deg, rgba(255, 94, 58, 0.28) 0%, rgba(168, 85, 247, 0.30) 100%)',
                                }
                              : undefined
                          }
                        >
                          {isUser ? (
                            <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                          ) : (
                            <FormattedChatMessage content={msg.content} />
                          )}
                        </div>
                        <span className="text-[10px] text-zinc-500 mt-1 px-1 font-mono tabular-nums">
                          {isUser ? 'Ty' : 'AI Coach'} · {formatChatTime(msg.createdAtMs)}
                        </span>
                      </div>
                    );
                  })
                )}

                {sending && (
                  <div className="flex items-start">
                    <div className="rounded-2xl rounded-bl-md bg-black/50 border border-[#22D3EE]/30 px-3.5 py-2.5 flex items-center gap-2 text-xs text-zinc-300">
                      <Loader2 className="w-3.5 h-3.5 text-[#22D3EE] animate-spin shrink-0" aria-hidden="true" />
                      <span>AI Coach analizuje Twój dzień...</span>
                    </div>
                  </div>
                )}

                {errorMessage && (
                  <div
                    role="alert"
                    className="rounded-2xl bg-[#FF5E3A]/12 border border-[#FF5E3A]/35 px-3.5 py-2.5 text-xs text-[#FF9B85]"
                  >
                    {errorMessage}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Bottom Quick Chips + Input Bar */}
              <div className="border-t border-white/[0.08] bg-[#0B0B10]/90 px-3.5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] space-y-2.5 shrink-0">
                {/* Horizontally Scrollable Quick Chips */}
                <div
                  className="flex items-center gap-2 overflow-x-auto pb-1 -mx-0.5 px-0.5"
                  aria-label="Szybkie pytania do AI Coacha"
                >
                  {QUICK_CHAT_CHIPS.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      disabled={sending}
                      onClick={() => void sendMessage(chip.prompt)}
                      className="min-h-[34px] px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-[#22D3EE]/15 border border-white/[0.10] hover:border-[#22D3EE]/40 text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap shrink-0 transition-colors disabled:opacity-45"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                {/* Message Composer */}
                <form onSubmit={handleSubmit} className="flex items-end gap-2">
                  <label htmlFor="ai-coach-chat-input" className="sr-only">
                    Napisz wiadomość do PULSEFORGE AI Coach
                  </label>
                  <textarea
                    ref={inputRef}
                    id="ai-coach-chat-input"
                    rows={1}
                    maxLength={2500}
                    enterKeyHint="send"
                    value={draft}
                    disabled={sending}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Zapytaj o dietę, FBW, zamiennik, sen..."
                    className="flex-1 min-h-[44px] max-h-28 resize-none rounded-2xl bg-black/55 border border-white/[0.12] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#22D3EE]/70"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    aria-label="Wyślij wiadomość"
                    className="min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center text-[#09090B] font-bold transition-all disabled:opacity-40 shrink-0"
                    style={{
                      background: 'linear-gradient(135deg, #FF5E3A 0%, #A855F7 55%, #22D3EE 100%)',
                    }}
                  >
                    {sending ? (
                      <Loader2 className="w-4 h-4 text-white animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="w-4 h-4 text-white" aria-hidden="true" />
                    )}
                  </button>
                </form>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
