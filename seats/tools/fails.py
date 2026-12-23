# fails.py <prefix>: reads /tmp/push/<prefix>-*.log and tells failed pictures from other failures
import re,glob,os,sys
base=os.path.dirname(os.path.abspath(__file__))
for f in sorted(glob.glob(os.path.join(base,sys.argv[1]+'-*.log'))):
    s=open(f,encoding='utf-8',errors='replace').read()
    blocks=re.split(r'\n(?=\s*\d+\) \[)',s)[1:]
    pic=0; other={}
    for b in blocks:
        m=re.match(r'\s*\d+\) \[[^\]]+\] . (.*)',b); t=(m[1] if m else b[:120])[:150]
        e=[x for x in re.findall(r'\n\s*((?:Error|TimeoutError|Test timeout)[^\n]*)',b)]
        if e and ('toHaveScreenshot' in e[0] or 'snapshot' in e[0].lower()): pic+=1
        else: other[t]=(e or ['?'])[0][:130]
    c=re.findall(r'\n\s*(\d+ (?:failed|passed|flaky|did not run))',s)
    print(os.path.basename(f),'pictures',pic,'others',len(other),sorted(set(c)))
    for t,e in other.items(): print('   ',t,'|',e)
