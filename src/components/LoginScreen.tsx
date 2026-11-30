import React, { useState } from 'react';
import { KeyRound, Mail, ShieldCheck, Sun, Moon, ArrowRight, Hash, Shield } from 'lucide-react';
import { isFirebaseConfigured, sendPasswordlessEmailLink, signInWithTokenOrPin } from '../lib/firebase';
import { useTheme } from '../contexts/ThemeContext';
import type { UserProfile } from '../lib/types';
import { DEMO_USERS } from '../lib/demoData';

interface LoginScreenProps {
  onLoginSuccess: (user: UserProfile) => void;
  autoLoggingIn?: boolean;
}

export function LoginScreen({ onLoginSuccess, autoLoggingIn }: LoginScreenProps) {
  const { theme, toggleTheme } = useTheme();
  const [mode, setMode] = useState<'badge' | 'resp'>('badge');
  const [respMethod, setRespMethod] = useState<'password' | 'email'>('password');
  const [badge, setBadge] = useState('');
  const [pin, setPin] = useState('');
  const [respBadge, setRespBadge] = useState('');
  const [respPassword, setRespPassword] = useState('');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleBadgeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!badge.trim() || !pin.trim()) return;
    setLoading(true);

    try {
      if (isFirebaseConfigured) {
        const profile = await signInWithTokenOrPin({ badge: badge.trim(), pin: pin.trim() });
        onLoginSuccess(profile);
      } else {
        const localMatch = DEMO_USERS.find(
          (u) => u.badge === badge.trim() && u.pin === pin.trim() && !u.tokenRevoked
        );
        if (!localMatch) throw new Error('Badge o PIN non validi.');
        onLoginSuccess(localMatch);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore di accesso.');
    } finally {
      setLoading(false);
    }
  };

  const handleRespPasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!respBadge.trim() || !respPassword.trim()) return;
    setLoading(true);
    try {
      const profile = await signInWithTokenOrPin({
        badge: respBadge.trim(),
        password: respPassword.trim()
      });
      if (profile.role !== 'admin' && profile.role !== 'responsabile') {
        throw new Error('Questo badge non ha permessi di Responsabile o SuperAdmin.');
      }
      onLoginSuccess(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Badge o password non validi.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim()) return;
    setLoading(true);
    try {
      await sendPasswordlessEmailLink(email.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore durante l’invio del link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8">
      <button
        onClick={toggleTheme}
        className="fixed top-4 right-4 p-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-main)] shadow-sm cursor-pointer"
        title="Cambia tema Chiaro/Scuro"
      >
        {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
      </button>

      <div className="w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 shadow-lg space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#1b4332] text-white flex items-center justify-center font-bold text-base shadow-sm">
            SA
          </div>
          <div>
            <h1 className="text-base font-bold">Soccorso degli Alpini</h1>
            <p className="text-xs text-[var(--text-muted)]">Accesso Turnistica · Link WhatsApp o Badge + PIN</p>
          </div>
        </div>

        {autoLoggingIn ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)]">
            Accesso automatico in corso dal tuo link personale...
          </div>
        ) : (
          <>
            {/* Mode Tabs */}
            <div className="grid grid-cols-2 gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => { setMode('badge'); setError(null); }}
                className={`py-2 rounded-lg font-semibold cursor-pointer transition ${
                  mode === 'badge' ? 'bg-[#1b4332] text-white' : 'text-[var(--text-muted)]'
                }`}
              >
                Volontari (Badge + PIN)
              </button>
              <button
                type="button"
                onClick={() => { setMode('resp'); setError(null); }}
                className={`py-2 rounded-lg font-semibold cursor-pointer transition ${
                  mode === 'resp' ? 'bg-[#1b4332] text-white' : 'text-[var(--text-muted)]'
                }`}
              >
                Responsabili / Admin
              </button>
            </div>

            {mode === 'badge' ? (
              <form onSubmit={handleBadgeLogin} className="space-y-4">
                <p className="text-xs text-[var(--text-muted)]">
                  Usa il link ricevuto su <strong>WhatsApp</strong> oppure inserisci il tuo numero di <strong>Badge</strong> e il <strong>PIN a 4 cifre</strong>.
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium">N° Badge</label>
                    <div className="relative">
                      <Hash className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={badge}
                        onChange={(e) => setBadge(e.target.value)}
                        placeholder="Es. 260"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium">PIN (4 cifre)</label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                        placeholder="••••"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                  </div>
                </div>

                {error && <p className="text-xs text-red-500">{error}</p>}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1b4332] hover:bg-[#2d6a4f] text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                >
                  {loading ? 'Accesso in corso...' : 'Entra'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : respMethod === 'password' ? (
              <form onSubmit={handleRespPasswordLogin} className="space-y-4">
                <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  <Shield className="w-4 h-4" />
                  <span>Accesso rapido da qualsiasi PC (SuperAdmin / Responsabili)</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium">N° Badge</label>
                    <div className="relative">
                      <Hash className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={respBadge}
                        onChange={(e) => setRespBadge(e.target.value)}
                        placeholder="Es. 34"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium">Password / PIN</label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        type="password"
                        required
                        value={respPassword}
                        onChange={(e) => setRespPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                  </div>
                </div>

                {error && <p className="text-xs text-red-500">{error}</p>}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1b4332] hover:bg-[#2d6a4f] text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                >
                  {loading ? 'Verifica in corso...' : 'Entra come Responsabile / Admin'}
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => { setRespMethod('email'); setError(null); }}
                  className="w-full text-center text-xs text-[var(--text-muted)] hover:underline cursor-pointer"
                >
                  Oppure accedi con Link via Email
                </button>
              </form>
            ) : sent ? (
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 space-y-2 text-xs">
                <div className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" /> Link inviato a {email}
                </div>
                <p className="text-[var(--text-muted)]">
                  Apri la tua email e tocca il link per entrare come Responsabile.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSendLink} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">Email Responsabile</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="soccorsomandello@gmail.com"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-subtle)] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>
                </div>

                {error && <p className="text-xs text-red-500">{error}</p>}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1b4332] hover:bg-[#2d6a4f] text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                >
                  {loading ? 'Invio in corso...' : 'Invia link di accesso'}
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => { setRespMethod('password'); setError(null); }}
                  className="w-full text-center text-xs text-[var(--text-muted)] hover:underline cursor-pointer"
                >
                  Torna a Badge + Password
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
