// Versteht getippte und gesprochene Einkaufssätze ohne KI. Läuft in der App und im Sprach-Server.
// Ergebnis: { actions: [{type: add|remove|update_qty, name, qty, id?}], einfach }
// einfach = true: Der Satz war eindeutig, die KI wird dafür nicht gebraucht.
import { erkenneAbteilung, falten, stamm } from './abteilungen.js?v=3.2.0';

const ZAHLEN = {
    ein: 1, eine: 1, einen: 1, einem: 1, einer: 1, eins: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9,
    zehn: 10, elf: 11, zwölf: 12, fünfzehn: 15, zwanzig: 20, dreißig: 30, fünfzig: 50, hundert: 100, zweihundert: 200, zweihundertfünfzig: 250, dreihundert: 300, vierhundert: 400,
    fünfhundert: 500, siebenhundertfünfzig: 750, tausend: 1000, halbes: 0.5, halber: 0.5, halben: 0.5, halbe: 0.5, anderthalb: 1.5, eineinhalb: 1.5, zweieinhalb: 2.5, dutzend: 12
};
const EINHEITEN = {
    liter: 'l', l: 'l', ml: 'ml', milliliter: 'ml', kilo: 'kg', kilos: 'kg', kilogramm: 'kg', kg: 'kg', gramm: 'g', g: 'g', gr: 'g', pfund: 'Pfund',
    packung: 'Pck.', packungen: 'Pck.', pack: 'Pck.', packs: 'Pck.', päckchen: 'Pck.', paket: 'Pck.', pakete: 'Pck.', pck: 'Pck.', flasche: 'Fl.', flaschen: 'Fl.',
    dose: 'Dosen', dosen: 'Dosen', becher: 'Becher', stück: '', stücke: '', stk: '', mal: '', x: '', bund: 'Bund', netz: 'Netz', netze: 'Netze', tüte: 'Tüten', tüten: 'Tüten',
    glas: 'Gläser', gläser: 'Gläser', kasten: 'Kästen', kästen: 'Kästen', kiste: 'Kisten', kisten: 'Kisten', tafel: 'Tafeln', tafeln: 'Tafeln', rolle: 'Rollen', rollen: 'Rollen',
    beutel: 'Beutel', sack: 'Säcke', scheiben: 'Scheiben', tube: 'Tuben', tuben: 'Tuben', karton: 'Kartons', kopf: 'Köpfe', köpfe: 'Köpfe', schale: 'Schalen', schalen: 'Schalen'
};
const EINZAHL = { Dosen: 'Dose', Tüten: 'Tüte', Gläser: 'Glas', Kästen: 'Kasten', Kisten: 'Kiste', Tafeln: 'Tafel', Rollen: 'Rolle', Säcke: 'Sack', Tuben: 'Tube', Kartons: 'Karton', Köpfe: 'Kopf', Schalen: 'Schale', Netze: 'Netz' };

const phrasen = s => s.split('|').map(p => p.split(' ')).sort((a, b) => b.length - a.length);
// Füllwörter und Rahmen um das eigentliche Produkt
const FUELL = phrasen('ähm|äh|ähh|öhm|öh|hm|hmm|mh|also|halt|mal|bitte|noch|so|ja|okay|ok|gut|eben|nochmal|dann|außerdem|ach|ach ja|ach so|oh|na|glaub ich|glaube ich|denke ich|oder so|irgendwie|eigentlich|einfach|auch|auch noch|vielleicht|genau|und|' +
    'wir brauchen|wir bräuchten|ich brauche|ich brauch|ich bräuchte|brauchen wir|bräuchten wir|brauche ich|brauch ich|brauchen|brauche|wir müssen|wir wollen|ich will|ich möchte|ich hätte gern|ich hätte gerne|es fehlt|es fehlen|uns fehlt|uns fehlen|fehlt|fehlen|haben wir keine|haben wir kein|haben wir keinen|wir haben keine|wir haben kein|wir haben keinen|' +
    'kauf|kaufe|kaufen|einkaufen|besorgen|besorg|holen|hol|bring|bringe|mitbringen|mitnehmen|setz|setze|setzen|mir|uns|schreib|schreibe|schreiben|packe|tu|tue|füg|füge|hinzu|hinzufügen|mach|mache|nimm|kannst du|könntest du|du|' +
    'auf die liste|auf|auf die einkaufsliste|auf meine liste|auf der liste|in die liste|zur liste|zur einkaufsliste|dazu|drauf|mit drauf|mit auf die liste|aufschreiben|eintragen|ein paar|paar|etwas|bisschen|ein bisschen|ein wenig|noch mehr|alle|leer|ist leer|sind leer|ist alle|sind alle');
const ARTIKEL = new Set(['der', 'die', 'das', 'den', 'dem', 'des', 'von', 'vom', 'mit', 'für', 'unser', 'unsere', 'meine', 'mein']);
// Ganzer Teilsatz nimmt das zuletzt Genannte zurück
const ZURUECK = /^(?:ach |nein |ne |nee )*(?:vergiss (?:es|das)|(?:sag |schreib |nimm )?(?:das|die|den|es) (?:doch )?(?:lieber )?nicht(?: mehr)?|doch nicht|streich das(?: wieder)?|lass (?:es|mal|das)|quatsch|stopp|nein|ne|nee|nö|falsch|abbrechen)$/;
const KORREKTUR = new Set(['nein', 'ne', 'nee', 'quatsch', 'sondern', 'korrektur']);
const WEG_VORNE = phrasen('lösch|lösche|löschen|entfern|entferne|entfernen|streich|streiche|streichen|weg mit|hak ab|abhaken');
const WEG_HINTEN = phrasen('runter|runternehmen|wieder runter|weg|wegnehmen|raus|rausnehmen|streichen|löschen|entfernen|abhaken|von der liste|aus der liste|von der liste nehmen|von der liste runter|nicht mehr|brauchen wir nicht mehr|brauche ich nicht mehr|brauchen wir doch nicht|brauchen wir nicht|brauche ich nicht|hab ich|habe ich|haben wir|hab ich schon|habe ich schon|haben wir schon|hab ich noch|haben wir noch|ist da|sind da|ist im wagen|sind im wagen|erledigt');
const WEG_SATZ = /(?:^|\s)(?:nimm|nehm|nehme|mach|tu|kannst du)\s.*\s(?:runter|weg|raus|von der liste|aus der liste)(?:\s|$)|^(?:lösche?|entferne?|streiche?)\s/;
const FARBEN = { rote: 'rot', roten: 'rot', roter: 'rot', rot: 'rot', grüne: 'grün', grünen: 'grün', grün: 'grün', gelbe: 'gelb', gelben: 'gelb', gelb: 'gelb', bio: 'Bio', laktosefrei: 'laktosefrei', laktosefreie: 'laktosefrei', glutenfrei: 'glutenfrei', vegan: 'vegan', groß: 'groß', große: 'groß', klein: 'klein', kleine: 'klein' };
// Solche Wörter kommen in Produktnamen nicht vor: Dann war es kein Einkaufssatz
const GEREDE = new Set('ich du er sie es wir ihr mich dich uns ist sind war hat haben habe hast wird werden weil dass wenn was wie wo wer warum heute morgen gestern gleich jetzt schon immer nie danke hallo tschüss mama papa schatz komm geh guck schau warte moment aber oder können kann könnte soll sollen muss gibt gab kommt kommen welche welcher dieses diese'.split(' '));

const klein = w => w.toLocaleLowerCase('de');
function schneide(tokens, liste, wo = 'überall') {
    let t = [...tokens], traf = false;
    for (let runde = 0; runde < 6; runde++) {
        let neu = false;
        for (const p of liste) {
            for (let i = 0; i + p.length <= t.length; i++) {
                if (wo === 'vorne' && i > 0) break;
                if (wo === 'hinten' && i + p.length !== t.length) continue;
                if (p.every((w, k) => klein(t[i + k]) === w)) { t.splice(i, p.length); neu = traf = true; i--; }
            }
        }
        if (!neu) break;
    }
    return { t, traf };
}

export function zahl(w) {
    if (/^\d+([.,]\d+)?$/.test(w)) return parseFloat(w.replace(',', '.'));
    return Object.prototype.hasOwnProperty.call(ZAHLEN, klein(w)) ? ZAHLEN[klein(w)] : null;
}
const zeige = n => String(n).replace('.', ',');
function mengeText(n, einheit) {
    if (einheit === undefined) return n > 1 ? zeige(n) : null;
    if (einheit === '') return n > 1 ? zeige(n) : null;
    return `${zeige(n)} ${n <= 1 && EINZAHL[einheit] ? EINZAHL[einheit] : einheit}`;
}

/** „zwei Liter Milch“ → {name: 'Milch', qty: '2 l'} */
export function leseProdukt(tokens) {
    let t = tokens.filter(Boolean);
    while (t.length > 1 && ARTIKEL.has(klein(t[0]))) t = t.slice(1);
    if (t.length > 2 && /^(ein|eine|einen)$/i.test(t[0]) && /^(\d+|zwei|dreier|vierer|sechser|achter|zehner)-?(er)?-?(pack|packung|träger)$/i.test(t[1])) t = t.slice(1);
    const mal = /^(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn)mal$/i.exec(t[0] || '');
    if (mal && t.length > 1) t = [mal[1], ...t.slice(1)];
    if (t.length > 2 && klein(t[0]) === 'ein' && klein(t[1]) === 'dutzend') t = t.slice(1);
    let qty = null;
    const er = t.length > 1 && /^(\d+|zweier|dreier|vierer|sechser|achter|zehner)-?(er)?-?(pack|packung|träger|kasten)?$/i.exec(t[0]);
    if (er && (er[2] || /er$/i.test(er[1]) || er[3])) {
        const n = { zweier: 2, dreier: 3, vierer: 4, sechser: 6, achter: 8, zehner: 10 }[klein(er[1])] || er[1];
        t = t.slice(1);
        if (!er[3] && t.length > 1 && /^(pack|packung|träger)$/i.test(t[0])) t = t.slice(1);
        qty = `${n}er-Pack`;
    } else if (t.length > 1) {
        let n = zahl(t[0]), i = n === null ? 0 : 1;
        if (n !== null && t.length > 2 && zahl(t[1]) !== null && zahl(t[1]) < 1) { n = zahl(t[1]) * n; i = 2; }   // „ein halbes Kilo“
        if (n !== null) {
            let einheit;
            if (i < t.length - 1 && Object.prototype.hasOwnProperty.call(EINHEITEN, klein(t[i]).replace('.', ''))) einheit = EINHEITEN[klein(t[i++]).replace('.', '')];
            // „ein Glas“ allein bleibt ein Produkt, „ein Glas Gurken“ wird Menge + Produkt
            t = t.slice(i);
            qty = mengeText(n, einheit);
        } else if (t.length > 1 && /^(\d+(?:[.,]\d+)?)(l|ml|g|kg|x)$/i.test(t[0])) {
            const m = /^(\d+(?:[.,]\d+)?)(l|ml|g|kg|x)$/i.exec(t[0]);
            qty = mengeText(parseFloat(m[1].replace(',', '.')), EINHEITEN[klein(m[2])]);
            t = t.slice(1);
        }
        // Menge hinten: „Milch 2 Liter“, „Eier 10“
        if (!qty && t.length > 1) {
            const letzte = klein(t[t.length - 1]).replace('.', '');
            const m = /^(\d+(?:[.,]\d+)?)(l|ml|g|kg|x)$/i.exec(letzte);
            if (m) { qty = mengeText(parseFloat(m[1].replace(',', '.')), EINHEITEN[m[2]]); t = t.slice(0, -1); }
            else if (t.length > 2 && EINHEITEN[letzte] !== undefined && zahl(t[t.length - 2]) !== null) { qty = mengeText(zahl(t[t.length - 2]), EINHEITEN[letzte]); t = t.slice(0, -2); }
            else if (/^\d+$/.test(letzte) && Number(letzte) <= 50 && !/^(typ|nr|nummer|größe)$/i.test(t[t.length - 2])) { qty = mengeText(Number(letzte)); t = t.slice(0, -1); }
        }
    }
    while (t.length > 1 && ARTIKEL.has(klein(t[0]))) t = t.slice(1);
    const farbe = t.length > 1 ? t.findIndex((w, i) => i < t.length - 1 && FARBEN[klein(w)] && ['rot', 'grün', 'gelb'].includes(FARBEN[klein(w)]) && klein(t[i + 1]) !== 'bete' && klein(t[i + 1]) !== 'bohnen' && klein(t[i + 1]) !== 'grütze' && klein(t[i + 1]) !== 'linsen') : -1;
    if (farbe >= 0) { const f = FARBEN[klein(t[farbe])]; t = [...t.slice(0, farbe), ...t.slice(farbe + 1), f]; }
    const name = t.join(' ').trim();
    if (name.length < 2 || !/\p{L}{2}/u.test(name)) return null;
    // Alles klein getippt: Hauptwort groß schreiben. Adjektive vorne bleiben klein.
    const woerter = name.split(' ');
    const hauptwort = farbe >= 0 ? woerter.length - 2 : woerter.length - 1;
    const alles = woerter.every(w => w === klein(w));
    const schoen = woerter.map((w, i) => ((alles && (i === hauptwort || i === 0)) || (woerter.length === 1) ? w.charAt(0).toLocaleUpperCase('de') + w.slice(1) : w)).join(' ');
    return { name: schoen, qty };
}

// ===== VERGLEICH MIT DER LISTE =====
function abstandEins(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, f = 0;
    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) { i++; j++; continue; }
        if (++f > 1) return false;
        if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return f + (a.length - i) + (b.length - j) <= 1;
}
/** Sucht ein Produkt auf der Liste. Vorsichtig: „Reis“ ist nie „Eis“, „Milch“ nie „Buttermilch“. */
export function findeAufListe(name, liste) {
    const n = falten(name).trim();
    if (!n) return null;
    const satz = s => falten(s).split(/[^a-z0-9]+/).filter(Boolean).map(stamm).join(' ');
    const ns = satz(name);
    const genau = liste.find(p => falten(p.name).trim() === n) || (ns && liste.find(p => satz(p.name) === ns));
    if (genau) return genau;
    // Genau ein Produkt enthält das Wort als eigenes Wort: „Milch“ findet „laktosefreie Milch“
    if (!ns) return null;
    const teil = liste.filter(p => { const w = satz(p.name).split(' '); return ns.split(' ').every(x => w.includes(x)); });
    if (teil.length === 1) return { ...teil[0], ungenau: true };
    // Tippfehler: nur zum Entfernen brauchbar, nie um etwas als „steht schon da“ zu verschlucken.
    // Bei Zahlen und Kürzeln gar nicht raten: „Milch 3,5%“ ist nicht „Milch 1,5%“, „AA“ nicht „AAA“
    if (n.length >= 6 && !/\d/.test(n) && ns.split(' ').every(w => w.length >= 4)) { const nah = liste.filter(p => falten(p.name)[0] === n[0] && abstandEins(falten(p.name).trim(), n)); if (nah.length === 1) return { ...nah[0], ungenau: true }; }
    return null;
}

// Die Spracherkennung setzt oft keine Kommas: „6 Eier 2 Liter Milch“ → „6 Eier, 2 Liter Milch“
function trenneMengen(text) {
    return text.split(/([.!?;,…\n]+)/).map(stueck => {
        const t = stueck.split(' ');
        const einheit = w => Object.prototype.hasOwnProperty.call(EINHEITEN, klein(w || '').replace('.', ''));
        const istZahl = w => !!w && zahl(w.replace('§', ',')) !== null && !/^ein/i.test(w);
        // Nur wenn der Satz mit einer Menge beginnt, gehört jede weitere Zahl zum Produkt danach
        const start = t.findIndex(w => istZahl(w));
        if (start < 0 || t.slice(0, start).some(w => erkenneAbteilung(w).sicher)) return stueck;
        for (let i = start + 1; i < t.length - 1; i++) {
            const danach = einheit(t[i + 1]) ? t[i + 2] : t[i + 1];
            if (istZahl(t[i]) && !istZahl(t[i - 1]) && !einheit(t[i - 1]) && !/^(und|typ|nr|nummer|größe)$/i.test(t[i - 1]) && danach && /^\p{Lu}\p{L}{2}/u.test(danach) && !/^(Käse|Jahreszeiten)$/.test(danach)) t[i - 1] += ',';
        }
        return t.join(' ');
    }).join('');
}

/** Hauptfunktion: Satz + aktuelle Liste → Aktionen */
export function verstehe(text, liste = []) {
    const roh = String(text || '').replace(/[„“”"«»()[\]]/g, ' ').replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/(\d)[.,](\d)/g, '$1§$2').replace(/(\d)\s*(kg|g|ml|l|x)(?=[\s,.;!?]|$)/gi, '$1 $2').replace(/\s+/g, ' ').trim();
    const aktionen = [];
    let einfach = true;
    const nimmZurueck = name => {
        for (let i = aktionen.length - 1; i >= 0; i--) if (aktionen[i].type === 'add' && (!name || findeAufListe(name, [aktionen[i]]))) { aktionen.splice(i, 1); return true; }
        return false;
    };
    const entferne = name => {
        if (nimmZurueck(name)) return;
        const da = findeAufListe(name, liste);
        if (da) aktionen.push({ type: 'remove', name: da.name, id: da.id, qty: null });
        else einfach = false;
    };

    for (const satz of trenneMengen(roh).split(/[.!?;…\n]+/)) {
        const wegSatz = WEG_SATZ.test(klein(satz.trim()));
        for (const teil of satz.split(/\s*,\s*|\s+(?:und|sowie|plus|außerdem|dazu noch)\s+/i)) {
            let t = teil.replace(/§/g, ',').split(/\s+/).map(w => w.replace(/^[-–:]+|[-–:]+$/g, '')).filter(Boolean);
            if (!t.length) continue;
            if (/^(fertig|alles klar|super|das wars|das war's|das wärs|das wär's|das ist alles|mehr nicht|sonst nichts)$/.test(t.map(klein).join(' '))) continue;
            // Nur eine Menge: „Hackfleisch, 500 Gramm“, „Milch, nein drei“
            const nurMenge = t.map(klein).filter(w => !['nein', 'ne', 'nee', 'doch', 'lieber', 'aber', 'ähm', 'also', 'und', 'zwar', 'bitte', 'halt'].includes(w));
            const letztes = aktionen[aktionen.length - 1];
            if (letztes?.type === 'add' && nurMenge.length && nurMenge.length <= 2 && zahl(nurMenge[0]) !== null && (nurMenge.length === 1 ? !/^ein/.test(nurMenge[0]) : EINHEITEN[nurMenge[1].replace('.', '')] !== undefined)) {
                const einheit = nurMenge.length === 2 ? EINHEITEN[nurMenge[1].replace('.', '')] : (/\s(.+)$/.exec(letztes.qty || '') || [])[1];
                letztes.qty = mengeText(zahl(nurMenge[0]), einheit);
                continue;
            }
            if (ZURUECK.test(t.map(klein).join(' '))) { nimmZurueck(); continue; }

            // Selbstkorrektur im Teilsatz: „Äpfel nein Bananen“, „nein ähm Bananen“
            const k = t.findIndex(w => KORREKTUR.has(klein(w)));
            const meine = t.findIndex((w, i) => klein(w) === 'ich' && /^mein(e|te)?$/.test(klein(t[i + 1] || '')));
            const ab = k >= 0 ? [k, 1] : meine >= 0 ? [meine, 2] : null;
            if (ab) { if (ab[0] === 0 && !/^(nicht|keine?n?|doch)$/.test(klein(t[ab[1]] || ''))) nimmZurueck(); t = t.slice(ab[0] + ab[1]); if (!t.length) continue; }

            // „Mandarinen, doch lieber Äpfel“, „nein, dann lieber Äpfel“: ersetzt das eben Genannte
            const lieber = /^((?:ach |ja |dann |äh |ähm )*(?:doch lieber|lieber doch|lieber|doch eher) )(?!nicht|keine?n?\b)/.exec(t.map(klein).join(' ') + ' ');
            if (lieber && t.length > lieber[1].trim().split(' ').length) { if (!ab) nimmZurueck(); t = t.slice(lieber[1].trim().split(' ').length); }

            // Verneinung: „nicht Äpfel“, „keine Butter“, „das Brot doch nicht“
            const ohneFuell = schneide(t, phrasen('ach|ähm|äh|also|aber|bitte|halt')).t;
            const erst = klein(ohneFuell[0] || ''), letzt = klein(ohneFuell[ohneFuell.length - 1] || '');
            if (/^(nicht|keine?n?|doch)$/.test(erst) && ohneFuell.length > 1 && !(erst === 'doch' && klein(ohneFuell[1]) !== 'keine' && klein(ohneFuell[1]) !== 'nicht')) {
                const p = leseProdukt(schneide(ohneFuell, phrasen('doch|nicht|kein|keine|keinen|mehr'), 'vorne').t);
                if (p) entferne(p.name);
                continue;
            }
            if (letzt === 'nicht' || (letzt === 'mehr' && klein(ohneFuell[ohneFuell.length - 2] || '') === 'nicht')) {
                const p = leseProdukt(schneide(schneide(ohneFuell, phrasen('doch nicht|lieber nicht|nicht mehr|nicht|doch|brauchen wir|brauche ich|brauch ich|will ich'), 'hinten').t, FUELL).t);
                if (p) entferne(p.name); else nimmZurueck();
                continue;
            }

            // Entfernen: „Milch runter“, „lösch die Eier“, „Brot hab ich“
            const v = schneide(t, WEG_VORNE, 'vorne'), h = schneide(v.t, WEG_HINTEN, 'hinten');
            if ((wegSatz || v.traf || h.traf) && !/^(alles|alle|liste|die liste)$/.test(klein(h.t.join(' ')))) {
                const p = leseProdukt(schneide(h.t, FUELL).t.filter(w => !/^(runter|weg|raus)$/i.test(w)));
                if (p) entferne(p.name);
                continue;
            }
            if (wegSatz || v.traf) { einfach = false; continue; }

            const kern = schneide(t, FUELL).t;
            if (!kern.length) continue;
            // „Drei Paprika, rote“
            const vorher = aktionen[aktionen.length - 1];
            if (kern.length === 1 && FARBEN[klein(kern[0])] && vorher?.type === 'add') { vorher.name += ' ' + FARBEN[klein(kern[0])]; continue; }
            if (kern.some(w => GEREDE.has(klein(w))) || kern.length > 6) { einfach = false; continue; }

            // Aufzählung ohne Komma: „Milch Brot Eier Käse“
            if (kern.length >= 3 && kern.every(w => erkenneAbteilung(w).sicher && zahl(w) === null && w[0] !== klein(w[0])) && !erkenneAbteilung(kern.join('')).sicher === false) {
                kern.forEach(w => { const p = leseProdukt([w]); if (p) aktionen.push({ type: 'add', ...p }); });
                continue;
            }
            const p = leseProdukt(kern);
            if (!p) { einfach = false; continue; }
            const w2 = p.name.split(' ');
            if (w2.length > 1 && w2.every(w => erkenneAbteilung(w).sicher) && new Set(w2.map(w => erkenneAbteilung(w).id)).size > 1) einfach = false;
            if (!erkenneAbteilung(p.name).sicher || p.name.split(' ').length > 3) einfach = false;
            aktionen.push({ type: 'add', name: p.name, qty: p.qty });
        }
    }
    const eindeutig = [];
    for (const a of aktionen) {
        const doppelt = eindeutig.find(b => b.type === a.type && falten(b.name) === falten(a.name));
        if (doppelt) { if (a.qty) doppelt.qty = a.qty; } else eindeutig.push(a);
    }
    // Verdächtige Reste oder gemischtes Hinzufügen/Entfernen: lieber die KI fragen
    const dazu = eindeutig.filter(a => a.type === 'add');
    if (/\?/.test(roh)
        || dazu.some(a => /(^|\s)(nicht|mehr|statt|lieber|dafür|natürlich|lass|lassen|vergiss|vergessen|je|wieder|keine?n?)(\s|$)|^(ohne|doch|dutzend)\s|\s(mit|darf|für)$/i.test(a.name))
        || dazu.some(a => /^(kilo|gramm|liter|stück|flaschen?|tafeln?|dosen?|packung(en)?|bund|netz|becher|dutzend)$/i.test(a.name))
        || (dazu.length && eindeutig.some(a => a.type === 'remove'))
        || (WEG_SATZ.test(klein(roh)) && /\s(drauf|dazu|auf|hinzu)([\s.,!]|$)/i.test(roh))) einfach = false;
    return { actions: eindeutig.slice(0, 80), einfach: einfach && eindeutig.length > 0 };
}

/** Getippter Text: nur an Kommas trennen und Mengen lesen, sonst nichts deuten. */
export function leseEingabe(text) {
    return String(text || '').replace(/(\d),(\d)/g, '$1§$2').split(/[,;\n]+/).map(t => t.replace(/§/g, ',').trim()).filter(Boolean).map(t => leseProdukt(t.split(/\s+/)) || { name: t, qty: null }).slice(0, 40);
}

// Whisper erfindet bei Stille gern solche Sätze
const ERFUNDEN = /untertitel|amara\.org|vielen dank( fürs?| für das)? zuschauen|copyright|im auftrag des zdf|swr \d{4}|bis zum nächsten mal|abonnier/i;
export function istErfunden(text) {
    const t = String(text || '').trim();
    return !/\p{L}{2}/u.test(t) || ERFUNDEN.test(t) || /^(vielen dank|danke|tschüss|bis bald|das war's|amen|musik|applaus)[.!\s]*$/i.test(t) || /^einkaufsliste:?/i.test(t) && t.length < 18;
}

/** „Nein, doch nicht“ als eigener Satz: nimmt das zuletzt Gesprochene zurück. */
export function istRuecknahme(text) {
    const t = klein(String(text || '')).replace(/[.,!?…]+/g, ' ').replace(/\s+/g, ' ').trim();
    return ZURUECK.test(t) && !/^(ne|nö|nein|nee)$/.test(t);
}
