import type { NotificationRecord, RoleKey, ShiftItem, TeamId, UserProfile, WeekBlock } from './types';
import { ROSTER_USERS } from './rosterData';

export const ROLE_LABELS: Record<RoleKey, string> = {
  autista: '1. Autista',
  capo: '2. Capo Servizio',
  dae: '3. Op. DAE',
  quarto: '4. Affiancamento (opz.)'
};

export const DEMO_USERS: UserProfile[] = [
  ...ROSTER_USERS,
  {
    uid: 'u-resp',
    badge: 'RESP',
    name: 'Resp. Bianchi',
    email: 'resp.bianchi@sda.it',
    role: 'responsabile',
    team: 'A',
    qualifications: ['capo', 'autista', 'dae']
  }
];

const WEEKDAYS_IT = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
const MONTHS_SHORT_IT = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
const ITALIAN_HOLIDAYS = new Set(['01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '11-01', '12-08', '12-25', '12-26']);
const TEAMS_ORDER: TeamId[] = ['A', 'B', 'C'];

function formatShortDayMonth(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  return `${dd} ${MONTHS_SHORT_IT[d.getMonth()]}`;
}

function formatDayLabel(d: Date): string {
  const wd = WEEKDAYS_IT[d.getDay()];
  return `${wd} ${formatShortDayMonth(d)}`;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isItalianHoliday(d: Date): boolean {
  const mmdd = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return ITALIAN_HOLIDAYS.has(mmdd);
}

function generateOperationalWeeks(
  startWeekNum: number,
  count: number,
  startFridayIso: string,
  startTeamIdx: number
): { weeks: WeekBlock[]; shifts: ShiftItem[] } {
  const weeks: WeekBlock[] = [];
  const shifts: ShiftItem[] = [];
  const [y, m, day] = startFridayIso.split('-').map(Number);

  for (let w = 0; w < count; w++) {
    const weekNum = startWeekNum + w;
    const weekId = `W${weekNum}`;
    const team = TEAMS_ORDER[(startTeamIdx + w) % 3];
    const startFri = new Date(y, m - 1, day + w * 7);
    const endFri = new Date(y, m - 1, day + (w + 1) * 7);

    weeks.push({
      id: weekId,
      label: `Turno Squadra ${team} (${formatDayLabel(startFri)} 20:00 – ${formatDayLabel(endFri)} 20:00)`,
      shortLabel: `${formatShortDayMonth(startFri)} – ${formatShortDayMonth(endFri)} 20:00`,
      team
    });

    const entries: OperationalSlotSpec[] = [];
    // Venerdì inizio turno (sera 20:00-08:00)
    entries.push({
      label: formatDayLabel(startFri),
      isoDate: toIsoDate(startFri),
      dayType: 'Festivo',
      slots: ['Notte (20:00–08:00)']
    });

    // Sabato -> Giovedì
    for (let offset = 1; offset <= 6; offset++) {
      const cur = new Date(startFri.getFullYear(), startFri.getMonth(), startFri.getDate() + offset);
      const dow = cur.getDay(); // 6=Sab, 0=Dom, 1..4=Lun..Gio
      const holiday = dow === 6 || dow === 0 || isItalianHoliday(cur);
      const dayType: 'Feriale' | 'Festivo' = holiday ? 'Festivo' : 'Feriale';
      const morning = holiday ? 'Mattina (08:00–13:00)' : 'Mattina (06:00–13:00)';
      const night = dow === 6 ? 'Notte (20:00–08:00)' : 'Notte (20:00–06:00)';
      entries.push({
        label: formatDayLabel(cur),
        isoDate: toIsoDate(cur),
        dayType,
        slots: [morning, 'Pomeriggio (13:00–20:00)', night]
      });
    }

    // Venerdì fine turno (mattina e pomeriggio fino alle 20:00)
    const endHoliday = isItalianHoliday(endFri);
    entries.push({
      label: formatDayLabel(endFri),
      isoDate: toIsoDate(endFri),
      dayType: endHoliday ? 'Festivo' : 'Feriale',
      slots: [endHoliday ? 'Mattina (08:00–13:00)' : 'Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)']
    });

    shifts.push(...buildOperationalWeek(weekId, team, entries));
  }

  return { weeks, shifts };
}

const extraPlan = generateOperationalWeeks(5, 12, '2026-12-25', 1); // W5..W16 (fino a Marzo 2027)

export const INITIAL_WEEKS: WeekBlock[] = [
  { id: 'W1', label: 'Turno Squadra A (Lun 30 Nov – Ven 04 Dic 20:00)', shortLabel: '30 Nov – 04 Dic 20:00', team: 'A' },
  { id: 'W2', label: 'Turno Squadra B (Ven 04 Dic 20:00 – Ven 11 Dic 20:00)', shortLabel: '04 Dic – 11 Dic 20:00', team: 'B' },
  { id: 'W3', label: 'Turno Squadra C (Ven 11 Dic 20:00 – Ven 18 Dic 20:00)', shortLabel: '11 Dic – 18 Dic 20:00', team: 'C' },
  { id: 'W4', label: 'Turno Squadra A (Ven 18 Dic 20:00 – Ven 25 Dic 20:00)', shortLabel: '18 Dic – 25 Dic 20:00', team: 'A' },
  ...extraPlan.weeks
];

function emptyCrew(): ShiftItem['crew'] {
  return {
    autista: { personId: null, personName: null, status: 'SCOPERTO', readState: 'NONE' },
    capo: { personId: null, personName: null, status: 'SCOPERTO', readState: 'NONE' },
    dae: { personId: null, personName: null, status: 'SCOPERTO', readState: 'NONE' },
    quarto: { personId: null, personName: null, status: 'OPZIONALE', readState: 'NONE' }
  };
}

interface OperationalSlotSpec {
  label: string;
  isoDate: string;
  dayType: 'Feriale' | 'Festivo';
  slots: string[];
}

/**
 * Rotazione settimanale con cambio squadra il Venerdì sera alle 20:00:
 * - Lunedì-Venerdì feriali: 06:00-13:00, 13:00-20:00, 20:00-06:00
 * - Da Venerdì sera 20:00 (subentra nuova squadra) a Domenica pomeriggio:
 *   - Ven notte: 20:00-08:00
 *   - Sabato: 08:00-13:00, 13:00-20:00, 20:00-08:00
 *   - Domenica: 08:00-13:00, 13:00-20:00, poi torna feriale (20:00-06:00)
 */
function buildOperationalWeek(weekId: string, team: TeamId, entries: OperationalSlotSpec[]): ShiftItem[] {
  const result: ShiftItem[] = [];
  entries.forEach((entry, idx) => {
    const dPad = String(idx).padStart(2, '0');
    entry.slots.forEach((slotName, sIdx) => {
      result.push({
        id: `${weekId}-d${dPad}-s${sIdx}`,
        weekId,
        team,
        dayLabel: entry.label,
        isoDate: entry.isoDate,
        dayType: entry.dayType,
        slotName,
        isDipendente: false,
        crew: emptyCrew()
      });
    });
  });
  return result;
}

const w1Shifts = buildOperationalWeek('W1', 'A', [
  { label: 'Lun 30 Nov', isoDate: '2026-11-30', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Mar 01 Dic', isoDate: '2026-12-01', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Mer 02 Dic', isoDate: '2026-12-02', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Gio 03 Dic', isoDate: '2026-12-03', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Ven 04 Dic', isoDate: '2026-12-04', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)'] }
]);

const w2Shifts = buildOperationalWeek('W2', 'B', [
  { label: 'Ven 04 Dic', isoDate: '2026-12-04', dayType: 'Festivo', slots: ['Notte (20:00–08:00)'] },
  { label: 'Sab 05 Dic', isoDate: '2026-12-05', dayType: 'Festivo', slots: ['Mattina (08:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–08:00)'] },
  { label: 'Dom 06 Dic', isoDate: '2026-12-06', dayType: 'Festivo', slots: ['Mattina (08:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Lun 07 Dic', isoDate: '2026-12-07', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Mar 08 Dic', isoDate: '2026-12-08', dayType: 'Festivo', slots: ['Mattina (08:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Mer 09 Dic', isoDate: '2026-12-09', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Gio 10 Dic', isoDate: '2026-12-10', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Ven 11 Dic', isoDate: '2026-12-11', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)'] }
]);

const w3Shifts = buildOperationalWeek('W3', 'C', [
  { label: 'Ven 11 Dic', isoDate: '2026-12-11', dayType: 'Festivo', slots: ['Notte (20:00–08:00)'] },
  { label: 'Sab 12 Dic', isoDate: '2026-12-12', dayType: 'Festivo', slots: ['Mattina (08:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–08:00)'] },
  { label: 'Dom 13 Dic', isoDate: '2026-12-13', dayType: 'Festivo', slots: ['Mattina (08:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Lun 14 Dic', isoDate: '2026-12-14', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Mar 15 Dic', isoDate: '2026-12-15', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Mer 16 Dic', isoDate: '2026-12-16', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Gio 17 Dic', isoDate: '2026-12-17', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Ven 18 Dic', isoDate: '2026-12-18', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)'] }
]);

const w4Shifts = buildOperationalWeek('W4', 'A', [
  { label: 'Ven 18 Dic', isoDate: '2026-12-18', dayType: 'Festivo', slots: ['Notte (20:00–08:00)'] },
  { label: 'Sab 19 Dic', isoDate: '2026-12-19', dayType: 'Festivo', slots: ['Mattina (08:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–08:00)'] },
  { label: 'Dom 20 Dic', isoDate: '2026-12-20', dayType: 'Festivo', slots: ['Mattina (08:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Lun 21 Dic', isoDate: '2026-12-21', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Mar 22 Dic', isoDate: '2026-12-22', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Mer 23 Dic', isoDate: '2026-12-23', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Gio 24 Dic', isoDate: '2026-12-24', dayType: 'Feriale', slots: ['Mattina (06:00–13:00)', 'Pomeriggio (13:00–20:00)', 'Notte (20:00–06:00)'] },
  { label: 'Ven 25 Dic', isoDate: '2026-12-25', dayType: 'Festivo', slots: ['Mattina (08:00–13:00)', 'Pomeriggio (13:00–20:00)'] }
]);

export const INITIAL_SHIFTS: ShiftItem[] = [
  ...w1Shifts,
  ...w2Shifts,
  ...w3Shifts,
  ...w4Shifts,
  ...extraPlan.shifts
];

export const INITIAL_NOTIFICATIONS: NotificationRecord[] = [];
