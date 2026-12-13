<?php
/**
 * includes/VeranstaltungKategorien.php
 *
 * Kategorien des Veranstaltungskalenders auf tcpayer.de (WP-Plugin
 * »TC Veranstaltungen«, öffentliche REST-API tcp-events/v1, kein Key).
 * Die IDs (8/9/10) sind dieselben wie zu The-Events-Calendar-Zeiten — das
 * Plugin nutzt dieselbe Taxonomie, gespeicherte Instanz-Filter passen weiter.
 *
 * Gebraucht von proxies/veranstaltung-kategorien.php → Checkboxen im
 * Instanz-Editor. Ein Abgleich gespeicherter IDs vor jeder Termin-Abfrage
 * (früher nötig, weil The Events Calendar bei unbekannter ID mit HTTP 400
 * antwortete) entfällt: das neue Plugin ignoriert unbekannte IDs still.
 *
 * Kurzer Datei-Cache (1 h) im cache/-Verzeichnis.
 */

declare(strict_types=1);

require_once __DIR__ . '/NcCache.php';

final class VeranstaltungKategorien
{
    private const API_URL   = 'https://tcpayer.de/wp-json/tcp-events/v1/kategorien';
    private const CACHE_SEK = 3600;
    private const DATEI     = 'va_kategorien.json';

    /**
     * Alle Kategorien als [{id, name, anzahl}], alphabetisch.
     * null = API nicht erreichbar und auch kein (abgelaufener) Cache vorhanden.
     */
    public static function laden(): ?array
    {
        $pfad = NcCache::verzeichnis() . '/' . self::DATEI;

        $alt = null;
        if (is_file($pfad)) {
            $alt = json_decode((string)@file_get_contents($pfad), true);
            if (is_array($alt) && (time() - (int)@filemtime($pfad)) < self::CACHE_SEK) {
                return $alt;
            }
        }

        $frisch = self::holen();
        if ($frisch === null) {
            // Lieber eine veraltete Liste als gar keine.
            return is_array($alt) ? $alt : null;
        }
        @file_put_contents($pfad, json_encode($frisch, JSON_UNESCAPED_UNICODE), LOCK_EX);
        return $frisch;
    }

    private static function holen(): ?array
    {
        $ch = curl_init(self::API_URL);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 10,
            CURLOPT_HTTPHEADER     => ['Accept: application/json'],
            CURLOPT_USERAGENT      => 'TanzschuleMonitor/1.0',
        ]);
        $antwort  = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);

        if ($antwort === false || $httpCode >= 400) {
            return null;
        }
        $json = json_decode((string)$antwort, true);
        if (!is_array($json) || !isset($json['kategorien']) || !is_array($json['kategorien'])) {
            return null;
        }

        $liste = [];
        foreach ($json['kategorien'] as $k) {
            if (!is_array($k) || !isset($k['id'])) {
                continue;
            }
            $liste[] = [
                'id'     => (int)$k['id'],
                'name'   => html_entity_decode((string)($k['name'] ?? ''), ENT_QUOTES, 'UTF-8'),
                'anzahl' => (int)($k['anzahl'] ?? 0),
            ];
        }
        usort($liste, static fn($a, $b) => strcasecmp($a['name'], $b['name']));
        return $liste;
    }
}
