from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
src = Image.open('/mnt/user-data/uploads/1e464603-image.png').convert('RGB')
mark = src.crop((355, 165, 935, 675))  # diafragma + cuadraditos
a = np.asarray(mark).astype(float)
lum = a.max(axis=2)
alpha = np.clip((lum - 45) / 60, 0, 1)
rgba = np.dstack([a, alpha * 255]).astype(np.uint8)
m = Image.fromarray(rgba, 'RGBA')
# cuadrado para el icono
w, h = m.size; s = max(w, h)
sq = Image.new('RGBA', (s, s), (0, 0, 0, 0)); sq.paste(m, ((s - w) // 2, (s - h) // 2), m)
sq.save('marca.png')
# icono: fondo negro redondeado + marca
ico = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
d = ImageDraw.Draw(ico); d.rounded_rectangle((0, 0, 511, 511), 96, fill=(12, 12, 12, 255))
mk = sq.resize((400, 400), Image.LANCZOS); ico.alpha_composite(mk, (56, 60))
ico.save('icono.png')
ico.save('after-raw.ico', sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
CREMA = (243, 235, 221); CELESTE = (25, 227, 240); NEGRO = (10, 10, 10)
neg = '/usr/share/fonts/opentype/inter/Inter-Black.otf'
med = '/usr/share/fonts/opentype/inter/Inter-Medium.otf'
def lado(W, H, nombre):
    k = 4; im = Image.new('RGB', (W*k, H*k), NEGRO); d = ImageDraw.Draw(im)
    mk = sq.resize((int(W*k*0.72),)*2, Image.LANCZOS)
    im.paste(mk, ((W*k - mk.width)//2, int(H*k*0.16)), mk)
    f = ImageFont.truetype(neg, int(W*k*0.165)); t = 'After RAW'
    tw = d.textlength(t, font=f); y = int(H*k*0.56)
    d.text(((W*k - tw)/2, y), t, font=f, fill=CREMA)
    f2 = ImageFont.truetype(med, int(W*k*0.07)); t2 = 'Editor para Lightroom'
    d.text(((W*k - d.textlength(t2, font=f2))/2, y + int(W*k*0.3)), t2, font=f2, fill=(170, 165, 155))
    d.rectangle(((W*k)//2 - 18*k, y + int(W*k*0.25), (W*k)//2 + 18*k, y + int(W*k*0.25) + 2*k), fill=CELESTE)
    im = im.resize((W, H), Image.LANCZOS); im.save(nombre); return im
lado(164, 314, 'lateral.bmp'); lado(328, 628, 'lateral-2x.png')
def cabecera(W, H, nombre):
    k = 4; im = Image.new('RGB', (W*k, H*k), NEGRO); d = ImageDraw.Draw(im)
    mk = sq.resize((int(H*k*0.7),)*2, Image.LANCZOS); im.paste(mk, (int(H*k*0.15), int(H*k*0.15)), mk)
    f = ImageFont.truetype(neg, int(H*k*0.3))
    d.text((int(H*k*0.95), int(H*k*0.33)), 'After RAW', font=f, fill=CREMA)
    im.resize((W, H), Image.LANCZOS).save(nombre)
cabecera(150, 57, 'cabecera.bmp'); cabecera(300, 114, 'cabecera-2x.png')
