# newpics.py <journey log>...: a blank picture for each one the log says does not exist, so that GitHub's next run hands back the real one (putpics.py takes it then)
import os,re,sys
from PIL import Image
S='apps/web/e2e/__screenshots__/'; n=0
for f in sys.argv[1:]:
    for p in set(re.findall(r"snapshot doesn't exist at \S*__screenshots__/(\S+?\.png)",open(f,encoding='utf-8',errors='replace').read())):
        if not os.path.exists(S+p): os.makedirs(os.path.dirname(S+p),exist_ok=True); Image.new('RGB',(1,1),'white').save(S+p); n+=1; print(p)
print(n)
