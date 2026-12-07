import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, StickyNote } from 'lucide-react';
import { MAX_TECHNICAL_NOTE_LENGTH, sanitizeTechnicalNote } from '../utils/exerciseNotes';

interface ExerciseTechNoteFieldProps {
  exerciseName: string;
  savedNote: string;
  onSave: (note: string) => Promise<void>;
  variant?: 'card' | 'hud';
}

export const ExerciseTechNoteField: React.FC<ExerciseTechNoteFieldProps> = ({
  exerciseName,
  savedNote,
  onSave,
  variant = 'card',
}) => {
  const [draft, setDraft] = useState(savedNote);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDraft(savedNote);
  }, [savedNote, exerciseName]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const cleanDraft = sanitizeTechnicalNote(draft);
  const cleanSaved = sanitizeTechnicalNote(savedNote);
  const isDirty = cleanDraft !== cleanSaved;

  const commitSave = async () => {
    if (saving || !isDirty) return;
    setSaving(true);
    try {
      await onSave(cleanDraft);
      setDraft(cleanDraft);
      setJustSaved(true);
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
      savedTimerRef.current = window.setTimeout(() => {
        setJustSaved(false);
      }, 1800);
    } finally {
      setSaving(false);
    }
  };

  const isHud = variant === 'hud';

  return (
    <div
      className={`flex items-center gap-2 rounded-xl border transition-colors ${
        isHud
          ? 'bg-white/[0.05] border-white/[0.11] focus-within:border-[#22D3EE]/55 px-3 py-1.5 min-h-[42px]'
          : 'bg-white/[0.03] border-white/[0.07] focus-within:border-[#22D3EE]/50 px-2.5 py-1 min-h-[36px]'
      }`}
    >
      <StickyNote
        className={`shrink-0 ${
          draft ? 'text-[#22D3EE]' : 'text-zinc-500'
        } ${isHud ? 'w-4 h-4' : 'w-3.5 h-3.5'}`}
        aria-hidden="true"
      />

      <input
        type="text"
        maxLength={MAX_TECHNICAL_NOTE_LENGTH}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commitSave()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void commitSave();
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        placeholder="Notatka techniczna (np. siedzisko 4, szerokość chwytu)..."
        aria-label={`Notatka techniczna dla ${exerciseName}`}
        className={`w-full min-w-0 bg-transparent text-zinc-100 placeholder:text-zinc-500 focus:outline-none ${
          isHud ? 'text-xs sm:text-sm' : 'text-xs'
        }`}
      />

      {saving ? (
        <span className="shrink-0 inline-flex items-center gap-1 text-[11px] text-zinc-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22D3EE]" aria-hidden="true" />
        </span>
      ) : isDirty ? (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void commitSave()}
          aria-label={`Zapisz notatkę techniczną dla ${exerciseName}`}
          className="shrink-0 min-h-[26px] px-2 rounded-lg bg-[#22D3EE]/18 hover:bg-[#22D3EE]/28 border border-[#22D3EE]/40 text-[11px] font-semibold text-[#67E8F9] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
        >
          <Check className="w-3 h-3" aria-hidden="true" />
          <span>Zapisz</span>
        </button>
      ) : justSaved ? (
        <span
          role="status"
          className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-[#34D399] whitespace-nowrap"
        >
          <Check className="w-3 h-3" aria-hidden="true" />
          <span>Zapisano</span>
        </span>
      ) : null}
    </div>
  );
};
