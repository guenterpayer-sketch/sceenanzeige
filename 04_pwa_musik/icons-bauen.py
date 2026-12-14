#!/usr/bin/env python3
"""
04_pwa_musik/icons-bauen.py

Erzeugt aus dem Logo (logo-original.webp, rot auf weiss) alles, was die
installierbare Mobil-Ansicht (PWA, Schritt 39) an Bildern braucht:

  04_pwa_musik/logo-rot.png      freigestellt, Markenrot, transparenter Grund
  04_pwa_musik/logo-weiss.png    freigestellt, weiss, transparenter Grund

  und je Zielordner (Live musik.tcpayer.de + Staging testmon/mobil):
  app-icons/icon-192.png         App-Icon (purpose "any")
  app-icons/icon-512.png         App-Icon (purpose "any")
  app-icons/icon-maskable-512.png  Android darf rund/eckig zuschneiden
                                 -> Logo kleiner, innerhalb der Safe Zone
  app-icons/apple-touch-icon.png 180 px fuer iPhone/iPad
  app-icons/favicon-32.png       Browser-Tab

  Ordnername bewusst NICHT "icons": all-inkl leitet /icons/ serverweit auf
  die Apache-Standardsymbole um (Alias) -> eigene Dateien dort liefern 404.

Motiv: weisses Logo auf Markenrot #ad2121 (Entscheidung Schritt 39).

Freistellen: Die Vorlage enthaelt nur Rot (ca. 173/32/32) und Weiss. Der
Gruenkanal trennt beide sauber (32 vs. 255); aus ihm wird die Deckkraft
gerechnet -> weiche Kanten bleiben erhalten, kein harter Schwellwert.

Anders als 03_windows_launcher/icon-bauen.py braucht dieses Skript Pillow
(Skalieren eines Pixelbilds ist ohne Bildbibliothek nicht sinnvoll):
    pip install pillow
Aufruf (aus dem Repo-Stamm):
    python3 04_pwa_musik/icons-bauen.py
"""

from pathlib import Path

from PIL import Image

ROT = (0xAD, 0x21, 0x21)
WEISS = (255, 255, 255)

HIER = Path(__file__).resolve().parent
REPO = HIER.parent
QUELLE = HIER / 'logo-original.webp'

ZIELE = [
    REPO / '02_ordnerstruktur' / 'musik.tcpayer.de' / 'app-icons',
    REPO / '02_ordnerstruktur' / 'testmon.spass-am-tanzen.de' / 'mobil' / 'app-icons',
]

# Logo-Hoehe als Anteil der Kantenlaenge.
#  - any/apple: Logo fuellt das Icon gut, etwas Rand bleibt.
#  - maskable: Android garantiert nur einen Kreis mit 80 % Durchmesser
#    (Safe Zone). Das Logo ist hochkant (B/H ~ 0,755); seine Diagonale
#    (~1,25 x Hoehe) muss in diesen Kreis -> Hoehe <= 0,64. Mit Luft: 0,60.
HOEHE_ANY = 0.76
HOEHE_MASKABLE = 0.60
HOEHE_FAVICON = 0.84


def freistellen(farbe):
    """Logo als RGBA in der gewuenschten Farbe, Deckkraft aus dem Gruenkanal."""
    src = Image.open(QUELLE).convert('RGB')
    gruen = src.getchannel('G')
    # 255 (weiss) -> 0 deckend, <=40 (rot) -> voll deckend, dazwischen linear
    alpha = gruen.point(lambda g: max(0, min(255, round((255 - g) * 255 / (255 - 40)))))
    bild = Image.new('RGBA', src.size, farbe + (0,))
    bild.putalpha(alpha)
    # auf den sichtbaren Inhalt zuschneiden
    return bild.crop(alpha.getbbox())


def icon(logo, kante, anteil):
    """Quadratisches Icon: Logo (weiss) mittig auf Markenrot."""
    hoehe = round(kante * anteil)
    breite = round(logo.width * hoehe / logo.height)
    klein = logo.resize((breite, hoehe), Image.LANCZOS)
    grund = Image.new('RGBA', (kante, kante), ROT + (255,))
    grund.alpha_composite(klein, ((kante - breite) // 2, (kante - hoehe) // 2))
    return grund.convert('RGB')


def main():
    logo_rot = freistellen(ROT)
    logo_weiss = freistellen(WEISS)
    logo_rot.save(HIER / 'logo-rot.png', optimize=True)
    logo_weiss.save(HIER / 'logo-weiss.png', optimize=True)

    dateien = {
        'icon-192.png': icon(logo_weiss, 192, HOEHE_ANY),
        'icon-512.png': icon(logo_weiss, 512, HOEHE_ANY),
        'icon-maskable-512.png': icon(logo_weiss, 512, HOEHE_MASKABLE),
        'apple-touch-icon.png': icon(logo_weiss, 180, HOEHE_ANY),
        'favicon-32.png': icon(logo_weiss, 32, HOEHE_FAVICON),
    }
    for ziel in ZIELE:
        ziel.mkdir(parents=True, exist_ok=True)
        for name, bild in dateien.items():
            bild.save(ziel / name, optimize=True)
            print(ziel.relative_to(REPO) / name)


if __name__ == '__main__':
    main()
