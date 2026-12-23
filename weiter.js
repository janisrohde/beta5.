// Alte Adresse (Version 1 und 2) → neue App, die Liste bleibt dieselbe
(function () {
    var id = new URLSearchParams(location.search).get('list');
    try { id = id || localStorage.getItem('activeListId'); } catch (e) { /* egal */ }
    location.replace('index.html' + (id ? '#liste=' + encodeURIComponent(id) : ''));
})();
