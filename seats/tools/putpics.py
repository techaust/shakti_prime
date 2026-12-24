# putpics.py <run id>: from the worktree's root, puts every changed picture of the run's downloaded reports over its baseline
import glob,os,shutil,collections,sys
T='C:/Users/r4rup/AppData/Local/Temp/claude/s/421370094262/scratchpad/run-'+sys.argv[1]; S='apps/web/e2e/__screenshots__'; n=collections.Counter(); odd=[]
for d in sorted(os.listdir(T)):
    p=d.rsplit('-',1)[0]; base=collections.defaultdict(list)
    for f in glob.glob(f'{S}/{p}/**/*.png',recursive=True): base[os.path.basename(f)].append(f)
    for f in glob.glob(f'{T}/{d}/**/*-actual.png',recursive=True):
        if 'retry' in f.replace('\\','/').split('test-results/')[-1]: continue
        b=os.path.basename(f)[:-len('-actual.png')]+'.png'
        if len(base[b])==1: shutil.copyfile(f,base[b][0]); n[d]+=1
        else: odd.append((d,b,len(base[b])))
print(dict(n),'odd',odd)
