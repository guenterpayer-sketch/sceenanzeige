/**
 * modules/uhrzeit/frontend.js
 *
 * Slide-Engine-Modul (Etappe 3, siehe KONZEPT_SLIDE_ENGINE.md):
 * EIN Slide, dessen Inhalt sich intern jede Sekunde aktualisiert.
 * destroy() räumt das Intervall ab.
 *
 * Darstellungen:
 *   digital — große Zeit + Datum (wie bisher)
 *   analog  — SVG-Zifferblatt (Ziffern 12/3/6/9 + Striche, Sekundenzeiger
 *             im Markenrot), Datum darunter
 *
 *   countdown_bloecke / countdown_zeile — zählt auf settings.countdown_ziel
 *             (ISO 8601 mit Offset) herunter, danach Endtext, Endtext +
 *             Feuerwerk oder normale Uhr. Zeitbasis ist die Serverzeit
 *             (TanzschuleEngine.jetzt), nicht die Geräteuhr.
 *
 * Optional Hintergrundbild aus der Mediathek (settings.hintergrund_bild =
 * Dateiname): Uhr + Datum sitzen dann auf einer abgerundeten Pill mit
 * konfigurierbarer Transparenz (settings.pill_transparenz) — gleiches
 * Muster wie das Ankündigungs-Modul.
 */
(function () {
    window.TanzschuleModule = window.TanzschuleModule || {};

    var WOCHENTAGE_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

    function pad(n) {
        return String(n).padStart(2, '0');
    }

    function formatZeit(date, format) {
        var h24 = date.getHours();
        var m = pad(date.getMinutes());
        var s = pad(date.getSeconds());
        if (format === 'H:i:s') { return pad(h24) + ':' + m + ':' + s; }
        if (format === 'g:i A') {
            var h12 = h24 % 12 === 0 ? 12 : h24 % 12;
            var ampm = h24 < 12 ? 'AM' : 'PM';
            return h12 + ':' + m + ' ' + ampm;
        }
        return pad(h24) + ':' + m; // H:i default
    }

    function formatDatum(date, format) {
        var basis = pad(date.getDate()) + '.' + pad(date.getMonth() + 1) + '.' + date.getFullYear();
        if (format === 'l, d.m.Y') {
            return WOCHENTAGE_LANG[date.getDay()] + ', ' + basis;
        }
        return basis; // d.m.Y default
    }

    /**
     * SVG-Zifferblatt: Ziffern bei 12/3/6/9, Striche für die übrigen
     * Stunden, drei Zeiger (Sekunde in #ad2121) + rote Nabe.
     * viewBox 200×200 → skaliert verlustfrei auf jede Spaltengröße.
     */
    function baueZifferblatt() {
        var s = '<svg class="tm-uhr-svg" viewBox="0 0 200 200">';
        s += '<circle cx="100" cy="100" r="96" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>';

        // Striche für 1,2,4,5,7,8,10,11 Uhr
        for (var h = 0; h < 12; h++) {
            if (h % 3 === 0) { continue; } // dort stehen Ziffern
            var a  = h * 30 * Math.PI / 180;
            var x1 = 100 + Math.sin(a) * 84, y1 = 100 - Math.cos(a) * 84;
            var x2 = 100 + Math.sin(a) * 92, y2 = 100 - Math.cos(a) * 92;
            s += '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1)
                + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1)
                + '" stroke="rgba(255,255,255,0.55)" stroke-width="3" stroke-linecap="round"/>';
        }

        // Ziffern 12 / 3 / 6 / 9
        var ziffern = [ [100, 26, '12'], [174, 100, '3'], [100, 174, '6'], [26, 100, '9'] ];
        ziffern.forEach(function (z) {
            s += '<text x="' + z[0] + '" y="' + z[1] + '" text-anchor="middle" dominant-baseline="central" '
                + 'fill="#fff" font-size="27" font-weight="600" font-family="inherit">' + z[2] + '</text>';
        });

        // Zeiger + Nabe
        s += '<line class="tm-uhr-zeiger-h" x1="100" y1="100" x2="100" y2="54" stroke="#fff" stroke-width="7" stroke-linecap="round"/>';
        s += '<line class="tm-uhr-zeiger-m" x1="100" y1="100" x2="100" y2="32" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>';
        s += '<line class="tm-uhr-zeiger-s" x1="100" y1="112" x2="100" y2="28" stroke="#ad2121" stroke-width="2"/>';
        s += '<circle cx="100" cy="100" r="6" fill="#ad2121"/>';
        s += '</svg>';
        return s;
    }

    var FEUERWERK_MS = 10 * 60 * 1000; // danach bleibt nur der Text stehen

    function jetzt() {
        var engine = window.TanzschuleEngine;
        return (engine && engine.jetzt) ? engine.jetzt() : Date.now();
    }

    function div(klasse, text) {
        var el = document.createElement('div');
        el.className = klasse;
        if (text !== undefined) { el.textContent = text; }
        return el;
    }

    /**
     * Feuerwerk auf einem Canvas hinter dem Text. Bewusst sparsam (ca. 30
     * Bilder/s, begrenzte Partikelzahl), weil die Google-TV-Geräte schwach sind.
     * @return {function} stoppt die Animation und entfernt das Canvas
     */
    function starteFeuerwerk(wurzel, vorElement) {
        var FARBEN = ['#ff5a5a', '#ffd36b', '#ffffff', '#ff9d3c'];
        var canvas = document.createElement('canvas');
        canvas.className = 'tm-cd-feuerwerk';
        wurzel.insertBefore(canvas, vorElement);
        var ctx = canvas.getContext('2d');
        var partikel = [], raf = 0, letztesBild = 0, letzteRakete = -1000;

        function bild(t) {
            raf = requestAnimationFrame(bild);
            if (t - letztesBild < 30) { return; }
            letztesBild = t;

            var b = Math.round(wurzel.clientWidth / 2), h = Math.round(wurzel.clientHeight / 2);
            if (b === 0 || h === 0) { return; }
            if (canvas.width !== b || canvas.height !== h) { canvas.width = b; canvas.height = h; }

            if (t - letzteRakete > 700) {
                letzteRakete = t;
                var x = b * (0.1 + Math.random() * 0.8), y = h * (0.1 + Math.random() * 0.5);
                var farbe = FARBEN[Math.floor(Math.random() * FARBEN.length)];
                for (var i = 0; i < 60; i++) {
                    var a = Math.random() * Math.PI * 2, v = (0.2 + Math.random()) * h / 110;
                    partikel.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rest: 1, farbe: farbe });
                }
            }

            ctx.clearRect(0, 0, b, h);
            partikel = partikel.filter(function (p) { return p.rest > 0; });
            partikel.forEach(function (p) {
                p.x += p.vx; p.y += p.vy; p.vy += h / 9000; p.rest -= 0.02;
                ctx.globalAlpha = Math.max(0, p.rest);
                ctx.fillStyle = p.farbe;
                ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
            });
        }
        raf = requestAnimationFrame(bild);

        return function () {
            cancelAnimationFrame(raf);
            if (canvas.parentNode) { canvas.parentNode.removeChild(canvas); }
        };
    }

    /**
     * Countdown in inhaltEl betreiben. Das Gerüst wird nur beim Wechsel der
     * Phase neu gebaut, sonst werden nur die Zahlen getauscht (kein Flackern).
     * @return {function} räumt Timer und Feuerwerk ab
     */
    function starteCountdown(el, inhaltEl, settings) {
        var ziel    = Date.parse(settings.countdown_ziel || '');
        var titel   = String(settings.countdown_titel || '').trim();
        var endtext = String(settings.countdown_endtext || '').trim();
        var zeile   = settings.darstellung === 'countdown_zeile';
        var phase = '', felder = [], timer = null, stoppeFeuerwerk = null;

        function baue(neuePhase, elemente) {
            phase = neuePhase;
            inhaltEl.innerHTML = '';
            elemente.forEach(function (e) { inhaltEl.appendChild(e); });
        }

        function zeigeUhr() {
            if (phase !== 'uhr') {
                felder = [div('tm-uhrzeit-zeit'), div('tm-uhrzeit-datum')];
                baue('uhr', settings.zeige_datum !== false ? felder : [felder[0]]);
            }
            var now = new Date(jetzt());
            felder[0].textContent = formatZeit(now, settings.format_zeit || 'H:i');
            felder[1].textContent = formatDatum(now, settings.format_datum || 'd.m.Y');
        }

        function zeigeEnde(seitMs) {
            if (settings.countdown_ende === 'uhr' || endtext === '') { zeigeUhr(); return; }
            if (phase !== 'ende') { baue('ende', [div('tm-cd-endtext', endtext)]); }
            var feuer = settings.countdown_ende === 'feuerwerk' && seitMs < FEUERWERK_MS;
            if (feuer && !stoppeFeuerwerk) {
                stoppeFeuerwerk = starteFeuerwerk(el, inhaltEl);
            } else if (!feuer && stoppeFeuerwerk) {
                stoppeFeuerwerk(); stoppeFeuerwerk = null;
            }
        }

        function zeigeRest(sek) {
            var kopf = titel !== '' ? [div('tm-cd-titel', titel)] : [];
            var t = Math.floor(sek / 86400), h = Math.floor(sek / 3600) % 24;
            var m = Math.floor(sek / 60) % 60, s = sek % 60;

            if (zeile) {
                var np = t > 0 ? 'zeile-tage' : 'zeile';
                if (phase !== np) {
                    felder = [div('tm-cd-zeile'), div('tm-cd-zeile')];
                    baue(np, kopf.concat(t > 0 ? felder : [felder[1]]));
                }
                felder[0].textContent = t + (t === 1 ? ' Tag' : ' Tage');
                felder[1].textContent = pad(h) + ':' + pad(m) + ':' + pad(s);
                return;
            }

            if (sek <= 10) {
                if (phase !== 'finale') { felder = [div('tm-cd-finale')]; baue('finale', felder); }
                felder[0].textContent = String(sek);
                return;
            }

            var werte = [[pad(h), h === 1 ? 'Stunde' : 'Stunden'], [pad(m), m === 1 ? 'Minute' : 'Minuten'],
                         [pad(s), s === 1 ? 'Sekunde' : 'Sekunden']];
            if (t > 0) { werte.unshift([String(t), t === 1 ? 'Tag' : 'Tage']); }

            var p = 'bloecke' + werte.length;
            if (phase !== p) {
                var reihe = div('tm-cd-bloecke');
                felder = werte.map(function () {
                    var block = div('tm-cd-block'), z = div('tm-cd-zahl'), e = div('tm-cd-einheit');
                    block.appendChild(z); block.appendChild(e); reihe.appendChild(block);
                    return [z, e];
                });
                baue(p, kopf.concat([reihe]));
            }
            werte.forEach(function (w, i) {
                felder[i][0].textContent = w[0];
                felder[i][1].textContent = w[1];
            });
        }

        function tick() {
            if (isNaN(ziel)) {
                baue('fehler', [div('tm-cd-titel', 'Countdown: kein Zielzeitpunkt eingestellt')]);
                return;
            }
            var restMs = ziel - jetzt();
            if (restMs > 0) { zeigeRest(Math.ceil(restMs / 1000)); } else { zeigeEnde(-restMs); }
            // Auf den nächsten Sekundenwechsel zielen, damit keine Zahl übersprungen wird
            var bisWechsel = restMs > 0 ? (restMs % 1000 || 1000) : 1000 - (-restMs % 1000);
            timer = setTimeout(tick, bisWechsel + 5);
        }
        tick();

        return function () {
            clearTimeout(timer);
            if (stoppeFeuerwerk) { stoppeFeuerwerk(); stoppeFeuerwerk = null; }
        };
    }

    window.TanzschuleModule.uhrzeit = {
        getSlides: function (settings, inhalte, fertig) {
            settings = settings || {};

            var countdown  = String(settings.darstellung || '').indexOf('countdown_') === 0;
            var analog     = settings.darstellung === 'analog';
            var zeigeDatum = settings.zeige_datum !== false;
            var bgDatei    = String(settings.hintergrund_bild || '').trim();
            var pillAlpha  = parseFloat(settings.pill_transparenz) || 0.15;
            var uploadsBase = (window.UPLOADS_URL || 'https://screen.tcpayer.de/uploads') + '/';

            var el = document.createElement('div');
            el.className = 'tm-modul-uhrzeit' + (analog ? ' tm-uhr--analog' : '')
                + (countdown ? ' tm-uhr--countdown' : '');
            el.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;'
                + 'display:flex;align-items:center;justify-content:center;';

            var innenHtml = countdown ? '' : analog
                ? baueZifferblatt() + (zeigeDatum ? '<div class="tm-uhrzeit-datum"></div>' : '')
                : '<div class="tm-uhrzeit-zeit"></div>'
                    + (zeigeDatum ? '<div class="tm-uhrzeit-datum"></div>' : '');

            if (bgDatei) {
                el.innerHTML =
                    '<div class="tm-uhr-bg"><img alt="" src="' + uploadsBase + encodeURIComponent(bgDatei) + '"></div>'
                    + '<div class="tm-uhr-inhalt tm-uhr-pill" style="background:rgba(0,0,0,' + pillAlpha + ')">'
                    + innenHtml + '</div>';
            } else {
                el.innerHTML = '<div class="tm-uhr-inhalt">' + innenHtml + '</div>';
            }

            var dauerSek = (settings.anzeige_dauer_sek > 0) ? settings.anzeige_dauer_sek : 30;

            if (countdown) {
                fertig([{
                    el:       el,
                    dauerSek: dauerSek,
                    destroy:  starteCountdown(el, el.querySelector('.tm-uhr-inhalt'), settings)
                }]);
                return;
            }

            var zeitEl   = el.querySelector('.tm-uhrzeit-zeit');
            var datumEl  = el.querySelector('.tm-uhrzeit-datum');
            var zeigerH  = el.querySelector('.tm-uhr-zeiger-h');
            var zeigerM  = el.querySelector('.tm-uhr-zeiger-m');
            var zeigerS  = el.querySelector('.tm-uhr-zeiger-s');

            function tick() {
                var now = new Date();
                if (analog) {
                    var h = (now.getHours() % 12) * 30 + now.getMinutes() * 0.5;
                    var m = now.getMinutes() * 6 + now.getSeconds() * 0.1;
                    var s = now.getSeconds() * 6;
                    if (zeigerH) { zeigerH.setAttribute('transform', 'rotate(' + h + ' 100 100)'); }
                    if (zeigerM) { zeigerM.setAttribute('transform', 'rotate(' + m + ' 100 100)'); }
                    if (zeigerS) { zeigerS.setAttribute('transform', 'rotate(' + s + ' 100 100)'); }
                } else if (zeitEl) {
                    zeitEl.textContent = formatZeit(now, settings.format_zeit || 'H:i');
                }
                if (datumEl) {
                    datumEl.textContent = formatDatum(now, settings.format_datum || 'd.m.Y');
                }
            }

            tick();
            var interval = setInterval(tick, 1000);

            fertig([{
                el:       el,
                dauerSek: dauerSek,
                destroy:  function () { clearInterval(interval); }
            }]);
        }
    };
})();
