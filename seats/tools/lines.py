# lines.py <file>: joins a conflict line by line: each line of a hunk takes the side that changed it (needs equal line counts); stops if both did
import subprocess,sys,re
f=sys.argv[1]; g=lambda i:subprocess.run(['git','show',f':{i}:{f}'],capture_output=True).stdout.decode('utf-8').replace('\r\n','\n')
base=set(g(1).split('\n')); s=open(f,encoding='utf-8',newline='').read(); crlf='\r\n' in s; s=s.replace('\r\n','\n')
def j(m):
    a,b=m.group(1).split('\n')[:-1],m.group(2).split('\n')[:-1]; assert len(a)==len(b),'different line counts'
    out=[]
    for x,y in zip(a,b):
        if x==y or y in base: out.append(x)
        elif x in base: out.append(y)
        else: raise SystemExit('both sides changed: '+x[:120])
    return '\n'.join(out)+'\n'
s=re.sub(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',j,s,flags=re.S); assert '<<<<<<<' not in s
open(f,'w',encoding='utf-8',newline='').write(s.replace('\n','\r\n') if crlf else s); print('joined',f)
