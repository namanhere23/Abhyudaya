"""Renders the Abhyudaya mark into the Expo icon set (supersampled 4x for clean edges)."""
import sys
from PIL import Image, ImageDraw

OUT = sys.argv[1]
RAAT = (10, 18, 48, 255)
WHITE = (255, 255, 255, 255)
KESARI = (240, 138, 36, 255)
HARA = (18, 138, 74, 255)
SS = 4

def mark(draw, s, ox, oy, lane=WHITE, lane2=(150, 155, 172, 255), tricolour=True):  # lane2: white at 55% over Raat
    """Mark in a 64-unit box scaled by s, origin (ox, oy). Matches apps/web/public/icon.svg."""
    u = lambda v: v * s
    w = u(4.5)
    def arc(r, col):
        cx, cy = ox + u(32), oy + u(44)
        draw.arc([cx - u(r) - w / 2, cy - u(r) - w / 2, cx + u(r) + w / 2, cy + u(r) + w / 2], 180, 360, fill=col, width=int(w))
        for x in (cx - u(r), cx + u(r)):
            draw.ellipse([x - w / 2, cy - w / 2, x + w / 2, cy + w / 2], fill=col)
    arc(20, lane)
    arc(11.5, lane2)
    cx, cy, r = ox + u(32), oy + u(41.5), u(5)
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=KESARI)
    y = oy + u(51.5)
    def seg(x1, x2, col, caps):
        draw.rectangle([ox + u(x1), y - w / 2, ox + u(x2), y + w / 2], fill=col)
        for x in caps:
            draw.ellipse([ox + u(x) - w / 2, y - w / 2, ox + u(x) + w / 2, y + w / 2], fill=col)
    if tricolour:
        seg(10, 24.7, KESARI, (10,))
        seg(24.7, 39.3, lane, ())
        seg(39.3, 54, HARA, (54,))
    else:
        seg(10, 54, lane, (10, 54))

# Visible extent of the mark in its 64-unit box (arcs, sun and horizon including stroke half-widths).
BOX_W, CX, CY = 48.5, 32.0, 37.75

def render(name, size, bg, fill):
    """`fill`: share of the canvas width the mark's visible extent should occupy."""
    big = size * SS
    im = Image.new('RGBA', (big, big), bg)
    d = ImageDraw.Draw(im)
    s = fill * big / BOX_W
    mark(d, s, big / 2 - CX * s, big / 2 - CY * s)
    im.resize((size, size), Image.LANCZOS).save(f'{OUT}/{name}')

render('icon.png', 1024, RAAT, 0.58)                 # iOS / store icon: full-bleed Raat
render('adaptive-icon.png', 1024, (0, 0, 0, 0), 0.5)  # Android foreground inside the 66% safe circle
render('splash-icon.png', 512, (0, 0, 0, 0), 0.86)   # centred on Raat by expo-splash-screen
render('favicon.png', 96, RAAT, 0.74)
render('abhyudaya-mark.png', 128, (0, 0, 0, 0), 0.94)
print('ok')
