# answer.sh <branch> <run file> <text file>: commits the lead's answer at the end of the Report section
cd D:/shakti-wt/ops-seats; B=origin/$1; git fetch -q origin 2>/dev/null; git show "$B:$2" > /tmp/push/ans.md
python - "$(cygpath -w /tmp/push/ans.md)" "$(cygpath -w $3)" <<'P'
import sys
p,t=sys.argv[1:];s=open(p,encoding='utf-8',newline='').read().replace('\r\n','\n');a=open(t,encoding='utf-8').read().replace('\r\n','\n').strip()
s=s if '\n## Review' in s else s.rstrip()+'\n\n## Review\n'
i=s.rindex('\n## Review');open(p,'w',encoding='utf-8',newline='\n').write(s[:i].rstrip()+'\n\n'+a+'\n'+s[i:])
P
export GIT_INDEX_FILE="$(cygpath -w /tmp/push/idx-ans)"; git read-tree $B; b=$(git hash-object -w "$(cygpath -w /tmp/push/ans.md)"); git update-index --cacheinfo "100644,$b,$2"; t=$(git write-tree); unset GIT_INDEX_FILE; rm -f /tmp/push/idx-ans
c=$(printf 'docs: the lead answers %s\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\n' "${1##*/}" | git commit-tree $t -p $B); git diff --stat $B $c | cat; git push -q origin $c:refs/heads/$1 2>&1 | grep -iE 'reject|error'
