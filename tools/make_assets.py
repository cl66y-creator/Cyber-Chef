"""Build all logo, favicon and social images from IMAGE 2.

Usage: python tools/make_assets.py
Source: .cloud-attachments/dc0bc...jpg (the official CyberChef logo)
Outputs: public/logo.png, public/logo-transparent.png, public/logo.svg,
         public/hat.png, public/favicon.ico, public/icon-192.png,
         public/icon-512.png, public/apple-touch-icon.png, public/og-image.png
"""
from __future__ import annotations

import base64
import io
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
PUBLIC.mkdir(exist_ok=True)
SOURCE = ROOT / ".cloud-attachments" / "dc0bc5699aad84a1176bd13cb92082ed48b363b0945fb121a7fe476587099628.jpg"


def remove_outer_background(img: Image.Image, tolerance: int = 26) -> Image.Image:
    """Flood-fill near-white background from the image border only.

    Pixels enclosed by the logo outline (for example the white inside the chef
    hat) stay opaque, so the logo keeps its original look.
    """
    rgb = np.array(img.convert("RGB")).astype(np.int16)
    h, w, _ = rgb.shape
    near_white = (rgb.min(axis=2) >= 255 - tolerance) & ((rgb.max(axis=2) - rgb.min(axis=2)) <= tolerance)
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near_white[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near_white[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and near_white[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))
    alpha = np.where(visited, 0, 255).astype(np.uint8)
    rgba = np.dstack([np.array(img.convert("RGB")), alpha])
    return Image.fromarray(rgba, "RGBA")


def crop_hat(logo_rgba: Image.Image) -> Image.Image:
    alpha = np.array(logo_rgba)[:, :, 3]
    h, w = alpha.shape
    # The hat is the first glyph group. Find column runs, then stop before the
    # first wide gap so the wordmark "C" is never included.
    cols = (alpha > 10).any(axis=0)
    runs: list[tuple[int, int]] = []
    start = None
    for x, filled in enumerate(cols):
        if filled and start is None:
            start = x
        if not filled and start is not None:
            runs.append((start, x - 1))
            start = None
    if start is not None:
        runs.append((start, w - 1))
    if not runs:
        raise SystemExit("Could not locate the chef hat in the logo")
    x0, x1 = runs[0]
    for a, b in runs[1:]:
        if a - x1 > 18:  # wordmark starts after a wide blank gap
            break
        x1 = b
    pad = 8
    x0 = max(0, x0 - pad)
    x1 = min(w - 1, x1 + pad)
    ys = np.where((alpha[:, x0 : x1 + 1] > 10).any(axis=1))[0]
    box = (x0, max(0, int(ys.min()) - pad), x1 + 1, min(h, int(ys.max()) + pad + 1))
    return logo_rgba.crop(box)


def square_icon(hat: Image.Image, size: int, rounded: bool = True, fill=(244, 250, 243, 255)) -> Image.Image:
    """Render the cropped hat on a light rounded square with safe padding."""
    canvas = Image.new("RGBA", (size * 4, size * 4), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas)
    if rounded:
        radius = int(canvas.width * 0.2)
        d.rounded_rectangle([0, 0, canvas.width - 1, canvas.height - 1], radius=radius, fill=fill)
        # Thin border helps the hat read on white browser tabs.
        d.rounded_rectangle([1, 1, canvas.width - 2, canvas.height - 2], radius=radius, outline=(190, 215, 195, 255), width=max(2, size // 48))
    else:
        d.rectangle([0, 0, canvas.width, canvas.height], fill=fill)
    target = int(canvas.width * 0.74)
    ratio = min(target / hat.width, target / hat.height)
    hat_resized = hat.resize((max(1, int(hat.width * ratio)), max(1, int(hat.height * ratio))), Image.LANCZOS)
    canvas.alpha_composite(hat_resized, ((canvas.width - hat_resized.width) // 2, (canvas.height - hat_resized.height) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def transparent_icon(hat: Image.Image, size: int) -> Image.Image:
    """Render the cropped hat on a transparent canvas (browser tab style)."""
    canvas = Image.new("RGBA", (size * 4, size * 4), (0, 0, 0, 0))
    target = int(canvas.width * 0.86)
    ratio = min(target / hat.width, target / hat.height)
    resized = hat.resize((max(1, int(hat.width * ratio)), max(1, int(hat.height * ratio))), Image.LANCZOS)
    canvas.alpha_composite(resized, ((canvas.width - resized.width) // 2, (canvas.height - resized.height) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"Source logo not found: {SOURCE}")
    original = Image.open(SOURCE).convert("RGB")

    # 1. Exact logo at public/logo.png (pixels unchanged, PNG container).
    original.save(PUBLIC / "logo.png", "PNG", optimize=True)

    # 2. Transparent-background versions.
    logo_rgba = remove_outer_background(original)
    bbox = logo_rgba.getbbox()
    if bbox:
        pad = 10
        bbox = (max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(logo_rgba.width, bbox[2] + pad), min(logo_rgba.height, bbox[3] + pad))
        logo_rgba = logo_rgba.crop(bbox)
    logo_rgba.save(PUBLIC / "logo-transparent.png", "PNG", optimize=True)

    buf = io.BytesIO()
    logo_rgba.save(buf, "PNG", optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {logo_rgba.width} {logo_rgba.height}" '
        f'width="{logo_rgba.width}" height="{logo_rgba.height}" role="img" aria-label="CyberChef logo">\n'
        f'  <image width="{logo_rgba.width}" height="{logo_rgba.height}" href="data:image/png;base64,{b64}"/>\n'
        f'</svg>\n'
    )
    (PUBLIC / "logo.svg").write_text(svg, encoding="utf-8")

    # 3. Hat mark used inside buttons, the AI drawer header and the loading screen.
    hat = crop_hat(Image.open(PUBLIC / "logo-transparent.png").convert("RGBA"))
    hat.save(PUBLIC / "hat.png", "PNG", optimize=True)

    # 4. Tab icons, PWA icons and Apple touch icon from the hat portion only.
    icon_512 = transparent_icon(hat, 512)
    icon_512.save(PUBLIC / "icon-512.png", "PNG", optimize=True)
    transparent_icon(hat, 192).save(PUBLIC / "icon-192.png", "PNG", optimize=True)
    # Apple touch icons must be opaque; a full-bleed light background is fine.
    square_icon(hat, 180, rounded=False).convert("RGB").save(PUBLIC / "apple-touch-icon.png", "PNG", optimize=True)

    ico_sizes = [16, 32, 48]
    ico_images = [transparent_icon(hat, s) for s in ico_sizes]
    ico_images[-1].save(PUBLIC / "favicon.ico", format="ICO", sizes=[(s, s) for s in ico_sizes], append_images=ico_images[:-1])

    # 5. Open Graph image (1200x630) using the full logo.
    og = Image.new("RGB", (1200, 630), (255, 255, 255))
    draw = ImageDraw.Draw(og)
    draw.rectangle([0, 0, 1200, 14], fill=(69, 182, 73))
    draw.rectangle([0, 616, 1200, 630], fill=(216, 239, 215))
    full_logo = Image.open(PUBLIC / "logo.png").convert("RGB")
    target_w = 900
    target_h = int(full_logo.height * target_w / full_logo.width)
    resized = full_logo.resize((target_w, target_h), Image.LANCZOS)
    og.paste(resized, ((1200 - target_w) // 2, 60))
    tagline = "Cybersecurity workbench with an AI assistant"
    font = None
    for candidate in (r"C:\Windows\Fonts\segoeui.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            font = ImageFont.truetype(candidate, 34)
            break
        except OSError:
            continue
    if font is not None:
        tb = draw.textbbox((0, 0), tagline, font=font)
        draw.text(((1200 - (tb[2] - tb[0])) // 2, 470), tagline, font=font, fill=(65, 84, 72))
    og.save(PUBLIC / "og-image.png", "PNG", optimize=True)

    print("Assets written to", PUBLIC)
    for name in ("logo.png", "logo-transparent.png", "logo.svg", "hat.png", "favicon.ico", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "og-image.png"):
        p = PUBLIC / name
        print(f"  {name:24s} {p.stat().st_size:>9,d} bytes")


if __name__ == "__main__":
    main()
