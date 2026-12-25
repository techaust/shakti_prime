# blanks.py [write]: from the worktree's root, the pictures the journeys name that have no baseline in a project; with `write` a 1x1 blank for each
import glob,os,re,sys
from PIL import Image
S='apps/web/e2e/__screenshots__'; P=('desktop-light','desktop-dark','phone'); w='write' in sys.argv; lost=[]
for f in sorted(glob.glob('apps/web/e2e/*.spec.ts')):
    b=os.path.basename(f); t=open(f,encoding='utf-8').read()
    for n in sorted(set(re.findall(r"\bsnap\w*\(\s*[^,()]+(?:\([^()]*\))?[^,()]*,\s*'([a-z0-9-]+)'",t,re.I))):
        have=[p for p in P if os.path.exists(f'{S}/{p}/{b}/{n}.png')]
        if len(have)<3: lost.append((b,n,[p for p in P if p not in have]))
for b,n,ps in lost:
    print(b,n,ps)
    if w:
        for p in ps: os.makedirs(f'{S}/{p}/{b}',exist_ok=True); Image.new('RGB',(1,1)).save(f'{S}/{p}/{b}/{n}.png')
