---
name: clonedeps
description: Clone important project dependency source code into an ignored local workspace so DSH can inspect library internals. Use when the user asks to clone dependencies, inspect dependency/source internals, understand SDK/framework behavior from source, debug library implementation details, or make core dependency repos locally readable. Do not use for ordinary API/docs questions where subagent_explorer is enough.
---

# Clonedeps Skill

Make a small set of important dependency source repositories locally readable to DSH.

This is a workflow skill, not a command wrapper. Do not use a helper script for dependency detection, ref validation, cloning, status, or cleanup. The orchestrator and `subagent_explorer` do the repo-specific thinking; the orchestrator performs approved filesystem/git operations directly.

## Workflow

### Step 1: Check Existing State

First check whether `.slim/clonedeps.json` exists. If it does:

1. Read it before asking `subagent_explorer` for a new plan.
2. Check whether each listed `path` exists under `.slim/clonedeps/repos/`.
3. Reuse existing cloned repos that already satisfy the task; ask `subagent_explorer` for new recommendations only when the manifest is missing, stale, or insufficient.

### Step 2: Ask `subagent_explorer` for the Clone Plan

Delegate dependency discovery and source resolution to `subagent_explorer`:

```md
Inspect this project (purpose, architecture, integration points, external dependencies) and recommend 0–3 remote source repos whose source code would materially help debug or extend it. Skip tiny utilities, transitive deps, or cases where docs/current repo suffice.

For each recommendation, list: repo name, repo URL, suggested ref/tag/commit, why cloning helps, when useful, and caveats. Also list current-repo files to inspect first, and dependencies considered but skipped.
```

Explorer should return: dependency name, version/range, official repository URL, tag/commit/ref, monorepo `packagePath` if applicable, reason local source helps, and caveats (e.g. huge repo, missing tag, uncertain version mapping). Prefer at most 3–5 core dependencies (user-mentioned deps, central frameworks, SDKs, ORMs, runtime/plugin APIs).

### Step 3: Verify and Confirm the Plan

The orchestrator owns final approval. Before cloning:

1. Verify refs with `git ls-remote` where practical; prefer pinned tags or commit SHAs.
2. Use HTTPS GitHub/GitLab-style URLs by default. Reject `file://`, SSH URLs, local paths, embedded credentials, and private/auth-required repos unless explicitly approved.
3. Present dependency, repo URL, ref, reason, and caveats to the user, and ask for confirmation before network cloning unless the user already asked to clone immediately.

### Step 4: Update `.gitignore`

Before cloning, inspect `.gitignore`. Update the managed block in place if present; otherwise append it. Add only missing exact lines without duplicating or altering unrelated rules:

```gitignore
# BEGIN oh-my-dsh-slim clonedeps
.slim/clonedeps/repos/
# END oh-my-dsh-slim clonedeps
```

Read cloned sources by their absolute path.

### Step 5: Clone Sources Manually

Create one folder per source repository under `.slim/clonedeps/repos/<safe-repo-name>/`, derived from owner/repo (e.g., `https://github.com/deepseek-ai/deepseek-harness.git` → `deepseek-ai__deepseek-harness`; replace `/` with `__`, strip `.git`, sanitize unsafe characters).

If multiple packages share a monorepo, clone once and point each manifest entry at the same repo `path` with distinct `packagePath` values. Never create per-package or per-version clone folders. If two repos collide on safe name, disambiguate manually and record the path in `.slim/clonedeps.json`.

For an existing clone, verify `git remote get-url origin` matches the approved URL; if not, stop and ask before cleaning/recloning.

Safe git pattern:
1. `git ls-remote <repoUrl> <ref>` to verify the ref where practical.
2. Clone without submodules/recursive behavior, using shallow fetch/clone where practical.
3. Clone into a temporary directory under `.slim/clonedeps/repos/`, move into the final safe-name path after checkout succeeds, and remove failed temporary clones.

Never run dependency install/build/test scripts from cloned repositories.

### Step 6: Write Local State

Write `.slim/clonedeps.json` so future agents know what exists:

```json
{
  "version": "1.0.0",
  "updatedAt": "2026-05-12T00:00:00.000Z",
  "dependencies": [
    {
      "name": "@deepseek-ai/dsh",
      "resolvedVersion": "0.2.2",
      "repoUrl": "https://github.com/deepseek-ai/deepseek-harness.git",
      "ref": "dsh-v0.2.2-rc.5",
      "path": ".slim/clonedeps/repos/deepseek-ai__deepseek-harness",
      "packagePath": "apps/cli",
      "reason": "Host CLI and runtime source used by this project"
    }
  ]
}
```

If a later clone fails after earlier ones succeeded, still write state for successful clones. Do not add `.slim/clonedeps.json` to `.gitignore` — it is small, reviewable project metadata; only `.slim/clonedeps/repos/` is ignored.

### Step 7: Register Dependency Source in `AGENTS.md`

After cloning, update root `AGENTS.md` (or add a `## Cloned Dependency Source` section) listing actual repos concisely so future agents know where to look without re-reading `.slim/clonedeps.json`:

```markdown
## Cloned Dependency Source

Read-only dependency source repositories are available under `.slim/clonedeps/repos/` for inspection. Do not edit these clones.

- `.slim/clonedeps/repos/<safe-name>/` - `<repo>` at `<ref>`; <one-sentence purpose>.
```

## Cleanup

When asked to clean cloned dependencies, remove `.slim/clonedeps/repos/` and the managed clonedeps block from `.gitignore` (plus any legacy block in `.ignore`). Ask before removing `.slim/clonedeps.json` or the `AGENTS.md` section.
