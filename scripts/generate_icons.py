#!/usr/bin/env python3
"""依存ライブラリなしで拡張機能用のPNGアイコンを生成する。
赤背景に「再生三角 + タイムラインの一部分だけハイライト」を描き、
"区間だけ再生" のニュアンスを表現する。サイズ 16/48/128。"""
import os
import struct
import zlib

RED = (204, 0, 0)        # YouTube風の赤背景
WHITE = (255, 255, 255)  # 三角・ハイライト区間

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "icons")


def clampf(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def blend(dst, src, a):
    return tuple(round(dst[i] * (1 - a) + src[i] * a) for i in range(3))


def in_rrect(px, py, x0, y0, x1, y1, r):
    """角丸長方形の内側か。"""
    if px < x0 or px > x1 or py < y0 or py > y1:
        return False
    dx = max((x0 + r) - px, px - (x1 - r), 0.0)
    dy = max((y0 + r) - py, py - (y1 - r), 0.0)
    return dx * dx + dy * dy <= r * r


def in_triangle(px, py, size):
    """右向きの再生三角（やや上寄せ）。"""
    left = size * 0.37
    right = size * 0.65
    top = size * 0.24
    bottom = size * 0.60
    if px < left or px > right:
        return False
    t = (px - left) / (right - left)
    half = (bottom - top) / 2 * (1 - t)
    mid = (top + bottom) / 2
    return mid - half <= py <= mid + half


def in_harrow(px, py, size):
    """区間を表す両矢印 ↔（横バー + 両端の矢じり）。"""
    mid = size * 0.75            # 縦中心
    sx0, sx1 = size * 0.40, size * 0.60   # バーの両端
    bar_h = size * 0.06          # バーの太さ
    head_w = size * 0.08         # 矢じりの長さ
    head_h = size * 0.18         # 矢じりの高さ

    # 中央の横バー
    if sx0 <= px <= sx1 and abs(py - mid) <= bar_h / 2:
        return True
    # 左の矢じり（左向き）: tip=sx0-head_w, base=sx0
    if sx0 - head_w <= px <= sx0:
        t = (px - (sx0 - head_w)) / head_w
        if abs(py - mid) <= (head_h / 2) * t:
            return True
    # 右の矢じり（右向き）: base=sx1, tip=sx1+head_w
    if sx1 <= px <= sx1 + head_w:
        t = ((sx1 + head_w) - px) / head_w
        if abs(py - mid) <= (head_h / 2) * t:
            return True
    return False


def pixel(px, py, size):
    # 背景（角丸）。外側は透明。
    if not in_rrect(px, py, 0, 0, size, size, size * 0.22):
        return (0, 0, 0, 0)

    color = list(RED)

    # タイムライン（下部の細いトラック・文脈用に薄く）
    tx0, tx1 = size * 0.18, size * 0.82
    ty0, ty1 = size * 0.71, size * 0.79
    track_r = (ty1 - ty0) / 2
    if in_rrect(px, py, tx0, ty0, tx1, ty1, track_r):
        color = list(blend(color, WHITE, 0.35))

    # 区間を示す両矢印 ↔
    if in_harrow(px, py, size):
        color = list(WHITE)

    # 再生三角（最前面）
    if in_triangle(px, py, size):
        color = list(WHITE)

    return (color[0], color[1], color[2], 255)


def make_png(path, size):
    raw = bytearray()
    for y in range(size):
        raw.append(0)  # フィルタタイプ: None
        for x in range(size):
            raw.extend(pixel(x + 0.5, y + 0.5, size))

    def chunk(typ, data):
        return (
            struct.pack(">I", len(data))
            + typ
            + data
            + struct.pack(">I", zlib.crc32(typ + data) & 0xFFFFFFFF)
        )

    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), 9)
    with open(path, "wb") as f:
        f.write(sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b""))


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for size in (16, 48, 128):
        make_png(os.path.join(OUT_DIR, f"icon{size}.png"), size)
        print(f"wrote icon{size}.png")


if __name__ == "__main__":
    main()
