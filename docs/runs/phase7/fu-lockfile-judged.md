# A lockfile that takes a package from outside the registry waits for the owner

| | |
|---|---|
| Branch | `fix/fu-lockfile-judged` on GitHub, from `fix/fu-close-out-ci` at `c4cbd0177` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the merge workflow |
| Usage | briefed by seat 20 (lane 673), Opus 5.6 at high, 23-12-2026 |
| State | brief drafted |
| Next step | the lead reads the brief, settles the marks and starts the build; the pull request needs the owner's `checks-ok` |

## Brief
Finding 2 of the last check of [fu-close-out-ci](fu-close-out-ci.md#review). The merge workflow leaves the lockfile out of the checks files (`automerge.yml:107`) because "pnpm checks" it (`:164`). pnpm 12.10.1 does not check enough: with no `package.json` changed, `pnpm install --frozen-lockfile` took a `pnpm-lock.yaml` that puts a committed folder, a committed archive, a git repository, an archive at an address or another registry package in the place of a test runner, and the replacement then ran under the runner's name (the table below). Such a pull request merges today with no label. **Needs:** `fix/fu-close-out-ci` merged first, since this branch starts from it and changes the same definitions. Take `main` in before the first commit, and check the line numbers below again: they are those of `c4cbd0177`.

1. **The lockfile is judged by its entries, as a `package.json` is by its keys.** A definition `LOCK_KEYS` (jq) stands beside `PACKAGE_KEYS` in `automerge.yml` and gives, as one flat list of names and values, everything in a `pnpm-lock.yaml` that is **not** ordinary. The workflow reads the file at the merge base and at the tested commit; a name whose value differs between the two lists waits for `checks-ok`. So only what changed is judged: the 15 links to our own packages that are there today stop nothing. **Ordinary** is only:
   - a package entry `name@version` whose whole resolution is `{integrity: sha512-…}`, with the plain fields pnpm writes (`engines`, `cpu`, `os`, `libc`, `hasBin`, `deprecated`, `peerDependencies`, `peerDependenciesMeta`, `bundledDependencies`);
   - a dependency, of a workspace package or of a snapshot, at a plain version, with the peers pnpm writes in brackets after it;
   - the specifiers: pnpm refuses a lockfile whose specifier is not the `package.json`'s, and `PACKAGE_KEYS` judges those;
   - the first document's own pnpm at a plain version (pnpm refuses one that differs from `packageManager`).
2. **Everything else is on the list,** whatever it is: `link:`, `file:`, `git`, an address, a directory, a `tarball` in a resolution, a patch, an entry with no integrity or one that is not sha512, `configDependencies`, `overrides`, `settings`, `patchedDependencies`, `lockfileVersion`, and any section or field the definition does not name. Three choices in it:
   - **Every new or changed `link:` waits,** to one of our own packages too *(lead to confirm)*. The lead's note lets those through. pnpm also took a link to one of the workspace's own packages under another's name (`trial-runner` linked to `lib`), so letting them through means reading each target's name. It costs nothing to be strict: a new workspace link comes with `workspace:*` in a `package.json`, which waits already (`automerge.yml:180-181`).
   - **An alias waits,** that is, a dependency whose entry is another package (`vitest` at `other@1.0.0`), direct or inside a snapshot *(lead to confirm; the note does not name it)*. It is a registry package with its integrity, so the note's rule would call it ordinary, yet pnpm took it with `^1.0.0` untouched in the `package.json`, and a package whose command carries the runner's name then ran in its place. The list holds each alias once as "`string-width-cjs` is `string-width`", without its version, so a bump of one of the six there today stays ordinary.
   - **A removal waits like a change** *(lead to confirm)*, as with `PACKAGE_KEYS`. No pull request of the two months had one, nor a changed value; each only added names.
3. **A file that cannot be read whole waits.** The definition reads line by line and knows only the forms pnpm writes. It stops at any other line (an anchor, a comment, a tab, a Windows line end, a block of text), at a line out of place and at a name given twice; the answer then names the commit, as `scripts_at` does today (`:571`), and never equals another. This is what makes a line reader safe: pnpm accepts much more YAML than it writes, and it took a link written as `{specifier: …, version: …}`, as `"\x6cink:…"` and behind an anchor. A search for the text `link:` alone would miss the second.
4. **It is jq inside the workflow file, not a program of the repository** *(lead to confirm)*. **What judges must come from `main`, never from the pull request's head,** since the head is what is being judged. That is so with no further step: GitHub runs `automerge.yml` from `main` for `workflow_run` and the schedule, a hand start runs it from `main` unless another branch is named (slice-integration §8 names `main`), and the workflow checks out nothing (`:5-7`). Someone who can push and start a branch's own copy is outside this guard already (SECURITY §8, the hostile account). The two lockfiles are only data, read through the API into jq's input. A Node program would have to be fetched at `main`'s commit, would need a line in `CHECKS_PATH`, and Node has no YAML reader of its own. A change of the definition waits for the owner already (`^\.github/`).
5. **Reading the file from GitHub.** Keep the contents API, and when it answers `encoding: "none"` read `git/blobs/<sha>` with the `sha` of the same answer *(lead to confirm)*; then hold the bytes against that `sha` with `git hash-object --stdin`, so a file cut short counts as unread. The sizes are below: today's 811,236 bytes come whole, and past 1 MiB they do not, so without this step each lockfile change would start to wait one day with no reason to see. A failed read is no doubt about the change: the pull request is left to the next look (`unread`), as for a `package.json`.
6. **Where it goes in:**
   - `judge()`: the loop over the `package.json` files (`:691`) also takes each `pnpm-lock.yaml`, in any folder and any capitals, and adds it to what waits. `MERGE_RULE` (`:210`) says "`pnpm-lock.yaml` (an entry that is no plain registry package: `apps/web > vitest`)", with at most five names and then how many more *(lead to confirm)*, or "(it cannot be read whole)".
   - After the label: `judged` in `OWN_CHECKS` (`:330`) lists the lockfile as a kind of its own, and `PUSH_JUDGE` merges the four lists name by name with the `scripts_merge` that is there (`:334`). So an ordinary bump pushed after the label leaves it on, `main`'s own new override taken in leaves it on, and a new or changed name takes it off. A lockfile unread at one of the four commits takes it off too *(lead to confirm)*.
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
- **One more registry package in a snapshot,** at a plain version with its integrity, is ordinary, and pnpm takes it. Every bump adds such entries, and nothing in the file says which are wanted. It is only installed: it runs if something asks for it by name, and its install script is held by `allowBuilds`. Say so in SECURITY §8 *(lead to confirm)*.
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
6. The repository's own lockfile is read whole, and its list is exactly the 15 links, the overrides, the settings, the version and the six aliases, compared with `pnpm-workspace.yaml` and the `package.json` files and not with a copy *(lead to confirm)*.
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

## Review
