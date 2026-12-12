from PIL import Image, ImageDraw, ImageFont
import numpy as np
src = Image.open('/mnt/user-data/uploads/8152f9d1-image.png').convert('RGB')
logo = src.crop((230, 150, 1030, 1075))
a = np.asarray(logo).astype(float); alpha = np.clip((a.max(axis=2) - 45) / 60, 0, 1)
lg = Image.fromarray(np.dstack([a, alpha*255]).astype(np.uint8), 'RGBA'); lg.save('logo.png')
NEGRO=(10,10,10)
med = '/usr/share/fonts/opentype/inter/Inter-Medium.otf'
def lado(W,H,nombre):
    k=4; im=Image.new('RGB',(W*k,H*k),NEGRO); d=ImageDraw.Draw(im)
    lw=int(W*k*0.8); l=lg.resize((lw, int(lg.height*lw/lg.width)), Image.LANCZOS)
    y0=int(H*k*0.17); im.paste(l,((W*k-lw)//2,y0),l)
    f2=ImageFont.truetype(med,int(W*k*0.07)); t2='Editor para Lightroom'
    y=y0+l.height+int(H*k*0.05)
    d.rectangle(((W*k)//2-18*k, y, (W*k)//2+18*k, y+2*k), fill=(25,227,240))
    d.text(((W*k-d.textlength(t2,font=f2))/2, y+int(H*k*0.03)), t2, font=f2, fill=(170,165,155))
    im=im.resize((W,H),Image.LANCZOS); im.save(nombre)
lado(164,314,'lateral.bmp'); lado(328,628,'lateral-2x.png')
