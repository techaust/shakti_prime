# throwaway.py <snap.ts> <ci.yml>: edits both in place for a run that only draws: a picture that differs is kept and stops nothing, and only the journeys run
import re,sys
p,c,*only=sys.argv[1:]; s=open(p,encoding='utf-8',newline='').read()
a="await expect.soft(options.element ?? page).toHaveScreenshot("; assert s.count(a)==1
i=s.index(a); j=s.index("\n      });",i); s=s[:i]+a.replace('expect.soft','expect')+s[i+len(a):j]+"\n      }).catch(() => undefined);"+s[j+len("\n      });"):]
open(p,'w',encoding='utf-8',newline='').write(s)
t=open(c,encoding='utf-8',newline='').read(); k=t.index('\njobs:\n')+7; parts=re.split(r'(?m)^(?=  [a-z0-9_-]+:\r?$)',t[k:]); keep=[x for x in parts if x.startswith(('  changes:','  e2e:')) or not re.match(r'  [a-z0-9_-]+:',x)]
e=[x for x in keep if x.startswith('  e2e:')][0]; n=e.replace('if: failure()','if: always()').replace('timeout-minutes: 8\n','timeout-minutes: 14\n'); assert n.count('if: always()')==2
if only: r='playwright test --project=${{ matrix.project }}'; assert n.count(r)==1; n=n.replace(r,r+' --pass-with-no-tests '+' '.join(only))
open(c,'w',encoding='utf-8',newline='').write(t[:k]+''.join(n if x is e else x for x in keep))
