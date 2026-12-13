import { useState } from 'react';
import { BellRing, Check, Smartphone } from 'lucide-react';
import { enablePushNotifications, isFirebaseConfigured, triggerServerTestPush } from '../lib/firebase';

interface PushSetupBannerProps {
  uid: string;
}

export function PushSetupBanner({ uid }: PushSetupBannerProps) {
  const [initiallyEnabled] = useState<boolean>(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean>(initiallyEnabled);
  const [busy, setBusy] = useState(false);

  if (initiallyEnabled) {
    return null;
  }

  const handleEnable = async () => {
    setBusy(true);
    try {
      const res = await enablePushNotifications(uid);
      if (res.ok) {
        setEnabled(true);
        setStatusMsg('Notifiche push attivate! Ora riceverai gli avvisi anche ad app chiusa.');
      } else {
        setStatusMsg(res.reason || 'Impossibile attivare le notifiche.');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Errore attivazione push.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestPush = async () => {
    setBusy(true);
    try {
      const res = await triggerServerTestPush();
      setStatusMsg(`Test inviato dal server: ${res.successCount} dispositivo/i raggiunto/i.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Errore invio test push.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-3.5 text-xs space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BellRing className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="font-semibold">
            {enabled ? 'Notifiche Push attive (anche a schermo bloccato)' : 'Attiva le notifiche per avvisi ad app chiusa'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!enabled ? (
            <button
              onClick={handleEnable}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg bg-[#1b4332] hover:bg-[#2d6a4f] text-white font-semibold cursor-pointer disabled:opacity-60"
            >
              Attiva Notifiche
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold">
              <Check className="w-3.5 h-3.5" /> Attive
            </span>
          )}

          {enabled && isFirebaseConfigured && (
            <button
              onClick={handleTestPush}
              disabled={busy}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-subtle)] font-medium cursor-pointer"
            >
              Testa Push
            </button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-1.5 text-[var(--text-muted)]">
        <Smartphone className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <span>
          Su <strong>iPhone</strong>: aggiungi alla <em>Schermata Home</em> e in <em>Impostazioni → Notifiche → Turni SdA</em> attiva <strong>Schermata di blocco + Banner (Persistente)</strong>. Su <strong>Android</strong>: abilita le notifiche a comparsa (pop-up) per Chrome / Turni SdA.
        </span>
      </div>

      {statusMsg && <div className="text-emerald-600 dark:text-emerald-400 font-medium">{statusMsg}</div>}
    </div>
  );
}
