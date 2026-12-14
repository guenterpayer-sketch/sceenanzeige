# PWA der Mobil-Ansicht (Schritt 39)

`musik.tcpayer.de` lässt sich am Handy als App installieren.

| Datei | Zweck |
|---|---|
| `logo-original.webp` | Vorlage (rot auf weiß, 1510×2000) |
| `logo-rot.png`, `logo-weiss.png` | freigestellt, transparenter Hintergrund (erzeugt) |
| `icons-bauen.py` | erzeugt die freigestellten Logos + alle App-Icons |

Icons neu bauen (Pillow nötig: `pip install pillow`):

```bash
python3 04_pwa_musik/icons-bauen.py
```

Das Skript schreibt nach `02_ordnerstruktur/musik.tcpayer.de/app-icons/` (Live) und
`02_ordnerstruktur/testmon.spass-am-tanzen.de/mobil/app-icons/` (Staging).

**Ordnername nicht `icons/`:** all-inkl leitet `/icons/` serverweit auf die
Apache-Standardsymbole um — eigene Dateien unter diesem Pfad liefern 404.

## Installieren (Gäste)

- **Android/Chrome:** Menü ⋮ → »App installieren« bzw. »Zum Startbildschirm hinzufügen«.
- **iPhone/Safari:** Teilen-Symbol → »Zum Home-Bildschirm«.

## Hinweise

- Name/Kurzname stehen in `manifest.webmanifest`; am iPhone zusätzlich
  `apple-mobile-web-app-title` in `index.html`. Bereits installierte Apps
  übernehmen Namensänderungen verzögert (Android) bzw. nach meinem Wissensstand
  gar nicht (iPhone: neu hinzufügen).
- Der Service Worker cacht keine Inhalte — siehe Kommentar in `sw.js`.
