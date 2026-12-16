// role-composition.js — apply a role's persona, tool surface, and skill
// allowlist to an agent scope.
//
// DSH 0.2.1 removed `persona`/`toolFilter` from the subagent tool config and
// rejected both outright: a child's composition is a preset now, and the tool
// may only name one. This module replays the two calls the host itself used to
// make for us (0.2.0 `applyChildComposition`, 0.2.1 `applyChildOverrides`), on
// the child's own scope, at `agent/created`:
//
//   agent.ctx.systemPrompt.section({ name: 'deployment:persona-prefix',
//                                     order: getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') })
//   agent.ctx.tools.restrict(filter)
//
// It also installs per-role skill allowlists via child-scope shadowing
// (`role-skills.js`) for both specialists with granted skills and narrowed
// orchestrator configurations.
//
// Identity comes from `subagent/descriptor.label` (written inside the host's
// setup(), before `agent/created`). The role tool wrapper prefixes the label
// with "<roleId> · ", so the same read works for a live child and for a cold
// resume after a restart. The persona marker remains a fallback.
//
// Failure policy: a missing/duplicate persona section is cosmetic and fails
// open; a failed `restrict` or `installSkillFilter` is a permission boundary
// and fails closed — the host's creation announcement rejects, so the
// delegation fails instead of leaving an unconstrained child running.

import { hostImport } from './bridge.js';
import { loadConfig, bindProfileContext } from './config.js';
import { ROLE_PERSONAS } from './preset.js';
import { installSkillFilter, roleHasSkills } from './role-skills.js';
import {
  ROLE_TABLE, composeRolePersona, effectiveRoleFilter, fitFilterToKnown, isSubagent, roleIdForAgent,
} from './roles.js';

export const name = 'omds-role-composition';
export const inject = ['loader'];

/** Agents whose composition has already been installed on this exact instance. */
const applied = new WeakSet();

/**
 * The section/tool-filter a role's child should receive, derived from the same
 * user configuration `resolveRole()` uses. Kept as a thin wrapper around
 * `effectiveRoleFilter` so both paths can never disagree on the boundary.
 * @param roleId - the role id whose child is being composed.
 * @param roleConfig - one role entry from the merged configuration.
 * @param definition - the row's `definition` block, when available.
 * @returns a tool filter, or undefined when the role is unrestricted.
 */
export function roleFilter(roleId, roleConfig = {}, definition = {}) {
  return effectiveRoleFilter(roleId, roleConfig, definition);
}

function normalizeScopeModule(scopeOrFn) {
  if (typeof scopeOrFn === 'function') return { scopeOf: scopeOrFn };
  return scopeOrFn ?? {};
}

/**
 * Shape a role's tool filter for the host's `ToolsService.restrict()` contract.
 * DSH 0.2.x exposes `tools.view(scope).restrictableNames` and rejects any
 * unoffered name in `allow` or `deny`. DSH 0.3+ drops `view()`: `deny`
 * accepts any name except reserved `run_code` (so unoffered/dynamic tools stay
 * denied), while `allow` must be filtered to inherited restrictable names
 * (`tools.names(scope).restrictable`, or `tools.getAll()` on simpler mocks when
 * not collapsed to `run_code`).
 */
export function fitRoleRestriction(filter, tools, agent, scopeOrFn) {
  if (filter === undefined) return undefined;
  const scopeModule = normalizeScopeModule(scopeOrFn);
  const agentScope = scopeModule.scopeOf?.(agent?.ctx);
  if (typeof tools?.view === 'function') {
    const known = tools.view(agentScope)?.restrictableNames;
    return fitFilterToKnown(filter, known);
  }
  let knownAllow;
  if (filter.allow !== undefined) {
    if (typeof tools?.names === 'function') {
      const restrictable = tools.names(agentScope)?.restrictable;
      if (restrictable !== undefined) knownAllow = new Set(restrictable);
    } else if (typeof tools?.getAll === 'function') {
      try {
        const listed = tools.getAll(agent) ?? tools.getAll(agentScope) ?? [];
        const names = new Set(listed.map((tool) => tool?.name).filter(Boolean));
        if (!(names.size === 1 && names.has('run_code'))) knownAllow = names;
      } catch (error) {
        if (error?.code !== 'TOOL_REGISTRY_UNAVAILABLE') throw error;
      }
    }
  }
  const allow = filter.allow === undefined
    ? undefined
    : (knownAllow === undefined
        ? filter.allow.filter((name) => name !== 'run_code')
        : filter.allow.filter((name) => name !== 'run_code' && knownAllow.has(name)));
  const deny = filter.deny === undefined
    ? undefined
    : filter.deny.filter((name) => name !== 'run_code');
  return {
    ...(allow === undefined ? {} : { allow }),
    ...(deny === undefined ? {} : { deny }),
  };
}

/**
 * Install role composition (and per-role skill filtering) on one agent.
 * Exported for tests and the smoke harness.
 * @param agent - the live agent (top-level orchestrator or delegated child).
 * @param ctx - a context in the preset composition (for configuration/logging).
 * @param scopeOrFn - `@deepseek-ai/dsh-scope` module or legacy `scopeOf` helper.
 * @returns 'ok', 'skipped', or throws when a boundary restriction fails.
 */
export async function composeChild(agent, ctx, scopeOrFn) {
  if (!agent || applied.has(agent)) return 'skipped';
  const scopeModule = normalizeScopeModule(scopeOrFn);
  const composition = scopeModule.scopeOf?.(ctx);
  if (composition !== undefined && typeof scopeModule.scopeChainOf === 'function') {
    const agentScope = scopeModule.scopeOf?.(agent.ctx);
    if (agentScope === undefined || !scopeModule.scopeChainOf(agentScope).includes(composition)) {
      return 'skipped';
    }
  }

  if (!isSubagent(agent)) {
    const preset = loadConfig(ctx);
    const orchSkills = preset.orchestrator?.skills;
    applied.add(agent);
    if (orchSkills !== undefined) {
      if (!roleHasSkills(orchSkills)) {
        const tools = agent.ctx.get?.('tools') ?? agent.ctx.tools;
        const fitted = fitRoleRestriction({ deny: ['skill'] }, tools, agent, scopeModule);
        if ((fitted?.deny?.length ?? 0) > 0) tools.restrict(fitted);
      }
      // Also shadows the `/name` gesture path, which ignores tool restrictions.
      installSkillFilter(agent, orchSkills, scopeModule);
    }
    return 'ok';
  }

  const roleId = roleIdForAgent(agent);
  if (roleId === undefined || ROLE_TABLE[roleId] === undefined) return 'skipped';
  const preset = loadConfig(ctx);
  const roleConfig = preset.roles[roleId] ?? {};
  // `enabled` gates whether the delegation TOOL is mounted, not what an
  // already-mounted tool may create. A session that still holds a tool from an
  // older generation (the user disabled the role mid-session) must not produce
  // an unconstrained child: skipping here was a fail-open permission hole.
  applied.add(agent);

  const section = composeRolePersona(roleId, ROLE_PERSONAS[roleId], roleConfig.personaAppend, undefined);
  try {
    agent.ctx.systemPrompt.section({
      name: 'deployment:persona-prefix',
      order: agent.ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
      // The composed persona is literal text (user personaAppend included);
      // interpolating it would make an unknown {{var}} abort the child turn on
      // a strict-interpolation host.
      interpolate: false,
      text: section,
    });
  } catch (error) {
    // Cosmetic: the child keeps the inherited prompt but stays functional.
    ctx.logger?.warn?.('oh-my-dsh-slim: role "%s": persona section failed: %s', roleId, String(error?.message ?? error));
  }

  const filter = roleFilter(roleId, roleConfig);
  // No catch: skill isolation is a permission boundary and must fail closed.
  // Installed even when the `skill` tool is denied: the host's `/name` gesture
  // path ignores tool restrictions and only the shadow layer stops it.
  installSkillFilter(agent, roleConfig.skills ?? [], scopeModule);
  if (filter === undefined) return 'ok';
  const tools = agent.ctx.get?.('tools') ?? agent.ctx.tools;
  // No catch: this is the role's permission boundary. A host that cannot
  // enforce it must fail the delegation, not run the child unconstrained.
  tools.restrict(fitRoleRestriction(filter, tools, agent, scopeModule));
  return 'ok';
}

/** Cordis entry point: one listener per preset composition. */
export async function apply(ctx, config = {}) {
  bindProfileContext(ctx, config.profileId);
  const scope = await hostImport(ctx, '@deepseek-ai/dsh-scope');
  // Return the promise: the host announces `agent/created` through a serial
  // dispatch, and a rejected restrict/skill-filter must reject that announcement
  // so the delegation fails (fail closed). Only the persona section fails open.
  ctx.effect(() => ctx.on('agent/created', ({ agent }) => composeChild(agent, ctx, scope)),
    'oh-my-dsh-slim: role composition');
}
