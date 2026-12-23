# guard.py [base] [head]: which changed files the merge workflow's own list counts as checks (run in docs-push)
import re,subprocess,sys
base,head=(sys.argv[1:]+['origin/main','HEAD'][len(sys.argv)-1:])[:2]
y=open('.github/workflows/automerge.yml',encoding='utf-8').read(); b=y[y.index('CHECKS_PATH: |'):]; b=b[:re.search(r'\n      [A-Z_]+: ',b[15:]).start()+15]
pats=[re.compile(p.replace('\\\\','\\')) for p in re.findall(r'test\("((?:[^"\\]|\\.)+)"\)',b)]; eq=set(re.findall(r'== "([^"]+)"',b))
fs=subprocess.run(['git','diff','--name-only','--no-renames',f'{base}...{head}'],capture_output=True,text=True).stdout.split('\n')
hit=[f for f in fs if f and (f.lower() in eq or any(p.search(f.lower()) for p in pats))]
print('\n'.join('CHECKS FILE '+h for h in hit) or f'no checks file among {len(fs)-1}')
sc=subprocess.run(['git','diff',f'{base}...{head}','--','*package.json','pnpm-lock.yaml'],capture_output=True,text=True,encoding='utf-8').stdout
print('package.json or lockfile changed: read it' if sc else 'no package.json, no lockfile')
