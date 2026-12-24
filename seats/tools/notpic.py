# notpic.py <log>...: of a journeys' log, the failures that are not a changed picture (first tries only)
import re,sys
for f in sys.argv[1:]:
    t=open(f,encoding='utf-8',errors='replace').read(); pics=set(); other=[]
    for b in re.split(r'\n(?=  +\d+\) \[)',t)[1:]:
        head=b.split('\n',1)[0].strip()[:170]; first=re.split(r'\n +Retry #1',b)[0]
        errs=[e for e in re.split(r'\n +(?=(?:Error: |TimeoutError|Test timeout))',first)[1:]]
        for e in errs:
            m=re.search(r'Snapshot: (\S+)|screenshots__/\S+/(\S+\.png)',e)
            if 'toHaveScreenshot' in e or "snapshot doesn't exist" in e: pics.add((m and (m[1] or m[2])) or '?')
            else: other.append(head+'\n      '+' '.join(e.split())[:260])
    print(f.split('/')[-1],'pictures',len(pics),sorted(pics)); [print('  NOT A PICTURE',o) for o in other]
    print('  ',re.findall(r'\n  (\d+ (?:failed|flaky|did not run|passed))',t))
