# Security

This document describes how `research-sweeper` handles credentials, what is safe to commit, and what to do when keys rotate.

## Reporting a vulnerability

Please report a suspected vulnerability privately through GitHub: the repository's **Security** tab, then **Report a vulnerability**. Do not open a public issue for it. This is a single-maintainer project with no service-level commitment, but reports are read.

## Secrets architecture

There are two ways to supply credentials; neither stores a secret in the repo.

**`.env` (default, no extra tooling).** Copy `.env.example` to `.env` and set
the provider keys. At startup the process loads `.env.local` then `.env`
*fill-only*: a value is applied only if that variable is currently unset, so it
never overrides a real shell export or a key injected by the 1Password route.
`.env*` is gitignored (except `.env.example`).

**1Password (optional).** When configured, credentials live in 1Password and are
resolved at the moment a child process starts; the repo holds only `op://`
*references*, never values. `op-refs.sh` (committed) carries placeholder defaults
and sources a gitignored `op-refs.local.sh` containing your real vault/item
refs. The secure wrappers (`run-secure-command.sh`, `run-secure-sweep.sh`, and
the scripts that delegate to them) pass the named refs to an `op-fetch`
resolver on `PATH`, which sources `OP_SERVICE_ACCOUNT_TOKEN` (from
`$OP_SERVICE_ACCOUNT_ENV`, defaulting to the standard op service-account env
file), resolves only the named refs, and `exec`s the child with a sanitised env
(small allowlist plus the resolved keys). If `op-fetch` or `op-refs.local.sh`
is absent, the wrappers fall back to running directly with the `.env` keys.

Four auth routes are supported regardless of credential source: (1) **API key**
(`ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY`); (2) **Claude OAuth**
(Max/Pro) via `CLAUDE_CODE_OAUTH_TOKEN` with `ANTHROPIC_API_KEY` explicitly
stripped from the child env; (3) **Codex auth** for OpenAI sync via the Codex CLI
auth file, with `OPENAI_API_KEY` and `CODEX_API_KEY` removed before the Codex SDK
starts its bundled child; (4) **Gemini OAuth** for Gemini sync via a caller-supplied
`GOOGLE_ACCESS_TOKEN`, with `GEMINI_API_KEY` removed in-process. Gemini OAuth is
billed to the GCP project, not to a consumer subscription.

## What is safe to commit

`op://` references are pointers: they identify *where* a secret lives, not the
secret itself. Only the placeholder `op-refs.sh` and `op-refs.local.sh.example`
are tracked; your real refs go in the gitignored `op-refs.local.sh`.
`runs/stats.json`, the run-history ledger, is gitignored: it holds no secrets,
but it records the topic of every sweep, which is operator activity rather than
repo content.

## What must never be committed

Never commit resolved API keys, OAuth tokens, `.env` / `.env.local`,
`op-refs.local.sh`, the Codex CLI auth file, the 1Password service-account
token, `.claude/settings.local.json`, or any file with raw `sk-…` / `sk-ant-…`
style credentials. `.gitignore` excludes `.env*` (except `.env.example`),
`*.local`, `op-refs.local.sh`, `.claude/settings.local.json`, `logs/`,
`results/` (bar three curated samples), `output/`, `prompts/` (bar the tracked
example briefs), `jobs/` (batch job state), and
`runs/*.json` and `runs/*.log` (the run and stats ledger). If a secret is committed by
accident, rotate it immediately. Do not rely on a `git rm` to remediate.

## Threat model

The design protects against three concrete leak paths. First, key-in-env: the
1Password route builds a sanitised env so unrelated tools the child invokes do
not inherit credentials they should not see, and the OAuth and Codex routes
explicitly drop the corresponding API-key vars to avoid silent fallback to
API-key billing. Second, key-in-git: the tracked tree holds no secret material
(only `op://` placeholders and a gitignored real-refs file). Third,
key-in-`ps aux`: secrets are passed by environment variable, never as CLI
arguments, so they do not appear in the process list. Out of scope: a
compromised local machine, a compromised 1Password service account, secrets a
user places in `.env` on a shared host, or supply-chain compromise of upstream
npm packages.

## What the agent routes can do

The API-key routes are plain model calls with a web-search tool; nothing runs on your machine beyond the CLI itself. The two subscription routes start a local agent process, and both are locked down:

- **Claude OAuth (Agent SDK).** Lanes run with `permissionMode: "bypassPermissions"` so they never stop for a prompt in a headless run. That is safe only because the tool set is fixed in `src/providers/claude.ts`: lanes may call `WebSearch` and nothing else, synthesis may call no tools, every file, shell, fetch and sub-agent tool is explicitly disallowed, and `settingSources` is empty so no local Claude Code settings or hooks are loaded. Keep those lists in step if you change the mode.
- **Codex.** The Codex SDK thread runs with `sandboxMode: "read-only"`.
- **Cloud sessions.** `cloud-sweep.sh` commits the sweep output to a `sweeps/<folder>` branch and pushes it to `origin`, so run it only against a remote you are content to hold research output. It sets `IS_SANDBOX=1` when running as root, because the Agent SDK otherwise refuses the permission mode above under root; do not set that variable on a workstation.
- **Model registry.** If `MODEL_REGISTRY` is set, model ids and prices are read from that file, which lives outside the checkout. Point it only at a file you control.

## Credential rotation

Rotate the key at its source: the 1Password item behind your
`op-refs.local.sh` ref (the `op://` reference does not change), or the value in
`.env`. Verify with `npm run auth:check` (`.env` route) or
`npm run auth:check:secure` (1Password route), which runs a live auth check.
For the Codex route, re-run `codex login` and re-run the verify command.
