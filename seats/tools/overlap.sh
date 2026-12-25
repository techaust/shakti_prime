# overlap.sh <slice branch> [base]: functions, checks and policies that the slice's own migrations and the joining branch's both define since main: read each by hand, a merge shows none
cd D:/shakti-wt/docs-push; b=${2:-origin/main}; m=$(git merge-base $b origin/$1)
l() { for f in $(git diff --name-only --diff-filter=A $2 $1 -- packages/db/migrations | grep '\.sql$'); do git show $1:$f; done | grep -ioE "create (or replace )?function [a-z_]+\.\w+|add constraint \"?\w+|create policy \"?\w+|create (unique )?index (concurrently )?(if not exists )?\"?\w+|drop (function|policy|constraint|index) (if exists )?\"?[a-z_.]+" | sed -E 's/.*[ "]//' | sort -u; }
comm -12 <(l before-join $b) <(l origin/$1 $m)
