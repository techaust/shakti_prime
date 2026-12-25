import json,subprocess,time
d=json.load(open(r'C:/Users/r4rup/AppData/Local/Temp/push/seats.json',encoding='utf-8')); s=d.get('seats',d)
subprocess.run(['git','fetch','-q'],cwd='D:/shakti-wt/docs-push')
g=lambda *a: subprocess.run(['git',*a],capture_output=True,text=True,encoding='utf-8',cwd='D:/shakti-wt/docs-push').stdout
for k,v in s.items():
    for l in v:
        subj=g('log','-400','--format=%s','origin/'+l['branch']).splitlines()
        done=l['done_when'] in subj
        if l['role']=='close': print(f"{k:>2}  close {'DONE' if done else '-'}"); continue
        t,x=g('log','-1','--format=%ct%x1f%s','origin/'+l['branch']).strip().split('\x1f')
        print(f"{k:>2} {l['lane']} {'DONE' if done else 'open'} {l['role']:6} {l['branch']:27} {round((time.time()-int(t))/60):>4}m {x[:88]}")
