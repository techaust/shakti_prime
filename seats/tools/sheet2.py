import subprocess,io,sys
from PIL import Image,ImageDraw
out,pat,W,H,cols,rows=sys.argv[1],sys.argv[2],*map(int,sys.argv[3:7])
fs=[l[3:] for l in subprocess.run(['git','status','--short'],capture_output=True,text=True).stdout.splitlines() if l.endswith('.png') and pat in l]
def fit(im):
    im=im.convert('RGB')
    if im.height>im.width*4: im=im.crop((0,0,im.width,im.width*4))
    im.thumbnail((W,H)); return im
cells=[]
for f in fs:
    r=subprocess.run(['git','show','HEAD:'+f],capture_output=True).stdout; new=Image.open(f); c=Image.new('RGB',(2*W+10,H+14),'#888')
    if r: old=Image.open(io.BytesIO(r)); c.paste(fit(old),(0,14))
    c.paste(fit(new),(W+4,14)); ImageDraw.Draw(c).text((1,1),f.split('__screenshots__/')[1].split('/',1)[1].replace('.spec.ts','')+(f' {old.size[1]}>{new.size[1]}' if r else ' NEW'),fill='white'); cells.append(c)
n=cols*rows
for i in range(0,len(cells),n):
    s=Image.new('RGB',(cols*(2*W+10),rows*(H+14)),'#444')
    for k,c in enumerate(cells[i:i+n]): s.paste(c,((k%cols)*(2*W+10),(k//cols)*(H+14)))
    s.save(f'{out}/{pat.strip("/")}{i//n}.png')
print(pat,len(cells))
