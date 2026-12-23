import json,os
d='packages/db/migrations'; j=json.load(open(d+'/meta/_journal.json',encoding='utf-8'))['entries']
tags=[e['tag'] for e in j]; files=sorted(f[:-4] for f in os.listdir(d) if f.endswith('.sql'))
assert sorted(tags)==files,(set(tags)^set(files)); assert len(set(t[5:] for t in tags))==len(tags),'a name twice'
assert all(a['when']<b['when'] and a['idx']<b['idx'] for a,b in zip(j,j[1:])),'order'
snaps=[json.load(open(f'{d}/meta/{t[:4]}_snapshot.json',encoding='utf-8')) for t in tags[-12:]]
assert all(a['id']==b['prevId'] for a,b in zip(snaps,snaps[1:])),'snapshot chain'; print('journal, files and snapshots agree;',tags[-1])
