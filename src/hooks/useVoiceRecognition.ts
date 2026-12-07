import { useCallback, useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '../utils/haptics';
import {
  getSpeechRecognitionConstructor,
  isSpeechRecognitionSupported,
  mapSpeechRecognitionErrorPolish,
  SPEECH_UNSUPPORTED_MESSAGE_PL,
  type SpeechRecognitionLike,
} from '../utils/voiceQuickLog';

interface UseVoiceRecognitionOptions {
  lang?: string;
  onFinalTranscript?: (transcript: string) => void;
}

export interface VoiceRecognitionState {
  supported: boolean;
  listening: boolean;
  interimTranscript: string;
  finalTranscript: string;
  error: string | null;
  startListening: () => boolean;
  stopListening: () => void;
  cancelListening: () => void;
  toggleListening: () => boolean;
  clearError: () => void;
  resetTranscript: () => void;
}

export function useVoiceRecognition(
  options: UseVoiceRecognitionOptions = {}
): VoiceRecognitionState {
  const { lang = 'pl-PL', onFinalTranscript } = options;

  const [supported] = useState<boolean>(() => isSpeechRecognitionSupported());
  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinalTranscript);
  const finalDeliveredRef = useRef(false);
  const cancelledRef = useRef(false);
  const latestAccumulatedRef = useRef('');

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors if already ended
      }
    }
    setListening(false);
  }, []);

  const cancelListening = useCallback(() => {
    cancelledRef.current = true;
    latestAccumulatedRef.current = '';
    setInterimTranscript('');
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.abort();
      } catch {
        // Ignore abort errors if already ended
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const resetTranscript = useCallback(() => {
    setInterimTranscript('');
    setFinalTranscript('');
    latestAccumulatedRef.current = '';
  }, []);

  const startListening = useCallback((): boolean => {
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      setError(SPEECH_UNSUPPORTED_MESSAGE_PL);
      return false;
    }

    // Abort any prior session cleanly before starting a fresh one
    if (recognitionRef.current) {
      cancelledRef.current = true;
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
    }

    setError(null);
    setInterimTranscript('');
    setFinalTranscript('');
    finalDeliveredRef.current = false;
    cancelledRef.current = false;
    latestAccumulatedRef.current = '';

    try {
      const recognition = new Ctor();
      recognition.lang = lang;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        triggerHaptic(15);
        setListening(true);
      };

      recognition.onresult = (event) => {
        if (cancelledRef.current) return;
        let finalJoined = '';
        let interimJoined = '';

        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result?.[0]?.transcript || '';
          if (result?.isFinal) {
            finalJoined += `${text} `;
          } else {
            interimJoined += `${text} `;
          }
        }

        const combined = `${finalJoined}${interimJoined}`.replace(/\s+/g, ' ').trim();
        latestAccumulatedRef.current = combined;
        setInterimTranscript(combined);
      };

      recognition.onerror = (event) => {
        if (cancelledRef.current) return;
        const msg = mapSpeechRecognitionErrorPolish(event.error);
        if (msg) {
          setError(msg);
        }
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
        if (cancelledRef.current) {
          cancelledRef.current = false;
          setInterimTranscript('');
          return;
        }

        // Deliver complete accumulated Polish utterance once after recognition ends
        const fullText = latestAccumulatedRef.current.trim();
        if (fullText && !finalDeliveredRef.current) {
          finalDeliveredRef.current = true;
          setFinalTranscript(fullText);
          setInterimTranscript('');
          triggerHaptic(12);
          onFinalRef.current?.(fullText);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      return true;
    } catch {
      setListening(false);
      setError('Nie udało się uruchomić mikrofonu. Sprawdź uprawnienia przeglądarki.');
      return false;
    }
  }, [lang]);

  const toggleListening = useCallback((): boolean => {
    if (listening) {
      stopListening();
      return false;
    }
    return startListening();
  }, [listening, startListening, stopListening]);

  // Cleanup active recognition on unmount
  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore unmount abort errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  return {
    supported,
    listening,
    interimTranscript,
    finalTranscript,
    error,
    startListening,
    stopListening,
    cancelListening,
    toggleListening,
    clearError,
    resetTranscript,
  };
}
