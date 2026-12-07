import React from 'react';
import { Mic, MicOff, Square, X } from 'lucide-react';

interface VoiceMicButtonProps {
  listening: boolean;
  supported: boolean;
  disabled?: boolean;
  label?: string;
  listeningLabel?: string;
  ariaLabel: string;
  title?: string;
  size?: 'compact' | 'default' | 'hud';
  onClick: () => void;
  className?: string;
}

/**
 * Neon microphone button with concentric pulsing neon rings while listening.
 */
export const VoiceMicButton: React.FC<VoiceMicButtonProps> = ({
  listening,
  supported,
  disabled = false,
  label,
  listeningLabel = 'Słucham...',
  ariaLabel,
  title,
  size = 'default',
  onClick,
  className = '',
}) => {
  const sizeClasses =
    size === 'compact'
      ? label
        ? 'min-h-[38px] px-2.5 text-xs rounded-xl'
        : 'min-h-[38px] min-w-[38px] rounded-xl'
      : size === 'hud'
        ? label
          ? 'min-h-[36px] px-3 text-xs rounded-xl'
          : 'min-h-[38px] min-w-[38px] rounded-xl'
        : label
          ? 'min-h-[46px] px-3.5 py-2 text-xs sm:text-sm rounded-2xl'
          : 'min-h-[46px] min-w-[46px] rounded-2xl';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={listening}
      title={title || ariaLabel}
      className={`relative inline-flex items-center justify-center gap-1.5 font-semibold transition-all active:scale-95 whitespace-nowrap shrink-0 disabled:opacity-50 ${sizeClasses} ${
        listening
          ? 'text-white border shadow-[0_0_24px_-4px_var(--pf-accent-glow)]'
          : !supported
            ? 'bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.10] text-zinc-400'
            : 'bg-[#22D3EE]/12 hover:bg-[#22D3EE]/22 border border-[#22D3EE]/40 text-[#67E8F9]'
      } ${className}`}
      style={
        listening
          ? {
              background: 'var(--pf-accent-soft)',
              borderColor: 'var(--pf-accent)',
              color: '#FFFFFF',
            }
          : undefined
      }
    >
      {listening && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] border-2 pf-mic-pulse-ring"
            style={{ borderColor: 'var(--pf-accent)' }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] border pf-mic-pulse-ring-delay"
            style={{ borderColor: 'var(--pf-accent-secondary)' }}
          />
        </>
      )}

      <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
        {listening ? (
          <Mic
            className="w-4 h-4 shrink-0"
            style={{ color: 'var(--pf-accent)' }}
            aria-hidden="true"
          />
        ) : !supported ? (
          <MicOff className="w-4 h-4 shrink-0 text-zinc-500" aria-hidden="true" />
        ) : (
          <Mic className="w-4 h-4 shrink-0 text-[#22D3EE]" aria-hidden="true" />
        )}
        {label && <span>{listening ? listeningLabel : label}</span>}
      </span>
    </button>
  );
};

interface VoiceListeningIndicatorProps {
  listening: boolean;
  interimTranscript: string;
  hintPolish: string;
  onStop: () => void;
  onCancel?: () => void;
}

/**
 * Sleek live neon voice waveform + Polish interim transcript strip while listening.
 */
export const VoiceListeningIndicator: React.FC<VoiceListeningIndicatorProps> = ({
  listening,
  interimTranscript,
  hintPolish,
  onStop,
  onCancel,
}) => {
  if (!listening) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-3 bg-[#121017]/95 backdrop-blur-md shadow-[0_0_26px_-8px_var(--pf-accent-glow)]"
      style={{ borderColor: 'var(--pf-accent-border)' }}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {/* Pulsing neon mic equalizer */}
        <div
          aria-hidden="true"
          className="relative w-8 h-8 rounded-xl flex items-center justify-center gap-[3px] shrink-0 border"
          style={{
            background: 'var(--pf-accent-soft)',
            borderColor: 'var(--pf-accent-border)',
          }}
        >
          <span
            className="w-[3px] h-3.5 rounded-full pf-voice-bar"
            style={{ background: 'var(--pf-accent)', animationDelay: '0ms' }}
          />
          <span
            className="w-[3px] h-4 rounded-full pf-voice-bar"
            style={{ background: 'var(--pf-accent-secondary)', animationDelay: '160ms' }}
          />
          <span
            className="w-[3px] h-3 rounded-full pf-voice-bar"
            style={{ background: 'var(--pf-accent-tertiary)', animationDelay: '320ms' }}
          />
        </div>

        <div className="min-w-0">
          <p
            className="text-[11px] font-bold uppercase tracking-[0.12em]"
            style={{ color: 'var(--pf-accent)' }}
          >
            Słucham (pl-PL)...
          </p>
          <p className="text-xs text-zinc-100 truncate">
            {interimTranscript ? `„${interimTranscript}”` : hintPolish}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onStop}
          aria-label="Zakończ nagrywanie i użyj tekstu"
          className="min-h-[34px] px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-[11px] font-semibold text-white inline-flex items-center gap-1 transition-colors"
        >
          <Square className="w-3 h-3 fill-current" aria-hidden="true" />
          <span>Gotowe</span>
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Anuluj nagrywanie głosu"
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white/[0.04] hover:bg-white/[0.12] text-zinc-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};

interface VoiceErrorNoticeProps {
  message: string | null;
  onDismiss: () => void;
}

export const VoiceErrorNotice: React.FC<VoiceErrorNoticeProps> = ({
  message,
  onDismiss,
}) => {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/35 px-3.5 py-2.5 flex items-start justify-between gap-2.5 text-xs text-[#FDE68A]"
    >
      <span className="leading-relaxed">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Zamknij komunikat wpisu głosowego"
        className="text-zinc-400 hover:text-white shrink-0 mt-0.5"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};
