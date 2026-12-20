"""앱 아이콘 생성 (돈 모양: 지폐 + 동전). python3 scripts/make_icons.py [출력 폴더]

- 같은 호스트의 다른 레이더 모양 앱과 홈 화면에서 구분되도록 둥근 녹색 배경 위에 지폐와 원화 동전을 그린다.
- macOS 기본 글꼴(Arial Black, Apple SD Gothic Neo)을 사용한다. PNG는 저장소에 커밋되므로 배포 환경에는 글꼴이 필요 없다.
"""

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "public" / "icons"
BG_TOP = (6, 95, 70)  # emerald-800
BG_BOTTOM = (2, 44, 34)  # emerald-950
NOTE = (209, 250, 229)  # emerald-100
NOTE_EDGE = (16, 185, 129)  # emerald-500
NOTE_INK = (4, 120, 87)  # emerald-700
COIN = (250, 204, 21)  # yellow-400
COIN_EDGE = (202, 138, 4)  # yellow-600
COIN_INK = (113, 63, 18)  # yellow-900
DOLLAR_FONT = "/System/Library/Fonts/Supplemental/Arial Black.ttf"
WON_FONT = ("/System/Library/Fonts/AppleSDGothicNeo.ttc", 6)  # Bold


def gradient(s: int) -> Image.Image:
    img = Image.new("RGB", (s, s), BG_TOP)
    d = ImageDraw.Draw(img)
    for y in range(s):
        t = y / (s - 1)
        d.line([(0, y), (s, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(BG_TOP, BG_BOTTOM)))
    return img


def centered_text(d: ImageDraw.ImageDraw, cx: float, cy: float, text: str, font: ImageFont.FreeTypeFont, fill) -> None:
    l, t, r, b = d.textbbox((0, 0), text, font=font)
    d.text((cx - (l + r) / 2, cy - (t + b) / 2), text, font=font, fill=fill)


def banknote(s: int, k: float) -> Image.Image:
    """회전 전 지폐 레이어 (투명 배경)."""
    layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    w, h = s * 0.74 * k, s * 0.42 * k
    cx, cy = s * 0.47, s * 0.43
    box = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]
    d.rounded_rectangle(box, radius=h * 0.14, fill=NOTE, outline=NOTE_EDGE, width=max(2, int(s * 0.016 * k)))
    inset = h * 0.13
    d.rounded_rectangle([box[0] + inset, box[1] + inset, box[2] - inset, box[3] - inset], radius=h * 0.08, outline=NOTE_EDGE, width=max(2, int(s * 0.008 * k)))
    r = h * 0.3
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=NOTE_EDGE)
    centered_text(d, cx, cy, "$", ImageFont.truetype(DOLLAR_FONT, int(r * 1.45)), NOTE)
    dot = h * 0.075
    for dx in (-w * 0.33, w * 0.33):
        d.ellipse([cx + dx - dot, cy - dot, cx + dx + dot, cy + dot], fill=NOTE_EDGE)
    return layer.rotate(14, resample=Image.BICUBIC, center=(cx, cy))


def coin(s: int, k: float) -> Image.Image:
    layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    r = s * 0.235 * k
    cx, cy = s * 0.5 + s * 0.2 * k, s * 0.5 + s * 0.2 * k
    shadow = r * 0.08
    d.ellipse([cx - r + shadow, cy - r + shadow * 1.6, cx + r + shadow, cy + r + shadow * 1.6], fill=(0, 0, 0, 90))
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=COIN, outline=COIN_EDGE, width=max(2, int(r * 0.09)))
    ri = r * 0.76
    d.ellipse([cx - ri, cy - ri, cx + ri, cy + ri], outline=COIN_EDGE, width=max(1, int(r * 0.04)))
    path, idx = WON_FONT
    centered_text(d, cx, cy + r * 0.02, "₩", ImageFont.truetype(path, int(r * 1.15), index=idx), COIN_INK)
    return layer


def draw(size: int, k: float, rounded: bool = False) -> Image.Image:
    """k: 그림 크기 배율 (maskable 은 안전 영역 80% 안에 들어가도록 작게)."""
    s = size * 4
    img = gradient(s).convert("RGBA")
    img.alpha_composite(banknote(s, k))
    img.alpha_composite(coin(s, k))
    img = img.resize((size, size), Image.LANCZOS)
    if rounded:
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=size * 0.22, fill=255)
        img.putalpha(mask)
        return img
    return img.convert("RGB")


FAVICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#065f46"/><stop offset="1" stop-color="#022c22"/></linearGradient></defs>
<rect width="64" height="64" rx="14" fill="url(#g)"/>
<g transform="rotate(-14 30 27.5)">
<rect x="6.5" y="14" width="47" height="27" rx="3.8" fill="#d1fae5" stroke="#10b981" stroke-width="1.6"/>
<circle cx="30" cy="27.5" r="8" fill="#10b981"/>
<text x="30" y="32" text-anchor="middle" font-family="Arial Black, Arial, Helvetica, sans-serif" font-weight="900" font-size="12.5" fill="#d1fae5">$</text>
<circle cx="15.5" cy="27.5" r="2" fill="#10b981"/><circle cx="44.5" cy="27.5" r="2" fill="#10b981"/>
</g>
<circle cx="45" cy="45" r="15" fill="#facc15" stroke="#ca8a04" stroke-width="1.6"/>
<circle cx="45" cy="45" r="11.4" fill="none" stroke="#ca8a04" stroke-width="0.8"/>
<text x="45" y="50.4" text-anchor="middle" font-family="Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, Arial, sans-serif" font-weight="800" font-size="16" fill="#713f12">₩</text>
</svg>
"""


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    draw(192, 1.0).save(OUT / "icon-192.png")
    draw(512, 1.0).save(OUT / "icon-512.png")
    draw(512, 0.74).save(OUT / "maskable-512.png")  # 마스크 안전 영역(지름 80%) 안쪽
    draw(180, 0.94).save(OUT / "apple-touch-icon.png")
    (OUT / "favicon.svg").write_text(FAVICON, encoding="utf-8")


if __name__ == "__main__":
    main()
