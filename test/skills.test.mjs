import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  apply as applyBundledSkills,
  BUNDLED_SKILL_NAMES,
  BUNDLED_SKILL_PROVIDER,
  BUNDLED_SKILL_RANK,
  parseSkillFrontmatter,
  SKILLS_ROOT,
} from '../npm-package/preset/bundled-skills.js';
import {
  installSkillFilter,
  isSkillGrant,
  ROLE_SKILL_FILTER_PROVIDER,
  roleAllowsAllSkills,
  roleHasSkills,
  skillAllowed,
  SKILL_GRANT_PATTERN,
  validateSkillGrants,
} from '../npm-package/preset/role-skills.js';
import {
  effectiveRoleFilter,
  resolveRole,
  ROLE_LABEL_SEPARATOR,
} from '../npm-package/preset/roles.js';
import { composeChild, fitRoleRestriction } from '../npm-package/preset/role-composition.js';
import { resetConfigForTests } from '../npm-package/preset/config.js';
import { namedDefinition } from '../npm-package/lib/profile-registry.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS_DIR = join(ROOT, 'npm-package', 'skills');

function codePointLength(str) {
  return [...str].length;
}

function renderSkillResultEnvelope(skill) {
  const basePath = skill.resourceBase?.path ?? '';
  return `<skill_content name="${skill.name}" base_dir="${basePath}">\n${skill.content}\n</skill_content>`;
}

/**
 * In-memory faithful model of DSH SkillRegistry + ScopedLayers + scopeChainOf.
 * - `registerProvider(factory)` invokes `factory(control)`.
 * - `provider.list(options)` returns `{ candidates, complete }`.
 * - `snapshot(options)` walks `['global', ...reversed scopeChainOf(targetScope)]`,
 *   lets lower `rank` win within a single layer (ties: later order), lets inner
 *   child layers unconditionally shadow ancestor entries by name, and returns
 *   `{ skills, complete }`.
 */
function createScopedSkillHarness() {
  const parents = new Map();
  let seq = 0;
  const layers = new Map();

  function scopeOf(ctx) {
    return ctx?.__scope;
  }

  function scopeParentOf(scope) {
    return parents.get(scope);
  }

  function scopeChainOf(scope) {
    const chain = [];
    const seen = new Set();
    let cur = scope;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur);
      chain.push(cur);
      cur = parents.get(cur);
    }
    return chain;
  }

  function makeCtx(scope) {
    const ctx = {
      __scope: scope,
      skills: {
        registerProvider(factory) {
          const layerKey = scope ?? 'global';
          if (!layers.has(layerKey)) layers.set(layerKey, new Map());
          const bucket = layers.get(layerKey);
          const id = `provider#${++seq}`;
          const record = {
            id,
            order: seq,
            provider: undefined,
            scope,
            invalidated: false,
          };
          const control = {
            invalidate() {
              record.invalidated = true;
            },
          };
          record.provider = typeof factory === 'function' ? factory(control) : factory;
          record.rank = record.provider?.rank ?? 0;
          bucket.set(id, record);
          return () => {
            bucket.delete(id);
          };
        },
        async snapshot(options = {}) {
          const targetScope = options.scope;
          const includeDisabled = Boolean(options.includeDisabled);
          const chain = targetScope === undefined ? [] : [...scopeChainOf(targetScope)].reverse();
          const orderedLayerKeys = ['global', ...chain];
          const merged = new Map();
          let complete = true;

          for (const layerKey of orderedLayerKeys) {
            const bucket = layers.get(layerKey);
            if (!bucket) continue;
            const records = [...bucket.values()].sort((a, b) => a.order - b.order);
            const layerWinner = new Map();
            for (const rec of records) {
              const res = await rec.provider.list?.(options);
              const items = Array.isArray(res) ? res : (res?.candidates ?? []);
              if (res && !Array.isArray(res) && res.complete === false) complete = false;
              for (const item of items) {
                const prev = layerWinner.get(item.name);
                const rank = item.rank ?? rec.rank ?? 0;
                const cand = { ...item, rank, _order: rec.order };
                if (!prev || rank < prev.rank || (rank === prev.rank && cand._order >= prev._order)) {
                  layerWinner.set(item.name, cand);
                }
              }
            }
            for (const [name, winner] of layerWinner) {
              merged.set(name, winner);
            }
          }

          const allEntries = [...merged.values()].map(({ _order, ...rest }) => rest);
          const skills = includeDisabled
            ? allEntries
            : allEntries.filter(
                entry =>
                  entry?.invocation?.modelInvocable !== false ||
                  entry?.invocation?.userInvocable !== false,
              );
          return { skills, complete };
        },
      },
      logger() {
        return { warn() {}, info() {}, debug() {} };
      },
    };
    return { ctx };
  }

  function newScope(parent) {
    const scope = {};
    if (parent !== undefined) parents.set(scope, parent);
    return scope;
  }

  return {
    scopeModule: { scopeOf, scopeParentOf, scopeChainOf },
    makeCtx,
    newScope,
    getLayerCount(scope) {
      return layers.get(scope ?? 'global')?.size ?? 0;
    },
  };
}

test('bundled skills directory matches ported allowlist and drops reflect/oh-my-opencode-slim', () => {
  const dirs = readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name)
    .sort();

  assert.deepEqual(dirs, [...BUNDLED_SKILL_NAMES].sort());
  assert.equal(dirs.length, 9);
  assert.ok(!dirs.includes('reflect'));
  assert.ok(!dirs.includes('oh-my-opencode-slim'));

  for (const name of dirs) {
    const filePath = join(SKILLS_DIR, name, 'SKILL.md');
    const raw = readFileSync(filePath, 'utf8');
    const parsed = parseSkillFrontmatter(raw, filePath);

    assert.equal(parsed.name, name);
    assert.ok(parsed.description.length > 0, `${name} must have a non-empty description`);
    assert.ok(parsed.content.length > 0, `${name} must have a non-empty markdown body`);

    assert.equal(
      /opencode|@librarian|@observer|@council/i.test(raw),
      false,
      `${name} has stale upstream reference`,
    );

    const rendered = renderSkillResultEnvelope({
      name: parsed.name,
      resourceBase: { path: join(SKILLS_DIR, name) },
      content: parsed.content,
    });
    const cpLen = codePointLength(rendered);
    assert.ok(
      cpLen < 8192,
      `${name} rendered skill_content (${cpLen} code points) must fit under 8192 pruner cap`,
    );
  }
});

test('codemap helper script passes syntax check and executes init/changes/update cleanly', () => {
  const scriptPath = join(SKILLS_DIR, 'codemap', 'scripts', 'codemap.mjs');
  execFileSync(process.execPath, ['--check', scriptPath], { stdio: 'pipe' });

  const work = mkdtempSync(join(tmpdir(), 'omds-codemap-test-'));
  try {
    writeFileSync(join(work, 'index.js'), 'export const hello = "world";\n');

    const initOut = execFileSync(process.execPath, [scriptPath, 'init', '--root', work], {
      encoding: 'utf8',
    });
    assert.ok(initOut.length > 0);

    const updateOut = execFileSync(process.execPath, [scriptPath, 'update', '--root', work], {
      encoding: 'utf8',
    });
    assert.ok(updateOut.length > 0);

    writeFileSync(join(work, 'extra.js'), 'export const two = 2;\n');
    const changesOut = execFileSync(process.execPath, [scriptPath, 'changes', '--root', work], {
      encoding: 'utf8',
    });
    assert.match(changesOut, /extra\.js/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('bundled-skills apply() registers at rank 600, loads full content, and invalidates removed skills', async () => {
  const registered = [];
  const fakeCtx = {
    skills: {
      registerProvider(factory) {
        const provider = factory({ invalidate() {} });
        registered.push(provider);
        return () => {
          const idx = registered.indexOf(provider);
          if (idx !== -1) registered.splice(idx, 1);
        };
      },
    },
  };

  const dispose = applyBundledSkills(fakeCtx);
  assert.equal(registered.length, 1);
  const provider = registered[0];
  assert.equal(provider.name, BUNDLED_SKILL_PROVIDER);

  const { candidates, complete } = await provider.list();
  assert.equal(complete, true);
  assert.equal(candidates.length, 9);
  for (const cand of candidates) {
    assert.equal(cand.provider, BUNDLED_SKILL_PROVIDER);
    assert.equal(cand.source, 'bundled');
    assert.equal(cand.rank, BUNDLED_SKILL_RANK);
    assert.equal(BUNDLED_SKILL_RANK, 600);
    assert.deepEqual(cand.invocation, { modelInvocable: true, userInvocable: true });
    assert.deepEqual(cand.resourceBase, {
      kind: 'directory',
      path: join(SKILLS_ROOT, cand.name),
    });
  }

  const simplifyCand = candidates.find(c => c.name === 'simplify');
  const full = await provider.get(simplifyCand);
  assert.equal(full.name, 'simplify');
  assert.equal(full.provider, BUNDLED_SKILL_PROVIDER);
  assert.equal(full.source, 'bundled');
  assert.ok(full.content.includes('simplify') || full.content.length > 50);

  // Missing file invalidation test using temp copy of skills root
  const tempRoot = mkdtempSync(join(tmpdir(), 'omds-bundled-root-'));
  try {
    cpSync(SKILLS_ROOT, tempRoot, { recursive: true });
    const tempRegistered = [];
    let invalidated = false;
    applyBundledSkills(
      {
        skills: {
          registerProvider(factory) {
            const p = factory({
              invalidate() {
                invalidated = true;
              },
            });
            tempRegistered.push(p);
            return () => {};
          },
        },
      },
      { skillsRoot: tempRoot },
    );
    const { candidates: tempList } = await tempRegistered[0].list();
    const target = tempList.find(c => c.name === 'simplify');
    unlinkSync(target.locator);

    const missing = await tempRegistered[0].get(target);
    assert.equal(missing, undefined);
    assert.equal(invalidated, true);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }

  dispose();
  assert.equal(registered.length, 0);
});

test('bundled skills stay isolated to oh-my-dsh-slim preset scope and respect user overrides', async () => {
  const harness = createScopedSkillHarness();
  const omdsPresetScope = harness.newScope();
  const standardPresetScope = harness.newScope();
  const omdsSessionScope = harness.newScope(omdsPresetScope);
  const standardSessionScope = harness.newScope(standardPresetScope);

  const { ctx: presetCtx } = harness.makeCtx(omdsPresetScope);
  applyBundledSkills(presetCtx);

  // oh-my-dsh-slim session sees all 9 bundled skills
  const { ctx: omdsCtx } = harness.makeCtx(omdsSessionScope);
  const omdsSnap = await omdsCtx.skills.snapshot({ scope: omdsSessionScope });
  assert.deepEqual(
    omdsSnap.skills.map(s => s.name).sort(),
    [...BUNDLED_SKILL_NAMES].sort(),
  );

  // standard session sees none of the bundled skills
  const { ctx: stdCtx } = harness.makeCtx(standardSessionScope);
  const stdSnap = await stdCtx.skills.snapshot({ scope: standardSessionScope });
  assert.deepEqual(stdSnap.skills, []);

  // Project/user skill at rank 100 in same scope beats bundled skill at rank 600
  presetCtx.skills.registerProvider(() => ({
    name: 'user-project-skills',
    rank: 100,
    async list() {
      return {
        candidates: [
          {
            name: 'simplify',
            description: 'Project custom simplify override',
            invocation: { modelInvocable: true, userInvocable: true },
            provider: 'user-project-skills',
            source: 'project',
            rank: 100,
          },
        ],
        complete: true,
      };
    },
  }));

  const overridden = await omdsCtx.skills.snapshot({ scope: omdsSessionScope });
  const simplify = overridden.skills.find(s => s.name === 'simplify');
  assert.equal(simplify.source, 'project');
  assert.equal(simplify.description, 'Project custom simplify override');
});

test('namedDefinition custom profiles strip omds-bundled-skills while keeping skill-filesystem and tool-skill', () => {
  const definition = namedDefinition({}, 'profile-test', { displayName: 'Test', config: {} });
  const rows = definition.plugins.flatMap(row => (row.group ? row.config : [row]));
  assert.equal(
    rows.some(row => row.id === 'omds-bundled-skills' || /bundled-skills\.js$/.test(row.name ?? '')),
    false,
  );
  assert.ok(rows.some(row => row.id === 'skill-filesystem'));
  assert.ok(rows.some(row => row.id === 'tool-skill'));
});

test('role-skills grant matching, validation, and child-scope shadowing behave accurately', async () => {
  assert.equal(SKILL_GRANT_PATTERN.test('simplify'), true);
  assert.equal(SKILL_GRANT_PATTERN.test('*'), true);
  assert.equal(SKILL_GRANT_PATTERN.test('!deepwork'), true);
  assert.equal(SKILL_GRANT_PATTERN.test('ai-estimates'), true);
  assert.equal(SKILL_GRANT_PATTERN.test('../escape'), false);
  assert.equal(SKILL_GRANT_PATTERN.test('UpperCase'), false);
  assert.equal(SKILL_GRANT_PATTERN.test('bad_underscore'), false);

  assert.equal(isSkillGrant('simplify'), true);
  assert.equal(isSkillGrant(42), false);

  assert.doesNotThrow(() => validateSkillGrants('oracle', ['simplify']));
  assert.doesNotThrow(() => validateSkillGrants('orchestrator', ['*', '!deepwork']));
  assert.doesNotThrow(() => validateSkillGrants('fixer', undefined));
  assert.throws(() => validateSkillGrants('oracle', 'simplify'), /oracle/i);
  assert.throws(() => validateSkillGrants('oracle', ['bad name']), /oracle/i);

  assert.equal(skillAllowed('simplify', []), false);
  assert.equal(skillAllowed('simplify', ['simplify']), true);
  assert.equal(skillAllowed('deepwork', ['simplify']), false);
  assert.equal(skillAllowed('deepwork', ['*']), true);
  assert.equal(skillAllowed('deepwork', ['*', '!deepwork']), false);
  assert.equal(skillAllowed('simplify', ['*', '!deepwork']), true);

  assert.equal(roleHasSkills([]), false);
  assert.equal(roleHasSkills(['!deepwork']), false);
  assert.equal(roleHasSkills(['simplify']), true);
  assert.equal(roleHasSkills(['*']), true);
  assert.equal(roleAllowsAllSkills(['*']), true);
  assert.equal(roleAllowsAllSkills(['*', '!deepwork']), false);
  assert.equal(roleAllowsAllSkills(['simplify']), false);
  assert.equal(roleAllowsAllSkills([]), false);

  // Unscoped agent context fails closed synchronously when skills service is present
  const harness = createScopedSkillHarness();
  const unscopedAgent = { ctx: harness.makeCtx(undefined).ctx };
  assert.throws(
    () => installSkillFilter(unscopedAgent, ['simplify'], harness.scopeModule),
    /refusing to install role skill filter on an unscoped agent context/,
  );

  // Scoped agent child shadowing
  const presetScope = harness.newScope();
  const { ctx: presetCtx } = harness.makeCtx(presetScope);
  applyBundledSkills(presetCtx);

  // Simulate oracle child receiving only ['simplify']
  const oracleChildScope = harness.newScope(presetScope);
  const { ctx: oracleCtx } = harness.makeCtx(oracleChildScope);
  const oracleOutcome = installSkillFilter({ ctx: oracleCtx }, ['simplify'], harness.scopeModule);
  assert.equal(oracleOutcome, 'filtered');

  const oracleSnap = await oracleCtx.skills.snapshot({ scope: oracleChildScope });
  assert.deepEqual(
    oracleSnap.skills.map(s => s.name),
    ['simplify'],
  );

  const oracleAllIncludingDisabled = await oracleCtx.skills.snapshot({
    scope: oracleChildScope,
    includeDisabled: true,
  });
  assert.equal(oracleAllIncludingDisabled.skills.length, 9);
  const deepworkShadow = oracleAllIncludingDisabled.skills.find(s => s.name === 'deepwork');
  assert.equal(deepworkShadow.provider, ROLE_SKILL_FILTER_PROVIDER);
  assert.deepEqual(deepworkShadow.invocation, { modelInvocable: false, userInvocable: false });

  // Exclusion pattern ['*', '!deepwork']
  const minusChildScope = harness.newScope(presetScope);
  const { ctx: minusCtx } = harness.makeCtx(minusChildScope);
  const minusOutcome = installSkillFilter({ ctx: minusCtx }, ['*', '!deepwork'], harness.scopeModule);
  assert.equal(minusOutcome, 'filtered');
  const minusVisible = await minusCtx.skills.snapshot({ scope: minusChildScope });
  assert.ok(!minusVisible.skills.some(s => s.name === 'deepwork'));
  assert.equal(minusVisible.skills.length, 8);

  // Empty allowlist [] still shadows every skill: the host's `/name` gesture
  // path ignores the `skill` tool restriction and only checks userInvocable.
  for (const emptyGrants of [[], ['!*'], ['!deepwork']]) {
    const emptyChildScope = harness.newScope(presetScope);
    const { ctx: emptyCtx } = harness.makeCtx(emptyChildScope);
    assert.equal(installSkillFilter({ ctx: emptyCtx }, emptyGrants, harness.scopeModule), 'blocked');
    assert.equal(harness.getLayerCount(emptyChildScope), 1);
    assert.deepEqual((await emptyCtx.skills.snapshot({ scope: emptyChildScope })).skills, []);
    const hidden = await emptyCtx.skills.snapshot({ scope: emptyChildScope, includeDisabled: true });
    assert.equal(hidden.skills.length, 9);
    assert.ok(hidden.skills.every(s => s.invocation.userInvocable === false && s.invocation.modelInvocable === false));
  }

  // A skills service that cannot shadow fails closed instead of running unfiltered.
  assert.throws(
    () => installSkillFilter({ ctx: { skills: {}, __scope: presetScope } }, [], harness.scopeModule),
    /cannot install a role skill filter/,
  );

  // Custom skill grant not present in parent hides all 9 bundled skills
  const customChildScope = harness.newScope(presetScope);
  const { ctx: customCtx } = harness.makeCtx(customChildScope);
  assert.equal(installSkillFilter({ ctx: customCtx }, ['custom-project-skill'], harness.scopeModule), 'filtered');
  assert.deepEqual((await customCtx.skills.snapshot({ scope: customChildScope })).skills, []);

  // Unavailable skills service degrades cleanly
  assert.equal(
    installSkillFilter({ ctx: { __scope: presetScope } }, ['simplify'], harness.scopeModule),
    'unavailable',
  );

  // Wildcard skips installing unnecessary shadowing provider
  const allChildScope = harness.newScope(presetScope);
  const { ctx: allCtx } = harness.makeCtx(allChildScope);
  assert.equal(installSkillFilter({ ctx: allCtx }, ['*'], harness.scopeModule), 'all');
  assert.equal(harness.getLayerCount(allChildScope), 0);
});

test('roles effective filter and composeChild coordinate tool restrictions and skill allowlists', async () => {
  const prevEnv = process.env.OH_MY_DSH_SLIM_CONFIG;
  const tmpDir = mkdtempSync(join(tmpdir(), 'omds-compose-skills-'));

  try {
    // 1. Shipped defaults via resolveRole
    const emptyCfgPath = join(tmpDir, 'empty.json');
    writeFileSync(emptyCfgPath, '{}');
    process.env.OH_MY_DSH_SLIM_CONFIG = emptyCfgPath;
    resetConfigForTests();

    const oracleRole = resolveRole({ definition: { roleId: 'oracle' } });
    const explorerRole = resolveRole({ definition: { roleId: 'explorer' } });
    const fastGenericRole = resolveRole({ definition: { roleId: 'fast-generic' } });

    assert.deepEqual(oracleRole.skills, ['simplify']);
    assert.ok(!oracleRole.toolFilter.deny.includes('skill'));

    assert.deepEqual(explorerRole.skills, []);
    assert.ok(explorerRole.toolFilter.deny.includes('skill'));

    assert.deepEqual(fastGenericRole.skills, []);
    assert.ok(fastGenericRole.toolFilter.deny.includes('skill'));
    assert.ok(fastGenericRole.toolFilter.deny.includes('edit'));
    assert.ok(fastGenericRole.toolFilter.deny.includes('write'));

    // 2. Explicit grant to explorer lifts automatic skill tool deny
    const grantCfgPath = join(tmpDir, 'grant.json');
    writeFileSync(grantCfgPath, JSON.stringify({ roles: { explorer: { skills: ['codemap'] } } }));
    process.env.OH_MY_DSH_SLIM_CONFIG = grantCfgPath;
    resetConfigForTests();

    const explorerWithSkill = resolveRole({ definition: { roleId: 'explorer' } });
    assert.deepEqual(explorerWithSkill.skills, ['codemap']);
    assert.ok(!explorerWithSkill.toolFilter.deny.includes('skill'));

    // 3. Explicit deny: ['skill'] wins even if skills allowlist is non-empty
    const directFilter = effectiveRoleFilter('oracle', {
      skills: ['simplify'],
      deny: ['skill', 'edit'],
    });
    assert.ok(directFilter.deny.includes('skill'));
    assert.ok(directFilter.deny.includes('edit'));

    // 4. composeChild integration with ScopedSkillHarness
    const cfgPath = join(tmpDir, 'compose.json');
    writeFileSync(
      cfgPath,
      JSON.stringify({
        orchestrator: { skills: ['*', '!deepwork'] },
        roles: {
          oracle: { skills: ['simplify'] },
          'fast-generic': { skills: [] },
        },
      }),
    );
    process.env.OH_MY_DSH_SLIM_CONFIG = cfgPath;
    resetConfigForTests();

    const harness = createScopedSkillHarness();
    const presetScope = harness.newScope();
    const foreignScope = harness.newScope();
    const { ctx: presetCtx } = harness.makeCtx(presetScope);
    applyBundledSkills(presetCtx);

    const restrictableNames = [
      'read',
      'edit',
      'write',
      'bash',
      'skill',
      'job_kill',
      'job_list',
      'job_output',
      'todo_write',
      'ask_user_question',
    ];

    function makeAgent({ scope, roleId, isSubagent = true }) {
      const base = harness.makeCtx(scope).ctx;
      let restrictedFilter = null;
      base.tools = {
        restrict(filter) {
          restrictedFilter = filter;
        },
        view() {
          return { restrictableNames };
        },
      };
      base.systemPrompt = {
        section() {},
        getSectionOrder() {
          return 0;
        },
      };
      return {
        ctx: base,
        options: {},
        session: isSubagent
          ? {
              header: { origin: 'subagent', delegationDepth: 1 },
              ownEvents: () => [
                { type: 'subagent/descriptor', data: { label: `${roleId}${ROLE_LABEL_SEPARATOR}probe` } },
              ],
            }
          : {
              header: { origin: 'user', delegationDepth: 0 },
              ownEvents: () => [],
            },
        get restricted() {
          return restrictedFilter;
        },
      };
    }

    // Foreign context outside preset scope skips cleanly
    const foreignAgent = makeAgent({ scope: foreignScope, roleId: 'oracle', isSubagent: true });
    assert.equal(await composeChild(foreignAgent, presetCtx, harness.scopeModule), 'skipped');

    // Top-level orchestrator applies ['*', '!deepwork'] without restricting 'skill' tool
    const orchScope = harness.newScope(presetScope);
    const orchAgent = makeAgent({ scope: orchScope, isSubagent: false });
    assert.equal(await composeChild(orchAgent, presetCtx, harness.scopeModule), 'ok');
    const orchSkills = await orchAgent.ctx.skills.snapshot({ scope: orchScope });
    assert.ok(!orchSkills.skills.some(s => s.name === 'deepwork'));
    assert.equal(orchSkills.skills.length, 8);
    assert.equal(orchAgent.restricted, null);

    // Top-level orchestrator with [] denies 'skill' tool
    writeFileSync(cfgPath, JSON.stringify({ orchestrator: { skills: [] } }));
    resetConfigForTests();
    const orchEmptyScope = harness.newScope(presetScope);
    const orchEmptyAgent = makeAgent({ scope: orchEmptyScope, isSubagent: false });
    assert.equal(await composeChild(orchEmptyAgent, presetCtx, harness.scopeModule), 'ok');
    assert.deepEqual(orchEmptyAgent.restricted, { deny: ['skill'] });
    // ...and the `/name` gesture path is shadowed too.
    assert.deepEqual((await orchEmptyAgent.ctx.skills.snapshot({ scope: orchEmptyScope })).skills, []);

    // Child oracle gets filtered to ['simplify'] and read-only tools without denying 'skill'
    writeFileSync(
      cfgPath,
      JSON.stringify({
        roles: { oracle: { skills: ['simplify'] }, 'fast-generic': { skills: [] } },
      }),
    );
    resetConfigForTests();
    const oracleScope = harness.newScope(presetScope);
    const oracleAgent = makeAgent({ scope: oracleScope, roleId: 'oracle', isSubagent: true });
    assert.equal(await composeChild(oracleAgent, presetCtx, harness.scopeModule), 'ok');
    assert.deepEqual(
      (await oracleAgent.ctx.skills.snapshot({ scope: oracleScope })).skills.map(s => s.name),
      ['simplify'],
    );
    assert.ok(!oracleAgent.restricted.deny.includes('skill'));
    assert.ok(oracleAgent.restricted.deny.includes('edit'));

    // Child fast-generic denies both write tools and 'skill' tool
    const fgScope = harness.newScope(presetScope);
    const fgAgent = makeAgent({ scope: fgScope, roleId: 'fast-generic', isSubagent: true });
    assert.equal(await composeChild(fgAgent, presetCtx, harness.scopeModule), 'ok');
    assert.ok(fgAgent.restricted.deny.includes('skill'));
    assert.ok(fgAgent.restricted.deny.includes('edit'));
    assert.ok(fgAgent.restricted.deny.includes('write'));
    // The `skill` tool being denied is not enough: the host's `/name` gesture
    // path ignores tool restrictions, so every skill must also be shadowed.
    const fgHidden = await fgAgent.ctx.skills.snapshot({ scope: fgScope, includeDisabled: true });
    assert.equal(fgHidden.skills.length, 9);
    assert.ok(fgHidden.skills.every(s => s.invocation.userInvocable === false && s.invocation.modelInvocable === false));
    assert.deepEqual((await fgAgent.ctx.skills.snapshot({ scope: fgScope })).skills, []);

    // Fail-closed: unscoped oracle agent throws when skills service exists
    const { ctx: unscopedPresetCtx } = harness.makeCtx(undefined);
    const unscopedOracle = makeAgent({ scope: undefined, roleId: 'oracle', isSubagent: true });
    await assert.rejects(
      () => composeChild(unscopedOracle, unscopedPresetCtx, harness.scopeModule),
      /refusing to install role skill filter/,
    );
  } finally {
    if (prevEnv === undefined) delete process.env.OH_MY_DSH_SLIM_CONFIG;
    else process.env.OH_MY_DSH_SLIM_CONFIG = prevEnv;
    resetConfigForTests();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('composeChild and fitRoleRestriction enforce apply_patch deny and allow filtering on 0.3 tools surface', async () => {
  const prevEnv = process.env.OH_MY_DSH_SLIM_CONFIG;
  const tmpDir = mkdtempSync(join(tmpdir(), 'omds-compose-v03-'));
  const harness = createScopedSkillHarness();
  try {
    const cfgPath = join(tmpDir, 'v03.json');
    writeFileSync(cfgPath, JSON.stringify({
      roles: {
        fixer: { tools: ['read', 'grep', 'pwsh'], skills: ['*'] },
      },
    }));
    process.env.OH_MY_DSH_SLIM_CONFIG = cfgPath;
    resetConfigForTests();

    const presetScope = harness.newScope(null);
    const { ctx: presetCtx } = harness.makeCtx(presetScope);

    const makeV03Agent = (roleId, restrictableNames) => {
      const agentScope = harness.newScope(presetScope);
      let restricted = null;
      return {
        restricted: () => restricted,
        agent: {
          ctx: {
            __scope: agentScope,
            get(name) {
              if (name === 'skills') return harness.skillsService;
              if (name === 'tools') return {
                names: () => ({ restrictable: new Set(restrictableNames), known: new Set(restrictableNames) }),
                getAll: () => restrictableNames.map(n => ({ name: n })),
                restrict: (filter) => { restricted = filter; },
              };
              return undefined;
            },
            systemPrompt: { getSectionOrder: () => 10, section: () => {} },
          },
          session: {
            header: { origin: 'subagent', delegationDepth: 1 },
            ownEvents: () => [{ type: 'subagent/descriptor', data: { label: `${roleId} · task` } }],
          },
        },
      };
    };

    const oracle = makeV03Agent('oracle', ['read', 'grep']);
    assert.equal(await composeChild(oracle.agent, presetCtx, harness.scopeModule), 'ok');
    assert.ok(oracle.restricted().deny.includes('edit'), '0.3 keeps unoffered edit in deny');
    assert.ok(oracle.restricted().deny.includes('apply_patch'), '0.3 keeps unoffered apply_patch in deny');
    assert.ok(oracle.restricted().deny.includes('write'), '0.3 keeps unoffered write in deny');

    const fixer = makeV03Agent('fixer', ['read', 'grep', 'edit', 'apply_patch']);
    assert.equal(await composeChild(fixer.agent, presetCtx, harness.scopeModule), 'ok');
    assert.deepEqual(fixer.restricted().allow, ['read', 'grep']);
    assert.ok(fixer.restricted().deny.includes('subagent'));

    const direct = fitRoleRestriction(
      { allow: ['read', 'nonexistent', 'run_code'], deny: ['write', 'apply_patch', 'run_code'] },
      fixer.agent.ctx.get('tools'),
      fixer.agent,
      harness.scopeModule,
    );
    assert.deepEqual(direct, { allow: ['read'], deny: ['write', 'apply_patch'] });
  } finally {
    if (prevEnv === undefined) delete process.env.OH_MY_DSH_SLIM_CONFIG;
    else process.env.OH_MY_DSH_SLIM_CONFIG = prevEnv;
    resetConfigForTests();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
