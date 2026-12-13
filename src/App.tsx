import { useEffect, useState } from 'react';
import { LogOut, Moon, Sun, Users } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import {
  auth,
  completeEmailLinkSignIn,
  db,
  fetchRosterSecrets,
  isFirebaseConfigured,
  listenForegroundPush,
  logoutUser,
  resetShiftsOnServer,
  seedFirestoreData,
  signInWithTokenOrPin,
  syncPushTokenIfGranted,
  updateManagerRole
} from './lib/firebase';
import {
  DEMO_USERS,
  INITIAL_NOTIFICATIONS,
  INITIAL_SHIFTS,
  INITIAL_WEEKS,
  ROLE_LABELS
} from './lib/demoData';
import type {
  NotificationAction,
  NotificationRecord,
  RoleKey,
  ShiftItem,
  TeamId,
  UserProfile,
  UserRole
} from './lib/types';
import { useTheme } from './contexts/ThemeContext';
import { LoginScreen } from './components/LoginScreen';
import { VolunteerView } from './components/VolunteerView';
import { CoordinatorView } from './components/CoordinatorView';
import { BlockingAlertModal } from './components/BlockingAlertModal';
import { APP_VERSION_LABEL, RELEASE_NOTES } from './lib/versionInfo';
import {
  findRestViolation,
  findShiftConflictInDateRange,
  formatItDate,
  getCurrentWeekIndex,
  formatRestViolationMessage
} from './lib/dateUtils';

function formatNow() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(
    d.getHours()
  ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatFsValue(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    const d = (val as { toDate: () => Date }).toDate();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(
      d.getHours()
    ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return String(val);
}

const LOCAL_USER_KEY = 'turni_sda_local_user';

export function App() {
  const { theme, toggleTheme } = useTheme();
  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const saved = window.localStorage.getItem(LOCAL_USER_KEY);
      return saved ? (JSON.parse(saved) as UserProfile) : null;
    } catch {
      return null;
    }
  });
  const [autoLoggingIn, setAutoLoggingIn] = useState(false);
  const [fbAuthReady, setFbAuthReady] = useState(false);
  const [authChecked, setAuthChecked] = useState(!isFirebaseConfigured);
  const [syncLive, setSyncLive] = useState(false);
  const [viewOverride, setViewOverride] = useState<'volontario' | 'responsabile'>(() =>
    user?.role === 'responsabile' || user?.role === 'admin' ? 'responsabile' : 'volontario'
  );
  const [usersList, setUsersList] = useState<UserProfile[]>(DEMO_USERS);
  const [shifts, setShifts] = useState<ShiftItem[]>(INITIAL_SHIFTS);
  const [notifications, setNotifications] = useState<NotificationRecord[]>(INITIAL_NOTIFICATIONS);
  const [planningConfig, setPlanningConfig] = useState<{ windowSize: 2 | 4; windowOffset: number }>(() => {
    const minOffset = getCurrentWeekIndex(INITIAL_WEEKS, INITIAL_SHIFTS);
    try {
      const raw = window.localStorage.getItem('turni_sda_planning_config');
      if (raw) {
        const parsed = JSON.parse(raw) as { windowSize?: number; windowOffset?: number };
        const ws = parsed.windowSize === 4 ? 4 : 2;
        const wo =
          typeof parsed.windowOffset === 'number' && parsed.windowOffset >= minOffset
            ? parsed.windowOffset
            : minOffset;
        return { windowSize: ws, windowOffset: wo };
      }
    } catch {
      // ignore
    }
    return { windowSize: 2, windowOffset: minOffset };
  });
  const [toast, setToast] = useState<string | null>(null);
  const [showReleaseNotes, setShowReleaseNotes] = useState<boolean>(() => {
    return window.localStorage.getItem('turni_sda_seen_version') !== APP_VERSION_LABEL;
  });

  const dismissReleaseNotes = () => {
    window.localStorage.setItem('turni_sda_seen_version', APP_VERSION_LABEL);
    setShowReleaseNotes(false);
  };

  const persistUser = (u: UserProfile | null) => {
    setUser(u);
    if (u) {
      window.localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(u));
      setViewOverride(u.role === 'responsabile' || u.role === 'admin' ? 'responsabile' : 'volontario');
    } else {
      window.localStorage.removeItem(LOCAL_USER_KEY);
    }
  };

  // 1. Auth & URL WhatsApp Token (?t=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('t');
    if (urlToken) {
      setAutoLoggingIn(true);
      (async () => {
        try {
          if (isFirebaseConfigured) {
            const profile = await signInWithTokenOrPin({ token: urlToken });
            persistUser(profile);
          }
        } catch (err) {
          console.error('Login con token fallito:', err);
        } finally {
          window.history.replaceState({}, document.title, window.location.pathname);
          setAutoLoggingIn(false);
        }
      })();
    }

    if (!isFirebaseConfigured || !auth) return;

    completeEmailLinkSignIn().catch(console.error);

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFbAuthReady(Boolean(fbUser));
      setAuthChecked(true);
      if (!fbUser) {
        setSyncLive(false);
        return;
      }
      if (fbUser && db) {
        try {
          const userSnap = await getDoc(doc(db, 'utenti', fbUser.uid));
          if (userSnap.exists()) {
            const data = userSnap.data() as UserProfile;
            persistUser({ ...data, uid: fbUser.uid });
            return;
          }
        } catch (e) {
          console.error('Errore lettura profilo Firestore:', e);
        }

        const matched = DEMO_USERS.find(
          (u) => u.uid === fbUser.uid || (fbUser.email && u.email === fbUser.email)
        );
        const isPrimaryResp = fbUser.email === 'soccorsomandello@gmail.com';
        const resolved: UserProfile = matched || {
          uid: fbUser.uid,
          name: fbUser.email?.split('@')[0] || 'Utente',
          email: fbUser.email || undefined,
          role: isPrimaryResp ? 'responsabile' : 'volontario',
          team: isPrimaryResp ? 'A' : 'B',
          qualifications: ['autista', 'capo', 'dae', 'quarto']
        };
        persistUser(resolved);
      }
    });

    listenForegroundPush((title, body) => {
      setToast(`${title}: ${body}`);
      setTimeout(() => setToast(null), 6000);
    });

    return () => unsub();
  }, []);

  // 1b. Controllo automatico versione: forza l'aggiornamento su tutti i cell/PC/Mac ad ogni nuovo rilascio
  useEffect(() => {
    let reloading = false;
    const checkVersion = async () => {
      if (reloading) return;
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { version?: string };
        if (data.version && data.version !== __APP_VERSION__) {
          reloading = true;
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
          if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map((r) => r.update()));
          }
          window.location.reload();
        }
      } catch {
        // ignore offline errors
      }
    };

    checkVersion();
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkVersion();
    };
    window.addEventListener('focus', checkVersion);
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(checkVersion, 60000);

    return () => {
      window.removeEventListener('focus', checkVersion);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
    };
  }, []);

  // 2. Real-time Firestore listeners (utenti, turni, notifiche_turni)
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !fbAuthReady || !auth?.currentUser || !user) return;
    syncPushTokenIfGranted(user.uid);
    const firestore = db;
    const isMgr = user.role === 'responsabile' || user.role === 'admin';

    const unsubUsers = onSnapshot(collection(firestore, 'utenti'), async (snap) => {
      if (snap.size < 5) {
        if (isMgr) {
          seedFirestoreData(DEMO_USERS, INITIAL_SHIFTS).catch(console.error);
        }
        if (snap.empty) return;
      }
      let secrets: Record<string, { pin: string; accessToken: string; tokenRevoked: boolean }> = {};
      if (isMgr) {
        try {
          secrets = await fetchRosterSecrets();
        } catch {
          // ignore if not manager
        }
      }
      const list: UserProfile[] = [];
      snap.forEach((d) => {
        const data = d.data() as UserProfile;
        const sec = secrets[d.id];
        list.push({
          ...data,
          uid: d.id,
          name: data.name || 'Senza Nome',
          qualifications: Array.isArray(data.qualifications)
            ? data.qualifications
            : ['autista', 'capo', 'dae', 'quarto'],
          pin: sec?.pin,
          accessToken: sec?.accessToken,
          tokenRevoked: sec?.tokenRevoked
        });
      });
      list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setUsersList(list);
    });

    const unsubShifts = onSnapshot(collection(firestore, 'turni'), (snap) => {
      if (snap.empty) {
        if (isMgr) {
          seedFirestoreData(DEMO_USERS, INITIAL_SHIFTS).catch(console.error);
        }
        return;
      }
      const hasLegacyShift = snap.docs.some((d) => !/-d\d{2}-s\d+$/.test(d.id));
      if (hasLegacyShift && user.role === 'admin') {
        resetShiftsOnServer(INITIAL_SHIFTS).catch(console.error);
        return;
      }
      const defaultSlot = (opt = false) => ({
        personId: null,
        personName: null,
        status: (opt ? 'OPZIONALE' : 'SCOPERTO') as 'OPZIONALE' | 'SCOPERTO',
        readState: 'NONE' as const
      });
      const list: ShiftItem[] = [];
      const seenIds = new Set<string>();
      snap.forEach((d) => {
        if (!/-d\d{2}-s\d+$/.test(d.id)) return;
        seenIds.add(d.id);
        const raw = d.data() as ShiftItem;
        const c = raw.crew || ({} as ShiftItem['crew']);
        list.push({
          ...raw,
          id: d.id,
          crew: {
            autista: c.autista || defaultSlot(false),
            capo: c.capo || defaultSlot(false),
            dae: c.dae || defaultSlot(false),
            quarto: c.quarto || defaultSlot(true)
          }
        });
      });
      const missingShifts = INITIAL_SHIFTS.filter((s) => !seenIds.has(s.id));
      if (missingShifts.length > 0) {
        list.push(...missingShifts);
        if (isMgr) {
          Promise.all(
            missingShifts.map((s) =>
              setDoc(doc(firestore, 'turni', s.id), { ...s, updatedAt: serverTimestamp() }, { merge: true })
            )
          ).catch(console.error);
        }
      }
      list.sort((a, b) => {
        const wa = Number(a.weekId.replace(/\D/g, '')) || 0;
        const wb = Number(b.weekId.replace(/\D/g, '')) || 0;
        if (wa !== wb) return wa - wb;
        return a.id.localeCompare(b.id);
      });
      setShifts(list);
      setSyncLive(true);
    }, (err) => {
      console.error('Errore listener turni:', err);
      setSyncLive(false);
      setToast(`Errore sincronizzazione turni: ${err.message}`);
    });

    const notifQuery = isMgr
      ? query(collection(firestore, 'notifiche_turni'), orderBy('createdAt', 'desc'))
      : query(
          collection(firestore, 'notifiche_turni'),
          where('volunteerId', '==', user.uid)
        );

    const unsubNotifs = onSnapshot(notifQuery, (snap) => {
      const list: NotificationRecord[] = [];
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        list.push({
          id: d.id,
          volunteerId: String(data.volunteerId || ''),
          volunteerName: String(data.volunteerName || ''),
          respName: String(data.respName || ''),
          action: (data.action as NotificationAction) || 'CONFERMATO',
          detail: String(data.detail || ''),
          sentAt: formatFsValue(data.sentAt) || formatFsValue(data.createdAt) || '',
          status: data.status === 'READ' ? 'READ' : 'UNREAD',
          readAt: formatFsValue(data.readAt)
        });
      });
      list.sort((a, b) => b.sentAt.localeCompare(a.sentAt));
      setNotifications(list);
    }, (err) => {
      console.error('Errore listener notifiche:', err);
    });

    const handleResetAllShifts = async () => {
    setShifts(INITIAL_SHIFTS);
    setNotifications([]);
    if (isFirebaseConfigured && auth?.currentUser && user.role === 'admin') {
      try {
        await resetShiftsOnServer(INITIAL_SHIFTS);
        setToast('Tutti i turni azzerati! Ripartiti vergini.');
        setTimeout(() => setToast(null), 4000);
      } catch (err) {
        console.error('Errore azzeramento turni:', err);
      }
    }
  };

    const unsubConfig = onSnapshot(doc(firestore, 'config', 'planning'), (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as { windowSize?: number; windowOffset?: number };
      const minOffset = getCurrentWeekIndex(INITIAL_WEEKS, INITIAL_SHIFTS);
      const next = {
        windowSize: (data.windowSize === 4 ? 4 : 2) as 2 | 4,
        windowOffset:
          typeof data.windowOffset === 'number' && data.windowOffset >= minOffset
            ? data.windowOffset
            : minOffset
      };
      setPlanningConfig(next);
      window.localStorage.setItem('turni_sda_planning_config', JSON.stringify(next));
    });

    return () => {
      unsubUsers();
      unsubShifts();
      unsubNotifs();
      unsubConfig();
    };
  }, [fbAuthReady, user?.uid, user?.role]);

  if (isFirebaseConfigured && !authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs text-[var(--text-muted)]">
        Verifica sessione in corso...
      </div>
    );
  }

  if (!user || (isFirebaseConfigured && !fbAuthReady)) {
    return <LoginScreen onLoginSuccess={persistUser} autoLoggingIn={autoLoggingIn} />;
  }

  const isManagerUser = user.role === 'responsabile' || user.role === 'admin';

  const unreadForUser =
    notifications.find((n) => n.volunteerId === user.uid && n.status === 'UNREAD') || null;

  const handleAcknowledge = async (notifId: string) => {
    const t = formatNow();
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, status: 'READ', readAt: t } : n))
    );
    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        await updateDoc(doc(db, 'notifiche_turni', notifId), {
          status: 'READ',
          readAt: serverTimestamp()
        });
      } catch (e) {
        console.error('Errore presa visione su Firestore:', e);
      }
    }
  };

  const handleGiveAvail = async (shiftId: string, roleKey: RoleKey) => {
    const target = shifts.find((s) => s.id === shiftId);
    if (!target) return;

    const restViolation = findRestViolation(user.uid, target, shifts);
    if (restViolation) {
      setToast(formatRestViolationMessage(restViolation));
      setTimeout(() => setToast(null), 5000);
      return;
    }

    const nextCrew = {
      ...target.crew,
      [roleKey]: {
        personId: user.uid,
        personName: user.name,
        status: 'IN_ATTESA' as const,
        readState: 'NONE' as const
      }
    };
    setShifts((prev) => prev.map((sh) => (sh.id === shiftId ? { ...sh, crew: nextCrew } : sh)));

    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        await updateDoc(doc(db, 'turni', shiftId), {
          crew: nextCrew,
          updatedAt: serverTimestamp()
        });
      } catch (e) {
        console.error('Errore invio disponibilità su Firestore:', e);
      }
    }
  };

  const handleRemoveAvail = async (shiftId: string, roleKey: RoleKey) => {
    const target = shifts.find((s) => s.id === shiftId);
    if (!target) return;
    const nextCrew = {
      ...target.crew,
      [roleKey]: {
        personId: null,
        personName: null,
        status: roleKey === 'quarto' ? ('OPZIONALE' as const) : ('SCOPERTO' as const),
        readState: 'NONE' as const
      }
    };
    setShifts((prev) => prev.map((sh) => (sh.id === shiftId ? { ...sh, crew: nextCrew } : sh)));

    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        await updateDoc(doc(db, 'turni', shiftId), {
          crew: nextCrew,
          updatedAt: serverTimestamp()
        });
      } catch (e) {
        console.error('Errore ritiro disponibilità su Firestore:', e);
      }
    }
  };

  const createFirestoreNotification = async (record: Omit<NotificationRecord, 'id'>) => {
    const localId = `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (isFirebaseConfigured && db && auth?.currentUser) {
      await setDoc(doc(db, 'notifiche_turni', localId), {
        ...record,
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        readAt: null
      });
    } else {
      setNotifications((prev) => [{ ...record, id: localId }, ...prev]);
    }
  };

  const handleAssignOrReplace = async (shiftId: string, roleKey: RoleKey, newUser: UserProfile) => {
    const targetShift = shifts.find((s) => s.id === shiftId);
    if (!targetShift) return;

    const restViolation = findRestViolation(newUser.uid, targetShift, shifts);
    if (restViolation) {
      setToast(formatRestViolationMessage(restViolation, newUser.name));
      setTimeout(() => setToast(null), 5000);
      return;
    }

    const oldSlot = targetShift.crew[roleKey];
    const now = formatNow();

    const nextCrew = {
      ...targetShift.crew,
      [roleKey]: {
        personId: newUser.uid,
        personName: newUser.name,
        status: 'CONFERMATO' as const,
        readState: 'UNREAD' as const
      }
    };
    setShifts((prev) => prev.map((sh) => (sh.id === shiftId ? { ...sh, crew: nextCrew } : sh)));

    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        await setDoc(
          doc(db, 'turni', shiftId),
          {
            ...targetShift,
            crew: nextCrew,
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );
      } catch (err) {
        console.error('Errore salvataggio turno:', err);
        setToast('Errore salvataggio turno su Firestore. Riprova.');
        setTimeout(() => setToast(null), 5000);
        return;
      }
    }

    if (oldSlot.personId && oldSlot.personName) {
      await createFirestoreNotification({
        volunteerId: oldSlot.personId,
        volunteerName: oldSlot.personName,
        respName: user.name,
        action: 'SOSTITUITO',
        detail: `Sostituito da ${newUser.name} su ${targetShift.dayLabel} (${ROLE_LABELS[roleKey]})`,
        sentAt: now,
        status: 'UNREAD',
        readAt: null
      });
    }
    await createFirestoreNotification({
      volunteerId: newUser.uid,
      volunteerName: newUser.name,
      respName: user.name,
      action: 'INSERITO',
      detail: `Assegnato a ${targetShift.dayLabel} · ${targetShift.slotName} (${ROLE_LABELS[roleKey]})`,
      sentAt: now,
      status: 'UNREAD',
      readAt: null
    });
  };

  const handleShiftAction = async (
    shiftId: string,
    roleKey: RoleKey,
    action: Extract<NotificationAction, 'CONFERMATO' | 'SPOSTATO' | 'CANCELLATO'>
  ) => {
    const targetShift = shifts.find((s) => s.id === shiftId);
    if (!targetShift) return;
    const slot = targetShift.crew[roleKey];
    if (!slot.personId || !slot.personName) return;

    const nextSlot =
      action === 'CANCELLATO'
        ? {
            personId: null,
            personName: null,
            status: roleKey === 'quarto' ? ('OPZIONALE' as const) : ('SCOPERTO' as const),
            readState: 'NONE' as const
          }
        : { ...slot, status: action, readState: 'UNREAD' as const };

    const nextCrew = { ...targetShift.crew, [roleKey]: nextSlot };
    setShifts((prev) => prev.map((sh) => (sh.id === shiftId ? { ...sh, crew: nextCrew } : sh)));

    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        await setDoc(
          doc(db, 'turni', shiftId),
          {
            ...targetShift,
            crew: nextCrew,
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );
      } catch (err) {
        console.error('Errore salvataggio turno:', err);
        setToast('Errore salvataggio turno su Firestore. Riprova.');
        setTimeout(() => setToast(null), 5000);
        return;
      }
    }

    await createFirestoreNotification({
      volunteerId: slot.personId,
      volunteerName: slot.personName,
      respName: user.name,
      action,
      detail: `${targetShift.dayLabel} · ${targetShift.slotName} (${ROLE_LABELS[roleKey]})`,
      sentAt: formatNow(),
      status: 'UNREAD',
      readAt: null
    });
  };

  const handleMoveVolunteer = async (
    fromShiftId: string,
    fromRoleKey: RoleKey,
    toShiftId: string,
    toRoleKey: RoleKey
  ) => {
    const fromShift = shifts.find((s) => s.id === fromShiftId);
    const toShift = shifts.find((s) => s.id === toShiftId);
    if (!fromShift || !toShift) return;

    const movingSlot = fromShift.crew[fromRoleKey];
    if (!movingSlot.personId || !movingSlot.personName) return;

    const restViolation = findRestViolation(movingSlot.personId, toShift, shifts, fromShiftId);
    if (restViolation) {
      setToast(formatRestViolationMessage(restViolation, movingSlot.personName));
      setTimeout(() => setToast(null), 5000);
      return;
    }

    const clearedFromCrew = {
      ...fromShift.crew,
      [fromRoleKey]: {
        personId: null,
        personName: null,
        status: fromRoleKey === 'quarto' ? ('OPZIONALE' as const) : ('SCOPERTO' as const),
        readState: 'NONE' as const
      }
    };

    const updatedToCrew = {
      ...toShift.crew,
      [toRoleKey]: {
        personId: movingSlot.personId,
        personName: movingSlot.personName,
        status: 'SPOSTATO' as const,
        readState: 'UNREAD' as const
      }
    };

    setShifts((prev) =>
      prev.map((sh) => {
        if (sh.id === fromShiftId) return { ...sh, crew: clearedFromCrew };
        if (sh.id === toShiftId) return { ...sh, crew: updatedToCrew };
        return sh;
      })
    );

    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        await setDoc(
          doc(db, 'turni', fromShiftId),
          { ...fromShift, crew: clearedFromCrew, updatedAt: serverTimestamp() },
          { merge: true }
        );
        await setDoc(
          doc(db, 'turni', toShiftId),
          { ...toShift, crew: updatedToCrew, updatedAt: serverTimestamp() },
          { merge: true }
        );
      } catch (err) {
        console.error('Errore spostamento turno:', err);
        setToast('Errore spostamento turno su Firestore.');
        setTimeout(() => setToast(null), 5000);
        return;
      }
    }

    await createFirestoreNotification({
      volunteerId: movingSlot.personId,
      volunteerName: movingSlot.personName,
      respName: user.name,
      action: 'SPOSTATO',
      detail: `Da ${fromShift.dayLabel} ${fromShift.slotName} → ${toShift.dayLabel} ${toShift.slotName} (${ROLE_LABELS[toRoleKey]})`,
      sentAt: formatNow(),
      status: 'UNREAD',
      readAt: null
    });
  };

  const handleToggleUserQualification = async (uid: string, roleKey: RoleKey) => {
    const target = usersList.find((u) => u.uid === uid);
    if (!target) return;
    const exists = target.qualifications.includes(roleKey);
    const next = exists ? target.qualifications.filter((q) => q !== roleKey) : [...target.qualifications, roleKey];
    const finalQuals = next.length ? next : [roleKey];

    setUsersList((prev) => prev.map((u) => (u.uid === uid ? { ...u, qualifications: finalQuals } : u)));
    if (isFirebaseConfigured && db && auth?.currentUser) {
      await updateDoc(doc(db, 'utenti', uid), {
        qualifications: finalQuals,
        updatedAt: serverTimestamp()
      });
    }
  };

  const handleChangeUserTeam = async (uid: string, team: TeamId | 'NONE') => {
    setUsersList((prev) => prev.map((u) => (u.uid === uid ? { ...u, team } : u)));
    if (isFirebaseConfigured && db && auth?.currentUser) {
      await updateDoc(doc(db, 'utenti', uid), {
        team,
        updatedAt: serverTimestamp()
      });
    }
  };

  const handleAddUser = async (newU: Omit<UserProfile, 'uid'>) => {
    const uid = `u-${Date.now()}`;
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    const accessToken = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    const fullUser: UserProfile = { ...newU, uid, pin, accessToken };
    setUsersList((prev) => [fullUser, ...prev]);

    if (isFirebaseConfigured && db && auth?.currentUser) {
      await setDoc(doc(db, 'utenti', uid), {
        uid,
        badge: newU.badge || uid.slice(-4),
        name: newU.name,
        role: newU.role,
        team: newU.team,
        qualifications: newU.qualifications,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      await setDoc(doc(db, 'utenti_segreti', uid), {
        badge: newU.badge || uid.slice(-4),
        pin,
        accessToken,
        tokenRevoked: false,
        updatedAt: serverTimestamp()
      });
    }
  };

  const handleRegenerateAccess = async (uid: string) => {
    const target = usersList.find((u) => u.uid === uid);
    const newPin = String(Math.floor(1000 + Math.random() * 9000));
    const newToken = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    setUsersList((prev) =>
      prev.map((u) => (u.uid === uid ? { ...u, pin: newPin, accessToken: newToken, tokenRevoked: false } : u))
    );

    if (isFirebaseConfigured && db && auth?.currentUser) {
      await setDoc(
        doc(db, 'utenti_segreti', uid),
        {
          badge: target?.badge || '',
          pin: newPin,
          accessToken: newToken,
          tokenRevoked: false,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }

    setToast(`Nuovo PIN (${newPin}) e link WhatsApp rigenerati!`);
    setTimeout(() => setToast(null), 4000);
  };

  const handleAddUnavailability = async (fromDate: string, toDate: string, reason?: string) => {
    const conflictShift = findShiftConflictInDateRange(user.uid, fromDate, toDate, shifts);
    if (conflictShift) {
      setToast(
        `Impossibile segnalare indisponibilità: risulti già inserito nel turno ${conflictShift.dayLabel} (${conflictShift.slotName}).`
      );
      setTimeout(() => setToast(null), 5000);
      return;
    }

    const newPeriod = {
      id: `unav-${Date.now()}`,
      fromDate,
      toDate,
      ...(reason ? { reason } : {})
    };
    const nextPeriods = [...(user.unavailabilities || []), newPeriod];
    const updatedUser = { ...user, unavailabilities: nextPeriods };
    persistUser(updatedUser);
    setUsersList((prev) => prev.map((u) => (u.uid === user.uid ? updatedUser : u)));

    if (isFirebaseConfigured && db && auth?.currentUser) {
      await updateDoc(doc(db, 'utenti', user.uid), {
        unavailabilities: nextPeriods,
        updatedAt: serverTimestamp()
      });
    }

    // Invia messaggio ai responsabili della propria squadra + SuperAdmin
    const managers = usersList.filter(
      (u) =>
        u.role === 'admin' ||
        (u.role === 'responsabile' && (u.managedTeam === 'ALL' || u.managedTeam === user.team))
    );
    const detail = `${user.name}${user.badge ? ` (#${user.badge})` : ''} NON disponibile dal ${formatItDate(
      fromDate
    )} al ${formatItDate(toDate)}${reason ? ` · ${reason}` : ''}`;

    for (const mgr of managers) {
      await createFirestoreNotification({
        volunteerId: mgr.uid,
        volunteerName: mgr.name,
        respName: user.name,
        action: 'INDISPONIBILE',
        detail,
        sentAt: formatNow(),
        status: 'UNREAD',
        readAt: null
      });
    }

    setToast('Indisponibilità salvata e segnalata ai responsabili!');
    setTimeout(() => setToast(null), 4000);
  };

  const handleRemoveUnavailability = async (id: string, targetUid?: string) => {
    const uid = targetUid || user?.uid;
    if (!uid) return;
    const target = usersList.find((u) => u.uid === uid) || (user?.uid === uid ? user : null);
    if (!target) return;

    const nextPeriods = (target.unavailabilities || []).filter((p) => p.id !== id);
    const updatedTarget = { ...target, unavailabilities: nextPeriods };
    if (user && uid === user.uid) {
      persistUser(updatedTarget);
    }
    setUsersList((prev) => prev.map((u) => (u.uid === uid ? updatedTarget : u)));

    if (isFirebaseConfigured && db && auth?.currentUser) {
      await updateDoc(doc(db, 'utenti', uid), {
        unavailabilities: nextPeriods,
        updatedAt: serverTimestamp()
      });
    }

    setToast('Indisponibilità rimossa.');
    setTimeout(() => setToast(null), 3000);
  };

  const handleSetManagerRole = async (
    targetUid: string,
    role: UserRole,
    managedTeam: TeamId | 'ALL' | null
  ) => {
    setUsersList((prev) =>
      prev.map((u) => (u.uid === targetUid ? { ...u, role, managedTeam } : u))
    );
    if (isFirebaseConfigured && auth?.currentUser && role !== 'admin') {
      try {
        await updateManagerRole(targetUid, role, managedTeam);
        setToast(
          role === 'responsabile'
            ? `Nominato Responsabile (${managedTeam === 'ALL' ? 'Tutte le Squadre' : `Squadra ${managedTeam}`})`
            : 'Ruolo Responsabile revocato'
        );
        setTimeout(() => setToast(null), 4000);
      } catch (e) {
        console.error('Errore aggiornamento ruolo:', e);
      }
    }
  };

  const handleResetAllShifts = async () => {
    setShifts(INITIAL_SHIFTS);
    setNotifications([]);
    if (isFirebaseConfigured && auth?.currentUser && user.role === 'admin') {
      try {
        await resetShiftsOnServer(INITIAL_SHIFTS);
        setToast('Tutti i turni azzerati! Ripartiti vergini.');
        setTimeout(() => setToast(null), 4000);
      } catch (err) {
        console.error('Errore azzeramento turni:', err);
      }
    }
  };

  const handleUpdatePlanningConfig = async (next: { windowSize: 2 | 4; windowOffset: number }) => {
    setPlanningConfig(next);
    window.localStorage.setItem('turni_sda_planning_config', JSON.stringify(next));
    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        await setDoc(
          doc(db, 'config', 'planning'),
          {
            windowSize: next.windowSize,
            windowOffset: next.windowOffset,
            updatedBy: auth.currentUser.uid,
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );
      } catch (err) {
        console.error('Errore salvataggio configurazione finestra:', err);
      }
    }
  };

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-color)] bg-[var(--bg-card)]/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#1b4332] text-white flex items-center justify-center font-bold text-sm">
              SA
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-bold leading-tight flex items-center gap-2">
                <span>Turni SdA — Soccorso degli Alpini</span>
                <button
                  onClick={() => setShowReleaseNotes(true)}
                  className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-color)] text-[11px] font-mono font-normal text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                  title="Note di aggiornamento"
                >
                  {APP_VERSION_LABEL}
                </button>
              </h1>
              <p className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
                <span>
                  {user.badge ? `#${user.badge} ` : ''}{user.name} ·{' '}
                  {viewOverride === 'responsabile' ? 'Responsabile' : `Volontario Sq. ${user.team}`}
                </span>
                {isFirebaseConfigured && (
                  <span
                    className={`inline-block w-2 h-2 rounded-full ${syncLive ? 'bg-emerald-500' : 'bg-amber-500'}`}
                    title={syncLive ? 'Sincronizzato in tempo reale con Firestore' : 'Connessione Firestore in corso...'}
                  />
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isManagerUser && (
              <button
                onClick={() => setViewOverride((v) => (v === 'volontario' ? 'responsabile' : 'volontario'))}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                Passa a {viewOverride === 'volontario' ? 'Responsabile' : 'Volontario'}
              </button>
            )}

            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] cursor-pointer"
              title={theme === 'light' ? 'Passa a tema scuro' : 'Passa a tema chiaro'}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              onClick={() => {
                logoutUser();
                persistUser(null);
              }}
              className="p-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-subtle)] text-red-500 cursor-pointer"
              title="Esci"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 bg-[#1b4332] text-white px-4 py-3 rounded-xl shadow-lg text-xs font-medium max-w-sm">
          {toast}
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {isManagerUser && viewOverride === 'responsabile' ? (
          <CoordinatorView
            currentUser={user}
            weeks={INITIAL_WEEKS}
            shifts={shifts}
            volunteers={usersList}
            notifications={notifications}
            onAssignOrReplace={handleAssignOrReplace}
            onShiftAction={handleShiftAction}
            onMoveVolunteer={handleMoveVolunteer}
            onToggleUserQualification={handleToggleUserQualification}
            onChangeUserTeam={handleChangeUserTeam}
            onAddUser={handleAddUser}
            onRegenerateAccess={handleRegenerateAccess}
            onSetManagerRole={handleSetManagerRole}
            onResetAllShifts={handleResetAllShifts}
            onRemoveUnavailability={(targetUid, periodId) => handleRemoveUnavailability(periodId, targetUid)}
            planningConfig={planningConfig}
            onUpdatePlanningConfig={handleUpdatePlanningConfig}
          />
        ) : (
          <VolunteerView
            user={user}
            weeks={INITIAL_WEEKS}
            shifts={shifts}
            notifications={notifications}
            planningConfig={planningConfig}
            onGiveAvailability={handleGiveAvail}
            onRemoveAvailability={handleRemoveAvail}
            onAddUnavailability={handleAddUnavailability}
            onRemoveUnavailability={handleRemoveUnavailability}
          />
        )}
      </main>

      <BlockingAlertModal notification={unreadForUser} onAcknowledge={handleAcknowledge} />

      {showReleaseNotes && !unreadForUser && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-mono font-semibold">
                  Aggiornamento {RELEASE_NOTES[0].version}
                </span>
                <h2 className="text-sm font-bold mt-1.5">Novità dell’app ({RELEASE_NOTES[0].date})</h2>
              </div>
              <button
                onClick={dismissReleaseNotes}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
              >
                Chiudi ✕
              </button>
            </div>

            <ul className="space-y-1.5 text-xs text-[var(--text-muted)] list-disc list-inside">
              {RELEASE_NOTES[0].items.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>

            <button
              onClick={dismissReleaseNotes}
              className="w-full py-2.5 rounded-xl bg-[#1b4332] hover:bg-[#2d6a4f] text-white text-xs font-semibold cursor-pointer"
            >
              Ok, ho capito
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
