import { useState } from 'react';
import { Calendar, CheckCircle2, Bell, Clock, Ban, Trash2 } from 'lucide-react';
import type { NotificationRecord, RoleKey, ShiftItem, UserProfile, WeekBlock } from '../lib/types';
import { ROLE_LABELS } from '../lib/demoData';
import {
  findRestViolation,
  findShiftConflictInDateRange,
  findUnavailabilityForShift,
  formatItDate,
  formatRestViolationMessage,
  getCurrentWeekIndex
} from '../lib/dateUtils';
import { PushSetupBanner } from './PushSetupBanner';

interface VolunteerViewProps {
  user: UserProfile;
  weeks: WeekBlock[];
  shifts: ShiftItem[];
  notifications: NotificationRecord[];
  planningConfig: { windowSize: 2 | 4; windowOffset: number };
  onGiveAvailability: (shiftId: string, roleKey: RoleKey) => void;
  onRemoveAvailability: (shiftId: string, roleKey: RoleKey) => void;
  onAddUnavailability: (fromDate: string, toDate: string, reason?: string) => void;
  onRemoveUnavailability: (id: string) => void;
}

export function VolunteerView({
  user,
  weeks,
  shifts,
  notifications,
  planningConfig,
  onGiveAvailability,
  onRemoveAvailability,
  onAddUnavailability,
  onRemoveUnavailability
}: VolunteerViewProps) {
  const [tab, setTab] = useState<'disp' | 'my' | 'alerts'>('disp');
  const [filterMode, setFilterMode] = useState<'ALL' | 'MY_TEAM'>('ALL');
  const [showUnavailModal, setShowUnavailModal] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reason, setReason] = useState('');

  const windowSize = planningConfig.windowSize;
  const minOffset = getCurrentWeekIndex(weeks, shifts);
  const maxOffset = Math.max(minOffset, weeks.length - windowSize);
  const windowOffset = Math.max(minOffset, Math.min(planningConfig.windowOffset, maxOffset));
  const visibleWeeks = weeks.slice(windowOffset, windowOffset + windowSize);
  const visibleWeekIds = new Set(visibleWeeks.map((w) => w.id));
  const activeAndFutureWeekIds = new Set(weeks.slice(minOffset).map((w) => w.id));

  const filteredShifts = shifts.filter((s) => {
    if (s.isDipendente || !visibleWeekIds.has(s.weekId)) return false;
    const isAssignedToMe = (Object.keys(s.crew) as RoleKey[]).some(
      (rk) => s.crew[rk].personId === user.uid
    );
    return filterMode === 'ALL' || s.team === user.team || isAssignedToMe;
  });

  const myShifts: Array<{ shift: ShiftItem; role: RoleKey; status: string }> = [];
  shifts.forEach((s) => {
    if (s.isDipendente || !activeAndFutureWeekIds.has(s.weekId)) return;
    (Object.keys(s.crew) as RoleKey[]).forEach((rk) => {
      if (s.crew[rk].personId === user.uid) {
        myShifts.push({ shift: s, role: rk, status: s.crew[rk].status });
      }
    });
  });

  const myAlerts = notifications.filter((n) => n.volunteerId === user.uid);
  const qualSummary = user.qualifications.map((q) => ROLE_LABELS[q].replace(/^\d+\.\s*/, '')).join(', ');

  return (
    <div className="max-w-lg mx-auto space-y-4 pb-20">
      <PushSetupBanner uid={user.uid} />

      {/* Team & Rotation Card */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-3.5 flex items-center justify-between gap-2 text-xs">
        <div>
          <div className="text-[var(--text-muted)]">
            Periodo aperto ({windowSize === 4 ? '1 Mese · 4 Sett.' : '2 Settimane'}):{' '}
            <strong className="text-[var(--text-main)]">
              {visibleWeeks[0]?.shortLabel.split('–')[0].trim()} –{' '}
              {visibleWeeks[visibleWeeks.length - 1]?.shortLabel.split('–')[1]?.trim()}
            </strong>
          </div>
          <div className="font-semibold mt-0.5">
            {visibleWeeks.map((w, idx) => (
              <span key={w.id}>
                {idx > 0 && ' · '}
                Sett. {windowOffset + idx + 1}: Sq. {w.team}
                {w.team === user.team ? ' (Tua)' : ''}
              </span>
            ))}
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold text-right shrink-0">
          Sq. {user.team}
        </span>
      </div>

      {/* Segnala Non Disponibile Button + Active Periods */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-3.5 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-semibold">Assenze / Periodi di Non Disponibilità</div>
            <div className="text-[var(--text-muted)]">Avvisa i responsabili della tua squadra</div>
          </div>
          <button
            onClick={() => setShowUnavailModal(true)}
            className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Ban className="w-3.5 h-3.5" /> Non disponibile
          </button>
        </div>

        {(user.unavailabilities || []).length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-[var(--border-color)]">
            {(user.unavailabilities || []).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400"
              >
                <span>
                  Dal <strong>{formatItDate(p.fromDate)}</strong> al <strong>{formatItDate(p.toDate)}</strong>
                  {p.reason ? ` · ${p.reason}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveUnavailability(p.id)}
                  className="px-2 py-1 rounded-md border border-red-500/30 hover:bg-red-500/15 font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                  title="Rimuovi indisponibilità"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Rimuovi
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-3 gap-1.5 bg-[var(--bg-card)] border border-[var(--border-color)] p-1 rounded-xl text-xs">
        <button
          onClick={() => setTab('disp')}
          className={`py-2 rounded-lg font-medium flex items-center justify-center gap-1.5 cursor-pointer transition ${
            tab === 'disp' ? 'bg-[#1b4332] text-white' : 'text-[var(--text-muted)]'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" /> Disponibilità
        </button>
        <button
          onClick={() => setTab('my')}
          className={`py-2 rounded-lg font-medium flex items-center justify-center gap-1.5 cursor-pointer transition ${
            tab === 'my' ? 'bg-[#1b4332] text-white' : 'text-[var(--text-muted)]'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" /> I miei Turni ({myShifts.length})
        </button>
        <button
          onClick={() => setTab('alerts')}
          className={`py-2 rounded-lg font-medium flex items-center justify-center gap-1.5 cursor-pointer transition ${
            tab === 'alerts' ? 'bg-[#1b4332] text-white' : 'text-[var(--text-muted)]'
          }`}
        >
          <Bell className="w-3.5 h-3.5" /> Avvisi ({myAlerts.length})
        </button>
      </div>

      {tab === 'disp' && (
        <div className="space-y-3">
          <div className="flex gap-2 text-xs">
            <button
              onClick={() => setFilterMode('ALL')}
              className={`flex-1 py-2 px-3 rounded-xl font-medium cursor-pointer transition ${
                filterMode === 'ALL'
                  ? 'bg-[#1b4332] text-white'
                  : 'bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)]'
              }`}
            >
              Tutte (+ Aiuti Urgenti)
            </button>
            <button
              onClick={() => setFilterMode('MY_TEAM')}
              className={`flex-1 py-2 px-3 rounded-xl font-medium cursor-pointer transition ${
                filterMode === 'MY_TEAM'
                  ? 'bg-[#1b4332] text-white'
                  : 'bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-muted)]'
              }`}
            >
              Solo Mia Squadra ({user.team})
            </button>
          </div>

          {filteredShifts.map((s) => {
            const myRoleInShift: RoleKey | null =
              (Object.keys(s.crew) as RoleKey[]).find((rk) => s.crew[rk].personId === user.uid) || null;

            const openRolesForMe = user.qualifications.filter(
              (rk) => !s.crew[rk].personId && (rk === 'autista' ? Boolean(user.emergencyDriver) : true)
            );
            const unavailPeriod = findUnavailabilityForShift(user, s);
            const restViolation = !myRoleInShift ? findRestViolation(user.uid, s, shifts) : null;

            return (
              <div
                key={s.id}
                className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 space-y-3 text-xs shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">
                      {s.dayLabel}{' '}
                      <span className="text-xs font-normal text-[var(--text-muted)]">({s.dayType})</span>
                    </div>
                    <div className="text-[var(--text-muted)] flex items-center gap-1 mt-0.5">
                      <Clock className="w-3.5 h-3.5" /> {s.slotName}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold ${
                      s.team === user.team
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-red-500/15 text-red-600 dark:text-red-400'
                    }`}
                  >
                    Squadra {s.team}
                  </span>
                </div>

                {/* 4-role crew status */}
                <div className="grid grid-cols-2 gap-1.5">
                  {(['autista', 'capo', 'dae', 'quarto'] as RoleKey[]).map((rk) => {
                    const slot = s.crew[rk];
                    const isMe = slot.personId === user.uid;
                    const isEmpty = !slot.personName;
                    const isOpt = rk === 'quarto';

                    return (
                      <div
                        key={rk}
                        className={`px-2.5 py-1.5 rounded-lg border truncate ${
                          isMe
                            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                            : isEmpty
                            ? isOpt
                              ? 'border-dashed border-[var(--border-color)] text-[var(--text-muted)]'
                              : 'border-dashed border-red-500/40 bg-red-500/5 text-red-600 dark:text-red-400'
                            : 'border-[var(--border-color)] bg-[var(--bg-subtle)]'
                        }`}
                      >
                        {ROLE_LABELS[rk].split(' ')[1]}: {isMe ? 'Tu' : slot.personName || (isOpt ? 'Opz.' : 'Scoperto')}
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap justify-end gap-1.5 pt-1">
                  {myRoleInShift ? (
                    s.crew[myRoleInShift].status === 'IN_ATTESA' ? (
                      <button
                        onClick={() => onRemoveAvailability(s.id, myRoleInShift)}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-semibold cursor-pointer"
                      >
                        ⏳ In attesa · Ritira
                      </button>
                    ) : (
                      <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold">
                        ✓ Confermato ({ROLE_LABELS[myRoleInShift]})
                      </span>
                    )
                  ) : unavailPeriod ? (
                    <span className="px-3 py-1.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 font-medium">
                      🚫 Non disponibile ({formatItDate(unavailPeriod.fromDate)}–{formatItDate(unavailPeriod.toDate)})
                    </span>
                  ) : restViolation ? (
                    <span className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 font-medium">
                      ⚠️ {formatRestViolationMessage(restViolation)}
                    </span>
                  ) : openRolesForMe.length > 0 ? (
                    openRolesForMe.map((rk) => (
                      <button
                        key={rk}
                        onClick={() => onGiveAvailability(s.id, rk)}
                        className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer shadow-sm ${
                          rk === 'quarto'
                            ? 'border border-[var(--border-color)] bg-[var(--bg-subtle)]'
                            : 'bg-[#1b4332] hover:bg-[#2d6a4f] text-white'
                        }`}
                      >
                        + {ROLE_LABELS[rk].replace(/^\d+\.\s*/, '')}
                      </button>
                    ))
                  ) : (
                    <span className="text-[var(--text-muted)] font-medium">Ruoli coperti</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'my' && (
        <div className="space-y-2.5">
          {myShifts.length === 0 ? (
            <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-6 text-center text-xs text-[var(--text-muted)]">
              Nessun turno assegnato al momento.
            </div>
          ) : (
            myShifts.map(({ shift, role, status }) => (
              <div
                key={`${shift.id}-${role}`}
                className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-semibold text-sm">{shift.dayLabel} · {shift.slotName}</div>
                  <div className="text-[var(--text-muted)]">
                    Squadra {shift.team} · {ROLE_LABELS[role]}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full font-semibold ${
                    status === 'IN_ATTESA'
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {status === 'IN_ATTESA' ? '⏳ In attesa' : '✓ Confermato'}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'alerts' && (
        <div className="space-y-2.5">
          {myAlerts.map((n) => (
            <div
              key={n.id}
              className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 space-y-1 text-xs"
            >
              <div className="flex items-center justify-between font-semibold">
                <span>{n.action} · {n.respName}</span>
                <span className={n.status === 'READ' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}>
                  {n.status === 'READ' ? '✓ Letto' : '⏳ Da leggere'}
                </span>
              </div>
              <div className="text-[var(--text-muted)]">{n.detail}</div>
              <div className="text-[var(--text-muted)] font-mono">
                {n.readAt ? `Presa visione: ${n.readAt}` : `Inviato: ${n.sentAt}`}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Non Disponibile */}
      {showUnavailModal && (() => {
        const unavailShiftConflict = findShiftConflictInDateRange(user.uid, fromDate, toDate, shifts);
        return (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!fromDate || !toDate || toDate < fromDate || unavailShiftConflict) return;
              onAddUnavailability(fromDate, toDate, reason.trim() || undefined);
              setFromDate('');
              setToDate('');
              setReason('');
              setShowUnavailModal(false);
            }}
            className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-red-600 dark:text-red-400">Segnala Non Disponibilità</h3>
              <button
                type="button"
                onClick={() => setShowUnavailModal(false)}
                className="text-[var(--text-muted)] cursor-pointer"
              >
                Chiudi ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-medium">Dal giorno</label>
                <input
                  type="date"
                  required
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    if (!toDate || toDate < e.target.value) setToDate(e.target.value);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Fino al giorno</label>
                <input
                  type="date"
                  required
                  min={fromDate}
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-medium">Motivo (opzionale)</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Es. Ferie, Lavoro, Malattia..."
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)]"
              />
            </div>

            {unavailShiftConflict ? (
              <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/40 text-red-600 dark:text-red-400 font-semibold">
                ⛔ Risulti già inserito nel turno {unavailShiftConflict.dayLabel} ({unavailShiftConflict.slotName}). Non puoi dichiararti non disponibile in questo periodo.
              </div>
            ) : (
              <p className="text-[var(--text-muted)]">
                Verrà inviato un avviso ai responsabili della <strong>Squadra {user.team}</strong>.
              </p>
            )}

            <button
              type="submit"
              disabled={Boolean(unavailShiftConflict)}
              className={`w-full py-2.5 rounded-xl text-white font-semibold ${
                unavailShiftConflict
                  ? 'bg-red-700/60 opacity-60 cursor-not-allowed'
                  : 'bg-red-600 hover:bg-red-500 cursor-pointer'
              }`}
            >
              {unavailShiftConflict ? '⛔ Invio negato (turno già presente)' : 'Invia ai Responsabili'}
            </button>
          </form>
        </div>
        );
      })()}
    </div>
  );
}
