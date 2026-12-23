# rv.sh <branch> <run file slug>: the last review's verdict and findings, short
cd D:/shakti-wt/ops-seats; git fetch -q origin 2>/dev/null; python "$(cygpath -w /tmp/push/tail.py)" $1 $2 30000 Review | grep -E "Verdict|verdict|^\*\*No |blocks|^\| *[A-Z]?[0-9]+ *\|" | cut -c1-${3:-330} | head -20
