import subprocess,io,sys,os
from PIL import Image,ImageDraw
out=sys.argv[1]; fs=[l[3:] for l in subprocess.run(['git','status','--short'],capture_output=True,text=True).stdout.splitlines() if l.endswith('.png')]
W=300; H=430; cells=[]
def fit(im): im=im.convert('RGB'); im.thumbnail((W,H)); return im
for f in fs:
    old=Image.open(io.BytesIO(subprocess.run(['git','show','HEAD:'+f],capture_output=True).stdout)); new=Image.open(f)
    c=Image.new('RGB',(2*W+16,H+18),'#888'); c.paste(fit(old),(0,18)); c.paste(fit(new),(W+8,18))
    ImageDraw.Draw(c).text((2,3),f.split('__screenshots__/')[1]+f' {old.size}>{new.size}',fill='white'); cells.append(c)
per=9
for i in range(0,len(cells),per):
    s=Image.new('RGB',(3*(2*W+16),3*(H+18)),'#444')
    for k,c in enumerate(cells[i:i+per]): s.paste(c,((k%3)*(2*W+16),(k//3)*(H+18)))
    s.save(f'{out}/s{i//per}.png')
print(len(cells))
