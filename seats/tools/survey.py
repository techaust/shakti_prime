import json,sys,subprocess,re,time
s=json.load(open(sys.argv[1],encoding='utf-8')); now=time.time()
def g(*a): return subprocess.run(['git',*a],capture_output=True,text=True,encoding='utf-8',errors='replace').stdout.strip()
# the newest commit each seat made: its own start commits, and every commit on a branch it started
starts={}
for line in g('log','--remotes','--since=2 days ago','--format=%ct\t%s','--grep=^start: lane').split('\n'):
    m=re.match(r'(\d+)\tstart: lane (\d+) seat (\d+)',line)
    if m: starts[int(m[2])]=(int(m[1]),int(m[3]))
for n in sorted(s,key=int):
    print('seat',n)
    if not s[n]: print('    no lane')
    for l in s[n]:
        b='origin/'+l['branch']; st=starts.get(l['lane'])
        log=[x.split('\t',2) for x in g('log','-60','--format=%ct\t%an\t%s','origin/main..'+b).split('\n') if x]
        own=[x for x in log if x[1]=='Claude']
        done=any(x[2]==l['done_when'] for x in log)
        print(f"    {l['lane']} {l['role']:6} {l['branch'].split('/')[-1]:22}", 'DONE' if done else 'started %d min ago'%((now-st[0])/60) if st and st[1]==int(n) else 'NOT STARTED', '| last push %d min ago: %s'%((now-int(own[0][0]))/60,own[0][2][:80]) if own else '', '| waits: '+l['wait_for'] if (l.get('wait_for') or 'none')!='none' else '')
