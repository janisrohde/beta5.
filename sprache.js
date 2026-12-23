// Durchgehende Spracheingabe. Das Mikrofon bleibt offen, bis man „Fertig“ tippt.
// Alles zwischen Antippen und „Fertig“ ist EIN Gespräch: Jeder Satz wird zusammen mit allem davor
// verstanden und ergibt einen Entwurf. Bei „Fertig“ wird die ganze Aufnahme noch einmal im Zusammenhang
// gehört. Erst dieses Ergebnis kommt auf die Liste.
import { verstehe, findeAufListe } from './verstehen.js?v=3.1.0';

export const SERVER = 'https://einkaufsliste-sprache.janis-rohde.workers.dev';
const RATE = 16000;
const PAUSE_MS = 900;          // so lange still = Satz zu Ende
const MAX_SATZ_S = 12;
const MAX_SENDEN_S = 15;       // kleine Pakete: der Gratis-Server hat wenig Rechenzeit
const GANZ_S = 45;             // so lange Gespräche hört der Server am Ende noch einmal am Stück
const STILLE_AUS_MS = 60000;   // eine Minute nichts gehört: Mikrofon aus

let o = null;                  // Anbindung an die App
let an = false, startet = false, motor = 'ton';
let strom = null, ctx = null, knoten = null, quelle = null;
// Gespräch: {id, ziel, at, text, zu, weg: [Namen], ja: [Einträge], saetze: [{id, ton, da}], entwurf, mal}
let gespraeche = [], jetzt = null;
let lauf = 0, letzterBlock = 0, wache = null;
let sendet = false, naechster = 0, fehlversuche = 0, uhr = null;
let erkenner = null;
let letzterLaut = 0, stummSeit = 0;

export function richteEin(anbindung) {
    o = anbindung;
    document.addEventListener('visibilitychange', () => { if (document.hidden && an) stoppe('versteckt'); });
    window.addEventListener('online', () => { naechster = 0; pumpe(); });
    ladeAblage();
}

// ===== ABLAGE =====
// Aufnahmen, die noch warten, liegen auf dem Gerät: Sie überstehen Neustart und Funkloch
let ablage = null;
function oeffneAblage() {
    ablage ||= new Promise((ja, nein) => {
        const r = indexedDB.open('einkaufsliste-sprache', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('saetze', { keyPath: 'id' });
        r.onsuccess = () => ja(r.result);
        r.onerror = () => nein(r.error);
    }).catch(() => null);
    return ablage;
}
const imSpeicher = async tun => { try { const d = await oeffneAblage(); if (d) tun(d.transaction('saetze', 'readwrite').objectStore('saetze')); } catch (e) { /* ohne Ablage weiter */ } };
// Ohne die Aufnahmen: Text und Wünsche eines Gesprächs
const merke = () => { try { localStorage.setItem('gespraeche_v3', JSON.stringify(gespraeche.map(({ saetze, entwurf, ...g }) => ({ ...g, da: saetze.filter(x => x.da).map(x => x.id) })))); } catch (e) { /* voll */ } };
async function ladeAblage() {
    try {
        const alte = (JSON.parse(localStorage.getItem('gespraeche_v3') || '[]') || []).filter(g => g?.id && g.ziel && Date.now() - g.at < 7 * 86400000).map(g => ({ weg: [], ja: [], text: '', ...g, zu: true, mal: 0, saetze: [] }));
        const d = await oeffneAblage();
        const alle = d ? await new Promise(ok => { const r = d.transaction('saetze').objectStore('saetze').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ok([]); }) : [];
        let alt = 0;
        for (const x of alle.sort((a, b) => a.at - b.at)) {
            if (gespraeche.some(g => g.saetze.some(y => y.id === x.id))) continue;
            if (!x.ton?.length || !x.ziel || Date.now() - x.at > 7 * 86400000) { alt++; imSpeicher(s => s.delete(x.id)); continue; }
            const gid = x.gid || 'alt-' + x.ziel;   // Version 3.0 kannte noch keine Gespräche
            let g = alte.find(y => y.id === gid);
            if (!g) { g = { id: gid, ziel: x.ziel, at: x.at, text: '', zu: true, weg: [], ja: [], saetze: [], mal: 0 }; alte.push(g); }
            if (g.da?.includes(x.id)) x.da = true;
            g.saetze.push(x);
        }
        if (alt) o.hinweis('Sehr alte Sprachaufnahmen konnte ich nicht mehr eintragen. Bitte prüfe die Liste.');
        gespraeche = [...alte.filter(g => g.saetze.length || g.text || g.ja.length), ...gespraeche];
        merke();
        if (gespraeche.length) { melde(); pumpe(); }
    } catch (e) { /* ohne Ablage weiter */ }
}
export const laeuft = () => an || startet;
export const gespraech = () => jetzt?.id || null;
export const wartet = () => gespraeche.filter(g => g !== jetzt || g.saetze.some(x => !x.da)).length;
const melde = () => o.beiZustand({ an, startet, motor, wartend: wartet(), gestoert: fehlversuche > 0, online: navigator.onLine });

const Erkennung = () => window.SpeechRecognition || window.webkitSpeechRecognition;

export async function starte() {
    if (an || startet) return;
    const ich = ++lauf;
    startet = true;
    jetzt = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, ziel: o.ziel(), at: Date.now(), text: '', zu: false, weg: [], ja: [], saetze: [], entwurf: null, mal: 0 };
    gespraeche.push(jetzt);
    melde();
    letzterLaut = Date.now();
    if (!navigator.mediaDevices?.getUserMedia || !(window.AudioContext || window.webkitAudioContext)) { startet = false; return starteBrowser(); }
    try {
        // Der AudioContext muss direkt beim Antippen entstehen, sonst bleibt er auf dem iPhone stumm
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        const wecken = ctx.resume?.().catch(() => {});
        const neu = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        await wecken;
        // Inzwischen „Fertig“ getippt? Dann dieses Mikrofon sofort wieder schließen
        if (ich !== lauf) { neu.getTracks().forEach(t => t.stop()); return; }
        strom = neu;
        quelle = ctx.createMediaStreamSource(strom);
        await verbinde();
        if (ich !== lauf) return;
        strom.getAudioTracks()[0].addEventListener('ended', () => { if (an && motor === 'ton') { stoppe('unterbrochen'); } });
        schnitt = neuerSchnitt(ctx.sampleRate);
        an = true; startet = false; motor = 'ton'; letzterBlock = Date.now();
        clearInterval(wache);
        wache = setInterval(wacheHalten, 1000);
        melde();
    } catch (e) {
        if (ich !== lauf) return;
        startet = false; an = false;
        beendeGespraech(); raeumeAuf(); melde();
        o.protokoll('Mikrofon', e);
        if (e?.name === 'NotAllowedError') o.hinweis('Das Mikrofon ist gesperrt. Tippe noch einmal darauf und wähle „Erlauben“. Sonst: Einstellungen → Apps → Safari → Mikrofon.');
        else if (e?.name === 'NotFoundError') o.hinweis('Kein Mikrofon gefunden.');
        else o.hinweis('Das Mikrofon ließ sich nicht starten. Bitte noch einmal antippen.');
    }
}

// Anruf oder andere App: Es kommt kein Ton mehr an, obwohl das Mikrofon „an“ ist
function wacheHalten() {
    if (!an || motor !== 'ton') { clearInterval(wache); return; }
    const still = Date.now() - letzterBlock;
    if (still > 2500) ctx?.resume?.().catch(() => {});
    // iPhone schaltet den Ton bei einem Anruf stumm, statt ihn zu beenden
    const stumm = strom?.getAudioTracks?.()[0]?.muted;
    stummSeit = stumm ? stummSeit || Date.now() : 0;
    if (still > 6000 || (stummSeit && Date.now() - stummSeit > 5000)) stoppe('unterbrochen');
}

async function verbinde() {
    const stumm = ctx.createGain();
    stumm.gain.value = 0;
    stumm.connect(ctx.destination);
    if (ctx.audioWorklet) {
        try {
            await ctx.audioWorklet.addModule('aufnahme-worklet.js?v=3.1.0');
            knoten = new AudioWorkletNode(ctx, 'aufnahme');
            knoten.port.onmessage = e => { if (an) { letzterBlock = Date.now(); schnitt?.nimm(e.data); } };
        } catch (e) { knoten = null; }
    }
    if (!knoten) {
        knoten = ctx.createScriptProcessor(2048, 1, 1);
        knoten.onaudioprocess = e => { if (an) { letzterBlock = Date.now(); schnitt?.nimm(new Float32Array(e.inputBuffer.getChannelData(0))); } };
    }
    quelle.connect(knoten);
    knoten.connect(stumm);
}

function raeumeAuf() {
    try { quelle?.disconnect(); knoten?.disconnect(); } catch (e) { /* schon getrennt */ }
    strom?.getTracks().forEach(t => t.stop());
    try { ctx?.close(); } catch (e) { /* schon zu */ }
    strom = ctx = knoten = quelle = null;
}

export function stoppe(grund = 'fertig') {
    lauf++;
    startet = false;
    clearInterval(wache);
    if (motor === 'ton' && an) { schnitt?.beende(); }
    an = false;
    beendeGespraech();
    try { if (erkenner) { const e = erkenner; erkenner = null; e.onend = null; e.stop(); } } catch (e) { /* lief nicht */ }
    raeumeAuf();
    melde();
    if (grund === 'still') o.hinweis('Mikrofon aus, weil es still war. Zum Weiterreden antippen.');
    if (grund === 'versteckt') document.addEventListener('visibilitychange', () => setTimeout(() => { if (!laeuft()) o.hinweis('Mikrofon aus, weil die App zu war. Zum Weiterreden antippen.'); }, 700), { once: true });
    if (grund === 'unterbrochen') o.hinweis('Das Mikrofon wurde unterbrochen. Zum Weiterreden antippen.');
    pumpe();   // Was noch wartet, wird weiter eingetragen
}

// ===== SCHNITT AN SPRECHPAUSEN =====
let schnitt = null;
export function neuerSchnitt(rate, beiSatz = abschnitt, beiPegel = p => o?.beiPegel?.(p)) {
    const faktor = rate / RATE;
    let grund = 0.004, spricht = false, laut = 0, still = 0, rest = 0, vorher = 0;
    let satz = [], vorlauf = [];
    const laenge = l => l.reduce((n, b) => n + b.length, 0);
    const verkleinere = b => {
        // Mittelwert über das Zielraster, dadurch wird gleichzeitig gefiltert
        const raus = [];
        let pos = rest;
        while (pos + faktor <= b.length) {
            let s = 0, n = 0;
            for (let i = Math.floor(pos); i < Math.floor(pos + faktor); i++) { s += i < 0 ? vorher : b[i]; n++; }
            raus.push(Math.max(-1, Math.min(1, n ? s / n : 0)));
            pos += faktor;
        }
        rest = pos - b.length;
        vorher = b[b.length - 1];
        return Int16Array.from(raus, x => x * 32767);
    };
    const fertig = () => {
        const l = laenge(satz);
        if (laut >= 0.2 && l > RATE * 0.3) {
            const alles = new Int16Array(l);
            let p = 0;
            for (const b of satz) { alles.set(b, p); p += b.length; }
            beiSatz(alles);
        }
        satz = []; vorlauf = []; spricht = false; laut = 0; still = 0;
    };
    return {
        nimm(b) {
            let s = 0;
            for (let i = 0; i < b.length; i++) s += b[i] * b[i];
            const pegel = Math.sqrt(s / b.length), dauer = b.length / rate;
            const schwelle = Math.max(0.006, Math.min(0.15, grund * (spricht ? 1.7 : 2.1)));
            const istLaut = pegel > schwelle;
            // Grundrauschen im Laden laufend anpassen: schnell nach unten, langsam nach oben
            grund = pegel < grund ? grund * 0.8 + pegel * 0.2 : grund + (pegel - grund) * (istLaut ? 0.004 : 0.03);
            beiPegel(Math.min(1, pegel * 9));
            const k = verkleinere(b);
            if (istLaut) { still = 0; letzterLaut = Date.now(); } else still += dauer * 1000;
            if (!spricht) {
                vorlauf.push(k);
                while (laenge(vorlauf) > RATE * 0.45) vorlauf.shift();
                if (istLaut) { spricht = true; laut = dauer; satz = vorlauf; vorlauf = []; }
                else if (Date.now() - letzterLaut > STILLE_AUS_MS && an) stoppe('still');
                return;
            }
            satz.push(k);
            if (istLaut) laut += dauer;
            const s_ = laenge(satz) / RATE;
            if (still > PAUSE_MS || s_ > MAX_SATZ_S || (s_ > MAX_SATZ_S * 0.7 && still > 200)) fertig();
        },
        beende() { if (spricht) fertig(); }
    };
}

function abschnitt(ton) {
    if (!jetzt) return;
    const x = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, gid: jetzt.id, ton, ziel: jetzt.ziel, at: Date.now() };
    jetzt.saetze.push(x);
    imSpeicher(s => s.put(x));
    merke(); melde(); pumpe();
}
function beendeGespraech() {
    const g = jetzt;
    jetzt = null;
    if (!g) return;
    g.zu = true;
    // Nichts gesagt: nichts zu tun
    if (!g.saetze.length && !g.text && !g.ja.length) { gespraeche = gespraeche.filter(x => x !== g); o.beiFertig({ ziel: g.ziel, id: g.id, items: [], remove: [], unklar: [], leer: true }); }
    merke();
}
/** Chip im Entwurf angetippt: weglassen, oder ein unsicheres Wort bestätigen */
export function lassWeg(name) { if (jetzt) { jetzt.weg.push(name); jetzt.ja = jetzt.ja.filter(x => !gleich(x.name, name)); merke(); zeigeEntwurf(jetzt); } }
export function bestaetige(eintrag) { if (jetzt) { jetzt.ja.push({ name: eintrag.name, qty: eintrag.qty || null }); merke(); zeigeEntwurf(jetzt); } }

const gleich = (a, b) => { const x = findeAufListe(a, [{ name: b }]); return !!x && !x.ungenau; };
// Was der Mensch angetippt hat, gilt immer mehr als die KI
function geordnet(g, r) {
    const items = [], unklar = [];
    for (const i of r.items) {
        if (typeof i?.name !== 'string' || !i.name.trim()) continue;
        if (i.qty === 'null') i.qty = null;
        if (g.weg.some(w => gleich(w, i.name)) && !g.ja.some(j => gleich(j.name, i.name))) continue;
        (i.sure || g.ja.some(j => gleich(j.name, i.name)) ? items : unklar).push(i);
    }
    for (const j of g.ja) if (!items.some(i => gleich(i.name, j.name))) items.push(j);
    return { items, unklar, remove: r.remove.filter(x => !g.weg.some(w => gleich(w, x.name))) };
}
const zeigeEntwurf = g => { if (g === jetzt || (g.zu && !jetzt)) o.beiEntwurf({ id: g.id, ziel: g.ziel, text: g.letzter || '', ...geordnet(g, g.entwurf || { items: [], remove: [] }) }); };

// ===== SCHLANGE → SERVER =====
export function alsWav(teile) {
    const pause = Math.round(RATE * 0.35);
    const n = teile.reduce((s, b) => s + b.length + pause, 0);
    const puffer = new ArrayBuffer(44 + n * 2), v = new DataView(puffer);
    const text = (p, s) => { for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)); };
    text(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true);
    v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, n * 2, true);
    const daten = new Int16Array(puffer, 44);
    let p = 0;
    for (const b of teile) { daten.set(b, p); p += b.length + pause; }
    return new Blob([puffer], { type: 'audio/wav' });
}

function pumpe() {
    clearTimeout(uhr);
    if (sendet || !gespraeche.length) return;
    const g = gespraeche.find(x => x.zu || x.saetze.some(y => !y.da));
    if (!g) return;
    if (!navigator.onLine) { melde(); return; }
    const warte = naechster - Date.now();
    if (warte > 0) { uhr = setTimeout(pumpe, warte + 20); return; }
    arbeite(g);
}
const sekunden = l => l.reduce((n, x) => n + x.ton.length / RATE + 0.35, 0);   // 0,35 s Pause zwischen den Sätzen
const brauchbar = r => r && Array.isArray(r.items) && Array.isArray(r.remove);

async function arbeite(g) {
    sendet = true;
    melde();
    const offen = g.saetze.filter(x => !x.da), ganz = g.zu && !g.stueck && g.saetze.length && sekunden(g.saetze) <= GANZ_S;
    // Schluss: alles am Stück. Sonst erst die neuen Sätze, höchstens 15 Sekunden auf einmal
    const schluss = g.zu && (ganz || !offen.length);
    let teile = [];
    if (ganz) teile = g.saetze;
    else for (const x of offen) { if (teile.length && sekunden([...teile, x]) > (g.klein ? 0 : Math.max(4, MAX_SENDEN_S / 2 ** g.mal))) break; teile.push(x); }
    let r = null, warte = 0, kaputt = false;
    try {
        r = await frageServer(g, teile, schluss);
        g.mal = fehlversuche = g.f500 = 0;
        naechster = 0;
    } catch (e) {
        warte = e.warte || 0;
        if (e.status === 500) g.f500 = (g.f500 || 0) + 1;
        kaputt = [400, 413].includes(e.status) || g.f500 >= 4;
        g.mal++; fehlversuche++;
        naechster = Date.now() + Math.min(60000, Math.max(warte, 1500 * 2 ** Math.min(fehlversuche - 1, 5)));
        o.protokoll('Sprache', e);
        if (an && motor === 'ton' && fehlversuche >= 3 && Erkennung() && navigator.onLine && !istApple()) wechsleZuBrowser();
    }
    sendet = false;
    if (r) {
        teile.forEach(x => { x.da = true; });
        // Beim Schluss darf ein schlechteres zweites Hören nichts kosten: beide Mitschriften gingen an die KI
        if (!schluss) { g.letzter = String(r.transcript || '').slice(g.text.length).trim() || g.letzter; g.text = String(r.transcript || g.text); }
        g.entwurf = r;
        merke();
        if (schluss) schliesseAb(g, r); else zeigeEntwurf(g);
    } else if (kaputt) {
        g.f500 = 0; naechster = Date.now() + 1000;
        if (ganz) g.stueck = true;   // am Stück geht es nicht: Satz für Satz weitermachen, nichts wegwerfen
        else if (teile.length > 1) g.klein = true;   // kleinere Pakete, bis nur noch der eine schlechte Satz übrig ist
        else if (teile.length) {
            imSpeicher(s => s.delete(teile[0].id));
            g.saetze = g.saetze.filter(x => x !== teile[0]);
            o.hinweis('Einen Satz konnte ich nicht verstehen. Bitte sag ihn noch einmal.');
            if (g.zu && !g.saetze.length && !g.text && !g.ja.length) schliesseAb(g, { items: [], remove: [] });
        } else schliesseAb(g, g.entwurf || ohneServer(g));
    } else if (g.zu && g.mal >= 3 && g.entwurf && !offen.length) {
        // Alles ist schon verstanden, nur die letzte Zusammenfassung klappt nicht: den Entwurf nehmen
        schliesseAb(g, g.entwurf);
    }
    melde();
    pumpe();
}

async function frageServer(g, teile, schluss) {
    const kopf = { dialog: true, schluss, bisher: g.text, products: o.produkte(g.ziel).slice(0, 200).map(p => ({ id: p.id, name: p.name, qty: p.qty || null })), knownNames: o.bekannt(g.ziel).slice(0, 80) };
    let weg = '/verstehe', body, typ = 'application/json';
    if (teile.length) {
        const k = new TextEncoder().encode(JSON.stringify(kopf));
        weg = '/ton'; typ = 'application/octet-stream';
        body = new Blob([new Uint32Array([k.length]), k, alsWav(teile.map(x => x.ton))], { type: typ });
    } else body = JSON.stringify({ ...kopf, text: g.text });
    const token = await o.token(), c = new AbortController();
    const grenze = setTimeout(() => c.abort(), 26000);
    try {
        const r = await fetch(SERVER + weg, { method: 'POST', body, signal: c.signal, headers: { 'Content-Type': typ, ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
        if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status, warte: (Number(r.headers.get('Retry-After')) || 0) * 1000 });
        const j = await r.json();
        if (!brauchbar(j)) throw new Error('Antwort unlesbar');
        return j;
    } finally { clearTimeout(grenze); }
}

/** Lässt die KI Produkte in Abteilungen einsortieren: {Name: Abteilung} */
export async function sortiere(namen, laden) {
    const token = await o.token(), c = new AbortController(), uhr_ = setTimeout(() => c.abort(), 25000);
    try {
        const r = await fetch(SERVER + '/sortiere', { method: 'POST', signal: c.signal, body: JSON.stringify({ namen, laden }), headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        if (!j?.abteilungen) throw new Error('Antwort unlesbar');
        return j.abteilungen;
    } finally { clearTimeout(uhr_); }
}

// Server lehnt dauerhaft ab: das schon Gehörte mit den Grundregeln lesen und nur anbieten
function ohneServer(g) {
    const v = verstehe(g.text, o.produkte(g.ziel));
    return { items: v.actions.filter(a => a.type !== 'remove').map(a => ({ name: a.name, qty: a.qty || null, sure: false })), remove: [] };
}

function schliesseAb(g, r) {
    gespraeche = gespraeche.filter(x => x !== g);
    const e = geordnet(g, r);
    o.beiFertig({ ziel: g.ziel, id: g.id, ...e });
    g.saetze.forEach(x => imSpeicher(s => s.delete(x.id)));
    merke();
}

const istApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent)) || matchMedia('(display-mode: standalone)').matches;

// ===== RESERVE: ERKENNUNG DES BROWSERS =====
function wechsleZuBrowser() {
    schnitt?.beende();
    raeumeAuf();
    an = false;
    starteBrowser();
}
function starteBrowser() {
    const E = Erkennung();
    if (!E) { an = false; melde(); o.hinweis('Dieser Browser kann keine Sprache aufnehmen. Du kannst hier tippen oder das Mikrofon auf der Tastatur nutzen.'); return; }
    an = true; startet = false; motor = 'browser';
    let kurz = 0;
    const runde = () => {
        if (!an || motor !== 'browser') return;
        const e = new E();
        erkenner = e;
        const begonnen = Date.now();
        e.lang = 'de-DE'; e.continuous = true; e.interimResults = true;
        e.onresult = ev => {
            letzterLaut = Date.now();
            let vorlaeufig = '';
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
                const t = ev.results[i][0].transcript;
                if (ev.results[i].isFinal) {
                    if (!jetzt) continue;
                    jetzt.letzter = t.trim();
                    jetzt.text = (jetzt.text + ' ' + t.trim()).trim();
                    const v = verstehe(jetzt.text, o.produkte(jetzt.ziel));
                    jetzt.entwurf = { items: v.actions.filter(a => a.type !== 'remove').map(a => ({ name: a.name, qty: a.qty, sure: v.einfach })), remove: v.actions.filter(a => a.type === 'remove').map(a => ({ id: a.id, name: a.name })) };
                    merke(); zeigeEntwurf(jetzt);
                } else vorlaeufig += t;
            }
            if (vorlaeufig) o.beiText(vorlaeufig.trim());
        };
        e.onerror = ev => {
            if (['not-allowed', 'service-not-allowed'].includes(ev.error)) { stoppe(); o.hinweis('Die Spracherkennung ist gerade nicht verfügbar. Bitte tippen.'); }
        };
        // Der Browser beendet sich von selbst: sofort neu starten
        e.onend = () => {
            if (erkenner !== e) return;
            if (Date.now() - letzterLaut > STILLE_AUS_MS) { stoppe('still'); return; }
            kurz = Date.now() - begonnen < 1000 ? kurz + 1 : 0;
            if (kurz > 5) { stoppe(); o.hinweis('Die Spracherkennung ist gerade nicht erreichbar. Bitte tippen.'); return; }
            setTimeout(runde, 150 + kurz * 400);
        };
        try { e.start(); } catch (x) { setTimeout(runde, 500); }
    };
    letzterLaut = Date.now();
    runde();
    melde();
}
