# orphans.py <seats.json> : waiting lanes whose awaited report no lane will make and no branch holds yet
import json,subprocess,sys
s=json.load(open(sys.argv[1],encoding='utf-8')); done={(l['branch'],l['done_when']) for v in s.values() for l in v}; bad=0
for n,v in s.items():
    for l in v:
        w=l.get('wait_for') or 'none'
        if w=='none' or (l['branch'],w) in done: continue
        t=subprocess.run(['git','-C','D:/shakti-wt/docs-push','log','-200','--format=%s','origin/'+l['branch']],capture_output=True,text=True,encoding='utf-8').stdout
        if w not in t.split('\n'): bad+=1; print('NOBODY REPORTS',repr(w),'on',l['branch'],'awaited by seat',n,'lane',l['lane'])
print('orphans',bad)
