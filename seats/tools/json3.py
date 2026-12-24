# json3.py <file> <ours ref> <theirs ref>: joins a JSON catalogue key by key; theirs gives the order, a key both sides changed is named and stays theirs
import json,subprocess,sys
f,o,t=sys.argv[1:4]; g=lambda r:json.loads(subprocess.run(['git','show',f'{r}:{f}'],capture_output=True,check=True).stdout.decode('utf-8'))
b=subprocess.run(['git','merge-base',o,t],capture_output=True,text=True).stdout.split()[0]; both=[]; NO=object()
def m(B,O,T,p):
    if O==T or O==B: return T
    if T==B: return O
    if isinstance(O,dict) and isinstance(T,dict):
        B=B if isinstance(B,dict) else {}; out={}
        for k in T:
            v=m(B.get(k,NO),O.get(k,NO),T[k],p+[k])
            if v is not NO: out[k]=v
        prev=None
        for k in O:
            if k not in T:
                v=m(B.get(k,NO),O[k],NO,p+[k])
                if v is not NO:
                    ks=list(out); i=ks.index(prev)+1 if prev in out else 0
                    out={**{x:out[x] for x in ks[:i]},k:v,**{x:out[x] for x in ks[i:]}}
            prev=k
        return out
    both.append('.'.join(p)); return T
r=m(g(b),g(o),g(t),[]); open(f,'w',encoding='utf-8',newline='\n').write(json.dumps(r,ensure_ascii=False,indent=2)+'\n'); print('changed by both:',both)
