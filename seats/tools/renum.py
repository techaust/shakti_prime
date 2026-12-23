# renum.py <file> <base ref> old=new ...: on lines the base does not have, moves cited migration numbers; a number the base's same row already cites stays
import subprocess,re,sys
p,base,*prs=sys.argv[1:]; m=dict(x.split('=') for x in prs)
B=subprocess.run(['git','show',f'{base}:{p}'],capture_output=True).stdout.decode('utf-8').replace('\r\n','\n').split('\n'); bs=set(B)
L=open(p,encoding='utf-8').read().split('\n'); n=0
for i,l in enumerate(L):
    if l in bs or not re.search(r'\b('+'|'.join(m)+r')\b',l): continue
    old=next((b for b in B if b[:40]==l[:40] and len(l)>40),''); keep={k for k in m if re.search(rf'\b{k}\b',old)}
    if keep: print('LOOK',i+1,keep,l[:80])
    L[i]=re.sub(r'\b('+'|'.join(m)+r')\b',lambda x:x[0] if x[0] in keep else m[x[0]],l); n+=1
open(p,'w',encoding='utf-8',newline='\n').write('\n'.join(L)); print(p,n,'lines')
