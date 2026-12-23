# leak.py <since>: gitleaks' generic rule and the commonest others over the lines added on every remote branch since then
import re,subprocess,sys,math,collections
out=subprocess.run(['git','log','--remotes','--since',sys.argv[1],'-p','-U0','--no-color','--format=@@C %H %an %cr | %s','--','.',':!*.png',':!pnpm-lock.yaml',':!packages/db/migrations/meta'],capture_output=True).stdout.decode('utf-8','replace')
G=re.compile(r'''(?i)[\w.-]{0,50}?(?:access|auth|(?-i:[Aa]pi|API)|credential|creds|key|passw(?:or)?d|secret|token)(?:[ \t\w.-]{0,20})[\s'"]{0,3}(?:=|>|:{1,3}=|\|\||:|=>|\?=|,)[\x60'"\s=]{0,5}([\w.=-]{10,150}|[a-z0-9][a-z0-9+/]{11,}={0,3})(?:[\x60'"\s;]|\\[nr]|$)''')
O=[('jwt',re.compile(r'\bey[A-Za-z0-9]{17,}\.ey[A-Za-z0-9/\\_-]{17,}')),('private-key',re.compile(r'-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY')),('aws',re.compile(r'\b(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}\b')),('sk',re.compile(r'\bsk[-_][A-Za-z0-9_-]{20,}')),('curl',re.compile(r'''curl .*(?:-u|-H)''')),('gh',re.compile(r'gh[pousr]_[0-9a-zA-Z]{36}'))]
def ent(s):
    c=collections.Counter(s); return -sum(v/len(s)*math.log2(v/len(s)) for v in c.values())
c=f=''; seen=set()
for l in out.split('\n'):
    if l.startswith('@@C '): c=l[4:]
    elif l.startswith('+++ '): f=l[6:]
    elif l.startswith('+'):
        for m in G.finditer(l):
            v=m[1]
            if ent(v)>=3.5 and re.search(r'\d',v) and (f,v) not in seen:
                seen.add((f,v)); print('generic',c[:9],'|',c[41:110],'|',f,'|',v[:6]+'...',len(v),round(ent(v),2))
        for n,r in O:
            if r.search(l) and (f,n) not in seen: seen.add((f,n)); print(n,c[:9],'|',c[41:110],'|',f)
