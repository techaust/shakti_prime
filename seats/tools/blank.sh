# blank.sh <branch>: takes the branch into docs-push and writes a blank for every picture its journeys name and it lacks (print, help and the phone bar have one form on purpose)
cd D:/shakti-wt/docs-push; git fetch -q; git switch -q -C $1 --no-track origin/$1; python - <<'P'
import re,subprocess
p=subprocess.check_output(['cygpath','-w','/tmp/push/blanks.py'],text=True).strip(); t=open(p).read()
t=t.replace("glob.glob('apps/web/e2e/*.spec.ts')","[x for x in glob.glob('apps/web/e2e/*.spec.ts') if os.path.basename(x) not in ('print.spec.ts','help.spec.ts','shell.spec.ts')]").replace("w='write' in sys.argv","w=True"); exec(t)
P
