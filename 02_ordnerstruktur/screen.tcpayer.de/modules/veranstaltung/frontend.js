/**
 * modules/veranstaltung/frontend.js
 *
 * Slide-Engine-Modul (Etappe 2, siehe KONZEPT_SLIDE_ENGINE.md):
 * lädt kommende Veranstaltungen von proxies/veranstaltungen.php und
 * liefert einen Slide pro Event. Rotation, Überblendung, Timer und
 * Cleanup besitzt die Engine; der Fetch passiert in getSlides — die
 * Settle-Phase der Engine wartet damit automatisch auf die Daten.
 *
 * Adaptives Layout je Bildformat:
 *   Hochkant (breite/hoehe < 0.85) → Bild links 40 %, Text rechts
 *   Querformat/quadratisch          → Vollbild + Gradient-Overlay
 *   Kein Bild                       → Nur Text, zentriert
 *
 * Bildmaße kommen aus dem Proxy (bild_breite/bild_hoehe).
 * Fehlen sie, wird nach img.onload nachgemessen.
 */
(function () {
    window.TanzschuleModule = window.TanzschuleModule || {};

    // Kurzform bewusst: ausgeschriebene Monatsnamen ("September") sprengen
    // die Datumszeile und erzwingen unschöne Umbrüche.
    var WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

    function escapeHtml(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function parseDate(s) {
        if (!s) { return null; }
        var d = new Date(String(s).replace(' ', 'T'));
        return isNaN(d.getTime()) ? null : d;
    }

    function formatDatum(d) {
        if (!d) { return ''; }
        return WOCHENTAGE[d.getDay()]
            + ', ' + String(d.getDate()).padStart(2, '0')
            + '.' + String(d.getMonth() + 1).padStart(2, '0')
            + '.' + d.getFullYear();
    }

    function formatZeit(d) {
        if (!d) { return ''; }
        return String(d.getHours()).padStart(2, '0')
            + ':' + String(d.getMinutes()).padStart(2, '0');
    }

    // Bild deutlich breiter/schmaler als der Container, wenn sich die
    // Seitenverhältnisse um mindestens diesen Faktor unterscheiden.
    // Startwert, nicht an echten Bildern geeicht.
    var FORM_FAKTOR = 1.3;
    // Mindesthöhe (px, 1920×1080-Basis) für den Text unter dem Bild in
    // Variante »oben«; darunter bleibt der Text auf dem Bild.
    var OBEN_MIN_TEXT_PX = 360;

    // Bildorientierung aus Maßen; null = unbekannt
    function orientierung(breite, hoehe) {
        if (!breite || !hoehe) { return null; }
        return (breite / hoehe < 0.85) ? 'portrait' : 'landscape';
    }

    function renderSlide(el, ev) {
        var start = parseDate(ev.start_date);
        var ende  = parseDate(ev.end_date);

        var datumStr = formatDatum(start);
        var zeitStr  = '';
        // Ganztägig: keine Uhrzeit (sonst stünde dort »00:00 – 23:59 Uhr«)
        if (start && !ev.ganztags) {
            zeitStr = formatZeit(start);
            if (ende && formatZeit(ende) !== '00:00') {
                zeitStr += ' – ' + formatZeit(ende) + ' Uhr';
            } else {
                zeitStr += ' Uhr';
            }
        }

        var infoHtml =
            '<div class="tm-va-datum">'   + escapeHtml(datumStr) + '</div>'
            + (zeitStr ? '<div class="tm-va-uhrzeit">' + escapeHtml(zeitStr) + '</div>' : '')
            + '<div class="tm-va-titel">'   + escapeHtml(ev.titel)  + '</div>';

        // Hilfsfunktion: Klassen-Variante setzen
        function setVariant(variant) {
            el.classList.remove('tm-va-slide--portrait', 'tm-va-slide--landscape',
                'tm-va-slide--keinbild', 'tm-va-slide--oben', 'tm-va-slide--mittig');
            el.classList.add('tm-va-slide--' + variant);
        }

        if (!ev.bild_url) {
            setVariant('keinbild');
            el.innerHTML = '<div class="tm-va-info">' + infoHtml + '</div>';
            return;
        }

        var glowUrl = ev.bild_url.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        var glowHtml = '<div class="tm-va-bild-glow" style="background-image:url(\'' + glowUrl + '\')"></div>';
        var imgHtml  = '<img alt="" src="' + escapeHtml(ev.bild_url) + '">';
        var infoBox  = '<div class="tm-va-info">' + infoHtml + '</div>';

        // Bildmaße: aus dem Proxy, sonst nach img.onload nachgemessen
        var bw = ev.bild_breite || 0;
        var bh = ev.bild_hoehe  || 0;
        var aktuell = null;

        // px: Bildhöhe (oben) bzw. Rahmenbreite (mittig), aus der Messung
        function applyLayout(variant, px) {
            var schluessel = variant + (px ? ':' + px : '');
            if (schluessel === aktuell) { return; }
            aktuell = schluessel;
            setVariant(variant);
            if (variant === 'portrait') {
                el.innerHTML = '<div class="tm-va-bild">' + glowHtml + imgHtml + '</div>' + infoBox;
            } else if (variant === 'oben') {
                // Breites Bild im schmalen Container: Bild oben in voller
                // Breite, Text im freien Platz darunter
                el.innerHTML = '<div class="tm-va-bild" style="height:' + px + 'px">'
                    + glowHtml + imgHtml + '</div>' + infoBox;
            } else if (variant === 'mittig') {
                // Schmales Bild im breiten Container: alles wie im schmalen
                // Container, nur als Rahmen in Bildbreite mittig gesetzt;
                // links/rechts bleibt der Glow
                el.innerHTML = '<div class="tm-va-bild">' + glowHtml + '</div>'
                    + '<div class="tm-va-rahmen" style="width:' + px + 'px">'
                    + imgHtml + '<div class="tm-va-overlay"></div>' + infoBox + '</div>';
            } else {
                el.innerHTML = '<div class="tm-va-bild">' + glowHtml + imgHtml + '</div>'
                    + '<div class="tm-va-overlay"></div>' + infoBox;
            }
            if (!(bw && bh)) {
                var img = el.querySelector('img');
                if (img) {
                    img.onload = function () {
                        if (img.naturalWidth && img.naturalHeight) {
                            bw = img.naturalWidth;
                            bh = img.naturalHeight;
                            waehleLayout();
                        }
                    };
                }
            }
        }

        // Anordnung aus Bild- UND Containerform. Ohne messbaren Container
        // (vor dem Einhängen) gilt die reine Bildform wie früher.
        function waehleLayout() {
            var o = orientierung(bw, bh);
            if (!o) { applyLayout('landscape'); return; }
            if (o === 'portrait') { applyLayout('portrait'); return; }

            var cw = el.clientWidth, ch = el.clientHeight;
            if (!cw || !ch) { applyLayout('landscape'); return; }

            var rel = (bw / bh) / (cw / ch);
            if (rel >= FORM_FAKTOR) {
                // Platz unter dem Bild muss für Datum/Uhrzeit/Titel reichen,
                // sonst bleibt es beim Text auf dem Bild
                var frei = ch - cw * bh / bw;
                if (frei >= OBEN_MIN_TEXT_PX) {
                    applyLayout('oben', Math.round(cw * bh / bw));
                } else {
                    applyLayout('landscape');
                }
            } else if (rel <= 1 / FORM_FAKTOR) {
                applyLayout('mittig', Math.round(ch * bw / bh));
            } else {
                applyLayout('landscape');
            }
        }

        waehleLayout();
        // Nach dem Einhängen ins DOM (Engine-Hook onMount) mit echter
        // Containergröße neu entscheiden. Während der unsichtbaren
        // Settle-Phase, daher kein sichtbares Umspringen.
        el._vaNachMount = waehleLayout;
    }

    window.TanzschuleModule.veranstaltung = {
        getSlides: function (settings, inhalte, fertig) {
            settings = settings || {};

            var basis     = window.BACKEND_BASE || '';
            var anzahl    = (settings.anzahl != null) ? parseInt(settings.anzahl, 10) : 5;
            var dauerSek  = (settings.anzeige_dauer_sek > 0) ? parseInt(settings.anzeige_dauer_sek, 10) : 10;
            var uebergang = settings.uebergang === 'none' ? 'none' : 'fade';

            // Status-/Fehler-Slide (Design-Entscheidung: Ausfälle sind am
            // Monitor sichtbar, keine stumm übersprungene Instanz)
            function statusSlide(text, istFehler) {
                var el = document.createElement('div');
                el.className = 'tm-modul-veranstaltung';
                el.style.cssText = 'width:100%;height:100%;';
                el.innerHTML = '<div class="' + (istFehler ? 'tm-va-status tm-va-fehler' : 'tm-va-leer') + '">'
                    + escapeHtml(text) + '</div>';
                return { el: el, dauerSek: dauerSek };
            }

            var url = basis + '/proxies/veranstaltungen.php?anzahl=' + anzahl;

            // Kategorie-Filter: gespeichert als JSON-String "[8,10]" oder ""
            // (= alle). Gefiltert wird serverseitig im Proxy.
            var kategorien = [];
            try { kategorien = JSON.parse(settings.kategorien || '[]'); } catch (e) {}
            if (Array.isArray(kategorien) && kategorien.length > 0) {
                url += '&kategorien=' + encodeURIComponent(kategorien.join(','));
            }

            fetch(url, { cache: 'no-store' })
                .then(function (r) { return r.json(); })
                .then(function (data) {
                    if (data.error) {
                        fertig([statusSlide(data.error, true)]);
                        return;
                    }

                    var events = data.events || [];
                    if (events.length === 0) {
                        fertig([statusSlide('Keine kommenden Veranstaltungen', false)]);
                        return;
                    }

                    fertig(events.map(function (ev) {
                        var el = document.createElement('div');
                        el.className = 'tm-modul-veranstaltung tm-va-slide';
                        el.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;';
                        renderSlide(el, ev);
                        return {
                            el: el, dauerSek: dauerSek, uebergang: uebergang,
                            // Handy: wie in der halben Spalte am TV, verkleinert
                            buehne: true, buehneBild: ev.bild_url || null,
                            onMount: function () {
                                // Größe steht nicht zwingend im ersten Frame →
                                // bis zu 20× im 50-ms-Takt nachmessen
                                var n = 0;
                                (function versuche() {
                                    if (!el._vaNachMount) { return; }
                                    if (el.clientWidth && el.clientHeight) { el._vaNachMount(); return; }
                                    if (++n < 20) { setTimeout(versuche, 50); }
                                })();
                            }
                        };
                    }));
                })
                .catch(function () {
                    fertig([statusSlide('Veranstaltungen konnten nicht geladen werden.', true)]);
                });
        }
    };
})();
