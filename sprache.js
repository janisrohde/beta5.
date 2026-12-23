// Durchgehende Spracheingabe. Das Mikrofon bleibt offen, bis man „Fertig“ tippt.
// Jede Sprechpause ergibt einen Abschnitt. Abschnitte warten in einer Schlange und werden
// zusammengelegt, wenn der Server beschäftigt ist: Man kann immer weiterreden.
import { verstehe, istErfunden } from './verstehen.js?v=3.0.0';

export const SERVER = 'https://einkaufsliste-sprache.janis-rohde.workers.dev';
const RATE = 16000;
const PAUSE_MS = 750;          // so lange still = Satz zu Ende
const MAX_SATZ_S = 12;
const MAX_SENDEN_S = 15;       // kleine Pakete: der Gratis-Server hat wenig Rechenzeit
const MAX_WARTEND_S = 240;
const STILLE_AUS_MS = 60000;   // eine Minute nichts gehört: Mikrofon aus

let o = null;                  // Anbindung an die App
let an = false, startet = false, motor = 'ton';
let strom = null, ctx = null, knoten = null, quelle = null;
let schlange = [];             // {id, ton: Int16Array, ziel: Listen-ID, at}
let lauf = 0, letzterBlock = 0, wache = null;
let sendet = false, naechster = 0, fehlversuche = 0, uhr = null, abstand = null;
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
async function ladeAblage() {
    try {
        const d = await oeffneAblage();
        if (!d) return;
        const alle = await new Promise(ok => { const r = d.transaction('saetze').objectStore('saetze').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ok([]); });
        const gut = alle.filter(x => x.ton?.length && x.ziel && Date.now() - x.at < 7 * 86400000);
        const alt = alle.filter(x => !gut.includes(x));
        alt.forEach(x => imSpeicher(s => s.delete(x.id)));
        if (alt.length) o.hinweis('Sehr alte Sprachaufnahmen konnte ich nicht mehr eintragen. Bitte prüfe die Liste.');
        const da = new Set(schlange.map(x => x.id));
        schlange = [...gut.filter(x => !da.has(x.id)).sort((a, b) => a.at - b.at), ...schlange];
        if (schlange.length) { melde(); pumpe(); }
    } catch (e) { /* ohne Ablage weiter */ }
}
export const laeuft = () => an || startet;
export const wartet = () => schlange.length + (sendet ? 1 : 0);
const melde = () => o.beiZustand({ an, startet, motor, wartend: wartet(), gestoert: fehlversuche > 0, online: navigator.onLine });

const Erkennung = () => window.SpeechRecognition || window.webkitSpeechRecognition;

export async function starte() {
    if (an || startet) return;
    const ich = ++lauf;
    startet = true; melde();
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
        pruefeServer();
    } catch (e) {
        if (ich !== lauf) return;
        startet = false; an = false;
        raeumeAuf(); melde();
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
            await ctx.audioWorklet.addModule('aufnahme-worklet.js?v=3.0.0');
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
    try { if (erkenner) { const e = erkenner; erkenner = null; e.onend = null; e.stop(); } } catch (e) { /* lief nicht */ }
    raeumeAuf();
    melde();
    if (grund === 'still') o.hinweis('Mikrofon aus, weil es still war. Zum Weiterreden antippen.');
    if (grund === 'versteckt') o.hinweis('Mikrofon aus, weil die App zu war. Zum Weiterreden antippen.');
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

const laengen = () => schlange.reduce((n, x) => n + x.ton.length, 0);
function abschnitt(ton) {
    const x = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, ton, ziel: o.ziel(), at: Date.now() };
    if (!x.ziel) return;
    schlange.push(x);
    imSpeicher(s => s.put(x));
    if (laengen() > RATE * MAX_WARTEND_S) {
        while (laengen() > RATE * MAX_WARTEND_S) { const weg = schlange.shift(); imSpeicher(s => s.delete(weg.id)); }
        o.hinweis('Es warten schon sehr viele Sätze. Die ältesten konnte ich nicht behalten, bitte prüfe die Liste.');
    }
    melde();
    pumpe();
}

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

// Der alte Server verträgt nur wenige Anfragen pro Minute: dann größere Pakete schnüren
async function pruefeServer() {
    if (abstand !== null) return;
    try {
        const r = await fetch(SERVER + '/health');
        abstand = (await r.json()).version >= 3 ? 700 : 4500;
    } catch (e) { /* nächstes Mal */ }
}

function pumpe() {
    clearTimeout(uhr);
    if (sendet || !schlange.length) return;
    if (!navigator.onLine) { melde(); return; }
    const warte = naechster - Date.now();
    if (warte > 0) { uhr = setTimeout(pumpe, warte + 20); return; }
    sende();
}

async function sende() {
    sendet = true;
    // Nur Sätze für dieselbe Liste zusammenlegen; nach Fehlern kleinere Pakete schicken
    const hoechstens = RATE * Math.max(4, MAX_SENDEN_S / 2 ** fehlversuche);
    const teile = [];
    let n = 0;
    while (schlange.length && (!teile.length || (schlange[0].ziel === teile[0].ziel && n + schlange[0].ton.length < hoechstens))) { n += schlange[0].ton.length; teile.push(schlange.shift()); }
    const ziel = teile[0].ziel;
    melde();
    let ergebnis = null, warte = 0, kaputt = false;
    try {
        if (abstand === null) await pruefeServer();
        const neu = abstand === null || abstand < 4000;
        const produkte = o.produkte(ziel).slice(0, 200).map(p => ({ id: p.id, name: p.name, qty: p.qty || null })), ton = alsWav(teile.map(x => x.ton));
        let f;
        if (neu) {
            const k = new TextEncoder().encode(JSON.stringify({ products: produkte, knownNames: o.bekannt(ziel).slice(0, 80) }));
            f = new Blob([new Uint32Array([k.length]), k, ton], { type: 'application/octet-stream' });
        } else {
            f = new FormData();
            f.append('audio', ton, 'befehl.wav');
            f.append('products', JSON.stringify(produkte));
            f.append('knownNames', JSON.stringify(o.bekannt(ziel)));
        }
        const token = await o.token();
        const c = new AbortController();
        const grenze = setTimeout(() => c.abort(), 30000 + (n / RATE) * 1500);
        try {
            const r = await fetch(SERVER + (neu ? '/ton' : '/voice'), { method: 'POST', body: f, signal: c.signal, headers: token ? { Authorization: 'Bearer ' + token } : {} });
            if (r.ok) ergebnis = await r.json();
            else {
                warte = (Number(r.headers.get('Retry-After')) || 0) * 1000;
                // Diese Aufnahme nimmt der Server nie an: nicht ewig wiederholen
                if ([400, 413].includes(r.status) || (r.status === 500 && (teile[0].mal = (teile[0].mal || 0) + 1) >= 4)) kaputt = true;
                throw new Error('HTTP ' + r.status);
            }
        } finally { clearTimeout(grenze); }
        if (!Array.isArray(ergebnis?.actions)) throw new Error('Antwort unlesbar');
        fehlversuche = 0;
        naechster = Date.now() + (abstand ?? 1500);
    } catch (e) {
        // Nichts geht verloren: zurück an den Anfang der Schlange
        if (kaputt) { teile.forEach(x => imSpeicher(s => s.delete(x.id))); o.hinweis('Einen Satz konnte ich nicht verstehen. Bitte sag ihn noch einmal.'); }
        else schlange.unshift(...teile);
        fehlversuche++;
        naechster = Date.now() + Math.min(60000, Math.max(warte, 2000 * 2 ** Math.min(fehlversuche - 1, 4)));
        o.protokoll('Sprache', e);
        // Server länger weg: ab jetzt mit der Erkennung des Browsers weiterhören
        // (nicht auf iPhone und iPad: dort beendet das nur die Aufnahme)
        if (an && motor === 'ton' && fehlversuche >= 3 && Erkennung() && navigator.onLine && !istApple()) wechsleZuBrowser();
    }
    sendet = false;
    if (ergebnis) { uebernimm(ergebnis, ziel); teile.forEach(x => imSpeicher(s => s.delete(x.id))); }
    melde();
    pumpe();
}

const istApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent)) || matchMedia('(display-mode: standalone)').matches;

function uebernimm(r, ziel) {
    const text = String(r.transcript_clean || r.transcript || '').slice(0, 400);
    if (istErfunden(text) && !r.actions.length) return;
    const gut = r.actions.filter(a => a && ['add', 'remove', 'update_qty'].includes(a.type) && typeof a.name === 'string' && a.name.trim()).slice(0, 25);
    const fragen = (Array.isArray(r.ask) ? r.ask : []).filter(a => a?.type === 'add' && typeof a.name === 'string' && a.name.trim()).slice(0, 5);
    o.beiErgebnis({ ziel, text, aktionen: gut, fragen, unsicher: typeof r.confidence === 'number' && r.confidence < 0.6 });
}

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
                    const v = verstehe(t, o.produkte(o.ziel()));
                    o.beiErgebnis({ ziel: o.ziel(), text: t.trim(), aktionen: v.actions, unsicher: !v.einfach && v.actions.length > 0 });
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
