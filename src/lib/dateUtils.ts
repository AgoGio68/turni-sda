import type { ShiftItem, UnavailabilityPeriod, UserProfile } from './types';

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
