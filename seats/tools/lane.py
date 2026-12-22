# lane.py <seats.json> <n> <seat> <role> <branch> <run_file> <done_when> <drop lane or 0> <note>
import json,sys
p,n,seat,role,br,rf,done,drop,note=sys.argv[1:10]
s=json.load(open(p,encoding='utf-8')); L=[l for l in s.get(seat,[]) if l['lane']!=int(drop)]
L.append({"lane":int(n),"role":role,"branch":br,"run_file":rf,"done_when":done,"note":note}); s[seat]=L
json.dump(s,open(p,'w',encoding='utf-8'),indent=1)
