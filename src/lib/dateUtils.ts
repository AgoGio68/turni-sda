import type { ShiftItem, UnavailabilityPeriod, UserProfile, WeekBlock } from './types';

const MONTHS_IT: Record<string, string> = {
  gen: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  mag: '05',
  giu: '06',
  lug: '07',
  ago: '08',
  set: '09',
  ott: '10',
  nov: '11',
  dic: '12'
};

/**
 * Ricava la data ISO (YYYY-MM-DD) di un turno (da `isoDate` o dal `dayLabel` es. "Lun 30 Nov").
 */
export function getShiftIsoDate(shift: Pick<ShiftItem, 'isoDate' | 'dayLabel'>): string {
  if (shift.isoDate) return shift.isoDate;
  const parts = shift.dayLabel.trim().split(/\s+/);
  if (parts.length >= 3) {
    const day = parts[1].padStart(2, '0');
    const monthKey = parts[2].toLowerCase().slice(0, 3);
    const month = MONTHS_IT[monthKey] || '12';
    const year = month === '01' ? '2027' : '2026';
    return `${year}-${month}-${day}`;
  }
  return '';
}

export function findUnavailabilityForShift(
  person: Pick<UserProfile, 'unavailabilities'> | undefined,
  shift: Pick<ShiftItem, 'isoDate' | 'dayLabel'>
): UnavailabilityPeriod | null {
  if (!person?.unavailabilities?.length) return null;
  const iso = getShiftIsoDate(shift);
  if (!iso) return null;
  return (
    person.unavailabilities.find((p) => iso >= p.fromDate && iso <= p.toDate) || null
  );
}

export function formatItDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const MIN_REST_HOURS = 11;
const MIN_REST_MS = MIN_REST_HOURS * 60 * 60 * 1000;

export interface RestViolation {
  conflictShift: ShiftItem;
  gapHours: number;
  type: 'overlap' | 'before' | 'after';
}

/**
 * Calcola inizio e fine (in ms epoch locali) di un turno dal suo `isoDate`/`dayLabel` e `slotName` (es. "20:00-06:00").
 */
export function getShiftTimeBounds(
  shift: Pick<ShiftItem, 'isoDate' | 'dayLabel' | 'slotName'>
): { startMs: number; endMs: number } | null {
  const iso = getShiftIsoDate(shift);
  if (!iso) return null;
  const [yearStr, monthStr, dayStr] = iso.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!year || !month || !day) return null;

  const match = shift.slotName.match(/(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/);
  if (!match) return null;

  const startH = Number(match[1]);
  const startM = Number(match[2]);
  const endH = Number(match[3]);
  const endM = Number(match[4]);

  const start = new Date(year, month - 1, day, startH, startM, 0, 0);
  const end = new Date(year, month - 1, day, endH, endM, 0, 0);
  if (end.getTime() <= start.getTime()) {
    end.setDate(end.getDate() + 1);
  }
  return { startMs: start.getTime(), endMs: end.getTime() };
}

/**
 * Verifica se l'inserimento di `personId` in `targetShift` viola il riposo minimo di 11 ore
 * rispetto a qualsiasi altro turno già assegnato alla stessa persona.
 */
export function findRestViolation(
  personId: string,
  targetShift: Pick<ShiftItem, 'id' | 'isoDate' | 'dayLabel' | 'slotName'>,
  allShifts: ShiftItem[],
  excludeShiftId?: string
): RestViolation | null {
  const targetBounds = getShiftTimeBounds(targetShift);
  if (!targetBounds) return null;

  for (const s of allShifts) {
    if (s.id === excludeShiftId) continue;
    const isAssigned = Object.values(s.crew).some((slot) => slot.personId === personId);
    if (!isAssigned) continue;

    const sBounds = getShiftTimeBounds(s);
    if (!sBounds) continue;

    if (targetBounds.startMs < sBounds.endMs && sBounds.startMs < targetBounds.endMs) {
      return { conflictShift: s, gapHours: 0, type: 'overlap' };
    }

    if (sBounds.endMs <= targetBounds.startMs) {
      const gapMs = targetBounds.startMs - sBounds.endMs;
      if (gapMs < MIN_REST_MS) {
        return {
          conflictShift: s,
          gapHours: Math.round((gapMs / 3600000) * 10) / 10,
          type: 'after'
        };
      }
    }

    if (targetBounds.endMs <= sBounds.startMs) {
      const gapMs = sBounds.startMs - targetBounds.endMs;
      if (gapMs < MIN_REST_MS) {
        return {
          conflictShift: s,
          gapHours: Math.round((gapMs / 3600000) * 10) / 10,
          type: 'before'
        };
      }
    }
  }

  return null;
}

export function formatRestViolationMessage(violation: RestViolation, personName?: string): string {
  const who = personName ? `${personName} ` : '';
  const ref = `${violation.conflictShift.dayLabel} (${violation.conflictShift.slotName})`;
  if (violation.type === 'overlap') {
    return `Inserimento negato: ${who}ha già un turno sovrapposto il ${ref}.`;
  }
  return `Inserimento negato: riposo minimo di ${MIN_REST_HOURS} ore non rispettato (${violation.gapHours}h rispetto al turno ${ref}).`;
}

export function findShiftConflictInDateRange(
  personId: string,
  fromDate: string,
  toDate: string,
  allShifts: ShiftItem[]
): ShiftItem | null {
  if (!fromDate || !toDate || toDate < fromDate) return null;
  for (const s of allShifts) {
    const isAssigned = Object.values(s.crew).some((slot) => slot.personId === personId);
    if (!isAssigned) continue;
    const iso = getShiftIsoDate(s);
    if (iso && iso >= fromDate && iso <= toDate) {
      return s;
    }
  }
  return null;
}

/**
 * Restituisce l'indice in `weeks` della settimana operativa corrente (quella non ancora terminata
 * rispetto a `nowMs`), così da mostrare sempre dalla settimana attuale in poi ed escludere quelle già passate.
 */
export function getCurrentWeekIndex(
  weeks: WeekBlock[],
  shifts: ShiftItem[],
  nowMs: number = Date.now()
): number {
  if (!weeks.length) return 0;

  const weekEndById = new Map<string, number>();
  for (const s of shifts) {
    const bounds = getShiftTimeBounds(s);
    if (!bounds) continue;
    const prev = weekEndById.get(s.weekId);
    if (prev === undefined || bounds.endMs > prev) {
      weekEndById.set(s.weekId, bounds.endMs);
    }
  }

  for (let i = 0; i < weeks.length; i++) {
    const endMs = weekEndById.get(weeks[i].id);
    if (endMs !== undefined && nowMs < endMs) {
      return i;
    }
  }

  return Math.max(0, weeks.length - 1);
}
