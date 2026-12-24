import json,sys,os,datetime
cfg=json.load(open(sys.argv[1],encoding='utf-8'))
now=datetime.datetime.now(datetime.timezone.utc).strftime('%d-%m-%Y %H:%M UTC')
common="The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane."
for n in range(1,21):
    lanes=cfg.get(str(n),[])
    out=[f"seat: {n}",f"max_agents: 2",f"updated: {now}",f"note: {common}"+("" if lanes else " Your first lane is being written; keep waiting."),""]
    for l in lanes:
        out+=[f"lane: {l['lane']}",f"role: {l['role']}",f"branch: {l['branch']}",f"run_file: {l['run_file']}",f"wait_for: {l.get('wait_for') or 'none'}",f"done_when: {l['done_when']}",f"note: {l['note']}",""]
    open(f'seats/seat-{n}.md','w',encoding='utf-8',newline='\n').write("\n".join(out).rstrip()+"\n")
