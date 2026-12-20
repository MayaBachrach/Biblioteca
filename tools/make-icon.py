"""Biblioteca app icon: one bold serif "B" filled with the red/black stripe texture, on warm cream.
Design notes: single idea, high contrast, distinctive treatment (the letter *is* the texture), legible at 40px.
Run from the repo root: python3 tools/make-icon.py   (font: Playfair Display Black, SIL OFL)"""
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops
import base64, io

S = 2
N = 1024 * S
src = Image.open('img/stripes.jpg').convert('RGB')
tex = src.crop((90, 260, 90 + 480, 260 + 480)).resize((N, N), Image.LANCZOS)
tex = ImageChops.screen(tex, Image.new('RGB', (N, N), (40, 0, 0)))          # slightly brighter reds

# warm cream background with a soft top-to-bottom gradient
bg = Image.new('RGB', (N, N))
bd = ImageDraw.Draw(bg)
for y in range(N):
    t = y / N
    bd.line([(0, y), (N, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip((255, 250, 244), (246, 232, 220))))

font = ImageFont.truetype('tools/PlayfairDisplay-Black.ttf', int(N * 0.86))
def mask_for(dx=0, dy=0):
    m = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(m)
    bb = d.textbbox((0, 0), 'B', font=font)
    pos = ((N - (bb[2] - bb[0])) / 2 - bb[0] + dx, (N - (bb[3] - bb[1])) / 2 - bb[1] + dy)
    d.text(pos, 'B', font=font, fill=255)
    return m
mask = mask_for()

shadow = mask_for(0, 22 * S).filter(ImageFilter.GaussianBlur(18 * S)).point(lambda v: int(v * 0.5))
bg.paste(Image.new('RGB', (N, N), (60, 8, 12)), (0, 0), shadow)
bg.paste(tex, (0, 0), mask)
hi = ImageChops.subtract(mask, mask.transform((N, N), Image.AFFINE, (1, 0, 0, 0, 1, -6 * S)))   # fine top-edge highlight
bg.paste(Image.new('RGB', (N, N), (255, 232, 226)), (0, 0), hi.point(lambda v: int(v * 0.55)))

for n, name in ((512, 'icon-512'), (192, 'icon-192'), (180, 'icon-180')):
    bg.resize((n, n), Image.LANCZOS).save(f'img/{name}.png', optimize=True)
buf = io.BytesIO()
bg.resize((256, 256), Image.LANCZOS).save(buf, 'PNG')
open('img/icon.svg', 'w').write(
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 256 256">'
    f'<image width="256" height="256" xlink:href="data:image/png;base64,{base64.b64encode(buf.getvalue()).decode()}"/></svg>')
