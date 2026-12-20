"""Biblioteca app icon: red/black stripe texture field with a big, rounded white "B".
The B is drawn from pills (no font) so every bowl is fully curved.
Run from the repo root: python3 tools/make-icon.py"""
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import base64, io

S = 2
N = 1024 * S
src = Image.open('img/stripes.jpg').convert('RGB')
tex = src.crop((90, 260, 90 + 480, 260 + 480)).resize((N, N), Image.LANCZOS)
tex = ImageChops.screen(tex, Image.new('RGB', (N, N), (40, 0, 0)))
tex = Image.blend(tex, Image.new('RGB', (N, N), (2, 1, 2)), 0.18)      # calm the texture so the letter reads

def rr(d, box, r, fill, corners=(True, True, True, True)):
    box = tuple(int(v) for v in box); r = max(1, min(int(r), (box[3]-box[1])//2 - 1, (box[2]-box[0])//2 - 1))
    d.rounded_rectangle(box, radius=r, fill=fill, corners=corners)

def letter(dx=0, dy=0):
    m = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(m)
    h, t = int(N * 0.60), int(N * 0.10)
    w1, w2 = int(N * 0.40), int(N * 0.45)
    x0 = (N - w2) // 2 - int(N * 0.02) + dx
    y0 = (N - h) // 2 + dy
    h1 = int(h * 0.50); y1 = y0 + h1 - int(t * 0.15)     # lower bowl starts slightly above upper bowl's end
    sq = (False, True, True, False)
    rr(d, (x0, y0, x0 + t * 1.15, y0 + h), int(t * 0.5), 255)                  # stem
    rr(d, (x0, y0, x0 + w1, y0 + h1), h1 // 2, 255, sq)                        # upper bowl
    rr(d, (x0, y1, x0 + w2, y0 + h), (y0 + h - y1) // 2, 255, sq)             # lower bowl
    c = int(t * 0.85)                                                         # counters (holes)
    rr(d, (x0 + t, y0 + t, x0 + w1 - t, y0 + h1 - int(t * 0.55)), (h1 - t - int(t * 0.55)) // 2, 0, sq)
    rr(d, (x0 + t, y1 + int(t * 0.55), x0 + w2 - t, y0 + h - t), (y0 + h - t - y1 - int(t * 0.55)) // 2, 0, sq)
    return m.filter(ImageFilter.GaussianBlur(1.2 * S))

mask = letter()
bg = tex.copy()
shadow = letter(0, 16 * S).filter(ImageFilter.GaussianBlur(22 * S)).point(lambda v: int(v * 0.55))
bg.paste(Image.new('RGB', (N, N), (0, 0, 0)), (0, 0), shadow)
bg.paste(Image.new('RGB', (N, N), (255, 255, 255)), (0, 0), mask)

for n, name in ((512, 'icon-512'), (192, 'icon-192'), (180, 'icon-180')):
    bg.resize((n, n), Image.LANCZOS).save(f'img/{name}.png', optimize=True)
buf = io.BytesIO()
bg.resize((256, 256), Image.LANCZOS).save(buf, 'PNG')
open('img/icon.svg', 'w').write(
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 256 256">'
    f'<image width="256" height="256" xlink:href="data:image/png;base64,{base64.b64encode(buf.getvalue()).decode()}"/></svg>')
