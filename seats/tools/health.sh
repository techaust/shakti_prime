# health.sh: each account's sessions by minutes since their last own commit, each seat's lanes under way, what is done or never begun
git fetch -q origin 2>/dev/null; now=$(date +%s)
for p in "01C5udm 11-15" "01MRKmT acc" "01VgLMX acc" "01Xti3y acc"; do set -- $p; echo "$2 $1: $(git log --all --since='5 hours ago' --format='%ct %(trailers:key=Claude-Session,valueonly,separator=%x20)' | grep "session_$1" | sort -rn | awk -v n=$now '{split($2,a,"session_"); if(!(a[2] in s)){s[a[2]]=1; printf "%dm ",(n-$1)/60}}')"; done
python "$(cygpath -w /tmp/push/survey.py)" "$(cygpath -w /tmp/push/seats.json)" > /tmp/push/sv.txt
awk '/^seat/{s=$2} /started /{n[s]++} END{for(i=1;i<=20;i++)printf "%d:%d ",i,n[i]; print "(lanes under way)"}' /tmp/push/sv.txt
echo "-- done, still listed"; grep DONE /tmp/push/sv.txt | cut -c1-110; echo "-- free to begin, not begun"; awk '/^seat/{s=$2} /NOT STARTED/&&!/waits:/{print s": "$0}' /tmp/push/sv.txt | cut -c1-140
python "$(cygpath -w /tmp/push/orphans.py)" "$(cygpath -w /tmp/push/seats.json)"
