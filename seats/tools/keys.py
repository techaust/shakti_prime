import json,subprocess,sys
f='apps/web/messages/en.json'
def fl(o,p=''):
    d={}
    for k,v in o.items():
        q=f'{p}.{k}' if p else k
        d.update(fl(v,q) if isinstance(v,dict) else {q:v})
    return d
g=lambda r: fl(json.loads(open(f,encoding='utf-8').read() if r=='.' else subprocess.run(['git','show',f'{r}:{f}'],capture_output=True).stdout.decode('utf-8')))
a,b=g(sys.argv[1]),g(sys.argv[2])
print('gone',len(a.keys()-b.keys()),sorted(a.keys()-b.keys())[:40]); print('new',len(b.keys()-a.keys()),sorted(b.keys()-a.keys())[:60]); c=[k for k in a if k in b and a[k]!=b[k]]; print('changed',len(c),c[:40])
