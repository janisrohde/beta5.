// Oberfläche: Übersicht, Liste, Einkauf im Laden, Sprache, Fenster.
import * as D from './daten.js?v=3.2.0';
import * as S from './sprache.js?v=3.2.0';
import { LAEDEN, STANDARD_WEG, abteilungVon, gruppeIn, auswahlIn, istDrogerie, ladenAusName, genauBekannt, merkSchluessel, abteilungName, wegFuer, lerneWeg, erkenneAbteilung, speicherKategorie, falten } from './abteilungen.js?v=3.2.0';
import { leseEingabe, findeAufListe } from './verstehen.js?v=3.2.0';
import { photoKey } from './photo-key.js?v=3.2.0';

const $ = id => document.getElementById(id);
const el = (tag, klasse, text) => { const e = document.createElement(tag); if (klasse) e.className = klasse; if (text !== undefined) e.textContent = text; return e; };
const bild = name => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + name); s.append(u); return s; };
const zahlwort = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
const vorZeit = t => { const m = Math.round((Date.now() - t) / 60000); if (m < 1) return 'gerade eben'; if (m < 60) return `vor ${m} Min.`; const h = Math.round(m / 60); if (h < 24) return `vor ${h} Std.`; const d = Math.round(h / 24); return d === 1 ? 'gestern' : `vor ${d} Tagen`; };

const sitzung = D.ladeSitzung();
if (!sitzung) { location.replace('auth.html'); } else { los(); }

function los() {
    let listId = null;
    let listenBestaetigt = false, listeBestaetigt = false;
    let letzterLaden = D.Speicher.lies('letzter_laden');
    let einkauf = null;            // {listId, laden, start, besucht: []}
    let frisch = new Set();        // gerade gesprochene Produkte (farbig)
    const gehtGerade = new Map();  // Zeilen in der Abhak-Bewegung

    // ===== MELDUNG MIT RÜCKGÄNGIG =====
    let meldeUhr = null;
    function meldung(text, rueck = null, dauer = 6000, knopf = 'Rückgängig') {
        const m = $('meldung');
        clearTimeout(meldeUhr);
        m.querySelector('span').textContent = text;
        const b = m.querySelector('button');
        b.hidden = !rueck; b.textContent = knopf;
        b.onclick = () => { m.hidden = true; rueck?.(); };
        // Nie über der Eingabeleiste oder dem Sprachfeld
        const unten = !$('liste').hidden ? (!$('sprechen').hidden ? $('sprechen') : $('leiste')).offsetHeight : 90;
        m.style.setProperty('--meldung-unten', Math.max(80, unten + 10) + 'px');
        ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(m);   // über offenen Fenstern zeigen
        m.hidden = false;
        meldeUhr = setTimeout(() => { m.hidden = true; }, dauer);
    }
    D.setzeAblehnung(() => meldung('Das wurde nicht gespeichert. Bitte melde dich einmal neu an.', () => { D.abmelden(); location.href = 'auth.html'; }, 12000, 'Anmelden'));

    // ===== FENSTER =====
    function fenster(titel, bauen) {
        const d = el('dialog');
        const h = el('h2', '', titel);
        h.id = 'f' + Date.now();
        d.setAttribute('aria-labelledby', h.id);
        h.tabIndex = -1; h.autofocus = true;   // sonst springt auf dem Handy sofort die Tastatur auf
        d.append(h);
        const zu = wert => { if (d.open) d.close(wert); };
        bauen(d, zu);
        d.addEventListener('click', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) zu(); } });
        d.addEventListener('close', () => { if (d.contains($('meldung'))) document.body.append($('meldung')); d.remove(); });
        document.body.append(d);
        d.showModal();
        return d;
    }
    const knopf = (text, klasse, tun) => { const b = el('button', 'knopf ' + klasse, text); b.type = 'button'; b.onclick = tun; return b; };
    function auswahl(titel, eintraege) {
        fenster(titel, (d, zu) => {
            const p = el('div', 'punkte');
            for (const [text, tun, klasse] of eintraege) { const b = el('button', klasse || '', text); b.type = 'button'; b.onclick = () => { zu(); tun(); }; p.append(b); }
            d.append(p, knopf('Schließen', 'breit', () => zu()));
        });
    }
    function frage(titel, text, ja, { rot = false } = {}) {
        return new Promise(antwort => {
            let ok = false;
            fenster(titel, (d, zu) => {
                d.append(el('p', '', text));
                const p = el('div', 'paar');
                p.append(knopf('Abbrechen', '', () => zu()), knopf(ja, rot ? 'rot' : 'haupt', () => { ok = true; zu(); }));
                d.append(p);
            }).addEventListener('close', () => antwort(ok));
        });
    }
    function frageText(titel, feld, wert, ja, tun) {
        fenster(titel, (d, zu) => {
            const f = el('form'), l = el('label', '', feld), i = el('input');
            i.type = 'text'; i.value = wert; i.maxLength = 100; i.autocomplete = 'off'; i.enterKeyHint = 'done';
            l.append(i);
            const p = el('div', 'paar'), k = el('button', 'knopf haupt', ja);
            p.append(knopf('Abbrechen', '', () => zu()), k);
            f.append(l, p);
            f.onsubmit = e => { e.preventDefault(); const v = i.value.trim(); if (!v) { i.focus(); return; } zu(); tun(v); };
            d.append(f);
            // Sofort beim Antippen, sonst öffnet das iPhone die Tastatur nicht
            queueMicrotask(() => { i.focus(); i.select(); });
        });
    }

    // ===== WECHSEL ZWISCHEN ÜBERSICHT UND LISTE =====
    let gezeigt = false;
    function zeigeWeg() {
        const m = /^#liste=([\w%-]+)/.exec(location.hash);
        const id = m ? decodeURIComponent(m[1]) : null;
        if (id === listId && gezeigt) return;
        gezeigt = true;
        S.stoppe();
        fasst = null; clearTimeout(fasstUhr); zeigeSprechen(false);
        $('erledigt').open = false;
        frisch.clear();
        document.querySelectorAll('dialog[open]').forEach(d => d.close());
        if (id) {
            listId = id; listeBestaetigt = false;
            try { localStorage.setItem('activeListId', id); } catch (e) { /* egal */ }
            $('start').hidden = true; $('liste').hidden = false;
            $('gruppen').replaceChildren(); $('inhalt').scrollTop = 0; $('text').value = ''; eingabeGeaendert();
            ladeEinkauf();
            D.oeffneListe(id, s => { listeBestaetigt = s.bestaetigt; netz('liste', s.offline); zeichneListe(); });
        } else {
            listId = null; einkauf = null;
            D.schliesseListe();
            document.body.classList.remove('einkauf'); $('liste').classList.remove('einkauf');
            wachBleiben(false);
            $('liste').hidden = true; $('start').hidden = false;
            zeichneListen();
        }
    }
    function oeffne(id) { history.pushState({ vonStart: true }, '', '#liste=' + encodeURIComponent(id)); zeigeWeg(); }
    function zurueck() { if (history.state?.vonStart) history.back(); else { history.replaceState(null, '', location.pathname + location.search); zeigeWeg(); } }
    window.addEventListener('popstate', zeigeWeg);
    window.addEventListener('hashchange', zeigeWeg);

    // Hinweis erst nach 3 Sekunden, sonst blitzt er bei jedem Öffnen auf
    const netzUhr = {};
    function netz(wo, offline) {
        const p = document.querySelector(`#${wo} .netz`);
        if (!offline) { clearTimeout(netzUhr[wo]); netzUhr[wo] = null; p.hidden = true; return; }
        netzUhr[wo] ||= setTimeout(() => { p.textContent = navigator.onLine ? 'Verbindung wird gesucht. Du kannst normal weitermachen.' : 'Kein Internet. Du kannst normal weitermachen, alles wird später abgeglichen.'; p.hidden = false; }, 3000);
    }

    // ===== ÜBERSICHT =====
    function zeichneListen() {
        const box = $('listen'), da = D.aktiveListen();
        if (!da.length) {
            box.replaceChildren(...(listenBestaetigt ? [el('p', 'leer', 'Noch keine Liste. Tippe unten auf „Neue Liste“.')] : [el('div', 'platz'), el('div', 'platz'), el('div', 'platz')]));
            return;
        }
        abgleich(box, da, l => l.id, l => {
            const b = el('button', 'karte'); b.type = 'button';
            b.append(el('b'), el('span'), bild('vor'));
            b.onclick = () => oeffne(l.id);
            return b;
        }, (b, l) => {
            b.children[0].textContent = l.name || 'Einkaufsliste';
            b.children[1].textContent = typeof l.productCount === 'number' ? (l.productCount > 0 ? `${l.productCount} offen` : 'leer') : '';
        });
    }
    // Vorhandene Elemente weiterverwenden: nichts flackert, der Fokus bleibt
    function abgleich(box, daten, schluessel, baue, fuelle) {
        const alt = new Map([...box.children].filter(c => c.dataset.k).map(c => [c.dataset.k, c]));
        [...box.children].forEach(c => { if (!c.dataset.k) c.remove(); });
        daten.forEach((x, i) => {
            const k = schluessel(x);
            let e = alt.get(k);
            if (e) alt.delete(k); else { e = baue(x); e.dataset.k = k; }
            fuelle(e, x);
            if (box.children[i] !== e) box.insertBefore(e, box.children[i] || null);
        });
        alt.forEach(e => e.remove());
    }

    // ===== LISTE ZEICHNEN =====
    const ordnung = () => ({ eigene: D.eigeneAbteilungen, gemerkt: D.gemerkteAbteilungen(), ki: D.kiAbteilungen() });
    const abteilung = p => abteilungVon(p, ordnung());
    // Beim Einkauf der gewählte Laden, sonst der Name der Liste („dm“). Eine normale Liste wird nie zur Drogerie.
    const aktuellerLaden = () => einkauf?.laden || ladenAusName(D.listen.find(x => x.id === listId)?.name || '') || (istDrogerie(letzterLaden) ? null : letzterLaden);
    const gruppe = p => gruppeIn(aktuellerLaden(), abteilung(p), p.name);

    // Was die Wortliste nicht sicher kennt, sortiert die KI ein. Das Ergebnis merkt sich die ganze Familie.
    let sortUhr = null, sortLaeuft = false, sortWarte = 0;
    const gefragt = new Set();
    function sortiereMitKI() {
        clearTimeout(sortUhr);
        if (!listId || sortLaeuft || !listeBestaetigt || !navigator.onLine) return;
        const { gemerkt, ki } = ordnung();
        const namen = [...new Set(D.offene().filter(p => p.catBy !== 'hand' && !D.eigeneAbteilungen.some(c => c.id === p.category)).map(p => p.name.trim()))]
            .filter(n => { const k = merkSchluessel(n); return n.length < 81 && !genauBekannt(n) && !gemerkt[k] && !ki[k] && !gefragt.has(k); }).slice(0, 40);
        if (!namen.length) return;
        const id = listId;
        sortUhr = setTimeout(async () => {
            sortLaeuft = true;
            try {
                const r = await S.sortiere(namen, aktuellerLaden());
                namen.forEach(n => gefragt.add(merkSchluessel(n)));
                D.merkeKI(id, Object.fromEntries(Object.entries(r).map(([n, a]) => [merkSchluessel(n), a])));
                sortWarte = 0;
            } catch (e) { sortWarte = Math.min(600000, (sortWarte || 15000) * 2); setTimeout(zeichneListe, sortWarte); }
            sortLaeuft = false;
            if (!sortWarte) zeichneListe();
        }, sortWarte || 600);
    }
    const weg = laden => wegFuer(laden, { gelernt: laden ? D.gelernterWeg(laden) : null, eigene: D.eigeneAbteilungen });

    let geplant = 0, fehltSeit = 0;
    function zeichneListe() {
        if (geplant) return;
        geplant = requestAnimationFrame(() => { geplant = 0; if (listId) zeichneJetzt(); });
        // Im Hintergrund laufen keine Bilder, der Stand soll trotzdem stimmen
        if (document.hidden) { cancelAnimationFrame(geplant); geplant = 0; if (listId) zeichneJetzt(); }
    }
    function zeichneJetzt() {
        const l = D.listen.find(x => x.id === listId);
        if (l || !listenBestaetigt) fehltSeit = 0; else fehltSeit ||= Date.now();
        if (!l && fehltSeit && Date.now() - fehltSeit < 5000) setTimeout(zeichneListe, 5200);
        if (listenBestaetigt && listeBestaetigt && (l?.deletedAt || (fehltSeit && Date.now() - fehltSeit > 5000))) { meldung('Diese Liste gibt es nicht mehr. Du findest sie im Papierkorb.', null, 5000); history.replaceState(null, '', location.pathname); zeigeWeg(); return; }
        $('listeTitel').textContent = einkauf ? ladenName(einkauf.laden) : l?.name || 'Einkaufsliste';
        $('listeMehr').hidden = !!einkauf;
        document.title = (l?.name || 'Liste') + ' – Einkaufsliste';
        const offen = D.offene();
        const o = ordnung();
        const gruppen = new Map();
        const laden = aktuellerLaden();
        offen.forEach(p => { const a = gruppeIn(laden, abteilungVon(p, o), p.name); if (!gruppen.has(a)) gruppen.set(a, []); gruppen.get(a).push(p); });
        const reihenfolge = weg(laden);
        const rang = id => { const i = reihenfolge.indexOf(id); return i < 0 ? 999 : i; };
        const folge = [...gruppen.keys()].sort((a, b) => rang(a) - rang(b));

        abgleich($('gruppen'), folge, a => a, () => {
            const s = el('section', 'gruppe');
            s.append(el('h2'), el('div', 'block'));
            return s;
        }, (s, a) => {
            const name = abteilungName(a, D.eigeneAbteilungen);
            if (s.firstChild.textContent !== name) s.firstChild.textContent = name;
            abgleich(s.lastChild, gruppen.get(a), p => p.id, baueZeile, fuelleZeile);
        });

        // Unten nur das Neueste, zugeklappt. Alles andere steht im Menü unter „Zuletzt gelöscht“
        const erledigt = einkauf ? D.erledigte(einkauf.start).filter(p => p.deletedReason !== 'entfernt') : D.erledigte(Date.now() - 3 * 3600000).filter(p => p.deletedReason !== 'entfernt');
        $('erledigt').hidden = !erledigt.length;
        $('erledigtText').textContent = `${einkauf ? 'Im Wagen' : 'Abgehakt'} (${erledigt.length})`;
        abgleich($('erledigtListe'), erledigt.slice(0, einkauf ? 100 : 5), p => p.id, p => {
            const z = el('div', 'zeile ab'), b = el('button', 'haken'), k = el('span', 'kreis');
            b.type = 'button'; k.append(bild('haken')); b.append(k, el('span', 'name')); z.append(b);
            b.onclick = () => { D.holeZurueck(listId, [p.id]); meldung(`„${p.name}“ steht wieder auf der Liste`, null, 2500); };
            return z;
        }, (z, p) => { const n = z.querySelector('.name'); n.textContent = p.name + (p.qty ? `, ${p.qty}` : ''); z.firstChild.setAttribute('aria-label', `${p.name} zurück auf die Liste`); });

        $('erledigtMehr').hidden = !!einkauf;

        sortiereMitKI();
        const leer = $('leer');
        leer.hidden = offen.length > 0 || (!listeBestaetigt && !D.produkte.length);
        leer.textContent = einkauf && erledigt.length ? 'Alles im Wagen.' : 'Hier fehlt noch nichts. Tippe aufs Mikrofon und sag, was du brauchst.';
        if (!offen.length && !listeBestaetigt && !D.produkte.length) $('gruppen').replaceChildren(el('div', 'platz'));

        const gesamt = offen.length + (einkauf ? erledigt.length : 0);
        $('stand').textContent = einkauf ? `${erledigt.length} von ${gesamt} im Wagen` : offen.length ? `${offen.length} offen` : '';
        $('liste').classList.toggle('einkauf', !!einkauf);
        let balken = document.querySelector('.balken');
        if (einkauf) {
            if (!balken) { balken = el('div', 'balken'); balken.setAttribute('aria-hidden', 'true'); balken.append(el('i')); $('liste').querySelector('.kopf').after(balken); }
            balken.firstChild.style.transform = `scaleX(${gesamt ? erledigt.length / gesamt : 0})`;
        } else balken?.remove();
        $('losgehen').hidden = einkauf ? offen.length > 0 : offen.length < 2;
        $('beenden').hidden = !einkauf;
        $('losText').textContent = einkauf ? 'Fertig, Einkauf beenden' : 'Einkauf starten';
        // Während des Einkaufs steht der Knopf unter der Liste
        const inhalt = $('inhalt');
        if (einkauf ? inhalt.lastElementChild !== $('losgehen') : inhalt.firstElementChild !== $('losgehen')) einkauf ? inhalt.append($('losgehen')) : inhalt.prepend($('losgehen'));
        zeichneNeu();
    }

    function baueZeile(p) {
        const z = el('div', 'zeile'), h = el('button', 'haken'), k = el('span', 'kreis'), f = el('button', 'foto'), a = el('button', 'aendern');
        h.type = f.type = a.type = 'button';
        k.append(bild('haken'));
        h.append(k, el('span', 'name'), el('span', 'menge'));
        a.append(bild('stift'));
        f.hidden = true;
        z.append(h, f, a);
        const jetzt = () => D.produkte.find(x => x.id === p.id) || p;
        h.onclick = () => hakeAb(z, jetzt());
        a.onclick = () => bearbeite(jetzt());
        f.onclick = () => bearbeite(jetzt());
        return z;
    }
    function fuelleZeile(z, p) {
        const [h, f, a] = z.children;
        z.classList.toggle('neu', frisch.has(p.id));
        const sig = `${p.name}|${p.qty || ''}`;
        if (z.dataset.sig !== sig) {
            z.dataset.sig = sig;
            h.children[1].textContent = p.name; h.children[2].textContent = p.qty || '';
            h.setAttribute('aria-label', `${p.name}${p.qty ? ', ' + p.qty : ''} abhaken`);
            a.setAttribute('aria-label', `${p.name} bearbeiten`);
            f.setAttribute('aria-label', `Foto von ${p.name}`);
        }
        const marke = p.hasImage || p.imageUrl ? `${p.photoKey || ''}|${p.photoListId || ''}|${p.imageUrl ? 1 : 0}` : '';
        if (marke && f.dataset.fuer !== marke) {
            f.dataset.fuer = marke;
            D.ladeBild(listId, p).then(src => { if (!src) { f.dataset.fuer = ''; return; } const i = el('img'); i.alt = ''; i.src = src; f.replaceChildren(i); f.hidden = false; });
        } else if (!marke && !f.hidden) { f.hidden = true; f.dataset.fuer = ''; }
    }

    // ===== ABHAKEN =====
    let stapel = [], stapelUhr = null;
    function hakeAb(z, p) {
        if (gehtGerade.has(p.id)) return;
        const id = listId;
        gehtGerade.set(p.id, 1);
        if (einkauf) { const a = gruppe(p); if (!einkauf.besucht.includes(a)) einkauf.besucht.push(a); sichereEinkauf(); }
        navigator.vibrate?.(12);
        // Kurz den Haken zeigen, dann speichern. Verlässt man die App vorher, wird sofort gespeichert.
        z.classList.add('geht');
        const speichern = () => {
            if (!gehtGerade.delete(p.id)) return;
            if (z.contains(document.activeElement)) { const alle = [...document.querySelectorAll('#gruppen .haken')], i = alle.indexOf(z.firstChild); (alle[i + 1] || alle[i - 1] || $('text')).focus({ preventScroll: true }); }
            D.entferne(id, [p.id], 'abgehakt');
            // Rückgängig gilt immer nur für eine Liste
            if (stapel.liste !== id) { stapel = []; stapel.liste = id; }
            stapel.push(p);
            clearTimeout(stapelUhr);
            const paket = stapel;
            stapelUhr = setTimeout(() => { stapel = []; }, 6000);
            meldung(paket.length === 1 ? `„${p.name}“ abgehakt` : `${paket.length} Produkte abgehakt`, () => { stapel = []; D.holeZurueck(id, paket.map(x => x.id)); });
        };
        offeneHaken.add(speichern);
        setTimeout(() => { offeneHaken.delete(speichern); speichern(); }, 280);
    }
    const offeneHaken = new Set();
    const sofortSichern = () => { offeneHaken.forEach(f => f()); offeneHaken.clear(); };
    window.addEventListener('pagehide', sofortSichern);
    document.addEventListener('visibilitychange', () => { if (document.hidden) sofortSichern(); });

    // ===== HINZUFÜGEN =====
    function fuegeHinzu({ name, qty }, quelle = 'hand', ziel = listId) {
        const da = findeAufListe(name, D.offene(ziel));
        if (da && !da.ungenau) {
            if (qty && qty !== da.qty) { D.aendereProdukt(ziel, da.id, { qty }); return { art: 'menge', id: da.id, name: da.name, qty, vorher: da.qty || null }; }
            return { art: 'schonda', id: da.id, name: da.name };
        }
        const id = D.neuesProdukt(ziel, { name, menge: qty, kategorie: speicherKategorie(erkenneAbteilung(name).id, name), quelle });
        return { art: 'neu', id, name, qty };
    }
    $('eingabe').onsubmit = e => {
        e.preventDefault();
        const dinge = leseEingabe($('text').value);
        if (!dinge.length) return;
        const r = dinge.map(d => fuegeHinzu(d));
        $('text').value = ''; eingabeGeaendert(); $('text').focus();
        const doppelt = r.filter(x => x.art === 'schonda');
        if (doppelt.length) meldung(`„${doppelt[0].name}“ steht schon auf der Liste`, null, 2500);
        zeigeProdukt(r[r.length - 1]?.id);
    };
    function zeigeProdukt(id) {
        if (!id) return;
        setTimeout(() => document.querySelector(`#gruppen [data-k="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 120);
    }

    // Vorschläge aus dem, was die Familie hier schon gekauft hat
    function eingabeGeaendert() {
        const t = $('text').value;
        const voll = !!t.trim();
        $('plus').hidden = !voll; $('mikro').hidden = voll;
        const box = $('vorschlaege');
        if (document.activeElement !== $('text') || !listId) { box.hidden = true; return; }
        const teil = falten(t.split(/[,;]/).pop()).trim();
        const offen = new Set(D.offene().map(p => falten(p.name).trim()));
        const zaehl = new Map();
        for (const p of D.produkte) {
            const k = falten(p.name).trim();
            if (!k || offen.has(k) || (teil && k === teil)) continue;
            const x = zaehl.get(k) || { name: p.name, n: 0, zuletzt: 0 };
            x.n++; x.zuletzt = Math.max(x.zuletzt, D.ms(p.addedAt)); zaehl.set(k, x);
        }
        let v = [...zaehl.entries()];
        v = teil ? v.filter(([k]) => k.startsWith(teil) || k.split(' ').some(w => w.startsWith(teil))) : v.filter(([, x]) => x.n > 1);
        v = v.map(([, x]) => x).sort((a, b) => b.n - a.n || b.zuletzt - a.zuletzt).slice(0, 8);
        box.hidden = !v.length;
        box.replaceChildren(...v.map(x => {
            const b = el('button', 'marke', x.name); b.type = 'button';
            b.onpointerdown = e => e.preventDefault();   // Tastatur bleibt offen
            b.onclick = () => { fuegeHinzu({ name: x.name, qty: null }); const teile = $('text').value.split(/([,;])/); teile.pop(); $('text').value = teile.join('') + (teile.length ? ' ' : ''); eingabeGeaendert(); };
            return b;
        }));
    }
    $('text').addEventListener('input', eingabeGeaendert);
    $('text').addEventListener('focus', eingabeGeaendert);
    $('text').addEventListener('blur', () => setTimeout(eingabeGeaendert, 150));

    // ===== PRODUKT BEARBEITEN =====
    function bearbeite(p) {
        const id = listId;
        let entfernt = false;
        fenster(p.name || 'Produkt', (d, zu) => {
            let neu = { name: p.name, qty: p.qty || '', kat: null };
            const f = el('form');
            const l = el('label', '', 'Name'), n = el('input');
            n.type = 'text'; n.value = p.name ?? ''; n.maxLength = 120; n.autocomplete = 'off'; l.append(n);

            const m = el('div', 'mengenwahl'), minus = el('button'), plus = el('button'), q = el('input');
            minus.type = plus.type = 'button'; minus.setAttribute('aria-label', 'Weniger'); plus.setAttribute('aria-label', 'Mehr');
            minus.textContent = '−'; plus.append(bild('plus')); q.type = 'text'; q.value = neu.qty; q.placeholder = '1'; q.maxLength = 20; q.setAttribute('aria-label', 'Menge'); q.autocomplete = 'off';
            const dreh = r => {
                const x = /^(\d+(?:[.,]\d+)?)\s*(.*)$/.exec(q.value.trim() || '1');
                if (!x) return;
                const e = x[2], schritt = /^(g|ml)$/.test(e) ? 100 : 1;
                const z = Math.max(schritt, Math.round((parseFloat(x[1].replace(',', '.')) + r * schritt) * 100) / 100);
                q.value = z === 1 && !e ? '' : String(z).replace('.', ',') + (e ? ' ' + e : '');
            };
            minus.onclick = () => dreh(-1); plus.onclick = () => dreh(1);
            m.append(minus, q, plus);

            const w = el('div', 'wahl');
            const jetzt = istDrogerie(aktuellerLaden()) ? abteilung(p) : gruppe(p);
            let alleZeigen = false;
            const male = () => w.replaceChildren(...(alleZeigen ? [] : [(() => { const b = el('button', '', abteilungName(neu.kat || jetzt, D.eigeneAbteilungen)); b.type = 'button'; b.setAttribute('aria-pressed', 'true'); b.onclick = () => { alleZeigen = true; male(); }; return b; })(), (() => { const b = el('button', '', 'Ändern'); b.type = 'button'; b.onclick = () => { alleZeigen = true; male(); w.firstChild?.focus(); }; return b; })()]), ...(!alleZeigen ? [] : [...auswahlIn(aktuellerLaden()), ...D.eigeneAbteilungen].map(a => {
                const b = el('button', '', a.name); b.type = 'button';
                b.setAttribute('aria-pressed', String((neu.kat || jetzt) === a.id));
                b.onclick = () => { neu.kat = a.id; alleZeigen = false; male(); };
                return b;
            })), ...(!alleZeigen ? [] : [(() => { const b = el('button', '', '+ Eigene'); b.type = 'button'; b.onclick = () => frageText('Eigene Abteilung', 'Name der Abteilung', '', 'Anlegen', v => { neu.kat = D.neueAbteilung(listId, v); alleZeigen = false; male(); }); return b; })()]));
            male();

            const fotoBox = el('div');
            const zeigeFoto = src => { if (src) { const i = el('img', 'grossbild'); i.src = src; i.alt = `Foto von ${p.name}`; fotoBox.replaceChildren(i); } };
            if (p.hasImage || p.imageUrl) D.ladeBild(listId, p).then(zeigeFoto);

            const punkte = el('div', 'punkte');
            const foto = el('button', '', p.hasImage || p.imageUrl ? 'Anderes Foto' : 'Foto hinzufügen'); foto.type = 'button';
            foto.onclick = async () => { const src = await waehleFoto(); if (src) { D.setzeBild(id, { ...p, name: n.value.trim() || p.name }, src); zeigeFoto(src); foto.textContent = 'Anderes Foto'; } };
            const weg_ = el('button', 'rot', 'Von der Liste entfernen'); weg_.type = 'button';
            weg_.onclick = () => { entfernt = true; zu(); D.entferne(id, [p.id], 'entfernt'); meldung(`„${p.name}“ entfernt`, () => D.holeZurueck(id, [p.id])); };
            punkte.append(foto, weg_);

            const fertig = el('button', 'knopf haupt breit', 'Fertig');
            f.append(fotoBox, l, el('div', 'leise', 'Menge'), m, el('div', 'leise', 'Abteilung'), w, punkte, fertig);
            // Gespeichert wird immer beim Schließen, auch wenn man daneben tippt
            f.onsubmit = e => { e.preventDefault(); zu(); };
            d.addEventListener('close', () => {
                if (entfernt) return;
                const felder = {}, name = n.value.trim().replace(/\s+/g, ' '), menge = q.value.trim();
                if (name && name !== p.name) { felder.name = name; felder.photoKey = photoKey(name); }
                if (menge !== (p.qty || '')) felder.qty = menge || null;
                if (Object.keys(felder).length) D.aendereProdukt(id, p.id, felder);
                if (neu.kat && neu.kat !== jetzt) D.setzeAbteilung(id, { ...p, name: name || p.name }, speicherKategorie(neu.kat, name || p.name));
            });
            d.append(f);
        });
    }

    // ===== FOTO UND BARCODE =====
    function waehleFoto() {
        return new Promise(fertig => {
            const i = $('datei');
            i.value = '';
            i.onchange = () => {
                const f = i.files?.[0];
                if (!f) return fertig(null);
                const url = URL.createObjectURL(f), b = new Image();
                b.onload = () => {
                    const s = Math.min(1, 640 / Math.max(b.width, b.height)), c = document.createElement('canvas');
                    c.width = Math.max(1, Math.round(b.width * s)); c.height = Math.max(1, Math.round(b.height * s));
                    c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
                    URL.revokeObjectURL(url);
                    fertig(c.toDataURL('image/jpeg', 0.72));
                };
                b.onerror = () => { URL.revokeObjectURL(url); meldung('Dieses Bild lässt sich nicht öffnen. Bitte nimm ein anderes.', null, 4000); fertig(null); };
                b.src = url;
            };
            i.oncancel = () => fertig(null);
            i.click();
        });
    }
    $('kamera').onclick = () => auswahl('Hinzufügen mit der Kamera', [
        ['Barcode scannen', scanne],
        ['Produkt mit Foto', async () => {
            const src = await waehleFoto();
            if (src) frageText('Wie heißt das Produkt?', 'Name', $('text').value.trim(), 'Hinzufügen', v => { const id = D.neuesProdukt(listId, { name: v, bild: src, kategorie: speicherKategorie(erkenneAbteilung(v).id, v) }); $('text').value = ''; eingabeGeaendert(); zeigeProdukt(id); });
        }]
    ]);

    let scanEnde = null;
    async function scanne() {
        const box = $('scanner'), video = $('scanBild'), text = $('scanText');
        let aktiv = true, strom = null, leser = null;
        box.showModal(); text.textContent = 'Kamera startet …';
        scanEnde = () => { aktiv = false; strom?.getTracks().forEach(t => t.stop()); try { leser?.reset(); } catch (e) { /* egal */ } video.srcObject = null; scanEnde = null; if (box.open) box.close(); };
        const gefunden = code => { if (!aktiv) return; navigator.vibrate?.(60); scanEnde(); sucheBarcode(code); };
        const bildWunsch = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } };
        try {
            if ('BarcodeDetector' in window) {
                const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
                strom = await navigator.mediaDevices.getUserMedia(bildWunsch);
                if (!aktiv) { strom.getTracks().forEach(t => t.stop()); return; }
                video.srcObject = strom; await video.play();
                text.textContent = 'Halte den Barcode in den Rahmen';
                const suche = async () => { if (!aktiv) return; try { const c = await det.detect(video); if (c.length) return gefunden(c[0].rawValue); } catch (e) { /* nächstes Bild */ } setTimeout(suche, 120); };
                suche();
            } else {
                if (!window.ZXing) await new Promise((ja, nein) => { const s = el('script'); s.src = 'vendor/zxing.js?v=3.2.0'; s.onload = ja; s.onerror = nein; document.head.append(s); });
                if (!aktiv) return;
                leser = new window.ZXing.BrowserMultiFormatReader();
                await leser.decodeFromConstraints(bildWunsch, video, r => { if (r) gefunden(r.getText()); });
                text.textContent = 'Halte den Barcode in den Rahmen';
            }
        } catch (e) { D.Protokoll.melde('Scanner', e); text.textContent = 'Die Kamera ließ sich nicht starten. Erlaube sie unter Einstellungen → Apps → Safari → Kamera.'; }
    }
    $('scanEnde').onclick = () => scanEnde?.();
    $('scanner').addEventListener('close', () => scanEnde?.());

    async function sucheBarcode(roh) {
        const code = String(roh).replace(/\D/g, '').slice(0, 14);
        const ziel = listId;
        if (!code) return;
        meldung('Produkt wird gesucht …', null, 9000);
        const merk = D.Speicher.lies('bc_' + code);
        let p = merk && Date.now() - merk.ts < 30 * 86400000 ? merk.data : null;
        if (!p) {
            const hole = async quelle => {
                const c = new AbortController(), u = setTimeout(() => c.abort(), 6000);
                try {
                    const j = await (await fetch(`https://world.${quelle}.org/api/v2/product/${code}?fields=product_name,product_name_de,image_front_small_url,brands`, { signal: c.signal })).json();
                    if (j.status === 1 && (j.product?.product_name_de || j.product?.product_name)) return j.product;
                    throw new Error('leer');
                } finally { clearTimeout(u); }
            };
            try { p = await Promise.any(['openfoodfacts', 'openbeautyfacts', 'openproductsfacts', 'openpetfoodfacts'].map(hole)); D.Speicher.schreib('bc_' + code, { data: p, ts: Date.now() }); } catch (e) { p = null; }
        }
        if (ziel !== listId) return;
        const name = p && String(p.product_name_de || p.product_name).trim().slice(0, 100);
        if (!name) { meldung(navigator.onLine ? 'Dieses Produkt kennt die Datenbank nicht. Bitte eintippen.' : 'Ohne Internet geht der Scanner nicht. Bitte eintippen.', null, 4500); return; }
        const r = D.neuesProdukt(ziel, { name, bild: p.image_front_small_url || p.image_front_url || null, kategorie: speicherKategorie(erkenneAbteilung(name).id, name), quelle: 'barcode' });
        meldung(`„${name}“ hinzugefügt`, () => D.entferne(ziel, [r], 'entfernt'));
        zeigeProdukt(r);
    }

    // ===== SPRECHEN =====
    let entwurf = null, fasst = null, fasstUhr = null;   // fasst: dieses Gespräch wird gerade zusammengefasst
    const wellen = [...document.querySelectorAll('.wellen i')];
    S.richteEin({
        ziel: () => listId,
        produkte: ziel => D.offene(ziel),
        bekannt: ziel => [...new Set(D.alleNamen(ziel))].slice(-120),
        token: D.anmeldeToken,
        protokoll: (w, e) => D.Protokoll.melde(w, e),
        // Ein Angebot mit Knopf („Auch eintragen“) nie durch einen Hinweis verdecken
        hinweis: t => { if ($('meldung').hidden || $('meldung').querySelector('button').hidden) meldung(t, null, 7000); },
        beiPegel: p => wellen.forEach((w, i) => { w.style.transform = `scaleY(${Math.max(0.18, Math.min(1, p * [0.7, 1, 0.85, 1.1, 0.6][i] + 0.12))})`; }),
        beiText: t => { $('sprechText').textContent = `„${t}“`; },
        beiZustand: s => {
            const offen = s.an || s.startet;
            zeigeSprechen(offen || !!fasst, fasst ? '' : s.startet ? 'Mikrofon startet …'
                : !s.online ? 'Kein Internet. Ich merke mir alles und trage es später ein.'
                    : s.gestoert && s.wartend ? 'Ich höre zu. Das Verstehen dauert gerade etwas.'
                        : 'Ich höre zu');
            if (!offen) wellen.forEach(w => { w.style.transform = ''; });
        },
        beiEntwurf: e => { if (e.ziel === listId) { entwurf = e; zeichneNeu(); } },
        beiFertig: e => trageEin(e)
    });

    const alsText = x => (x.qty ? x.qty + ' ' : '') + x.name;
    // Erst hier kommt etwas auf die Liste. Unsicheres wird nur angeboten, nie von allein eingetragen.
    async function trageEin({ ziel, id, items, remove, unklar, leer }) {
        const hier = ziel === listId;
        if (fasst === id) { clearTimeout(fasstUhr); fasst = null; zeigeSprechen(false); }
        if (leer) return;
        const zurueck = [], neu = [];
        const tu = l => l.forEach(a => { const u = wende(a, ziel); if (u) { zurueck.push(u); neu.push(a.type === 'remove' ? `${a.name} weg` : alsText(a)); } });
        tu(items.map(x => ({ ...x, type: 'add' })));
        // Viele Löschungen auf einmal nur nach Rückfrage
        if (remove.length > 3 && !(await frage('Wirklich entfernen?', `${remove.map(x => x.name).join(', ')} von der Liste nehmen?`, 'Entfernen', { rot: true }))) remove = [];
        tu(remove.map(x => ({ ...x, type: 'remove' })));
        setTimeout(() => { if (!S.laeuft()) { frisch.clear(); zeichneListe(); } }, 6000);
        const wo = hier ? '' : ` in „${D.listen.find(l => l.id === ziel)?.name || 'Liste'}“`;
        const was = neu.length ? `Eingetragen${wo}: ${neu.length > 5 ? zahlwort(neu.length, 'Änderung', 'Änderungen') : neu.join(', ')}.` : items.length ? 'Steht alles schon auf der Liste.' : '';
        if (unklar.length) meldung(`${was} Nicht sicher verstanden: ${unklar.map(alsText).join(', ')}`.trim(), () => { unklar.forEach(x => wende({ ...x, type: 'add' }, ziel)); }, 15000, 'Auch eintragen');
        else if (zurueck.length) meldung(was, () => zurueck.reverse().forEach(f => f()), 8000);
        else meldung(was || 'Ich habe kein Produkt gehört.', null, 4000);
    }
    function wende(a, id = listId) {
        const hier = id === listId;
        if (a.type === 'remove') {
            const p = D.offene(id).find(x => x.id === a.id) || findeAufListe(a.name, D.offene(id));
            if (!p) return;
            if (einkauf && hier) { const abt = gruppe(p); if (!einkauf.besucht.includes(abt)) { einkauf.besucht.push(abt); sichereEinkauf(); } }
            D.entferne(id, [p.id], einkauf && hier ? 'abgehakt' : 'sprache');
            return () => D.holeZurueck(id, [p.id]);
        }
        const r = fuegeHinzu({ name: a.name.trim(), qty: a.qty || null }, 'sprache', id);
        if (r.art === 'schonda') return null;
        if (hier) { frisch.add(r.id); zeigeProdukt(r.id); }
        return r.art === 'neu' ? () => D.entferne(id, [r.id], 'entfernt') : () => D.aendereProdukt(id, r.id, { qty: r.vorher });
    }
    let zuletztGezeigt = '';
    function zeichneNeu() {
        if ($('sprechen').hidden || !entwurf) return;
        const schon = x => { const p = findeAufListe(x.name, D.offene()); return p && !p.ungenau && (!x.qty || x.qty === p.qty); };
        const v = [...entwurf.items.map(x => ({ ...x, art: schon(x) ? 'da' : '' })), ...entwurf.remove.map(x => ({ ...x, art: 'minus' })), ...entwurf.unklar.map(x => ({ ...x, art: 'frage' }))];
        if (entwurf.text) $('sprechText').textContent = `„${entwurf.text}“`;
        const sig = JSON.stringify(v);
        if (sig === zuletztGezeigt) return;
        zuletztGezeigt = sig;
        $('sprechNeu').replaceChildren(...v.map(x => {
            const text = x.art === 'minus' ? `${x.name} entfernen` : x.art === 'da' ? `${x.name} steht schon da` : alsText(x) + (x.art === 'frage' ? '?' : '');
            const b = el('button', 'marke ' + x.art, text);
            b.type = 'button';
            b.append(bild(x.art === 'frage' ? 'plus' : 'kreuz'));
            b.setAttribute('aria-label', x.art === 'frage' ? `${alsText(x)} übernehmen` : `${text}, weglassen`);
            b.onclick = () => (x.art === 'frage' ? S.bestaetige(x) : S.lassWeg(x.name));
            return b;
        }));
        $('sprechNeu').scrollTop = 1e6;
    }
    $('mikro').onclick = () => { entwurf = null; fasst = null; clearTimeout(fasstUhr); frisch.clear(); zuletztGezeigt = ''; $('sprechNeu').replaceChildren(); $('sprechText').textContent = 'Sag einfach, was fehlt. Du kannst dich verbessern: „Mandarinen, nein, Äpfel“.'; S.starte(); };
    $('sprechFertig').onclick = () => {
        const id = S.gespraech();
        if (!id) { S.stoppe(); return; }
        fasst = id;
        S.stoppe();
        if (fasst !== id) return;   // nichts gesagt
        zeigeSprechen(true, 'Einen Moment, ich fasse zusammen …');
        // Dauert es zu lange, läuft es im Hintergrund weiter
        fasstUhr = setTimeout(() => { fasst = null; zeigeSprechen(false); meldung(navigator.onLine ? 'Das dauert gerade etwas. Ich trage es gleich ein.' : 'Kein Internet. Ich trage es ein, sobald du wieder Netz hast.', null, 5000); }, navigator.onLine ? 9000 : 300);
    };
    function zeigeSprechen(offen, status) {
        const wechsel = offen === $('sprechen').hidden;
        if (wechsel && offen) { $('meldung').hidden = true; $('text').blur(); }
        $('sprechen').hidden = !offen; $('leiste').hidden = offen;
        $('sprechen').classList.toggle('fasst', !!fasst);
        $('sprechFertig').disabled = !!fasst;
        if (status) $('sprechStatus').textContent = status;
        if (wechsel && listId) (offen ? $('sprechFertig') : $('mikro')).focus({ preventScroll: true });
        if (wechsel) wachBleiben(offen || !!einkauf);
    }

    // ===== EINKAUF IM LADEN =====
    const ladenName = id => LAEDEN.find(l => l.id === id)?.name || 'Laden';
    function sichereEinkauf() { D.Speicher.schreib('einkauf_v3', einkauf); }
    function ladeEinkauf() {
        const e = D.Speicher.lies('einkauf_v3');
        einkauf = e && e.listId === listId && Date.now() - e.start < 5 * 3600000 && Array.isArray(e.besucht) ? e : null;
        wachBleiben(!!einkauf);
    }
    $('beenden').onclick = () => beendeEinkauf();
    $('losgehen').onclick = () => (einkauf ? beendeEinkauf() : waehleLaden());
    function waehleLaden() {
        fenster('Wo kaufst du ein?', (d, zu) => {
            d.append(el('p', 'leise', 'Die Liste ordnet sich nach dem Weg durch den Laden.'));
            const g = el('div', 'laeden');
            const sortiert = [...LAEDEN].sort((a, b) => (b.id === letzterLaden) - (a.id === letzterLaden));
            sortiert.forEach(l => {
                const wieder = l.id === letzterLaden;
                const b = el('button', wieder ? 'wieder' : '', wieder ? `Wieder bei ${l.name}` : l.name); b.type = 'button';
                b.onclick = () => {
                    zu();
                    letzterLaden = l.id; D.Speicher.schreib('letzter_laden', l.id);
                    einkauf = { listId, laden: l.id, start: Date.now(), besucht: [] };
                    sichereEinkauf(); wachBleiben(true); $('inhalt').scrollTop = 0; zeichneListe();
                };
                g.append(b);
            });
            d.append(g, knopf('Abbrechen', 'breit', () => zu()));
        });
    }
    async function beendeEinkauf() {
        const rest = D.offene().length;
        if (rest && !(await frage('Einkauf beenden?', `${zahlwort(rest, 'Produkt ist', 'Produkte sind')} noch offen. ${rest === 1 ? 'Es bleibt' : 'Sie bleiben'} auf der Liste.`, 'Beenden'))) return;
        const e = einkauf;
        einkauf = null; D.Speicher.weg('einkauf_v3'); wachBleiben(false); zeichneListe();
        const neu = e && lerneWeg(weg(e.laden), e.besucht);
        if (neu) {
            const id = listId;
            fenster(`Dein Weg bei ${ladenName(e.laden)}`, (d, zu) => {
                d.append(el('p', '', 'Du bist anders gelaufen als gedacht. Soll die Liste nächstes Mal so sortiert sein?'));
                const o = el('ol', 'weg-liste');
                e.besucht.filter(a => !['sonstiges', 'fehlt'].includes(a)).forEach(a => { const li = el('li'); li.append(el('span', '', abteilungName(a, D.eigeneAbteilungen))); o.append(li); });
                const p = el('div', 'paar');
                p.append(knopf('Nein', '', () => zu()), knopf('Ja, merken', 'haupt', () => { D.merkeWeg(id, e.laden, neu); zu(); meldung('Gemerkt, für die ganze Familie', null, 3000); }));
                d.append(o, p);
            });
        } else meldung('Einkauf beendet', null, 2500);
    }
    function aendereWeg(laden = aktuellerLaden() || 'rewe') {
        const ziel = listId;
        fenster(`Laufweg bei ${ladenName(laden)}`, (d, zu) => {
            const wahl = el('div', 'wahl');
            LAEDEN.forEach(l => { const b = el('button', '', l.name); b.type = 'button'; b.setAttribute('aria-pressed', String(l.id === laden)); b.onclick = () => { zu(); aendereWeg(l.id); }; wahl.append(b); });
            let r = weg(laden).filter(a => !['sonstiges', 'fehlt'].includes(a));
            const o = el('ol', 'weg-liste');
            const male = fokus => {
                o.replaceChildren(...r.map((a, i) => {
                    const li = el('li'); li.append(el('span', '', abteilungName(a, D.eigeneAbteilungen)));
                    [['hoch', -1, 'nach oben'], ['runter', 1, 'nach unten']].forEach(([ic, v, t]) => {
                        const b = el('button', 'rund'); b.type = 'button'; b.append(bild(ic)); b.disabled = i + v < 0 || i + v >= r.length;
                        b.setAttribute('aria-label', `${abteilungName(a, D.eigeneAbteilungen)} ${t}`); b.dataset.f = a + v;
                        b.onclick = () => { [r[i], r[i + v]] = [r[i + v], r[i]]; male(a + v); };
                        li.append(b);
                    });
                    return li;
                }));
                if (fokus) o.querySelector(`[data-f="${CSS.escape(fokus)}"]`)?.focus();
            };
            male();
            const p = el('div', 'paar');
            p.append(knopf('Zurücksetzen', '', () => { D.merkeWeg(ziel, laden, null); zu(); zeichneListe(); meldung('Wieder der übliche Weg', null, 2500); }),
                knopf('Speichern', 'haupt', () => { D.merkeWeg(ziel, laden, r); letzterLaden = laden; D.Speicher.schreib('letzter_laden', laden); zu(); zeichneListe(); }));
            d.append(wahl, o, p);
        });
    }

    // Bildschirm bleibt beim Einkaufen an
    let sperre = null, wach = false;
    async function wachBleiben(ja) {
        wach = ja;
        try {
            if (!ja) { await sperre?.release(); sperre = null; }
            else if (!sperre && !document.hidden && navigator.wakeLock) { sperre = await navigator.wakeLock.request('screen'); sperre.addEventListener('release', () => { sperre = null; }); if (!wach) sperre?.release(); }
        } catch (e) { sperre = null; }
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && wach) wachBleiben(true); });

    // ===== MENÜS =====
    $('zurueck').onclick = zurueck;
    $('neueListe').onclick = () => frageText('Neue Liste', 'Name', '', 'Erstellen', v => oeffne(D.neueListe(v)));
    $('listeMehr').onclick = () => {
        const l = D.listen.find(x => x.id === listId);
        const id = listId, name = l?.name || 'Liste';
        auswahl(name, [
            ['Umbenennen', () => frageText('Liste umbenennen', 'Name', name, 'Speichern', v => { D.benenneListe(id, v); zeichneListe(); })],
            ['Laufweg im Laden ändern', () => aendereWeg()],
            ['Zuletzt gelöscht', zeigeGeloeschte],
            ...(D.eigeneAbteilungen.length ? [['Eigene Abteilungen', zeigeEigene]] : []),
            ['Alle Produkte abhaken', async () => {
                const ids = D.offene().map(p => p.id);
                if (!ids.length) { meldung('Die Liste ist schon leer', null, 2500); return; }
                if (await frage('Alles abhaken?', `${zahlwort(ids.length, 'Produkt', 'Produkte')} aus „${name}“. Du kannst sie ${D.PRODUKT_TAGE} Tage lang zurückholen.`, 'Alles abhaken', { rot: true })) { D.entferne(id, ids, 'alle-loeschen'); meldung(`${zahlwort(ids.length, 'Produkt', 'Produkte')} abgehakt`, () => D.holeZurueck(id, ids), 10000); }
            }, 'rot'],
            ['Liste löschen', async () => {
                if (!(await frage('Liste löschen?', `„${name}“ kommt mit allen Produkten in den Papierkorb. Dort kannst du sie ${D.LISTEN_TAGE} Tage lang zurückholen.`, 'Löschen', { rot: true }))) return;
                history.replaceState(null, '', location.pathname); D.loescheListe(id); zeigeWeg();
                meldung(`„${name}“ gelöscht`, () => { D.holeListe(id); zeichneListen(); }, 10000);
            }, 'rot']
        ]);
    };
    function zurueckholListe(titel, leerText, dinge, tun) {
        fenster(titel, (d, zu) => {
            if (!dinge.length) d.append(el('p', 'leise', leerText));
            const box = el('div');
            dinge.forEach(x => {
                const z = el('div', 'zurueckholen'), t = el('div', '', x.name), b = el('button', '', x.knopf || 'Zurückholen');
                t.append(el('small', '', x.klein)); b.type = 'button'; b.setAttribute('aria-label', `${x.name}: ${x.knopf || 'Zurückholen'}`);
                b.onclick = () => { tun(x); z.remove(); if (!box.children.length) zu(); };
                z.append(t, b); box.append(z);
            });
            d.append(box, el('p', '', ''), knopf('Schließen', 'breit', () => zu()));
        });
    }
    $('erledigtMehr').onclick = () => zeigeGeloeschte();
    function zeigeGeloeschte() {
        const id = listId;
        zurueckholListe('Zuletzt gelöscht', `In den letzten ${D.PRODUKT_TAGE} Tagen wurde nichts gelöscht.`, D.erledigte().slice(0, 200).map(p => ({ id: p.id, name: p.name, klein: vorZeit(D.ms(p.deletedAt)) + (p.deletedBy ? ` von ${p.deletedBy}` : '') })), x => D.holeZurueck(id, [x.id]));
    }
    function zeigeEigene() {
        const id = listId;
        zurueckholListe('Eigene Abteilungen', '', D.eigeneAbteilungen.map(c => ({ id: c.id, name: c.name, klein: 'Produkte bleiben auf der Liste', knopf: 'Entfernen' })), x => { D.entferneAbteilung(id, x.id); zeichneListe(); });
    }

    $('startMehr').onclick = () => auswahl('Mehr', [
        ['Familie einladen', ladeEin],
        ['Papierkorb', () => zurueckholListe('Papierkorb', 'Der Papierkorb ist leer.', D.geloeschteListen().map(l => ({ id: l.id, name: l.name, klein: 'gelöscht ' + vorZeit(D.ms(l.deletedAt)) })), x => { D.holeListe(x.id); zeichneListen(); meldung(`„${x.name}“ ist wieder da`, null, 2500); })],
        ['Sicherung', sicherung],
        ['Hilfe und Diagnose', diagnose],
        ['Abmelden', async () => { if (await frage('Abmelden?', 'Zum Anmelden brauchst du wieder Benutzername und Passwort. Deine Listen bleiben gespeichert.', 'Abmelden')) { D.abmelden(); location.href = 'auth.html'; } }]
    ]);
    function ladeEin() {
        fenster('Familie einladen', (d, zu) => {
            d.append(el('p', 'leise', 'Die Nachricht enthält Benutzername, Passwort und den Link. Schick sie nur an Leute, die alle Listen sehen dürfen.'));
            const f = el('form'), l = el('label', '', 'Dein Passwort'), i = el('input'), fehler = el('p', 'fehler');
            i.type = 'password'; i.autocomplete = 'current-password'; l.append(i); fehler.hidden = true; fehler.setAttribute('role', 'alert');
            const p = el('div', 'paar'), k = el('button', 'knopf haupt', 'Teilen');
            p.append(knopf('Abbrechen', '', () => zu()), k); f.append(l, fehler, p);
            f.onsubmit = async e => {
                e.preventDefault();
                const name = sitzung.displayName || sitzung.username || '';
                if (!sitzung.passwordHash) { fehler.textContent = 'Bitte melde dich einmal ab und wieder an, dann klappt das Einladen.'; fehler.hidden = false; return; }
                if (!i.value || (sitzung.passwordHash && (await D.pruefwert(sitzung.username || name, i.value)) !== sitzung.passwordHash)) { fehler.textContent = 'Das Passwort stimmt nicht.'; fehler.hidden = false; i.focus(); return; }
                const link = location.origin + location.pathname.replace(/[^/]*$/, '') + 'auth.html';
                const text = `Komm auf unsere Einkaufsliste:\n${link}\n\nBenutzername: ${name}\nPasswort: ${i.value}`;
                try { if (navigator.share) await navigator.share({ title: 'Einkaufsliste', text }); else { await navigator.clipboard.writeText(text); meldung('Einladung kopiert', null, 3000); } zu(); }
                catch (x) { if (x?.name !== 'AbortError') { fehler.textContent = 'Teilen ging nicht. Bitte noch einmal versuchen.'; fehler.hidden = false; } }
            };
            d.append(f);
        });
    }
    const speichereDatei = (name, daten) => { const u = URL.createObjectURL(new Blob([JSON.stringify(daten, null, 1)], { type: 'application/json' })), a = el('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
    function sicherung() {
        auswahl('Sicherung', [
            ['Sicherung herunterladen', async () => {
                meldung('Sicherung wird erstellt …', null, 30000);
                try { const s = await D.erstelleSicherung(); speichereDatei(`einkaufsliste-sicherung-${new Date().toISOString().slice(0, 10)}.json`, s); meldung(`${zahlwort(s.lists.length, 'Liste', 'Listen')} gesichert`, null, 3500); }
                catch (e) { D.Protokoll.melde('Sicherung', e); meldung('Die Sicherung braucht Internet. Bitte später noch einmal.', null, 4000); }
            }],
            ['Sicherung einspielen', () => {
                const i = el('input'); i.type = 'file'; i.accept = 'application/json,.json';
                i.onchange = async () => {
                    let s = null;
                    try { s = JSON.parse(await i.files[0].text()); } catch (e) { /* unten */ }
                    if (s?.app !== 'einkaufsliste' || !Array.isArray(s.lists)) { meldung('Das ist keine Sicherung der Einkaufsliste.', null, 4000); return; }
                    if (!(await frage('Sicherung einspielen?', `${zahlwort(s.lists.length, 'Liste', 'Listen')} vom ${new Date(s.exportedAt).toLocaleDateString('de-DE')}. Fehlendes wird ergänzt, nichts wird gelöscht.`, 'Einspielen'))) return;
                    meldung('Wird eingespielt …', null, 60000);
                    try { const r = await D.spieleSicherungEin(s); meldung(`Fertig: ${zahlwort(r.nListen, 'Liste', 'Listen')} und ${zahlwort(r.nProdukte, 'Produkt', 'Produkte')} zurückgeholt`, null, 6000); }
                    catch (e) { D.Protokoll.melde('Einspielen', e); meldung('Das Einspielen ging nicht. Prüfe das Internet und versuch es noch einmal.', null, 6000); }
                };
                i.click();
            }]
        ]);
    }
    async function diagnose() {
        const v = Object.entries(D.Protokoll.verbindungen).map(([k, x]) => `${x.ok ? 'ok' : 'FEHLER'}  ${k}: ${x.ok ? (x.cache ? 'gespeicherter Stand' : 'live') : x.fehler}`).join('\n') || 'noch keine';
        const text = [`Version ${D.VERSION}`, `Internet: ${navigator.onLine ? 'ja' : 'nein'}`, `Benutzer: ${sitzung.displayName || sitzung.username}`, `Noch nicht bestätigt: ${Object.keys(D.Speicher.lies('ausstehend_v3', {}) || {}).length}`, '', 'Verbindungen', v, '', 'Letzte Fehler', D.Protokoll.fehler.slice(0, 8).map(e => `${e.at.slice(5, 16).replace('T', ' ')} ${e.label}: ${e.msg}`).join('\n') || 'keine'].join('\n');
        fenster('Hilfe und Diagnose', (d, zu) => {
            d.append(el('p', '', 'Wenn etwas nicht klappt: Text kopieren und an Janis schicken.'), el('pre', '', text));
            const p = el('div', 'punkte');
            const k = el('button', '', 'Text kopieren'); k.type = 'button'; k.onclick = async () => { try { await navigator.clipboard.writeText(text); k.textContent = 'Kopiert'; } catch (e) { k.textContent = 'Kopieren ging nicht'; } };
            const g = el('button', '', 'Sicherung dieses Geräts (7 Tage)'); g.type = 'button'; g.onclick = async () => { try { speichereDatei('einkaufsliste-geraet.json', { app: 'einkaufsliste-geraet', days: await D.Geraetesicherung.alles() }); } catch (e) { meldung('Auf diesem Gerät gibt es noch keine Sicherung.', null, 3000); } };
            p.append(k, g); d.append(p, knopf('Schließen', 'breit', () => zu()));
        });
    }

    // ===== TASTATUR AUF DEM HANDY =====
    const vv = window.visualViewport;
    if (vv) {
        const passe = () => { const tastatur = window.innerHeight - vv.height > 120 && vv.scale === 1; document.documentElement.style.setProperty('--hoehe', tastatur ? Math.round(vv.height) + 'px' : '100dvh'); document.documentElement.style.setProperty('--tastatur', tastatur ? Math.round(window.innerHeight - vv.height) + 'px' : '0px'); if (!tastatur) return; window.scrollTo(0, 0); if (document.activeElement?.closest('dialog')) document.activeElement.scrollIntoView({ block: 'nearest' }); };
        vv.addEventListener('resize', passe);
    }

    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]') && S.laeuft()) $('sprechFertig').click(); });

    // ===== NEUE VERSION =====
    // Nur neu laden, wenn gerade nichts passiert, und nie öfter als zweimal für dieselbe Version
    let geprueft = 0;
    async function pruefeVersion() {
        geprueft = Date.now();
        try {
            const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
            const { version } = await r.json();
            if (!version || version === D.VERSION) return;
            const beschaeftigt = document.querySelector('dialog[open]') || S.laeuft() || S.wartet() || !$('meldung').hidden || $('text').value;
            if (beschaeftigt) { setTimeout(pruefeVersion, 20000); return; }
            const z = JSON.parse(sessionStorage.getItem('neu_' + version) || '0');
            if (z >= 2) return;
            sessionStorage.setItem('neu_' + version, z + 1);
            const l = el('div', 'laden'), i = el('img'); i.src = 'apple-touch-icon.png'; i.alt = ''; l.append(i, el('p', '', 'Neue Version wird geladen …')); document.body.append(l);
            // Nur eigene Zwischenspeicher leeren, andere Projekte auf derselben Adresse bleiben unberührt
            for (const k of await caches.keys()) if (k.startsWith('einkaufsliste-')) await caches.delete(k);
            await navigator.serviceWorker?.getRegistration?.().then(x => x?.update()).catch(() => {});
            location.replace(`${location.pathname}?v=${encodeURIComponent(version)}${location.hash}`);
        } catch (e) { /* offline: später */ }
    }
    navigator.serviceWorker?.register('sw.js').catch(e => D.Protokoll.melde('Service Worker', e));
    setTimeout(pruefeVersion, 5000);
    setInterval(pruefeVersion, 5 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - geprueft > 30000) pruefeVersion(); });

    // ===== START =====
    D.beobachteListen(s => { listenBestaetigt = s.bestaetigt; netz('start', s.offline); if (!listId) zeichneListen(); else zeichneListe(); });
    zeigeWeg();
}
