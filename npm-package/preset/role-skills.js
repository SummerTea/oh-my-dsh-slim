// preset/role-skills.js — per-role skill allowlists via child-scope shadowing.
//
// DSH's `SkillRegistry` uses `ScopedLayers`: registrations on a child Agent's
// scope (`scopeOf(agent.ctx)`) shadow same-named skills from the preset or
// global layers, and `dsh-tool-skill` excludes any skill whose winning entry has
// `invocation.modelInvocable === false` (and ignores `/name` when
// `userInvocable === false`).
//
// Every allowlist except an unrestricted `*` mounts a child-scoped shadow
// provider that disables each inherited skill the list does not admit. Roles
// with no granted skills (`[]` or `['!*']`) also deny the `skill` tool, but that
// alone is not enough: the host's `/name` gesture path only checks
// `userInvocable`, so the shadow layer must hide every skill from it too.

export const ROLE_SKILL_FILTER_PROVIDER = 'omds-role-skill-filter';
export const SKILL_GRANT_PATTERN = /^!?(?:\*|[a-z0-9]+(?:-[a-z0-9]+)*)$/;

/** Whether a single token is a valid skill grant (`*`, `<name>`, or `!<name>` / `!*`). */
export function isSkillGrant(value) {
  return typeof value === 'string' && SKILL_GRANT_PATTERN.test(value);
}

/**
 * Validate a role or orchestrator `skills` allowlist array.
 * @param owner - role id or `'orchestrator'` for diagnostics.
 * @param skills - candidate allowlist value.
 */
export function validateSkillGrants(owner, skills) {
  if (skills === undefined) return;
  if (!Array.isArray(skills) || skills.some((entry) => !isSkillGrant(entry))) {
    throw new Error(
      'oh-my-dsh-slim: ' + owner + '.skills must be an array of skill names, "*", or "!name" exclusions',
    );
  }
}

/**
 * Whether `skillName` is admitted by `grants` (`!` exclusions always win).
 * @param skillName - skill identifier.
 * @param grants - list of grant tokens.
 */
export function skillAllowed(skillName, grants) {
  if (!Array.isArray(grants) || grants.length === 0) return false;
  let granted = false;
  for (const token of grants) {
    if (token === '!*' || token === '!' + skillName) return false;
    if (token === '*' || token === skillName) granted = true;
  }
  return granted;
}

/**
 * Whether a role's grant list can ever admit at least one skill.
 * When false, the role denies the `skill` tool outright.
 */
export function roleHasSkills(grants) {
  return Array.isArray(grants)
    && grants.length > 0
    && !grants.includes('!*')
    && grants.some((token) => typeof token === 'string' && token.length > 0 && !token.startsWith('!'));
}

/**
 * Whether a grant list admits every skill unconditionally (`*` with no exclusions).
 */
export function roleAllowsAllSkills(grants) {
  return Array.isArray(grants)
    && grants.includes('*')
    && !grants.some((token) => typeof token === 'string' && token.startsWith('!'));
}

/**
 * Install a child-scoped shadow provider on `agent.ctx` so only skills admitted
 * by `grants` remain invocable for that agent.
 *
 * Fail-closed on missing scope: registering on an unscoped context would write
 * into DSH's global skill layer and leak to unrelated sessions.
 *
 * @param agent - live agent whose `ctx` owns the child scope.
 * @param grants - resolved `skills` allowlist for this role.
 * @param scopeModule - `@deepseek-ai/dsh-scope` helpers (`scopeOf`, `scopeParentOf`).
 * @returns `'all' | 'unavailable' | 'filtered' | 'blocked'` — `'blocked'` means
 *   the grant list admits nothing and every inherited skill is hidden;
 *   `'unavailable'` means the host has no skills service at all (so there is no
 *   skill tool or `/name` gesture to guard).
 */
export function installSkillFilter(agent, grants, scopeModule) {
  if (roleAllowsAllSkills(grants)) return 'all';
  const skills = agent?.ctx?.get?.('skills') ?? agent?.ctx?.skills;
  if (!skills) return 'unavailable';
  if (typeof skills.registerProvider !== 'function' || typeof skills.snapshot !== 'function') {
    // A skills service we cannot shadow would leave the allowlist unenforced.
    throw new Error('oh-my-dsh-slim: refusing to run: the skills service cannot install a role skill filter');
  }
  const childScope = scopeModule?.scopeOf?.(agent.ctx);
  if (childScope === undefined) {
    throw new Error('oh-my-dsh-slim: refusing to install role skill filter on an unscoped agent context');
  }
  const rawParent = scopeModule?.scopeParentOf?.(childScope);
  const parentScope = rawParent === childScope ? undefined : rawParent;
  const snapshot = grants.slice();

  skills.registerProvider(() => ({
    name: ROLE_SKILL_FILTER_PROVIDER,
    async list(options = {}) {
      const inherited = await skills.snapshot({
        cwd: options.cwd,
        signal: options.signal,
        scope: parentScope,
      });
      const candidates = [];
      for (const summary of inherited.skills) {
        if (skillAllowed(summary.name, snapshot)) continue;
        candidates.push({
          name: summary.name,
          description: summary.description,
          invocation: { modelInvocable: false, userInvocable: false },
          source: summary.source,
          provider: ROLE_SKILL_FILTER_PROVIDER,
          rank: 0,
          locator: null,
        });
      }
      return { candidates, complete: inherited.complete };
    },
    async get() {
      return undefined;
    },
  }));
  return roleHasSkills(snapshot) ? 'filtered' : 'blocked';
}
