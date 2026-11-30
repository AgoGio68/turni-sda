import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { NotificationRecord } from '../lib/types';

interface BlockingAlertModalProps {
  notification: NotificationRecord | null;
  onAcknowledge: (notifId: string) => void;
}

export function BlockingAlertModal({ notification, onAcknowledge }: BlockingAlertModalProps) {
  if (!notification) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400">
          <div className="w-8 h-8 rounded-full bg-red-500/15 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-wider">Avviso Turno Obbligatorio</div>
            <div className="text-xs text-[var(--text-muted)]">Richiede presa visione per continuare</div>
          </div>
        </div>

        <p className="text-sm">
          <strong>{notification.respName}</strong> ha registrato un aggiornamento sul tuo turno:
        </p>

        <div className="bg-[var(--bg-subtle)] border border-[var(--border-color)] rounded-xl p-4 space-y-1.5 text-xs">
          <div className="font-bold text-amber-600 dark:text-amber-400 text-sm">{notification.action}</div>
          <div className="text-[var(--text-main)] font-medium">{notification.detail}</div>
          <div className="text-[var(--text-muted)] font-mono">Inviato: {notification.sentAt}</div>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Questo avviso si chiude solo dopo la conferma. Data e ora di lettura vengono salvate nel registro dei responsabili.
        </p>

        <button
          onClick={() => onAcknowledge(notification.id)}
          className="w-full py-3 px-4 rounded-xl bg-[#1b4332] hover:bg-[#2d6a4f] text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer shadow-sm"
        >
          <CheckCircle2 className="w-4 h-4" />
          Ho letto e preso visione
        </button>
      </div>
    </div>
  );
}
