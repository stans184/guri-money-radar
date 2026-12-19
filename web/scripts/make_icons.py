"""앱 아이콘 생성 (레이더 모양). python3 scripts/make_icons.py"""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "public" / "icons"
BG = (15, 23, 42)
RING = (56, 189, 248)
SWEEP = (250, 204, 21)


def draw(size: int, scale: float) -> Image.Image:
    s = size * 4
    img = Image.new("RGB", (s, s), BG)
    d = ImageDraw.Draw(img)
    cx = cy = s / 2
    r = s / 2 * scale
    w = max(4, int(s * 0.018))
    for k in (1.0, 0.68, 0.36):
        rr = r * k
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=RING, width=w)
    d.pieslice([cx - r, cy - r, cx + r, cy + r], start=-80, end=-20, fill=(23, 64, 104))
    d.line([cx, cy, cx + r * 0.94 * 0.5, cy - r * 0.94 * 0.866], fill=SWEEP, width=w * 2)
    dot = r * 0.11
    px, py = cx + r * 0.42, cy - r * 0.48
    d.ellipse([px - dot, py - dot, px + dot, py + dot], fill=SWEEP)
    d.ellipse([cx - dot * 0.7, cy - dot * 0.7, cx + dot * 0.7, cy + dot * 0.7], fill=RING)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    draw(192, 0.86).save(OUT / "icon-192.png")
    draw(512, 0.86).save(OUT / "icon-512.png")
    draw(512, 0.62).save(OUT / "maskable-512.png")  # 마스크 안전 영역(80%) 내부
    draw(180, 0.80).save(OUT / "apple-touch-icon.png")
    (OUT / "favicon.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f172a"/>'
        '<g fill="none" stroke="#38bdf8" stroke-width="3"><circle cx="32" cy="32" r="24"/><circle cx="32" cy="32" r="16"/><circle cx="32" cy="32" r="8"/></g>'
        '<line x1="32" y1="32" x2="44" y2="11" stroke="#facc15" stroke-width="4" stroke-linecap="round"/><circle cx="42" cy="20" r="3.5" fill="#facc15"/></svg>\n',
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
