# pattern.py <ours ref> <theirs ref>: joins the button names of the copy lint's one long pattern, three ways
import re,subprocess,sys
o,t=sys.argv[1:]; P='tools/copy-lint/copy-lint.config.json'; g=lambda r:subprocess.run(['git','show',f'{r}:{P}'],capture_output=True,check=True).stdout.decode('utf-8').replace('\r\n','\n')
b=subprocess.run(['git','merge-base',o,t],capture_output=True,text=True).stdout.split()[0]
rx=re.compile(r'("keyPattern": "\\\\\.\()([^"]*?)(\)\$")'); L=lambda s:[m[2].split('|') for m in rx.finditer(s)]
B,O,T=map(L,map(g,(b,o,t))); s=g(o); print([len(x) for x in(B,O,T)])
if not(len(B)==len(O)==len(T)): sys.exit('patterns differ in number')
k=iter(range(len(O)))
def f(m):
    i=next(k); r=[x for x in O[i] if x in T[i] or x not in B[i]]+[x for x in T[i] if x not in O[i] and x not in B[i]]; print(i,'gone',[x for x in B[i] if x not in r],'new',[x for x in r if x not in B[i]]); return m[1]+'|'.join(r)+m[3]
s=rx.sub(f,s)
for a,c in ((o,g(o)),(t,g(t))): print(a,'rest alike' if rx.sub('',c)==rx.sub('',g(b)) else 'REST DIFFERS, look')
open(P,'w',encoding='utf-8',newline='\n').write(s)
