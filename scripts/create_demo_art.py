"""Create the original CC0 demo banner. Pillow is needed only to regenerate it."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "demo"
OUT.mkdir(parents=True, exist_ok=True)
W, H = 1280, 720
image = Image.new("RGB", (W, H))
pixels = image.load()
for y in range(H):
    for x in range(W):
        glow = max(0, 1 - ((x - 960) ** 2 / 900000 + (y - 180) ** 2 / 550000))
        pixels[x, y] = (int(35 + 85 * glow + 25 * y / H), int(9 + 8 * glow), int(24 + 38 * glow))
d = ImageDraw.Draw(image, "RGBA")
for x, y, radius, color in [
    (970, 320, 280, (255, 84, 129, 40)),
    (1030, 360, 190, (255, 151, 180, 50)),
    (1100, 390, 95, (255, 206, 219, 70)),
    (780, 620, 190, (255, 73, 121, 28)),
]:
    d.ellipse((x-radius, y-radius, x+radius, y+radius), fill=color)
for i in range(8):
    x = 680 + i * 62
    d.rounded_rectangle((x, 190 + (i % 3) * 24, x + 16, 600 - (i % 2) * 37), radius=8, fill=(255, 147, 178, 24))
font_path = ROOT / "public" / "fonts" / "OpenSans.ttf"
font_small = ImageFont.truetype(str(font_path), 29)
font_large = ImageFont.truetype(str(font_path), 108)
font_medium = ImageFont.truetype(str(font_path), 40)
d.text((75, 125), "HEYFIT  /  AULAS DA SEMANA", font=font_small, fill=(255, 176, 198, 255))
d.text((67, 230), "LAMBADÃO", font=font_large, fill=(255, 255, 255, 255), stroke_width=1)
d.rounded_rectangle((75, 425, 490, 503), radius=24, fill=(236, 60, 111, 230))
d.text((104, 437), "SEGUNDA • 18H", font=font_medium, fill=(255, 255, 255, 255))
d.text((76, 555), "Movimento, ritmo e energia.", font=font_small, fill=(255, 213, 224, 255))
image.save(OUT / "lambada-banner.png", optimize=True)
