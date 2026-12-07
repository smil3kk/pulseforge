import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Wystąpił nieoczekiwany błąd aplikacji.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      const raw = this.state.message || '';
      let friendly = 'Wystąpił nieoczekiwany błąd aplikacji. Odśwież stronę, aby kontynuować.';
      if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
        friendly =
          'Brak uprawnień do odczytu lub zapisu danych w Firestore. Upewnij się, że Twoje konto jest zalogowane i zweryfikowane.';
      } else if (raw.includes('Quota exceeded') || raw.includes('resource-exhausted')) {
        friendly =
          'Przekroczono dzienny limit zapytań Firestore. Limit zostanie odnowiony następnego dnia.';
      } else if (
        raw.includes('Failed to fetch') ||
        raw.includes('NetworkError') ||
        raw.includes('ChunkLoadError')
      ) {
        friendly =
          'Utracono połączenie z siecią podczas ładowania aplikacji. Sprawdź internet i odśwież stronę.';
      } else if (
        raw &&
        !raw.startsWith('{') &&
        /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(raw) &&
        !/\b(TypeError|ReferenceError|SyntaxError|Cannot read|undefined|null)\b/i.test(raw)
      ) {
        friendly = raw;
      }

      return (
        <div className="min-h-screen bg-[#09090B] text-white flex items-center justify-center p-6">
          <div className="w-full max-w-md glass-card rounded-3xl p-6 space-y-4">
            <h1 className="text-xl font-bold text-white">Coś poszło nie tak</h1>
            <p className="text-sm text-zinc-400 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="pf-primary-btn w-full min-h-[44px] rounded-2xl font-semibold text-sm px-4 py-2.5 transition-all"
            >
              Odśwież aplikację
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
