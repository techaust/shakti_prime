# budget.py [base]: what a branch changes in js-budget.json, in words
import json,subprocess,sys
b=sys.argv[1] if len(sys.argv)>1 else 'origin/main'
g=lambda r:json.loads(subprocess.run(['git','show',r+':apps/web/js-budget.json'],capture_output=True).stdout.decode())
def flat(d,p=''):
    o={}
    for k,v in d.items():
        if isinstance(v,dict): o.update(flat(v,p+k+' '))
        elif isinstance(v,(int,float)): o[p+k]=v
    return o
x,y=flat(g(b)),flat(g('HEAD'))
print('NEW',[(k.strip(),y[k]) for k in y if k not in x]); print('GONE',[(k.strip(),x[k]) for k in x if k not in y]); print('RAISED',[(k,x[k],y[k]) for k in y if k in x and y[k]>x[k]]); print('LOWERED',[(k,x[k],y[k]) for k in y if k in x and y[k]<x[k]])
