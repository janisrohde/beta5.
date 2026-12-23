// Datenschicht: Anmeldung, Listen, Produkte, Papierkorb, Fotos, Sicherung.
// Regel Nummer 1: Es wird nie etwas endgültig gelöscht und nichts umgeschrieben, was schon da ist.
import {
    initializeApp, deleteApp, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, signInAnonymously,
    initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
    collection, doc, getDoc, getDocs, getDocFromServer, getDocsFromServer, waitForPendingWrites, terminate, setDoc, updateDoc, onSnapshot, query, where,
    serverTimestamp, enableNetwork, writeBatch, increment, deleteDoc
} from './vendor/firebase.js?v=3.1.0';
import { photoKey } from './photo-key.js?v=3.1.0';
import { merkSchluessel } from './abteilungen.js?v=3.1.0';

export const VERSION = '3.1.0';
export const PRODUKT_TAGE = 7;
export const LISTEN_TAGE = 30;

const EINSTELLUNG = {
    apiKey: 'AIzaSyDN17KahTrjPxIM2BfBSSJxou5y6U6PZHY',
    authDomain: 'einkaufsliste-familie-69283.firebaseapp.com',
    projectId: 'einkaufsliste-familie-69283',
    storageBucket: 'einkaufsliste-familie-69283.firebasestorage.app',
    messagingSenderId: '748125742090',
    appId: '1:748125742090:web:2a03355797d48ae741ebf3'
};
const mitSpeicher = a => initializeFirestore(a, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

// ===== UMZUG VON VERSION 2 =====
// Version 2 legte Änderungen oft ohne Gerätekonto ab. Diese Schlange sendet Firestore nur, solange kein
// Konto angemeldet ist. Liegt dort noch etwas, wird es vor dem normalen Start abgeschickt.
function alteReste() {
    return new Promise(ja => {
        const uhr = setTimeout(() => ja(0), 1500);
        const fertig = n => { clearTimeout(uhr); ja(n); };
        try {
            const r = indexedDB.open(`firestore/[DEFAULT]/${EINSTELLUNG.projectId}/main`);
            r.onupgradeneeded = () => r.transaction.abort();   // Es gibt noch keine Datenbank: auch keine leere anlegen
            r.onerror = e => { e.preventDefault?.(); fertig(0); };
            r.onsuccess = () => {
                const d = r.result;
                if (!d.objectStoreNames.contains('mutations')) { d.close(); fertig(0); return; }
                const q = d.transaction('mutations').objectStore('mutations').getAll();
                q.onsuccess = () => { d.close(); fertig(q.result.filter(m => !m.userId).length); };
                q.onerror = () => { d.close(); fertig(0); };
            };
        } catch (e) { fertig(0); }
    });
}
let resteWarten = false;
if (await alteReste()) {
    resteWarten = true;
    if (navigator.onLine) {
        const alt = initializeApp(EINSTELLUNG);
        try {
            const alteDb = mitSpeicher(alt);
            resteWarten = !(await Promise.race([waitForPendingWrites(alteDb).then(() => true), new Promise(r => setTimeout(() => r(false), 4000))]));
            await terminate(alteDb);
        } catch (e) { console.warn('[Einkaufsliste] Umzug', e); }
        try { await deleteApp(alt); } catch (e) { /* schon weg */ }
    }
}
// Ohne Netz gestartet: sobald es wieder da ist, neu laden und dann abschicken
if (resteWarten) window.addEventListener('online', () => setTimeout(() => location.reload(), 1500), { once: true });

const app = initializeApp(EINSTELLUNG);
// Bei Balken ohne Antwort (Supermarkt) würde die Kontoabfrage beim Start bis zu 60 s alles aufhalten,
// auch das Speichern auf dem Gerät. Deshalb darf sie nur in der Startphase höchstens 2,5 s dauern.
let kontoLaedt = true;
const holeEcht = window.fetch.bind(window);
window.fetch = (u, o = {}) => {
    if (!kontoLaedt || !/identitytoolkit|securetoken/.test(String(u?.url || u))) return holeEcht(u, o);
    const c = new AbortController();
    setTimeout(() => c.abort(), 2500);
    return holeEcht(u, { ...o, signal: c.signal });
};
// Anmeldung vor der Datenbank einrichten, damit Änderungen immer demselben Gerätekonto gehören
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
auth.authStateReady().finally(() => { kontoLaedt = false; });
let db;
try {
    db = mitSpeicher(app);
} catch (e) {
    db = initializeFirestore(app, {});
}
try { navigator.storage?.persist?.(); } catch (e) { /* nicht unterstützt */ }

// ===== KLEINER SPEICHER =====
export const Speicher = {
    lies(k, sonst = null) { try { const v = localStorage.getItem(k); return v === null ? sonst : JSON.parse(v); } catch (e) { return sonst; } },
    schreib(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    weg(k) { try { localStorage.removeItem(k); } catch (e) { /* egal */ } }
};
// Letzter guter Stand, gleiche Schlüssel wie in Version 2
const Spiegel = {
    lies: k => { const v = Speicher.lies('mirror_' + k); return Array.isArray(v) ? v.filter(x => x && typeof x.id === 'string') : null; },
    schreib: (k, v) => Speicher.schreib('mirror_' + k, v)
};

// ===== PROTOKOLL =====
export const Protokoll = {
    fehler: Speicher.lies('debug_errors', []) || [],
    verbindungen: {},
    melde(wo, e) {
        const eintrag = { at: new Date().toISOString(), label: wo, msg: String(e?.code || e?.message || e).slice(0, 200) };
        this.fehler = [eintrag, ...this.fehler].slice(0, 25);
        Speicher.schreib('debug_errors', this.fehler);
        console.warn('[Einkaufsliste]', wo, e);
    }
};
window.addEventListener('error', e => Protokoll.melde('Fehler', e.message));
window.addEventListener('unhandledrejection', e => Protokoll.melde('Promise', e.reason));

let beiAblehnung = () => {};
export function setzeAblehnung(fn) { beiAblehnung = fn; }
function gescheitert(wo) {
    return e => {
        Protokoll.melde(wo, e);
        if (/permission-denied|unauthenticated/.test(e?.code || '')) beiAblehnung(wo);
    };
}

// ===== SITZUNG =====
export let sitzung = null;
export function ladeSitzung() {
    const s = Speicher.lies('auth_session');
    if (!s || !s.familyId || (s.expiresAt && Date.now() > s.expiresAt)) return null;
    s.expiresAt = Date.now() + 30 * 86400000;
    Speicher.schreib('auth_session', s);
    sitzung = s;
    return s;
}
export function abmelden() {
    Speicher.weg('auth_session');
    // Letzten Stand vom Gerät nehmen, aber nur wenn alles auf dem Server angekommen ist
    if (Object.keys(Speicher.lies('ausstehend_v3', {}) || {}).length) return;
    try { Object.keys(localStorage).filter(k => /^mirror_|^einkauf_v3$/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) { /* egal */ }
}
const nutzer = () => sitzung?.displayName || sitzung?.username || null;

const frist = (p, ms) => Promise.race([p, new Promise((_, nein) => setTimeout(() => nein(new Error('Zeit abgelaufen')), ms))]);

// Gerätekonto: vorhandenes wiederverwenden, sonst still anlegen
let anmeldung = null;
function geraetekonto() {
    anmeldung ||= (async () => {
        await auth.authStateReady();
        // Was ohne Konto notiert wurde, erst abschicken: Firestore sendet sonst nur noch die Liste des neuen Kontos
        if (!auth.currentUser) await waitForPendingWrites(db);
        return auth.currentUser || (await signInAnonymously(auth)).user;
    })().catch(e => { anmeldung = null; throw e; });
    return anmeldung;
}
export async function anmeldeToken() {
    try { return await (await frist(geraetekonto(), 8000)).getIdToken(); } catch (e) { return null; }
}
async function mitgliedEintragen() {
    try {
        const u = await geraetekonto();
        const merk = `member_${u.uid}_${sitzung.familyId}`;
        if (Speicher.lies(merk)) return;
        const daten = { userId: sitzung.uid || null, username: sitzung.username || null, joinedAt: serverTimestamp(), device: navigator.userAgent.slice(0, 120) };
        if (sitzung.passwordHash) daten.proof = sitzung.passwordHash;
        await setDoc(doc(db, 'families', sitzung.familyId, 'members', u.uid), daten, { merge: true });
        Speicher.schreib(merk, 1);
    } catch (e) { Protokoll.melde('Anmeldung', e); }
}
let start = null;
function bereit() {
    // Höchstens kurz warten: Der gespeicherte Stand ist längst zu sehen
    start ||= frist(geraetekonto(), navigator.onLine ? 5000 : 1500).catch(() => {}).then(() => { mitgliedEintragen(); setTimeout(pruefeAusstehende, 4000); });
    return start;
}

// ===== SELBSTHEILENDE LISTENER =====
const lauscher = new Set();
const PAUSEN = [1000, 2000, 5000, 10000, 30000];
function lausche(name, ref, beiDaten) {
    let ende = null, versuch = 0, uhr = null, gestoppt = false;
    const starte = () => {
        if (gestoppt) return;
        clearTimeout(uhr);
        try { ende?.(); } catch (e) { /* schon beendet */ }
        ende = onSnapshot(ref, { includeMetadataChanges: true }, snap => {
            versuch = 0;
            Protokoll.verbindungen[name] = { ok: true, cache: snap.metadata.fromCache, at: Date.now() };
            beiDaten(snap);
        }, e => {
            Protokoll.melde(name, e);
            Protokoll.verbindungen[name] = { ok: false, fehler: e.code || e.message, at: Date.now() };
            ende = null;
            uhr = setTimeout(starte, PAUSEN[Math.min(versuch++, PAUSEN.length - 1)]);
        });
    };
    const griff = {
        wecke() { if (!ende) { versuch = 0; starte(); } },
        stopp() { gestoppt = true; clearTimeout(uhr); try { ende?.(); } catch (e) { /* egal */ } lauscher.delete(griff); }
    };
    lauscher.add(griff);
    bereit().then(starte);
    return griff;
}
export function aufwachen() {
    enableNetwork(db).catch(() => {});
    lauscher.forEach(l => l.wecke());
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') aufwachen(); });
window.addEventListener('online', () => { aufwachen(); setTimeout(pruefeAusstehende, 8000); });

// ID zuletzt, damit kein Datenfeld sie überschreiben kann; ausstehende Zeitstempel werden geschätzt
const lesen = d => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id });
export function ms(v) {
    if (!v) return 0;
    if (typeof v === 'number') return v;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v.seconds === 'number') return v.seconds * 1000;
    return new Date(v).getTime() || 0;
}

// Neuer Stand gewinnt, bisher Bekanntes bleibt stehen
const vereint = (neu, alt) => { const ids = new Set(neu.map(x => x.id)); return [...neu, ...alt.filter(x => !ids.has(x.id))]; };

// ===== LISTEN =====
export let listen = [];          // alle, auch Papierkorb
export const aktiveListen = () => listen.filter(l => !l.deletedAt).sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
export const geloeschteListen = () => listen.filter(l => l.deletedAt && ms(l.deletedAt) > Date.now() - LISTEN_TAGE * 86400000).sort((a, b) => ms(b.deletedAt) - ms(a.deletedAt));

export function beobachteListen(beiAenderung) {
    const schluessel = 'lists_' + sitzung.familyId;
    let bestaetigt = false;
    listen = Spiegel.lies(schluessel) || [];
    beiAenderung({ bestaetigt, offline: false });
    return lausche('Listen', query(collection(db, 'lists'), where('familyId', '==', sitzung.familyId)), snap => {
        const neu = snap.docs.map(lesen);
        const cache = snap.metadata.fromCache;
        // Ein leerer Zwischenstand ersetzt nie eine Übersicht, die schon zu sehen ist
        if (!cache) bestaetigt = true;
        listen = bestaetigt ? neu : vereint(neu, listen);
        Spiegel.schreib(schluessel, listen.map(l => ({ ...l, createdAt: ms(l.createdAt), deletedAt: ms(l.deletedAt) || null })));
        beiAenderung({ bestaetigt, offline: cache });
    });
}

export function neueListe(name) {
    const ref = doc(collection(db, 'lists'));
    const daten = { name: name.trim().slice(0, 100) || 'Einkaufsliste', familyId: sitzung.familyId, createdAt: serverTimestamp(), productCount: 0, deletedAt: null };
    // Sofort anzeigen, auch bevor der Server antwortet
    if (!listen.some(l => l.id === ref.id)) listen = [...listen, { ...daten, createdAt: Date.now(), id: ref.id }];
    setDoc(ref, daten).catch(gescheitert('Liste anlegen'));
    return ref.id;
}
function aendereListe(id, felder, wo) {
    listen = listen.map(l => (l.id === id ? { ...l, ...felder, ...(felder.deletedAt ? { deletedAt: Date.now() } : {}) } : l));
    updateDoc(doc(db, 'lists', id), felder).catch(gescheitert(wo));
}
export const benenneListe = (id, name) => aendereListe(id, { name: name.trim().slice(0, 100) || 'Einkaufsliste' }, 'Umbenennen');
export const loescheListe = id => aendereListe(id, { deletedAt: serverTimestamp(), deletedBy: nutzer() }, 'Liste in den Papierkorb');
export const holeListe = id => aendereListe(id, { deletedAt: null }, 'Liste wiederherstellen');

// Gelernte Laufwege und gemerkte Abteilungen gelten für die ganze Familie
export function gelernterWeg(laden) {
    let best = null;
    for (const l of listen) {
        const w = l.laufwege?.[laden];
        if (w && Array.isArray(w.weg) && (!best || (w.at || 0) > best.at)) best = { weg: w.weg.filter(x => typeof x === 'string').slice(0, 60), at: w.at || 0 };
    }
    return best?.weg?.length ? best.weg : null;
}
export function merkeWeg(listId, laden, weg) {
    // weg = null: zurück auf den typischen Weg
    const eintrag = { weg: weg || [], at: Date.now() };
    listen = listen.map(l => (l.id === listId ? { ...l, laufwege: { ...(l.laufwege || {}), [laden]: eintrag } } : l));
    setDoc(doc(db, 'lists', listId), { laufwege: { [laden]: eintrag } }, { merge: true }).catch(gescheitert('Laufweg merken'));
}
/** Von der KI einsortierte Produkte, über alle Listen der Familie */
export function kiAbteilungen() {
    return Object.assign({}, Speicher.lies('ki_abteilungen', {}), ...listen.map(l => (l.kiAbteilungen && typeof l.kiAbteilungen === 'object' ? l.kiAbteilungen : {})));
}
export function merkeKI(listId, neu) {
    if (!Object.keys(neu).length) return;
    Speicher.schreib('ki_abteilungen', { ...Speicher.lies('ki_abteilungen', {}), ...neu });
    listen = listen.map(l => (l.id === listId ? { ...l, kiAbteilungen: { ...(l.kiAbteilungen || {}), ...neu } } : l));
    setDoc(doc(db, 'lists', listId), { kiAbteilungen: neu }, { merge: true }).catch(e => Protokoll.melde('KI-Abteilungen', e));
}
export function gemerkteAbteilungen() {
    return Object.assign({}, ...listen.map(l => (l.abteilungen && typeof l.abteilungen === 'object' ? l.abteilungen : {})));
}

// ===== PRODUKTE EINER LISTE =====
export let produkte = [];        // alle, auch abgehakte
export let eigeneAbteilungen = [];
export let offeneListe = null;
let griffe = [];
let zaehlerUhr = null;

const sortiert = p => p.sort((a, b) => ms(a.addedAt) - ms(b.addedAt) || (a.id < b.id ? -1 : 1));
// Ohne Angabe die offene Liste, sonst der letzte bekannte Stand einer anderen Liste
export const offene = (listId = offeneListe) => sortiert((listId === offeneListe ? produkte : Spiegel.lies('products_' + listId) || []).filter(p => !p.deletedAt && p.name));
export const alleNamen = (listId = offeneListe) => (listId === offeneListe ? produkte : Spiegel.lies('products_' + listId) || []).map(p => p.name).filter(Boolean);
export function erledigte(seit = Date.now() - PRODUKT_TAGE * 86400000) {
    return produkte.filter(p => p.deletedAt && ms(p.deletedAt) > seit).sort((a, b) => ms(b.deletedAt) - ms(a.deletedAt));
}

function fuerSpiegel(p) {
    const { imageUrl, ...rest } = p;
    const adresse = imageUrl && !String(imageUrl).startsWith('data:') ? imageUrl : null;
    return { ...rest, imageUrl: adresse, hasImage: !!(p.hasImage || imageUrl), addedAt: ms(p.addedAt), deletedAt: ms(p.deletedAt) || null };
}

export function oeffneListe(id, beiAenderung) {
    schliesseListe();
    offeneListe = id;
    let bestaetigt = false;
    produkte = Spiegel.lies('products_' + id) || [];
    eigeneAbteilungen = Spiegel.lies('cats_' + id) || [];
    beiAenderung({ bestaetigt, offline: false });
    let gesichert = 0;

    griffe.push(lausche('Produkte', collection(db, 'lists', id, 'products'), snap => {
        if (offeneListe !== id) return;
        const neu = snap.docs.map(lesen);
        const cache = snap.metadata.fromCache;
        const aktiv = neu.filter(p => !p.deletedAt).length;
        if (!cache) bestaetigt = true;
        // Unvollständiger Zwischenstand: Bekanntes behalten, bis der Server geantwortet hat
        produkte = bestaetigt ? neu : vereint(neu, produkte);
        const grenze = Date.now() - PRODUKT_TAGE * 86400000;
        Spiegel.schreib('products_' + id, produkte.filter(p => !p.deletedAt || ms(p.deletedAt) > grenze).map(fuerSpiegel));
        if (Date.now() - gesichert > 20000) { gesichert = Date.now(); Geraetesicherung.speichere(id, produkte.filter(p => !p.deletedAt)); }
        // Zähler der Übersicht in Ruhe angleichen, nie mitten in einer Änderung
        clearTimeout(zaehlerUhr);
        if (!cache && !snap.metadata.hasPendingWrites) {
            zaehlerUhr = setTimeout(() => {
                const l = listen.find(x => x.id === id);
                if (offeneListe === id && l && l.productCount !== aktiv) updateDoc(doc(db, 'lists', id), { productCount: aktiv }).catch(e => Protokoll.melde('Zähler', e));
            }, 3000);
        }
        beiAenderung({ bestaetigt, offline: cache });
    }));
    griffe.push(lausche('Abteilungen', collection(db, 'lists', id, 'categories'), snap => {
        if (offeneListe !== id) return;
        if (snap.metadata.fromCache && snap.empty && eigeneAbteilungen.length) return;
        eigeneAbteilungen = snap.docs.map(d => ({ id: d.id, name: String(d.data().name || 'Eigene').slice(0, 40) }));
        Spiegel.schreib('cats_' + id, eigeneAbteilungen);
        beiAenderung({ bestaetigt, offline: snap.metadata.fromCache });
    }));
}
export function schliesseListe() {
    griffe.forEach(g => g.stopp());
    griffe = [];
    clearTimeout(zaehlerUhr);
    offeneListe = null;
    produkte = [];
    eigeneAbteilungen = [];
}

function zaehle(listId, n) {
    listen = listen.map(l => (l.id === listId ? { ...l, productCount: Math.max(0, (l.productCount || 0) + n) } : l));
    updateDoc(doc(db, 'lists', listId), { productCount: increment(n) }).catch(e => Protokoll.melde('Zähler', e));
}

// ===== MERKZETTEL =====
// Jedes neue Produkt steht zusätzlich auf dem Gerät, bis der Server es bestätigt hat.
// So geht auch dann nichts verloren, wenn die App mitten im Speichern beendet wird.
const MERKZETTEL = 'ausstehend_v3';
function notiere(id, eintrag) { const z = Speicher.lies(MERKZETTEL, {}) || {}; z[id] = eintrag; Speicher.schreib(MERKZETTEL, z); }
function streiche(id) { const z = Speicher.lies(MERKZETTEL, {}) || {}; if (z[id]) { delete z[id]; Speicher.schreib(MERKZETTEL, z); } }
export async function pruefeAusstehende() {
    if (!navigator.onLine) return;
    const z = Speicher.lies(MERKZETTEL, {}) || {};
    for (const [id, e] of Object.entries(z)) {
        if (Date.now() - e.at < 15000) continue;
        if (e.familie !== sitzung?.familyId) continue;
        const ref = doc(db, 'lists', e.listId, 'products', id);
        try {
            const da = await getDocFromServer(ref);
            // Steht noch etwas in der Warteschlange (vielleicht schon abgehakt), nicht dazwischenfunken
            if (da.exists() && da.metadata.hasPendingWrites) continue;
            if (!da.exists()) {
                await frist(setDoc(ref, { ...e.daten, addedAt: serverTimestamp() }, { merge: true }), 15000);
            }
            streiche(id);
        } catch (err) { Protokoll.melde('Nachtragen', err); return; }
    }
}

export function neuesProdukt(listId, { name, menge = null, kategorie = 'sonstiges', vonHand = false, bild = null, quelle = 'hand' }) {
    const sauber = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!sauber || !listId) return null;
    const ref = doc(collection(db, 'lists', listId, 'products'));
    const datenBild = bild && String(bild).startsWith('data:');
    const key = photoKey(sauber);
    const daten = {
        name: sauber, photoKey: key, category: kategorie, checked: false,
        imageUrl: datenBild ? null : (bild || null), hasImage: !!bild, qty: menge ? String(menge).slice(0, 20) : null,
        source: quelle, addedBy: nutzer(), deletedAt: null
    };
    if (vonHand) daten.catBy = 'hand';
    if (listId !== offeneListe) Spiegel.schreib('products_' + listId, [...(Spiegel.lies('products_' + listId) || []), { ...daten, imageUrl: null, addedAt: Date.now(), id: ref.id }]);
    notiere(ref.id, { listId, familie: sitzung.familyId, daten, at: Date.now() });
    const stapel = writeBatch(db);
    stapel.set(ref, { ...daten, addedAt: serverTimestamp() });
    if (datenBild) stapel.set(doc(db, 'lists', listId, 'productImages', ref.id), { data: bild, createdAt: serverTimestamp() });
    if (bild) stapel.set(doc(db, 'lists', listId, 'photoMemory', key), { name: sauber, data: bild, updatedAt: serverTimestamp() });
    stapel.commit().then(() => streiche(ref.id)).catch(gescheitert('Hinzufügen'));
    zaehle(listId, 1);
    if (!bild) fotoAusGedaechtnis(listId, ref.id, sauber);
    return ref.id;
}
export function aendereProdukt(listId, id, felder) {
    updateDoc(doc(db, 'lists', listId, 'products', id), felder).catch(gescheitert('Ändern'));
}
export function entferne(listId, ids, grund = 'abgehakt') {
    if (!ids.length) return;
    for (let i = 0; i < ids.length; i += 400) {
        const stapel = writeBatch(db);
        ids.slice(i, i + 400).forEach(id => stapel.update(doc(db, 'lists', listId, 'products', id), { deletedAt: serverTimestamp(), deletedReason: grund, deletedBy: nutzer() }));
        stapel.commit().catch(gescheitert('Abhaken'));
    }
    zaehle(listId, -ids.length);
}
export function holeZurueck(listId, ids) {
    const weg = ids.filter(id => { const p = produkte.find(x => x.id === id); return !p || listId !== offeneListe || p.deletedAt; });
    if (!weg.length) return;
    for (let i = 0; i < weg.length; i += 400) {
        const stapel = writeBatch(db);
        weg.slice(i, i + 400).forEach(id => stapel.update(doc(db, 'lists', listId, 'products', id), { deletedAt: null }));
        stapel.commit().catch(gescheitert('Zurückholen'));
    }
    zaehle(listId, weg.length);
}

/** Abteilung von Hand festlegen und für dieses Produkt in der ganzen Familie merken. */
export function setzeAbteilung(listId, produkt, kategorie) {
    aendereProdukt(listId, produkt.id, { category: kategorie, catBy: 'hand' });
    const k = merkSchluessel(produkt.name);
    listen = listen.map(l => (l.id === listId ? { ...l, abteilungen: { ...(l.abteilungen || {}), [k]: kategorie } } : l));
    setDoc(doc(db, 'lists', listId), { abteilungen: { [k]: kategorie } }, { merge: true }).catch(gescheitert('Abteilung merken'));
}
export function neueAbteilung(listId, name) {
    const id = 'custom_' + Date.now();
    const kat = { id, name: name.trim().slice(0, 40), emoji: '🏷️' };
    eigeneAbteilungen = [...eigeneAbteilungen, kat];
    setDoc(doc(db, 'lists', listId, 'categories', id), kat).catch(gescheitert('Abteilung anlegen'));
    return id;
}
export function entferneAbteilung(listId, id) {
    eigeneAbteilungen = eigeneAbteilungen.filter(c => c.id !== id);
    deleteDoc(doc(db, 'lists', listId, 'categories', id)).catch(gescheitert('Abteilung entfernen'));
}

// ===== FOTOS =====
const bilder = new Map();
const sicheresBild = s => (typeof s === 'string' && /^(data:image\/(jpeg|png|webp|gif);base64,|https:\/\/[a-z.]*open(food|beauty|products|petfood)facts\.org\/)/.test(s) ? s : null);
async function fotoAusGedaechtnis(listId, produktId, name) {
    const key = photoKey(name);
    const andere = aktiveListen().filter(l => l.id !== listId).map(l => l.id);
    for (const id of [listId, ...andere].slice(0, 12)) {
        try {
            const s = await getDoc(doc(db, 'lists', id, 'photoMemory', key));
            if (s.exists()) { aendereProdukt(listId, produktId, { hasImage: true, photoKey: key, photoListId: id }); return; }
        } catch (e) { return; /* offline: Foto kommt beim nächsten Eintragen */ }
    }
}
export async function ladeBild(listId, p) {
    if (p.imageUrl) return sicheresBild(p.imageUrl);
    if (bilder.has(p.id)) return bilder.get(p.id);
    try {
        let src = null;
        if (!p.photoListId) { const s = await getDoc(doc(db, 'lists', listId, 'productImages', p.id)); src = s.exists() ? s.data().data : null; }
        if (!src) { const m = await getDoc(doc(db, 'lists', p.photoListId || listId, 'photoMemory', p.photoKey || photoKey(p.name))); src = m.exists() ? m.data().data : null; }
        src = sicheresBild(src);
        if (src) bilder.set(p.id, src);
        return src;
    } catch (e) { return null; }
}
export function setzeBild(listId, p, bild) {
    const key = photoKey(p.name);
    const stapel = writeBatch(db);
    stapel.set(doc(db, 'lists', listId, 'productImages', p.id), { data: bild, createdAt: serverTimestamp() });
    stapel.set(doc(db, 'lists', listId, 'photoMemory', key), { name: p.name, data: bild, updatedAt: serverTimestamp() });
    stapel.update(doc(db, 'lists', listId, 'products', p.id), { hasImage: true, imageUrl: null, photoKey: key, photoListId: null });
    bilder.set(p.id, bild);
    stapel.commit().catch(gescheitert('Foto speichern'));
}

// ===== GERÄTESICHERUNG (letzte 7 Tage) =====
export const Geraetesicherung = {
    offen: null,
    oeffne() {
        this.offen ||= new Promise((ja, nein) => {
            const r = indexedDB.open('einkaufsliste-sicherung', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('tage');
            r.onsuccess = () => ja(r.result);
            r.onerror = () => nein(r.error);
        }).catch(e => { this.offen = null; throw e; });
        return this.offen;
    },
    async speichere(listId, aktive) {
        try {
            const idb = await this.oeffne();
            const tag = new Date().toISOString().slice(0, 10);
            const s = idb.transaction('tage', 'readwrite').objectStore('tage');
            const hol = r => new Promise(ok => { r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); });
            const eintrag = (await hol(s.get(tag))) || { day: tag, lists: {} };
            const alt = eintrag.lists[listId]?.products?.length || 0;
            // Der vollste Stand des Tages bleibt zusätzlich erhalten
            if (alt > aktive.length) eintrag.voll = { ...(eintrag.voll || {}), [listId]: eintrag.voll?.[listId]?.products?.length >= alt ? eintrag.voll[listId] : eintrag.lists[listId] };
            eintrag.lists[listId] = { name: listen.find(l => l.id === listId)?.name || '', savedAt: Date.now(), products: aktive.map(fuerSpiegel) };
            s.put(eintrag, tag);
            const tage = (await hol(s.getAllKeys())) || [];
            tage.sort().slice(0, Math.max(0, tage.length - 7)).forEach(k => s.delete(k));
        } catch (e) { Protokoll.melde('Gerätesicherung', e); }
    },
    async alles() {
        const s = (await this.oeffne()).transaction('tage', 'readonly').objectStore('tage');
        return new Promise(ok => { const r = s.getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ok([]); });
    }
};

// ===== SICHERUNG ALS DATEI (Format wie Version 2) =====
const schlicht = v => (v && typeof v.toMillis === 'function' ? { __ms: v.toMillis() } : Array.isArray(v) ? v.map(schlicht) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, schlicht(x)])) : v);
const zurueck = v => (v && typeof v === 'object' && '__ms' in v ? new Date(Number(v.__ms) || 0) : Array.isArray(v) ? v.map(zurueck) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, zurueck(x)])) : v);

export async function erstelleSicherung() {
    const s = await getDocsFromServer(query(collection(db, 'lists'), where('familyId', '==', sitzung.familyId)));
    const lists = [];
    for (const l of s.docs) {
        const [p, c, h] = await Promise.all(['products', 'categories', 'hiddenCategories'].map(n => getDocsFromServer(collection(db, 'lists', l.id, n))));
        lists.push({
            id: l.id, data: schlicht(l.data()),
            products: p.docs.map(d => ({ id: d.id, data: schlicht(d.data()) })),
            categories: c.docs.map(d => ({ id: d.id, data: schlicht(d.data()) })),
            hiddenCategories: h.docs.map(d => d.id)
        });
    }
    return { app: 'einkaufsliste', version: 1, exportedAt: new Date().toISOString(), familyId: sitzung.familyId, lists };
}

const PRODUKT_FELDER = ['name', 'category', 'checked', 'imageUrl', 'hasImage', 'qty', 'source', 'addedBy', 'addedAt', 'deletedReason', 'deletedBy', 'photoKey', 'photoListId', 'catBy'];
/** Spielt eine Sicherung ein: ergänzt Fehlendes, holt Gelöschtes zurück, überschreibt und entfernt nichts. */
export async function spieleSicherungEin(sicherung) {
    if (sicherung?.app !== 'einkaufsliste' || !Array.isArray(sicherung.lists)) throw new Error('Das ist keine Sicherung dieser App.');
    let nListen = 0, nProdukte = 0;
    const gutId = id => typeof id === 'string' && /^[\w-]{1,128}$/.test(id);
    for (const l of sicherung.lists.slice(0, 500)) {
        if (!gutId(l.id)) continue;
        let listId = l.id;
        // Lesefehler bricht ab: „nicht lesbar“ darf nie als „gibt es nicht“ gelten
        const da = await getDocFromServer(doc(db, 'lists', listId));
        if (da.exists() && da.data().familyId !== sitzung.familyId) listId = doc(collection(db, 'lists')).id;
        const vorhanden = da.exists() && listId === l.id;
        if (!vorhanden) {
            const d = zurueck(l.data || {});
            await setDoc(doc(db, 'lists', listId), { name: String(d.name || 'Einkaufsliste').slice(0, 100), createdAt: d.createdAt || serverTimestamp(), productCount: 0, familyId: sitzung.familyId, deletedAt: null });
            nListen++;
        } else if (da.data().deletedAt) {
            await updateDoc(doc(db, 'lists', listId), { deletedAt: null });
            nListen++;
        }
        const jetzt = vorhanden ? new Map((await getDocsFromServer(collection(db, 'lists', listId, 'products'))).docs.map(d => [d.id, d.data()])) : new Map();
        const arbeit = [];
        for (const p of (l.products || []).slice(0, 5000)) {
            const d = zurueck(p.data || {});
            if (!gutId(p.id) || d.deletedAt || !d.name) continue;
            const ist = jetzt.get(p.id);
            const ref = doc(db, 'lists', listId, 'products', p.id);
            if (!ist) arbeit.push(b => b.set(ref, { ...Object.fromEntries(PRODUKT_FELDER.filter(k => d[k] !== undefined).map(k => [k, d[k]])), name: String(d.name).slice(0, 200), deletedAt: null }));
            else if (ist.deletedAt) arbeit.push(b => b.update(ref, { deletedAt: null }));
        }
        nProdukte += arbeit.length;
        const kategorienDa = new Set((await getDocsFromServer(collection(db, 'lists', listId, 'categories'))).docs.map(d => d.id));
        for (const c of (l.categories || []).slice(0, 100)) {
            if (gutId(c.id) && !kategorienDa.has(c.id)) arbeit.push(b => b.set(doc(db, 'lists', listId, 'categories', c.id), { id: c.id, name: String(c.data?.name || 'Eigene').slice(0, 40), emoji: '🏷️' }, { merge: true }));
        }
        for (let i = 0; i < arbeit.length; i += 15) {
            const b = writeBatch(db);
            arbeit.slice(i, i + 15).forEach(f => f(b));
            await b.commit();
        }
        const aktiv = (await getDocsFromServer(collection(db, 'lists', listId, 'products'))).docs.filter(d => !d.data().deletedAt).length;
        await updateDoc(doc(db, 'lists', listId), { productCount: aktiv });
    }
    return { nListen, nProdukte };
}

// Passwort-Prüfwert wie bei der Anmeldung (nur zum Vergleich auf dem Gerät)
export async function pruefwert(name, passwort) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name.toLowerCase() + ':' + passwort + ':einkaufsliste-app'));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
