# Compatibility correction audit — 0.6.1-native.2

> Version labels: this release is published as `0.6.1`; `0.6.1-native.1/2/3` were the contributor's
> pre-release iteration labels used during review. Historical references below keep those labels.

## 0.7.0 addendum (2026-10-19): DSH 0.2.1

DSH 0.2.1 removed `persona`/`toolFilter` from `dsh-tool-subagent` config (both are rejected at the
top of `apply()`), removed `backgroundMode`/`run_in_background`, and replaced `start`/
`startContinuable` with `startActivation`. 0.7.0 keeps the same product surface by moving role
carrying into the preset's own runtime channel:

- the row config no longer forwards persona/toolFilter on either host line;
- `role-composition.js` applies `deployment:persona-prefix` + `tools.restrict` on the child scope at
  `agent/created` (the same two calls 0.2.0's `applyChildComposition` made for us);
- role identity is the `subagent/descriptor.label` prefix written by the role tool wrapper, read on
  both live creation and cold resume; the old persona marker remains a fallback;
- `backgroundMode: 'continuable'` stays because 0.2.0 reads it and 0.2.1 ignores it;
- admission admits prereleases per core (`0.2.0`, `0.2.1`) while `engines.dsh` is unchanged.

Verified on both lines: T0 (including the 0.2.1 host-row audit), 106/106 tests, base and web smokes,
and `test/role-composition-smoke.cjs` (label, first prompt, child-only restriction, parent isolation).

Baseline: ninipa/oh-my-dsh-slim `1a29e706710b0a967021fa963ba607b0e683029e` (0.5.3).
Target: installed DSH 0.2.0-rc.2 only.

The first native migration was not behavior-preserving: it shortened personas, changed default model ids and changed configuration/request merge behavior. This correction restores the upstream product contract rather than silently improving it.

## Required runtime adaptations

- Replace removed directory-preset discovery with the host native registry and host-resolved plugin composition.
- Replace retired Session `.events` access with immutable snapshots, and durable child inventory with live descendant activity where settlement tracking needs it.
- Use producer-owned format-v4 message sources and host-owned message constructors.
- Preserve stock rc.2 delegation lifetime/cancellation via a scoped wrapper, rather than vendoring the older host tool implementation.
- Mount role-selected MCP with the installed official client on each Agent context, retaining the baseline run-mode selection and startup-failure semantics rather than introducing strict readiness or additional foreground support.
- Persist configuration through the rc.2 native settings layer instead of the removed settings namespace registration API.

## Separate local provider correction

The user's CPA/Qwen model has `compat.supportsDeveloperRole: false` in the desktop profile. This is not a bundled role/default change and is not added to every user's provider configuration.

## Restored authoring workflow and storage differences

The previous migration removed the historical custom settings client and named-profile authoring behavior. A native schema alone was not an equivalent replacement. The historical client is now restored with only rc.2 `configForms`/slot bridges and revision-fenced writes; named records persist through an owned non-volatile configuration entry using the host ConfigEditor, rebuilding registry definitions on load. Saving is not memory-only registration. Default selection uses the native registry's `selectedDefault`; each profile's runtime consumers have an isolated live document reader. Creation/save/default/migration RPC payload contracts retain the baseline shape, without a new rename UI.

Storage necessarily changes from copied preset directories to records in the active profile patch. Uninstall stops registering their definitions; it does not automatically delete legacy files or copied directories. Old directory records are not automatically imported or rewritten. The persona-rewrite migration returns unchanged for new declarative records, rather than claiming to import old directories. Restored source/helper/lifecycle contracts and backend authoring are tested; visual browser GUI parity has not been directly verified.

The installed rc.2 Connection source has also been inspected: its HTTP adapter applies the trusted Host/Origin fence and browser authentication before admitting RPCs as a single `OperatorPeer`. There is no documented read-only peer flag to invent for this release. Profile authoring is intended to use that host-authenticated `/omds` channel; application-level revision and record-identity checks pass both unit and isolated real-host tests. Those checks directly invoked the backend and did not exercise route registration or HTTP transport. This is not a claim that arbitrary MCP or tool calls receive operator privileges.

Historical developer tests, scripts, examples and UI sources are preserved under `legacy/v0.5.3/`, not installed as obsolete active rc.2 runtime code. An additional raw-byte integrity test caught Windows `autocrlf` normalization that the initial `git hash-object` verification masked. All 98 archives have now been rewritten from original Git blob bytes, and explicit `-text` attributes prevent future normalization. The independent raw-byte regression passes. The initial clean-filter hash check was not valid evidence of byte-for-byte identity.

## Review follow-up: `/omds` transport registration

Maintainer review of `1abb36825208b522f2a84f4e420e642934c6258e` independently passed all 96 tests and direct backend smoke, but reproduced a registration failure in a real web composition: `connection.rpc.handle` selects the connection provider's context as route owner, where `webServer` is not injected. The prior base-only smoke could not catch this because it did not mount `dsh-web-app` or send HTTP requests. Earlier statements about channel authentication described inspected host code, not successful profile-UI transport acceptance.

The compatibility repair supplies the injected companion child as the explicit owner to the exported host `HostConnectionService.register` implementation. The host remains responsible for request admission, RPC validation/envelopes, request cancellation, operator identity and HTTP bridging; the client protocol and profile payloads are unchanged. Pending host imports are disposal-fenced. Tests must now exercise the real web bundle and authenticated HTTP rather than infer transport success from direct endpoint calls. Browser rendering remains a separate unverified boundary.

Full web restart additionally exposed duplicate client-module source ownership: three path-based bundle rows inherited one package's `dsh.client` declaration, which rc.2 rejects as distinct active sources. The preset and profile-registry now use explicit exported non-client subpaths, while the companion owns the bare package-root entry. Their plugin code and client bundle are unchanged. The web fixture uses the actual published package patch from a physical isolated copy, not a replacement declaration or a symlink/junction.

Current review validation: full unit/contract suite 101/101 with zero skips using extracted rc.2 host references; existing installed-ASAR base smoke passes all six sentinels. A source export with no `.git` and an empty `PATH` passes 95 tests with six explicit host-reference skips; local installed development dependencies were reused via a junction, not represented as a fresh network install. Frozen-lockfile installation and npm package dry-run pass; the new transport helper is included. Installed-ASAR full web HTTP smoke now passes all five explicit sentinels: unauthenticated 401 and invalid Host/Origin 403, real launch-token cookie authentication, list/create/save/default/migrate with stale revision checks, native malformed envelope validation, persisted records/default after full restart, and `/omds` removal on companion disposal. Every enabled host row is asserted active after both boots. Only optional HMR/title-LLM/native directory-picker rows are disabled; session-query remains active. This uses loopback HTTP, not external provider/MCP calls; no visual browser, actual browser client RPC execution or in-flight HTTP cancellation acceptance is claimed.

## Host-row ownership drift: `web_fetch` and the plan-mode text (0.6.3)

A declarative preset row is a **definition**, not a patch. In web mode `dsh-web-app` disables 24 host
rows so each agent preset can mount its own (tools, planning, compaction, delegation); anything the
preset does not compose is simply absent, and any value it states is the effective one. The 0.2.0 port
rebuilt the agent plane row by row and kept the 0.5.3 values verbatim, which is faithful in text but
not in behavior:

- `tool-web: { fetch: false }` (public commit `5fe21f6`, "preserving existing behavior") was **inert**
  on 0.1.x: the host plane's own `fetch:true` row won there, and production ran with `web_fetch` —
  measured 18 → 2 `web_search` calls per librarian research run. On 0.2.0 the same declaration became
  effective, so every 0.6.0-0.6.2 preset session in web mode silently lost `web_fetch`. The 0.5.3 T0
  had asserted `fetch: false` as if it were intent, so the stale value was locked in twice.
- `plan-mode` carried a frozen copy of the host's prompt. The host rewrote a sentence of it after
  0.5.3 ("keep the tool catalog unchanged" → "keep the request shape stable"), which a copy can never
  follow.

Corrections:

- `tool-web` declares `fetch: true` (the effective 0.5.3 behavior, and the host fetcher ships SSRF
  protection).
- `plan-mode` inherits the host's current text: `parsePlanSection` reads the `section` block scalar
  out of the installed `@deepseek-ai/dsh-base/cordis.patch.yml` (YAML clip semantics, byte-identical
  to the host loader's own parse) and the mounted definition uses it. The shipped string is only the
  baseline for hosts whose base patch cannot be read, and that path warns.

Guards added, because neither the port review nor the then-current tests compared *effective* values:

- `scripts/audit-host-rows.mjs` (run by `scripts/t0-validate.mjs` whenever a reference host is
  installed) compares every preset row that shares an id with the host's base bundle. Rules: a shared
  row may differ only if listed in `DIVERGENCES` with a reason; a row `dsh-web-app` hands to the
  agent plane (base enables it, web disables it) must be composed or listed in `ABSENCES`; the
  inherited plan-mode text must equal the host's own parse; stale allowlist entries fail. Two
  negative tests keep the guard honest (a contradicted `tool-web` value and a host that stops
  shipping the block form both fail).
- `scripts/t0-validate.mjs` pins the two intent values without needing a host.
- `test/web-host-smoke.cjs` now composes bundles like a real profile (dsh-base, then dsh-web-app,
  then this package, empty profile root). The earlier shape wrote the base rows into the profile
  root, where they outrank every bundle patch — so dsh-web-app's `disabled: true` entries never
  landed, the host's `tool-web` row stayed active with `fetch:true`, and the plane split was not
  exercised. The smoke asserts the host row stays off and that the preset's row yields both
  `web_search` and `web_fetch` (visibility read with `tools.get(name, scope)`, the host's own
  read; `view()` lists only agent-session-restrictable tools and stays empty here). Verified in both
  directions: `fetch:true` passes, `fetch:false` fails.

Row inventory against DSH 0.2.0-rc.2 (24 rows the web app hands over): 15 shared ids — 14 identical
to the host base and 1 listed divergence (`plan-mode`, inherited at mount time); 7 listed absences
(`command-goal`, `skill-filesystem`, `tool-skill`, `tool-subagent`, `tool-subagent-fork`,
`tool-workflow`, `workflow-ptc`); 2 host default-off (`tool-ralph`, `tool-plugin-manager`, both
shipped disabled in the base itself).

## Verification boundaries (historical native.2 results)

- The latest full suite passes 88/88 (zero skipped), including exact upstream persona, metadata, stock-tool composition, tool wording and configuration-behavior comparisons, plus client, raw archive and named-profile unit contracts.
- The expanded isolated installed-ASAR Electron/Node smoke now passes with all four explicit sentinels, including `NATIVE_PROFILE_RESTART_ISOLATION_PASS`: original name/description/order, bundled/named preset resolution, factory form values, create/save/revision conflict, existing context isolation/live reads, environment priority, native default mutation, and persisted records/default after disposal and reboot. It uses a fresh temporary home/profile and does not touch the desktop. This is not visual browser acceptance or live provider/MCP E2E.
- Earlier user CPA tests passed explorer/Qwen low, fixer/Gemini medium and oracle/GPT xhigh on native.1. They do not validate this correction, upstream effort semantics, writable tasks or live MCP.
- The correction does not automatically update or restart the installed desktop plugin.

**Post-release correction:** Desktop native.2 testing exposed unknown `skill` tool failures during continuable startup. The claim below that native.2 filters against the actual host set was not validated: the implementation called nonexistent `tools.restrictableNames()` and only inspected top-level filters, while continuable filters live under `spec.request.toolFilter`. The native.3 fix uses the actual scoped view API and covers both shapes. The former passing tests supplied the nonexistent method in a double and missed the nested path; registry smoke success did not establish successful child startup.

Additional independent wrapper review found baseline protections absent from the prior 72 tests. The wrapper intended to filter allow/deny against the actual host restrictable tool set (not scope-local schemas), skips the `none` effort sentinel in stock spawn preflight, and restores the full baseline background-selection tool/parameter/system wording. MCP startup behavior is also restored. The wording lane's complete suite passed 77/77, before the latest profile-persistence tests.

The first expanded installed-host smoke failed due to direct undeclared `settings` property access. It was corrected to the host `ctx.get()` service contract. Additional fixture failures (missing overlays, duplicated home/profile layer, omitted persisted restart patches) were corrected without treating nominal zero exits as success. The latest installed-host run passes all four explicit sentinels, including `NATIVE_PROFILE_SCOPE_GATE_PASS` using actual Cordis composition/child scope tags. Global request hooks and early-close delegation tracking now reject foreign composition scopes so simultaneously mounted profiles cannot alter each other's requests or decision reminders. Updated fixture regressions now pass, including foreign early-close delegation rejection. Independent final read-only review of ConfigEditor locking/reconcile, RPC payloads, native settings fallback, profile bindings, register disposal and MCP scope lifecycle found no new confirmed blocking defect. Zero exit alone was never accepted as proof.

These are correction implementation and isolated acceptance results, not a promise of identical retired host storage or verified browser/live-provider/live-MCP behavior.

## DSH 0.3.0-rc.2 Upgrade Audit (v0.9.2)

- **Host version gate**: Widened `engines.dsh` and all 11 optional peer ranges to `>=0.2.0-rc.2 <0.4.0-0`, added `'0.3.0'` to `ADMITTED_PRERELEASE_CORES`, and recorded `'0.3.0-rc.2'` in `VERIFIED_HOST_VERSIONS` (`npm-package/lib/host-version.js`). Note that DSH `0.3.0-rc.2` itself declares `engines.node: ^24.22.3 || >=26.13.1`.
- **Tool surface (`dsh-tools`, `dsh-tool-fs`)**:
  - `dsh-tool-fs` enables `apply_patch` alongside `edit`; added `'apply_patch'` to default read-only denials (`oracle`, `explorer`, `fast-generic`), server `TOOL_NAMES`, and client `KNOWN_TOOLS`.
  - `ToolsService` removed `view()` and `schemas()` in favor of root registries (`get` / `getAll` / `names`) and rejects `run_code` in `restrict()`. Added `fitRoleRestriction()` (`npm-package/preset/role-composition.js`) and guarded `ad:` sections (`npm-package/preset/roles.js`) against `TOOL_REGISTRY_UNAVAILABLE`.
- **Agent model selection (`dsh-agent`, `dsh-agent-loop`)**:
  - `preStep()` locks `provider`/`model`/`reasoningEffort` via `agent.model.current()`, and `prepareRequest()` throws if `agent/request` alters those three fields. Added `selectInitialModel` on `agent/created`, updated `agent/request` to schedule `agent.model.select()` for subsequent steps while preserving step-fixed route/effort fields, and updated `parentRoute()` to prefer `parent.model.current()` (`npm-package/preset/subagent-roles.js`).
- **Client & HTTP transport (`dsh-api-remotes`, `dsh-client-modules`, `dsh-client-connection`, `dsh-host-authentication-token`)**:
  - Migrated `SettingsCard` model catalog loading to prefer `remote.models.catalog()` (keeping `remote.session.modelCatalog()` as 0.2 fallback), replaced hard `remote.session` inject with optional `ctx.inject(['remote.models'|'remote.session'])` + `llm/adapters-updated` refresh, and removed `dsh.client.immediately: true` so stage-one UI seeds load first (`npm-package/client/client.js`, both `package.json` files).
  - Observed host transport `HostConnectionService.register()` delegating auth upstream via `auth: 'required'` on `WebServer`, and `webserver/entry-url` replacing `connection.authenticatedUrl()` (`test/profile-transport.test.mjs`, `test/web-host-smoke.cjs`).
- **macOS ASAR anchor resolution (`npm-package/preset/bridge.js`)**:
  - Real `/Applications/DeepSeek Harness.app` ASAR verification exposed that `dsh-desktop-host` / `profile-boot` does not set `ctx.loader.config.bareModuleBaseUrl`, leaving `hostBaseUrl()` as the anchor, and macOS paths contain `Contents/Resources/app.asar/` (capital `R`). Matched `/resources/app.asar/` case-insensitively while slicing the original path string so casing is preserved on macOS and Linux.
- **Verified checks on `@deepseek-ai/dsh@0.3.0-rc.2` (Node `v24.22.3`)**:
  - `scripts/audit-host-rows.mjs` / `scripts/t0-validate.mjs`: `HOST ROW AUDIT OK` (104 host rows, 34 preset rows, 16 shared ids) and `T0 OK`.
  - `test/*.test.mjs`: 168/168 pass (`0` skipped with `DSH_HOST_REFERENCE_DIR=/tmp/dsh-host-0.3.0-rc.2/node_modules`); host-free `npm test`: 162 pass, 0 fail, 6 skipped.
  - All 6 installed-host smoke runs (`test/host-smoke.cjs`, `test/role-composition-smoke.cjs`, `test/model-switch-smoke.cjs`, `test/real-role-row-smoke.cjs`, `test/web-host-smoke.cjs`, and `OMDS_SYMLINK_ANCHOR=1 test/web-host-smoke.cjs`) passed against `/tmp/dsh-host-0.3.0-rc.2`.
  - Installed macOS `DeepSeek Harness.app` ASAR (`0.3.0-rc.2`): `dsh plugin add` (both local checkout link and packed `./npm-package` `.tgz` in isolated `DSH_HOME`) exited 0 with no compatibility warnings; all 5 ASAR smokes passed; isolated headless desktop boot with `argv[1]` at ASAR `dsh-desktop-host` loaded the `flash` preset config across `detectHostDshVersion`, `settings`, `agentPresets.select`, bundled skills, client bundle HTTP 200, and `/omds/profile-list`.
