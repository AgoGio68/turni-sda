import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signInWithCustomToken,
  signOut,
  type Auth
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  updateDoc,
  arrayUnion,
  type Firestore
} from 'firebase/firestore';
import { getFunctions, httpsCallable, type Functions } from 'firebase/functions';
import { getMessaging, getToken, onMessage, isSupported, type Messaging } from 'firebase/messaging';
import type { UserProfile } from './types';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.apiKey !== 'INCOLLA_API_KEY' &&
  firebaseConfig.projectId
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let functions: Functions | null = null;
let messaging: Messaging | null = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  auth.languageCode = 'it';
  setPersistence(auth, browserLocalPersistence).catch(console.error);
  db = getFirestore(app);
  functions = getFunctions(app, 'europe-west8');
}

export { auth, db, functions };

/**
 * Login rapido per Volontari e Dipendenti tramite Link WhatsApp (?t=token)
 * oppure Badge + PIN a 4 cifre (ideale per iOS PWA installata).
 */
export async function signInWithTokenOrPin(payload: {
  token?: string;
  badge?: string;
  pin?: string;
  password?: string;
}): Promise<UserProfile> {
  if (!auth || !functions) throw new Error('Firebase non configurato.');
  await setPersistence(auth, browserLocalPersistence);
  const fn = httpsCallable<
    { token?: string; badge?: string; pin?: string; password?: string },
    { customToken: string; profile: UserProfile }
  >(functions, 'loginWithToken');

  const res = await fn(payload);
  await signInWithCustomToken(auth, res.data.customToken);
  return res.data.profile;
}

export async function updateManagerRole(
  targetUid: string,
  role: 'volontario' | 'dipendente' | 'responsabile',
  managedTeam: 'A' | 'B' | 'C' | 'ALL' | null
): Promise<void> {
  if (!functions) throw new Error('Firebase non configurato.');
  const fn = httpsCallable<
    { targetUid: string; role: string; managedTeam: string | null },
    { ok: boolean }
  >(functions, 'setManagerRole');
  await fn({ targetUid, role, managedTeam });
}

/**
 * Invia un link di accesso diretto via email (per Responsabili)
 */
export async function sendPasswordlessEmailLink(email: string): Promise<void> {
  if (!auth) throw new Error('Firebase non configurato.');
  await setPersistence(auth, browserLocalPersistence);
  const actionCodeSettings = {
    url: window.location.origin,
    handleCodeInApp: true
  };
  await sendSignInLinkToEmail(auth, email, actionCodeSettings);
  window.localStorage.setItem('turni_sda_email_for_signin', email);
}

/**
 * Completa l'accesso quando il responsabile apre il link ricevuto
 */
export async function completeEmailLinkSignIn(): Promise<boolean> {
  if (!auth) return false;
  if (!isSignInWithEmailLink(auth, window.location.href)) return false;

  let email = window.localStorage.getItem('turni_sda_email_for_signin');
  if (!email) {
    email = window.prompt('Conferma la tua email per completare l’accesso:');
  }
  if (!email) return false;

  await setPersistence(auth, browserLocalPersistence);
  await signInWithEmailLink(auth, email, window.location.href);
  window.localStorage.removeItem('turni_sda_email_for_signin');
  window.history.replaceState({}, document.title, window.location.pathname);
  return true;
}

export async function logoutUser(): Promise<void> {
  if (auth) await signOut(auth);
}

/**
 * Registra il Service Worker e salva il token FCM su Firestore
 * così il volontario riceve notifiche anche ad app chiusa e cell bloccato.
 */
export async function enablePushNotifications(uid: string): Promise<{ ok: boolean; token?: string; reason?: string }> {
  if (!isFirebaseConfigured || !app || !db) {
    return { ok: false, reason: 'Modalità Demo: configura .env per attivare FCM reale.' };
  }

  const supported = await isSupported();
  if (!supported || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, reason: 'Browser non compatibile con Web Push. Su iPhone aggiungi prima l’app alla schermata Home.' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, reason: 'Permesso notifiche negato dall’utente.' };
  }

  await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  const readyRegistration = await navigator.serviceWorker.ready;
  messaging = getMessaging(app);

  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  const token = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: readyRegistration
  });

  if (!token) {
    return { ok: false, reason: 'Impossibile ottenere il token FCM.' };
  }

  if (!auth?.currentUser) {
    return { ok: false, reason: 'Sessione Firebase non attiva. Esci e rientra con Link WhatsApp o Badge+PIN.' };
  }

  await updateDoc(doc(db, 'utenti', uid), {
    fcmTokens: arrayUnion(token),
    updatedAt: new Date()
  });

  return { ok: true, token };
}

/**
 * Sincronizza silenziosamente il token FCM se il permesso è già stato concesso,
 * garantendo che il dispositivo resti sempre raggiungibile anche dopo rotazione token.
 */
export async function syncPushTokenIfGranted(uid: string): Promise<void> {
  if (
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted' ||
    !isFirebaseConfigured ||
    !auth?.currentUser
  ) {
    return;
  }
  try {
    await enablePushNotifications(uid);
  } catch {
    // ignore silent sync failures
  }
}

export async function listenForegroundPush(callback: (title: string, body: string) => void): Promise<void> {
  if (!isFirebaseConfigured || !app) return;
  const supported = await isSupported();
  if (!supported) return;
  if (!messaging) messaging = getMessaging(app);

  onMessage(messaging, (payload) => {
    const title = payload.notification?.title || payload.data?.title || 'Aggiornamento Turno';
    const body = payload.notification?.body || payload.data?.body || 'Controlla la tua turnistica.';
    callback(title, body);

    // Mostra anche un popup di sistema se il permesso è attivo (utile quando l'app è ridotta a icona)
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      'serviceWorker' in navigator
    ) {
      navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(title, {
            body,
            icon: '/icon-192.png',
            badge: '/icon-192.png',
            tag: `fg-${Date.now()}`,
            requireInteraction: true
          })
        )
        .catch(() => {});
    }
  });
}

export async function fetchRosterSecrets(): Promise<
  Record<string, { pin: string; accessToken: string; tokenRevoked: boolean }>
> {
  if (!functions) return {};
  const fn = httpsCallable<
    void,
    { secrets: Record<string, { pin: string; accessToken: string; tokenRevoked: boolean }> }
  >(functions, 'getRosterSecrets');
  const res = await fn();
  return res.data.secrets || {};
}

export async function seedFirestoreData(
  users: UserProfile[],
  shifts: unknown[]
): Promise<{ seededUsers: number; seededShifts: number }> {
  if (!functions) throw new Error('Firebase Functions non configurato.');
  const fn = httpsCallable<
    { users: UserProfile[]; shifts: unknown[] },
    { seededUsers: number; seededShifts: number }
  >(functions, 'seedInitialData');
  const res = await fn({ users, shifts });
  return res.data;
}

export async function resetShiftsOnServer(shifts: unknown[]): Promise<{ ok: boolean; count: number }> {
  if (!functions) throw new Error('Firebase Functions non configurato.');
  const fn = httpsCallable<{ shifts: unknown[] }, { ok: boolean; count: number }>(
    functions,
    'resetShiftsToClean'
  );
  const res = await fn({ shifts });
  return res.data;
}

export async function triggerServerTestPush(): Promise<{ successCount: number; failureCount: number }> {
  if (!functions) throw new Error('Firebase Functions non configurato.');
  const fn = httpsCallable<void, { successCount: number; failureCount: number }>(functions, 'sendTestPush');
  const res = await fn();
  return res.data;
}
