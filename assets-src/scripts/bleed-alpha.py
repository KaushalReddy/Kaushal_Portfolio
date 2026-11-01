"""Fills the see-through texels of RGBA textures with the mean colour of the opaque ones (in place).

Foliage cards keep white (or black) in their transparent texels; the GPU's smaller mip levels average those into the
leaves, so trees seen from afar read white. Usage: python3 -I bleed-alpha.py <texture.png> ...
"""
import sys
from PIL import Image

for path in sys.argv[1:]:
    im = Image.open(path)
    if im.mode != "RGBA":
        continue
    px = im.load()
    w, h = im.size
    opaque = [px[x, y][:3] for y in range(0, h, 2) for x in range(0, w, 2) if px[x, y][3] >= 128]
    if not opaque:
        continue
    mean = tuple(sum(c[i] for c in opaque) // len(opaque) for i in range(3))
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 128:
                px[x, y] = (*mean, a)
    im.save(path)
    print(path.split("/")[-1], "filled with", mean)
