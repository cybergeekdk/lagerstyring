"""Tegner appens baggrund (jernbane med ERTMS-balise og stopmærke).

Kør: python app/scripts/tegn_baggrund.py app/assets/baggrund.jpg  (kræver Pillow)
"""
import sys
from PIL import Image, ImageDraw, ImageFilter

S = 2  # supersampling
W, H = 1080 * S, 1920 * S
img = Image.new("RGB", (W, H))
d = ImageDraw.Draw(img)

# Himmel
hor = int(H * 0.42)
for y in range(hor):
    t = y / hor
    c = (int(120 + 100 * t), int(170 + 70 * t), int(220 + 25 * t))
    d.line([(0, y), (W, y)], fill=c)
# Bakker
d.polygon([(0, hor - 140 * S), (W * 0.3, hor - 200 * S), (W * 0.6, hor - 120 * S), (W, hor - 180 * S), (W, hor), (0, hor)], fill=(140, 175, 150))
d.polygon([(0, hor - 60 * S), (W * 0.4, hor - 100 * S), (W * 0.75, hor - 50 * S), (W, hor - 80 * S), (W, hor), (0, hor)], fill=(110, 155, 115))
# Mark
for y in range(hor, H):
    t = (y - hor) / (H - hor)
    d.line([(0, y), (W, y)], fill=(int(105 - 30 * t), int(150 - 40 * t), int(90 - 25 * t)))

vx = W * 0.5  # forsvindingspunkt
def persp(x_bund, y):
    """x ved bunden -> x ved højden y (lineær perspektiv mod vx, hor)."""
    t = (y - hor) / (H - hor)
    return vx + (x_bund - vx) * t

# Skærver (ballast)
bal_v, bal_h = -W * 0.35, W * 1.35
d.polygon([(vx - 6 * S, hor), (vx + 6 * S, hor), (bal_h, H), (bal_v, H)], fill=(150, 140, 128))

# Sveller: placeret med perspektiv (afstand mellem dem vokser mod bunden)
sv_v, sv_h = -W * 0.12, W * 1.12
y = hor + 4 * S
step = 2 * S
while y < H:
    t = (y - hor) / (H - hor)
    tyk = max(1, int(28 * S * t))
    x1, x2 = persp(sv_v, y), persp(sv_h, y)
    d.rectangle([x1, y, x2, y + tyk], fill=(95, 80, 68))
    step = 6 * S + 160 * S * t * t
    y += step + tyk

# Skinner
for xb in (W * 0.12, W * 0.88):
    for off, farve in ((0, (70, 70, 75)), (14 * S, (200, 200, 205))):
        d.polygon([(vx - 1, hor), (vx + 1, hor), (persp(xb + off + 22 * S, H), H), (persp(xb + off, H), H)], fill=farve)

# Eurobaliser (gule kasser midt mellem skinnerne) i to grupper
def balise(yb, bredde):
    t = (yb - hor) / (H - hor)
    bw = bredde * S * t
    bh = bw * 0.45
    cx = vx
    d.rounded_rectangle([cx - bw / 2, yb - bh, cx + bw / 2, yb], radius=int(6 * S * t) + 1, fill=(240, 196, 25), outline=(120, 95, 10), width=max(1, int(3 * S * t)))
balise(hor + (H - hor) * 0.55, 260)
balise(hor + (H - hor) * 0.62, 260)
balise(hor + (H - hor) * 0.22, 260)
balise(hor + (H - hor) * 0.245, 260)

# Køreledningsmaster
def mast(xb, yfod):
    t = (yfod - hor) / (H - hor)
    x = persp(xb, yfod)
    h = 1500 * S * t
    b = max(2, 22 * S * t)
    d.rectangle([x - b / 2, yfod - h, x + b / 2, yfod], fill=(95, 100, 105))
    arm = vx - x
    d.line([(x, yfod - h * 0.93), (x + arm, yfod - h * 0.93)], fill=(95, 100, 105), width=int(max(2, b * 0.5)))
    return (x + arm, yfod - h * 0.9)
punkter = []
for f in (0.08, 0.18, 0.35, 0.62, 1.0):
    yf = hor + (H - hor) * f
    punkter.append(mast(-W * 0.25, yf))
# Køreledning
punkter.sort(key=lambda p: p[1])
d.line([(vx, hor - 40 * S)] + [(vx, p[1]) for p in punkter], fill=(60, 60, 65), width=3 * S)

# ERTMS-stopmærke: blåt skilt med gul trekant, på stander til højre
yf = hor + (H - hor) * 0.48
t = (yf - hor) / (H - hor)
x = persp(W * 1.15, yf)
ph = 700 * S * t
d.rectangle([x - 8 * S * t, yf - ph, x + 8 * S * t, yf], fill=(150, 150, 155))
s = 260 * S * t
top = yf - ph - s * 0.6
d.rectangle([x - s / 2, top, x + s / 2, top + s], fill=(0, 70, 160), outline=(255, 255, 255), width=int(8 * S * t))
m = s * 0.2
d.polygon([(x - s / 2 + m, top + m * 1.2), (x + s / 2 - m, top + m * 1.2), (x, top + s - m)], fill=(250, 205, 30))

# Tog i det fjerne
tw = 120 * S
d.rounded_rectangle([vx - tw / 2, hor - 80 * S, vx + tw / 2, hor + 4 * S], radius=18 * S, fill=(200, 30, 40))
d.rectangle([vx - tw / 2 + 12 * S, hor - 62 * S, vx + tw / 2 - 12 * S, hor - 34 * S], fill=(40, 50, 70))
d.ellipse([vx - 40 * S, hor - 16 * S, vx - 24 * S, hor], fill=(255, 250, 200))
d.ellipse([vx + 24 * S, hor - 16 * S, vx + 40 * S, hor], fill=(255, 250, 200))

img = img.resize((W // S, H // S), Image.LANCZOS)
img.save(sys.argv[1], "JPEG", quality=82, optimize=True, progressive=True)
