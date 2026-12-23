// Zeichnungen im Hintergrund: laden und beim Öffnen einmal malen (erst der Strich, dann die Farbe).
// Reine Zierde: Fehlt eine Datei, läuft die App ganz normal weiter.
for (const platz of document.querySelectorAll('[data-bild]')) {
    fetch(platz.dataset.bild).then(r => (r.ok ? r.text() : Promise.reject(new Error(r.status)))).then(text => {
        const bild = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
        if (bild.nodeName !== 'svg') return;
        bild.setAttribute('focusable', 'false');
        platz.classList.add('malt');
        platz.replaceChildren(document.importNode(bild, true));
        setTimeout(() => platz.classList.remove('malt'), 2600);
    }).catch(() => { /* ohne Zeichnung geht es auch */ });
}
