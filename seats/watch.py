"""The lead's watcher: one line for every new `report:` commit and finished lane (its `done_when`) on
a lane's branch, every merge on `main`, and every started lane of a seat silent for an hour. Run it
under a monitor, armed again at each expiry: what it has said is kept in the git folder, so nothing
is lost or repeated. `--once` looks once and ends."""
import glob, os, re, subprocess, sys, time

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))


def git(*a):
    r = subprocess.run(['git', *a], capture_output=True)
    return r.returncode, r.stdout.decode('utf-8', 'replace')


seen_path = os.path.join(git('rev-parse', '--absolute-git-dir')[1].strip(), 'seats-watch-seen')
seen = set(open(seen_path, encoding='utf-8').read().split('\n')) if os.path.exists(seen_path) else set()


def say(key, line=None):
    if key in seen:
        return
    seen.add(key)
    with open(seen_path, 'a', encoding='utf-8', newline='\n') as f:
        f.write(key + '\n')
    if line:
        print(line, flush=True)


def lanes():
    for path in sorted(glob.glob('seats/seat-*.md')):
        seat = re.sub(r'\D', '', os.path.basename(path))
        lane = {}
        for line in open(path, encoding='utf-8'):
            m = re.match(r'(lane|branch|done_when): *(.*?)\s*$', line)
            if m:
                lane[m[1]] = m[2]
                if m[1] == 'done_when':
                    yield seat, lane['lane'], lane['branch'], m[2]


failed = 0
while True:
    failed = 0 if git('fetch', '-q', 'origin')[0] == 0 else failed + 1
    if failed and failed % 10 == 0:
        print(f'FETCH FAILED {failed} times in a row', flush=True)
    for line in git('log', '--first-parent', '--since=1 day ago', '--format=%h %s', 'origin/main')[1].splitlines():
        sha, subject = line.split(' ', 1)
        say(sha, f'MAIN {subject}')
    now, logs, all_lanes, newest = time.time(), {}, list(lanes()), {}
    for seat, _, branch, _ in all_lanes:
        if branch not in logs:
            code, out = git('log', '--format=%h%x09%ct%x09%s', f'origin/main..origin/{branch}')
            logs[branch] = [x.split('\t', 2) for x in out.splitlines()] if code == 0 else []
        if logs[branch]:
            newest[seat] = max(newest.get(seat, 0), int(logs[branch][0][1]))
    for seat, lane, branch, done_when in all_lanes:
        log = logs[branch]
        if not log:
            continue
        done = next((c for c in log if c[2] == done_when), None)
        if done:
            say(f'report {done[0]}')
            say(f'done {lane}', f'DONE seat {seat} lane {lane} {branch} {done[0]} {done[2]}')
        for sha, _, subject in log:
            if subject.startswith('report:'):
                say(f'report {sha}', f'REPORT {branch} {sha} {subject}')
        kept = f'{seen_path}-seat-{seat}'
        before = int(open(kept).read().strip() or 0) if os.path.exists(kept) else 0
        last = max(before, newest.get(seat, 0))
        if last > before:
            open(kept, 'w').write(str(last))
        sha, at, subject = log[0]
        quiet = now - last > 3600 or now - int(at) > 10800
        started = any(c[2].startswith(f'start: lane {lane} ') for c in log)
        if quiet and not done and started and not subject.startswith('report:'):
            say(f'silent {lane} {sha}', f'SILENT seat {seat} lane {lane} {branch}: no push for {int((now - int(at)) / 60)} minutes, '
                f"the seat's last {int((now - last) / 60)} minutes ago, last \"{subject}\"")
    if '--once' in sys.argv:
        break
    time.sleep(45)
