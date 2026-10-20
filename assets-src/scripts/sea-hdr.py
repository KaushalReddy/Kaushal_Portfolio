# Replaces the lower hemisphere of an equirect Radiance HDR with the mirrored sky (x 0.8): the sea reflects sky, so
# grazing reflections and the ship's bounce light see sky-coloured light from below instead of the photo's dark ground.
# usage: python3 -I sea-hdr.py <in.hdr> <out.hdr>
import sys
import numpy as np

def read(path):
    data = open(path, "rb").read()
    head_end = data.index(b"\n\n") + 2
    rest = data[head_end:]
    line_end = rest.index(b"\n")
    _, H, _, W = rest[:line_end].split()
    H, W = int(H), int(W)
    p = line_end + 1
    img = np.zeros((H, W, 4), np.uint8)
    for y in range(H):
        assert rest[p] == 2 and rest[p + 1] == 2, "only new-style RLE is supported"
        p += 4
        for c in range(4):
            x = 0
            while x < W:
                n = rest[p]; p += 1
                if n > 128:
                    n -= 128; img[y, x:x + n, c] = rest[p]; p += 1
                else:
                    img[y, x:x + n, c] = np.frombuffer(rest[p:p + n], np.uint8); p += n
                x += n
    e = img[..., 3].astype(np.int32)
    return img[..., :3] * np.where(e > 0, np.ldexp(1.0, e - 136), 0)[..., None]

def rgbe(rgb):
    m = rgb.max(-1)
    mant, ex = np.frexp(m)
    out = np.zeros(rgb.shape[:2] + (4,), np.uint8)
    ok = m > 1e-32
    scale = np.where(ok, mant * 256.0 / np.where(ok, m, 1), 0)
    out[..., :3] = np.clip(rgb * scale[..., None], 0, 255).astype(np.uint8)
    out[..., 3] = np.where(ok, ex + 128, 0)
    return out

def encode_channel(row):
    out = bytearray(); i = 0; n = len(row)
    while i < n:
        run = 1
        while i + run < n and run < 127 and row[i + run] == row[i]: run += 1
        if run >= 3:
            out += bytes([128 + run, row[i]]); i += run; continue
        j = i
        while j < n and j - i < 128 and not (j + 2 < n and row[j] == row[j + 1] == row[j + 2]): j += 1
        out += bytes([j - i]) + bytes(row[i:j]); i = j
    return out

def write(path, rgb):
    H, W, _ = rgb.shape
    px = rgbe(rgb)
    out = bytearray(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n" + f"-Y {H} +X {W}\n".encode())
    for y in range(H):
        out += bytes([2, 2, W >> 8, W & 255])
        for c in range(4): out += encode_channel(px[y, :, c])
    open(path, "wb").write(out)

rgb = read(sys.argv[1])
H = rgb.shape[0]
rgb[H // 2:] = rgb[: H // 2][::-1] * 0.8
write(sys.argv[2], rgb)
check = read(sys.argv[2])
print("max relative error", float(np.abs(check - rgb).max() / rgb.max()), "rows replaced", H - H // 2)
