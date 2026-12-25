import re,subprocess
def rd(p): return open(p,encoding='utf-8',newline='').read()
def wr(p,s): open(p,'w',encoding='utf-8',newline='').write(s)
def git(ref,p): return subprocess.run(['git','show',f'{ref}:{p}'],capture_output=True,check=True).stdout.decode('utf-8')
BL=re.compile(r'<<<<<<< HEAD\r?\n(.*?)=======\r?\n(.*?)>>>>>>> [^\n]*\n',re.S)
def pick(p,*how):
    s=rd(p); i=iter(how)
    def f(m):
        h=next(i); return m[1] if h=='o' else m[2] if h=='t' else h(m) if callable(h) else h
    s,n=BL.subn(f,s); assert n==len(how),(p,n); wr(p,s); print('ok',p.split('/')[-1],n); return s
def rep(s,a,b):
    assert s.count(a)==1,(s.count(a),a[:70]); return s.replace(a,b)
A='apps/web/src/'
pick(A+'screens/format.ts','')
# order: panels' whole file, with join/two's mends
p=A+'components/shell/list-filters.tsx'; s=git('MERGE_HEAD',p)
s=rep(s,"  label: string;\n  /** The least number of letters","  label: string;\n  /** What stands in the empty box when the label is too long for it. */\n  hint?: string;\n  /** The least number of letters")
s=rep(s,"max-md:min-w-0' : 'max-md:min-w-52'","max-md:min-w-0' : 'max-md:min-w-52 max-md:grow'")
s=rep(s,"              {search.label}\n            </span>","              {search.hint ?? search.label}\n            </span>")
s=rep(s,"placeholder={search.label}","placeholder={search.hint ?? search.label}")
s=rep(s," * of company keep what was chosen. On a phone the row slides sideways inside itself, and how many\n * are chosen stands beside it with \"Clear\"; with `wraps` it stands on lines of its own, the search\n * over the filters."," * of company keep what was chosen. On a phone the row slides sideways inside itself, a search box\n * takes the room there is beside it, and how many are chosen stands at its end with \"Clear\"; with\n * `wraps` it stands on lines of its own, the search over the filters.")
wr(p,s)
p=A+'components/shell/page.tsx'; pick(p,'t','t')
p=A+'app/globals.css'; s=rd(p)
i=s.index('  [data-action-bar] {\n    @apply foot-bar:bg-surface'); j=s.index('}',i)
s=s[:i]+rep(s[i:j],'flex min-w-0 shrink-0;','flex max-w-full min-w-0 shrink-0;')+s[j:]
k="  [data-action-bar='form'] > :not([data-action-row]) {"
s=rep(s,k,"  /* Its buttons stand at the end of their line, where they take two with large text. */\n  [data-action-bar='form'] > [data-action-row] {\n    @apply md:justify-end;\n  }\n\n"+k); wr(p,s)
pick(A+'style-rules.test.ts',lambda m: re.sub(r"  \{\n    name: 'components/shell/phone-bar\.tsx',.*?\n  \},\n",'',m[1],flags=re.S),'','')
# the words
p=A+'i18n/client-namespaces.ts'; s=rd(p)
print('ns',len(BL.findall(s)))
t=git('MERGE_HEAD',p); frame=t[t.index('/**\n * Of the words of Help and of the notices'):]
s=git('HEAD',p)
s=rep(s,"  // The question before targets typed and not saved are left.\n","  // No other page has the words of these settings (`PANEL_FRAME_WORDS`).\n  '/settings/notifications': ['notifications.settings', 'notifications.types'],\n  // The question before targets typed and not saved are left.\n")
s=s.rstrip('\n')+'\n\n'+frame; wr(p,s)
p=A+'i18n/client-messages.tsx'; t=rd(p)
s=pick(p,"import { CLIENT_SCOPES, PANEL_FRAME_WORDS, type ClientScope } from './client-namespaces';\n",
 lambda m: m[1]+'\n'+re.sub(r"  const picked: AbstractIntlMessages = Object\.fromEntries\(.*?\n  \);\n  for \(const words.*?\n  \}\n","  const picked = pickMessages(all, CLIENT_SCOPES[scope]);\n",m[2],flags=re.S),'t','')
# the page's own layout in place of PageMessages
import os
d=A+'app/(bos)/settings/notifications/'
s=rd(d+'page.tsx'); s=rep(s,"import { PageMessages } from '../../../../i18n/client-messages';\n",''); s=rep(s,'    <PageMessages page="/settings/notifications">\n',''); s=rep(s,'    </PageMessages>\n',''); wr(d+'page.tsx',s)
wr(d+'layout.tsx',"""import type { ReactNode } from 'react';
import { ClientMessages } from '../../../../i18n/client-messages';

/** The words of the notification settings, which no other page has (WEB-1, `CLIENT_SCOPES`). */
export default function NotificationSettingsLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/settings/notifications">{children}</ClientMessages>;
}
""")
def test(m):
    b=m[2]; i=b.index("  it.each(Object.entries(PAGE_WORDS))"); j=b.index("  it('leave a staff page")
    return b[:i]+b[j:]
s=pick(A+'i18n/client-namespaces.test.ts',"import { addWords } from './add-messages';\nimport { scopeWords } from './client-messages';\nimport { CLIENT_SCOPES, PANEL_FRAME_WORDS, type ClientScope } from './client-namespaces';\nimport { panelWords } from './panel-words';\n",test)
s=rep(s,"describe('the words one page alone shows'","describe('the words of the panels'"); wr(A+'i18n/client-namespaces.test.ts',s)
C='packages/domain/src/command/'
s=pick(C+'as-read-list.test.ts',lambda m:m[1].replace("crm.site.upsert`;","crm.site.upsert\n\n    notifications.notice.read_all`;"),'')
s=pick(C+'as-read-waits.test.ts','')
pick('packages/domain/src/queries/sales/orders-without-prices.ts',lambda m:m[2]+m[1])
def ns(m):
    o,t=m[1],m[2]
    oi=o[o.index("const band"):]; ti=t[t.index("// A list's filter row"):]
    imp="import { callingHours, setClocks } from './support/clock';\nimport {\n  expect,\n  expectNoAxeViolations,\n  hydrated,\n  projectName,\n  signedInAs,\n  test,\n} from './support/fixtures';\nimport { leadHeading, outcomeButton } from './support/lead-work';\n\n"
    return imp+o[o.index('// No signal in the work'):]+"  });\n});\n\n"+ti
pick('apps/web/e2e/no-signal.spec.ts',ns)
