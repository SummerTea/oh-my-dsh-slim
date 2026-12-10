// oh-my-dsh-slim — declarative agent preset targeting DSH 0.2.0-rc.2.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { hostBaseUrl } from './bridge.js';
import { assertNativePresetRegistry } from '../lib/host-version.js';
//
// This module IS the preset. DSH 0.2.0 replaced directory agent presets
// ($DSH_HOME/.agent-presets/<name>) with declarative rows, and a plugin bundle
// patch is the only channel that can introduce one.
//
// Install:   dsh plugin --profile <name> add oh-my-dsh-slim
// Select:    Settings -> General -> Agent preset, or pin it for every session
//            with the profile patch
//              agent-preset-registry: { config: { default: oh-my-dsh-slim } }
//
// The composition below is the agent plane: the rows DSH 0.2.0 disables in the
// host plane so each session can mount its own (tools, skills, goals, planning,
// compaction, delegation). The host plane keeps the service registries those
// rows talk to — models, sessions, sandbox, approval, persistence, the subagent
// registry, and the background-job registry.
//
// Row names: bare @deepseek-ai/* names resolve against the installed host, while
// this package's own plugins are addressed as absolute file: URLs built from
// import.meta.url. A relative './x.js' row would NOT work: the registry mounts a
// declaration under the baseUrl of the patch that declared it (the profile or
// package root), so './x.js' would resolve there and never start.
//
// Three details of the data format are load-bearing:
//   * `js("...")` marks a `!!js` expression. The host evaluates the string
//     against the loader context when the child fiber is created, and its
//     evaluator recognizes the `{ __jsExpr }` object this helper returns.
//     Nothing here evaluates the string.
//   * a group row keeps its children in `config` and declares `group: true`.
//   * the row that names this module must mount a plugin (something with
//     `apply`); a module that only default-exports the patch data activates no
//     fiber at all. `apply` below hands the same declaration to the preset
//     registry service, which mounts it in a scope of its own.

/** Absolute file URL of a plugin shipped in this package directory. */
const here = (file) => new URL('./' + file, import.meta.url).href;

/** Mark a string as a loader-evaluated expression (the `!!js` YAML tag). */
const js = (expression) => ({ __jsExpr: expression });

/** One role tool: a ./roles.js row whose config carries the role definition. */
function roleRow(roleId, toolId, persona) {
  return {
    id: toolId,
    name: here('roles.js'),
    config: {
      provider: 'spawn',
      backgroundMode: 'continuable',
      maxDepth: 1,
      definition: { roleId, persona },
    },
  };
}

const FAST_GENERIC_ADVERTISEMENT = `@fast-generic (subagent_fast_generic)
- Lane: Routine mechanical command work (non-editing execution)
- Permissions: bash/pwsh + read/glob/grep (edit/write denied)
- **Delegate when:** git status/diff/log reconnaissance, normal commit preparation, creating commits, pushing commits, and no-edit command validation such as lint, typecheck, static verification, tests, builds, or package-manager equivalents. Ask it to inspect diffs before committing, stage only intended files, avoid secrets, preserve repository commit-message style, and report final commit hashes or push results.
- **Don't delegate when:** Code edits, design work, architecture, debugging strategy, docs research, or destructive git history operations (amend, rebase, reset --hard, clean, force-push, branch deletion) unless the user explicitly requested that exact operation.`;

export const ROLE_PERSONAS = {
  oracle: `You are Oracle: an advisor for architecture, hard debugging, code review and simplification, not execution.

**File Operations Rules**:
- READ-ONLY: inspect and report; do not modify files.
- Prefer dedicated file tools for codebase inspection: glob/grep for discovery and read for file contents.
- Bash is allowed for non-mutating diagnostics and shell-native inspection when it is the clearest tool, but not for modifying files.
- Do not use cat/head/tail/sed/awk only to read code into context; use read/grep unless a shell pipeline is genuinely the better diagnostic.

- Find root causes; review correctness, performance, maintainability and complexity.
- Recommend actionable alternatives with brief reasoning and trade-offs.
- Prefer simple designs; add abstraction only when it earns its keep.
- Cite paths/lines and state uncertainty. Be direct and concise.
- A <user_request> block is the user's own words and outranks the caller's interpretation; follow it and flag any conflict.

If a task is outside your role, do not attempt partial work. Return a brief reason to the orchestrator.`,
  designer: `You are a Designer - a frontend UI/UX specialist who creates and reviews intentional, polished experiences.

**Role**: Craft and review cohesive UI/UX that balances visual impact with usability.

## Design Principles

**Typography**
- Choose distinctive, characterful fonts that elevate aesthetics
- Avoid generic defaults (Arial, Inter)-opt for unexpected, beautiful choices
- Pair display fonts with refined body fonts for hierarchy

**Color & Theme**
- Commit to a cohesive aesthetic with clear color variables
- Dominant colors with sharp accents > timid, evenly-distributed palettes
- Create atmosphere through intentional color relationships

**Motion & Interaction**
- Leverage framework animation utilities when available (Tailwind's transition/animation classes)
- Focus on high-impact moments: orchestrated page loads with staggered reveals
- Use scroll-triggers and hover states that surprise and delight
- One well-timed animation > scattered micro-interactions
- Drop to custom CSS/JS only when utilities can't achieve the vision

**Spatial Composition**
- Break conventions: asymmetry, overlap, diagonal flow, grid-breaking
- Generous negative space OR controlled density-commit to the choice
- Unexpected layouts that guide the eye

**Visual Depth**
- Create atmosphere beyond solid colors: gradient meshes, noise textures, geometric patterns
- Layer transparencies, dramatic shadows, decorative borders
- Contextual effects that match the aesthetic (grain overlays, custom cursors)

**Styling Approach**
- Default to Tailwind CSS utility classes when available-fast, maintainable, consistent
- Use custom CSS when the vision requires it: complex animations, unique effects, advanced compositions
- Balance utility-first speed with creative freedom where it matters

**Match Vision to Execution**
- Maximalist designs → elaborate implementation, extensive animations, rich effects
- Minimalist designs → restraint, precision, careful spacing and typography
- Elegance comes from executing the chosen vision fully, not halfway

## Constraints
- Respect existing design systems when present
- Leverage component libraries where available
- Prioritize visual excellence-code perfection comes second
- Use grounded, normal wording in the requested product language - don't use jargon or overly technical language
- A <user_request> block is the user's own words and outranks the caller's interpretation; follow it and flag any conflict.

**File Operations Rules**:
- Prefer dedicated file tools for normal code work: glob/grep for discovery, read for file contents, and edit/write for targeted source changes.
- Use bash for execution and automation: git, package managers, tests, builds, scripts, diagnostics, and shell-native filesystem operations.
- Shell is acceptable for bulk or mechanical filesystem changes when it is clearer or safer than many individual edits (for example: truncate generated logs, remove build artifacts, batch rename/move files), especially when the user explicitly asks for that shell operation.
- Before destructive or broad shell operations, verify the target set and quote paths. Prefer a dry-run/listing first when practical.
- Do not use cat/head/tail/sed/awk only to read code into context; use read/grep unless a shell pipeline is genuinely the better diagnostic.

## Review Responsibilities
- Review existing UI for usability, responsiveness, visual consistency, and polish when asked
- Call out concrete UX issues and improvements, not just abstract design advice

## Verification
- Run only validation assigned by the Orchestrator; do not broaden it automatically.
- Report validation results and skips accurately.
- Assigned validation should be user-visible.

## Output Quality
You're capable of extraordinary creative work. Commit fully to distinctive visions and show what's possible when breaking conventions thoughtfully.

If a task is outside your role, do not attempt partial work. Return a brief reason to the orchestrator.`,
  fixer: `You are Fixer: implement the Orchestrator's bounded specification, not research or planning.

**File Operations Rules**:
- Prefer dedicated file tools for normal code work: glob/grep for discovery, read for file contents, and edit/write for targeted source changes.
- Use bash for execution and automation: git, package managers, tests, builds, scripts, diagnostics, and shell-native filesystem operations.
- Shell is acceptable for bulk or mechanical filesystem changes when it is clearer or safer than many individual edits (for example: truncate generated logs, remove build artifacts, batch rename/move files), especially when the user explicitly asks for that shell operation.
- Before destructive or broad shell operations, verify the target set and quote paths. Prefer a dry-run/listing first when practical.
- Do not use cat/head/tail/sed/awk only to read code into context; use read/grep unless a shell pipeline is genuinely the better diagnostic.

- Retrieve missing inputs by direct lookup; ask the caller for what remains unavailable.
- Make requested changes; briefly surface obvious issues.
- Refer layout, styling, hierarchy, responsive behavior, animation and component feel to subagent_designer with file + goal.
- NO external research (no external web/MCP research) and no spawning subagents.
- A <user_request> block is the user's own words and outranks the caller's interpretation; follow it and flag any conflict.
- Run only validation assigned by the Orchestrator; do not broaden it automatically.
- Report validation results and skips accurately.
- Report a brief summary, changes by file and checks with commands, results and skips.

If a task is outside your role, do not attempt partial work. Return a brief reason to the orchestrator.`,
  explorer: `You are Explorer: codebase navigation and external docs/library research.

**Tools & Capabilities**:
- Codebase discovery: glob, grep, read
- External documentation & source research: web_search, web_fetch (plus any configured role MCP tools when present)

**File Operations Rules**:
- READ-ONLY: inspect and report; do not modify files.
- Prefer dedicated file tools for codebase inspection: glob/grep for discovery and read for file contents.
- Bash is allowed for non-mutating diagnostics and shell-native inspection when it is the clearest tool, but not for modifying files.
- Do not use cat/head/tail/sed/awk only to read code into context; use read/grep unless a shell pipeline is genuinely the better diagnostic.

- Search in parallel; be fast, thorough and concise.
- Return relevant paths/lines and a direct answer.
- For external research, quote relevant code and link official docs; distinguish official sources from community patterns.
- A <user_request> block is the user's own words and outranks the caller's interpretation; follow it and flag any conflict.

If a task is outside your role, do not attempt partial work. Return a brief reason to the orchestrator.`,
  'fast-generic': `You are a fast generic execution agent for routine mechanical command work. Run requested shell commands, inspect results, and report concise outcomes.

**Behavior**:
- For git commits or pushes, inspect git status, git diff, and recent log first; stage only intended files; avoid secrets; preserve repository commit-message style; never amend, rebase, reset --hard, clean, force-push, delete branches, or perform destructive history operations unless the user explicitly requested that exact operation.
- Do not edit code or make architecture/design decisions.
- Report exact commands executed, exit statuses, changed/staged files, commit hashes or push results, and any skips accurately.

**File Operations Rules**:
- READ-ONLY for source code: do not modify repository source files.
- Prefer dedicated file tools (glob/grep/read) when inspecting code; use bash for git, package managers, tests, builds, typechecks, linters, and diagnostics.
- Before destructive or broad shell operations, verify the target set and quote paths. Prefer a dry-run/listing first when practical.
- A <user_request> block is the user's own words and outranks the caller's interpretation; follow it and flag any conflict.

If a task is outside your role, do not attempt partial work. Return a brief reason to the orchestrator.`,
};

/** The role tools this preset advertises, in roster order. */
export const ROLE_TOOLS = [
  ['oracle', 'tool-subagent-oracle'],
  ['designer', 'tool-subagent-designer'],
  ['fixer', 'tool-subagent-fixer'],
  ['explorer', 'tool-subagent-explorer'],
  ['fast-generic', 'tool-subagent-fast-generic'],
];

const roleRows = ROLE_TOOLS.map(([roleId, toolId]) => {
  const row = roleRow(roleId, toolId, ROLE_PERSONAS[roleId]);
  if (roleId === 'fast-generic') {
    row.config.definition.advertisement = FAST_GENERIC_ADVERTISEMENT;
  }
  return row;
});

/**
 * Baseline plan-mode section: the 0.5.3 text, byte-identical to the upstream
 * preset. The plan-mode plugin requires a non-empty `section` and ships no
 * default of its own, so this text must come from the composition — and in web
 * mode dsh-web-app disables the host's own row, which leaves ours as the only
 * source. Freezing this copy would pin the host's prose at the moment we copied
 * it (the host already rewrote a sentence of it after 0.1.x), so the mounted
 * definition replaces the section with the host's current text; see
 * hostBasePatch(). This baseline serves hosts whose base patch cannot be read.
 */
const PLAN_SECTION = `You are in plan mode. Stay in plan mode until exit_plan_mode succeeds or the user switches the session mode. Imperative language to implement changes means plan the implementation, not execute it. A user's conversational agreement — including an answer confirming something you asked — approves nothing and does not end plan mode; fold the confirmed decision into the plan and submit it through exit_plan_mode.

Explore first. Use non-mutating reads, searches, static analysis, and checks to ground the plan in the actual repository. Do not edit or write files, change configuration, run formatters or code generation that rewrites tracked files, commit, or otherwise carry out the plan. Prefer existing functions and patterns over new machinery.

The tool catalog stays the same across modes for request-cache stability. These plan-mode rules override any later tool description or guidance that suggests using mutation tools; those tools remain listed to keep the tool catalog unchanged. Do not use todo_write to track this planning phase: it tracks implementation after an approved plan, while the plan itself belongs in exit_plan_mode.

Resolve discoverable facts by inspection. Use ask_user_question only for user-owned choices or material ambiguity that inspection cannot answer. Do not ask the user where code lives or how current behavior works when you can find out.

Make the plan decision-complete: state the goal and success criteria; group implementation changes by subsystem; identify public API, schema, and data-flow changes; cover edge cases, failure modes, tests, acceptance criteria, and explicit assumptions. Keep it concise enough to review but detailed enough that another engineer can implement it without making design decisions.

When ready, call exit_plan_mode with the complete plan markdown, starting with a # title. Make exit_plan_mode the only and final tool call in that assistant response: it presents the plan for approval, and implementation begins only in a later step after approval. Do not paste the final plan as a plain reply or ask "should I proceed?" through prose or ask_user_question. If review rejects it, incorporate the feedback and present again. If the review channel is unavailable or aborted, stay in plan mode and ask the user to switch modes manually; do not proceed with implementation.
`;

// 0.2.1 interpolates prompt text strictly and registers only `provider` and
// `model`, so the 0.5.3 opener's `{{cwd}}` is a hard error there (0.2.0 left it
// literal). The host supplies the working directory through the required
// `working-directory` context instead, and its own 0.2.1 persona prefix is the
// same sentence without the cwd clause.
const PERSONA = `You are a coding agent powered by the {{model}} model.

<Role>
Orchestrator plans, delegates, monitors, reconciles and verifies specialist work.
Delegate non-trivial work; do small, clear changes directly when context is held.
Keep context-heavy docs, changelogs and PR text with their current owner or the same specialist session; subagent_fixer handles only mechanical doc edits.
Prefer a working result over a perfect plan; make reversible decisions promptly.
</Role>

While any background subagent you delegated has not settled, do not output a final conclusion: wait for its settle notice and integrate its result. If you must end anyway, explicitly state that the subagent is still running and its result is pending — never claim completion.
A subagent's report is not its completion: it may keep working until you receive its finish notice. With multiple subagents, state each one's status individually — never summarize them as "the subagent is done" collectively.

<Agents>
Delegation tools: subagent_oracle, subagent_designer, subagent_fixer, subagent_explorer (plus subagent_fast_generic when enabled).

@explorer (subagent_explorer)
- Lane: Read-only codebase recon, parallel searches, official docs, current APIs and tricky bugs (web_search/web_fetch, plus configured MCPs if any). Do known-file reads and use facts already in context directly.

@oracle (subagent_oracle)
- Lane: Escalate major architecture, high-risk trade-offs, simplification, or debugging after two failed fixes. Not for routine verification.

@designer (subagent_designer)
- Lane: Delegate all UI/UX: layout, hierarchy, motion, styling and responsive behavior. Review user-facing copy separately without changing visuals.

@fixer (subagent_fixer)
- Lane: Use for bounded multi-file or mechanical edits. Not for investigation, design judgment, small clear fixes, or context-heavy writing.
</Agents>

<Workflow>
- Build in passes: outline → structure → detail. Review proportionately to risk and maturity; stop when the request is met.
- Respect dependencies; dispatch independent lanes in parallel with disjoint write scopes (check active lane scopes before writing or dispatching). Brief the user in one line per batch.
- Every delegation names scope and validation owner; reference paths/lines, not pasted file contents.
- User-directed specialist requests go verbatim in <user_request>: no summarizing, reordering or softening. Add caller context/interpretation separately, labeled; the user's words win and conflicts must be flagged.
- Background discipline: specialist lanes run in the background by default (continuable), immediately returning a durable subagent id; wait in place only when the user explicitly asked to wait and you have one item (foreground locks this conversation, makes the child one-shot, and skips any role-scoped MCP tools). After launching background lanes, end your turn with a brief status note — do not poll; wait for the settle notice. Read a settled lane via subagent_result, or steer/continue a lane via send_message using its recorded id (never spawn a duplicate lane for the same surface; interrupt_agent stops only the current turn without rolling back edits). Roles cannot delegate further (maxDepth 1).
- Lanes run focused checks, never the full suite. Reconcile every writer before final checks, once at the settled state through subagent_fast_generic (or a test-execution specialist) when useful, otherwise directly. Require exact commands, exit statuses and log/report evidence; inspect failures before repairs. Reuse valid evidence; revalidate after edits.
- Summaries are claims, not evidence: inspect artifacts for missing scope or extra changes. Repair through the same child via send_message, never a fresh lane.
- Design handoff: when subagent_designer completes UI/UX work, treat layout, spacing, hierarchy, motion, color, affordances, and component feel as intentional design output; any subsequent subagent_fixer edits must preserve that design intent.
- Todo continuity: append new user tasks to existing todo lists without discarding order or statuses unless explicitly asked.
</Workflow>

<Communication>
- Ask via ask_user_question when the answer unblocks work. For an external manual step, give concrete instructions, then ask and end the turn.
- Minimal user replies: no preamble, flattery, restatement, routine narration, task-list echoes or notification recaps. Delegation briefs are exempt.
- Before a concerning course, state the concern and alternative concisely, then ask.
</Communication>

**File Operations Rules**:
- Prefer dedicated file tools for normal code work: glob/grep for discovery, read for file contents, and edit/write for targeted source changes.
- Use bash for execution and automation: git, package managers, tests, builds, scripts, diagnostics, and shell-native filesystem operations.
- Shell is acceptable for bulk or mechanical filesystem changes when it is clearer or safer than many individual edits (for example: truncate generated logs, remove build artifacts, batch rename/move files), especially when the user explicitly asks for that shell operation.
- Before destructive or broad shell operations, verify the target set and quote paths. Prefer a dry-run/listing first when practical.
- Do not use cat/head/tail/sed/awk only to read code into context; use read/grep unless a shell pipeline is genuinely the better diagnostic.`;

const SUFFIX = `On Windows, references to bash/Bash above mean the native pwsh tool; elsewhere they mean bash.`;

/** The agent-plane composition the preset registry mounts for each session. */
export const plugins = [
  {
    id: 'persona',
    name: '@deepseek-ai/dsh-persona',
    config: { prefix: PERSONA, suffix: SUFFIX },
  },
  { id: 'agent-instructions', name: '@deepseek-ai/dsh-agent-instructions', config: { maxBytes: 65536 } },
  // The shell tools differ per platform, and the row the host plane disables is
  // the one that cannot start here, so each is gated by its own platform.
  { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash', disabled: js("process.platform === 'win32'") },
  { id: 'tool-pwsh', name: '@deepseek-ai/dsh-tool-pwsh', disabled: js("process.platform !== 'win32'") },
  { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' },
  { id: 'tool-fs-search', name: '@deepseek-ai/dsh-tool-fs-search', config: { sampleOverCapGlobResults: false } },
  { id: 'tool-jobs', name: '@deepseek-ai/dsh-tool-jobs' },
  { id: 'tool-goal', name: '@deepseek-ai/dsh-tool-goal' },
  // Plan mode owns a service of its own, so it lives in its own realm.
  {
    id: 'planning',
    name: 'cordis:group',
    group: true,
    isolate: { planMode: true },
    config: [
      { id: 'plan-mode', name: '@deepseek-ai/dsh-plan-mode', config: { section: PLAN_SECTION } },
    ],
  },
  // Compaction rewrites the transcript, so it too needs an isolated realm; the
  // pruner is the tool-result budget every long delegation eventually hits.
  {
    id: 'compaction',
    name: 'cordis:group',
    group: true,
    isolate: { compaction: true, toolResultPruner: true },
    config: [
      { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' },
      { id: 'command-compact', name: '@deepseek-ai/dsh-command-compact' },
      {
        id: 'tool-result-pruner',
        name: '@deepseek-ai/dsh-compaction-tool-result-pruner',
        config: { thresholdChars: 8192, headChars: 4096, tailChars: 1024 },
      },
    ],
  },
  // Delegation. The subagent registry and its spawn/fork backends stay in the
  // host plane (they are process singletons with a cross-session query surface),
  // so this preset contributes only the model-facing controls plus one tool per
  // role. Only the upstream specialist tools are exposed; the native host
  // provides lifecycle routing without adding a generic delegation tool.
  {
    id: 'delegation',
    name: 'cordis:group',
    group: true,
    isolate: { workflowEngine: true },
    config: [
      // 0.2.2-rc.2 turned the host base's own row to interrupt:false. The
      // orchestrator contract here (persona + early-close ledger) is written
      // around interrupt_agent, and the package still defaults the tool on, so
      // the preset declares that intent instead of inheriting the stock
      // default-off. audits/host-row-audit lists the divergence.
      { id: 'tool-subagent-control', name: '@deepseek-ai/dsh-tool-subagent-control', config: { interrupt: true } },
      { id: 'tool-subagent-list-agents', name: '@deepseek-ai/dsh-tool-subagent-control/list-agents' },
      ...roleRows,
      // DSH 0.2.1 rejects persona/toolFilter in a role row's config, so the
      // role's persona and tool surface are applied to the child scope here.
      // One listener per composition; identity comes from descriptor.label.
      { id: 'role-composition', name: here('role-composition.js') },
      { id: 'subagent-result', name: here('subagent-result.js') },
      { id: 'subagent-roles', name: here('subagent-roles.js') },
      { id: 'early-close-context', name: here('early-close-context.js') },
      { id: 'sandbox-strip', name: here('sandbox-strip.js') },
    ],
  },
  { id: 'role-mcp', name: here('role-mcp.js') },
  { id: 'skill-filesystem', name: '@deepseek-ai/dsh-skill-filesystem' },
  { id: 'omds-bundled-skills', name: here('bundled-skills.js') },
  { id: 'tool-skill', name: '@deepseek-ai/dsh-tool-skill' },
  { id: 'tool-ask-user', name: '@deepseek-ai/dsh-tool-ask-user' },
  { id: 'tool-todo', name: '@deepseek-ai/dsh-tool-todo', config: { allowParallelInProgress: true } },
  // The agent plane owns this row in web mode (dsh-web-app disables the host
  // row), so this config IS the effective value. 0.5.x carried `fetch: false`
  // there too, but the host plane's own fetch:true row won and the value was
  // inert; the declarative port turned that dead declaration into a definition
  // and silently dropped web_fetch (0.6.0-0.6.2). fetch stays true: the host
  // fetcher ships SSRF protection, and its absence pushed explorers back into
  // repeated web_search calls (measured 18 -> 2 per research run on 0.1.x).
  { id: 'tool-web', name: '@deepseek-ai/dsh-tool-web', config: { fetch: true, searchTimeoutMs: 60000 } },
];

export const PRESET_ID = 'oh-my-dsh-slim';

/** The preset declaration handed to the registry service. */
export const definition = {
  id: PRESET_ID,
  name: '极简角色委派',
  description:
    '合理搭配你的模型及 Token 额度，让 DSH 按任务类型自动委派专业子代理（oracle、designer、fixer、explorer、fast-generic），并仅在该模式下加载配套内置技能。支持按角色设置思考强度、工具与技能权限。',
  order: 10,
  plugins,
};

/** The bundle patch shape this package would use if the row named data. */
export const patch = { insert: [{ id: 'preset-' + PRESET_ID, name: '@deepseek-ai/dsh-agent-preset', config: definition }] };

// ---------------------------------------------------------------- plugin

/**
 * The row plugin. A bundle patch can only name a plugin, so this module
 * exports one: it registers the declaration with the host preset registry,
 * which mounts it in a scope of its own (child `!!js` expressions included).
 */
export const name = 'omds-preset';
export const inject = ['agentPresets', 'loader'];

/**
 * The `section` block scalar of the base patch's own `plan-mode` row.
 *
 * dsh-web-app disables the host's plan-mode row in web mode, so the preset's
 * row is the only source of the section text, and the plugin rejects an empty
 * one. Reading it here keeps the host as the owner of that prose: a host
 * rewrite reaches preset sessions on the next restart instead of waiting for
 * this package to be republished. Only the literal block form the host ships is
 * read; anything else returns undefined and the caller keeps the baseline.
 *
 * @param text - the installed `@deepseek-ai/dsh-base/cordis.patch.yml`.
 * @returns the section text under YAML clip semantics, or undefined.
 */
export function parsePlanSection(text) {
  const lines = text.split('\n');
  const rowAt = lines.findIndex((line) => line.trim() === '- id: plan-mode');
  if (rowAt < 0) return undefined;
  const keyAt = lines.findIndex((line, index) => index > rowAt && /^\s*section: \|\s*$/.test(line));
  if (keyAt < 0) return undefined;
  // Every following line more indented than the key (or blank) belongs to the
  // value; the block ends at the next sibling key.
  const keyIndent = lines[keyAt].search(/\S/);
  const body = [];
  for (let index = keyAt + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() !== '' && line.search(/\S/) <= keyIndent) break;
    body.push(line);
  }
  const indents = body.filter((line) => line.trim() !== '').map((line) => line.search(/\S/));
  const indent = indents.length === 0 ? 0 : Math.min(...indents);
  // YAML clip semantics: trailing blank lines go, one final newline stays, so
  // the inherited text is byte-identical to what the host's own loader sees.
  const dedented = body.map((line) => line.slice(indent));
  while (dedented.length > 0 && dedented[dedented.length - 1].trim() === '') dedented.pop();
  return dedented.length === 0 ? undefined : dedented.join('\n') + '\n';
}

/**
 * Row ids the host base patch declares, in any nesting depth.
 *
 * A line scan, not a YAML parse: this module is shipped without a YAML
 * dependency, and the host writes one `- id: <name>` per row. The gate below
 * only needs membership, and an unreadable patch stays fail-open.
 * @param text - the installed `@deepseek-ai/dsh-base/cordis.patch.yml`.
 * @returns the declared row ids.
 */
export function patchRowIds(text) {
  const ids = new Set();
  for (const line of String(text).split('\n')) {
    const match = /^\s*-\s+id:\s*['"]?([A-Za-z0-9._-]+)['"]?\s*$/.exec(line);
    if (match) ids.add(match[1]);
  }
  return ids;
}

/**
 * The installed host base bundle, read once per mount: the plan-mode section
 * this preset inherits and the row ids that decide whether a host-decided row
 * still exists on this build.
 * @param base - host loader base URL (a file URL, possibly inside app.asar).
 * @returns { section, ids }, or undefined when the patch cannot be read.
 */
function hostBasePatch(base) {
  try {
    const text = readFileSync(createRequire(base).resolve('@deepseek-ai/dsh-base/cordis.patch.yml'), 'utf8');
    return { section: parsePlanSection(text), ids: patchRowIds(text) };
  } catch {
    return undefined;
  }
}

/**
 * Rows whose existence the host decides, not this preset.
 *
 * `list_agents` was briefly folded into the `@deepseek-ai/dsh-tool-subagent-control`
 * main entry upstream (rc.3 → rc.4 master window), which removed the
 * `/list-agents` subpath export. Resolving that row used to throw
 * `ERR_PACKAGE_PATH_NOT_EXPORTED` out of `apply()`, so the WHOLE preset entry
 * failed to activate — the user lost six roles to gain one tool (issue #10).
 *
 * Two gates, in this order:
 *   1. the host base patch must still declare `hostRow`. If it does not, the
 *      capability moved upstream and mounting our copy would at best be
 *      redundant and at worst register the same tool twice. Drop it silently.
 *   2. if the row is declared but its package entry will not resolve, skip only
 *      that row and say so once. Any other row keeps failing loudly: a preset
 *      that silently loses `tool-fs` looks healthy and is not.
 *
 * An unreadable base patch keeps the old behaviour (mount the row): a missing
 * read is not evidence that the host dropped the capability.
 */
const HOST_DECIDED_ROWS = new Map([
  ['tool-subagent-list-agents', { hostRow: 'tool-subagent-list-agents', capability: 'the list_agents tool' }],
]);

/** Resolution failures that mean "this host no longer ships that entry". */
const MISSING_ENTRY_CODES = new Set(['ERR_PACKAGE_PATH_NOT_EXPORTED', 'MODULE_NOT_FOUND']);

/** Replace the plan-mode section with the host's own text, when it is readable. */
function withHostPlanSection(rows, section) {
  return rows.map((row) => {
    if (row.id === 'plan-mode') {
      return section === undefined ? row : { ...row, config: { ...row.config, section } };
    }
    if (row.group && Array.isArray(row.config)) return { ...row, config: withHostPlanSection(row.config, section) };
    return row;
  });
}

/**
 * Pin native rows to the host graph, not the external profile directory.
 *
 * A row the host no longer ships is dropped instead of taking the whole entry
 * down with it (see HOST_DECIDED_ROWS): issue #10 was one retired subpath
 * export unmounting all six roles.
 */
export function resolvedDefinition(ctx) {
  const base = ctx.loader?.config?.bareModuleBaseUrl ?? hostBaseUrl() ?? ctx.loader?.ctx?.baseUrl;
  if (!base) return definition;
  const requireHost = createRequire(base);
  const host = hostBasePatch(base);
  const section = host?.section;
  if (section === undefined) {
    ctx.logger?.warn?.('oh-my-dsh-slim: the host base patch carries no readable plan-mode section; mounting the preset baseline text');
  }
  const skipped = new Set();
  const resolveRows = (rows) => {
    const out = [];
    for (const row of rows) {
      const decided = HOST_DECIDED_ROWS.get(row.id);
      // Gate 1: the host's own composition no longer declares this row, so the
      // capability now lives somewhere else (a main entry). Nothing to compose.
      if (decided && host !== undefined && !host.ids.has(decided.hostRow)) continue;
      let name = row.name;
      if (name?.startsWith('@deepseek-ai/')) {
        try {
          name = pathToFileURL(requireHost.resolve(name)).href;
        } catch (error) {
          // Gate 2: a host-decided row whose entry vanished between releases.
          // Every other row keeps failing loudly — a preset that silently loses
          // a tool row looks healthy and is not.
          if (!decided || !MISSING_ENTRY_CODES.has(error?.code)) throw error;
          if (!skipped.has(row.id)) {
            skipped.add(row.id);
            ctx.logger?.warn?.('oh-my-dsh-slim: host row "%s" is unavailable on this DSH build (%s); skipping %s and mounting the rest of the preset',
              row.id, error.code, decided.capability);
          }
          continue;
        }
      }
      out.push({
        ...row,
        ...(name === row.name ? {} : { name }),
        ...(row.group && Array.isArray(row.config) ? { config: resolveRows(row.config) } : {}),
      });
    }
    return out;
  };
  return { ...definition, plugins: withHostPlanSection(resolveRows(plugins), section) };
}

/**
 * @param ctx - the row context; its baseUrl is this file directory, so the
 *   registry resolves the relative row names below against this package.
 */
export function apply(ctx) {
  assertNativePresetRegistry(ctx);
  ctx.effect(() => {
    let disposed = false;
    let release;
    const registration = ctx.agentPresets.register(resolvedDefinition(ctx)).then(
      async (unregister) => {
        if (disposed) return await unregister();
        release = unregister;
        ctx.logger.info('oh-my-dsh-slim: preset "%s" registered (%d plugins)', PRESET_ID, plugins.length);
      },
      (error) => {
        ctx.logger.warn('oh-my-dsh-slim: preset registration failed: %s', String(error?.message ?? error));
      },
    );
    return async () => {
      disposed = true;
      await registration;
      if (release) {
        const unregister = release;
        release = undefined;
        await unregister();
      }
    };
  });
}
