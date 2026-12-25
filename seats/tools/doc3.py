# doc3.py <file> <theirs ref>: a document's clashes line by line, each row known by its first cell (or its first bold words): the side that changed it wins; changed by both is named and left
import re,subprocess,sys
p,T=sys.argv[1:]; sh=lambda *a:subprocess.run(a,capture_output=True).stdout.decode('utf-8').replace('\r\n','\n')
b=sh('git','merge-base','before-join',T).strip(); B=sh('git','show',f'{b}:{p}').split('\n')
key=lambda l:(re.match(r'\| [^|]+\||- \*\*[^*]+\*\*|#+ .*',l) or [l])[0]
base={key(l):l for l in B}
s=open(p,encoding='utf-8',newline='').read().replace('\r\n','\n'); left=0
def f(m):
    global left
    o=m[1].split('\n')[:-1]; t=m[2].split('\n')[:-1]; O={key(l):l for l in o}; Th={key(l):l for l in t}; out=[]
    for k in list(dict.fromkeys([key(l) for l in o]+[key(l) for l in t])):
        x,y,z=base.get(k),O.get(k),Th.get(k)
        if y==z or z==x and y is not None: out.append(y)
        elif y==x and z is not None: out.append(z)
        elif y is None and x is None: out.append(z)
        elif z is None and x is None: out.append(y)
        elif y is None or z is None: print('gone on one side:',k[:90]); continue
        else: left+=1; print('BOTH:',k[:90]); out+=['<<<<<<< ours',y,'=======',z,'>>>>>>> theirs']
    return '\n'.join(out)+'\n'
s=re.sub(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',f,s,flags=re.S)
open(p,'w',encoding='utf-8',newline='\n').write(s); print(p,'left',left)
