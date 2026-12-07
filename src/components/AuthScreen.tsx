import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Lock, Mail, RefreshCw, User } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  needsEmailVerification: boolean;
  pendingEmail?: string | null;
  onLoginEmail: (email: string, password: string) => Promise<void>;
  onRegisterEmail: (email: string, password: string, displayName: string) => Promise<void>;
  onLoginGoogle: () => Promise<void>;
  onResendVerification: () => Promise<void>;
  onRefreshVerification: () => Promise<void>;
  onLogout: () => Promise<void>;
  onEnterDemo: () => void;
}

function mapFirebaseAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Nieprawidłowy adres email lub hasło.';
    case 'auth/email-already-in-use':
      return 'Konto z tym adresem email już istnieje. Przejdź do logowania.';
    case 'auth/weak-password':
      return 'Hasło musi mieć co najmniej 6 znaków.';
    case 'auth/invalid-email':
      return 'Wpisz poprawny adres email.';
    case 'auth/operation-not-allowed':
      return 'Logowanie e-mail i hasłem nie jest jeszcze włączone w konsoli Firebase (Uwierzytelnianie > Metoda logowania > E-mail/hasło). Możesz włączyć je w konsoli lub zalogować się przez Google.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Zamknięto okno logowania Google.';
    case 'auth/popup-blocked':
      return 'Przeglądarka zablokowała okno logowania Google. Zezwól na wyskakujące okna i spróbuj ponownie.';
    case 'auth/network-request-failed':
      return 'Brak połączenia z serwerem logowania. Sprawdź internet i spróbuj ponownie.';
    case 'auth/too-many-requests':
      return 'Zbyt wiele prób logowania. Odczekaj chwilę i spróbuj ponownie.';
    case 'auth/user-disabled':
      return 'To konto zostało zablokowane. Skontaktuj się z administratorem.';
    case 'auth/unauthorized-domain':
      return 'Ta domena nie jest jeszcze dodana do autoryzowanych domen w konsoli Firebase.';
    default:
      return 'Nie udało się uwierzytelnić. Sprawdź dane logowania lub połączenie i spróbuj ponownie.';
  }
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  needsEmailVerification,
  pendingEmail,
  onLoginEmail,
  onRegisterEmail,
  onLoginGoogle,
  onResendVerification,
  onRefreshVerification,
  onLogout,
  onEnterDemo,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!email.trim() || !password) {
      setError('Wypełnij adres email oraz hasło.');
      return;
    }
    if (mode === 'register' && password.length < 6) {
      setError('Hasło musi zawierać minimum 6 znaków.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await onLoginEmail(email, password);
      } else {
        await onRegisterEmail(email, password, displayName);
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      await onLoginGoogle();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  if (needsEmailVerification) {
    return (
      <div className="min-h-screen bg-[#09090B] text-white flex items-center justify-center p-5 relative overflow-hidden">
        <img
          src="/assets/aistudio/baner_9be092c0.jpg"
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-20"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(9,9,11,0.75) 0%, rgba(9,9,11,0.92) 60%, #09090B 100%)',
          }}
        />
        <div className="relative z-10 w-full max-w-md glass-card rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/ikonka_fe120dd4.jpg"
              alt="Logo PULSEFORGE"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-2xl object-cover ring-1 ring-white/15"
            />
            <div>
              <p className="text-xs font-medium text-[#FF5E3A]">Weryfikacja konta</p>
              <h1 className="text-xl font-bold tracking-tight">Potwierdź adres email</h1>
            </div>
          </div>

          <p className="text-sm text-zinc-400 leading-relaxed">
            Wysłaliśmy link aktywacyjny na adres{' '}
            <span className="text-white font-medium">{pendingEmail}</span>. Kliknij go, aby odblokować prywatną synchronizację Firestore.
          </p>

          {notice && (
            <div className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/30 px-4 py-3 text-xs text-[#6EE7B7] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="rounded-2xl bg-[#FF5E3A]/10 border border-[#FF5E3A]/35 px-4 py-3 text-xs text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={async () => {
                setLoading(true);
                setError(null);
                try {
                  await onRefreshVerification();
                  setNotice('Sprawdzono status konta. Jeśli link został kliknięty, nastąpi przekierowanie.');
                } catch (err) {
                  setError(mapFirebaseAuthError(err));
                } finally {
                  setLoading(false);
                }
              }}
              className="pf-primary-btn w-full min-h-[46px] rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Sprawdź potwierdzenie</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={async () => {
                setLoading(true);
                setError(null);
                try {
                  await onResendVerification();
                  setNotice('Link weryfikacyjny został wysłany ponownie.');
                } catch (err) {
                  setError(mapFirebaseAuthError(err));
                } finally {
                  setLoading(false);
                }
              }}
              className="w-full min-h-[44px] rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-white text-sm font-medium transition-colors"
            >
              Wyślij link ponownie
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="w-full min-h-[44px] text-xs text-zinc-400 hover:text-white transition-colors"
            >
              Wróć do logowania
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-white relative overflow-hidden flex flex-col lg:grid lg:grid-cols-12">
      {/* Subtle PULSEFORGE Banner Background */}
      <img
        src="/assets/aistudio/baner_9be092c0.jpg"
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="pointer-events-none fixed inset-0 w-full h-full object-cover object-center opacity-25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(9, 9, 11, 0.58) 0%, rgba(9, 9, 11, 0.84) 55%, #09090B 100%)',
        }}
      />

      {/* Left Brand / Value Column */}
      <div className="relative z-10 lg:col-span-6 flex flex-col justify-between p-6 sm:p-10 lg:p-14 border-b lg:border-b-0 lg:border-r border-white/[0.08]">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/ikonka_fe120dd4.jpg"
              alt="Logo PULSEFORGE"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-2xl object-cover ring-1 ring-white/15 shadow-[0_0_24px_rgba(168,85,247,0.3)]"
            />
            <div>
              <span className="text-lg font-extrabold tracking-wider font-display text-white block leading-none">
                PULSEFORGE
              </span>
              <span className="text-[11px] text-zinc-400 tracking-wide">by smil3k</span>
            </div>
          </div>
          <PWAInstallButton compact />
        </div>

        <div className="my-10 lg:my-0 max-w-lg space-y-6">
          <div className="flex items-center gap-4">
            <img
              src="/assets/aistudio/ikonka_fe120dd4.jpg"
              alt="PULSEFORGE"
              referrerPolicy="no-referrer"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl object-cover ring-1 ring-white/15 shadow-[0_12px_36px_rgba(255,94,58,0.22)]"
            />
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#06B6D4]">System wydajności AI</p>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-[1.1] text-white">
                Dieta, trening i sen w jednym rytmie AI.
              </h1>
            </div>
          </div>

          <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
            Zrób zdjęcie posiłku lub opisz go tekstem, edytuj własny plan siłowy i monitoruj sen. Gemini codziennie łączy Twoje makroskładniki z regeneracją i dopasowuje dzisiejszą sesję.
          </p>

          <div className="grid grid-cols-3 gap-4 pt-5 border-t border-white/[0.09]">
            <div>
              <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#FF5E3A]">
                Foto + Tekst
              </p>
              <p className="text-xs text-zinc-400 mt-1">Rozpoznawanie makro z korektą gramatury</p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#A855F7]">
                Trener AI
              </p>
              <p className="text-xs text-zinc-400 mt-1">Adaptacja serii, ciężaru i przerw</p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-[#10B981]">
                1–10
              </p>
              <p className="text-xs text-zinc-400 mt-1">Ocena regeneracji ze zrzutu ekranu</p>
            </div>
          </div>
        </div>

        <p className="hidden lg:block text-xs text-zinc-500">
          PULSEFORGE by smil3k · Firebase Auth & Firestore · Zoptymalizowane pod Safari iOS PWA
        </p>
      </div>

      {/* Right Glassmorphic Auth Form Column */}
      <div className="relative z-10 lg:col-span-6 flex flex-col items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md glass-card rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold tracking-tight text-white">
              {mode === 'login' ? 'Zaloguj się do konta' : 'Utwórz prywatne konto'}
            </h2>
            <p className="text-sm text-zinc-400">
              {mode === 'login'
                ? 'Twoje cele, posiłki, plan i logi snu czekają w chmurze.'
                : 'Skonfiguruj własną bazę diety, treningów i regeneracji.'}
            </p>
          </div>

          {/* Segmented Mode Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-black/40 border border-white/[0.08]" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`min-h-[42px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Logowanie
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`min-h-[42px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Rejestracja
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-zinc-300">
                  Imię lub pseudonim
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    maxLength={80}
                    placeholder="np. Szymon"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full min-h-[46px] rounded-2xl bg-black/45 border border-white/[0.10] pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF5E3A]/70"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-300">
                Adres email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="twoj@email.pl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[46px] rounded-2xl bg-black/45 border border-white/[0.10] pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF5E3A]/70"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-300">
                Hasło
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder="Minimum 6 znaków"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[46px] rounded-2xl bg-black/45 border border-white/[0.10] pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF5E3A]/70"
                />
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-2xl bg-[#FF5E3A]/12 border border-[#FF5E3A]/35 px-4 py-3 text-xs text-[#FCA5A5] leading-relaxed">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="pf-primary-btn w-full min-h-[48px] rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 shadow-[0_8px_24px_rgba(255,94,58,0.25)]"
            >
              <span>{loading ? 'Przetwarzanie...' : mode === 'login' ? 'Zaloguj się' : 'Załóż konto'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-white/[0.08]" />
            <span className="px-3 text-xs text-zinc-500">lub</span>
            <div className="flex-grow border-t border-white/[0.08]" />
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogle}
              className="w-full min-h-[46px] rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.10] text-sm font-medium text-white flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.86-3c-.98.66-2.23 1.06-3.42 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              </svg>
              <span>Kontynuuj z Google</span>
            </button>

            <button
              type="button"
              onClick={onEnterDemo}
              className="w-full min-h-[44px] rounded-2xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.04] transition-colors"
            >
              Wypróbuj podgląd bez logowania (dane lokalne)
            </button>
          </div>
        </div>

        <p className="mt-6 text-xs text-zinc-500 lg:hidden">
          PULSEFORGE · by smil3k
        </p>
      </div>
    </div>
  );
};
