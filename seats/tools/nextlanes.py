# the lanes of the next day: every lane still open, from the copy taken before the close and the lanes now
import json,subprocess
P=r'C:/Users/r4rup/AppData/Local/Temp/push/seats.json'; Q='D:/shakti-wt/ops-seats/seats/next-day-lanes.json'
now=json.load(open(P,encoding='utf-8')); n=now.get('seats',now); old=json.load(open(Q,encoding='utf-8')); o=old.get('seats',old)
subprocess.run(['git','fetch','-q'],cwd='D:/shakti-wt/docs-push')
def done(l):
    r=subprocess.run(['git','log','-600','--format=%s','origin/'+l['branch']],capture_output=True,text=True,encoding='utf-8',cwd='D:/shakti-wt/docs-push').stdout.splitlines(); return l['done_when'] in r
gone=0
for k in o:
    have={l['lane']:l for l in n[k] if l['role']!='close'}; out=[]
    for l in o[k]:
        l=dict(have.get(l['lane'],l))
        if l['lane']==1210: l['done_when']='report: fu-stop-kept done'; l['note']="The early check is done; the building goes on from 'Where it stands'."
        if done(l): gone+=1; continue
        out.append(l)
    o[k]=out
json.dump(old,open(Q,'w',encoding='utf-8'),ensure_ascii=False,indent=1); print('done and out:',gone,'left:',sum(len(v) for v in o.values()))
