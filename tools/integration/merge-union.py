# merge-union.py <file>...: resolves each conflict hunk by keeping our lines, then theirs (lists only:
# registries, testing lists, fixtures). Read every printed hunk afterwards.
#
# Git trims the lines both sides share at the start and the end of a conflict out of the hunk, so
# when each side added a block that ends the same way (a `};`, a switch case's last line, the blank
# line after it), the shared ending sits once after the hunk and a plain union leaves our block
# unclosed. This script therefore:
#   - repeats that shared ending after our lines when it closes both sides' blocks: the lines after
#     the hunk indented deeper than either side's block, and a closing line at the block's own depth
#     when the side opened a bracket it did not close;
#   - keeps a blank line between the two sides when the hunk stands as a paragraph of its own (blank
#     lines before and after it);
#   - repeats a doc comment's opening `/**` before their lines when both sides begin inside it;
#   - leaves a hunk as a conflict, with the reason printed, when the two sides disagree on that
#     ending or a side's block stays open;
#   - prints each resolved hunk's file and line, and the rule used;
#   - parses every resolved .ts, .tsx, .js, .jsx, .mjs, .cjs, .mts and .cts file with the
#     repository's TypeScript and names the file and line of each syntax error.
# It exits with 1 when a hunk is left as a conflict or a file does not parse, and 0 otherwise.
import json
import os
import subprocess
import sys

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


def depth_steps(lines):
    """The running bracket depth after each line, outside strings and comments (a rough scanner:
    a string or template literal is taken to end on its own line)."""
    steps, depth, in_comment = [], 0, False
    for raw in lines:
        s = bare(raw)
        inner = s.lstrip()
        if not in_comment and inner.startswith('*') and not inner.startswith('*/'):
            in_comment = True  # a doc comment's inner line, opened before these lines
        i = 0
        while i < len(s):
            c = s[i]
            if in_comment:
                end = s.find('*/', i)
                if end < 0:
                    break
                in_comment, i = False, end + 2
                continue
            if s.startswith('//', i):
                break
            if s.startswith('/*', i):
                in_comment, i = True, i + 2
                continue
            if c in '\'"`':
                end = i + 1
                while end < len(s) and s[end] != c:
                    end += 2 if s[end] == '\\' else 1
                i = end + 1
                continue
            if c in OPENERS:
                depth += 1
            elif c in CLOSERS:
                depth -= 1
            i += 1
        steps.append(depth)
    return steps


def closing_length(side, after):
    """How many of the lines after the hunk end this side's last block, or None when its block
    stays open."""
    body = [line for line in side if not blank(line)]
    if not body:
        return 0
    steps = depth_steps(side)
    if min(steps) < 0:
        return 0  # the side closes a block opened before the hunk: its lines are whole as they are
    level, depth, k = min(indent(line) for line in body), steps[-1], 0
    for line in after:
        if blank(line):
            break
        step = depth_steps([line])[0]
        deeper = indent(line) > level
        closes = depth > 0 and bare(line).lstrip()[:1] in CLOSERS and depth + step >= 0
        if not (deeper or closes):
            break
        depth, k = depth + step, k + 1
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
    if k_ours:
        return ours + after[:k_ours] + theirs, f'union, the shared {k_ours}-line ending repeated after ours'
    if before and bare(before[-1]).strip() in ('/**', '/*') and starts_in_comment(ours) and starts_in_comment(theirs):
        return ours + [before[-1]] + theirs, 'union, the comment opener repeated before theirs'
    if before and after and blank(before[-1]) and blank(after[0]) and not blank(ours[-1]) and not blank(theirs[0]):
        return ours + [after[0]] + theirs, 'union, a blank line kept between the two sides'
    return ours + theirs, 'union'


def resolve_text(text):
    """Resolves every conflict hunk of a file's text: (new text, [(line, note)], hunks left)."""
    lines = text.split('\n')
    out, notes, left, i = [], [], 0, 0
    while i < len(lines):
        if not bare(lines[i]).startswith('<<<<<<< '):
            out.append(lines[i])
            i += 1
            continue
        start, sides, part, j = i, {'ours': [], 'base': [], 'theirs': []}, 'ours', i + 1
        while j < len(lines):
            marker = bare(lines[j])
            if marker.startswith('>>>>>>> ') and part == 'theirs':
                break
            if marker.startswith('<<<<<<< '):
                j = len(lines)  # a nested hunk: leave the rest of the file as it is
                break
            if marker.startswith('||||||| ') and part == 'ours':
                part = 'base'
            elif marker == '=======' and part in ('ours', 'base'):
                part = 'theirs'
            else:
                sides[part].append(lines[j])
            j += 1
        if j >= len(lines):
            notes.append((len(out) + 1, 'left as a conflict: its markers are incomplete or nested'))
            out.extend(lines[start:])
            left += 1
            break
        resolved, note = resolve_hunk(out, sides['ours'], sides['theirs'], lines[j + 1 :])
        if resolved is not None and not all(map(blank, sides['base'])):
            note += ' (both sides changed the same lines: check that both versions should stay)'
        if resolved is None:
            notes.append((len(out) + 1, 'left as a conflict: ' + note))
            out.extend(lines[start : j + 1])
            left += 1
        else:
            notes.append((len(out) + 1, note))
            out.extend(resolved)
        i = j + 1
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
            text, notes, left = resolve_text(f.read())
        with open(p, 'w', encoding='utf-8', newline='') as f:
            f.write(text)
        for line, note in notes:
            print(f'{p}:{line}: {note}')
        failed = failed or left > 0
        if left == 0 and p.endswith(PARSED):
            to_parse.append(p)
    for p, line, message in parse_errors(to_parse):
        print(f'{p}:{line}: does not parse: {message}')
        failed = True
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
