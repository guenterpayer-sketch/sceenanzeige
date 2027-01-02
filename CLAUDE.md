# Projektdokumentation: Tanzschule Monitor-System

> **🛑 Arbeitsanweisung:** Erst nachdenken/vorschlagen/Rückfragen stellen —
> **keine Datei erstellen, ändern oder Code schreiben, bevor der Nutzer
> explizit „GO" sagt.** Lesen/Prüfen jederzeit ok.

> **📦 Lieferung läuft über Git/CI-CD** (seit Schritt 15): Entwicklung auf
> **dem Branch, den die Session zugewiesen bekommt** (`claude/…`) → Push deployt
> automatisch auf Staging → Merge nach `main` deployt auf Live.
> **Kein Branch-Umschalten nötig:** seit Schritt 31 deployt *jeder*
> `claude/**`-Branch nach Staging; Live hängt weiterhin ausschließlich an `main`.
> **Keine ZIP mehr als Standard** — sie öffnet einen zweiten, manuellen Pfad an
> Git vorbei.
> ZIP nur **auf ausdrückliche Anfrage** (z.B. Hotfix per FTP, wenn die CI/CD
> ausfällt): korrekte Ordnerstruktur, entpackbar direkt im Stammordner der
> jeweiligen Domain, nur die tatsächlich geänderten Dateien.

> **⚠️ config.php:** Wird `config.php` geändert, den Nutzer explizit warnen —
> die Datei enthält echte Zugangsdaten (DB, Passwörter, API-Keys) und darf
> **nie** in eine Liefer-ZIP gepackt werden.

---

## 1. Übersicht

Digitales Monitor-Signage-System für eine Tanzschule. Zentrales Backend
(`screen.tcpayer.de`) + schlanke Saal-Monitor-Frontends (`saalN.tcpayer.de`)
im Vollbild-Kiosk-Modus. Module: `uhrzeit`, `bild`, `ankuendigung`,
`stundenplan`, `fret`, `veranstaltung`, `video`. Ticker läuft als eigenständiges Footer-System.

**Hosting:** all-inkl (PHP 8 + MySQL). Kein Node.js, kein Docker.

| System | Was | Modul | Zugangsdaten |
|---|---|---|---|
| **FRET** | Musiksoftware; Songanzeige je Saal | `fret` | `FRET_SCHOOL_ID` + Computer-UUID |
| **Nimbuscloud** | Tanzschulverwaltung; Stundenplan | `stundenplan` | `NC_API_KEY` (schulweit) |
| **tcpayer.de** | Homepage; Veranstaltungskalender (WP-Plugin »TC Veranstaltungen«) | `veranstaltung` | kein Key (öffentliche WP REST-API `tcp-events/v1`) |

Beide Systeme sind vollständig unabhängig — getrennte Proxys, getrennte Keys.

---

## 2. Hosting-Struktur

```
screen.tcpayer.de    → Backend / Admin
saal1.tcpayer.de     → Monitor Saal 1  (eigener Ordner im all-inkl KAS)
saal2.tcpayer.de     → Monitor Saal 2
saal3.tcpayer.de     → Monitor Saal 3  (beliebig erweiterbar)
musik.tcpayer.de     → Mobil-Ansicht für Gäste (Songanzeige, gestapelte Spalten)
```

> **⚠️ all-inkl: `/icons/` ist serverweit belegt.** Der Pfad ist auf allen
> Domains per Apache-Alias auf die Standardsymbole des Servers umgeleitet
> (`/icons/folder.gif` liefert 200). Eigene Dateien in einem Ordner `icons/`
> werden hochgeladen, sind aber nie erreichbar (404). **Keinen Ordner `icons/`
> anlegen** — die PWA-Icons liegen deshalb in `app-icons/` (Schritt 39).

Bilder: zentral über `screen.tcpayer.de/uploads/`. Jedes Saal-Frontend kennt
nur seine eigene `SAAL_ID`. Zielauflösung: **Full-HD (1920×1080)**.

---

## 3. Technologie-Stack

| Schicht | Technologie |
|---|---|
| Backend | PHP 8 + MySQL |
| Proxys | PHP (NC-Key + FRET-schoolId bleiben serverseitig) |
| Monitor-Frontend | HTML + Vanilla JS, Vollbild/Kiosk-Modus |
| Hosting | all-inkl, je Subdomain ein Ordner |

---

## 4. Plugin-/Modul-System

Neuer Inhaltstyp → Ordner in `/modules/` + Eintrag in `registry.php`.
Neues Layout → Ordner in `/layouts/` + Eintrag in `registry.php`.
**Kein bestehender Code muss angefasst werden.**

```
screen.tcpayer.de/
├── modules/
│   ├── registry.php
│   ├── bild/          (module.json, backend.php, frontend.js)
│   ├── stundenplan/
│   ├── ankuendigung/
│   ├── uhrzeit/
│   └── fret/
├── layouts/
│   ├── registry.php
│   ├── 1-spaltig/     (layout.json, template.html)
│   ├── 2-spaltig-60-40/
│   ├── 2-spaltig-50-50/
│   └── 3-spaltig-gleich/
├── proxies/
│   ├── nc.php              (NC Legacy-API, Key serverseitig)
│   ├── fret.php            (FRET, schoolId serverseitig)
│   └── veranstaltungen.php (WP-Plugin »TC Veranstaltungen«, tcp-events/v1, kein Key)
└── uploads/
```

---

## 5. Datenmodell: Drei Ebenen

```
Modul-Typ (Code)  →  Modul-Instanz (Bibliothek)  →  Playlist-Eintrag
 z.B. „bild"          z.B. „Veranstaltung"            Playlist „Abend" → Spalte 1
                       (wiederverwendbar)               → Instanz „Veranstaltung"
```

Generische Felder auf Eintrags-/Instanz-Ebene:

| Feld | Ebene | Bedeutung |
|---|---|---|
| `aktiv` | Instanz + Eintrag | Pausieren ohne Löschen |
| `gueltig_bis` | Eintrag | Ablaufdatum (NULL = unbegrenzt); kein Wochentag/Uhrzeit-Muster |

Bilder werden zentral in `mediathek` verwaltet (SHA-256-Duplikaterkennung);
`modul_instanz_inhalte.mediathek_id` verweist darauf.

---

## 6. Playlists (Hauptfläche)

Playlist = Layout (1–3 Spalten, Breiten frei in %) + Modul-Instanzen je Spalte.
**Zeitplanung liegt beim Monitor** (Abschnitt 8/12, `monitor_zeitplan`).

**Module:**

| Modul-ID | Beschreibung |
|---|---|
| `bild` | Rotierende Bilder aus der Mediathek, je Eintrag `gueltig_bis` |
| `ankuendigung` | Text + optionales Bild, je Eintrag `gueltig_bis` |
| `stundenplan` | NC Legacy-API `/timetable/data` |
| `uhrzeit` | Live Uhrzeit + Datum |
| `fret` | Aktuell laufender Song (Polling via `proxies/fret.php`) |
| `veranstaltung` | Kommende Veranstaltungen von tcpayer.de (WP-Plugin »TC Veranstaltungen«, REST-API `tcp-events/v1`) |
| `video` | Rotierende Videos: eigene Uploads (mp4/webm via Videothek) oder Embed-Links (YouTube/PeerTube) |

`community` zurückgestellt (würde sensibleren Stammdaten-Key brauchen).

**Layouts:**

| Layout-ID | Spalten |
|---|---|
| `1-spaltig` | 1 × 100 % |
| `2-spaltig-60-40` | 60 / 40 % |
| `2-spaltig-50-50` | 50 / 50 % |
| `3-spaltig-gleich` | je ~33 % |

Header (Uhrzeit/Datum) + Footer (Ticker) optional ein-/ausblendbar pro Playlist.

---

## 7. Ticker (Footer) — eigenständiges System

**Kein Modul, kein Teil der Playlist.** Bei mehreren gleichzeitig aktiven
Tickern werden alle Texteinträge **gemischt** (keine Priorität — anders als
bei Playlists). Inhalt: nur manuell erfasster Text.

Verwaltung: Bereich „Ticker" (Inhalt/Textzeilen) + Bereich „Monitore →
Zeitplan" (wann/wo der Ticker läuft, ohne Priorität).

---

## 8. Datenbankstruktur

```sql
monitore                id, name, subdomain
einstellungen           monitor_id, nc_api_key_stundenplan, nc_api_key_stammdaten, song_api_url
modul_instanzen         id, modul_typ, name, einstellungen (JSON), aktiv
mediathek               id, dateiname, original_name, datei_hash (UNIQUE), breite, hoehe, hochgeladen_am
modul_instanz_inhalte   id, modul_instanz_id, mediathek_id, text, reihenfolge, dauer_sek, gueltig_bis, aktiv
playlists               id, ordner_id (NULL=ohne Ordner), name, aktiv, archiviert
playlist_ordner         id, name (UNIQUE), erstellt_am      -- Migration 15, Muster mediathek_ordner
playlist_layout         id, playlist_id, spalten_anzahl, spalte1_breite, spalte2_breite, spalte3_breite,
                        header_uhrzeit, footer_ticker
playlist_spalten_inhalte  id, playlist_id, spalte, reihenfolge, modul_instanz_id, layout_override
monitor_zeitplan        id, monitor_id, playlist_id, wochentage,
                        von_uhrzeit (NULL=Fallback), bis_uhrzeit (NULL=Fallback), prioritaet
monitor_termine         id, monitor_id, playlist_id, datum_von, datum_bis,
                        von_uhrzeit (NULL=ganztags), bis_uhrzeit, prioritaet, dauer_sek
                        -- Kalender-Ebene (Schritt 29): sticht monitor_zeitplan aus
ticker_playlists        id, name, aktiv
ticker_eintraege        id, ticker_playlist_id, text, reihenfolge, dauer_sek
ticker_zeitplan         id, monitor_id, ticker_playlist_id, wochentage,
                        von_uhrzeit (NULL=Fallback), bis_uhrzeit (NULL=Fallback)
                        -- KEIN prioritaet — mehrere aktive Ticker werden gemischt
```

---

## 9. Nimbuscloud-Anbindung

Aktiv: **`POST /timetable/data`** (Legacy-API).
- Basis-URL: `https://tanzcenter-payer.nimbuscloud.at/api/json/v1`
- Auth: POST-Parameter `apikey` (**nicht** Header `X-API-Key`)
- Key: `NC_API_KEY` in `config.php` (schulweit, serverseitig)
- Vollständige Doku (Parameter, Felder, Codebeispiel): `NC_Legacy_API_Stundenplan.md`

Zwei getrennte Keys: `nc_api_key_stundenplan` (aktiv) + `nc_api_key_stammdaten`
(zurückgestellt, community-Modul). Niemals im selben Proxy verwenden.

---

## 10. Monitor-Frontend

Kiosk-Vollbild, kennt nur eigene `SAAL_ID`. Refresh alle ~60 Sek.,
FRET-Polling 5–10 Sek., Ticker unabhängig.

```
1. monitor_zeitplan → welche Playlist gilt jetzt? (Wochentag + Uhrzeit + Priorität)
2. Layout rendern (Spaltenanzahl + Breiten)
3. Pro Spalte: Modul-Instanzen laden + unabhängig rotieren
4. Header (Uhrzeit) falls aktiviert
5. ticker_zeitplan → alle aktiven Ticker sammeln (KEINE Priorität)
   → Texteinträge zusammenführen + gemischt im Footer durchlaufen
```

---

## 11. Backend-Bereiche

| Bereich | Funktion |
|---|---|
| Übersicht (Dashboard) | `dashboard.php` — Startseite: je Monitor „was läuft JETZT" (Playlist/Ticker/nächster Wechsel) + Schnellzugriffe; nutzt die zentrale Auswahl-Logik in `Monitor.php` |
| Bibliothek | Modul-Instanzen anlegen/verwalten (Mediathek-Bild-Picker) |
| Playlists | Layout + Spalten-Inhalte + Vorschau-Button je Kachel |
| Ticker | Ticker-Playlists + Textzeilen |
| Monitore | Anlegen (Name, Subdomain) + Zeitplan je Monitor (Playlist + Ticker, mit ↑/↓-Sortierung) |
| Live-Vorschau | iFrame-Simulation eines Monitors (live, via saalN.tcpayer.de) |
| Playlist-Vorschau | `playlist-preview.php` — Monitor-Rendering einer einzelnen Playlist (ohne Zeitplan) |

---

## 12. Architektur-Entscheidungen

- Monitor-zentrische Zeitplanung: `monitor_zeitplan` (Priorität) + `ticker_zeitplan` (keine Priorität)
- Uhrzeit optional: leer = dauerhaft/Fallback, wird von Einträgen mit Uhrzeit überschrieben
- Playlist-Überschneidung: höchste **Priorität** gewinnt
- Ticker-Überschneidung: **Mischung**, keine Priorität
- Stundenplan: Legacy-API `/timetable/data` (Direct-DB-Access verworfen: 401)
- FRET `schoolId` → nur `config.php` (`FRET_SCHOOL_ID`), niemals in Modul-Instanz-Einstellungen
- NC-Keys: `nc_api_key_stundenplan` (aktiv), `nc_api_key_stammdaten` (zurückgestellt)
- `community`-Modul zurückgestellt (Datenschutz/Stammdaten-Key)
- Mediathek: SHA-256-Duplikaterkennung; `mediathek_id` statt Dateiname in Inhalten
- `aktiv` auf Instanz- UND Eintrags-Ebene; `gueltig_bis` auf Eintrags-Ebene
- Layout an Playlist gebunden, nicht am Monitor/Saal
- Zielauflösung: Full-HD 1920×1080
- **CORS:** zentral per `.htaccess` (`Header set Access-Control-Allow-Origin "*"`); keine PHP-seitigen CORS-Header in Proxys
- **Ticker:** läuft global unabhängig von Playlist-Rotation; `doRender()` steuert nur Sichtbarkeit (show/hide); Neustart nur bei geänderten Einträgen
- **Proportionale Spalten-Synchronisation:** längste Spalte = Master-Zyklus; kürzere Spalten + deren Inhalte werden proportional skaliert (`skaliereMod()`). `modulAnzeigeDauer()` summiert `inhalte[].dauer_sek` wenn vorhanden; sonst `einstellungen.anzeige_dauer_sek`. Sonderfall `veranstaltung`: keine DB-Inhalte, Events aus externer API → Gesamtdauer = `anzahl × anzeige_dauer_sek`.
- **"Refresh Monitore"-Button:** Feld `reload_at DATETIME` in `monitore`; `Monitor::triggerReloadAlle()` setzt `NOW()`; `monitor.js` erkennt Änderung beim nächsten Poll → `location.reload()`; Migration: `sql/migration_reload_at.sql`
- **TV-Skalierung:** Google TV rendert trotz Full-HD-Display mit 1280×720 Viewport und ignoriert `<meta name="viewport" content="width=1920">`. Fix: Inline-Script in `saalN/index.html` — misst `window.innerWidth`, setzt `#tm-wrapper` auf 1920×1080 fix und skaliert via `transform: scale(innerWidth/1920)`. Greift nur wenn Breite < 1920px, skaliert nur nach Breite (nicht Höhe) um Rand-Artefakte zu vermeiden.
- **FRET Fortschrittsbalken (überarbeitet gegen Springen + Uhr-Abhängigkeit):** `requestAnimationFrame` (kein `setInterval`-Drift). Kern ist EIN absoluter Endzeitpunkt `bar.endeAm` (lokale `Date.now()`-Basis, ms) statt „Rest + Empfangszeit"; rAF rechnet `restSek = (endeAm - Date.now())/1000`, `anteil = 1 - restSek/dauer`. **Anti-Springen:** Der Anker wird NICHT bei jedem Poll neu gesetzt — nur bei Songwechsel, besserer Quelle oder echter Korrektur (`|kandidat - endeAm| > ANKER_TOLERANZ_MS`, 1500 ms); dadurch kein Sprung durch Netz-Jitter. **Quellen-Priorität:** `remainingSeconds` (Quelle `'rs'`, taktunabhängig) schlägt `startTime` (`'start'`, hängt an der Client-Uhr); `'start'` ersetzt nie ein bestehendes `'rs'` im selben Song. **Uhr-Problem gelöst serverseitig:** FRETs eigener `remainingSeconds` ist unzuverlässig (teils null, teils VERALTET — bleibt per Live-Test über mehrere Polls konstant, obwohl der Song läuft). Der Proxy `proxies/fret.php` berechnet `remainingSeconds` in `song_aufbereiten()` daher IMMER aus `startTime`+`duration` gegen die NTP-korrekte **Server**-Uhr neu (`microtime(true) - strtotime(startTime)`, nur `position 0`, `max(0, duration - elapsed)`) und überschreibt FRETs Wert → der Client bekommt einen stets frischen, taktunabhängigen Wert und muss nicht gegen die (bei Google-TV oft falsche) Client-Uhr rechnen. **Zukunftssicher:** fällt `startTime` künftig weg (wenn FRET `remainingSeconds` verlässlich macht), greift der Override nicht mehr und FRETs Wert wird durchgereicht — kein Umbau nötig. Pause/kein Song → Einfrieren (kein Reset). Songwechsel via `songId` (Fallback `title|artist`) → Balken auf 0. `transition: width` in CSS entfernt (kollidiert mit rAF). **Songwechsel-Settling:** FRET meldet nach einem Wechsel kurz den neuen Titel mit der ALTEN `startTime` → `remaining ≈ 0` → Balken fälschlich voll. Guard: solange `bar.gesettled=false` und `elapsed > 30s` bei einem frischen Song, wird der Wert verworfen, der Balken bleibt auf 0 und es wird alle 2 s nachgepollt (max. 6×, dann best effort „Song beginnt jetzt"). „Immer ankern"-Regel nutzt `bar.ankerSongId !== songId` (nicht `istWechsel`), damit der erste plausible Wert nach dem Settling auch verankert wird. **Event-Nachladen am Songende:** erreicht der Balken 0, wird nach 1,5 s ein Extra-Poll ausgelöst (`planeNachpoll`) → neuer Song erscheint sofort statt nach bis zu einem vollen Poll-Intervall. Beide Extra-Poll-Timer in `destroy` aufgeräumt.
- **Browser-Cache dynamischer Module:** `module-loader.js` hängt `?v=Date.now()` an jede `frontend.js`-URL → Cache immer umgangen, kein manuelles Leeren nötig.
- **Stundenplan Standort-Filter:** `location_ids` (JSON-String `"[1,3]"` oder `""`) in `modul_instanzen.einstellungen`; `proxies/nc-locations.php` ruft `POST /data/locations` (Stammdaten, gleicher `NC_API_KEY`) ab und liefert `[{id, name, rooms:[{id,name}]}]`; `nc.php` filtert serverseitig nach `locationId` (camelCase String! nicht `location_id`). Admin-Editor: Checkboxen je Standort, abhängiges Saal-Dropdown.
- **Stundenplan Saal-Filter:** `room_id` (int, 0 = alle) in Einstellungen; `nc.php` filtert nach `room_id`/`roomId` (camelCase-Fallback); Saal-Dropdown im Admin zeigt nur Säle der angehakten Standorte.
- **Stundenplan responsive Schrift:** `.tm-spalte { container-type: inline-size }` + `@container (max-width: 700px)` in `monitor.css` → 22px in 3-Spalten-Layout, 32px in 1/2-Spalten.
- **Stundenplan feste Kartenhöhe:** `requestAnimationFrame` in `frontend.js` misst `tm-sp-cards.clientHeight` nach dem Rendern und setzt jede Karte auf `floor((totalH - gap*(anzahl-1)) / anzahl)` px → `flex: 0 0 Xpx`. Verhindert riesige Karten wenn weniger Kurse als konfigurierte Maximalanzahl vorhanden. Die Messung wiederholt sich bis zu 20× im 100-ms-Takt, bis eine Höhe > 0 messbar ist (nach einem Reload steht das Layout nicht zwingend im ersten Frame).
- **⚠️ Stundenplan Abruf-Strategie (Schritt 30) — Anzeige und API-Abruf sind getrennt:** Die **Anzeige** rechnet jede Minute lokal aus den bereits geholten Daten neu (beendete Kurse raus, „aktuell"-Balken wandert) — **kein API-Abruf**; neu geschrieben wird nur bei tatsächlich geändertem HTML (`letztesHtml`-Vergleich gegen Flackern). Ein **API-Abruf** passiert nur beim Seitenaufbau (= „Monitore neu laden"), beim Datumswechsel um Mitternacht und als Retry nach einem Fehler (15/30/60 s, danach alle 10 min). Grund: Das NC-Kontingent ist pro Monat begrenzt. **Zwei Cache-Ebenen:** (1) im Browser modulweit je Abfrage-URL bis Mitternacht + In-flight-Dedup — fängt vor allem den Refetch pro Rotationsrunde ab, den `sammleSpaltenSlides` auslöst, wenn der Stundenplan mit anderen Modulen in einer Spalte steht; (2) serverseitig in `includes/NcCache.php`. **Regel: keine neue Abruf-Stelle für `nc.php` bauen, ohne beide Ebenen zu berücksichtigen.**
- **NC Server-Cache (`includes/NcCache.php`) — drei Ebenen gegen das Kontingent:** **(1) Erfolge** — die **rohe** Antwort wird bis Mitternacht in `cache/` abgelegt (Fallback `sys_get_temp_dir()`, wenn nicht beschreibbar; `.htaccess` sperrt den Ordner). Schlüssel = **nur** die API-Parameter (`timetable_<datum>_<days>` bzw. `locations`), **nicht** Standort-/Saal-Filter — die filtert `nc.php` erst danach über die gecachten Daten. Dadurch teilen sich alle Säle und alle Modul-Instanzen **einen** Abruf pro Tag. **(2) Fehler** (`schreibeFehler`/`leseFehler`, TTL `FEHLER_TTL_SEK` = 10 min) — antwortet NC mit einem Fehler, wird auch das gemerkt. Ohne dieses Negativ-Gedächtnis ging **jeder** Retry der Monitore (`stundenplan/frontend.js`: 15/30/60 s, danach alle 10 min, **pro Instanz und pro Monitor**) als echter API-Aufruf raus — ausgerechnet dann, wenn das Kontingent ohnehin am Limit ist (Messung: 5 Anfragen → 5 Aufrufe, jetzt 1). **(3) Sperre** (`sperreHolen`/`sperreFreigeben`, `flock`, max. 12 s Wartezeit) — um Mitternacht laufen alle Caches gleichzeitig ab und jeder Monitor stellt im selben Moment fest, dass er selbst holen muss; die Sperre lässt den ersten gehen, die übrigen nehmen dessen Ergebnis (Messung: 8 parallele Anfragen → 1 Aufruf). Kommt die Sperre nicht zustande, wird trotzdem geholt — lieber ein Abruf zu viel als ein leerer Monitor. `lese()` liest den alten Feldnamen `events` weiterhin mit, damit ein Deploy nicht alle bestehenden Cache-Dateien entwertet. Invalidierung ausschließlich über `admin/reload_trigger.php` (»Monitore neu laden« → `NcCache::leeren()`, räumt Daten **und** gemerkte Fehler weg — das ist der Notausgang aus der Schonfrist). **Bewusst KEIN `?frisch=1`-Parameter:** `proxies/nc.php` ist ohne Login erreichbar, ein Cache-Bypass von außen könnte das Kontingent leerrufen. `nc.php` liefert zusätzlich die Diagnosefelder `quelle` (`api`/`cache`) und `stand` — das Frontend wertet sie nicht aus.
- **`proxies/nc-locations.php` nutzt denselben Cache:** Standorte/Säle ändern sich praktisch nie, der Aufruf lief aber bei **jedem** Öffnen einer Stundenplan-Instanz im Admin erneut los (`instanz.js`). Jetzt Tages-Cache + Negativ-Gedächtnis + Sperre wie `nc.php`. Neu angelegte Säle erscheinen spätestens am Folgetag, sofort über »Monitore neu laden«.
- **API-Protokoll (`includes/NcProtokoll.php` + `admin/nc-protokoll.php`):** Hält **jeden echten** NC-Netzabruf fest (Zeit, Endpunkt, HTTP, Dauer, Ergebnis, Herkunfts-Host, Hinweis) — eine Tab-getrennte Zeile je Aufruf, eine Datei je Monat im Cache-Verzeichnis (`nc_protokoll_YYYY-MM.log`, 6 Monate Aufbewahrung). **Aus dem Cache bediente Anfragen stehen bewusst NICHT drin** — sie kosten kein Kontingent und würden die Datei fluten; eine Protokollzeile entspricht damit genau einer Zeile im NC-Debug-Log. Grund für die Seite: Im Debug-Log der Nimbuscloud stehen die Aufrufe **aller** Verbraucher der Schule nebeneinander (ein fremdes System ruft dort `/music/info` und `/timetable/data` im Sekundentakt ab) — ohne eigene Zählung ist der Anteil der Monitore nicht bestimmbar. Das Protokoll überlebt »Monitore neu laden« (anderes Dateimuster als der Cache). Nav-Punkt »API-Protokoll«, nur für Admins.
- **⚠️ Das Monitor-System ruft NICHT `/music/info` auf:** Die Songanzeige geht ausschließlich an FRET (`FRET_API_BASE`, `fret-api.azurewebsites.net`) über `proxies/fret.php` — ein anderer Host, andere Zugangsdaten, taucht im NC-Log nie auf. `/music/info` hängt in der NC-Spec (`nimbuscloud-openapi.yaml`) an der eigenen Berechtigung `ZZLegacyZZOther_ApiKey_Music`, die unser Key nicht braucht. Unsere einzigen beiden NC-Endpunkte sind `POST /timetable/data` und `POST /data/locations`.
- **Engine-Watchdog (`MODUL_WATCHDOG_MS` = 15 s):** `sammleSpaltenSlides` wartet auf **alle** Module einer Spalte — meldet sich eines nie (hängender Fetch ohne Timeout, Skriptfehler), bliebe die ganze Spalte dauerhaft leer. `sammleModulSlides` bricht deshalb nach 15 s ab und lässt die Spalte ohne dieses Modul weiterlaufen; ein Einmal-Guard verhindert zusätzlich, dass ein Modul `fertig()` doppelt ruft. **Regel für Module: `fertig()` MUSS in jedem Pfad gerufen werden — auch im Fehler- und Timeout-Fall.**
- **Ticker Schriftgröße / Footer-Höhe:** 30 px Schrift (war 22 px), Footer-Höhe 70 px (war 58 px). Hardcodierter Animations-Wert in `monitor.js` (`footerEl.style.height`) muss bei Änderung mitgepflegt werden.
- **Playlist-Vorschau:** `admin/playlist-preview.php` — standalone HTML-Seite (kein admin_header/footer), lädt Playlist per `?id=X` direkt aus DB, rendert Monitor-Layout mit `TanzschuleLoader.render()`, kein Polling. Wird via `adm-vorschau-btn`-Mechanismus (iFrame-Modal in `layout.php`) aus den Playlist-Kacheln geöffnet. Ticker wird angezeigt wenn `footer_ticker` aktiv — lädt alle aktiven `ticker_eintraege` ohne Zeitplan-Filter, `startTicker`-Logik inline im Script.
- **Modul-Instanz mehrfach in Playlist (Schritt 22):** Dieselbe `modul_instanz_id` darf mehrfach in einer Spalte stehen (Muster A → B → A → C) und auch über Spalten hinweg beliebig oft. DB hat keinen UNIQUE-Constraint, `Playlist::speichern` macht DELETE+INSERT ohne Deduplizieren, `sammleSpaltenSlides` in `monitor.js` iteriert stur über das Array — jede Vorkommnis wird eine eigene Slide-Sequenz. Das `data-mid`-Attribut im Editor bleibt informativ (schadet nicht, dass es mehrfach vorkommt); die früheren Duplikat-Checks in `fuegeEinSpalte` + `drop`-Handler sind entfernt.
- **Modul-Crossfade (`rotateModule`) — Overlay-Dissolve + Settle (Schritt 19):** Neuer Container rendert `MODUL_SETTLE_MS` (800 ms) unsichtbar vor (analog Playlist-`SETTLE_MS`; verhindert einblendende „Lade…"-Texte und mitten im Fade reinploppende Bilder), dann Overlay-Fade 1500 ms: neuer Container blendet **über** den alten ein, alter bleibt bei `opacity:1` und wird erst nach dem Fade entfernt (kein simultanes Kreuzblenden — das erzeugte „Dip to Black"). `.tm-modul-container` hat deckenden Hintergrund `#0a0a0a` (= Seitenhintergrund) → echter Dissolve, kein Durchscheinen durch Letterbox-Ränder/halbtransparente Flächen (Stundenplan-Karten sind nur `rgba(255,255,255,0.1)`), kein Pop beim Entfernen. Beim Wechselstart wird nur `_tmTimeout` des alten Containers eingefroren (Slide-Rotation stoppt); Live-Intervalle (Uhr, FRET-Poll, Video-Player) laufen bis zum Entfernen weiter — volles `cleanupModulContainer` erst dort (würde sonst den YT-Player sofort zerstören). **Regel für Module:** innere Opacity-Transitions erst per rAF NACH dem ersten Render setzen (sonst multiplikative Opacity mit dem äußeren Fade: 0.5 × 0.5 = 0.25 → wirkt wie harter Schnitt); umgesetzt in `bild` + `ankuendigung`; `veranstaltung` trägt noch das alte Muster, wird durch die Settle-Phase maskiert.
- **Slide-Engine (Schritt 20, alle Etappen umgesetzt):** Trennung Inhalt/Präsentation — Module liefern nur noch Slides (`getSlides(settings, inhalte, fertig)` → `[{el, dauerSek, uebergang, meldetEnde, onMount, destroy}]`), die Engine (`monitor.js`) besitzt alle Übergänge/Timer/Cleanup. Alle 7 Module portiert, Adapter entfernt. `onMount` = Hook nach DOM-Einhängen (Video-Player-Start, Stundenplan-Höhenmessung); `meldetEnde` ohne gesetzten `onEnde` (Einzel-Slide) → Modul loopt selbst; Zyklus-Refresh: nach jeder Rotationsrunde sammelt die Engine die Spalten-Slides frisch. `modulAnzeigeDauer` bleibt als synchrone Dauer-Schätzung (Playlist-Timer + Spalten-Skalierung) inkl. veranstaltung-Sonderfall. Export `window.TanzschuleEngine.renderSpalten` + `TM_ENGINE_ONLY`-Guard (genutzt von `playlist-preview.php`). Vollständiges Konzept: `KONZEPT_SLIDE_ENGINE.md`.
- **Uhr-Modul Analog + Hintergrund (Schritt 21):** `darstellung` digital/analog — analog = SVG-Zifferblatt (viewBox 200×200, Ziffern 12/3/6/9 + Striche, Sekundenzeiger `#ad2121`, rote Nabe), Datum darunter; skaliert via `min(70cqw, 44vh, 480px)`. Optionales `hintergrund_bild` (Mediathek-Dateiname in den Settings) + `pill_transparenz` (0.15/0.30/0.45) — Uhr/Datum sitzen auf `rgba(0,0,0,α)`-Pill, Muster wie Ankündigung. Neuer Setting-Typ **`mediathek_bild`** in `ModuleRegistry::renderField` (Hidden-Feld speichert Dateiname) + eigenständiger Picker in `instanz.php` (`setting-bild-overlay`). **Wichtig:** Dieser Block MUSS außerhalb des `if ($hasInhalte)`-Blocks stehen (eigenes `if ($hatSettingBild)`) — sonst greift der Picker nicht bei Modulen ohne Inhalte wie `uhrzeit`.
- **Countdown im Uhr-Modul (Schritt 41):** `darstellung` = `countdown_bloecke` (Tage/Std/Min/Sek als Blöcke, letzte 10 s als große Zahl) oder `countdown_zeile` (schlicht). Settings `countdown_ziel`, `countdown_titel`, `countdown_ende` (`feuerwerk`/`text`/`uhr`), `countdown_endtext` (leer → normale Uhr); Hintergrundbild + Pill wie bei der Uhr. **Zeitbasis ist die Serverzeit, nicht die Geräteuhr:** `proxies/monitor.php` liefert `server_zeit` (ms), `monitor.js` verankert sie bei jedem Poll an `performance.now()`, Module lesen `TanzschuleEngine.jetzt()` (Fallback `Date.now()`). Header-Uhr und normale Uhr nutzen weiterhin die Geräteuhr. Neuer Setting-Typ **`datetime`**: deutsche Ortszeit im Formular, gespeichert als ISO 8601 **mit Offset** (unabhängig von der Geräte-Zeitzone). Neues optionales Feld-Attribut **`nur_bei`** in `module.json` (`{"darstellung": ["…"]}`) blendet Felder im Editor abhängig von einem anderen ein (`instanz.js`; reine Anzeige). Feuerwerk läuft höchstens 10 min nach null (`FEUERWERK_MS`). Einplanung über Mitternacht: siehe Schritt 42 (Silvester als Termin 31.12. 20:00 → 01.01. 01:00).
- **Playlist-Pre-render (`SETTLE_MS = 800`):** Neues Layout rendert 800ms unsichtbar (`opacity:0`, korrekt positioniert `position:absolute;inset:0`) im DOM bevor Crossfade startet — gibt Modulen (Stundenplan-API, Bilder) Ladezeit. `style.cssText` darf nicht verwendet werden — würde `gridTemplateColumns` löschen; stattdessen einzelne Properties setzen. Alte Rotation-Timeouts per `_rotationTimeouts.forEach(clearTimeout)` sofort einfrieren, damit das alte Layout während SETTLE_MS nicht weiterzählt.
- **Pixel-Größen im Playlist-Editor:** Panel neben der schematischen Vorschau (flex-row); berechnet 1920×1080-Basis dynamisch: Header 80 px, Footer 70 px, Spaltenbreiten aus Prozent-Angaben. Wird bei jedem Layout-/Regler-/Checkbox-Wechsel aktualisiert.
- **Admin-JS ausgelagert (Zeitplan):** Die gesamte Editor-Logik von `admin/monitor-zeitplan.php` (Klassisch-Listen, Picker, Wochenkalender) liegt in `assets/js/admin/monitor-zeitplan.js` (filemtime-Cache-Buster). Die PHP-Seite setzt nur noch `window.TM_ZP = {zeitplan, tickerplan, playlists, tickers}` inline. Muster bei Bedarf für `playlist-editor.php`/`instanz.php` wiederholen — große Inline-Script-Blöcke in PHP-Seiten vermeiden.
- **Zeitplan-Sortierung:** ↑/↓-Buttons in jeder Playlist- und Ticker-Zeitplan-Zeile (`monitor-zeitplan.php`); verschiebt Zeilen im DOM, gespeicherte Reihenfolge gilt als Tiebreaker bei gleicher Priorität.
- **Vorschau-Schema feste Breite:** `.adm-vorschau` im Playlist-Editor hat `flex: 0 0 480px; width: 480px` (inline), damit es im flex-row neben dem Pixel-Info-Panel nicht zusammengedrückt wird.
- **Modul `video`:** Zwei Inhaltstypen pro Eintrag: eigene Datei (`video_datei_id` → `video_dateien`-Tabelle, Upload via `admin/videothek.php`) oder Embed-Link (`video_embed_url`, YouTube/PeerTube auto-erkannt). Weiterschaltung event-getrieben via `ended`-Event (kein fester Timer) — YouTube IFrame API (`YT.PlayerState.ENDED`), PeerTube via `postMessage` (`playbackStatusUpdate/ended`). Sicherheits-Timeout: 15 Minuten hardcodiert. Immer stumm (Browser-Autoplay-Pflicht). `dauer_sek` nur Schätzwert für Spalten-Synchronisation. Neue Tabelle `video_dateien` (analog `mediathek`, MIME-Prüfung via `finfo`). Neuer Admin-Menüpunkt „Videos" (`admin/videothek.php`) mit Drag&Drop-Upload, Bearbeiten (Name/Laufzeit via `.adm-bild-edit`-Button wie Mediathek) und Löschen (nur wenn nicht in Verwendung). Unabhängig von Mediathek. Migration: `12_migration_video.sql`. Embed-Typ-Erkennung: `/youtube\.com|youtu\.be/i` → YouTube, `/\/videos\/embed\//i` → PeerTube. YouTube-PlayerVars: `controls=0, modestbranding=1, rel=0, showinfo=0, iv_load_policy=3` (maximale UI-Reduktion via API; CSS-Overlay wäre ToS-Verstoß). **WICHTIG:** `proxies/monitor.php` hat eine eigene SQL-Abfrage für `modul_instanz_inhalte` — dort muss `LEFT JOIN video_dateien` + `video_dateiname`/`video_embed_url` explizit stehen; `ModulInstanz::listInhalte()` allein reicht für den Monitor-Proxy nicht.
- **Modul `veranstaltung`:** Datenquelle seit Schritt 37 ist das eigene WP-Plugin **»TC Veranstaltungen«** auf tcpayer.de (löst »The Events Calendar« ab). Proxy `proxies/veranstaltungen.php` ruft `https://tcpayer.de/wp-json/tcp-events/v1/termine?anzahl=N[&kategorien=8,10]` ab (öffentlich, kein Key, `Cache-Control: max-age=300`). Das Plugin liefert nur kommende **und laufende** Termine (Ende ≥ jetzt), aufsteigend sortiert, Serien als Einzeltermine (je Datum eigene `id`, ab 100000); Antwortfelder `id, titel` (Klartext), `beginn`/`ende` (ISO 8601 mit Offset), `ganztags`, `bild` (`{url, breite, hoehe}` der gelieferten Datei oder `null`), `kategorien` (IDs), optional `url, beschreibung, preis`. Vertrag: `SCHNITTSTELLE_VERANSTALTUNGEN_FUER_MONITOR.md` (lag außerhalb des Repos). **Der Proxy übersetzt ins alte Format**, damit das Modul unverändert blieb: `titel`, `start_date`/`end_date` (**Ortszeit ohne Zone** `YYYY-MM-DD HH:MM:SS` — bewusst, sonst rechnet der Browser in die bei Google TV unzuverlässige Geräte-Zeitzone um), `ganztags` (neu), `bild_url`, `bild_breite`/`bild_hoehe`, `venue` (immer `''`, das Plugin kennt keinen Ort), `beschreibung`. Angezeigt werden nur Datum, Uhrzeit und Titel (kein Venue, keine Beschreibung); bei `ganztags` entfällt die Uhrzeitzeile ganz (sonst »00:00 – 23:59 Uhr«). Datum kompakt: Wochentag zweistellig abgekürzt + Monat als Zahl mit führender Null (`Di, 15.09.2026`) — ausgeschriebene Monatsnamen wie „September" sprengten die Datumszeile und erzwangen Umbrüche. **Adaptives Layout (Schritt 38: nach Bild- UND Containerform):** `bild_breite/bild_hoehe < 0.85` (Hochkant) → `tm-va-slide--portrait` (Bild links 40 %, Text rechts 60 % mit `backdrop-filter: blur(8px)` + `rgba(0,0,0,0.65)`), unabhängig vom Container. Sonst entscheidet `rel = Bildverhältnis / Containerverhältnis` (Container erst im `onMount` messbar, Messung bis 20× im 50-ms-Takt; Entscheidung fällt in der unsichtbaren Settle-Phase): `rel ≥ FORM_FAKTOR` (1,3) **und** mindestens `OBEN_MIN_TEXT_PX` (360 px) frei unter dem Bild → `tm-va-slide--oben` (breites Bild im schmalen Container: Bild oben volle Breite, Höhe inline in px, Text im Platz darunter); `rel ≤ 1/1,3` → `tm-va-slide--mittig` (schmales Bild im breiten Container: sieht aus wie dasselbe Bild im schmalen Container — Rahmen `.tm-va-rahmen` in Bildbreite, inline in px, mittig; Bild, Verlauf und Text nur darin, Text bricht an der Bildbreite um; links/rechts Glow); dazwischen → `tm-va-slide--landscape` (Vollbild + Gradient-Overlay von unten). Grund: Halbbilder (960×930) und Vollbilder (1920×930) laufen in denselben Containern; mit nur der Bildform landete der Text über dem verkleinerten Bild bzw. lief über dessen Rand hinaus. `px` statt CSS `aspect-ratio`, weil die Chrome-Version der Google-TV-Geräte unbekannt ist. Beide Schwellen sind Startwerte, nicht an echten Bildern geeicht. Kein Bild → `tm-va-slide--keinbild` (Text zentriert). Bildmaße fehlen → Fallback landscape, nach `img.onload` nachmessen und Layout ggf. korrigieren. Schriftgrößen: Querformat Datum 60 px, Uhrzeit 52 px, Titel 72 px; Hochkant 46/40/56 px; Kein Bild 68/60/84 px. (Datum/Uhrzeit-Zeile bewusst nur geringfügig kleiner als der Titel.) Datum-Farbe `#e03535` (heller als Markenrot für bessere Lesbarkeit auf dunklem Hintergrund). Starker Text-Schatten `0 2px 14px rgba(0,0,0,0.95)` auf allen Textelementen außer keinbild. `.tm-va-titel` hat `padding-bottom: 12px` damit Unterlängen (g, j, y …) nicht von `-webkit-line-clamp`-Clipping abgeschnitten werden. Landscape Info-Box: `top: 55%; bottom: 0` (Text beginnt bei 55 % der Höhe, wächst nach unten). Gradient: transparent 0–55 %, dann `rgba(0,0,0,0.88)` am unteren Rand. A/B-Crossfade (600 ms) analog zu `ankuendigung`. Einstellungen: `anzahl` (max. 20), `anzeige_dauer_sek`, `uebergang` (fade/none).
- **Veranstaltung Kategorie-Filter (Schritt 36, Quelle angepasst in 37):** Setting `kategorien` (neuer Setting-Typ `wp_kategorie_picker`, Wert JSON-String der Kategorie-**IDs** `"[8,10]"` oder `""` = alle; IDs statt Slugs, weil sie Umbenennungen in WordPress überleben). Admin: Checkboxen in `instanz.js` (Muster Standort-Picker), Liste von `proxies/veranstaltung-kategorien.php` → `includes/VeranstaltungKategorien.php` (`tcp-events/v1/kategorien`, 1 h Datei-Cache `cache/va_kategorien.json`). Gefiltert wird **beim Plugin selbst** (`&kategorien=8,10`, mehrere = ODER) — so stimmt `anzahl` auch nach dem Filtern. Die IDs 8/9/10 sind dieselben wie unter The Events Calendar (gleiche Taxonomie `tribe_events_cat`), gespeicherte Filter passen weiter. Unbekannte IDs ignoriert das Plugin still, sind alle unbekannt → leere Liste (**nicht** alle Termine); der frühere Abgleich `gueltigeIds()` gegen die HTTP-400-Falle von The Events Calendar ist deshalb entfallen. Bleibt nach dem Bereinigen keine Zahl übrig, antwortet der Proxy selbst mit leerer Liste. Gelöschte, noch angehakte Kategorien zeigt der Editor als „(nicht mehr vorhanden)".
- **Playlist-Ordner + Archiv (Schritt 36):** `admin/playlists.php` arbeitet in zwei Ebenen **wie `mediathek.php`** (gleiche CSS-Klassen `adm-ordnergrid`/`adm-ordnerkachel`): Ordner-Übersicht (Alle · Ohne Ordner · Ordner mit ✎/× · Neuer Ordner · Archiv) → Playlist-Ansicht `?ordner=alle|none|archiv|<id>`. `includes/PlaylistOrdner.php` + `admin/api/playlist-ordner.php` sind bewusst 1:1 Kopien der Mediathek-Gegenstücke. Ordner wird im Playlist-Editor per Dropdown gesetzt; der Editor merkt sich die Herkunft über `?von=` (Zurück/Abbrechen/Schließen führen in denselben Ordner). Flash `?gespeichert` und `?hl_instanz` ohne `ordner` landen in „Alle", damit markierte Kacheln sichtbar sind. **Verwendungs-Filter** (`?f=monitor|termin|frei|pausiert`, Chips `adm-tagchip`): „Läuft auf Monitoren" = in `monitor_zeitplan`; „Nur in Kalender-Terminen" = nur kommende Termine (`datum_bis >= heute`); „Nicht eingeplant" = weder noch (+ Kachel-Badge als Aufräum-Hinweis). **Archiv:** `playlists.archiviert` blendet aus Übersicht, Zeitplan-Picker (`listAll(true)`) und Termin-Dialog aus (dort bleibt sie in der Liste, damit alte Termine ihren Namen behalten — nur der Picker filtert). `Playlist::archivieren()` **sperrt**, solange die Playlist im Wochenplan oder in einem kommenden Termin steht (`einplanungen()` nennt die Stellen); `termin-aktion.php` lehnt es ab, eine archivierte Playlist in die Zukunft zu planen (z.B. alten Termin verschieben). Migration `15_migration_playlist_ordner.sql` ist Pflicht (ohne die Spalten bricht `listAll()` ab; Monitore sind nicht betroffen).
- **Globale Admin-Dialoge:** `confirm()`, `alert()`, `prompt()` auf allen Admin-Seiten durch eigene HTML-Modals ersetzt (`admBestaetigen`, `admMeldung`, `admEingabe` — definiert in `admin_footer()` in `layout.php`). Browser-Dialog-Blockierung kann den Admin-Bereich nicht mehr lahmlegen.
- **Stundenplan Überschrift:** Setting `titel` (leer = keine Überschrift); rendert `.tm-sp-heading` — 48 px, zentriert, Großbuchstaben, Rot — analog zum FRET-Modul. Kartenhöhe passt sich automatisch an.
- **FRET Countdown-Schrift:** `.tm-song-k-countdown` von 16 px auf 22 px vergrößert.
- **FRET Countdown (Warteliste):** Die Wartezeit wird akkumuliert berechnet: Song 1 = Restzeit aktueller Song (aus dem serverseitig verlässlichen `remainingSeconds`); Song 2 = Restzeit + duration[Song 1]; usw. Bricht ab sobald eine `duration` fehlt. **Diese akkumulierte Rechnung hat Vorrang** — FRETs eigener `estimatedSecondsUntilStart` ist (wie `remainingSeconds`) teils veraltet/null und wird nur als Notnagel genommen, wenn keine Basis vorhanden ist (z.B. Pause). Früher hatte der API-Wert Vorrang → springender/fehlender Countdown. Berechnung in `renderKommende()` mit laufendem `akkumuliertSek`-Akkumulator.
- **FRET Layout (Variante D):** Überschrift: 32→34 px, weight 500→700. Song-Titel: 40→42 px, weight 600→700, `text-shadow: 0 1px 8px rgba(0,0,0,0.7)`, `display:-webkit-box; -webkit-line-clamp:2` (max. 2 Zeilen, Ellipsis). `.tm-song-aktuell`: `border-left: 4px solid #ad2121; padding-left: 16px` (roter Akzentbalken). `.tm-song-badge-sub` bleibt `background: #f0f0f0` (weiß).
- **FRET Aktuell-Block Höhe + Zentrierung:** `.tm-song-aktuell` hat `flex: 0 0 33%; min-height: 0; overflow: hidden; display: grid; align-content: center` — feste 1/3-Höhe des Moduls, Inhalt vertikal mittig. Grid (`align-content`) statt Flex (`justify-content`) weil letzteres bei prozentualer `flex-basis` nicht zuverlässig auflöst.
- **FRET Warteliste-Kacheln:** `flex: 1` von `.tm-song-kommende-eintrag` entfernt → Kacheln behalten natürliche Höhe und strecken sich nicht wenn weniger Songs als konfiguriert vorhanden. `.tm-song-kommende` hat `flex: 1; display: flex; flex-direction: column; overflow: hidden`; `.tm-song-kommende-liste` hat `flex: 1; display: flex; flex-direction: column; gap: 8px`.
- **Monitor-Domain:** `monitore.subdomain` enthält die vollständige Domain (z.B. `saal1.tcpayer.de`, `testmon.spass-am-tanzen.de`). `Monitor::normDomain()` validiert und normalisiert die Eingabe (Kleinbuchstaben, `[a-z0-9.-]`, mind. ein Punkt). Früher war nur der Subdomain-Teil gespeichert und `.tcpayer.de` hardcodiert angehängt — das ist abgelöst. `normSubdomain()` existiert noch als Deprecated-Alias. Migration `13_migration_monitor_domain.sql` war für bestehende Installationen vorgesehen, war aber nicht nötig da die DB-Einträge bereits korrekt waren. `monitor.js` sendet jetzt `window.location.hostname` (vollständig) statt nur den ersten Teil — alle hardcodierten `.tcpayer.de`-Anhänge in Admin-Seiten ebenfalls entfernt.
- **Mobil-Ansicht `musik.tcpayer.de` (Schritt 33):** Ein normaler Monitor-Eintrag wie ein Saal — Playlist, Zeitplan, Modul-Instanzen kommen unverändert aus dem Backend. Unterschied ist allein das Frontend: `02_ordnerstruktur/musik.tcpayer.de/index.html` setzt `width=device-width` statt `width=1920` und lässt den TV-Skalierungsblock weg. **Header und Footer bleiben im DOM** (nur per CSS ausgeblendet) — `startTicker()` (`monitor.js`) greift ungeprüft auf `footerEl.querySelector` zu, ein fehlendes `#tm-footer` würde das Skript abbrechen. Das Stapeln der Spalten und die Mobil-Schriftgrößen stehen in **einem** `@media (max-width: 700px)`-Block am Ende von `monitor.css`. **Bewusst @media und NICHT @container:** Container-Queries reagieren auf die Spaltenbreite — eine Spalte im 3-Spalten-Layout am Fernseher ist 640 px breit und würde mit erfasst, was die für 50 Zoll eingestellten Größen zerstören würde. Die Saal-Seiten melden per `width=1920` immer 1920 px, der Block ist für sie unerreichbar. Zwei nicht offensichtliche Pflichtteile: `grid-template-columns: 1fr !important` (weil `buildLayout()` die Breiten inline setzt) und `grid-auto-rows: 1fr` (die Modul-Container sind `position:absolute`, die Spalten haben also keine Inhaltshöhe — ohne feste Zeilenhöhe fallen die Zeilen auf 0 zusammen). Staging-Erprobung ohne neue Subdomain über `testmon.spass-am-tanzen.de/mobil/` (wird vom bestehenden Testmon-Job mitgeliefert); Live-Deploy über einen eigenen Job `deploy-live-musik`.
- **Mobil-Ansicht als PWA (Schritt 39):** `musik.tcpayer.de` ist als Web-App installierbar (Name »Tanzcenter Payer Songanzeige«, unter dem Icon »TCP Musik«; Icon weißes Logo auf Markenrot). Dateien liegen **im Frontend-Ordner selbst** (`manifest.webmanifest`, `sw.js`, `offline.html`, `app-icons/`, `.htaccess`; **nicht** `icons/`, siehe Hinweis in Abschnitt 2) — Manifest und Service Worker müssen von derselben Domain kommen wie die Seite, Skripte/CSS kommen weiter von screen.tcpayer.de. Alle Pfade **relativ** (`./`), damit dieselben Dateien unter `testmon.spass-am-tanzen.de/mobil/` (Staging, Kurzname »TCP Test«, eigenes Manifest) funktionieren; Scope ist dort `/mobil/`. **Der Service Worker speichert bewusst KEINE Anzeige-Inhalte zwischen** — Seitenaufrufe gehen immer ans Netz, nur bei Fehlschlag kommt `offline.html` (lädt bei `online` neu); fremde Hosts (screen.tcpayer.de, Proxys) fasst er gar nicht an. Bei Änderung an `offline.html` die `VERSION` in `sw.js` hochzählen. `.htaccess` setzt den MIME-Typ fürs Manifest und `Cache-Control: no-cache` für `sw.js`/`index.html`/Manifest. Icons + freigestelltes Logo (`logo-rot.png`/`logo-weiss.png`) erzeugt `04_pwa_musik/icons-bauen.py` (braucht Pillow) aus `logo-original.webp` und schreibt in beide Ordner. Inhalte der App kommen unverändert aus Playlist/Zeitplan des Monitors `musik.tcpayer.de` — eigene Mobil-Schriftgrößen hat nur `fret`; `veranstaltung`/`ankuendigung` laufen über die Mobil-Bühne (Schritt 40).
- **Mobil-Bühne (Schritt 40):** `veranstaltung` und `ankuendigung` sehen auf dem Handy **genauso aus wie in einer halben Spalte am Fernseher**, nur verkleinert — kein eigenes Mobil-Layout, keine eigenen Mobil-Schriftgrößen; Änderungen an der TV-Darstellung gelten automatisch mit. Umsetzung zentral in der Engine (`monitor.js`): ein Slide mit `buehne: true` (optional `buehneBild` = URL für den Glow) wird auf dem Handy (`matchMedia('(max-width: 700px)')`, dieselbe Bedingung wie der CSS-Mobil-Block) in `.tm-buehne-huelle` > `.tm-buehne` gesetzt: Bühne **960 px breit** (`BUEHNE_BREITE`, fest), **Höhe = TV-Spaltenhöhe** `1080 − 80 (Header) − 70 (Ticker)` je nach Playlist (`_buehneHoehe`, gesetzt in `renderSpalten`; `doRender` gibt über `pl._tmTickerSichtbar` mit, ob der Ticker wirklich läuft — ohne Einträge bleibt er aus). Auf dem Handy werden Header/Ticker trotzdem **nicht** angezeigt (Entscheidung Schritt 40), die Form soll nur dieselbe sein. Skalierung nur nach der Breite (`scale(huellenbreite/960)`, Querhalten bewusst nicht gesondert behandelt; `resize`-Listener skaliert neu), senkrecht mittig; darüber/darunter Glow aus `buehneBild` + Verlauf in `#0a0a0a`. Weil die Module `clientWidth/Height` messen (transform zählt dort nicht), trifft z.B. `veranstaltung` exakt dieselbe Anordnungs-Entscheidung wie am TV (geprüft: Vollbild 1920×930 → `--oben`, Halbbild → `--landscape`, Hochkant → `--portrait`). Ein weiteres Modul bekommt das Verhalten allein über `buehne: true`. **Am TV greift nichts** (Saal-Seiten melden per `width=1920` immer 1920 px). `bild` und `video` bewusst ohne Bühne: sie füllen die ganze Handyfläche (Querformat → `cover` schneidet stark, `contain` = schmaler Streifen). Status-/Fehler-Slides von `veranstaltung` laufen ohne Bühne.
- **Testmon UPLOADS_URL:** `testmon.spass-am-tanzen.de/index.html` zeigt `UPLOADS_URL` auf `screen.tcpayer.de/uploads` (Live-Server) — Bilder müssen nicht auf den Staging-Server kopiert werden. Wird nur auf Staging deployed, nie auf Live.
- **CI/CD:** `.github/workflows/deploy.yml` — Push auf einen beliebigen `claude/**`-Branch deployt via FTP auf `screen.spass-am-tanzen.de/` (Staging-Backend) und `testmon.spass-am-tanzen.de/` (Staging-Monitor). Merge auf `main` deployt auf `screen.tcpayer.de/` (Live). Secrets `FTP_HOST`/`FTP_USER`/`FTP_PASS` in GitHub-Repository-Settings hinterlegt. `config.php` ist per `exclude` in allen Jobs ausgenommen — muss einmalig manuell per FTP hochgeladen/gepflegt werden. **Branch-Trigger bewusst als Muster (`claude/**`) statt fixem Namen:** Claude Code auf dem Web legt pro Aufgabe zwangsläufig einen neuen Session-Branch an (der beim Start gewählte Branch ist nur der Ausgangspunkt, ein Schalter dagegen existiert nicht). Mit dem Muster ist der Branch-Name egal — die Staging-Jobs laufen über `if: github.ref != 'refs/heads/main'`, der Live-Job weiterhin über `if: github.ref == 'refs/heads/main'`.
- **Admin Versionsanzeige:** `version.php` (in `.gitignore`, wird von CI/CD generiert) mit `APP_VERSION` (git short-hash), `APP_VERSION_DATE` (UTC Datum/Zeit), `APP_ENV` (`staging`/`live`). `admin/includes/layout.php` bindet sie ein und zeigt rechts in der Topbar: `hash · DD.MM.YYYY HH:MM [· STAGING]`. Staging: gelb (`.adm-nav-version--staging`), Live: grau (`.adm-nav-version`). Nicht vorhanden = kein Anzeige-Element.
- **Playlist Monitor-Tooltip:** `Playlist::listAll()` liefert `monitor_namen` via `GROUP_CONCAT(m.name … SEPARATOR \', \')` (SEPARATOR-Quotes mit `\'` escapen — PHP-String ist single-quoted). Badge `adm-monitore-badge--aktiv` trägt `data-monitore`-Attribut; reines CSS-Tooltip via `::after { content: attr(data-monitore) }` auf `:hover`.
- **Veranstaltung Glow:** Ambient-Hintergrund als echtes DOM-Element `<div class="tm-va-bild-glow" style="background-image:url('…')">` in `.tm-va-bild` — zuverlässiger als CSS `::before` + Custom Property. `filter: blur(24px) brightness(0.72) saturate(1.3)`. Landscape + Portrait: `img { object-fit: contain; z-index: 1 }` → Glow füllt Letterbox-Bereiche.
- **Ankündigung Vollbild-Layout:** Mit Bild: `.tm-ank-bg` (`position:absolute;inset:0`, `img object-fit:cover`) als Hintergrund; Text-Pill direkt über dem Bild (`border-radius:16px`, Hintergrund `rgba(0,0,0,α)` per Inline-Style). Kein Gradient-Overlay mehr. Ohne Bild: nur Text zentriert. Settings: `schrift_groesse` (36–96 px, Standard 60) + `pill_transparenz` (0.15/0.30/0.45, Standard 0.15). `pillAlpha = parseFloat(settings.pill_transparenz) || 0.15` im JS. **Absätze:** `.tm-ank-text` hat `white-space: pre-wrap` → Zeilenumbrüche/Leerzeilen aus der Admin-Textarea werden 1:1 übernommen (Text bleibt escaped, kein HTML), Zentrierung bleibt erhalten.

- **Windows-Launcher (Schritt 34):** Die Saal-PCs bekommen ein anpinnbares Klick-Symbol über `admin/launcher.php` → `admin/launcher-download.php`. Ausgeliefert wird **kein `.exe`**, sondern eine einzelne Datei, die zugleich Batch und PowerShell ist: der ASCII-Batch-Kopf startet PowerShell mit dem eigenen Dateipfad und beendet sich per `exit /b`, der lesbare PowerShell-Teil steht hinter der Markierung `#PS-START`. Vorlage: `admin/launcher/Einrichten.cmd.tpl` (per `.htaccess` gegen Direktaufruf gesperrt); `launcher-download.php` ersetzt `{{MONITORE}}` (aus `Monitor::listAll()`), `{{ICON_URL}}`, `{{ERZEUGT}}`/`{{HERKUNFT}}`, wandelt auf **CRLF** und liefert UTF-8 **ohne BOM** (BOM lässt `cmd.exe` in Zeile 1 stolpern), verpackt in ZIP wenn `ZipArchive` da ist (Browser warnen sonst vor `.cmd`). **Drei Fallen, die nicht offensichtlich sind:** (1) Die Markierung steht im Batch-Kopf als `'#PS'+'-START'` — ausgeschrieben fände `IndexOf` sie in der eigenen Startzeile. (2) **PowerShell behandelt `„` `“` `”` wie echte String-Delimiter** — in Zeichenketten deshalb Guillemets `»…«`, sonst bricht das Skript mitten im Text ab. (3) Umgebungsvariablen in den *Argumenten* einer `.lnk` expandiert Windows beim Start nicht → `--user-data-dir` wird beim Anlegen aufgelöst. Chrome-Parameter: `--app="URL"` (gibt die eigene Windows-App-Kennung, ohne die das Fenster unter dem normalen Chrome-Symbol gruppiert wird) + `--user-data-dir` je Saal (verhindert „Wiederherstellen?" nach Stromausfall) + `--autoplay-policy=no-user-gesture-required` (für das `video`-Modul) + `--window-position`/`--window-size` (siehe Bildschirmwahl) + `--start-fullscreen` bzw. `--kiosk`. Autostart ist optional per Kästchen (`shell:startup`, Muster `Tanzschule Monitor (*).lnk` — vor dem Anlegen werden alle Treffer entfernt, sonst öffnen sich zwei Vollbild-Fenster); die Haken zeigen beim Öffnen den IST-Zustand, erneutes Starten schaltet wieder ab. **Das Anheften an die Taskleiste bleibt Handarbeit** — Windows lässt es seit Version 10 nicht mehr per Skript zu. **Bildschirmwahl (Nachtrag):** Ohne `--window-position` belegt Chrome immer den Hauptbildschirm — am Saal-PC hängt der Fernseher aber meist als erweiterter Schirm daneben. Das Fenster bietet deshalb eine Bildschirm-Liste aus `[Windows.Forms.Screen]::AllScreens` an; **deren Reihenfolge entspricht nicht zwingend der Nummerierung in den Windows-Anzeigeeinstellungen**, darum steht die Position im Eintragstext und am Ende gibt es ein „zur Probe starten". Vorgewählt ist bei mehreren Schirmen der erste Nicht-Hauptbildschirm. **Vollbild-Modus als Kästchen:** ohne Haken `--start-fullscreen` (F11 führt heraus, Taskleiste erreichbar — das ist der Standard), mit Haken `--kiosk` für einen Mini-PC, der nichts anderes tut. Die Bildschirmangabe geht in beiden Fällen mit; ob `--kiosk` sie befolgt, ist ungeprüft (Hinweis im Fenster: Haken entfernen). `Lies-Verknuepfung` liest Bildschirm + Kiosk-Haken beim Öffnen aus der vorhandenen `.lnk` zurück. **Fenstertitel:** `monitor.js` setzt `document.title` auf `monitor_name` aus `proxies/monitor.php` — sonst heißt jedes Monitorfenster nur „Monitor" und bei einem Vollbild ist nicht erkennbar, welches Fenster `Alt+F4` träfe. Icon `assets/img/monitor-launcher.ico` wird von `03_windows_launcher/icon-bauen.py` ohne Bildbibliothek erzeugt. Entwickler-Doku: `03_windows_launcher/LIESMICH.md`.

- **z-index-Hierarchie im Admin (verbindlich):** Regelbetrieb-Blöcke im Kalender `10 + prioritaet` · Termin-Blöcke `20 + prioritaet` · Badge-Tooltips + gezogener Block 100 · Vorschau-Modal `.adm-vm-overlay` 200 · **Dialoge `.adm-overlay` 1000**. Grund: Kalender-Blöcke setzen ihren z-index inline (Schicht + Priorität) und konkurrieren direkt mit fixed-positionierten Overlays — lagen die Dialoge wie früher bei 50, schoben sich Blöcke davor. Neue Elemente mit eigenem z-index in dieses Raster einordnen, Dialoge bleiben immer oben.
- **⚠️ EINE gemeinsame DB für Staging + Live:** Es gibt keine getrennte Staging-Datenbank — beide Backends (screen.spass-am-tanzen.de + screen.tcpayer.de) arbeiten auf derselben DB. Staging testet CODE, nicht Daten. Konsequenz für Schritt 29: Test-Termine in `monitor_termine` wirken auf Staging (neuer Code) sofort, auf Live erst nach dem Live-Merge — **vor dem Live-Merge von Etappe A MUSS `monitor_termine` leergeräumt werden** (`DELETE FROM monitor_termine;`), sonst schalten vergessene Test-Termine nach dem Merge echte Säle um. Zum Testen nur die `monitor_id` des Testmonitors verwenden.
- **Kalender-Termine — zwei Planungs-Ebenen (Schritt 29):** Neben dem wochentagsbasierten Regelbetrieb (`monitor_zeitplan`) gibt es Kalender-Termine (`monitor_termine`) mit konkretem Datum: `datum_von`/`datum_bis` (Zeitraum, gleicher Tag = Einzeltermin), `von`/`bis_uhrzeit` (beide NULL = ganztags), `prioritaet`/`dauer_sek` wie im Regelbetrieb. **Regel:** Gibt es JETZT mindestens einen passenden Termin, wird der Regelbetrieb komplett ignoriert (Termin sticht nur sein eigenes Zeitfenster aus — danach greift automatisch wieder das Wochenmuster). Umgesetzt ausschließlich in `Monitor::aktuellePlaylistFuer()` (Ebene 1: `termineJetzt()`, Ebene 2: Wochenmuster; gemeinsamer Helper `nurHoechstePrioritaet()`); `naechsterWechselFuer()` berücksichtigt Termin-Fenstergrenzen mit. Fehlende Tabelle (Migration `14_migration_monitor_termine.sql` noch nicht eingespielt) wird per SQLSTATE-42S02-Catch wie „keine Termine" behandelt — Monitore fallen nie aus. Mehr-Monitor-Termine = eine Zeile je Monitor. Keine Serien (Regelbetrieb deckt Wiederkehrendes ab), Ticker vorerst ohne Datums-Ebene. Nav-Label „Wochenplan" → **„Kalender"** (Datei bleibt `wochenplan.php`); im Monitor-Zeitplan-Editor ist der **Wochenkalender-Tab Standard** (Klassisch-Liste als zweiter Tab; `rendereKalender()` wird beim Laden aufgerufen, da der Kalender sonst erst beim Tab-Wechsel rendert).
- **⚠️ Zentrale Zeitplan-Auswahl — EINE Wahrheitsquelle (Schritt 25):** Die Regeln „welche Playlist/welcher Ticker gilt JETZT" leben ausschließlich in `Monitor::aktuellePlaylistFuer()` / `aktiveTickerFuer()` / `naechsterWechselFuer()` (`includes/Monitor.php`). `proxies/monitor.php` (echte Saal-Bildschirme) UND `admin/dashboard.php` rufen dieselben Methoden auf. **NIEMALS eine zweite Kopie dieser Auswahl-Logik anlegen** — Semantikänderung dort gilt automatisch für Monitore + Dashboard. Bewusste Normalisierung dabei: passt derselbe Ticker über mehrere Zeitplan-Zeilen gleichzeitig, werden seine Texte nur noch einmal gemischt (DISTINCT).
- **Zeitfenster über Mitternacht (Schritt 42):** `bis_uhrzeit < von_uhrzeit` (z.B. 20:00–01:00) heißt überall »endet an einem Folgetag« — keine eigene Spalte, keine Migration. **Regelbetrieb + Ticker:** der angehakte Wochentag ist der Tag des **Beginns** (Sa 20:00–01:00 endet So 01:00, So → Mo über den Wochenwechsel); gemeinsames SQL-Fragment `Monitor::SQL_WOCHENFENSTER`. **Kalender-Termine:** EIN durchgehender Block `datum_von`/`von` → `datum_bis`/`bis` (Fr–So 20:00–01:00 läuft also auch tagsüber durch; mehrere Abende = mehrere Termine). Liegt `bis` dagegen nach `von`, gilt ein mehrtägiger Termin weiterhin **täglich** in diesem Fenster (Fr–So 14:00–18:00 = dreimal). Grenze: Ein Block, dessen End-Uhrzeit nach der Beginn-Uhrzeit liegt (31.12. 20:00 → 01.01. 22:00), ist nicht als ein Termin darstellbar. Ein Nacht-Ende ist exklusiv, »bis 00:00« heißt daher »bis Mitternacht« (»bis 23:59« lässt die letzte Minute aus); gleiche Von-/Bis-Zeit wird abgelehnt. Gleiches Datum + Nacht-Uhrzeit → Dialog und `termin-aktion.php` setzen `datum_bis` auf den Folgetag (`autoBis` in `wochenplan.js`: wandert mit dem Von-Datum mit). Dialoge zeigen die Bedeutung im Klartext (`td-klartext`/`zd-klartext`), die Klassisch-Liste »endet am Folgetag«. Kalender: je Tagesspalte ein Abschnitt, Fortsetzungen (`.adm-kal-block--fortsetzung`, »↳«) sind nur anklickbar; Stunden vor 9:00 bleiben unsichtbar, das Raster ist weiter 9–24 Uhr. `naechsterWechselFuer()` nennt auch ein Ende am Folgetag.
- **Dashboard-Startseite (Schritt 25):** `admin/index.php` → `dashboard.php`; Kachel je Monitor mit Live-Status (statisch, kein Polling, F5). Nav in Workflow-Reihenfolge mit Gruppen-Trennern (`adm-nav-sep`, null-Einträge im Nav-Array): Übersicht · Mediathek · Videos · Bibliothek | Playlists · Ticker | Monitore · Wochenplan · Vorschau | FRET-Geräte; `$istAdmin`-Sichtbarkeit unverändert.
- **Einheitliche Editor-Buttons (Schritt 26):** Alle drei Editoren (`instanz.php`, `playlist-editor.php`, `monitor-zeitplan.php`) haben „Speichern" (bleibt auf der Seite, `bleiben`- bzw. ohne `schliessen`-Param) / „Speichern & schließen" / „Abbrechen". Zeitplan-schließen → `monitore.php?zeitplan_gespeichert=1` (eigene Flash-Meldung).
- **Geführte nächste Schritte + klickbare Badges (Schritt 26):** Flash nach Speichern trägt einen Aktions-Link (`adm-flash--mit-aktion`/`adm-flash-btn`): Bibliothek → „In Playlist einsetzen", Playlists → „Auf Monitor einplanen". Kachel-Badges sind Links (Playlist/Ticker-Badge → `monitore.php`, bei 0 mit Zusatz „— einplanen"; Bibliothek-Badge → `playlists.php`); `TickerPlaylist::listAll()` liefert dafür `monitor_namen` (GROUP_CONCAT DISTINCT, Tooltip-Muster wie Playlists).
- **Admin-JS komplett ausgelagert (Schritt 27):** `assets/js/admin/instanz.js` + `playlist-editor.js` (zusätzlich zu `monitor-zeitplan.js`); PHP-Seiten setzen nur `window.TM_INST`/`TM_PLED`/`TM_ZP` inline + Script-Tags mit filemtime-Cache-Buster. Abschnitte in `instanz.js` aktivieren sich über DOM-Element-Guards (Inhalte-Editor, Setting-Bild-Picker, Stundenplan-Standortwahl). **Regel: keine großen Inline-Script-Blöcke in Admin-PHP-Seiten.**
- **Badge-Highlight + Durchschleifen (Schritt 28):** Badge-Klick („auf N Monitoren"/„in N Playlists") führt mit `hl_playlist`/`hl_ticker` (→ `monitore.php`) bzw. `hl_instanz` (→ `playlists.php`) auf die Zielseite; dort werden betroffene Kacheln **dauerhaft** markiert (`.adm-kachel--highlight`, goldener Rahmen, kein Auto-Ausblenden) + Hinweisleiste `admin_hl_leiste()` (in `layout.php`) mit „Hervorhebung entfernen"-Link; erste markierte Kachel wird per `scrollIntoView` (Snippet in `admin_footer()`) in den Blick gefahren. Markierung endet über den Entfernen-Link oder jede normale Navigation (reiner GET-Parameter, kein Session-Zustand). **Durchschleifen:** Zeitplan-/Bearbeiten-Links auf markierten Übersichten tragen den Parameter in den Editor (`monitor-zeitplan.php`, `playlist-editor.php`); die Editoren zeigen eine Kontext-Leiste („Du prüfst gerade: …") und geben den Parameter bei Speichern & schließen/Abbrechen/zurück-Link zurück — eine Markierungs-Runde über mehrere Monitore/Playlists überlebt so die Bearbeitung. Die Formulare posten ohne `action` auf die eigene URL inkl. Query-String, daher überlebt `$_GET` den POST. DB-Helper: `Monitor::idsMitPlaylist()`/`idsMitTicker()`, `Playlist::idsMitInstanz()`. Badge mit Anzahl 0 verlinkt ohne Parameter. Bonus: Redirect „Speichern & schließen" im Playlist-Editor gibt `&id=N` mit → Flash-Aktions-Link „Jetzt einplanen" auf `playlists.php` zeigt drüben gleich `?hl_playlist=N`. Dashboard: Schnellzugriffe stehen ÜBER den Monitor-Kacheln.
- **`editor-core.js` / `window.TMAdmin` (Schritt 27):** Gemeinsame Editor-Bausteine, wird VOR dem Editor-Skript geladen. `TMAdmin.dirtyGuard(form)` ist die EINZIGE Implementierung der „Ungespeicherte Änderungen"-Warnung (Fixes eingebaut: `e.returnValue=''` Pflicht für den Browser-Dialog; nur `e.isTrusted`-Events markieren; API `markiere()`/`reset()` für DOM-Änderungen ohne Form-Event, `reset()` nach programmatischem Initialaufbau). `TMAdmin.escapeHtml` ersetzt lokale Kopien. **Dirty-Guards nie wieder lokal implementieren.**

---

## 13. Bauplan

> **Status wird hier bewusst NICHT geführt.** Er würde sich durch den Merge
> selbst ändern und wäre im Moment des Schreibens immer falsch. Wo ein Stand
> liegt, sagen zwei zuverlässigere Quellen: **Git** (`main` = live, `claude/**`
> = Staging; `git log origin/main..HEAD` zeigt das Offene) und die
> **Versionsanzeige im Admin** (`version.php`: Hash · Datum · STAGING/LIVE,
> von der CI beim Deploy geschrieben). Die Tabelle unten ist ein reines
> Protokoll dessen, *was* gebaut wurde.

| Schritt | Inhalt |
|---|---|
| 1 | SQL-Schema |
| 2 | Ordnerstruktur + .htaccess |
| 3 | Modul-Registry + `uhrzeit`, `bild` |
| 4 | `stundenplan`, `ankuendigung`, `fret` + NC-/FRET-Proxy |
| 5 | Backend: Bibliothek + Mediathek |
| 6 | Backend: Playlist-Editor |
| 7 | Backend: Monitore + Zeitplan (monitor-zentrisch) |
| 8 | Backend: Ticker + Ticker-Zeitplan |
| 9 | Monitor-Frontend (Anzeige- + Zeitlogik) |
| 9b | Monitor-Frontend: `stundenplan` (Standort-/Saal-Filter, responsive Schrift, feste Kartenhöhe); `fret` Fortschrittsbalken (rAF + startTime-Fallback), Layout Variante D, Countdown-Fallback |
| 10 | Live-Vorschau (iFrame) + Playlist-Vorschau (`playlist-preview.php`) |
| 11 | Deployment-Guide |
| 12 | Livebetrieb-Feedback: Ticker 30 px/70 px, Pixel-Größen-Panel, Zeitplan-Sortierung, Endnutzer-Texte |
| 13 | Modul `veranstaltung` (WP Events Calendar) + Vorschau-Schema-Fix |
| 17 | Modul `veranstaltung` — adaptives Layout: Hochkant / Querformat / Kein Bild; Proxy liefert `bild_breite`/`bild_hoehe`; Text ab 55 % von oben; Gradient 0–55 % transparent; Datum #e03535 38 px; padding-bottom auf Titel gegen Unterlängen-Clipping |
| 18 | Playlist-Monitor-Tooltip (CSS + GROUP_CONCAT); Veranstaltung Glow via DOM-Element + `object-fit:contain`; Ankündigung Vollbild-Layout (Bild als BG + Text-Pill); Settings `schrift_groesse` + `pill_transparenz` |
| 14 | Modul `video` (eigene Uploads + YouTube/PeerTube-Embeds, event-getrieben) + Videothek-Admin |
| 15 | CI/CD via GitHub Actions + Monitor-Domain (vollständig statt Subdomain) + Testmon-Frontend |
| 16 | FRET-Modul Verbesserungen: Fortschrittsbalken (rAF + startTime-Fallback), Countdown-Fallback (akkumulierte Lieddauer), Layout Variante D, Admin-Versionsanzeige |
| 19 | Modul-Übergänge: Overlay-Dissolve (deckende `.tm-modul-container` + `isolation:isolate`) + `MODUL_SETTLE_MS` + Rotation-Freeze; innere Layer-Transition-Fixes in `bild` + `ankuendigung` |
| 20 | Slide-Engine: Module liefern nur Inhalt, Engine besitzt Präsentation (Konzept + Stand: `KONZEPT_SLIDE_ENGINE.md`) |
| 21 | Uhr-Modul: Analog-Zifferblatt (SVG) + Hintergrundbild/Transparenz-Pill; neuer Setting-Typ `mediathek_bild` (Registry + Picker in `instanz.php`) |
| 22 | Playlist-Editor: Duplikat-Sperre entfernt — Instanzen mehrfach in Spalte und über Spalten hinweg (A → B → A → C) |
| 23 | Monitor-Zeitplan: Wochenkalender-Ansicht in Etappen — A: nur lesen, B: bearbeiten (Klick/Drag), C: Politur (Lanes, Tag-Drag, Resize oben, Ganztags-Zeile in Tagesspalten) |
| 24 | Globaler Wochenplan (`admin/wochenplan.php`): Zeitpläne ALLER Monitore in einem Kalender, nur lesen; identische Einträge monitorübergreifend zu einem Block zusammengefasst, Monitor-Filter-Checkboxen, Ganztags-Zeile |
| 25 | Dashboard-Startseite (`admin/dashboard.php`) + Nav-Umbau (Workflow-Reihenfolge, Gruppen-Trenner) + zentrale Zeitplan-Auswahl in `Monitor.php` (eine Wahrheitsquelle für Proxy + Dashboard) |
| 26 | Geführte Workflows (Flash-Aktions-Links, klickbare Badges inkl. Ticker-Tooltip) + einheitliche Editor-Buttons (Speichern bleibt / Speichern & schließen / Abbrechen in allen drei Editoren) |
| 27 | Admin-JS-Auslagerung (`instanz.js`, `playlist-editor.js`) + gemeinsame Bausteine `editor-core.js` (`TMAdmin.dirtyGuard`/`escapeHtml` — eine Implementierung statt drei) |
| 28 | Badge-Highlight: Klick auf „auf N Monitoren"/„in N Playlists" markiert Ziel-Kacheln dauerhaft (Hinweisleiste + „Hervorhebung entfernen", Scroll zur Kachel, Durchschleifen durch Zeitplan-/Playlist-Editor) + Dashboard-Schnellzugriffe nach oben |
| 29 | Kalender-Planungstool in Etappen — **A:** Tabelle `monitor_termine` + Migration 14 + zwei-Ebenen-Auswahl in `Monitor.php` + Nav „Kalender" + Kalender-Tab als Standard im Zeitplan-Editor; **B:** `wochenplan.php` → echter Kalender mit Datum (?w=Datum → Montag normalisiert, ← Heute → + KW, Heute-Spalte getönt; Schicht 1 Regelbetrieb blass `--regel` opacity 0.4 — **standardmäßig ausgeblendet**, Schalter „Regelbetrieb einblenden" im Filter; Schicht 2 Termine kräftig `--termin` goldener Rand; mehrtägige Termine an jedem Tag ihres Zeitraums via ISO-String-Datumsvergleich; `Monitor::termineImZeitraum()`), nur lesen; **C:** Termin-Dialog `td-overlay` in `wochenplan.php` (Playlist-Picker, Monitor-Checkboxen — Standard KEINE angehakt, Datum von–bis mit Auto-Mitziehen, ganztags/Uhrzeit, Prio, Dauer; Löschen/Duplizieren); Sofort-Speichern per fetch → `admin/termin-aktion.php` (JSON; Gruppe-ersetzen-Prinzip: alte `ids[]` löschen + je gewähltem Monitor neue Zeile, Transaktion; Antwort enthält frische Wochen-Termine via `Monitor::termineFuerKalender()` → Re-Render ohne Reload). Block↔Gruppe über `data-tdkey` (Schlüssel enthält Playlist+Datum+Uhrzeit, `ids[]` = DB-Zeilen der Gruppe). Klick auf freie Stelle = neuer Termin (Tagesspalte: Uhrzeit von Klickhöhe, Ganztags-Zeile: ganztägig); Regelbetrieb-Blöcke nicht klickbar; **D:** Termin-Blöcke im Kalender per Maus verschieben (vertikal = Uhrzeit, quer = Datumsverschiebung um N Tage — bei mehrtägigen der ganze Zeitraum) + Resize oben/unten in 15-Min-Schritten, Sofort-Speichern nach Loslassen (`speichereGruppeDirekt`, Fehler → `rendere()` stellt alten Stand her); Klick-vs.-Drag via 4px-Schwelle + `_suppressClickUntil`; Monitor-Zeitplan-Editor zeigt Hinweis-Banner `adm-termin-hinweis` („N kommende Kalender-Termine, nächster: **Mo** 17.08.2026 — im Kalender ansehen"; Wochentags-Kürzel über eigenes Mapping auf `format('N')`, da PHPs `format('D')` englisch ist; Link mit `?w=` auf die richtige Woche; `Monitor::kommendeTermineFuer()`, 42S02-sicher) statt Termin-Blöcke im datumlosen Wochenmuster |

| 30 | **Bugfix Kursanzeige „hängt" nach „Monitore neu laden"** + Kontingent-Schonung — **A:** `stundenplan/frontend.js` mit Fetch-Timeout (10 s, `AbortController`) → `fertig()` garantiert, Retry-Kaskade (15/30/60 s, dann 10 min), Browser-Tages-Cache + In-flight-Dedup, minütliches Neu-Rendern ohne API-Abruf, wiederholte Kartenhöhen-Messung; **B:** Engine-Watchdog in `monitor.js` (`MODUL_WATCHDOG_MS`) + Einmal-Guard gegen doppeltes `fertig()`; **C:** Server-Cache `includes/NcCache.php` (roh, bis Mitternacht, geteilt über alle Säle/Filter) + Invalidierung in `admin/reload_trigger.php` |
| 31 | **CI/CD Branch-Trigger entkoppelt:** Staging-Deploy hört auf das Muster `claude/**` statt auf einen fest verdrahteten Branch-Namen; Staging-Jobs über `if: github.ref != 'refs/heads/main'`, Live-Job unverändert an `main`. Grund: Claude Code auf dem Web legt pro Aufgabe zwangsläufig einen neuen Session-Branch an — das manuelle Umschalten pro Session entfällt damit ersatzlos. |
| 32 | Modul `veranstaltung` — Datumsformat kompakt: Wochentag auf 2 Zeichen gekürzt, Monat als Zahl mit führender Null (`Di, 15.09.2026` statt `Dienstag, 15. September 2026`); Konstante `MONATE` entfällt. Grund: lange Monatsnamen erzwangen Umbrüche in der Datumszeile (aufgefallen bei September). |
| 33 | **Mobil-Ansicht `musik.tcpayer.de`:** Songanzeige für Gäste am Telefon. Ein Monitor-Eintrag wie ein Saal (dreispaltige Playlist, je Saal eine `fret`-Instanz mit `anzahl_kommende: 1`); auf schmalen Schirmen werden die Spalten untereinander gestapelt statt nebeneinander. Umsetzung: ein `@media (max-width: 700px)`-Block in `monitor.css` (Stapeln + Mobil-Schriftgrößen für `fret`) + eigene `index.html` mit `width=device-width` ohne TV-Skalierung + Deploy-Job. Kein PHP, kein `monitor.js`, keine Modul- oder DB-Änderung. |
| 34 | **Windows-Launcher für die Saal-PCs:** Klick-Symbol in der Taskleiste, das Chrome im Kiosk-Vollbild auf `saalN.tcpayer.de` öffnet. Kein `.exe`, sondern eine Batch/PowerShell-Polyglot-Datei (`admin/launcher/Einrichten.cmd.tpl`), die `admin/launcher-download.php` beim Download mit der aktuellen Monitor-Liste füllt. Einrichtungsfenster (WinForms) mit Saal-Auswahl, Kästchen „Desktop-Verknüpfung" und „Beim Hochfahren automatisch starten"; die Haken zeigen den IST-Zustand, erneutes Starten schaltet wieder ab. Neuer Nav-Punkt „Launcher". Nach dem ersten Livetest ergänzt: **Bildschirm-Auswahl** (`--window-position`, sonst landet der Saal auf dem Hauptbildschirm statt auf dem Fernseher), **Kästchen „Vollbild absichern"** (`--kiosk` statt `--start-fullscreen`; ohne Haken führt F11 heraus, damit der Desktop erreichbar bleibt) und der **Saalname als Fenstertitel** in `monitor.js`. |
| 35 | **NC-Kontingent: Negativ-Gedächtnis, Sperre, API-Protokoll.** Auslöser war ein volles Debug-Log bei Nimbuscloud. Befund: Die Flut stammt **nicht** von den Monitoren (die rufen ~1×/Tag ab), sondern von einem fremden Verbraucher (`/music/info` + `/timetable/data` im Sekundentakt). Trotzdem gestopft, weil sie im Störungsfall eskaliert wären: (a) Fehler werden gecacht — vorher wurde jeder Monitor-Retry zum echten API-Aufruf, endlos alle 10 min pro Instanz; (b) `flock`-Sperre gegen den gleichzeitigen Ansturm um Mitternacht und nach »Monitore neu laden«; (c) `nc-locations.php` bekommt denselben Cache; (d) neue Seite »API-Protokoll« zählt die echten Abrufe, damit die Frage »waren wir das?« künftig ohne Schätzung beantwortbar ist. |

| 36 | **Veranstaltung Kategorie-Filter + Playlist-Ordner/Aufräumen:** (a) Veranstaltungs-Instanz filtert nach WP-Kategorien (Checkboxen, serverseitig bei der WP-API, Abgleich gegen gelöschte Kategorien wegen HTTP-400-Falle); (b) Playlists in Ordnern wie die Mediathek (Migration 15), Verwendungs-Filter (Monitore / nur Termine / nicht eingeplant / pausiert), Badge „nicht eingeplant", Archiv mit Sperre solange eingeplant. |

| 37 | **Veranstaltungen aus eigenem WP-Plugin:** Datenquelle von »The Events Calendar« (`tribe/events/v1`) auf das neue Plugin »TC Veranstaltungen« (`tcp-events/v1/termine` + `/kategorien`) umgestellt. Proxy übersetzt ins bisherige Format (Datum als Ortszeit ohne Zone), Kategorie-Abgleich entfällt (Plugin ignoriert unbekannte IDs), Modul zeigt bei ganztägigen Terminen keine Uhrzeit. The Events Calendar darf erst nach dem Live-Merge und der Prüfung der Monitore abgeschaltet werden. |
| 38 | **Veranstaltung: Anordnung nach Bild- und Containerform.** Breites Bild im schmalen Container → Bild oben, Text darunter (`--oben`); schmales Bild im breiten Container → wie im schmalen Container, mittig gesetzt, Text bricht an der Bildbreite um (`--mittig`); ähnliche Form → unverändert (`--landscape`). Entscheidung im `onMount` mit gemessener Containergröße. |
| 39 | **Mobil-Ansicht als installierbare Web-App (PWA):** Manifest, minimaler Service Worker (kein Inhalts-Cache, nur Offline-Ersatzseite), Icons aus dem Logo (`04_pwa_musik/icons-bauen.py`), iPhone-Meta-Tags; Live (`musik.tcpayer.de`) und Staging (`testmon…/mobil/`). Kein PHP, kein `monitor.js`, keine DB-Änderung. |
| 40 | **Mobil-Bühne für `veranstaltung` + `ankuendigung`:** auf dem Handy eine verkleinerte Kopie der halben TV-Spalte (960 px breit, Höhe wie am TV je nach Header/Ticker der Playlist), senkrecht mittig, oben/unten Glow + Verlauf. Zentral in `monitor.js` (Slide-Eigenschaft `buehne`), CSS im Mobil-Block. TV unverändert; `bild`/`video` unverändert. |
| 41 | **Countdown im Uhr-Modul:** zwei Darstellungen (Blöcke mit großer Endzahl / schlicht), frei wählbarer Zielzeitpunkt, Überschrift und Anzeige nach null (Text + Feuerwerk / Text / Uhr). Läuft nach der Serverzeit (`server_zeit` in `proxies/monitor.php`). Neuer Setting-Typ `datetime`, Feld-Attribut `nur_bei`. Keine DB-Änderung. |
| 42 | **Zeitfenster über Mitternacht** (z.B. 20:00–01:00) für Kalender-Termine, Regelbetrieb und Ticker: `bis < von` = endet am Folgetag; Termine laufen dann als ein durchgehender Block. Auswahl-Logik zentral in `Monitor.php`, beide Kalender-Editoren, Klassisch-Liste und Server-Prüfungen angepasst. Keine DB-Änderung. |

**Zusatzprojekte (Backlog, unabhängig vom Bauplan):**
- **FAQ-/Hilfe-Seite im Admin:** Die aufklappbaren Erklärtexte (`details.adm-hilfe-klapp`, Muster in allen Admin-Seiten) zu einer zentralen FAQ-Seite zusammenführen (Nav-Punkt „Hilfe"). Inhalte weitgehend aus den bestehenden `adm-hilfe`-Texten übernehmbar — gut geeignet als eigenständige Aufgabe.

---

## 14. FRET-API — Sicherheitshinweis

**⚠️ `schoolId` darf niemals im Frontend/Browser sichtbar sein** (FRET hat
schreibende Endpunkte). Zugriff nur über `proxies/fret.php`.

- `FRET_SCHOOL_ID` + `FRET_API_BASE` → serverseitig in `config.php`
- Pro `fret`-Instanz: nur Computer-UUID + Anzeigename (nicht geheim)
- `GET /schools/{schoolId}/computers/{computerId}/Players` → aktueller Song
- `player1.songs[]`, `position: 0` = aktuell; vollständige Doku: `FRET_API.json`
