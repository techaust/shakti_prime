import sys,re,subprocess
b,f,n=sys.argv[1],sys.argv[2],int(sys.argv[3]);sec=sys.argv[4] if len(sys.argv)>4 else 'Report'
s=subprocess.run(['git','show',f'origin/{b}:docs/runs/phase7/{f}.md'],capture_output=True).stdout.decode('utf-8')
i=s.index('## '+sec);r=s[i:s.index('## Review') if sec=='Report' and '## Review' in s else len(s)]
k=[m.start() for m in re.finditer(r'^### ',r,re.M)];print(r[k[-1]:][:n] if k else r[:n])
