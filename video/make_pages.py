"""Cuts real textbook pages into the pieces the video animates.

python video/make_pages.py   (needs pymupdf and pillow)
Writes pages with and without the men, and each cut piece, from the same outlines the app uses.
"""
import json
import sys
from pathlib import Path
import pymupdf
from PIL import Image, ImageDraw

V = Path(__file__).resolve().parent
A = V / "hf" / "assets"
P = V.parent / "app" / "public" / "samples"
doc = pymupdf.open(P / "astronomy-galaxies.pdf")
data = json.loads((P / "astronomy-galaxies.json").read_text("utf8"))
Z, SS = 2.4, 2


def shot(i, z):
    x = doc[i].get_pixmap(matrix=pymupdf.Matrix(z, z))
    return Image.frombytes("RGB", (x.width, x.height), x.samples)


def mask(size, shapes, z):
    m = Image.new("L", (size[0] * SS, size[1] * SS), 0)
    d = ImageDraw.Draw(m)
    for s in shapes:
        d.polygon([(x * z * SS, y * z * SS) for x, y in s], fill=255)
    return m.resize(size, Image.LANCZOS)


out = {}
for i in (3, 17, 18):
    pg, im = data["pages"][i], shot(i, Z)
    faces = [p for p in pg["people"] if p["g"] == "M"]
    slits = [[(x - .8, y - 1), (x + w + .8, y - 1), (x + w + .8, y + h + 2), (x - .8, y + h + 2)] for q in pg["words"] if q["g"] == "M" for x, y, w, h in q["boxes"]]
    im.save(A / f"p{i}.png", optimize=True)
    allm = mask(im.size, [l for f in faces for l in f["loops"]] + slits, Z)
    cut = im.convert("RGBA"); cut.putalpha(allm.point(lambda v: 255 - v)); cut.save(A / f"p{i}_cut.png", optimize=True)
    fm = mask(im.size, [l for f in faces for l in f["loops"]], Z)
    face = im.convert("RGBA"); face.putalpha(fm); bb = fm.getbbox(); face.crop(bb).save(A / f"p{i}_man.png", optimize=True)
    words = im.convert("RGBA"); words.putalpha(mask(im.size, slits, Z)); words.save(A / f"p{i}_words.png", optimize=True)
    d = "".join("M" + "L".join(f"{x * Z:.1f} {y * Z:.1f}" for x, y in l) + "Z" for f in faces for l in f["loops"])
    out[i] = dict(w=im.width, h=im.height, man=bb, path=d, box=[v * Z for v in faces[0]["box"]])
for i in range(30):  # the whole chapter, small, with the holes
    z = 0.42; im = shot(i, z * 2).resize((round(doc[i].rect.width * z), round(doc[i].rect.height * z)), Image.LANCZOS)
    pg = data["pages"][i]
    sh = [l for f in pg["people"] if f["g"] == "M" for l in f["loops"]] + [[(x, y), (x + w, y), (x + w, y + h), (x, y + h)] for q in pg["words"] if q["g"] == "M" for x, y, w, h in q["boxes"]]
    c = im.convert("RGBA"); c.putalpha(mask(im.size, sh, z).point(lambda v: 255 - v)); c.save(A / f"t{i:02d}.png")
(V / "build" / "pages.json").write_text(json.dumps(out))
print({k: (v["w"], v["h"], v["man"]) for k, v in out.items()})
