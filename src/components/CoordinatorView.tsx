import { useState } from 'react';
import {
  Ban,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users
} from 'lucide-react';
import type {
  NotificationAction,
  NotificationRecord,
  RoleKey,
  ShiftItem,
  TeamId,
  UserProfile,
  UserRole,
  WeekBlock
} from '../lib/types';
import { ROLE_LABELS } from '../lib/demoData';
import {
  findRestViolation,
  findUnavailabilityForShift,
  formatItDate,
  formatRestViolationMessage,
  getCurrentWeekIndex
} from '../lib/dateUtils';
import { PushSetupBanner } from './PushSetupBanner';

interface CoordinatorViewProps {
  currentUser: UserProfile;
  weeks: WeekBlock[];
  shifts: ShiftItem[];
  volunteers: UserProfile[];
  notifications: NotificationRecord[];
  onAssignOrReplace: (shiftId: string, roleKey: RoleKey, newUser: UserProfile) => void;
  onShiftAction: (
    shiftId: string,
    roleKey: RoleKey,
    action: Extract<NotificationAction, 'CONFERMATO' | 'SPOSTATO' | 'CANCELLATO'>
  ) => void;
  onMoveVolunteer: (fromShiftId: string, fromRoleKey: RoleKey, toShiftId: string, toRoleKey: RoleKey) => void;
  onToggleUserQualification: (uid: string, roleKey: RoleKey) => void;
  onChangeUserTeam: (uid: string, team: TeamId | 'NONE') => void;
  onAddUser: (user: Omit<UserProfile, 'uid'>) => void;
  onRegenerateAccess: (uid: string) => void;
  onSetManagerRole: (uid: string, role: UserRole, managedTeam: TeamId | 'ALL' | null) => void;
  onResetAllShifts: () => void;
  onRemoveUnavailability: (uid: string, periodId: string) => void;
  planningConfig: { windowSize: 2 | 4; windowOffset: number };
  onUpdatePlanningConfig: (next: { windowSize: 2 | 4; windowOffset: number }) => void;
}

const TEAM_BADGE: Record<TeamId, string> = {
  A: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30',
  B: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  C: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
};

export function CoordinatorView({
  currentUser,
  weeks,
  shifts,
  volunteers,
  notifications,
  onAssignOrReplace,
  onShiftAction,
  onMoveVolunteer,
  onToggleUserQualification,
  onChangeUserTeam,
  onAddUser,
  onRegenerateAccess,
  onSetManagerRole,
  onResetAllShifts,
  onRemoveUnavailability,
  planningConfig,
  onUpdatePlanningConfig
}: CoordinatorViewProps) {
  const isSuperAdmin = currentUser.role === 'admin';
  const [section, setSection] = useState<'turni' | 'anagrafica' | 'assenze'>('turni');
  const [teamFilter, setTeamFilter] = useState<'ALL' | TeamId>(
    currentUser.role === 'responsabile' && currentUser.managedTeam && currentUser.managedTeam !== 'ALL'
      ? currentUser.managedTeam
      : 'ALL'
  );
  const [modalCtx, setModalCtx] = useState<{ shiftId: string; roleKey: RoleKey } | null>(null);
  const [selectedUid, setSelectedUid] = useState<string>('');
  const [showMovePicker, setShowMovePicker] = useState(false);
  const [moveTargetShiftId, setMoveTargetShiftId] = useState<string>('');

  // Anagrafica filters & add modal
  const [searchTerm, setSearchTerm] = useState('');
  const [anagTeamFilter, setAnagTeamFilter] = useState<'ALL' | TeamId>('ALL');
  const [anagTypeFilter, setAnagTypeFilter] = useState<'ALL' | 'volontario' | 'dipendente'>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [newBadge, setNewBadge] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('volontario');
  const [newTeam, setNewTeam] = useState<TeamId>('A');
  const [newQuals, setNewQuals] = useState<RoleKey[]>(['dae']);

  const windowSize = planningConfig.windowSize;
  const minOffset = getCurrentWeekIndex(weeks, shifts);
  const maxOffset = Math.max(minOffset, weeks.length - windowSize);
  const windowOffset = Math.max(minOffset, Math.min(planningConfig.windowOffset, maxOffset));
  const visibleWeeks = weeks.slice(windowOffset, windowOffset + windowSize);

  const isEligibleForRole = (v: UserProfile, roleKey: RoleKey) => {
    if (!v.qualifications.includes(roleKey)) return false;
    if (roleKey === 'autista') return Boolean(v.emergencyDriver);
    return true;
  };

  const openModal = (shiftId: string, roleKey: RoleKey) => {
    const sh = shifts.find((s) => s.id === shiftId);
    const currentId = sh?.crew[roleKey].personId;
    const firstAvailable = volunteers.find(
      (v) => v.uid !== currentId && isEligibleForRole(v, roleKey)
    );
    setSelectedUid(firstAvailable?.uid || '');
    setShowMovePicker(false);
    const firstDest = shifts.find(
      (s) => !s.isDipendente && s.id !== shiftId && !s.crew[roleKey].personId
    );
    setMoveTargetShiftId(firstDest?.id || '');
    setModalCtx({ shiftId, roleKey });
  };

  const activeShift = modalCtx ? shifts.find((s) => s.id === modalCtx.shiftId) : null;
  const activeSlot = activeShift && modalCtx ? activeShift.crew[modalCtx.roleKey] : null;
  const selectedVolunteer = volunteers.find((v) => v.uid === selectedUid);
  const selectedUnavail =
    activeShift && selectedVolunteer ? findUnavailabilityForShift(selectedVolunteer, activeShift) : null;
  const selectedRestViolation =
    activeShift && selectedVolunteer ? findRestViolation(selectedVolunteer.uid, activeShift, shifts) : null;
  const movingVolunteer = activeSlot?.personId
    ? volunteers.find((v) => v.uid === activeSlot.personId)
    : undefined;
  const moveTargetShiftObj = moveTargetShiftId
    ? shifts.find((s) => s.id === moveTargetShiftId)
    : undefined;
  const moveTargetUnavail =
    movingVolunteer && moveTargetShiftObj
      ? findUnavailabilityForShift(movingVolunteer, moveTargetShiftObj)
      : null;
  const moveTargetRestViolation =
    movingVolunteer && moveTargetShiftObj
      ? findRestViolation(movingVolunteer.uid, moveTargetShiftObj, shifts, activeShift?.id)
      : null;
  const unreadCount = notifications.filter((n) => n.status === 'UNREAD').length;

  const filteredPeople = volunteers.filter((v) => {
    if (anagTeamFilter !== 'ALL' && v.team !== anagTeamFilter) return false;
    if (anagTypeFilter !== 'ALL' && v.role !== anagTypeFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      return (
        v.name.toLowerCase().includes(q) ||
        (v.badge || '').toLowerCase().includes(q) ||
        (v.email || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCreatePerson = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onAddUser({
      badge: newBadge.trim() || undefined,
      name: newName.trim(),
      email: newEmail.trim() || undefined,
      role: newRole,
      team: newTeam,
      qualifications: newQuals.length ? newQuals : ['quarto']
    });
    setNewBadge('');
    setNewName('');
    setNewEmail('');
    setNewQuals(['dae']);
    setShowAddModal(false);
  };

  const activeUnavailabilities = volunteers
    .flatMap((v) =>
      (v.unavailabilities || []).map((p) => ({
        person: v,
        period: p
      }))
    )
    .filter(({ person }) =>
      teamFilter === 'ALL' ? true : person.team === teamFilter
    )
    .sort((a, b) => a.period.fromDate.localeCompare(b.period.fromDate));

  return (
    <div className="space-y-6">
      <PushSetupBanner uid={currentUser.uid} />

      {/* Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-[var(--bg-card)] border border-[var(--border-color)] p-1 rounded-xl text-xs gap-1">
          <button
            onClick={() => setSection('turni')}
            className={`px-4 py-2 rounded-lg font-semibold inline-flex items-center gap-2 cursor-pointer transition ${
              section === 'turni' ? 'bg-[#1b4332] text-white' : 'text-[var(--text-muted)]'
            }`}
          >
            <CalendarDays className="w-4 h-4" /> Tabellone Turni (2 Settimane)
          </button>
          <button
            onClick={() => setSection('assenze')}
            className={`px-4 py-2 rounded-lg font-semibold inline-flex items-center gap-2 cursor-pointer transition ${
              section === 'assenze' ? 'bg-[#1b4332] text-white' : 'text-[var(--text-muted)]'
            }`}
          >
            <Ban className="w-4 h-4" /> Non Disponibili ({activeUnavailabilities.length})
          </button>
          <button
            onClick={() => setSection('anagrafica')}
            className={`px-4 py-2 rounded-lg font-semibold inline-flex items-center gap-2 cursor-pointer transition ${
              section === 'anagrafica' ? 'bg-[#1b4332] text-white' : 'text-[var(--text-muted)]'
            }`}
          >
            <Users className="w-4 h-4" /> Volontari &amp; Dipendenti ({volunteers.filter((v) => v.role !== 'responsabile').length})
          </button>
        </div>
      </div>

      {section === 'turni' ? (
        <>
          {/* Top KPI & 2-Week Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-[var(--text-muted)]">Finestra Turni (A → B → C)</div>
                <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePlanningConfig({
                        windowSize: 2,
                        windowOffset: Math.max(minOffset, Math.min(windowOffset, Math.max(minOffset, weeks.length - 2)))
                      })
                    }
                    className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer transition ${
                      windowSize === 2 ? 'bg-[#1b4332] text-white' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    2 Sett.
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePlanningConfig({
                        windowSize: 4,
                        windowOffset: Math.max(minOffset, Math.min(windowOffset, Math.max(minOffset, weeks.length - 4)))
                      })
                    }
                    className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer transition ${
                      windowSize === 4 ? 'bg-[#1b4332] text-white' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    1 Mese
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  onClick={() =>
                    onUpdatePlanningConfig({ windowSize, windowOffset: Math.max(minOffset, windowOffset - 1) })
                  }
                  disabled={windowOffset <= minOffset}
                  className="p-1.5 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-semibold text-center">
                  {visibleWeeks[0]?.shortLabel.split('–')[0].trim()} –{' '}
                  {visibleWeeks[visibleWeeks.length - 1]?.shortLabel.split('–')[1]?.trim()}
                </span>
                <button
                  onClick={() =>
                    onUpdatePlanningConfig({ windowSize, windowOffset: Math.min(maxOffset, windowOffset + 1) })
                  }
                  disabled={windowOffset >= maxOffset}
                  className="p-1.5 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap justify-center gap-1.5 text-[11px]">
                {visibleWeeks.map((w, i) => (
                  <span key={w.id} className={`px-2 py-0.5 rounded-full border font-medium ${TEAM_BADGE[w.team]}`}>
                    Sett. {windowOffset + i + 1}: Sq. {w.team}
                  </span>
                ))}
              </div>
            </div>

            <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Avvisi non ancora letti</div>
              <div className="mt-1 text-2xl font-bold text-amber-500">{unreadCount}</div>
              <div className="mt-1 text-xs text-[var(--text-muted)]">Tracciati nel registro contestazioni</div>
            </div>

            <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 flex flex-col justify-between">
              <div className="text-xs text-[var(--text-muted)]">Filtro Squadra &amp; Stampa</div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                {(['ALL', 'A', 'B', 'C'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTeamFilter(t)}
                    className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                      teamFilter === t
                        ? 'bg-[#1b4332] text-white'
                        : 'border border-[var(--border-color)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {t === 'ALL' ? 'Tutte' : `Sq. ${t}`}
                  </button>
                ))}
                <button
                  onClick={() => window.print()}
                  className="ml-auto px-2.5 py-1 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Stampa
                </button>
                {isSuperAdmin && (
                  <button
                    onClick={() => {
                      if (window.confirm('Vuoi azzerare tutti i turni e ripartire vergini (senza nomi)?')) {
                        onResetAllShifts();
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-medium cursor-pointer"
                  >
                    Azzera Turni
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 2-Week Cards */}
          {visibleWeeks
            .filter((w) => teamFilter === 'ALL' || w.team === teamFilter)
            .map((w) => {
              const weekShifts = shifts.filter((s) => s.weekId === w.id);
              return (
                <div
                  key={w.id}
                  className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl overflow-hidden shadow-sm"
                >
                  <div className="px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)]/60 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-bold">{w.label}</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${TEAM_BADGE[w.team]}`}>
                        Squadra {w.team}
                      </span>
                    </div>
                    <span className="text-xs text-[var(--text-muted)]">
                      Clicca su un ruolo per inserire, sostituire, confermare, spostare o cancellare
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--border-color)]">
                    {weekShifts.map((sh) => (
                      <div key={sh.id} className="p-4 space-y-2.5">
                        <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                          <div>
                            <div className="text-sm font-semibold">{sh.dayLabel}</div>
                            <div className="text-xs text-[var(--text-muted)]">{sh.slotName}</div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-medium ${
                              sh.dayType === 'Festivo'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                            }`}
                          >
                            {sh.dayType}
                          </span>
                        </div>

                        {sh.isDipendente ? (
                          <div className="px-3 py-2.5 rounded-xl bg-blue-500/10 border border-blue-500/25 text-xs flex items-center justify-between">
                            <span className="font-medium text-blue-600 dark:text-blue-400">Dipendente in turno</span>
                            <span className="font-semibold">{sh.dipPersonName} ✓</span>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {(['autista', 'capo', 'dae', 'quarto'] as RoleKey[]).map((rk) => {
                              const slot = sh.crew[rk];
                              const isEmpty = !slot.personName;
                              const isOpt = rk === 'quarto';

                              let cls = 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
                              if (slot.status === 'IN_ATTESA') cls = 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30';
                              if (slot.status === 'SPOSTATO') cls = 'bg-blue-500/10 text-blue-600 dark:text-blue-300 border-blue-500/30';
                              if (isEmpty) {
                                cls = isOpt
                                  ? 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border-dashed border-[var(--border-color)]'
                                  : 'bg-red-500/10 text-red-600 dark:text-red-400 border-dashed border-red-500/40';
                              }

                              return (
                                <button
                                  key={rk}
                                  onClick={() => openModal(sh.id, rk)}
                                  className={`w-full px-3 py-2 rounded-lg border ${cls} flex items-center justify-between gap-2 text-xs hover:opacity-85 transition cursor-pointer`}
                                >
                                  <span className="opacity-80 font-medium shrink-0">{ROLE_LABELS[rk]}:</span>
                                  <span className="font-semibold truncate flex-1 text-right">
                                    {slot.personName || (isOpt ? 'Opzionale (+ Aggiungi)' : 'Scoperto (+ Inserisci)')}
                                  </span>
                                  {slot.readState === 'READ' && <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>}
                                  {slot.readState === 'UNREAD' && <span className="text-amber-500 font-bold">⏳</span>}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

          {/* Audit Log */}
          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl overflow-hidden shadow-sm">
            <div className="px-4 py-3 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <div>
                  <h2 className="text-sm font-semibold">Registro Avvisi &amp; Ricevute di Lettura (Audit Contestazioni)</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Log immutabile con data/ora di invio e conferma di lettura del volontario.
                  </p>
                </div>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-color)] font-mono">
                Firestore Immutabile
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-muted)] bg-[var(--bg-subtle)]/50">
                    <th className="py-2.5 px-4 font-medium">Invio</th>
                    <th className="py-2.5 px-4 font-medium">Responsabile</th>
                    <th className="py-2.5 px-4 font-medium">Volontario</th>
                    <th className="py-2.5 px-4 font-medium">Azione &amp; Dettaglio</th>
                    <th className="py-2.5 px-4 font-medium">Presa Visione</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {notifications.map((n) => (
                    <tr key={n.id}>
                      <td className="py-2.5 px-4 font-mono text-[var(--text-muted)]">{n.sentAt}</td>
                      <td className="py-2.5 px-4">{n.respName}</td>
                      <td className="py-2.5 px-4 font-semibold">{n.volunteerName}</td>
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded font-semibold mr-1.5 bg-[var(--bg-subtle)]">{n.action}</span>
                        <span className="text-[var(--text-muted)]">{n.detail}</span>
                      </td>
                      <td className="py-2.5 px-4">
                        {n.status === 'READ' ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">✓ Letto il {n.readAt}</span>
                        ) : (
                          <span className="text-amber-500 font-semibold">⏳ Non ancora letto</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : section === 'assenze' ? (
        /* ==================== SEZIONE NON DISPONIBILI ==================== */
        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl overflow-hidden shadow-sm">
          <div className="p-4 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Ban className="w-4 h-4 text-red-500" />
                Volontari &amp; Dipendenti Non Disponibili
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Consulta rapidamente le assenze segnalate prima di assegnare o spostare i turni.
              </p>
            </div>
            <div className="flex gap-1 text-xs">
              {(['ALL', 'A', 'B', 'C'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTeamFilter(t)}
                  className={`px-2.5 py-1.5 rounded-lg font-medium cursor-pointer ${
                    teamFilter === t ? 'bg-[#1b4332] text-white' : 'border border-[var(--border-color)] bg-[var(--bg-subtle)]'
                  }`}
                >
                  {t === 'ALL' ? 'Tutte Sq.' : `Sq. ${t}`}
                </button>
              ))}
            </div>
          </div>

          {activeUnavailabilities.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)]">
              Nessuna indisponibilità segnalata al momento.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-muted)] bg-[var(--bg-subtle)]/50">
                    <th className="py-2.5 px-4 font-medium">Badge &amp; Nome</th>
                    <th className="py-2.5 px-4 font-medium">Squadra</th>
                    <th className="py-2.5 px-4 font-medium">Periodo di Assenza</th>
                    <th className="py-2.5 px-4 font-medium">Motivo</th>
                    <th className="py-2.5 px-4 font-medium text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {activeUnavailabilities.map(({ person, period }) => (
                    <tr key={`${person.uid}-${period.id}`} className="hover:bg-[var(--bg-subtle)]/30">
                      <td className="py-3 px-4 font-semibold">
                        {person.badge && (
                          <span className="mr-2 px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] font-mono text-[11px]">
                            #{person.badge}
                          </span>
                        )}
                        {person.name}
                        {person.emergencyDriver && (
                          <span className="ml-2 px-1.5 py-0.5 rounded-full bg-red-500/15 text-red-600 dark:text-red-400 text-[10px]">
                            A.e
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] font-semibold">
                          {person.team === 'NONE' ? 'DIP.' : `Squadra ${person.team}`}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-red-600 dark:text-red-400">
                        Dal {formatItDate(period.fromDate)} al {formatItDate(period.toDate)}
                      </td>
                      <td className="py-3 px-4 text-[var(--text-muted)]">
                        {period.reason || '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onRemoveUnavailability(person.uid, period.id)}
                          className="px-2.5 py-1 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 font-medium inline-flex items-center gap-1 cursor-pointer"
                          title="Rimuovi indisponibilità"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Rimuovi
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* ==================== ANAGRAFICA VOLONTARI & DIPENDENTI ==================== */
        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl overflow-hidden shadow-sm">
          <div className="p-4 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">Anagrafica Volontari &amp; Dipendenti</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Gestisci squadra di appartenenza e i ruoli abilitati (puoi cliccare sui badge ruolo per attivarli/disattivarli).
              </p>
            </div>
            <button
              onClick={() => setShowAddModal(true)}
              className="px-3.5 py-2 rounded-xl bg-[#1b4332] hover:bg-[#2d6a4f] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" /> Aggiungi Persona
            </button>
          </div>

          {/* Search & Filters */}
          <div className="p-4 border-b border-[var(--border-color)] bg-[var(--bg-subtle)]/40 flex flex-wrap items-center gap-3 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cerca per nome o email..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] focus:outline-none"
              />
            </div>

            <div className="flex gap-1">
              {(['ALL', 'A', 'B', 'C'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setAnagTeamFilter(t)}
                  className={`px-2.5 py-1.5 rounded-lg font-medium cursor-pointer ${
                    anagTeamFilter === t ? 'bg-[#1b4332] text-white' : 'border border-[var(--border-color)] bg-[var(--bg-card)]'
                  }`}
                >
                  {t === 'ALL' ? 'Tutte Sq.' : `Sq. ${t}`}
                </button>
              ))}
            </div>

            <div className="flex gap-1">
              {(['ALL', 'volontario', 'dipendente'] as const).map((tp) => (
                <button
                  key={tp}
                  onClick={() => setAnagTypeFilter(tp)}
                  className={`px-2.5 py-1.5 rounded-lg font-medium cursor-pointer ${
                    anagTypeFilter === tp ? 'bg-[#1b4332] text-white' : 'border border-[var(--border-color)] bg-[var(--bg-card)]'
                  }`}
                >
                  {tp === 'ALL' ? 'Tutti' : tp === 'volontario' ? 'Volontari' : 'Dipendenti'}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-color)] text-[var(--text-muted)] bg-[var(--bg-subtle)]/50">
                  <th className="py-2.5 px-4 font-medium">Badge &amp; Nome</th>
                  <th className="py-2.5 px-4 font-medium">Abilitazione</th>
                  <th className="py-2.5 px-4 font-medium">Squadra</th>
                  <th className="py-2.5 px-4 font-medium">Ruoli che può occupare (clicca per modificare)</th>
                  <th className="py-2.5 px-4 font-medium">Accesso WhatsApp &amp; PIN</th>
                  {isSuperAdmin && <th className="py-2.5 px-4 font-medium">Nomina Responsabile (SuperAdmin)</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {filteredPeople.map((p) => (
                  <tr key={p.uid} className="hover:bg-[var(--bg-subtle)]/30">
                    <td className="py-3 px-4">
                      <div className="font-semibold flex items-center gap-2">
                        {p.badge && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] font-mono text-[11px]">
                            #{p.badge}
                          </span>
                        )}
                        <span>{p.name}</span>
                      </div>
                      {p.email && <div className="text-[var(--text-muted)]">{p.email}</div>}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          p.role === 'dipendente'
                            ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                            : p.emergencyDriver
                            ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-main)]'
                        }`}
                      >
                        {p.role === 'dipendente'
                          ? 'DIP. (Dipendente)'
                          : p.emergencyDriver
                          ? `${p.abilitazioneCode} · Aut. Emergenza`
                          : `${p.abilitazioneCode || 'a'} · Volontario`}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={p.team}
                        onChange={(e) => onChangeUserTeam(p.uid, e.target.value as TeamId | 'NONE')}
                        className="px-2 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] font-semibold cursor-pointer"
                      >
                        <option value="A">Squadra A</option>
                        <option value="B">Squadra B</option>
                        <option value="C">Squadra C</option>
                        <option value="NONE">Nessuna (DIP.)</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        {(['autista', 'capo', 'dae', 'quarto'] as RoleKey[]).map((rk) => {
                          const active = p.qualifications.includes(rk);
                          return (
                            <button
                              key={rk}
                              onClick={() => onToggleUserQualification(p.uid, rk)}
                              className={`px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition ${
                                active
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                                  : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border-[var(--border-color)] opacity-60 hover:opacity-100'
                              }`}
                            >
                              {active ? '✓ ' : '+ '}
                              {ROLE_LABELS[rk].replace(/^\d+\.\s*/, '')}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-1 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] font-mono">
                          PIN: {p.pin || '----'}
                        </span>
                        <button
                          onClick={() => {
                            const url = `${window.location.origin}/?t=${p.accessToken || ''}`;
                            const msg = encodeURIComponent(
                              `Ciao ${p.name}, ecco il tuo link personale per accedere a Turni SdA (non condividerlo):\n${url}\n\nSe installi l'app su iPhone e te lo richiede, usa:\nBadge: ${p.badge || '-'}\nPIN: ${p.pin || '-'}`
                            );
                            window.open(`https://wa.me/?text=${msg}`, '_blank');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                          title="Invia link personale e PIN su WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                        </button>
                        <button
                          onClick={() => onRegenerateAccess(p.uid)}
                          className="p-1.5 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          title="Rigenera PIN e Link (revoca il precedente)"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    {isSuperAdmin && (
                      <td className="py-3 px-4">
                        {p.role === 'admin' ? (
                          <span className="px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-300 font-bold">
                            ★ SuperAdmin
                          </span>
                        ) : (
                          <select
                            value={p.role === 'responsabile' ? `RESP_${p.managedTeam || 'ALL'}` : 'NONE'}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === 'NONE') {
                                onSetManagerRole(
                                  p.uid,
                                  p.abilitazioneCode === 'DIP.' ? 'dipendente' : 'volontario',
                                  null
                                );
                              } else {
                                const mt = val.replace('RESP_', '') as TeamId | 'ALL';
                                onSetManagerRole(p.uid, 'responsabile', mt);
                              }
                            }}
                            className="px-2 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] font-medium cursor-pointer"
                          >
                            <option value="NONE">Volontario / Dip.</option>
                            <option value="RESP_A">Resp. Squadra A</option>
                            <option value="RESP_B">Resp. Squadra B</option>
                            <option value="RESP_C">Resp. Squadra C</option>
                            <option value="RESP_ALL">Resp. Tutte le Squadre</option>
                          </select>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Gestione Ruolo in Turno */}
      {modalCtx && activeShift && activeSlot && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Gestisci {ROLE_LABELS[modalCtx.roleKey]}</h3>
              <button onClick={() => setModalCtx(null)} className="text-xs text-[var(--text-muted)] cursor-pointer">
                Chiudi ✕
              </button>
            </div>

            <div className="bg-[var(--bg-subtle)] border border-[var(--border-color)] rounded-xl p-3 text-xs space-y-1">
              <div><strong>Turno:</strong> {activeShift.dayLabel} · {activeShift.slotName} (Sq. {activeShift.team})</div>
              <div><strong>Attuale:</strong> {activeSlot.personName || 'Posto libero'}</div>
            </div>

            <div className="space-y-2.5">
              <label className="block text-xs font-medium">
                {activeSlot.personName ? `Sostituisci ${activeSlot.personName} con:` : 'Inserisci manualmente nel turno:'}
              </label>
              {modalCtx.roleKey === 'autista' && (
                <div className="text-[11px] px-2.5 py-1 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 font-medium">
                  Filtro attivo: mostrati solo Autisti di Emergenza (A.e)
                </div>
              )}
              <select
                value={selectedUid}
                onChange={(e) => setSelectedUid(e.target.value)}
                className="w-full min-w-0 bg-[var(--bg-subtle)] border border-[var(--border-color)] rounded-lg px-2.5 py-2.5 text-xs"
              >
                {volunteers
                  .filter(
                    (v) => v.uid !== activeSlot.personId && isEligibleForRole(v, modalCtx.roleKey)
                  )
                  .map((v) => {
                    const unav = findUnavailabilityForShift(v, activeShift);
                    const rest = findRestViolation(v.uid, activeShift, shifts);
                    return (
                      <option key={v.uid} value={v.uid}>
                        {rest ? '⛔ [RIPOSO <11h] ' : unav ? '⚠️ [NON DISP.] ' : ''}
                        {v.badge ? `#${v.badge} ` : ''}{v.name} (Sq. {v.team === 'NONE' ? 'DIP' : v.team})
                      </option>
                    );
                  })}
              </select>
              {selectedRestViolation && (
                <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/40 text-red-600 dark:text-red-400 text-xs font-semibold">
                  ⛔ {formatRestViolationMessage(selectedRestViolation, selectedVolunteer?.name)}
                </div>
              )}
              {selectedUnavail && (
                <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-medium">
                  ⚠️ Attenzione: <strong>{selectedVolunteer?.name}</strong> ha segnalato di NON essere disponibile dal{' '}
                  <strong>{formatItDate(selectedUnavail.fromDate)}</strong> al{' '}
                  <strong>{formatItDate(selectedUnavail.toDate)}</strong>
                  {selectedUnavail.reason ? ` (${selectedUnavail.reason})` : ''}.
                </div>
              )}
              <button
                disabled={Boolean(selectedRestViolation)}
                onClick={() => {
                  if (selectedRestViolation) return;
                  const target = volunteers.find((v) => v.uid === selectedUid);
                  if (target) onAssignOrReplace(modalCtx.shiftId, modalCtx.roleKey, target);
                  setModalCtx(null);
                }}
                className={`w-full py-2.5 px-4 rounded-xl text-white text-xs font-semibold shadow-sm ${
                  selectedRestViolation
                    ? 'bg-red-700/60 opacity-60 cursor-not-allowed'
                    : selectedUnavail
                    ? 'bg-red-600 hover:bg-red-500 cursor-pointer'
                    : 'bg-[#1b4332] hover:bg-[#2d6a4f] cursor-pointer'
                }`}
              >
                {selectedRestViolation
                  ? '⛔ Inserimento negato (riposo < 11h)'
                  : selectedUnavail
                  ? '⚠️ Inserisci comunque (Forza)'
                  : activeSlot.personName
                  ? '✓ Sostituisci e Conferma'
                  : '✓ Conferma e Inserisci nel Turno'}
              </button>
            </div>

            {activeSlot.personName && (
              <div className="pt-3 border-t border-[var(--border-color)] space-y-2">
                <div className="text-xs font-medium">Altre azioni rapide (invia avviso obbligatorio):</div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <button
                    onClick={() => {
                      onShiftAction(modalCtx.shiftId, modalCtx.roleKey, 'CONFERMATO');
                      setModalCtx(null);
                    }}
                    className="py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-semibold cursor-pointer"
                  >
                    ✓ Conferma
                  </button>
                  <button
                    onClick={() => setShowMovePicker((v) => !v)}
                    className="py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
                  >
                    ⇄ Sposta
                  </button>
                  <button
                    onClick={() => {
                      onShiftAction(modalCtx.shiftId, modalCtx.roleKey, 'CANCELLATO');
                      setModalCtx(null);
                    }}
                    className="py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold cursor-pointer"
                  >
                    ✕ Cancella
                  </button>
                </div>

                {showMovePicker && (
                  <div className="pt-2 space-y-2 border-t border-[var(--border-color)]">
                    <label className="block text-xs font-medium">
                      Sposta {activeSlot.personName} in un altro turno ({ROLE_LABELS[modalCtx.roleKey]} libero):
                    </label>
                    <select
                      value={moveTargetShiftId}
                      onChange={(e) => setMoveTargetShiftId(e.target.value)}
                      className="w-full min-w-0 bg-[var(--bg-subtle)] border border-[var(--border-color)] rounded-lg px-2.5 py-2 text-xs"
                    >
                      {shifts
                        .filter(
                          (s) =>
                            !s.isDipendente &&
                            s.id !== activeShift.id &&
                            !s.crew[modalCtx.roleKey].personId
                        )
                        .map((s) => {
                          const unav = movingVolunteer ? findUnavailabilityForShift(movingVolunteer, s) : null;
                          const rest = movingVolunteer
                            ? findRestViolation(movingVolunteer.uid, s, shifts, activeShift.id)
                            : null;
                          return (
                            <option key={s.id} value={s.id}>
                              {rest ? '⛔ [RIPOSO <11h] ' : unav ? '⚠️ [NON DISP.] ' : ''}
                              {s.dayLabel} · {s.slotName} (Sq. {s.team})
                            </option>
                          );
                        })}
                    </select>
                    {moveTargetRestViolation && (
                      <div className="p-2 rounded-lg bg-red-500/15 border border-red-500/40 text-red-600 dark:text-red-400 text-xs font-semibold">
                        ⛔ {formatRestViolationMessage(moveTargetRestViolation, movingVolunteer?.name)}
                      </div>
                    )}
                    {moveTargetUnavail && (
                      <div className="p-2 rounded-lg bg-red-500/15 border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-medium">
                        ⚠️ Attenzione: <strong>{movingVolunteer?.name}</strong> non è disponibile dal{' '}
                        {formatItDate(moveTargetUnavail.fromDate)} al {formatItDate(moveTargetUnavail.toDate)}.
                      </div>
                    )}
                    <button
                      disabled={Boolean(moveTargetRestViolation)}
                      onClick={() => {
                        if (moveTargetRestViolation) return;
                        if (moveTargetShiftId) {
                          onMoveVolunteer(
                            modalCtx.shiftId,
                            modalCtx.roleKey,
                            moveTargetShiftId,
                            modalCtx.roleKey
                          );
                          setModalCtx(null);
                        }
                      }}
                      className={`w-full py-2 rounded-lg text-white text-xs font-semibold ${
                        moveTargetRestViolation
                          ? 'bg-red-700/60 opacity-60 cursor-not-allowed'
                          : moveTargetUnavail
                          ? 'bg-red-600 hover:bg-red-500 cursor-pointer'
                          : 'bg-amber-600 hover:bg-amber-500 cursor-pointer'
                      }`}
                    >
                      {moveTargetRestViolation
                        ? '⛔ Spostamento negato (riposo < 11h)'
                        : moveTargetUnavail
                        ? '⚠️ Sposta comunque (Forza)'
                        : '✓ Conferma Spostamento'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Aggiungi Persona */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePerson}
            className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Nuovo Volontario / Dipendente</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-[var(--text-muted)] cursor-pointer">
                Chiudi ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <label className="font-medium">Nome e Cognome</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Es. Mario Rossi"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Numero Badge</label>
                <input
                  value={newBadge}
                  onChange={(e) => setNewBadge(e.target.value)}
                  placeholder="Es. 341"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-medium">Email (per accesso senza password)</label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="mario.rossi@esempio.it"
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-medium">Tipo</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)]"
                >
                  <option value="volontario">Volontario</option>
                  <option value="dipendente">Dipendente</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-medium">Squadra</label>
                <select
                  value={newTeam}
                  onChange={(e) => setNewTeam(e.target.value as TeamId)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)]"
                >
                  <option value="A">Squadra A</option>
                  <option value="B">Squadra B</option>
                  <option value="C">Squadra C</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-medium">Ruoli che può occupare:</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['autista', 'capo', 'dae', 'quarto'] as RoleKey[]).map((rk) => {
                  const checked = newQuals.includes(rk);
                  return (
                    <button
                      type="button"
                      key={rk}
                      onClick={() =>
                        setNewQuals((prev) =>
                          prev.includes(rk) ? prev.filter((x) => x !== rk) : [...prev, rk]
                        )
                      }
                      className={`px-2.5 py-2 rounded-lg border font-medium text-left cursor-pointer ${
                        checked
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-color)]'
                      }`}
                    >
                      {checked ? '✓ ' : '+ '}
                      {ROLE_LABELS[rk]}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#1b4332] hover:bg-[#2d6a4f] text-white font-semibold cursor-pointer"
            >
              Salva in Anagrafica
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
