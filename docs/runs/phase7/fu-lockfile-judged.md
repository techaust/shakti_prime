# A lockfile that takes a package from outside the registry waits for the owner

| | |
|---|---|
| Branch | `fix/fu-lockfile-judged` on GitHub, from `fix/fu-close-out-ci` at `c4cbd0177` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the merge workflow |
| Usage | briefed by seat 20 (lane 673), Opus 5.6 at high, 23-12-2026; built by seat 10 (lane 685), Opus 5.6 at high; fix round by seat 10 (lane 731) and finished by seat 15 (lane 821), Opus 5.6 at high; the last hole by seat 15 (lane 844), Opus 5.6 at high |
| State | built, both reviews and seat 6's check applied; two questions for the owner in the report |
| Next step | a short look at the last change (lane 844), then the owner's `checks-ok` |

## Brief
Finding 2 of the last check of [fu-close-out-ci](fu-close-out-ci.md#review). The merge workflow leaves the lockfile out of the checks files (`automerge.yml:107`) because "pnpm checks" it (`:164`). pnpm 12.10.1 does not check enough: with no `package.json` changed, `pnpm install --frozen-lockfile` took a `pnpm-lock.yaml` that puts a committed folder, a committed archive, a git repository, an archive at an address or another registry package in the place of a test runner, and the replacement then ran under the runner's name (the table below). Such a pull request merges today with no label. **Needs:** `fix/fu-close-out-ci` merged first, since this branch starts from it and changes the same definitions. Take `main` in before the first commit, and check the line numbers below again: they are those of `c4cbd0177`.

1. **The lockfile is judged by its entries, as a `package.json` is by its keys.** A definition `LOCK_KEYS` (jq) stands beside `PACKAGE_KEYS` in `automerge.yml` and gives, as one flat list of names and values, everything in a `pnpm-lock.yaml` that is **not** ordinary. The workflow reads the file at the merge base and at the tested commit; a name whose value differs between the two lists waits for `checks-ok`. So only what changed is judged: the 15 links to our own packages that are there today stop nothing. **Ordinary** is only:
   - a package entry `name@version` whose whole resolution is `{integrity: sha512-…}`, with the plain fields pnpm writes (`engines`, `cpu`, `os`, `libc`, `hasBin`, `deprecated`, `peerDependencies`, `peerDependenciesMeta`, `bundledDependencies`);
   - a dependency, of a workspace package or of a snapshot, at a plain version, with the peers pnpm writes in brackets after it;
   - the specifiers: pnpm refuses a lockfile whose specifier is not the `package.json`'s, and `PACKAGE_KEYS` judges those;
   - the first document's own pnpm at a plain version (pnpm refuses one that differs from `packageManager`).
2. **Everything else is on the list,** whatever it is: `link:`, `file:`, `git`, an address, a directory, a `tarball` in a resolution, a patch, an entry with no integrity or one that is not sha512, `configDependencies`, `overrides`, `settings`, `patchedDependencies`, `lockfileVersion`, and any section or field the definition does not name. Three choices in it:
   - **Every new or changed `link:` waits,** to one of our own packages too (the lead confirms it). The lead's note lets those through. pnpm also took a link to one of the workspace's own packages under another's name (`trial-runner` linked to `lib`), so letting them through means reading each target's name. It costs nothing to be strict: a new workspace link comes with `workspace:*` in a `package.json`, which waits already (`automerge.yml:180-181`).
   - **An alias waits,** that is, a dependency whose entry is another package (`vitest` at `other@1.0.0`), direct or inside a snapshot (the lead confirms it). It is a registry package with its integrity, so the note's rule would call it ordinary, yet pnpm took it with `^1.0.0` untouched in the `package.json`, and a package whose command carries the runner's name then ran in its place. The list holds each alias once as "`string-width-cjs` is `string-width`", without its version, so a bump of one of the six there today stays ordinary.
   - **A removal waits like a change** (the lead confirms it), as with `PACKAGE_KEYS`. No pull request of the two months had one, nor a changed value; each only added names.
3. **A file that cannot be read whole waits.** The definition reads line by line and knows only the forms pnpm writes. It stops at any other line (an anchor, a comment, a tab, a Windows line end, a block of text), at a line out of place and at a name given twice; the answer then names the commit, as `scripts_at` does today (`:571`), and never equals another. This is what makes a line reader safe: pnpm accepts much more YAML than it writes, and it took a link written as `{specifier: …, version: …}`, as `"\x6cink:…"` and behind an anchor. A search for the text `link:` alone would miss the second.
4. **It is jq inside the workflow file, not a program of the repository** (the lead confirms it). **What judges must come from `main`, never from the pull request's head,** since the head is what is being judged. That is so with no further step: GitHub runs `automerge.yml` from `main` for `workflow_run` and the schedule, a hand start runs it from `main` unless another branch is named (slice-integration §8 names `main`), and the workflow checks out nothing (`:5-7`). Someone who can push and start a branch's own copy is outside this guard already (SECURITY §8, the hostile account). The two lockfiles are only data, read through the API into jq's input. A Node program would have to be fetched at `main`'s commit, would need a line in `CHECKS_PATH`, and Node has no YAML reader of its own. A change of the definition waits for the owner already (`^\.github/`).
5. **Reading the file from GitHub.** Keep the contents API, and when it answers `encoding: "none"` read `git/blobs/<sha>` with the `sha` of the same answer (the lead confirms it); then hold the bytes against that `sha` with `git hash-object --stdin`, so a file cut short counts as unread. The sizes are below: today's 811,236 bytes come whole, and past 1 MiB they do not, so without this step each lockfile change would start to wait one day with no reason to see. A failed read is no doubt about the change: the pull request is left to the next look (`unread`), as for a `package.json`.
6. **Where it goes in:**
   - `judge()`: the loop over the `package.json` files (`:691`) also takes each `pnpm-lock.yaml`, in any folder and any capitals, and adds it to what waits. `MERGE_RULE` (`:210`) says "`pnpm-lock.yaml` (an entry that is no plain registry package: `apps/web > vitest`)", with at most five names and then how many more (the lead confirms it), or "(it cannot be read whole)".
   - After the label: `judged` in `OWN_CHECKS` (`:330`) lists the lockfile as a kind of its own, and `PUSH_JUDGE` merges the four lists name by name with the `scripts_merge` that is there (`:334`). So an ordinary bump pushed after the label leaves it on, `main`'s own new override taken in leaves it on, and a new or changed name takes it off. A lockfile unread at one of the four commits takes it off too (the lead confirms it).
   - `fetch()` in `PUSH_JUDGE` (`:376`) needs the same step for a large file as point 5.
7. **Nothing else of the workflow changes.** The two comments that call the lockfile ordinary (`:107`, `:164`) say what is so now.
8. **Documents:** the one sentence that names the kinds, in `AGENTS.md` §8 (`:225`), `CLAUDE.md` (`:74`), `docs/09-testing.md` §6 (`:203`) and slice-integration §8 (`:61`), gains "an entry of the lockfile that is no plain registry package" and names `LOCK_KEYS`; `docs/07-security.md` §8 gains what this does not guard against (below).

### What pnpm takes and refuses
Tried on 23-12-2026 with the installed pnpm 12.10.1 (the version `package.json` names): a throwaway workspace with four made-up registry packages, `pnpm install --frozen-lockfile --ignore-scripts`, `minimumReleaseAge: 1440` as here, a store of its own. 47 lockfiles, each installed twice: with `--offline`, and as CI does with a registry, which was a stand-in on 127.0.0.1. All of it ran in a network namespace with no network but loopback. "Takes" is exit 0 with only the lockfile changed.

| In place of the runner's entry | pnpm | What then ran |
|---|---|---|
| `link:` to a committed folder, or to one outside the repository | takes | the folder's file |
| `file:` to a committed folder (`type: directory`) | takes | the folder's file |
| `file:` to a committed archive, with its integrity | takes | the archive's file |
| a git repository (`type: git`, a local one) | takes | the repository's file |
| an archive at an address, with its integrity | takes with a registry; offline it is not in the store | the archive's file |
| **another registry package** (`trial-twin@1.0.0`), with its integrity | takes | the other package |
| `link:` to our own package of another name | takes | nothing: that package has no command |
| inside a snapshot: a dependency as `link:`, as another package, or one more | takes | the runner as before, its helper now the folder or the other package |
| `configDependencies` in a first document; an unknown section; an importer for a folder that is no package | takes | the runner as before |
| the link as a flow mapping, with an escaped letter, behind an anchor, with Windows line ends | takes | the folder's file |
| an integrity of sha1, the package's own | takes with a registry | the runner |
| an older version in the range, with its own integrity; `os` or `hasBin` changed | takes | the runner, or no command |

| Refused, both ways | Its error |
|---|---|
| `name@version` with a `file:` tarball, a directory or a binary | `RESOLUTION_SHAPE_MISMATCH` |
| `name@version` with another address, `variations` too | `TARBALL_URL_MISMATCH` |
| an address with no integrity | `MISSING_TARBALL_INTEGRITY` |
| `name@version` with no integrity; a name given twice; a third document | `BROKEN_LOCKFILE` |
| a wrong integrity, or another package's | `TARBALL_INTEGRITY` (offline: not in the store) |
| a version outside the range; `publishDirectory` | `OUTDATED_LOCKFILE` |
| `overrides`, `patchedDependencies` or `settings` that differ from `pnpm-workspace.yaml` | `LOCKFILE_CONFIG_MISMATCH` |
| a patch in the version | `INCONSISTENT_PATCH_HASH` |
| the first document with another pnpm, or a folder for it, beside `packageManager` | `FROZEN_LOCKFILE_WITH_OUTDATED_LOCKFILE` |

So the review's "plausible" is now seen in a real install, and the earlier view that the lockfile can stay ordinary holds only for the entries in the second table. **Not tried:** the public registry (its answer to an entry is the stand-in's here); an archive or a repository on a real host (GitHub's own archive form among them); an install that runs scripts, so whether a folder's `postinstall` runs is open; Windows; any other pnpm.

### The file on GitHub
Read with `gh api`, GET only, at `main` `04af8a9dd`.

| Asked | Answer |
|---|---|
| `contents/pnpm-lock.yaml` | 811,236 bytes, `base64`, whole: `git hash-object` gives the tree's `92bf7304e` |
| `git/blobs/92bf7304e…` | the same bytes, whole |
| `contents` of files of 1,000,565 and 1,051,606 bytes | the first whole; the second `encoding: "none"` and no content |
| `git/blobs` of the largest file, 1,996,213 bytes | whole |

The lockfile was 368,026 bytes on 20-10-2026, 775,895 on 01-12 (the field app came between) and 811,236 on 22-12.

### The prototype, and two months of lockfiles
The definition at the end of this brief, run on jq 1.7 (which jq GitHub's runner has was not looked up; the unit tests run there and show it). A file as large as ours takes 1.6 to 2.2 seconds and a look reads two of them for each pull request that changes one; the job has 10 minutes.
- **It reads what a YAML reader reads.** Against PyYAML, on all 48 versions of the lockfile in `main`'s history since 16-10-2026: the same names in the same order, no value different (16,841 names in today's).
- **It stops what pnpm takes.** Of the 47 trial files, each one pnpm takes that brings a package from somewhere else waits. Ordinary are: the older version, one more plain dependency in a snapshot, the importer, `os` and `hasBin`, and three that pnpm refuses itself (a wrong integrity, another package's, a version outside the range).

Every pull request merged from 23-10 to 23-12-2026 that changed the lockfile (from a clone of its own reaching back to 16-10; judged as `main` before and after the merge):

| Answer | Pull requests |
|---|---|
| ordinary: no name changes | 22 of 28, the nine Dependabot ones among them |
| a name changes, so it waits | 6: #261, #303 and #306 (a new workspace package's links; #306 also the six aliases and an override), #341, #350 and #405 (an override) |
| waits **only** for the lockfile | **0**: all six also change `pnpm-workspace.yaml` or a `package.json` key that waits already |
| cannot be read whole | 0 |

The same by commit (35, merges left out): 28 ordinary, 7 with a name, each of the 7 with such another file. One pull request of the 28 changed no `package.json` and no `pnpm-workspace.yaml` beside the lockfile (#411, two security bumps), and it stays ordinary.

### What stays open after this slice
- **One more registry package in a snapshot,** at a plain version with its integrity, is ordinary, and pnpm takes it. Every bump adds such entries, and nothing in the file says which are wanted. It is only installed: it runs if something asks for it by name, and its install script is held by `allowBuilds`. Say so in SECURITY §8 (the lead confirms it).
- **An older version inside the range** is ordinary; `pnpm audit` stops one with a known advisory.
- A pnpm that starts to write a new form makes every lockfile change wait until the definition knows it. Test 6 below shows that in the pull request that brings that pnpm.

**Open questions**
1. **For the owner:** the owner's decision of 13-10-2026 names what waits for `checks-ok`, and this adds one more kind. The label on this slice's pull request can be the yes, with a line in DECISIONS by the lead. Is that enough?
2. **For the owner, through the lead:** is the first point under "What stays open" acceptable? Recommended: yes, as every added dependency merges on green today.

**Early check:** points 1 to 6 in `automerge.yml` with their tests, before any document. No screen, no migration.

**Tests** in `merge-workflows.test.ts`, on the definitions of the workflow file, with short made-up lockfiles; one look a case, as the cases there are *(the same file, since its look runner is not shared: lead to confirm)*:
1. Unlabelled, each waits: every row of the first table that brings a package from elsewhere, each in an importer and in a snapshot where both can be; an entry with no integrity, sha1, a `tarball`, a patch; `configDependencies`, `overrides`, `settings` and an unknown section; the first document with another name beside pnpm.
2. Unlabelled, each cannot be read whole and waits: an anchor, a comment, a tab, a Windows line end, a name given twice (once quoted, once not), a line out of place, no line end at the end, an empty file, a new lockfile in another folder, a deleted one, `PNPM-LOCK.YAML`.
3. Unlabelled, each merges: a bump, a Dependabot group, a package added and one removed, a peer changed, a bump of an alias that is there, a new pnpm in the first document, a workspace link that did not change.
4. After the label: nothing pushed; an ordinary bump pushed; `main`'s own override taken in; a link pushed, an approved one pointed elsewhere, `main`'s override dropped. The first three leave the label on, the others take it off, and the summary names the entry.
5. Reading: `encoding: "none"` answered by the blob; a blob that is not the `sha`'s waits; a failed read of either is left to the next look with the label on.
6. The repository's own lockfile is read whole, and its list is exactly the 15 links, the overrides, the settings, the version and the six aliases, compared with `pnpm-workspace.yaml` and the `package.json` files and not with a copy (the lead confirms it).
7. **Each look is seen to fail:** the lockfile judged by nothing; each half of the definition out, one at a time; the reader letting an unknown line pass. Say what failed for each.

Give the test file's time before and after: it took about 65 seconds here and 4.4 minutes of the unit-test job's 15 on GitHub in the last slice.

**Files owned:** `.github/workflows/automerge.yml` for the lockfile; `apps/web/src/merge-workflows.test.ts`; the lines of the five documents of point 8.

**Do not touch:** `CHECKS_PATH`, `PACKAGE_KEYS`, `EVAL_PATHS` and how the label's commit is found; `ci.yml` and every other workflow; `pnpm-lock.yaml`, `pnpm-workspace.yaml` and any `package.json`; GitHub's settings; any live run of a workflow. Trials with pnpm stay in a throwaway folder with a store of its own, offline, with `--ignore-scripts`.

**Review checklist:**
- Every row of the first table again, on the finished definitions, and the reviewer's own forms of YAML: nothing pnpm reads as a link, a file, an address, a repository or another package comes out as ordinary.
- What judges comes from `main`; nothing of the pull request is run, written into the shell or passed as an argument (two lockfiles do not fit in one: they go in as input).
- Every doubt waits; a failed read takes no label off and merges nothing.
- The 28 pull requests answer as in the table, on the finished definitions.
- The label: a push after it cannot bring in an entry, and an ordinary bump does not take it off.
- The names in the summary come from the pull request: they are short, on one line, and only what the reader lets through.
- `CHECKS_PATH` and `PACKAGE_KEYS` are byte for byte as before; the documents agree.

<details>
<summary>The prototype (a start, not the finished text: a prerelease that ends as an archive's name should not count as plain, as in PACKAGE_KEYS)</summary>

Run with `jq -Rsc "$LOCK_KEYS lock_keys" pnpm-lock.yaml`.

```jq
# The entries of a pnpm-lock.yaml that are not a registry package at a version with its integrity, as
# one flat list of names and values; stops with an error at a line it does not know, since a part it
# cannot read could say anything.
def quoted: "'(?:[^']|'')*'";
def scalar: "(?:\(quoted)|[A-Za-z0-9^~<=./(](?:[^:#\\s]|:(?=\\S)|(?<=\\S)#| +(?=[^#\\s]))*)";
def part: "(?:\(quoted)|[A-Za-z0-9^~<=./(](?:[^:#'\"\\s,\\[\\]{}]|:(?=[A-Za-z0-9./])|(?<=\\S)#| (?=[^:#'\"\\s,\\[\\]{}]))*)";
def flat_value: "\\{[A-Za-z]+: \(part)(?:, [A-Za-z]+: \(part))*\\}|\\[\(part)(?:, \(part))*\\]|\\{\\}";
def line_form: "\\A(?<indent>(?:  )*)(?<key>\(quoted)|[A-Za-z0-9.](?:[^:'\"#\\s]|:(?=\\S)|(?<=\\S)#| (?=[<>=^~]))*):(?: (?<value>\(scalar)|\"(?:[^\"\\\\]|\\\\.)*\"|\(flat_value)))?\\z";
def bare: if startswith("'") then .[1:-1] | gsub("''"; "'") else . end;
def leaves:
  if (endswith("\n") | not) or test("[\\r\\t\\x00]") then error("no lockfile as pnpm writes it") else . end
  | line_form as $form
  | [foreach (split("\n")[:-1][] | select(. != "")) as $line (
      # doc: which document; path: the keys down to the line before; takes: what may stand under it
      # (null: anything, "list": more of its list, "none": nothing); leaf: what the line says
      {doc: 0, path: [], takes: "none"};
      (.path | length) as $deep
      | .leaf = null
      | if $line == "---" then {doc: (.doc + 1), path: [], takes: "none"}
        elif $line | test("\\A *- ") then
          if $deep > 0 and .takes != "none" and ($line | test("\\A {\($deep * 2)}- (?:\(quoted)|[A-Za-z0-9][^\\s:#]*)\\z"))
          then .takes = "list" else error("a line out of place: \($line)") end
        else
          ([$line | capture($form)] | first // error("a line of another form: \($line)")) as $l
          | (($l.indent | length) / 2) as $depth
          | if $depth > $deep or ($depth == $deep and $depth > 0 and .takes != null) then
              error("a line out of place: \($line)")
            else . end
          | .path = .path[:$depth] + [$l.key | bare]
          | .takes = (if $l.value == null then null else "none" end)
          | .leaf = [.doc, .path, $l.value]
        end;
      .leaf | values)]
  | if (map(.[:2]) | unique | length) != length then error("a name given twice") else map(.[1:]) end;
def version: "[0-9]+\\.[0-9]+\\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?";
def peers: "(?:\\([()A-Za-z0-9@/._+-]+\\))?";
def name: "(?:@[A-Za-z0-9._~-]+/)?[A-Za-z0-9._~-]+";
def lock_keys:
  "\\A\(version)\(peers)\\z" as $plain
  | "\\A(?<of>\(name))@\(version)\(peers)\\z" as $alias
  | "\\A\(name)@\(version)\\z" as $package
  | "\\A\(name)@\(version)\(peers)\\z" as $snapshot
  | def dependency($where; $dep; $value):
      ($value | bare) as $v
      | if $v | test($plain) then empty
        elif $v | test($alias) then ["\($dep) is \($v | capture($alias).of)", true]
        else ["\($where) > \($dep)", $v] end;
  leaves as $leaves
  | [$leaves[] | .[0] | select(length == 3 and .[0] == "packages" and .[2] == "resolution") | {key: .[1], value: 1}] as $resolved
  | ($resolved | from_entries) as $resolved
  | [$leaves[]
   | . as [$path, $value]
   | ($path | length) as $n
   | $path[0] as $top
   | if $top == "importers" then
       if $n < 3 then empty
       elif $n == 3 and $value == null and ($path[2] | IN("dependencies", "devDependencies", "optionalDependencies", "packageManagerDependencies")) then empty
       elif $n == 3 and $path[2] == "configDependencies" and $value == "{}" then empty
       elif ($path[2] == "configDependencies") then [($path | join(" > ")), $value]
       elif $n == 4 and $value == null then empty
       elif $n == 5 and $path[4] == "specifier" then empty
       elif $n == 5 and $path[4] == "version" and ($path[2] != "packageManagerDependencies" or $path[3] == "pnpm") then
         dependency($path[1]; $path[3]; $value)
       else [($path | join(" > ")), $value] end
     elif $top == "packages" then
       if $n == 1 then empty
       elif $n == 2 then if ($path[1] | test($package)) and $resolved[$path[1]] == 1 then empty else [($path | join(" > ")), $value] end
       elif $path[2] == "resolution" then
         if $value != null and ($value | test("\\A\\{integrity: sha512-[A-Za-z0-9+/]{86}==\\}\\z")) then empty else [($path | join(" > ")), $value] end
       elif $path[2] | IN("engines", "cpu", "os", "libc", "hasBin", "deprecated", "peerDependencies", "peerDependenciesMeta", "bundledDependencies") then empty
       else [($path | join(" > ")), $value] end
     elif $top == "snapshots" then
       if $n == 1 then empty
       elif $n == 2 then if $path[1] | test($snapshot) then empty else [($path | join(" > ")), $value] end
       elif $n == 3 and ($path[2] | IN("dependencies", "optionalDependencies", "transitivePeerDependencies", "optional")) then empty
       elif $n == 4 and ($path[2] | IN("dependencies", "optionalDependencies")) then dependency($path[1]; $path[3]; $value)
       else [($path | join(" > ")), $value] end
     else [($path | join(" > ")), $value] end]
  | reduce .[] as $e ({}; .[$e[0]] |= if $e[1] == true then true else (. // []) + [$e[1]] end);
```

</details>

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-lockfile-judged <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-lockfile-judged blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 10 (lane 685): done
Built in the cloud VM of seat 10, Opus 5.6 at high. Skills loaded: none (the brief names none). `main` holds fu-close-out-ci (#458) and is taken in; the line numbers of the brief were those of the file I started from. The checks below ran on `1bc9bb991`; `main` has moved by 287 commits since (`454de48a4`). They do not change the lockfile, the workflows or this slice's test file, and they merge without a conflict (SECURITY is the one document both change); I did not take them in, since every check would then be to run again, and the integration does so. `CHECKS_PATH`, `PACKAGE_KEYS`, `EVAL_PATHS` and `APPROVED_COMMIT` are byte for byte `main`'s.

**What was built**

| Point | Where |
|---|---|
| 1 to 4 | `LOCK_KEYS` in `automerge.yml`, after `PACKAGE_KEYS`: `leaves` reads the file line by line, `lock_keys` gives the list, `lock_changes` the names that differ, `shown` what a summary says of them |
| 5 | `READ_FILE`, two shell functions that the look and `PUSH_JUDGE` both read: `fetch` (contents, then the blob where the answer is `encoding: "none"`, then the bytes held against the `sha`) and `keys_of`. They take the place of two copies that did the same work |
| 6 | `judge()`, `MERGE_RULE`, `judged` (a kind `lock`) and `PUSH_JUDGE` |
| 7 | The two comments |
| 8 | `AGENTS.md` §8, `CLAUDE.md`, TESTING §6, slice-integration §8, SECURITY §8 (two more points of what the label does not guard against) |

**What differs from the prototype**
- A version that ends as an archive's name (`5.1.2-a.tgz`, in any capitals, before the peers too) is not plain.
- A list item is an entry of its own. The prototype passed over what stands in a list, so a change inside a section it did not know would have been missed.
- The value of a name is its whole place and its text, and an entry of a document before the last one says so (`document 1 > …`), so moving an entry from one document or section to another is a change. A package's integrity is looked for in its own document.
- A dependency's own name must be a package's name (`../../x` is none), the brackets of the peers must close, and a snapshot must have its package entry.
- Every document must have a `lockfileVersion`, and control characters, Unicode's line ends, a byte-order mark and bytes that are not UTF-8 make the file unreadable.
- The names in a summary: at most five, each cut to 80 characters, the peers left out, and any character outside a short list shown as `?`.

**Tests:** 102 more in `merge-workflows.test.ts` (461 in the file, 359 before): 49 looks that wait by a name, 28 that wait since the file cannot be read whole, 9 that merge with no label, 7 after the label, 8 on the reading, and the repository's own lockfile. The case of a Dependabot group with a `package.json` now holds a lockfile with a bump, since a listed lockfile that is found nowhere waits. The file takes 106 seconds here, 73 of them the 359 cases of before: about 45 % more. On GitHub that would make about 6.5 of the unit-test job's 15 minutes out of the 4.4 of the last slice (an estimate, not measured).

**Each look seen to fail.** 34 faults, one at a time in the workflow file, each put back, on the 111 cases that concern the lockfile or a file's read; with no fault none of the 111 failed. A fault that breaks more than its own case is counted whole.

| Fault | Failed |
|---|---|
| The lockfile judged by nothing in the look; after the label | 89; 11 |
| A link, a file, an address counted as ordinary; an alias | 26; 6 |
| A package with no plain integrity; any kind of integrity; more beside the integrity | 14; 3; 1 |
| A snapshot with no package; an unknown field of a snapshot, of a package, of a workspace package | 1; 1; 1; 3 |
| The other sections (`overrides`, `settings`, unknown ones) | 13 |
| An archive's name as a version; any name for a dependency; anything in the peers' brackets | 2; 1; 2 |
| Any tool beside pnpm; the documents not told apart | 1; 4 |
| The reader lets an unknown line pass | 15 |
| The reader without its look at: characters; the end of the file; a line's place; an item's place; a name twice; `lockfileVersion`; items | 1; 1; 1; 1; 2; 1; 15 |
| Unreadable at both commits counts as the same; unreadable after the label counts as empty; another order counts as a change | 1; 1; 1 |
| No blob read; bytes not held against the `sha`; a failed read of a blob taken for a doubt | 3; 3; 1 |
| Names not cleaned; not cut; more than five | 1; 1; 1 |

**Tried with pnpm 12.10.1 again,** on the finished definitions: 97 changed lockfiles and the one with no change, in a throwaway workspace with four made-up packages, a store of its own and a stand-in registry, in a network namespace with loopback only, `--frozen-lockfile --ignore-scripts`. pnpm took 51 of the 98: 20 wait by a name, 20 cannot be read whole, and 11 are ordinary, in each of which the real runner ran, but for `hasBin` taken out (no command): the unchanged one, an older version, one more package in a snapshot, an importer for a folder that is no package, `os`, `hasBin` out, quotes round a version, two forms of peers, `bundledDependencies` and blank lines. Every form that brought a folder, an archive, a repository, an address or another package in waits. Each row of the brief's first table answered as the brief says, and so did each refused row I tried. Forms of my own that pnpm took and the brief does not name, all of which wait: a merge key, a tag, a name in double quotes, a `?` name, a folded or literal text, a value on the next line, two documents with the main one replaced.

**The history, on the finished definitions:** all 48 versions of the lockfile since 16-10-2026 give what PyYAML gives, names, order and values. The 28 pull requests: 22 ordinary, 6 with a name (#261, #303, #306, #341, #350, #405), none unreadable, and each of the 6 also changes `pnpm-workspace.yaml` or a `package.json`: the brief's table holds.

**GitHub, read only:** the finished `fetch` run by hand against GitHub at `main`: the lockfile (811,236 bytes, from the contents) and `packages/db/migrations/meta/0316_snapshot.json` (1,051,606 bytes, from its blob) both whole, with the blob names git has.

**Checks**

| Check | Result |
|---|---|
| `vitest run src/merge-workflows.test.ts` | 461 passed |
| `pnpm --filter web exec vitest run` | 247 files; 2,335 passed, 1 skipped (none of this slice's) |
| `pnpm typecheck` | 12 of 12 tasks (1 from the cache) |
| `pnpm lint` (the whole repository) | clean |
| `pnpm format:check` | clean |
| `pnpm build`, `pnpm --filter web js-budget` | 2 of 2 tasks (1 from the cache); 137 pages within budget |
| `check-doc-links.py` | one orphan, `docs/runs/phase7/vs-kit.md`, which came with `main` and is not this slice's |

**Not run, and what that leaves**
- Of the pnpm trials: the second pass with `--offline`, the first document beside a `packageManager` (its two refused rows), a binary or `variations` in a resolution, `publishDirectory`, and everything the brief lists as not tried.
- jq is 1.7 here; the runner's version was not looked up. The unit tests run the definitions there.
- The workflow itself has not run: it takes effect only from `main`. No live run was started and no label touched.
- The security suite, `copy-lint`, `db:docs`, `machines:docs` and journeys: nothing they cover changed.

**Decisions I took**
- `fetch` serves every file the workflow judges, so a checks file or a `package.json` over 1 MiB is read from its blob too, where it counted as unread before.
- One name for a refused read in the look stays "the keys of … could not be read", for a lockfile too.
- An error at a line stops nothing but the lockfile's own judging: the pull request waits.

**To know**
- A package whose deprecation text holds a line break would be written by YAML's rules as a block of text, which the reader does not know: then each change of the lockfile waits until the definitions learn it. None of the 48 versions has one.
- A lockfile the reader cannot read loses its label each time `main` is taken in, since that is a push after the label.

**For the owner, through the lead** (the brief's two questions, not answered here)
1. The decision of 13-10-2026 names what waits for `checks-ok`, and this adds one more kind. The label on this slice's pull request can be the yes, with a line in DECISIONS by the lead. Is that enough?
2. Is it acceptable that one more registry package inside another package's entry, at a plain version with its integrity, merges on green with no label (SECURITY §8)? Recommended in the brief: yes, as every added dependency does today.

### 24-12-2026, seat 10 (lane 731), finished by seat 15 (lane 821): the fix round after the two reviews
Built in the cloud VMs of the two seats, Opus 5.6 at high. Skills loaded: none. Seat 10 wrote the fixes and the trials described first; **seat 15 read the whole change again, found three faults and two gaps, closed them ("What seat 15 found"), and ran the faults and the checks on the finished files.** Every finding of both reviews is applied but seat 3's 9, a follow-up by the lead's word, and seat 3's 2 is applied only as far as the lead bounds it: **the point to read is under "To decide" below.** `main` is taken in three times, at `e5d2ea37d`, `e3b147768` and, before the final checks, `4ca005c5c`, each without a conflict; it changed neither the workflow, its test nor the lockfile. `CHECKS_PATH`, `PACKAGE_KEYS`, `EVAL_PATHS` and `APPROVED_COMMIT` are byte for byte `main`'s, and the reader reads `main`'s present lockfile whole, which is also the one at the merge: the 31 names of before and today's 10 peer pairs, each entry and value as PyYAML gives them.

**Seat 4's findings**

| # | What was built |
|---|---|
| 1, high | `LOCK_KEYS` lists "`vitest` brings `vite`", as the review proposes. Marked optional counts only as pnpm writes it (`optional: true`); the two fields that name peers are plain only in pnpm's own form, since pnpm took `peerDependencies: {evil: '*'}` on one line too |
| 2 | One rule in `plain`: a name in the scope `@jsr`, in any capitals, is listed as an entry, a snapshot, a dependency and an alias's package |
| 3 | In a document before the last, only `pnpm` and `@pnpm/exe.…` are plain, each only at the version `pnpm` has there |
| 4 | A dependency with no snapshot in its own document is listed; the words in SECURITY |
| 5 | With seat 3's 1 |

**Seat 3's findings**

| # | What was built |
|---|---|
| 1 | A deprecation of several lines is one plain field, in each of the five forms pnpm wrote for it (`\|-`, `\|`, `\|+`, `\|2-` and with gaps), only under `deprecated` of a package. A value may start with any character YAML gives no meaning to, and an `engines` name may hold what pnpm wrote unquoted. The reader names the line; the comment says when a form can be new |
| 2 | A lockfile that cannot be read keeps the label only where the clean merge equals the pushed file **and** that is `main`'s file, byte for byte |
| 3 | 60 seconds of their own for both tests, as `handover.test.ts` has |
| 4 | "it is new", "it is deleted", "it holds a line pnpm does not write (line 12)", with "where it comes from main," before it when only `main`'s side is unreadable; "it cannot be read whole" only for an answer that is not the blob's. slice-integration §8 says what to do at each |
| 5 | "(new)", "(changed)" or "(gone)" with each name, before and after the label |
| 6 | SECURITY §8, together with seat 4's 4 |
| 7 | `sha1sum` over git's own header. The tests' stand-in for `git` now answers `hash-object` as Git 3 would, so every look shows that the name does not hang on it |
| 8 | An empty name is shown as `?`, and only an empty list is no change |
| 9 | **Follow-up, not built:** it is not one line, because the look and `PUSH_JUDGE` are two shells and what the first has read would have to be handed over |

Also changed: the sentence in a summary now says "an entry that is more than a plain registry package", since a peer brought along is a plain package; the five documents say the same. After the label the reason names the commit the lockfile could not be read at.

**Tried with pnpm 12.10.1,** in the closed network namespace with a stand-in registry, a store of its own, `--frozen-lockfile --ignore-scripts`, listing every `.bin`:
- 53 lockfiles about commands. A new command came into a `.bin` in 14 of them, by one way only: a peer that a direct dependency's entry names and its snapshot holds. It came in under both sections, with and without the brackets, marked `optional: false`, for the root, for one package alone, for one of our packages that another links to, and under another package's name. The guard lists every one.
- None came in, and the guard calls it ordinary or lists it without need: a peer marked optional, one that is a direct dependency of the same package at the same version (at another version its other commands do come in: see below), a peer's own peer or dependency, a peer of a transitive dependency, a peer not in the snapshot, a dependency that is no peer, `transitivePeerDependencies`, `bundledDependencies`, a meta entry with no peer, and packages called `eslint…` or `prettier…`, which older pnpm versions hoisted by name. We set neither `publicHoistPattern` nor `shamefullyHoist`; `pnpm-workspace.yaml` and `.npmrc` are checks files.
- `hasBin` taken out leaves the tool with no command, so its script fails: ordinary, as before.
- The 98 lockfiles of the first round again: pnpm took 51, of which 21 wait by a name, 19 stop the reader and 11 are ordinary, the same 11 as before.
- 72 packages with odd metadata of my own (56 deprecations, 16 `engines`) in one lockfile that pnpm wrote: read whole.

**The reader against PyYAML:** the 48 lockfiles of the history, the present one and the one of 72 packages give the same names, order and values. 100,000 lockfiles changed at random (quotes, anchors, tags, merge keys, texts of lines, indents, control characters): about 23,400 read, every one as PyYAML reads it; the rest stopped. The first 60,000 found one fault of mine, a control character (U+0085) let through by a wrongly written range, now closed; they were run again after it. **The 28 pull requests:** 22 ordinary and the same 6 waiting; #261 and #306 now name peer pairs as well, both in a `package.json` change that waited before.

**Hostile and large files:** 18 lines and files up to 1.6 million characters: none slow, none crashed. A read of the present lockfile takes 2.4 seconds here, as before, and one of 5 MiB 15.

**What seat 15 found** in a strict reading of the change to `automerge.yml`, each confirmed first and then closed with its test

| # | What was wrong | What was built |
|---|---|---|
| 1 | **A way past the guard:** a peer was passed over when the package has a direct dependency of the same name, whatever that one is. With the direct one at version 1 and the peer at version 2, pnpm put a command into the `.bin` that only version 2 has, and the look called it ordinary; the same where the direct one stands for another package | The two are compared by package and version (`target`, `$own`), not by name. Two cases that wait, one that merges |
| 2 | **A narrower one:** where an approved alias stands for a package whose name starts with a digit (`7tool`), its value was read as a version, so a peer it brings was not found. pnpm took it, and the look called it ordinary | One rule tells an alias from a version by its `@` (`target`). Three cases |
| 3 | A failure of `jq` while two lockfiles are compared stopped the whole look, so no other pull request was judged. It merged nothing | That pull request is left to the next look and the others go on. One case |
| 4 | The case for seat 3's 2 passed with the fix taken out: a pull request whose lockfile is `main`'s own changes no lockfile, so the judging of the push never ran | The case now holds another checks file that needs the label, asks that the push was judged, and has a third part: what the owner approved and the push dropped takes the label off |
| 5 | "is read from its blob" had no limit of its own, though it does as much work as the one beside it | 60 seconds, as the two others; also for the case of 4, which now does three looks |

Tried and sound: a peer named by a number in another spelling (`0x3e8`, `1e3`, `1000.0`: pnpm keeps the text as it stands), a dependency with no specifier or that the `package.json` does not have (pnpm refuses it), `packageManagerDependencies` in the main document (listed; pnpm passes it over), brackets that name what is no peer. The sizes are far from a limit: `LOCK_KEYS` is about 11 KB and an argument may be 128, and both lockfiles go in as input.

**Random lockfiles about peers:** 4,000, with peers, marks, brackets, aliases, two versions of one package and direct dependencies of either kind, each installed with pnpm 12.10.1 in the closed namespace. pnpm took 3,813. A command of a package that is no direct dependency came into a `.bin` in 3,328 of them, and the guard named the peer in every one; it named one in 56 more where no new command came. The definitions as seat 10 left them missed 24 of the 282 that pnpm took of a first 300.

**The history again, on the finished definitions:** the 32 pull requests merged since 16-10-2026 with a change of the lockfile give the same answers, word for word, as before findings 1 and 2: of the brief's 28, 22 ordinary and the same 6 waiting. So the two fixes would have held nothing back.

**Each finding, where it stands and what holds it**

| Finding | `automerge.yml` | The cases that fail with it taken out (how many of 162) |
|---|---|---|
| Seat 4's 1 | 305 to 331 | no pair listed 15; only those under `dependencies` 2; the brackets forgotten 11; any mark counts as optional 1; the optional listed too 3; the direct ones listed too 3; a direct one of another package of ours counts 2; peers on one line 1 |
| Seat 4's 2 | 283 | `@jsr` plain 2; in small letters only 1 |
| Seat 4's 3 | 290 to 294 | its program at any version 2; any package beside pnpm 1 |
| Seat 4's 4 | 343 to 347 | a version with no entry 3; an alias with none 1 |
| Seat 4's 5, seat 3's 1 | 216 to 222, 243 to 265, 583 | no text of lines 8; under any field 2; its first line anywhere 2; its lines less far in 1; values that start with a letter or digit only 8; an `engines` name with no dash 1; the wrong line named 4 |
| Seat 3's 2 | 696 to 701 | the label goes at such a merge 1; it stays at any clean merge 2; the merge itself not looked at 1 |
| Seat 3's 3 | the tests, 3017, 3048, 3060 and 3233 | a limit, which no case can show |
| Seat 3's 4 | 926 to 934 | deleted 2; new 3; from `main` 1 |
| Seat 3's 5 | 384, 547 | nothing said 81; new for gone 9, and after the label 2 |
| Seat 3's 6, seat 4's 1 and 4 | SECURITY §8 | words |
| Seat 3's 7 | 569 | `git hash-object` again 154 |
| Seat 3's 8 | 376 | 1 |
| Seat 3's 9 | not built | a follow-up, below |
| Seat 15's 1, 2, 3 | 309, 330; 309; 935 to 938 | the name alone 2, own compared with its brackets 2; a digit read as a version 1, a scoped name not known 1; 1 |

**Each look seen to fail.** 71 faults, one at a time in a scratch copy of the workflow file, on the 162 cases that concern the lockfile; with no fault none failed, and with each fault at least one did. 37 are in the table above; the other 34 are the first round's, again on the finished definitions:

| Fault | Failed |
|---|---|
| The lockfile judged by nothing in the look; after the label | 126; 16 |
| A link, a file, an address counted as ordinary; an alias | 30; 14 |
| A package with no plain integrity; any kind of integrity; more beside the integrity | 21; 2; 1 |
| A snapshot with no package; an unknown field of a snapshot, of a package, of a workspace package | 1; 1; 2; 4 |
| The other sections | 16 |
| An archive's name as a version; any name for a dependency; anything in the peers' brackets | 2; 2; 3 |
| Any tool beside pnpm; the documents not told apart | 1; 6 |
| The reader lets an unknown line pass | 19 |
| The reader without its look at: characters; the end of the file; a line's place; an item's place; a name twice; `lockfileVersion`; items | 2; 2; 1; 1; 2; 1; 16 |
| Unreadable at both commits counts as the same; unreadable after the label counts as empty; another order counts as a change | 2; 4; 1 |
| No blob read; bytes not held against the `sha`; a failed read of a blob taken for a doubt | 3; 3; 1 |
| Names not cleaned; not cut; more than five | 3; 1; 1 |

Two of the 71 needed a second try: the fault for seat 3's 2 (finding 4 above), and one of my own that did not do what it said. After the last change of that one case, only its three faults and the run with none were repeated.

**Tests:** 521 in `merge-workflows.test.ts` (461 after the first round, 359 on `main`). The cases take 116 to 131 seconds here one after another. The slowest is the repository's own lockfile with 3.0 to 3.4 seconds, then the case of three looks with 2.1; both have limits of their own.

**Checks**, on `main` at `4ca005c5c` and this branch

| Check | Result |
|---|---|
| `vitest run src/merge-workflows.test.ts` | 521 passed, on the last change of the file |
| `pnpm --filter web exec vitest run` | 303 files; 2,951 passed, 1 skipped (none of this slice's) |
| `pnpm typecheck` | 12 of 12 tasks, 11 from the cache; `web` once more after the last change |
| `node tools/lint/run.mjs --format json` (the whole repository) | exit 0; 7 of 7 parts complete, 3,963 files, 0 errors, 0 warnings, the error log empty |
| ESLint on the test file | clean, on the last change of the file |
| `pnpm format:check` | clean |
| `check-doc-links.py` | one path, in `docs/runs/phase7/fu-label-files.md`, which came with `main` and is not this slice's |

The runs over all of `web` and the whole repository are from before the last change, a time limit on one case of the test file; that file was then tested, typechecked and linted again.

**Not run:** the workflow on GitHub; jq 1.8.1, the runner's (1.7 here; a group that matched nothing now counts alike as null and as empty text, the one place where a version could matter that I know of), which the pull request's first CI run shows; the real registries, `npm.jsr.io` and pnpm's own binary at an older version (seat 4's trials, not repeated: only the guard's half is tested); installs that run scripts; Windows; actionlint and shellcheck, which the repository does not have. Seat 10's 98 lockfiles, 100,000 random ones and hostile files were not repeated after seat 15's fixes, which change what is done with the names and not how a line is read. The security suite and the journeys are not touched by this slice, nor are `copy-lint`, `db:docs` and `machines:docs`: nothing they cover changed. No live run was started and no label touched.

**Follow-up (seat 3's 9):** a 404 for a file that the look has just read counts as "no such file", for checks files on `main` too. It takes two wrong answers of GitHub in one look, after a right one, to let a link pass. The fix hands what the look has read over to `PUSH_JUDGE`, which is a shell of its own.

**To decide, by the lead: how far seat 3's finding 2 goes.** Seat 3's own scenario is a pull request that brings an unreadable lockfile, labelled, and then takes in a `main` that changed only a document. The lockfile is then what the owner read, but not "as main has it", so under the lead's bound the label still goes. Taken word for word, the bound covers only a lockfile that ended up as `main`'s own. I built the bound as given, because it is the stricter. The wider reading is one condition more in `PUSH_JUDGE`: the pushed file equals the approved one and `main` left its own as it was. Tried by seat 15 on a scratch copy: exactly one of the 162 cases then answers otherwise, that scenario, and the label stays; a file merged from both sides, a line pushed and a link pushed still take it off. **Recommended: take the wider reading.** Every byte of the lockfile is then one the owner has read, and without it such a pull request loses its label each time `main` moves. It is not needed for the merge of this slice: without it the way out is what slice-integration §8 now says, to teach the definitions first.

**For the owner, through the lead** (not answered here)
1. As before: is the label on this pull request the yes to one more kind of change that waits for `checks-ok`, with a line in DECISIONS by the lead?
2. Asked again, since the first round's reason for it was untrue ("it is only installed"). With this fix the lockfile alone can no longer put a new command on the path of our scripts; on the path of the install scripts it still could, which seat 6 found and the next entry closes, **and the next entry asks this question again.** Two things still merge on green with no label:
   - one more registry package inside another package's entry, at a plain version with its integrity. It runs only if something asks for it by name;
   - **a new direct dependency in a `package.json` at a plain range.** Its commands do go on the path of that package's scripts, before the machine's own programs, `node` among them, so it could answer for each check. That is so on `main` today and is `PACKAGE_KEYS`' matter, which this slice leaves alone. Unlike the lockfile, the `package.json` shows it in one line.

   Is each acceptable, or should a new direct dependency wait for the label too? It would then hold back every pull request that adds a package, not Dependabot's bumps.

### 24-12-2026, seat 15 (lane 844): the last hole
Built in the cloud VM of seat 15, Opus 5.6 at high. Seat 6's two findings are closed as it proposed and the lead decided. `CHECKS_PATH`, `PACKAGE_KEYS`, `EVAL_PATHS`, `APPROVED_COMMIT`, the triggers and the permissions are byte for byte `main`'s (`4ca005c5c`), and so are `pnpm-workspace.yaml` and `allowBuilds`.

| # | What was built (`LOCK_KEYS` in `automerge.yml`) |
|---|---|
| 1, high | `hasBin` is no plain field any more. A package with commands is listed by its name alone, "`esbuild` has commands", so a bump stays ordinary and a new one waits, before and after the label. Three things beyond the proposal: any value counts, since pnpm took `'true'`, `"true"`, `True` and `yes` too; pnpm's own document is told apart (`document 1 > pnpm has commands`), or an old `pnpm` beside our packages would pass; and a package whose entry is no plain one is not called "gone" |
| 2, low | A peer pair is listed only where the peer's entry has `hasBin`, whatever its value. Of today's 10 pairs one is left, "`vitest` brings `vite`" |

**The trial with install scripts on,** in a new folder of its own: pnpm 12.10.1 in a network namespace with loopback only, a stand-in registry, an empty store for each run, `allowBuilds` with the four names we allow, and packages made for it under those names whose scripts call `node`, `sh`, `npm` and `pnpm`. Every script and command only writes a line to a file. 65 lockfiles:

| Where the newcomer stands, with a command called `node`, `sh`, `npm` or `pnpm` | What pnpm did | The look |
|---|---|---|
| under each of the four allowed packages | the newcomer ran in place of the machine's program; for `node` and `sh` the packages' own scripts never ran | waits |
| under another package's entry, direct or deeper, and under `optionalDependencies` | the same | waits |
| as a peer of a direct dependency | the same, and its command came into the workspace `.bin` | waits, by both names |
| under a workspace package, in the lockfile alone | pnpm refuses it | waits |
| under a workspace package, named in its `package.json` too | the newcomer ran | waits |
| the same, `hasBin` left out | nothing ran while installing; the command stood in that package's `.bin` | **merges** (question 2) |
| anywhere else, `hasBin` left out, empty or `false` | no command anywhere | left out: merges; empty or `false`: waits |
| a package itself called `node`; `hasBin` in the four other spellings | the newcomer ran | waits |

In every one of the 65 in which a newcomer ran, the look waits. **3,000 random lockfiles** with `hasBin` there, spelled another way or left out: pnpm took 2,832; a command came onto the path of the install scripts in 2,772 and into a workspace `.bin` in 2,284, and the guard named each package and each pair.

**What it costs.** The 32 merged pull requests with a change of the lockfile since 16-10-2026: 24 stay ordinary, 26 before. The two that would now wait too are #315 (maplibre) and #424 (Amplify's adapter), each a new package with commands; none of Dependabot's would. Of the brief's 28, 20 are ordinary and 8 wait. A bump that drops the last version of a package with commands waits as well ("gone"), as any removal does; none of the 32 waits for that alone.

**Each look seen to fail,** one fault at a time in a scratch copy, on the 178 cases that concern the lockfile; none failed with no fault:

| Fault | Failed |
|---|---|
| `hasBin` plain again; only where it says `true`; with the package's version | 26; 6; 25 |
| Scoped names passed over; pnpm's own document not told apart; "gone" for an entry that is no plain one | 5; 2; 11 |
| A pair for a peer with no commands too; only for one that says `true` | 2; 1 |
| No pair at all; the optional listed; the direct ones listed; a direct one by its name alone | 16; 2; 3; 2 |

The fault for a peer that says `true` in another way failed nothing at first; its case was missing and is added. The 71 faults of the entry above were not repeated.

**Documents:** SECURITY §8 says what is now true of a package with commands, of one that leaves `hasBin` out and of another version of a package. The sentence in the entry above that seat 6 found untrue is corrected.

**Checks**

| Check | Result |
|---|---|
| `vitest run src/merge-workflows.test.ts` | 537 passed (521 before) |
| `pnpm typecheck` | 12 of 12 tasks, 11 from the cache |
| ESLint on the test file | 0 errors, 0 warnings, the error log empty |
| `pnpm format:check` | clean |

**Not run:** the workflow on GitHub; jq 1.8.1, the runner's; the real registries and our real packages with a newcomer; an install with the store of an earlier one (seat 6 did); Windows; the other tests of `web` and the whole-repository lint, since only the test file and the workflow changed; the security suite and the journeys, which this slice does not touch.

**Follow-up:** a push after the label whose lockfile is byte for byte the approved one still takes the label off when the lockfile cannot be read ("To decide" above: the wider reading, one condition in `PUSH_JUDGE`).

**For the owner, through the lead: question 2 again, as it now stands.** With no label these still merge on green:
- one more registry package **without a program of its own** inside another package's entry. It runs only if something asks for it by name;
- a new direct dependency in a `package.json` whose lockfile entry does not say that it has a program. If it has one all the same, that program goes on the path of that package's scripts. The `package.json` shows the name in one line. One that does say so now waits.

Is each acceptable? Recommended: yes.

## Review

### 23-12-2026, seat 4 (lane 753): the first of two reviews
Opus 5.6 at high, on `f5aab2da7` (the commits after it change this file only). **The high finding blocks the merge.** Seat 14's unfinished notes were taken over and replaced: each of its claims was tried again here and holds, but "the guard holds" does not (1 and 2). I did not read the other review.

| # | Severity | Where | What is wrong | Seen |
|---|---|---|---|---|
| 1 | High | `LOCK_KEYS` (`automerge.yml`), the fields that count as plain; SECURITY §8 | A change of the lockfile alone puts a new registry package's command first on the path of the scripts, with no label | Confirmed, pnpm and both looks |
| 2 | Medium | `LOCK_KEYS`, `$name` | A package of the scope `@jsr` counts as the registry's, but pnpm takes it from another registry | Confirmed, pnpm and both looks |
| 3 | Medium | `LOCK_KEYS`, a document before the last | pnpm's own binary may stand at another version than pnpm's | The guard's half confirmed; that pnpm runs it is plausible |
| 4 | Low | `LOCK_KEYS`, `dependency`; SECURITY §8 | A dependency may stand outside its range, be left out, or name a version that has no entry | Confirmed |
| 5 | Low | `LOCK_KEYS`, `key_line` | Three forms that pnpm writes itself are not known, so an ordinary bump waits | Confirmed |

**1. A peer brought along by the lockfile.** With `autoInstallPeers` on (as here), pnpm 12.10.1 puts the commands of the peers of a direct dependency into `node_modules/.bin` of the workspace package that holds it, by the lockfile's own word. The peer is one that its entry names under `peerDependencies`, that its snapshot holds, that is not marked optional and is no direct dependency itself.
- Scenario: a pull request changes only `pnpm-lock.yaml`. It adds a package with its sha512 integrity and names it as a peer of a tool that is there. Every line is ordinary, so CI runs with it. When that package's command bears the name of a program the scripts call but no direct dependency supplies (the runtime every tool starts with is one), it runs in its place, answers 0 for each check, and the pull request merges itself.
- Seen: `pnpm install --frozen-lockfile` took it, with and without `--ignore-scripts`, and the made-up command then ran in place of the runtime, in the root's scripts and in a package's; in a package's alone when only that package holds the dependency. The look answers `merge`: with no label, on a copy of the repository's own lockfile, and for a push after the label. A command that a direct dependency supplies is not displaced.
- So SECURITY §8 is untrue where it says that such a package "is only installed" and "runs if something asks for it by name", and the owner's question 2 rests on that.
- Fix: put each such pair on the list by its names alone, as an alias is ("`vitest` brings `vite`"), so that a bump stays ordinary: for each direct dependency of a workspace package, each peer of its entry that its snapshot holds under `dependencies` or `optionalDependencies`, unless it is a direct dependency of the same workspace package or `peerDependenciesMeta` marks it optional. Tried on a scratch copy: each form of the attack waits; today's lockfile has 10 such pairs, the same in all 11 versions this clone holds (03-12 to 22-12-2026), so no pull request of that time would have waited for it; a read takes about as long as before. Add cases to the tests: the peer in each of the two sections, with and without the version's brackets, after the label, and a bump of `vite` that merges. Correct the point in SECURITY §8.

**2. Another registry by its scope.** pnpm has a route of its own for the scope `@jsr`: with no setting it asks `npm.jsr.io`. The slice's title says that a package from outside the registry waits.
- Scenario: a lockfile with one such package inside another's snapshot, at a plain version with its integrity. Seen: pnpm fetched its metadata and archive from a stand-in under that host's name, and the look merged it with no label and after one. It is installed and, by itself, not run; with 1 it could be. Written as a plain range in a `package.json` it is ordinary there too (`PACKAGE_KEYS`, not this slice's).
- Of the scopes tried (`@npm`, `@gh`, `@npmjs`, `@pnpm`, `@node`, `@jsr`) only that one goes elsewhere; pnpm's own list of built-in routes names no other scope.
- Fix: a name in the scope `@jsr`, in any capitals, is not plain, for an entry, a snapshot and a dependency; one line in `plain`, and a case for each. Tried for the dependency and the entry: both wait.

**3. pnpm's own binary.** The first document is held to a plain version of `pnpm`, and pnpm refuses one that is not `packageManager`'s. The version of the binary under it (`@pnpm/exe.…`) is held to nothing: a copy of our lockfile with an older one there is ordinary.
- pnpm 12.6.0 and 12.10.1, when they have to change to the pinned pnpm, asked npm for the signature of the binary at the version the lockfile gives, not at the pin's. An older genuine release would have one. There is no signature in the stand-in, so both refused, and I did not see an older one run; nor do I know whether CI's `pnpm/action-setup` reads this document.
- Why it matters: what this slice leaves to pnpm (its refused rows) is what 12.10.1 refuses.
- Fix: in a document before the last, list every dependency whose version is not that of the `pnpm` beside it, and every package that is neither `pnpm` nor `@pnpm/exe.…` (one more there is ordinary today).

**4. Versions the range does not cover.** In a snapshot, a helper asked for as `^1.0.0` was taken at 0.1.0 and at 3.0.0, and its line could be taken out. A direct dependency at its own version with build text added (`1.0.0+x`), with no entry, was taken too: pnpm answers 0 and leaves a link that points nowhere, so the tool is missing and its script fails. All are ordinary to the guard.
- Fix: list a dependency whose version has no snapshot in its own document (none of the three versions I counted, first, middle and last, has one), and write in SECURITY §8 "another version of a package, outside its range too, or one left out" in place of "an older version of a package inside its range".

**5. Ordinary text the reader does not know.** I let pnpm write 81 lockfiles for a package with odd but allowed metadata. Five cannot be read, of three kinds: an `engines` name with a hyphen, a deprecation that starts with a letter outside ASCII, and one with a line break (the Report names the last). Such a bump waits with "it cannot be read whole", and once it is on `main` so does every later change of the lockfile.
- Fix: let a flow value's name hold a hyphen and a digit, and let a plain value start with any letter; the line break can stay as the Report has it. The first two are one line each; run the reader against a YAML reader again after it.

**For the owner, beside the slice.** The same place in front of the scripts is open to a new direct dependency written in a `package.json` at a plain range: seen to merge with no label, as every added dependency does today. That change can at least be read in the `package.json`. Whether a new direct dependency should wait for the label too is the owner's to say; question 2 of the Report should be asked again with this and 1 in it.

**How it was tried.** The step and its definitions were read out of `automerge.yml` and run unchanged against a stand-in `gh` over a throwaway git repository. pnpm 12.10.1 ran in a network namespace with loopback only, a stand-in registry, and a store, cache and home of its own; a second stand-in answered as `npm.jsr.io`. Nothing was tried against GitHub or a real registry.

| Tried | Answer |
|---|---|
| The reader against PyYAML: 60,000 lockfiles changed at random (quotes, escapes, tags, anchors, merge keys, blocks, flow text, odd spaces and characters, indentation, document marks) | 7,853 read, each with PyYAML's names, order and values; 10 more read that PyYAML refuses (a question mark inside a flow list of a plain field); the rest stopped |
| The guard against pnpm: 28,930 random changes of names, versions and fields | 2,063 ordinary, of which pnpm took 486. In each of them it asked only the one registry, no committed folder came in, and the real tool ran or, in 18, was missing from a `.bin` |
| About 110 lockfiles by hand | Links, the escaped and quoted forms, conflict marks, two documents, a missing line end, `time`, `catalogs`, a checksum: each that pnpm takes waits. Another package's integrity is refused by pnpm, also with that package in the store |
| Files beside the lockfile | `pnpm-lock.<branch>.yaml`, a lockfile in a package's folder, `pyproject.toml` and `Cargo.toml`: pnpm reads none of them with our settings |
| The look, about 45 scenes | Moved, renamed, in capitals, in an oddly named folder, a line break in the name, deleted, a link: each waits. Over 1 MiB: read from the blob, judged alike before and after the label; a blob cut short waits, a failed read is left to the next look with the label on |
| After the label | Another link, a deleted, unreadable or new lockfile, a dropped override: the label goes. An ordinary bump, `main`'s override added or taken out: it stays |
| Hostile lines (13, up to 800,000 characters) | None slow; none crashed |
| Time | The repository's file about 2.5 seconds a read here, a labelled look with it 18; 5 MiB 15 and 21 MiB 54 seconds a read. A file near GitHub's 100 MiB would use up the job's 10 minutes at each look; only someone who can push a branch can bring one |
| The other side | The lockfile changes of the 11 versions: all ordinary but one override; two of them as Dependabot's pull requests merge |
| `merge-workflows.test.ts` | 461 passed, 102 seconds. Its cases run the real definitions; none is skipped where jq is there, none waits on a clock |
| `CHECKS_PATH`, `PACKAGE_KEYS`, `EVAL_PATHS`, `APPROVED_COMMIT` | The same as `main`'s; the branch merges with `main` (`809114a64`) without a conflict |

**Sound:** what judges comes from the workflow file and nothing of the pull request is run; both lockfiles go in as input; names in a summary are short, on one line and cleaned; the five documents name the same kinds, but for the points of SECURITY §8 above.

**Not tried:** GitHub itself, the real registries and pnpm's signature check with a real release; `pnpm/action-setup`; installs that run scripts (so what `allowBuilds` holds back); Windows and another pnpm; GitHub's jq, whose version is not known here (1.7 here); the history before 03-12-2026, which this clone does not hold, so the count of 28 pull requests is the builder's; the builder's 34 faults, taken from the Report. The slice has no screen, so no journey applies.

### 23-12-2026, seat 3 (lane 715), the second review: what it holds back, and whether what it says is true
Judged at `f5aab2da7` against `main` at `1bc9bb991^2`. `origin/main` (`454de48a4`) has changed neither the workflow, its test nor the lockfile since.

**Verdict: no critical and no high finding, so nothing blocks the merge.** Findings 1 to 3 are medium and small. Fix them before the owner reads, since every later change of this file needs `checks-ok` again.

| # | Severity | Where | What is wrong, and when it shows | Fix |
|---|---|---|---|---|
| 1 | Medium, confirmed | `automerge.yml`, `key_line`, `scalar` and `flow` in `LOCK_KEYS`; `merge-workflows.test.ts`, "the repository's own lockfile" | **An ordinary bump can bring a line pnpm 12.10.1 writes and the reader refuses:** a deprecation message with a line break. It needs no new pnpm, as the comment above `LOCK_KEYS` says it does. It is no rare form: npm's own data in this machine's pnpm cache has it on 40 versions of `@smithy/core` (3.24.0 to 3.38.0) and 6 of `@aws-sdk/core`, both in our lockfile. `main` held `@smithy/core` 3.35.0 to 3.36.2 earlier this autumn, and `pnpm update` writes a later deprecation into an entry that is already there (tried). Then the whole lockfile "cannot be read whole". The label does not help, since the repository's own lockfile test fails in that pull request's CI too: a Dependabot group with a security bump in it stays shut until this file is changed. The error names no line: `(at <stdin>:21160)` is only the last one. Refused as well, each written by pnpm in a trial: a message that starts with an emoji, `_`, `$`, `+` or `;`, and an `engines` name with a dash. None of the 1,618 cached packages has one of those | Take a `deprecated: \|` block as one plain field (its lines stand six spaces in or are empty); let a value start with any character YAML gives no meaning to; let an `engines` name hold a dash; name the line in the error. Tried on a scratch copy: each of these forms is read, the real message in our own lockfile too, and that lockfile gives the same list as before |
| 2 | Medium, confirmed | `automerge.yml`, `PUSH_JUDGE`, the `lock` branch | **A clean merge of `main` takes the label off when the lockfile cannot be read,** even when `main` changed only a document. The natural way out of finding 1, one pull request with the bump and the definitions that know it, passes CI and is then judged by `main`'s old definitions. Seen in whole looks: labelled, `main` taken in, "the entries of pnpm-lock.yaml could not be read; checks-ok taken off". The owner has to add it again after each move of `main` (13 on 23-12), 15 minutes after the push each time. The report's "To know" names this and leaves it | Before the entries are read, let the file stand when it is byte for byte the clean three-way merge, as a checks file does (`merge` and `same` are there already). Tried on a scratch copy: the label stays, and a link pushed after it still takes it off |
| 3 | Medium, plausible | `merge-workflows.test.ts`, "is read whole, and holds only…" and "is read from its blob after the label too" | **Two new tests stand close to vitest's limit of 5 seconds,** and nothing sets another. The first took 2.8 s here alone and 2.5 s in a second run, the other 1.2 s and 2.5 s. GitHub's runner took 1.5 to 2.5 times as long over the cases of before (the middle of each of seven runs), and up to 7 times for one. A test that runs over fails even when its work is done (seen with a limit of 1 second). The unit tests are a required check, so one slow run stops any pull request, and the time grows with the lockfile | Give both a limit of their own, for example 30 seconds, as the last argument of `it` |
| 4 | Low, confirmed | `automerge.yml`, `judge()`: `what="it cannot be read whole"`; `slice-integration.md` §8 | **The sentence is untrue for a lockfile that is new, deleted or renamed:** each is whole and readable. It also stands for a form the reader does not know and for an answer GitHub cut short, and these ask for different things: read it, teach the definitions, or start another look. No document says what to do at any of them | Say "it is new", "it is deleted" or "it holds a line pnpm does not write", and keep the present words for an answer that is not the blob's. One sentence in §8: teach the definitions in a pull request of its own first |
| 5 | Low, confirmed | `automerge.yml`, `lock_changes` and `shown` | **The summary does not say whether an entry came, changed or went.** A bump that drops the last use of an alias waits with "an entry that is no plain registry package: string-width-cjs is string-width", word for word what a new alias gives. The owner has to find it in a lockfile of 21,000 lines | Put "new", "changed" or "gone" with each name |
| 6 | Low, confirmed | `docs/07-security.md` §8, the last point; the comment above `LOCK_KEYS` | "An older version of a package inside its range" is too narrow. **Inside another package's entry pnpm takes any version:** `kid` 2.0.0 under a parent that asks `^1.0.0` passed `--frozen-lockfile` (with `--lockfile-only`), while a version outside our own `package.json`'s range was refused. The comment's "When a new pnpm writes a new form" leaves out finding 1 | "Another version of a package: inside its range for our own dependencies, any version inside another package's entry" |
| 7 | Low, confirmed by a stand-in | `automerge.yml`, `fetch()` in `READ_FILE`: `git hash-object --stdin` | It runs outside a repository, where git takes its own default. That becomes SHA-256 in Git 3 (`hash-object.c:108` and `hash.h:196` of 2.56.1, the runner's version). Then no `package.json` and no lockfile matches its name: every bump waits and every label on one lapses. Git 3 has no date, and this file's own tests would fail with it | `{ printf 'blob %s\0' "$(stat -c %s "$3")"; cat "$3"; } \| sha1sum` |
| 8 | Low, confirmed | `automerge.yml`, `shown`; `[ -z "$what" ]` in `judge()`; `[ -n "$changed" ]` in `PUSH_JUDGE` | A changed name that is all in brackets is shown as nothing, and nothing counts as no change: a new top section `'(hidden)': x` merges with no label. I found no name pnpm acts on that can be hidden so, since each has its section or its workspace package before it | Show an empty name as `?`, or decide by the list and not by its text |
| 9 | Low, plausible; `main` has it too | `automerge.yml`, `fetch()`: a 404 counts as no file | Should GitHub answer 404 for a file that is there, at both the approved and the pushed commit, while the push is judged, a link pushed after the label merges ("absent on both sides"). It needs two wrong answers after a right one in the same look. Checks files go the same way on `main` | A follow-up: when the look has just read the file at the tested commit, a 404 for it there is a failed read |

**The lead's list, answered**
- **The last 28 merged pull requests with a lockfile change (#202 to #441), whole looks on both versions:** the same answer before and now for all 28. 16 merge with no label, all but one of Dependabot's nine among them (#224 changes a vitest config). 12 wait, each for another file as before; of them #261, #303, #306, #341, #350 and #405 now name lockfile entries as well, and rightly so. The 37 Dependabot lockfile pull requests that did not merge, five still open: the same answer too. None is unreadable. The brief's table holds.
- **A Dependabot group with a clean bump** merges with no label, also after `main` moved and was taken in.
- **The label stays** when `main` brings a bump, another override, the same override, a dropped alias or no lockfile change, when the lockfile is written again in the merge with a newer bump, and when a bump is pushed. It goes for a link pushed, and where both sides changed one override.
- **What a person reads:** one name and five are clear, more end in "and 35 more", a long name is cut at 80 characters, all on one line. Findings 4 and 5 are what is missing.
- **Failed reads,** 192 looks: each read of the lockfile and of its blob failing once and always, at the first look and after the label. An error (502, 403 and 429 for the rate, no network, an answer that breaks off) leaves the pull request to the next look, the label on, the run failed. A wrong `sha`, half a text, an answer that is no record, or no text from the blob waits at the first look and is judged again at the next; after the label it takes the label off, as TESTING §6 says. `encoding: "none"` is read from the blob. A 404 waits, or takes the label off. None let a link pass but finding 9. Nothing is left for ever but by a read that fails for ever.
- **jq:** the merge job and the unit tests run on `ubuntu-26.04`, by their own logs of 23-12, and that image has **jq 1.8.1** and Git 2.56.1; here it is jq 1.7. Against the release notes of 1.7.1, 1.8.0 and 1.8.1: how `as` binds beside an operator changed (every such place here is in brackets); a group that matched nothing in `capture` (the definitions take an empty text and none alike); the state of `reduce` and `foreach` (changed in 1.8.0, back in 1.8.1); `ltrimstr` on what is no text, `limit`, `last(empty)`, `indices` and `tonumber` (not used in the new definitions); a comment that ends in a backslash (none does). I found nothing that would answer differently. **The new definitions have not run on 1.8.1:** the first CI run of the pull request shows it.
- **Time:** here, one after the other, the two test files take 128 seconds on this branch and 86 on `main`'s version; `merge-workflows.test.ts` 127 for 461 cases and 85 for 359, so half as much again. On GitHub the 359 cases took 132 to 226 seconds in six runs of 23-12, and the unit-test job 3 to 6 minutes in 44. With this slice that makes about 8 minutes at most of the limit of 15. The whole job is safe; single tests are finding 3. A look at our real lockfile takes 7.5 seconds a pull request here, or 24 with a label and a push since, out of the job's 10 minutes.
- **`CHECKS_PATH`, `PACKAGE_KEYS`, `EVAL_PATHS` and `APPROVED_COMMIT`** are byte for byte `main`'s, at `1bc9bb991^2` and at `origin/main`.
- **The documents** (`AGENTS.md`, `CLAUDE.md`, TESTING, slice-integration, SECURITY) name the new kind in the same words and agree with the code, but for findings 4 and 6.

**How it was tested.** A program took the step and its definitions out of the workflow file and ran them unchanged, with a stand-in `gh` that answers from a real git repository and only writes down each write. **The stand-in can fail:** on `main`'s version the same cases merge an override with no label, a link pushed after the label and a deleted lockfile, where this one waits or takes the label off. pnpm 12.10.1 wrote its lockfiles for 63 made-up packages, one each, with `--lockfile-only`, from a stand-in registry in a network namespace with loopback only; nothing was installed.

**Not run:** the workflow on GitHub; jq 1.8.1; an install of the files in findings 1 and 6 (only their lockfiles); the attack on the definitions, which is the first review's; lint, typecheck, the other suites and the journeys (I cannot sign in here, and no spec of theirs covers this file). Whether Dependabot itself writes the message of finding 1 was not tried; `pnpm update` does.

### 24-12-2026, seat 6 (lane 794): the check of the fixes of both reviews
Opus 5.6 at high, on `9df9500eb` (`main` at `4ca005c5c`, held whole).

**Not yet to the owner's label: one way past the guard is left, and closing it takes one more line in the definitions, with its tests.** A change of the lockfile alone can still bring in a new package whose program then runs, without a label, while the checks install their packages, and what runs there can make every check pass. The fixes of the two reviews themselves hold, and nothing here is worse than `main`, which does not judge the lockfile at all.

**What the label would say yes to, once this is closed:** from then on a pull request waits for the owner when its lockfile brings something other than plain packages of the public registry, or a new program that our checks could run by mistake. **What still merges with no label:** ordinary updates, Dependabot's groups among them, a new package without a program of its own inside another package's entry, and a new package that a `package.json` names openly.

| # | Severity | Where | What is wrong | Seen |
|---|---|---|---|---|
| 1 | **High** | `automerge.yml:355` (`hasBin` counts as plain); `docs/07-security.md:624` | A new package anywhere in the lockfile can run in place of the install scripts we allow | Confirmed: pnpm with scripts on, and both looks |
| 2 | Low | `automerge.yml:326` to `331` | A peer with no command is listed too, so a harmless addition waits | Confirmed |

**1. The commands of any package stand on the path of the install scripts.** pnpm puts the commands of every package in the lockfile into `node_modules/.pnpm/node_modules/.bin`, and those of a package's dependencies into its own `.bin`. Both come before the machine's programs when it runs an install script that `allowBuilds` lets run. CI runs `pnpm install --frozen-lockfile` with scripts; the trials of the fix round ran with `--ignore-scripts`, so they could not see it.
- **The lockfile:** only `pnpm-lock.yaml` changes, by an entry `newcomer@1.0.0` (its sha512 integrity, `hasBin: true`), its snapshot, and one line `newcomer: 1.0.0` under the dependencies of any package. The made-up `newcomer` has a command called `node`.
- **What pnpm did:** exit 0. The allowed package's `node install.js` ran the newcomer's `node` instead, and the package's own script never ran. The same with a command called `sh`, under `optionalDependencies`, and with a package that is itself called `node`. Our four allowed packages (`esbuild`, `@swc/core`, `unrs-resolver`, `@parcel/watcher`) all start their script with `node`.
- **Both looks:** `merge` with no label and `merge` for a push after it, also on a copy of the repository's own lockfile with the line under `unrs-resolver`, `prettier` or `semver`.
- **When:** with an empty store always, which a changed lockfile should give in CI, since the action's cache goes by the lockfile's hash (known, not tried). With the store of an earlier install only where the newcomer stands under the allowed package itself, or that package changes too.
- **So two sentences are untrue:** SECURITY §8, that such a package "runs if something asks for it by name, and its install script is held by `allowBuilds`"; and the report's, that "the lockfile alone can no longer put a new command on the path of our scripts".
- **Fix:** take `"hasBin"` out of the plain fields and list it by the package's name alone: `elif $kind == "hasBin" then ["\($of | capture("\\A(?<package>\($name))@").package) has commands", true]`. A bump stays ordinary, since the name is there already. Tried on a scratch copy: every form above waits and takes the label off, and of 400 random lockfiles none came through. pnpm puts nothing there for a package without `hasBin`. The cost over 54 real changes of the lockfile: two more wait, a major bump of `expo` and one commit that added seven packages; no Dependabot group does. 29 of the 521 cases then need new words or another answer, because their made-up package has a command. Correct SECURITY §8 with it.
- **Another way, for the lead to weigh:** set the four `allowBuilds` entries to `false`. In the trial nothing of a newcomer ran then. Whether our tools work without those scripts I did not try, and `pnpm-workspace.yaml` is not this slice's.

**2. Peers without a command.** "`livekit-client` brings `@types/dom-mediacapture-record`" makes a real commit of 17-11-2026 (`8764f6c15`) wait, though that package has no command and pnpm adds nothing to a `.bin` for it. Fix, if 1 is touched anyway: list a pair only where the peer's entry has `hasBin`, in any spelling. Otherwise leave it: it only costs a label.

**The findings of both reviews, again with the real pnpm and both looks**

| Finding | Answer |
|---|---|
| Seat 4's 1, a brought peer | **Fixed.** 3,400 random lockfiles, half with install scripts on: pnpm took 3,284, a command of a package that is no direct dependency came into a workspace `.bin` in 801, and the guard named each. By hand: both sections, brackets, `optional: false`, an alias, another version of a direct one, a peer of a peer, peers on one line |
| Seat 4's 2, `@jsr` | **Fixed:** entry, capitals and alias wait. pnpm asked `npm.jsr.io` for it (it had no way out), and no other host for `@gh`, `@github`, `@npm` and `@pnpm` |
| Seat 4's 3, pnpm's own document | **Fixed:** a program at another version, a package beside, a dependency of `pnpm` and a config dependency wait |
| Seat 3's 1, texts of several lines | **Fixed:** 51 packages with odd deprecations and `engines`, each written by pnpm, alone and together: all ordinary |
| Seat 3's 2, the label after a clean merge | **Fixed as far as the lead bounds it:** it stays where `main` brings the same file, and goes when a link comes with the merge |
| Seat 3's 3, the time limits | **Fixed:** the slowest case took 3.3 seconds of its 60 |

**The same family, what else decides which command runs.** Nothing more found: `os`, `cpu`, `libc`, `engines` and `optional` only leave a package out; `bundledDependencies`, `transitivePeerDependencies` and packages called `eslint…` or `@types/…` bring no command into a workspace `.bin`; another package's integrity is refused, also with that package in the store; a direct dependency that the `package.json` lacks, or one given twice, is refused. `pnpm run` and `pnpm exec` do not have the hidden `.bin` on their path, only install scripts do. A package that something asks for by its name still runs, as SECURITY says.

**Ordinary bumps.** Written by pnpm and merged with no label, before and after one: a patch, a minor, `pnpm update`, a group over three packages, a peer's suffix, a bump of a brought peer, platform packages, a dedupe, a new transitive package, an alias, an unchanged link, an unchanged override, a dependency taken out. The repository has no patched entries. Of the 54 real lockfile commits whose parent this clone holds, 21 are Dependabot's: 20 merge, as on `main` (the single bumps judged as the owner's pull requests), and the other is the major bump of `expo-router`, which waits for a person anyway.

**What it cannot read.** 39 forms: only a name in single quotes, which means the same, merges. Windows line ends, a byte-order mark, UTF-16, a file cut anywhere, anchors, tags, merge keys, a second document, a name given twice, double quotes, escapes, comments and conflict marks all wait and take the label off. An answer of GitHub cut short, empty or of another kind waits; a failed read or a file GitHub will not hand over is left to the next look, with the label on. Over 1 MiB it is read from the blob and judged alike.

**jq 1.7 here, 1.8.1 on the runner.** I could not run 1.8.1. What could differ: an unmatched group in `capture` (the definitions treat both answers alike), the newer regular-expression library (the recursive bracket pattern), text with a NUL or broken UTF-8, and the state of `foreach`. The unit tests run these definitions, so the pull request's first CI run shows it: read that run before the label.

**My views, not answers**
- **To decide, by the lead:** take the wider reading. I saw the label go although the pushed lockfile was byte for byte the approved one and `main` had changed only a document. It can be a follow-up.
- **The owner's question 1:** the label with a line in DECISIONS seems enough, since the owner gives it after reading this.
- **The owner's question 2:** the first half is not acceptable as it stands (finding 1), and is once that is closed. The second half can stay as it is, since the `package.json` shows the new name; with the fix most such additions with a command would wait anyway, though a lockfile that leaves `hasBin` out gets by for a direct dependency.

**How it was tried.** The step and its definitions were read out of the workflow file and run unchanged, with a stand-in `gh` over real git repositories that only writes down each write. The stand-in can fail: on `main`'s version a link and a deleted lockfile merge, before and after the label. pnpm 12.10.1 ran in a network namespace with loopback only, against a stand-in registry, with made-up packages that only write a line to a file. The slice's tests: 521 passed, in 2 minutes; seven faults planted one at a time, each seen to fail (2, 15, 2, 3, 1, 8 and 125 cases), and put back. `CHECKS_PATH`, `PACKAGE_KEYS`, `EVAL_PATHS` and `APPROVED_COMMIT` equal `main`'s.

**Only read:** the five documents' sentences, the builder's 71 faults. **Not checked:** GitHub itself, the real registries, jq 1.8.1, an install of our real packages with a newcomer or with `allowBuilds` off, `pnpm/action-setup`, Windows, lint and typecheck (no code changed here). The slice has no journeys.

**Verdict: not yet to the owner's label.** After finding 1 is closed with its tests, a short look at that one change is enough, and then it may go.

### 24-12-2026, seat 6 (lane 845): the last check of seat 15's fix
Opus 5.6 at high, on `6ec5397a5` (`main` at `4ca005c5c`, held whole).

**Verdict for the owner: it may go to your `checks-ok` label.** Both of my earlier findings are closed and I could not re-open the hole by any route. From now on a pull request waits for your reading when its lockfile brings in anything other than plain packages of the public registry, or a package that carries a program our checks could run by mistake. Ordinary updates, Dependabot's groups among them, still merge on their own; so does a new package with no program of its own, and a new package named openly in a `package.json`.

**The change read as a reviewer.** Only `LOCK_KEYS` moved in the workflow; `CHECKS_PATH`, `PACKAGE_KEYS`, `EVAL_PATHS`, `APPROVED_COMMIT`, the step, the triggers and the permissions are byte for byte `main`'s, and so is everything else of the file. `hasBin` is taken out of the plain fields and listed by the package's name alone ("`esbuild` has commands"); a peer pair is kept only where the peer's entry has `hasBin`. The test file and SECURITY §8 match. No finding; the fix is as seat 15 describes it.

**Finding 1, re-run on the finished files with install scripts on.** pnpm 12.10.1 in a network namespace with loopback only, a stand-in registry, an empty store each run, `allowBuilds` with our four names, made-up packages whose programs and scripts only write a line to a file. Every form in which a new program runs waits and takes the label off: a package with a program called `node` or `sh` under each allowed package, under another package's entry, deeper, under `optionalDependencies`, as a peer, as a package itself named `node`; `hasBin` written `'true'`, `"true"`, `True`, `TRUE`, `yes`, `on` and by an escape all count (pnpm reads them as true; `1`, `{}`, `[]`, a list and two `hasBin` lines pnpm refuses, and each still waits). The field under another spelling of the key, behind an anchor or a tag, cannot be read and waits. 500 random lockfiles with a program on the install path: pnpm took 482, the guard named every package and pair, none missed.

**I tried to get past the guard and could not.** The guard trusts the lockfile's `hasBin`; I tested whether a package whose entry omits `hasBin` while its real tarball carries a program can slip a program onto a check's path:
- a plain dependency, a brought peer, and the exact random structure that first caught my eye, each with a real program called `node` and the entry leaving `hasBin` out: pnpm created no program at all; the real `node` ran and the allowed scripts ran their own code.
- a brought peer with the entry omitting `hasBin`, the program named `zzz`, `node` and `prettier` (a tool the checks call): no program created in any case.
- a package with an install script of its own and a program, not in `allowBuilds`: pnpm refuses the frozen install (`ERR_PNPM_IGNORED_BUILDS`), so CI is red and nothing merges.
- the only case where a program appeared from an entry without `hasBin` was a package that `allowBuilds` lets build, and its program bore its own harmless name; `allowBuilds` is in `pnpm-workspace.yaml`, a checks file no pull request can change without the label. So an entry without `hasBin` brings in no program a new package could exploit.

**Where seat 15 went beyond me.** Any value of `hasBin`: confirmed above. The pnpm document: a program beside pnpm in a document before the last waits ("`document 1 > pnpm has commands`"), and a fault that drops the document's mark fails two tests. The entry that is no plain one: one more field, a name in capitals, a scoped name and a `@jsr` name each wait. The scopes `@jsr`, `@gh`, `@github`, `@npm`, `@pnpm`: `@jsr` goes to another registry and waits; the others pnpm will not resolve.

**The row the lead flagged** (`hasBin` left out of an entry whose package does have a program). Both halves hold with pnpm: when no `package.json` of ours names the package, pnpm refuses the frozen install (the lockfile is outdated), so CI is red; when a `package.json` names it at a plain range, pnpm installs it and its program stands in that package's own `.bin`, and the look merges. That second case is question 2's: the name is in the `package.json` in one line, and it is `PACKAGE_KEYS`' matter, the same on `main`. I found no other route (`pnpm exec`/`run`, a warm store, a package with an install script, `pnpm/action-setup`'s pnpm document) that turns an omitted `hasBin` into a program that runs in CI from the lockfile alone.

**Ordinary bumps still pass.** Each form pnpm writes, judged on the finished files before and after the label: a patch, a minor, `pnpm update` within range, a group over three packages, a peer's suffix, a bump of a brought peer, optional platform packages, a dedupe, a new transitive package with no program, an alias bumped, an unchanged link, an unchanged override — all merge. The 54 lockfile commits this clone holds: every Dependabot group merges, as on `main`; the person pull requests that now wait all add a new package that carries a program (`sdp-transform`, the Phase-1 tools, the Amplify adapter, `crc-32`/`mkdirp`/`rimraf`) or an override, each rightly. The one Dependabot change that waits is the major `expo` bump, which waits for a person in any case.

**One cost to know, not a finding.** A bump that first brings in — or drops the last copy of — a package that carries a program now waits, since the guard treats a program coming or going like any entry. It fails closed and is safe; it did not flip any Dependabot group in this repository's history, but a future minor bump that pulls a new tool could wait for a label once. The brief and seat 15 accept this; I agree.

**My view on the open points** (not answers): take the wider reading of seat 3's finding 2, as a follow-up. Question 1: the label with a line in DECISIONS reads as enough. Question 2: both residues are acceptable — a package with no program of its own, and a `package.json` dependency whose entry does not claim a program, are both either harmless or shown in the `package.json`.

**jq.** I ran jq 1.7 here, not the runner's 1.8.1. The definitions treat an unmatched group and empty text alike, so I found nothing that would differ; the pull request's first CI run is what proves it on 1.8.1, since the unit tests run these definitions there. Read that run before the label.

**Checks and faults.** `merge-workflows.test.ts`: 537 passed, about two minutes, the slowest case 3.3 s of its 60. Four faults planted one at a time in a scratch copy and put back, each seen to fail: `hasBin` plain again (26 cases), a package with a program not listed (16), a peer pair listed without a program (2), the pnpm document's prefix dropped (2). The tree is clean.

**Not run:** the workflow on GitHub; jq 1.8.1; the real registries and our real packages; Windows; lint, typecheck and the other suites (only the test file and the workflow changed, both covered here). The slice has no journeys.

**Verdict: it may go to the owner's label.**
