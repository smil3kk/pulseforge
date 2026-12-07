import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

export interface UndoEntry {
  id: string;
  label: string;
  undo: () => Promise<void> | void;
}

interface UndoContextValue {
  currentUndo: UndoEntry | null;
  undoing: boolean;
  feedbackMessage: string | null;
  pushUndo: (label: string, undo: () => Promise<void> | void) => void;
  executeUndo: () => Promise<void>;
  dismissUndo: () => void;
}

const UNDO_TIMEOUT_MS = 8500;
const FEEDBACK_TIMEOUT_MS = 2400;

const UndoContext = createContext<UndoContextValue | null>(null);

export const UndoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUndo, setCurrentUndo] = useState<UndoEntry | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const dismissTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const clearDismissTimer = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const clearFeedbackTimer = useCallback(() => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearDismissTimer();
      clearFeedbackTimer();
    };
  }, [clearDismissTimer, clearFeedbackTimer]);

  const dismissUndo = useCallback(() => {
    clearDismissTimer();
    setCurrentUndo(null);
  }, [clearDismissTimer]);

  const pushUndo = useCallback(
    (label: string, undo: () => Promise<void> | void) => {
      clearDismissTimer();
      clearFeedbackTimer();
      setFeedbackMessage(null);
      setCurrentUndo({
        id: `undo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label,
        undo,
      });
      dismissTimerRef.current = window.setTimeout(() => {
        setCurrentUndo(null);
        dismissTimerRef.current = null;
      }, UNDO_TIMEOUT_MS);
    },
    [clearDismissTimer, clearFeedbackTimer]
  );

  const executeUndo = useCallback(async () => {
    if (!currentUndo || undoing) return;
    const entry = currentUndo;
    clearDismissTimer();
    setUndoing(true);
    try {
      await entry.undo();
      setCurrentUndo(null);
      setFeedbackMessage('Cofnięto ostatni wpis.');
      clearFeedbackTimer();
      feedbackTimerRef.current = window.setTimeout(() => {
        setFeedbackMessage(null);
        feedbackTimerRef.current = null;
      }, FEEDBACK_TIMEOUT_MS);
    } catch {
      setFeedbackMessage('Nie udało się cofnąć wpisu. Spróbuj ponownie.');
      clearFeedbackTimer();
      feedbackTimerRef.current = window.setTimeout(() => {
        setFeedbackMessage(null);
        feedbackTimerRef.current = null;
      }, 3500);
    } finally {
      setUndoing(false);
    }
  }, [clearDismissTimer, clearFeedbackTimer, currentUndo, undoing]);

  const value = useMemo<UndoContextValue>(
    () => ({
      currentUndo,
      undoing,
      feedbackMessage,
      pushUndo,
      executeUndo,
      dismissUndo,
    }),
    [currentUndo, undoing, feedbackMessage, pushUndo, executeUndo, dismissUndo]
  );

  return <UndoContext.Provider value={value}>{children}</UndoContext.Provider>;
};

export function useUndo(): UndoContextValue {
  const ctx = useContext(UndoContext);
  if (!ctx) {
    throw new Error('useUndo musi być użyte wewnątrz UndoProvider.');
  }
  return ctx;
}
