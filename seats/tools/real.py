# real.py <log>... : the failures of a journey log that are no pictures, once each
import re,sys
for p in sys.argv[1:]:
    t=open(p,encoding='utf-8',errors='replace').read(); seen=set(); print('==',p[-20:],re.findall(r'\d+ (?:failed|flaky|did not run|passed)\b',t)[-4:])
    for b in re.split(r'\n(?=.{0,14}\s\d+\) \[)',t)[1:]:
        h=b.split('\n')[0].strip(); k=h[h.find('['):][:110]
        if k in seen: continue
        first=b.split('Retry #1')[0]; again=first is not b and len(first)<len(b)
        for m in re.finditer(r'Error: ((?!expect\((?:page|locator)\)\.toHaveScreenshot|A snapshot doesn)[^\n]*(?:\n[^\n]*){0,6})',first):
            seen.add(k); print('-',h[:170]); print('   ',' | '.join(x.strip() for x in m.group(1).split('\n') if x.strip())[:330]); break
