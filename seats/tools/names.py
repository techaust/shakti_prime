# names.py: from the worktree's root, every name a file of the web app imports by a relative path must be exported there (a merge joins what git sees as no conflict); types and calls are the typecheck's
import re,glob,os
bad=[]; text={}
def read(p):
    if p not in text: text[p]=open(p,encoding='utf-8').read()
    return text[p]
def has(p,n,seen=()):
    s=read(p)
    if re.search(r'export (?:default )?(?:async )?(?:declare )?(?:abstract )?(?:function\*?|const|let|interface|type|class|enum) (?:\{[^}=]*\b)?'+n+r'\b',s): return True
    if re.search(r'export (?:type )?\{[^}]*\b'+n+r'\b',s): return True
    return any(has(q,n,(*seen,p)) for m in re.findall(r"export \* from '(\.[^']+)'",s) for q in [find(p,m)] if q and q not in seen)
def find(f,src):
    b=os.path.normpath(os.path.join(os.path.dirname(f),src)); return next((b+e for e in('.ts','.tsx','/index.ts','/index.tsx','') if os.path.isfile(b+e)),None)
for f in [x for x in glob.glob('apps/web/src/**/*.ts*',recursive=True)+glob.glob('apps/web/e2e/**/*.ts',recursive=True)+glob.glob('apps/web/tests/**/*.ts',recursive=True)+glob.glob('packages/domain/src/**/*.ts',recursive=True)+[x for x in glob.glob('packages/domain/tests/**/*.ts',recursive=True) if 'spike' not in x] if os.path.isfile(x)]:
    for names,src in re.findall(r"import (?:type )?(?:\w+, )?\{([^}]*)\} from '(\.[^']+|@shakti/(?:domain|contracts))'",read(f)):
        c='packages/'+src[8:]+'/src/index.ts' if src[0]=='@' else find(f,src)
        if c is None: bad.append((f,src,'NO FILE')); continue
        if not c.endswith(('.ts','.tsx')): continue
        for n in re.sub(r'//[^\n]*|/\*.*?\*/','',names,flags=re.S).split(','):
            n=n.strip().removeprefix('type ').split(' as ')[0].strip()
            if n and n!='default' and not has(c,n): bad.append((f.replace('\\','/'),src,n))
bad=[b for b in bad if not b[0].replace('\\','/').endswith(('lint-fences.test.ts','merge-workflows.test.ts','nav-entries.test.ts','several-company-reads.test.ts'))]
for b in bad: print(*b)
print(len(bad),'missing')
