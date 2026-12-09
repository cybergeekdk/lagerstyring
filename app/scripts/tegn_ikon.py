"""Tegner appens ikon: QR-hjørner, spor og ERTMS-trekant.

Kør: python app/scripts/tegn_ikon.py app/assets  (kræver Pillow)
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ud = Path(sys.argv[1])
N = 1024
BLAA = (0, 70, 160)
GUL = (250, 205, 30)
HVID = (255, 255, 255)


def motiv(d, s, ox=0, oy=0, hul=BLAA, farve_qr=HVID, farve_spor=HVID, farve_trekant=GUL):
    """Tegn motivet i et kvadrat med siden s, forskudt (ox, oy)."""
    def r(x0, y0, x1, y1, f):
        d.rectangle([ox + x0 * s, oy + y0 * s, ox + x1 * s, oy + y1 * s], fill=f)

    # QR-positionsmærker i tre hjørner
    for (x, y) in ((0.12, 0.12), (0.64, 0.12), (0.12, 0.64)):
        t = 0.24
        r(x, y, x + t, y + t, farve_qr)
        r(x + 0.04, y + 0.04, x + t - 0.04, y + t - 0.04, hul)
        r(x + 0.08, y + 0.08, x + t - 0.08, y + t - 0.08, farve_qr)
    # Spor mod nederste højre hjørne
    for xb in (0.62, 0.86):
        d.polygon(
            [(ox + (xb - 0.015) * s, oy + 0.88 * s), (ox + (xb + 0.015) * s, oy + 0.88 * s),
             (ox + (0.74 + (xb - 0.74) * 0.35 + 0.006) * s, oy + 0.62 * s),
             (ox + (0.74 + (xb - 0.74) * 0.35 - 0.006) * s, oy + 0.62 * s)],
            fill=farve_spor)
    for i, y in enumerate((0.66, 0.72, 0.79, 0.86)):
        w = 0.05 + i * 0.035
        r(0.74 - w - 0.04, y, 0.74 + w + 0.04, y + 0.012 + i * 0.004, farve_spor)
    # ERTMS-trekant
    d.polygon([(ox + 0.40 * s, oy + 0.40 * s), (ox + 0.60 * s, oy + 0.40 * s), (ox + 0.50 * s, oy + 0.58 * s)],
              fill=farve_trekant)


def tegn(baggrund, s=N, skala=1.0, **kw):
    img = Image.new("RGBA", (s, s), baggrund)
    d = ImageDraw.Draw(img)
    inner = s * skala
    off = (s - inner) / 2
    motiv(d, inner, off, off, hul=baggrund, **kw)
    return img


# Ikon til iOS (ingen gennemsigtighed)
tegn(BLAA + (255,)).convert("RGB").save(ud / "icon.png")
# Android adaptivt ikon: forgrund i midterzonen, baggrund ensfarvet
tegn((0, 0, 0, 0), skala=0.62).save(ud / "android-icon-foreground.png")
Image.new("RGB", (N, N), BLAA).save(ud / "android-icon-background.png")
tegn((0, 0, 0, 0), skala=0.62, farve_qr=HVID, farve_spor=HVID, farve_trekant=HVID).save(
    ud / "android-icon-monochrome.png")
# Splash-ikon og favicon
tegn((0, 0, 0, 0), farve_qr=BLAA, farve_spor=BLAA).save(ud / "splash-icon.png")
tegn(BLAA + (255,), s=48).save(ud / "favicon.png")
