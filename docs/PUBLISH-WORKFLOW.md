# Publish workflow

How research-sweeper keeps a public mirror in step with private development.
Read this before pushing to the public remote, or before changing the
publish-guard configuration.

Placeholders: `PRIV` = the private working remote (`origin`), `PUB` = the public
mirror (default branch `main`), `PUB_MATCH` = a substring of the public remote
URL (e.g. `myorg/myrepo`), `PUBLISH_BRANCH` = the line that becomes public
(`publish`).

## Model (read this first)

There is one line of development and one curated line derived from it. They
carry the same public content but do not share commits:

- **`dev`**: the working branch on `PRIV`. Atomic commits, per-agent author
  attribution. This is the canonical line; all work lands here.
- **`publish`**: a curated replay of `dev`. Each new `dev` commit is replayed
  onto `publish` with the private-tier paths (`publishguard.privatefile`)
  stripped out, preserving message and author. Commits that were only ever
  private-tier drop out as empty. `publish` is pushed to `PUB` as `main`.
- `PUB/main` is whatever `publish` last replayed up to.

**`publish` is not a fast-forward of `dev`, and it must not be.** `HANDOFF.md` is
tracked on `dev` so it follows worktrees and clones, and a fast-forward would
make `publish`'s tree identical to `dev`'s, publishing it. A file can be at
most two of {tracked, published-by-fast-forward, absent-from-public}; curated
replay is what buys all three. The divergence is the accepted cost, not drift.

Run the replay with `bash scripts/publish-sync.sh --apply`; never
`git merge --ff-only dev`. The script and the hooks under `scripts/git-hooks/`
are vendored copies of a guard set maintained outside this repo; keep them
identical to that source instead of editing them here.

## Default publish: PR-for-publish

The default way to move `publish` onto `PUB/main` is a self-reviewed PR, not a
direct ff-push. The final hop (`publish → PUB/main`) gets an explicit diff you
look at before anything public changes. The same fail-closed private-file
guard still runs underneath it, but the PR diff is the *visible* check.

```sh
# 1. work on dev as usual, atomic commits, per-agent --author=
# 2. when a batch is ready for the public mirror:
bash scripts/publish-sync.sh              # plan only: shows what would replay
bash scripts/publish-sync.sh --apply      # replays dev's new commits onto publish,
                                          # stripping private-tier paths, then moves the ref
git switch publish
git publish-pr                   # backs up to origin, pushes publish as a non-default
                                  # branch on PUB, then prints the gh pr create command
git switch dev                   # back to the working branch
```

`git publish-pr` is the alias
`git push origin publish && git push PUB publish:publish`, followed by an
echoed reminder. Run the reminded command (or the equivalent):

```sh
gh pr create --repo PUB_MATCH --base main --head publish
```

Then **review the PR diff**: confirm no private-tier path (`HANDOFF.md`,
`RUNBOOK.md`, `runs/`, `archive/`, anything under "What is private" below) is
present, and merge on GitHub with "Create a merge commit". That keeps every
reviewed commit SHA, so `publish` stays an ancestor of `PUB/main`; afterwards
fast-forward the local branch onto the merge commit
(`git fetch PUB && git fetch . PUB/main:publish`) before the next replay.
Avoid "Rebase and merge" and "Squash and merge": GitHub rewrites the SHAs on
both, which leaves `publish` diverged from `PUB/main`.

The `pre-push` gate allows `publish` to be pushed to `PUB` as a non-default
branch (the PR source) without the `PUBLISH_GUARD_OK` sentinel (the PR review
is the safeguard on that path), but it still runs the private-file tree scan,
fail-closed, exactly as it does on the `main` path. See "The gate" below.

## Direct publish (an opt-out, not used here)

The pre-push hook enforces the PR boundary (`publishguard.boundary`, default
`pr`): a push to `PUB/main` is refused and there is no environment-variable
override. Under that boundary `git publish` is the same PR-source push as
`git publish-pr`. A repo that wants a direct fast-forward instead sets
`git config publishguard.boundary direct` and re-runs
`scripts/install-guards.sh`; `git publish` then becomes
`git push origin publish && PUBLISH_GUARD_OK=1 git push PUB publish:main`.
This repo leaves the boundary at `pr`.

## Replay conflicts

`publish-sync.sh` refuses rather than guessing if the replay would conflict.
Resolve toward `dev`'s version (`git checkout <commit> -- <file>`), since `dev`
is the source of truth for public content. Do not fall back to
`git merge --ff-only dev`: that is what publishes the private-tier files.

## The gate (why it cannot be bypassed by accident)

The guard ships at `scripts/git-hooks/` and installs via
`scripts/install-guards.sh`:

- `pre-commit`: refuses to stage files matching the personal or secret patterns
  in the gitignored `.publish-guard.local`, plus never-commit paths (`.env`,
  `*.local`, `op-refs.local.sh`, `.publish-guard.local`) regardless of
  `.gitignore` state.
- `pre-push`: on `PUB` (matched by `publishguard.publicmatch`), the PR-source
  branch (`publishguard.prsource`, default `publish`) may be pushed as a
  non-default ref after a private-file scan of the pushed tree, fail-closed.
  The default branch (`main`/`master`) is refused outright under the `pr`
  boundary. Under `direct` it is accepted only with the `PUBLISH_GUARD_OK=1`
  sentinel, only as a fast-forward, and only if no `publishguard.privatefile`
  path is in the pushed tree. Any other ref on `PUB` is rejected.

Why fail-closed rather than a warning: publishing is effectively irreversible.
Objects stay fetchable by SHA and content gets cached and indexed. A guard for an
irreversible outward action has to stop it and point at the right command.

`--no-verify` skips the hooks entirely. It is not part of any workflow here: the
pre-push hook is the last check between a private file and a public head.

## Config keys

Set once per machine via `git config --local`; never committed, which keeps org
and repo names out of the tracked tree. The keys, with placeholder values:

```sh
git config publishguard.publicmatch   'PUB_MATCH'
git config publishguard.publicremote  'PUB'
git config publishguard.privateremote 'origin'
git config publishguard.publishbranch 'publish'
git config publishguard.sentinel      'PUBLISH_GUARD_OK'
git config publishguard.historymode   'preserve'   # atomic commits; no per-batch squash
git config publishguard.privatefile   'HANDOFF.md'
git config publishguard.prsource      'publish'    # PR-source branch allowed on PUB
git config publishguard.boundary      'pr'         # default; 'direct' allows the ff push
```

`scripts/install-guards.sh` reads these and writes the `git publish` and
`git publish-pr` aliases. If `publicmatch` or `publicremote` are unset, both
aliases are left inert and the pre-push hook is a no-op on all remotes: the
correct state on a fresh clone before the operator has set the public-remote
details. `historymode` is informational (surfaced in guard messages); it
records the convention: `preserve` means atomic commits, never a per-batch
squash. `prsource` defaults to `publishbranch`; set it only if the PR-source
branch should differ from `publish`. The installer never prompts: it prints the
`git config` lines for whatever is unset.

## What is private, and how

There is **no private-tier branch**. Privacy comes from two mechanisms, not from
branch separation: `.gitignore` plus the pre-commit guard for anything that must
never be committed at all, and curated replay (`publishguard.privatefile`) for
files that must be tracked on `dev` but stripped before they reach `PUB`:

- **Gitignored, never public:** `.env*`, `*.local`, `op-refs.local.sh`,
  `.publish-guard.local`, `runs/*.json` (job/state **and** `stats.json`), and
  `logs/`. `runs/stats.json` stays out because it records the topic of every
  sweep, which is operator activity, not repo documentation.
- **Tracked on `dev`, stripped at publish** (`publishguard.privatefile`):
  `HANDOFF.md`: the dated operator log. Tracked so it follows worktrees and
  clones; removed from every replayed commit so it never reaches `PUB`.
- **Tracked, intentionally public:** the ~25 briefs already tracked under
  `prompts/` (shipped as worked examples) and the three curated
  `results/2026-04-07-*.md` examples.
- **Gitignored directory with a curated tracked subset:** both `prompts/` and
  `results/` are listed in `.gitignore`, so *new* files dropped there are not
  auto-staged. Only briefs and examples you deliberately `git add` become
  tracked, and those reach the public mirror on the next replay. This is
  intentional: it keeps scratch briefs and raw run outputs private while letting
  a hand-picked set ship as documentation.

A file that must never be public is either gitignored or listed in
`publishguard.privatefile`. Being on `dev` is not protection by itself: anything
tracked there and not listed is replayed.

## When to re-audit

Audit the range about to be replayed for personal, machine-specific or secret
content if more than ten or so commits have landed on `dev` since the last
publish, after any `.gitignore` change, after any change to
`scripts/git-hooks/*`, or after editing `.publish-guard.local`. A replay
publishes each commit's diff and message, not just the final tree, so the audit
covers the commits, not only the working tree.

## History note

The public mirror was seeded by a one-time orphan squash, and one later catch-up
commit bundled several changes. Both are immutable on `PUB/main` and are not
part of routine publishing; do not repeat them.
