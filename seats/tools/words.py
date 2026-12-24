# words.py: after a join (HEAD is the merge commit), names every text of en.json that is neither side's change
import json,subprocess
g=lambda *a:subprocess.run(['git',*a],capture_output=True).stdout.decode('utf-8')
j=lambda r:json.loads(g('show',r+':apps/web/messages/en.json'))
def flat(d,p=''):
    o={}
    for k,v in d.items(): o.update(flat(v,p+k+'.')) if isinstance(v,dict) else o.__setitem__(p+k,v)
    return o
a,b=g('log','-1','--format=%P').split()[:2]; A,B,O,M=[flat(j(x)) for x in (a,b,g('merge-base',a,b).strip(),'HEAD')]; n=0
for k in sorted(set(A)|set(B)|set(M)):
    x,y,o,m=A.get(k),B.get(k),O.get(k),M.get(k); want=y if x==o else x if y==o or x==y else None
    if m not in (x,y) or (want is not None and want!=m) or (x and y and m is None): n+=1; print(k,'| ours',repr(x)[:70],'| theirs',repr(y)[:70],'| joined',repr(m)[:70])
print(n,'to look at')
