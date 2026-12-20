"""Biblioteca app icon: red/black stripe texture field with a big white serif "B" engraved into it.
Font: Playfair Display Black (SIL OFL). Run from the repo root: python3 tools/make-icon.py"""
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops
import base64, io

S = 2
N = 1024 * S
src = Image.open('img/stripes.jpg').convert('RGB')
tex = src.crop((90, 260, 90 + 480, 260 + 480)).resize((N, N), Image.LANCZOS)
tex = ImageChops.screen(tex, Image.new('RGB', (N, N), (40, 0, 0)))
tex = Image.blend(tex, Image.new('RGB', (N, N), (2, 1, 2)), 0.18)

font = ImageFont.truetype('tools/PlayfairDisplay-Black.ttf', int(N * 0.80))
def letter(dx=0, dy=0):
    m = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(m)
    bb = d.textbbox((0, 0), 'B', font=font)
    d.text(((N - (bb[2] - bb[0])) / 2 - bb[0] + dx, (N - (bb[3] - bb[1])) / 2 - bb[1] + dy), 'B', font=font, fill=255)
    return m
mask = letter()
off = 16 * S

# face of the cut: warm white with a gentle top-to-bottom falloff (the floor of the engraving)
face = Image.new('RGB', (N, N))
fd = ImageDraw.Draw(face)
for y in range(N):
    v = 1 - 0.10 * (y / N)
    fd.line([(0, y), (N, y)], fill=(int(255 * v), int(252 * v), int(249 * v)))

bg = tex.copy()
# light catching the lower-right lip just outside the cut
rim = ImageChops.subtract(letter(off // 2, off // 2), mask).filter(ImageFilter.GaussianBlur(2 * S))
bg.paste(Image.new('RGB', (N, N), (255, 120, 100)), (0, 0), rim.point(lambda v: int(v * 0.55)))
# dark halo outside the cut on the upper-left (the wall of the cut)
wall = ImageChops.subtract(letter(-off // 2, -off // 2), mask).filter(ImageFilter.GaussianBlur(3 * S))
bg.paste(Image.new('RGB', (N, N), (0, 0, 0)), (0, 0), wall.point(lambda v: int(v * 0.8)))
bg.paste(face, (0, 0), mask)
# inner shadow: the upper-left walls cast onto the floor of the cut
inv = ImageChops.invert(letter(off, off * 1.3)).filter(ImageFilter.GaussianBlur(9 * S))
inner = ImageChops.multiply(inv, mask).point(lambda v: int(v * 1.0))
bg.paste(Image.new('RGB', (N, N), (70, 30, 30)), (0, 0), inner)
# thin bright edge on the lower-right inside lip
edge = ImageChops.subtract(mask, letter(-3 * S, -3 * S)).filter(ImageFilter.GaussianBlur(1.2 * S))
bg.paste(Image.new('RGB', (N, N), (255, 255, 255)), (0, 0), edge.point(lambda v: int(v * 0.8)))

for n, name in ((512, 'icon-512'), (192, 'icon-192'), (180, 'icon-180')):
    bg.resize((n, n), Image.LANCZOS).save(f'img/{name}.png', optimize=True)
buf = io.BytesIO()
bg.resize((256, 256), Image.LANCZOS).save(buf, 'PNG')
open('img/icon.svg', 'w').write(
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 256 256">'
    f'<image width="256" height="256" xlink:href="data:image/png;base64,{base64.b64encode(buf.getvalue()).decode()}"/></svg>')
