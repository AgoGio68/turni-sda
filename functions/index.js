const crypto = require('crypto');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();
const db = getFirestore();
const adminAuth = getAuth();
const messaging = getMessaging();

function sha256(str) {
  return crypto.createHash('sha256').update(String(str)).digest('hex');
}

// Hash SHA-256 della password iniziale del SuperAdmin (badge 34)
const SUPERADMIN_BADGE = '34';
const SUPERADMIN_HASH = '89302ec1688bbb0a8a0ee69d52adf84b142938cf66e22d776c749d3dd87b27f7';

async function verifyIsAdmin(request) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Devi essere autenticato.');
  }
  const callerUid = request.auth.uid;
  if (request.auth.token.role === 'admin') return true;
  const callerDoc = await db.collection('utenti').doc(callerUid).get();
  if (callerDoc.exists && callerDoc.data()?.role === 'admin') return true;
  throw new HttpsError('permission-denied', 'Solo il SuperAdmin può eseguire questa operazione.');
}

/**
 * Autenticazione rapida per:
 * - Link WhatsApp personale (?t=accessToken)
 * - Volontari: Badge + PIN a 4 cifre
 * - SuperAdmin / Responsabili: Badge + Password
 */
exports.loginWithToken = onCall({ region: 'europe-west8' }, async (request) => {
  const { token, badge, pin, password } = request.data || {};
  const secretInput = typeof password === 'string' && password.trim() ? password.trim() : typeof pin === 'string' ? pin.trim() : '';

  let secretSnap = null;

  if (typeof token === 'string' && token.trim().length >= 8) {
    const q = await db
      .collection('utenti_segreti')
      .where('accessToken', '==', token.trim())
      .limit(1)
      .get();
    if (!q.empty) secretSnap = q.docs[0];
  } else if (typeof badge === 'string' && badge.trim() && secretInput) {
    const cleanBadge = badge.trim();

    // Auto-bootstrap sicuro per il SuperAdmin (badge 34) al primo accesso
    if (cleanBadge === SUPERADMIN_BADGE && sha256(secretInput) === SUPERADMIN_HASH) {
      const saRef = db.collection('utenti').doc('badge-34');
      const saSecRef = db.collection('utenti_segreti').doc('badge-34');
      const saDoc = await saRef.get();
      if (!saDoc.exists || saDoc.data()?.role !== 'admin') {
        await saRef.set(
          {
            uid: 'badge-34',
            badge: '34',
            name: 'Agostini Giorgio',
            role: 'admin',
            team: 'B',
            managedTeam: 'ALL',
            abilitazioneCode: 'A.e',
            emergencyDriver: true,
            qualifications: ['autista', 'capo', 'dae', 'quarto'],
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );
      }
      const saSecDoc = await saSecRef.get();
      if (!saSecDoc.exists || !saSecDoc.data()?.passwordHash) {
        await saSecRef.set(
          {
            badge: '34',
            pin: '3400',
            passwordHash: SUPERADMIN_HASH,
            accessToken: crypto.randomBytes(12).toString('base64url'),
            tokenRevoked: false,
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );
      }
    }

    const q = await db
      .collection('utenti_segreti')
      .where('badge', '==', cleanBadge)
      .limit(1)
      .get();

    if (!q.empty) {
      const candidate = q.docs[0];
      const sData = candidate.data();
      if (sData.passwordHash) {
        if (sha256(secretInput) === sData.passwordHash) {
          secretSnap = candidate;
        }
      } else if (sData.pin && sData.pin === secretInput) {
        secretSnap = candidate;
      }
    }
  } else {
    throw new HttpsError('invalid-argument', 'Fornisci un token valido oppure Badge e PIN/Password.');
  }

  if (!secretSnap) {
    throw new HttpsError('not-found', 'Credenziali non valide o accesso revocato.');
  }

  const secretData = secretSnap.data();
  if (secretData.tokenRevoked === true) {
    throw new HttpsError('permission-denied', 'Questo accesso è stato revocato.');
  }

  const uid = secretSnap.id;
  const userDoc = await db.collection('utenti').doc(uid).get();
  if (!userDoc.exists) {
    throw new HttpsError('not-found', 'Profilo utente non trovato.');
  }

  const userData = userDoc.data();
  const customToken = await adminAuth.createCustomToken(uid, {
    role: userData.role || 'volontario',
    team: userData.team || 'NONE',
    managedTeam: userData.managedTeam || null
  });

  return {
    customToken,
    profile: {
      uid,
      badge: userData.badge || secretData.badge || '',
      name: userData.name || 'Volontario',
      role: userData.role || 'volontario',
      team: userData.team || 'NONE',
      managedTeam: userData.managedTeam || null,
      abilitazioneCode: userData.abilitazioneCode || 'a',
      emergencyDriver: Boolean(userData.emergencyDriver),
      qualifications: userData.qualifications || ['autista', 'capo', 'dae', 'quarto']
    }
  };
});

/**
 * Solo il SuperAdmin può promuovere/revocare un Responsabile e assegnargli la squadra (A, B, C o ALL).
 */
exports.setManagerRole = onCall({ region: 'europe-west8' }, async (request) => {
  await verifyIsAdmin(request);

  const { targetUid, role, managedTeam } = request.data || {};
  if (!targetUid || typeof targetUid !== 'string') {
    throw new HttpsError('invalid-argument', 'targetUid mancante.');
  }
  if (!['volontario', 'dipendente', 'responsabile'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Ruolo non valido.');
  }

  const updatePayload = {
    role,
    managedTeam: role === 'responsabile' ? (managedTeam || 'ALL') : null,
    updatedAt: FieldValue.serverTimestamp()
  };

  await db.collection('utenti').doc(targetUid).update(updatePayload);
  return { ok: true, targetUid, role, managedTeam: updatePayload.managedTeam };
});

/**
 * Restituisce PIN e token di accesso SOLO ai responsabili/admin autenticati.
 */
exports.getRosterSecrets = onCall({ region: 'europe-west8' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Devi essere autenticato.');
  }

  const callerUid = request.auth.uid;
  const callerClaimRole = request.auth.token.role;
  let isManager = callerClaimRole === 'responsabile' || callerClaimRole === 'admin';

  if (!isManager) {
    const callerDoc = await db.collection('utenti').doc(callerUid).get();
    const docRole = callerDoc.exists ? callerDoc.data()?.role : null;
    isManager = docRole === 'responsabile' || docRole === 'admin';
  }

  if (!isManager) {
    throw new HttpsError('permission-denied', 'Solo i responsabili possono accedere ai PIN.');
  }

  const snap = await db.collection('utenti_segreti').get();
  const secrets = {};
  snap.forEach((doc) => {
    const d = doc.data();
    secrets[doc.id] = {
      pin: d.pin || '',
      accessToken: d.accessToken || '',
      tokenRevoked: Boolean(d.tokenRevoked)
    };
  });
  return { secrets };
});

/**
 * Trigger automatico: notifica push ad alta priorità su `notifiche_turni`.
 */
exports.onShiftNotificationCreated = onDocumentCreated(
  {
    document: 'notifiche_turni/{notifId}',
    region: 'europe-west8'
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const notif = snap.data();
    const volunteerId = notif.volunteerId;
    if (!volunteerId) return;

    const userDoc = await db.collection('utenti').doc(volunteerId).get();
    if (!userDoc.exists) return;

    const tokens = userDoc.data()?.fcmTokens || [];
    if (!Array.isArray(tokens) || tokens.length === 0) return;

    const actionLabels = {
      CONFERMATO: 'Turno Confermato',
      SPOSTATO: 'Turno Spostato',
      INSERITO: 'Assegnazione Turno',
      SOSTITUITO: 'Sostituzione Turno',
      CANCELLATO: 'Turno Cancellato',
      INDISPONIBILE: 'Indisponibilità Volontario'
    };

    const title = `Soccorso Alpini — ${actionLabels[notif.action] || 'Aggiornamento Turno'}`;
    const body = `${notif.detail} (Richiede presa visione)`;

    const message = {
      tokens,
      notification: { title, body },
      data: {
        notifId: event.params.notifId,
        action: String(notif.action || ''),
        url: '/'
      },
      webpush: {
        headers: { Urgency: 'high', TTL: '86400' },
        notification: {
          title,
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: `notif-${event.params.notifId}`,
          renotify: true,
          silent: false,
          vibrate: [300, 100, 300, 100, 300],
          requireInteraction: true
        },
        fcmOptions: { link: '/' }
      },
      android: { priority: 'high' },
      apns: {
        headers: { 'apns-priority': '10' },
        payload: { aps: { sound: 'default' } }
      }
    };

    const response = await messaging.sendEachForMulticast(message);
    const invalidTokens = [];
    response.responses.forEach((resp, idx) => {
      if (!resp.success) {
        const code = resp.error?.code || '';
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          invalidTokens.push(tokens[idx]);
        }
      }
    });

    if (invalidTokens.length > 0) {
      await db.collection('utenti').doc(volunteerId).update({
        fcmTokens: FieldValue.arrayRemove(...invalidTokens)
      });
    }
  }
);

/**
 * Test notifica push sul proprio dispositivo.
 */
exports.sendTestPush = onCall({ region: 'europe-west8' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Devi essere autenticato.');
  }

  const uid = request.auth.uid;
  const userDoc = await db.collection('utenti').doc(uid).get();
  const tokens = userDoc.data()?.fcmTokens || [];

  if (!tokens.length) {
    throw new HttpsError('failed-precondition', 'Nessun dispositivo registrato per le notifiche push.');
  }

  const res = await messaging.sendEachForMulticast({
    tokens,
    notification: {
      title: 'Test Notifica Turni SdA',
      body: 'Se leggi questo messaggio, le notifiche push funzionano anche a schermo bloccato!'
    },
    webpush: {
      headers: { Urgency: 'high', TTL: '86400' },
      notification: {
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: `test-${Date.now()}`,
        renotify: true,
        silent: false,
        vibrate: [300, 100, 300],
        requireInteraction: true
      }
    }
  });

  return { successCount: res.successCount, failureCount: res.failureCount };
});

/**
 * Popola Firestore (`utenti`, `utenti_segreti`, `turni`) con i 132 volontari/dipendenti
 * e i turni iniziali. Mantiene badge-34 come SuperAdmin.
 */
exports.seedInitialData = onCall({ region: 'europe-west8' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Devi essere autenticato.');
  }

  const email = request.auth.token.email || '';
  const callerUid = request.auth.uid;
  const callerDoc = await db.collection('utenti').doc(callerUid).get();
  const isAuthorized =
    email === 'soccorsomandello@gmail.com' ||
    request.auth.token.role === 'responsabile' ||
    request.auth.token.role === 'admin' ||
    (callerDoc.exists && ['responsabile', 'admin'].includes(callerDoc.data()?.role));

  if (!isAuthorized) {
    throw new HttpsError('permission-denied', 'Solo i responsabili possono eseguire il seed.');
  }

  const { users = [], shifts = [] } = request.data || {};
  const batch = db.batch();

  for (const u of users) {
    if (!u.uid || u.role === 'responsabile') continue;
    const isSuperAdmin = u.uid === 'badge-34' || u.badge === '34';
    batch.set(
      db.collection('utenti').doc(u.uid),
      {
        uid: u.uid,
        badge: u.badge || '',
        name: u.name || '',
        role: isSuperAdmin ? 'admin' : u.role || 'volontario',
        team: u.team || 'NONE',
        managedTeam: isSuperAdmin ? 'ALL' : null,
        abilitazioneCode: u.abilitazioneCode || 'a',
        emergencyDriver: Boolean(u.emergencyDriver),
        qualifications: u.qualifications || ['autista', 'capo', 'dae', 'quarto'],
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    const secretPayload = {
      badge: u.badge || '',
      pin: u.pin || '0000',
      accessToken: u.accessToken || '',
      tokenRevoked: Boolean(u.tokenRevoked),
      updatedAt: FieldValue.serverTimestamp()
    };
    if (isSuperAdmin) {
      secretPayload.passwordHash = SUPERADMIN_HASH;
    }
    batch.set(db.collection('utenti_segreti').doc(u.uid), secretPayload, { merge: true });
  }

  await batch.commit();

  const existingShifts = await db.collection('turni').limit(1).get();
  if (existingShifts.empty && Array.isArray(shifts) && shifts.length > 0) {
    const shiftBatch = db.batch();
    for (const s of shifts) {
      shiftBatch.set(db.collection('turni').doc(s.id), {
        ...s,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    }
    await shiftBatch.commit();
  }

  return { seededUsers: users.length, seededShifts: existingShifts.empty ? shifts.length : 0 };
});

/**
 * Solo SuperAdmin: cancella tutti i vecchi turni e notifiche e riparte vergine
 * con i turni puliti (zero nomi assegnati).
 */
exports.resetShiftsToClean = onCall({ region: 'europe-west8' }, async (request) => {
  await verifyIsAdmin(request);

  const { shifts = [] } = request.data || {};

  // Cancella tutti i documenti in `turni`
  const oldShifts = await db.collection('turni').get();
  if (!oldShifts.empty) {
    const delBatch = db.batch();
    oldShifts.docs.forEach((d) => delBatch.delete(d.ref));
    await delBatch.commit();
  }

  // Cancella tutte le vecchie notifiche in `notifiche_turni`
  const oldNotifs = await db.collection('notifiche_turni').get();
  if (!oldNotifs.empty) {
    const delNotifBatch = db.batch();
    oldNotifs.docs.forEach((d) => delNotifBatch.delete(d.ref));
    await delNotifBatch.commit();
  }

  // Scrive i nuovi turni puliti (vergini)
  if (Array.isArray(shifts) && shifts.length > 0) {
    const writeBatch = db.batch();
    for (const s of shifts) {
      writeBatch.set(db.collection('turni').doc(s.id), {
        ...s,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    }
    await writeBatch.commit();
  }

  return { ok: true, count: shifts.length };
});

const MONTHS_IT = {
  gen: '01', feb: '02', mar: '03', apr: '04', mag: '05', giu: '06',
  lug: '07', ago: '08', set: '09', ott: '10', nov: '11', dic: '12'
};

function getShiftIso(shift) {
  if (shift.isoDate) return shift.isoDate;
  const parts = String(shift.dayLabel || '').trim().split(/\s+/);
  if (parts.length >= 3) {
    const day = parts[1].padStart(2, '0');
    const mKey = parts[2].toLowerCase().slice(0, 3);
    const month = MONTHS_IT[mKey] || '12';
    const year = month === '01' ? '2027' : '2026';
    return `${year}-${month}-${day}`;
  }
  return '';
}

/**
 * Promemoria automatico giornaliero (ore 18:00 Europe/Rome):
 * invia ai volontari di turno il giorno successivo una notifica push con:
 * - cosa deve fare (ruolo assegnato)
 * - orario del turno
 * - chi ha in turno insieme a lui (equipaggio completo)
 */
exports.sendDailyShiftReminders = onSchedule(
  {
    schedule: '0 18 * * *',
    timeZone: 'Europe/Rome',
    region: 'europe-west8'
  },
  async () => {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowIso = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Rome',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(tomorrow);

    const shiftsSnap = await db.collection('turni').where('isDipendente', '==', false).get();
    const roleNames = {
      autista: 'Autista',
      capo: 'Capo Servizio',
      dae: 'Op. DAE',
      quarto: '4° in Affiancamento'
    };

    for (const docSnap of shiftsSnap.docs) {
      const sh = docSnap.data();
      if (getShiftIso(sh) !== tomorrowIso) continue;
      if (!sh.crew) continue;

      const crewSummary = ['autista', 'capo', 'dae', 'quarto']
        .map((rk) => {
          const p = sh.crew[rk]?.personName;
          return p ? `${roleNames[rk]}: ${p}` : null;
        })
        .filter(Boolean)
        .join(' · ');

      for (const rk of ['autista', 'capo', 'dae', 'quarto']) {
        const slot = sh.crew[rk];
        if (!slot?.personId) continue;
        if (!['CONFERMATO', 'SPOSTATO'].includes(slot.status)) continue;

        const userDoc = await db.collection('utenti').doc(slot.personId).get();
        const tokens = userDoc.exists ? userDoc.data()?.fcmTokens || [] : [];
        if (!Array.isArray(tokens) || tokens.length === 0) continue;

        const title = `Promemoria Turno Domani (${sh.dayLabel})`;
        const body = `Orario: ${sh.slotName} · Ruolo: ${roleNames[rk]}\nEquipaggio: ${crewSummary}`;

        await messaging.sendEachForMulticast({
          tokens,
          notification: { title, body },
          webpush: {
            headers: { Urgency: 'high', TTL: '86400' },
            notification: {
              title,
              body,
              icon: '/icon-192.png',
              badge: '/icon-192.png',
              tag: `rem-${docSnap.id}-${rk}`,
              renotify: true,
              silent: false,
              vibrate: [300, 100, 300],
              requireInteraction: true
            },
            fcmOptions: { link: '/' }
          },
          android: { priority: 'high' },
          apns: {
            headers: { 'apns-priority': '10' },
            payload: { aps: { sound: 'default' } }
          }
        });
      }
    }
  }
);
