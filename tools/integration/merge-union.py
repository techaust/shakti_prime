# merge-union.py <file>...: resolves each conflict hunk by keeping our lines, then theirs (lists only:
# registries, testing lists, fixtures). Read every printed hunk afterwards.
#
# Git trims the lines both sides share at the start and the end of a conflict out of the hunk, so
# when each side added a block that ends the same way (a `};`, a switch case's last line, the blank
# line after it), the shared ending sits once after the hunk and a plain union leaves our block
# unclosed. This script therefore:
#   - repeats that shared ending after our lines when it ends both sides' blocks: the lines after
#     the hunk indented deeper than a side whose last line goes on, and a closing line at the
#     block's own depth when the side opened a bracket it did not close;
#   - repeats a doc comment's opening `/**` (with the blank line before it) before their lines
#     when both sides begin inside it and close it;
#   - keeps a blank line between the two sides when the hunk stands as a paragraph of its own;
#   - leaves a hunk as a conflict, with the reason, when the two sides end differently or a side's
#     bracket stays open;
#   - gives a hunk where both sides changed the same lines of the base (read from the index's
#     stages during a merge, or from diff3 markers) the plain union and a warning, since its
#     shared lines are not a block's ending;
#   - prints each hunk's file and line with the rule used, and parses every resolved .ts, .tsx,
#     .js, .jsx, .mjs, .cjs, .mts and .cts file with the repository's TypeScript, naming the file
#     and line of its first syntax error.
# Run it before `git add` on the file, while the index holds the merge's stages. It exits with 1
# when a hunk is left as a conflict or a file does not parse, and 0 otherwise.
import json
import os
import subprocess
import sys
import tempfile

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
PARSED = ('.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts')
OPENERS, CLOSERS = '([{', ')]}'


def bare(line):
    return line[:-1] if line.endswith('\r') else line


def blank(line):
    return bare(line).strip() == ''


def indent(line):
    s = bare(line)
    return len(s) - len(s.lstrip(' \t'))


class Depth:
    """The bracket depth of code read line by line, outside strings, template literals and
    comments (a rough scanner: a quoted string ends on its own line, a regular expression is read
    as code)."""

    def __init__(self):
        self.depth, self.in_comment, self.stack = 0, False, []  # open templates: None in text, else `${`

    def feed(self, raw):
        s = bare(raw)
        inner = s.lstrip()
        if not self.in_comment and not self.stack and inner.startswith('*') and not inner.startswith('*/'):
            self.in_comment = True  # a doc comment's inner line, opened before the lines read
        i = 0
        while i < len(s):
            if self.in_comment:
                end = s.find('*/', i)
                if end < 0:
                    break
                self.in_comment, i = False, end + 2
            elif self.stack and self.stack[-1] is None:  # inside a template literal's text
                if s[i] == '\\':
                    i += 2
                elif s[i] == '`':
                    self.stack.pop()
                    i += 1
                elif s.startswith('${', i):
                    self.stack[-1] = ('expr', self.depth)  # code until the matching `}`
                    i += 2
                else:
                    i += 1
            else:
                c = s[i]
                if s.startswith('//', i):
                    break
                if s.startswith('/*', i):
                    self.in_comment, i = True, i + 2
                elif c in '\'"':
                    end = i + 1
                    while end < len(s) and s[end] != c:
                        end += 2 if s[end] == '\\' else 1
                    i = end + 1
                elif c == '`':
                    self.stack.append(None)
                    i += 1
                elif c == '}' and self.stack and self.stack[-1] == ('expr', self.depth):
                    self.stack[-1] = None  # the end of a `${...}`: back to the template's text
                    i += 1
                else:
                    if c in OPENERS:
                        self.depth += 1
                    elif c in CLOSERS:
                        self.depth -= 1
                    i += 1
        return self.depth


def depth_steps(lines, scanner=None):
    """The running bracket depth after each line."""
    scanner = scanner or Depth()
    return [scanner.feed(line) for line in lines]


def unfinished(line):
    """Whether a line of code goes on in the next one: it does not end a statement, an entry, a
    case label, a block or a comment."""
    s = bare(line).strip()
    if s.startswith(('//', '*', '/*')):
        return False
    return not s.endswith((';', ',', ':', '{', '}', '*/'))


def closing_length(side, after):
    """How many of the lines after the hunk end this side's last block, or None when its block
    stays open."""
    body = [line for line in side if not blank(line)]
    if not body:
        return 0
    scanner = Depth()
    steps = depth_steps(side, scanner)
    if min(steps) < 0:
        return 0  # the side closes a block opened before the hunk: its lines are whole as they are
    level, depth, k = min(indent(line) for line in body), steps[-1], 0
    goes_on = depth > 0 or unfinished(body[-1])
    for line in after:
        if blank(line):
            break
        deeper = goes_on and indent(line) > level
        closes = depth > 0 and bare(line).lstrip()[:1] in CLOSERS
        if not (deeper or closes):
            break
        depth, k = scanner.feed(line), k + 1
        if depth < 0:
            return None
        if closes and not deeper and depth == 0:
            break
    return None if depth > 0 else k


def starts_in_comment(side):
    inner = bare(side[0]).lstrip()
    return inner.startswith('*') and not inner.startswith('*/')


def resolve_hunk(before, ours, theirs, after):
    """The lines that replace one conflict hunk and the rule used, or None and the reason to leave
    it as a conflict. `before` and `after` are the file's lines around the hunk."""
    if all(map(blank, ours)) or all(map(blank, theirs)):
        return ours + theirs, 'union'
    k_ours, k_theirs = closing_length(ours, after), closing_length(theirs, after)
    if k_ours is None or k_theirs is None:
        side = 'our' if k_ours is None else 'their'
        return None, f'{side} lines open a bracket that the lines after the hunk do not close'
    if k_ours != k_theirs:
        return None, (
            f'the lines after the hunk end our block in {k_ours} line(s) and theirs in '
            f'{k_theirs}: decide by hand which ending belongs to which side'
        )
    between, rules = after[:k_ours], []
    if k_ours:
        rules.append(f'the shared {k_ours}-line ending repeated after ours')
    if (
        before
        and bare(before[-1]).strip() in ('/**', '/*')
        and all(starts_in_comment(side) and any('*/' in line for line in side) for side in (ours, theirs))
    ):
        between = between + (before[-2:] if len(before) > 1 and blank(before[-2]) else before[-1:])
        rules.append('the comment opener repeated before theirs')
    elif not k_ours and before and after and blank(before[-1]) and blank(after[0]):
        if not blank(ours[-1]) and not blank(theirs[0]):
            between = after[:1]
            rules.append('a blank line kept between the two sides')
    return ours + between + theirs, ', '.join(['union'] + rules)


def read_hunks(lines):
    """The file's lines as a list of plain lines and hunks: a hunk is a dict of its first and last
    line's index and its three sides (`base` is empty unless the markers are diff3's). A hunk whose
    markers are incomplete or nested is a dict with `broken` and the rest of the file."""
    items, i = [], 0
    while i < len(lines):
        if not bare(lines[i]).startswith('<<<<<<< '):
            items.append(lines[i])
            i += 1
            continue
        hunk, part, j = {'start': i, 'ours': [], 'base': None, 'theirs': []}, 'ours', i + 1
        while j < len(lines):
            marker = bare(lines[j])
            if marker.startswith('>>>>>>> ') and part == 'theirs':
                break
            if marker.startswith('<<<<<<< '):
                j = len(lines)
                break
            if marker.startswith('||||||| ') and part == 'ours':
                part, hunk['base'] = 'base', []
            elif marker == '=======' and part in ('ours', 'base'):
                part = 'theirs'
            else:
                hunk[part].append(lines[j])
            j += 1
        if j >= len(lines):
            items.append({'broken': True, 'start': i, 'rest': lines[i:]})
            break
        hunk['end'] = j
        items.append(hunk)
        i = j + 1
    return items


def hunk_key(ours, theirs):
    # Without line endings: the stages may hold LF where the working file has CRLF.
    return tuple(map(bare, ours)), tuple(map(bare, theirs))


def stage_bases(ours, base, theirs):
    """{(our lines, their lines): base lines} for each conflict hunk of a three-way merge of the
    texts, from git's own merge with the base shown (zdiff3, which trims the shared lines as the
    default style does)."""
    with tempfile.TemporaryDirectory() as d:
        names = []
        for name, text in (('ours', ours), ('base', base), ('theirs', theirs)):
            names.append(os.path.join(d, name))
            with open(names[-1], 'w', encoding='utf-8', newline='') as f:
                f.write(text)
        run = subprocess.run(
            ['git', 'merge-file', '-p', '--zdiff3', *names], capture_output=True, encoding='utf-8'
        )
    if run.returncode < 0 or run.returncode > 127:
        return {}
    return {
        hunk_key(h['ours'], h['theirs']): h['base']
        for h in read_hunks(run.stdout.split('\n'))
        if isinstance(h, dict) and not h.get('broken') and h['base'] is not None
    }


def index_bases(path):
    """stage_bases() of a file git holds unmerged in the index, or {} when it holds no base."""
    folder, name = os.path.split(os.path.abspath(path))
    texts = []
    for stage in (1, 2, 3):
        run = subprocess.run(
            ['git', 'show', f':{stage}:./{name}'], cwd=folder, capture_output=True, encoding='utf-8'
        )
        if run.returncode != 0:
            return {}
        texts.append(run.stdout)
    return stage_bases(texts[1], texts[0], texts[2])


def resolve_text(text, bases=None):
    """Resolves every conflict hunk of a file's text: (new text, [(line, note)], hunks left).
    `bases` (from index_bases()) names a hunk where both sides changed the same lines: it gets the
    plain union and a warning, since its shared lines are not a block's ending; a hunk it does not
    know is taken as two additions."""
    out, notes, left = [], [], 0
    lines = text.split('\n')
    for item in read_hunks(lines):
        if not isinstance(item, dict):
            out.append(item)
            continue
        if item.get('broken'):
            notes.append((len(out) + 1, 'left as a conflict: its markers are incomplete or nested'))
            out.extend(item['rest'])
            left += 1
            continue
        ours, theirs = item['ours'], item['theirs']
        base = item['base'] if item['base'] is not None else (bases or {}).get(hunk_key(ours, theirs))
        if base and not all(map(blank, base)):
            resolved, note = ours + theirs, (
                f'union, but both sides changed the same {len(base)} line(s) of the base: '
                'check that both versions belong'
            )
        else:
            resolved, note = resolve_hunk(out, ours, theirs, lines[item['end'] + 1 :])
        if resolved is None:
            notes.append((len(out) + 1, 'left as a conflict: ' + note))
            out.extend(lines[item['start'] : item['end'] + 1])
            left += 1
        else:
            notes.append((len(out) + 1, note))
            out.extend(resolved)
    return '\n'.join(out), notes, left


PARSE_SCRIPT = r"""
const ts = require(require.resolve('typescript', { paths: [process.argv[1]] }));
const fs = require('fs');
const found = [];
for (const file of JSON.parse(fs.readFileSync(0, 'utf8'))) {
  const { diagnostics } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.Preserve, allowJs: true },
  });
  for (const d of diagnostics) {
    const line = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line + 1 : 0;
    found.push([file, line, ts.flattenDiagnosticMessageText(d.messageText, ' ')]);
  }
}
process.stdout.write(JSON.stringify(found));
"""


def parse_errors(paths):
    """[(path, line, message)] for each syntax error TypeScript's parser finds in the files."""
    if not paths:
        return []
    run = subprocess.run(
        ['node', '-e', PARSE_SCRIPT, REPO],
        input=json.dumps([os.path.abspath(p) for p in paths]),
        capture_output=True,
        text=True,
        encoding='utf-8',
    )
    if run.returncode != 0:
        raise SystemExit('merge-union.py: the parse check could not run: ' + run.stderr.strip())
    by_path = {os.path.abspath(p): p for p in paths}
    return [(by_path.get(p, p), line, message) for p, line, message in json.loads(run.stdout)]


def main(paths):
    failed, to_parse = False, []
    for p in paths:
        with open(p, encoding='utf-8', newline='') as f:
            text, notes, left = resolve_text(f.read(), index_bases(p))
        with open(p, 'w', encoding='utf-8', newline='') as f:
            f.write(text)
        for line, note in notes:
            print(f'{p}:{line}: {note}')
        failed = failed or left > 0
        if left == 0 and p.endswith(PARSED):
            to_parse.append(p)
    first = {}
    for p, line, message in parse_errors(to_parse):
        first.setdefault(p, (line, message))  # the errors after the first one mostly follow from it
    for p, (line, message) in first.items():
        print(f'{p}:{line}: does not parse: {message}')
        failed = True
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
