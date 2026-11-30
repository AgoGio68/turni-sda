export type TeamId = 'A' | 'B' | 'C';

export type RoleKey = 'autista' | 'capo' | 'dae' | 'quarto';

export type UserRole = 'volontario' | 'dipendente' | 'responsabile' | 'admin';

export type SlotStatus = 'CONFERMATO' | 'IN_ATTESA' | 'SPOSTATO' | 'SCOPERTO' | 'OPZIONALE';

export type NotificationAction =
  | 'CONFERMATO'
  | 'SPOSTATO'
  | 'INSERITO'
  | 'SOSTITUITO'
  | 'CANCELLATO'
  | 'INDISPONIBILE';

export interface UnavailabilityPeriod {
  id: string;
  fromDate: string; // YYYY-MM-DD
  toDate: string;   // YYYY-MM-DD
  reason?: string;
}

export interface UserProfile {
  uid: string;
  badge?: string;
  name: string;
  email?: string;
  phone?: string;
  role: UserRole;
  team: TeamId | 'NONE';
  managedTeam?: TeamId | 'ALL' | null;
  abilitazioneCode?: string;
  emergencyDriver?: boolean;
  qualifications: RoleKey[];
  unavailabilities?: UnavailabilityPeriod[];
  accessToken?: string;
  pin?: string;
  tokenRevoked?: boolean;
  fcmTokens?: string[];
}

export interface CrewSlot {
  personId: string | null;
  personName: string | null;
  status: SlotStatus;
  readState: 'READ' | 'UNREAD' | 'NONE';
}

export interface ShiftItem {
  id: string;
  weekId: string;
  team: TeamId;
  dayLabel: string;
  isoDate?: string;
  dayType: 'Feriale' | 'Festivo';
  slotName: string;
  isDipendente: boolean;
  dipPersonName?: string;
  crew: Record<RoleKey, CrewSlot>;
}

export interface WeekBlock {
  id: string;
  label: string;
  shortLabel: string;
  team: TeamId;
}

export interface NotificationRecord {
  id: string;
  volunteerId: string;
  volunteerName: string;
  respName: string;
  action: NotificationAction;
  detail: string;
  sentAt: string;
  status: 'UNREAD' | 'READ';
  readAt: string | null;
}
