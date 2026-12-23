import {
    initializeApp, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, signInAnonymously,
    getFirestore, collection, doc, getDoc, getDocs, setDoc, serverTimestamp, query, where, writeBatch
} from './vendor/firebase.js?v=3.2.0';

const firebaseConfig = {
    apiKey: "AIzaSyDN17KahTrjPxIM2BfBSSJxou5y6U6PZHY",
    authDomain: "einkaufsliste-familie-69283.firebaseapp.com",
    projectId: "einkaufsliste-familie-69283",
    storageBucket: "einkaufsliste-familie-69283.firebasestorage.app",
    messagingSenderId: "748125742090",
    appId: "1:748125742090:web:2a03355797d48ae741ebf3"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// Bereits angemeldete Nutzer direkt weiterleiten
let _session = null;
try { _session = JSON.parse(localStorage.getItem('auth_session') || 'null'); } catch (e) { /* unlesbar: neu anmelden */ }
if (_session && _session.familyId && !(_session.expiresAt && Date.now() > _session.expiresAt)) {
    window.location.replace('index.html');
}

// Gast-Anmeldung bei Firebase (für die sicheren Regeln). Ist sie in Firebase nicht
// eingeschaltet, geht der Login wie bisher weiter.
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
async function signInGuest() {
    await auth.authStateReady();
    return auth.currentUser || (await signInAnonymously(auth)).user;
}

// Gerät als Mitglied der Familie eintragen; die Regeln prüfen den Passwort-Hash
async function joinFamily(familyId, userId, username, hash) {
    const user = await signInGuest();
    await setDoc(doc(db, 'families', familyId, 'members', user.uid), {
        userId, username, proof: hash, joinedAt: serverTimestamp(), device: navigator.userAgent.slice(0, 120)
    }, { merge: true });
    localStorage.setItem(`member_${user.uid}_${familyId}`, '1');
}

// Konto finden: erst wie bisher (solange die Regeln offen sind), sonst über das
// Benutzernamen-Verzeichnis – dann prüfen die Firestore-Regeln das Passwort.
async function findAccount(username, hash) {
    const name = username.toLowerCase();
    try {
        const snap = await getDocs(query(collection(db, 'users'), where('username', '==', name)));
        // Ohne Netz liefert Firestore eine leere Antwort statt eines Fehlers
        if (snap.metadata.fromCache) throw new Error('offline');
        if (snap.empty) return { status: 'unknown' };
        const data = snap.docs[0].data();
        if (data.passwordHash !== hash) return { status: 'wrong' };
        joinFamily(data.familyId, snap.docs[0].id, data.username, hash).catch(() => {});
        return { status: 'ok', userId: snap.docs[0].id, username: data.username, displayName: data.displayName || data.username, familyId: data.familyId };
    } catch (e) {
        if (e.code !== 'permission-denied') throw e;
    }
    const entry = await getDoc(doc(db, 'usernames', name));
    if (!entry.exists()) return { status: 'unknown' };
    const { userId, familyId } = entry.data();
    try {
        await joinFamily(familyId, userId, name, hash);
    } catch (e) {
        if (e.code === 'permission-denied') return { status: 'wrong' };
        throw e;
    }
    return { status: 'ok', userId, username: name, displayName: username, familyId };
}

// Passwort mit SHA-256 hashen (Benutzername als Salt)
async function hashPassword(username, password) {
    const raw = username.toLowerCase() + ':' + password + ':einkaufsliste-app';
    const data = new TextEncoder().encode(raw);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ===== BRUTE-FORCE-SCHUTZ =====
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS   = 60 * 1000; // 60 Sekunden

function getRateData(username) {
    try { return JSON.parse(localStorage.getItem('rl_' + username.toLowerCase()) || 'null'); }
    catch { return null; }
}

function isLockedOut(username) {
    const d = getRateData(username);
    if (!d) return false;
    if (d.until && Date.now() < d.until) return d.until;
    if (d.until && Date.now() >= d.until) { localStorage.removeItem('rl_' + username.toLowerCase()); }
    return false;
}

function recordFailedAttempt(username) {
    const key = 'rl_' + username.toLowerCase();
    const d = getRateData(username) || { attempts: 0, until: 0 };
    d.attempts = (d.attempts || 0) + 1;
    if (d.attempts >= MAX_ATTEMPTS) d.until = Date.now() + LOCKOUT_MS;
    localStorage.setItem(key, JSON.stringify(d));
}

function clearRateLimit(username) {
    localStorage.removeItem('rl_' + username.toLowerCase());
}

// ===== HILFSFUNKTIONEN =====
function showError(msg) {
    const el = document.getElementById('authError');
    el.textContent = msg;
    el.hidden = false;
}

function hideError() {
    const el = document.getElementById('authError');
    el.textContent = '';
    el.hidden = true;
}

function setBtn(id, text, disabled) {
    const btn = document.getElementById(id);
    btn.textContent = text;
    btn.disabled = disabled;
    btn.style.opacity = disabled ? '0.6' : '1';
}

// ===== UMSCHALTEN =====
function zeige(neu) {
    document.getElementById('loginForm').hidden = neu;
    document.getElementById('registerForm').hidden = !neu;
    for (const [id, an] of [['loginTab', !neu], ['registerTab', neu]]) {
        const b = document.getElementById(id);
        b.classList.toggle('an', an);
        b.setAttribute('aria-pressed', String(an));
    }
    hideError();
}
document.getElementById('loginTab').addEventListener('click', () => zeige(false));
document.getElementById('registerTab').addEventListener('click', () => zeige(true));

// ===== ANMELDUNG =====
async function doLogin() {
    const username = document.getElementById('loginUsername').value.trim();
    const password = document.getElementById('loginPassword').value;

    if (!username) { showError('Bitte Benutzernamen eingeben.'); return; }
    if (!password) { showError('Bitte Passwort eingeben.'); return; }

    const lockUntil = isLockedOut(username);
    if (lockUntil) {
        const secs = Math.ceil((lockUntil - Date.now()) / 1000);
        showError(`Zu viele Versuche. Bitte ${secs} Sekunden warten.`);
        return;
    }

    hideError();
    setBtn('loginBtn', 'Anmelden…', true);

    try {
        const hash = await hashPassword(username, password);
        const account = await findAccount(username, hash);
        if (account.status !== 'ok') {
            recordFailedAttempt(username);
            showError('Benutzername oder Passwort ist falsch.');
            setBtn('loginBtn', 'Anmelden', false);
            return;
        }

        clearRateLimit(username);
        const SESSION_DAYS = 30;
        localStorage.setItem('auth_session', JSON.stringify({
            uid: account.userId,
            username: account.username,
            displayName: account.displayName,
            familyId: account.familyId,
            passwordHash: hash,
            expiresAt: Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000
        }));

        window.location.replace('index.html');
    } catch (e) {
        showError('Anmeldung fehlgeschlagen. Bitte Internetverbindung prüfen.');
        setBtn('loginBtn', 'Anmelden', false);
    }
}

// ===== REGISTRIERUNG =====
async function doRegister() {
    const username = document.getElementById('registerUsername').value.trim();
    const password = document.getElementById('registerPassword').value;
    const passwordConfirm = document.getElementById('registerPasswordConfirm').value;

    if (!username) { showError('Bitte Benutzernamen eingeben.'); return; }
    if (username.length < 3) { showError('Benutzername muss mindestens 3 Zeichen lang sein.'); return; }
    if (!/^[a-zA-Z0-9_\-\.äöüÄÖÜß ]+$/.test(username)) {
        showError('Ungültige Zeichen im Benutzernamen.');
        return;
    }
    if (!password) { showError('Bitte Passwort festlegen.'); return; }
    if (password.length < 8) { showError('Passwort muss mindestens 8 Zeichen lang sein.'); return; }
    if (password !== passwordConfirm) { showError('Die Passwörter stimmen nicht überein.'); return; }

    hideError();
    setBtn('registerBtn', 'Konto wird erstellt…', true);

    try {
        // Benutzername auf Verfügbarkeit prüfen
        const taken = (await getDoc(doc(db, 'usernames', username.toLowerCase()))).exists()
            || await getDocs(query(collection(db, 'users'), where('username', '==', username.toLowerCase())))
                .then(s => { if (s.metadata.fromCache) throw new Error('offline'); return !s.empty; })
                .catch(e => { if (e.code === 'permission-denied') return false; throw e; });
        if (taken) {
            showError('Dieser Benutzername ist bereits vergeben.');
            setBtn('registerBtn', 'Konto erstellen', false);
            return;
        }

        const hash = await hashPassword(username, password);
        const uid = crypto.randomUUID();

        try { await signInGuest(); } catch (e) { /* Gast-Anmeldung noch nicht eingeschaltet */ }
        const konto = {
            username: username.toLowerCase(),
            displayName: username,
            passwordHash: hash,
            familyId: uid,
            createdAt: new Date().toISOString()
        };
        try {
            // Konto und Verzeichnis gehören zusammen, sonst klappt die spätere Anmeldung nicht
            const stapel = writeBatch(db);
            stapel.set(doc(db, 'users', uid), konto);
            stapel.set(doc(db, 'usernames', username.toLowerCase()), { userId: uid, familyId: uid });
            await stapel.commit();
        } catch (e) {
            await setDoc(doc(db, 'users', uid), konto);
        }
        await Promise.race([joinFamily(uid, uid, username.toLowerCase(), hash).catch(() => {}), new Promise(r => setTimeout(r, 4000))]);

        const SESSION_DAYS = 30;
        localStorage.setItem('auth_session', JSON.stringify({
            uid: uid,
            username: username.toLowerCase(),
            displayName: username,
            familyId: uid,
            passwordHash: hash,
            expiresAt: Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000
        }));

        window.location.replace('index.html');
    } catch (e) {
        showError('Registrierung fehlgeschlagen. Bitte Internetverbindung prüfen.');
        setBtn('registerBtn', 'Konto erstellen', false);
    }
}

// ===== ABSENDEN =====
document.getElementById('loginForm').addEventListener('submit', e => { e.preventDefault(); doLogin(); });
document.getElementById('registerForm').addEventListener('submit', e => { e.preventDefault(); doRegister(); });
