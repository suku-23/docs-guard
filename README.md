# Docs guard: a commit hook that refuses code without docs

I run a team of Claude Code sessions on one repository. My rule was "update the docs in the same commit as the code". The agents knew the rule. It held only when a session remembered it.

So the rule became a hook. This repository is that hook, rewritten to be generic, plus one more check I needed later: a size ceiling on `CLAUDE.md`.

Two things, nothing else:

1. **Docs guard.** A commit that changes a product file must also change a doc. If it truly needs no doc, the commit message says why: `Docs: none - <reason>`. The reason must be at least 15 characters, so "n/a" does not pass.
2. **Size ceiling.** A commit that changes `CLAUDE.md` may not leave it over 60,000 bytes. Every agent re-reads that file on every step, so every byte in it is paid for again and again.

It needs git and Node 18 or newer. No packages. Tested on Linux (Node 22, git 2.43) and on Windows with Git Bash.

## Watch a commit get refused (10 minutes)

Do this in a scratch folder first. Clone this repository as `docs-guard`, then make a new empty repository next to it:

```bash
git clone https://github.com/suku-23/docs-guard.git docs-guard

mkdir try-guard && cd try-guard && git init
mkdir -p .githooks scripts
cp ../docs-guard/hooks/commit-msg .githooks/
cp ../docs-guard/scripts/*.mjs scripts/
cp ../docs-guard/agent-kit.config.json .
git config core.hooksPath .githooks
```

**1. Commit the guard itself, with no doc.** The guard is product, so it refuses its own commit:

```
$ git add --chmod=+x .githooks/commit-msg
$ git add scripts agent-kit.config.json
$ git commit -m "Add the commit guard"

  COMMIT REFUSED: the docs ship with the change.
  This commit changes the product but no document. Add the doc to the SAME commit, or, if it really needs none, add a line to the message: "Docs: none - <reason>".
  Product files in this commit: .githooks/commit-msg, agent-kit.config.json, scripts/doc-size-ceiling.mjs, scripts/guard-docs-commit.mjs, scripts/kit-lib.mjs
  Docs are: *.md, docs/ (agent-kit.config.json)
```

**2. Add a doc to the same commit.** Now it goes through:

```
$ echo "# Notes" > NOTES.md
$ echo "The commit guard is in .githooks and scripts. Settings: agent-kit.config.json." >> NOTES.md
$ git add NOTES.md
$ git commit -m "Add the commit guard"
[main (root-commit) d6e9062] Add the commit guard
 6 files changed, 343 insertions(+)
```

**3. Change code only.** Refused. Then give a real reason, and it is allowed:

```
$ mkdir src && echo "export const price = 29;" > src/price.js
$ git add src/price.js
$ git commit -m "Set the price"

  COMMIT REFUSED: the docs ship with the change.
  ...
  Product files in this commit: src/price.js

$ git commit -m "Set the price" -m "Docs: none - a constant only, nothing a user would read about"
[main ac23160] Set the price
 1 file changed, 1 insertion(+)
```

**4. Let `CLAUDE.md` grow too big.** This writes a 76 KB brief:

```
$ node -e "require('fs').writeFileSync('CLAUDE.md', '# Brief\n' + 'A story that belongs in another file. '.repeat(2000))"
$ git add CLAUDE.md
$ git commit -m "Add the brief"

  COMMIT REFUSED: an always-read file is too big.
  CLAUDE.md is 76008 bytes, over its 60000-byte ceiling. Move the story to the document that owns it and keep one line here.
  To raise a ceiling, change "sizeCeilings" in agent-kit.config.json and say why in the same commit.
```

**5. Cut it back to rules, one line each:**

```
$ printf "# Brief\n\n- Docs ship in the same commit as the code.\n" > CLAUDE.md
$ git add CLAUDE.md
$ git commit -m "Add the brief"
[main bfb87f9] Add the brief
 1 file changed, 3 insertions(+)

$ node scripts/doc-size-ceiling.mjs
size ceiling: CLAUDE.md is 53 of 60000 bytes (0%)
```

That output is from a real run. Your commit ids will differ.

## Use it in your own repository

Copy the same three things (`hooks/commit-msg` to `.githooks/`, `scripts/`, `agent-kit.config.json`) and run `git config core.hooksPath .githooks`. Each person who clones the repository runs that one `git config` line once. If you already use another hooks folder, put `commit-msg` in that one.

Commit the hook with `git add --chmod=+x .githooks/commit-msg`. A hook committed without the executable mark is skipped on Linux and Mac without a word.

## Settings

`agent-kit.config.json`:

| Key | Meaning | Starts as |
|---|---|---|
| `docsGuard.docs` | what counts as documentation | root `*.md` files and everything under `docs/` |
| `docsGuard.product` | what counts as product | everything else (`**`) |
| `docsGuard.ignore` | neither | `.gitignore`, `.gitattributes`, `.editorconfig`, `LICENSE*` |
| `docsGuard.reasonMinChars` | shortest reason after `Docs: none -` | 15 |
| `sizeCeilings` | file name and its ceiling in bytes | `CLAUDE.md`: 60000 |

In a pattern, `*` stays inside one folder, `**` crosses folders, and a pattern ending in `/` means everything under that folder.

## What it does not do

- It proves a doc was touched. It cannot tell whether the doc is true.
- `git commit --no-verify` skips it. So does a `git commit --amend` that only edits the message.
- Merge and revert commits pass: they carry the docs of what they merge or revert. They are recognised by the message, so any message that starts with "Merge " or "Revert " passes the docs check.

## The rest

This is the free part of a paid kit ($29): the other files I use to run the team, which are roles and lanes, a claims board, a push guard for `main`, task briefs, a lessons file and a cost routine. You do not need it to use what is here. https://sumitbcss.gumroad.com/l/xsehk

The MIT licence covers the files in this repository. The paid kit has its own terms.
