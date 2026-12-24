# covers.py <ref>: pictures whose covers of 136 px on <ref> have another width in the tree
import glob,io,subprocess,sys
import numpy as np
from PIL import Image
S='apps/web/e2e/__screenshots__/'; ref=sys.argv[1]
fs=[f.replace('\\','/') for f in glob.glob(S+'**/*.png',recursive=True)]
p=subprocess.Popen(['git','cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
def old(f):
    p.stdin.write(f'{ref}:{f}\n'.encode()); p.stdin.flush(); h=p.stdout.readline().split()
    if h[-1]==b'missing': return None
    d=p.stdout.read(int(h[2])); p.stdout.read(1); return d
def w(b):
    a=np.asarray(Image.open(io.BytesIO(b)).convert('RGB')); m=(a[:,:,0]==255)&(a[:,:,1]==0)&(a[:,:,2]==255); out={}
    m=np.pad(m.astype(np.int8),((0,0),(1,1))); d=np.diff(m,axis=1); ys,xs=np.where(d==1); ye,xe=np.where(d==-1)
    for n in (xe-xs): out[int(n)]=out.get(int(n),0)+1
    return out
for f in sorted(fs):
    b=open(f,'rb').read(); o=old(f)
    if o is None or o==b: continue
    x,y=w(o),w(b)
    if x.get(136,0)-y.get(136,0)>=10: print(f[len(S):],'136px rows',x.get(136,0),'>',y.get(136,0),'| new widths',{k:v for k,v in y.items() if v>=10 and x.get(k,0)<v-5 and 40<k<200})
