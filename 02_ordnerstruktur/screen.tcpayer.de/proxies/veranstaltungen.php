<?php
/**
 * proxies/veranstaltungen.php
 *
 * Serverseitiger Proxy für das WordPress-Plugin »TC Veranstaltungen« auf
 * tcpayer.de (öffentliche REST-API tcp-events/v1, kein API-Key).
 * Löst seit Schritt 37 »The Events Calendar« ab; Schnittstelle siehe
 * Abschnitt »Modul veranstaltung« in CLAUDE.md.
 *
 * Aufruf vom Frontend:
 *   GET proxies/veranstaltungen.php[?anzahl=<int>][&kategorien=<id>,<id>]
 *
 * Liefert (Format unverändert gegenüber The-Events-Calendar-Zeiten, damit das
 * Modul nicht angefasst werden muss; neu nur "ganztags"):
 *   { "events": [ { titel, start_date, end_date, ganztags, bild_url,
 *                   bild_breite, bild_hoehe, venue, beschreibung } ] }
 */

declare(strict_types=1);

require __DIR__ . '/_cors.php';

header('Content-Type: application/json; charset=utf-8');
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

const VA_API_TERMINE = 'https://tcpayer.de/wp-json/tcp-events/v1/termine';

$anzahl = max(1, min(20, (int)($_GET['anzahl'] ?? 5)));
$apiUrl = VA_API_TERMINE . '?anzahl=' . $anzahl;

// Kategorie-Filter (Instanz-Einstellung "kategorien", hier als "8,10").
// Gefiltert wird beim Plugin selbst, damit "anzahl" auch nach dem Filtern
// stimmt. Unbekannte IDs ignoriert das Plugin still; sind alle unbekannt,
// kommt eine leere Liste (nicht alle Termine). Ein Abgleich vorab wie zu
// The-Events-Calendar-Zeiten (HTTP 400 bei unbekannter ID) entfällt.
$kategorienParam = trim((string)($_GET['kategorien'] ?? ''));
if ($kategorienParam !== '') {
    $ids = array_values(array_unique(array_filter(
        array_map('intval', explode(',', $kategorienParam)),
        static fn($id) => $id > 0
    )));
    if (empty($ids)) {
        // Filter gesetzt, aber keine brauchbare ID → bewusst leer statt alle.
        proxy_json_exit(['events' => []]);
    }
    $apiUrl .= '&kategorien=' . implode(',', $ids);
}

$ch = curl_init($apiUrl);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT        => 12,
    CURLOPT_HTTPHEADER     => ['Accept: application/json'],
    CURLOPT_USERAGENT      => 'TanzschuleMonitor/1.0',
]);
$antwort   = curl_exec($ch);
$httpCode  = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
$curlError = curl_error($ch);
curl_close($ch);

if ($antwort === false) {
    proxy_fehler('Verbindung zur tcpayer.de fehlgeschlagen: ' . $curlError, 502);
}
if ($httpCode >= 400) {
    proxy_fehler('Fehler von tcpayer.de (HTTP ' . $httpCode . ').', 502);
}

$json = json_decode((string)$antwort, true);
if (!is_array($json) || !isset($json['termine']) || !is_array($json['termine'])) {
    proxy_fehler('Unerwartete Antwort von der Veranstaltungs-API.', 502);
}

/**
 * ISO 8601 mit Offset ("2026-12-26T19:30:00+01:00") → Ortszeit ohne Zone
 * ("2026-12-26 19:30:00"). Bewusst ohne Zone: Das Modul parst den Wert im
 * Browser; mit Offset würde er in die Zeitzone des Geräts umgerechnet, und die
 * ist bei den Google-TV-Geräten nicht verlässlich. So steht auf dem Monitor
 * immer die Uhrzeit, die auf tcpayer.de eingetragen ist.
 */
function va_ortszeit(mixed $iso): string
{
    if (!is_string($iso) || $iso === '') {
        return '';
    }
    try {
        $d = new DateTimeImmutable($iso);
    } catch (Exception $e) {
        return '';
    }
    return $d->setTimezone(new DateTimeZone('Europe/Berlin'))->format('Y-m-d H:i:s');
}

$events = [];
foreach ($json['termine'] as $t) {
    if (!is_array($t)) {
        continue;
    }

    $bildUrl    = null;
    $bildBreite = null;
    $bildHoehe  = null;
    if (!empty($t['bild']) && is_array($t['bild']) && !empty($t['bild']['url'])) {
        $bildUrl    = (string)$t['bild']['url'];
        $bildBreite = isset($t['bild']['breite']) ? (int)$t['bild']['breite'] : null;
        $bildHoehe  = isset($t['bild']['hoehe'])  ? (int)$t['bild']['hoehe']  : null;
    }

    $events[] = [
        'titel'        => (string)($t['titel'] ?? ''),
        'start_date'   => va_ortszeit($t['beginn'] ?? ''),
        'end_date'     => va_ortszeit($t['ende'] ?? ''),
        'ganztags'     => !empty($t['ganztags']),
        'bild_url'     => $bildUrl,
        'bild_breite'  => $bildBreite,
        'bild_hoehe'   => $bildHoehe,
        // Das Plugin kennt keinen Ort; Feld bleibt für das Modul erhalten.
        'venue'        => '',
        'beschreibung' => (string)($t['beschreibung'] ?? ''),
    ];
}

proxy_json_exit(['events' => $events]);
