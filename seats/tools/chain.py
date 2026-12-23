# chain.py <seats.json> <n> <fix seat> <prep seat> <slug> <drop "seat:lane,..."> <fix note>: a fix lane, then a prep lane that waits for it
import json,sys
p,n,fs,ps,slug,drop,note=sys.argv[1:8]; n=int(n); s=json.load(open(p,encoding='utf-8'))
for d in filter(None,drop.split(',')):
    k,l=d.split(':'); s[k]=[x for x in s[k] if x['lane']!=int(l)]
b='fix/'+slug; r=f'docs/runs/phase7/{slug}.md'
if note!='-':
    s[fs].append({"lane":n,"role":"fix","branch":b,"run_file":r,"done_when":f"report: {slug} fixes","note":note}); n+=1
PN="Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so."
s[ps].append({"lane":n,"role":"prep","branch":b,"run_file":r,"wait_for":f"report: {slug} fixes" if note!='-' else 'none',"done_when":f"report: {slug} prepped","note":PN}); n+=1
json.dump(s,open(p,'w',encoding='utf-8'),indent=1); print(n)
