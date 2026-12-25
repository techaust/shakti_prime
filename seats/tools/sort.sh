# sort.sh <run id> <prefix>: the failed journeys of an ended run: real failures, changed pictures and missing ones
R=techaust/shakti_prime; r=$1; p=$2; rm -f /tmp/push/$p-*.log; gh run view $r --repo $R --json jobs --jq '.jobs[]|select(.conclusion=="failure" and (.name|startswith("End")))|"\(.databaseId)|\(.name)"' > /tmp/push/$p.txt; while IFS='|' read -r j n; do gh api --allow-escape-sequences --allow-escape-sequences repos/$R/actions/jobs/$j/logs </dev/null | sed -E 's/\x1b\[[0-9;]*m//g' | cut -c30- > /tmp/push/$p-$j.log & done < /tmp/push/$p.txt; wait
python "$(cygpath -w /tmp/push/real.py)" $(for f in /tmp/push/$p-*.log; do cygpath -w $f; done) | cut -c1-420
python - $(for f in /tmp/push/$p-*.log; do cygpath -w $f; done) <<'P'
import re,sys
c,m=set(),set()
for f in sys.argv[1:]:
    t=open(f,encoding='utf-8',errors='replace').read(); c|=set(re.findall(r'Snapshot: (\S+)\.png',t)); m|={'/'.join(x.split('/')[-3:]) for x in re.findall(r"A snapshot doesn't exist at (\S+)\.png",t)}
print('CHANGED',len(c),sorted(c)); print('MISSING',len(m),sorted({x.split('/')[-1] for x in m}))
P
