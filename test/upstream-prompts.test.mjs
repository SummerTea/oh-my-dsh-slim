import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ROLE_IDS } from '../npm-package/preset/role-ids.js';
import { ROLE_TABLE } from '../npm-package/preset/roles.js';
import * as presetMod from '../npm-package/preset/preset.js';
import * as configMod from '../npm-package/preset/config.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaults = JSON.parse(
  readFileSync(join(ROOT, 'npm-package', 'preset', 'defaults.json'), 'utf8'),
);

function templateVariables(text) {
  const vars = [];
  for (const m of String(text).matchAll(/\{\{([^}]+)\}\}/g)) {
    vars.push(m[1].trim());
  }
  return vars;
}

test('role roster has the five canonical v3.0.9 + fast-generic roles and drops removed roles', () => {
  assert.deepEqual([...ROLE_IDS], ['oracle', 'designer', 'fixer', 'explorer', 'fast-generic']);
  assert.equal(ROLE_IDS.includes('librarian'), false);
  assert.equal(ROLE_IDS.includes('observer'), false);
  assert.equal(ROLE_IDS.includes('council'), false);
  assert.equal(ROLE_IDS.includes('councillor-alpha'), false);
});

test('defaults.json ships 5 roles with web-first explorer defaults (no bundled remote MCPs), oracle simplify skill, and no pinned routes or maxTokens', () => {
  const presetDefaults = defaults.presets?.['my-dsh-normal'];
  assert.ok(presetDefaults, 'presets.my-dsh-normal must exist');
  assert.deepEqual(Object.keys(presetDefaults).sort(), ['orchestrator', ...ROLE_IDS].sort());

  assert.deepEqual(defaults.mcpServers, {});
  assert.deepEqual(presetDefaults.orchestrator?.skills, ['*']);
  assert.deepEqual(presetDefaults.oracle.skills, ['simplify']);
  assert.deepEqual(presetDefaults.explorer.mcps, []);

  for (const roleId of ROLE_IDS) {
    const role = presetDefaults[roleId];
    assert.equal(role.provider, undefined, `${roleId} must not ship a pinned provider`);
    assert.equal(role.model, undefined, `${roleId} must not ship a pinned model`);
    assert.equal(role.effort, undefined, `${roleId} must not ship a pinned effort`);
    assert.equal(role.maxTokens, undefined, `${roleId} must not ship a maxTokens cap`);
    assert.equal(
      Array.isArray(role.deny) && role.deny.includes('skill'),
      false,
      `${roleId} must not statically lock 'skill' in defaults.json deny`,
    );
    if (roleId !== 'oracle') {
      assert.deepEqual(role.skills, [], `${roleId} default skills should be []`);
    }
  }

  assert.ok(presetDefaults['fast-generic'].deny.includes('edit'));
  assert.ok(presetDefaults['fast-generic'].deny.includes('write'));
});

test('every role denies the delegation surface; only the orchestrator keeps it', () => {
  const presetDefaults = defaults.presets['my-dsh-normal'];
  // A specialist must not start lanes of its own. `maxDepth: 1` already makes
  // the host reject a nested start, but leaving the tools visible costs prompt
  // space and lets a child believe it may delegate — the real-role-row smoke
  // caught a fast-generic child holding `subagent`, `subagent_fork`,
  // `subagent_fast_generic` and `workflow` in a base (non-web) composition.
  const delegation = [
    'subagent', 'subagent_fork',
    'subagent_oracle', 'subagent_designer', 'subagent_fixer', 'subagent_explorer',
    'subagent_fast_generic', 'subagent_result',
    'send_message', 'interrupt_agent', 'list_agents', 'wait_agent', 'workflow',
  ];
  for (const roleId of ROLE_IDS) {
    const deny = presetDefaults[roleId].deny ?? [];
    for (const name of delegation) {
      assert.ok(deny.includes(name), `${roleId} must deny ${name}`);
    }
  }
  const orchestratorDeny = presetDefaults.orchestrator.deny ?? [];
  assert.deepEqual(orchestratorDeny, [], 'the orchestrator keeps the delegation surface');
  // The control names are configurable, or the deny lists above could not be
  // expressed (and the card could not render them).
  for (const name of delegation) {
    assert.ok(configMod.TOOL_NAMES.has(name), `TOOL_NAMES accepts ${name}`);
  }
});

test('preset.js personas align with v3.0.9 + fast-generic and enforce DSH template-variable discipline', () => {
  const { ROLE_PERSONAS, ROLE_TOOLS, plugins } = presetMod;
  const personaRow = plugins.find(r => r.id === 'persona');
  const PERSONA = personaRow?.config?.prefix;
  const delegationRow = plugins.find(r => r.id === 'delegation');
  const fastGenericRow = delegationRow?.config?.find(r => r.id === 'tool-subagent-fast-generic');
  const FAST_GENERIC_ADVERTISEMENT = fastGenericRow?.config?.definition?.advertisement;

  assert.equal(typeof PERSONA, 'string');
  assert.ok(PERSONA.length > 200);
  assert.deepEqual(Object.keys(ROLE_PERSONAS).sort(), [...ROLE_IDS].sort());
  assert.deepEqual(
    ROLE_TOOLS.map(([id]) => id),
    [...ROLE_IDS],
  );
  assert.equal(typeof FAST_GENERIC_ADVERTISEMENT, 'string');
  assert.match(FAST_GENERIC_ADVERTISEMENT, /subagent_fast_generic/);

  const allowedVars = new Set(['model', 'provider']);
  const allPrompts = [
    ['PERSONA', PERSONA],
    ['FAST_GENERIC_ADVERTISEMENT', FAST_GENERIC_ADVERTISEMENT],
    ...ROLE_IDS.map(id => [`ROLE_PERSONAS.${id}`, ROLE_PERSONAS[id]]),
  ];

  for (const [label, prompt] of allPrompts) {
    assert.equal(typeof prompt, 'string', `${label} must be a string`);
    assert.ok(prompt.trim().length > 0, `${label} must be non-empty`);

    const vars = templateVariables(prompt);
    for (const v of vars) {
      assert.ok(allowedVars.has(v), `${label} uses disallowed template variable {{${v}}}`);
    }

    assert.equal(
      /opencode|@librarian|@observer|@council|subagent_librarian|subagent_observer|subagent_councillor|subagent_council|context7|gh_grep/i.test(
        prompt,
      ),
      false,
      `${label} contains stale upstream/removed role or default MCP reference`,
    );
  }

  // Orchestrator PERSONA follows upstream v3.0.9 without duplicate catalogs or drifted lifecycle rules
  assert.ok(PERSONA.startsWith('You are a coding agent powered by the {{model}} model.'));
  for (const policy of [
    'Orchestrator plans, delegates, monitors, reconciles and verifies',
    'subagent_fixer handles only mechanical doc edits',
    'disjoint write scopes',
    '<user_request>',
    'Summaries are claims, not evidence',
    'Repair through the same child via send_message, never a fresh lane.',
    'external manual step, give concrete instructions, then ask and end the turn.',
  ]) {
    assert.ok(PERSONA.includes(policy), `PERSONA must include: ${policy}`);
  }
  for (const unwanted of [
    '<Agents>',
    '@explorer',
    '@oracle',
    '@designer',
    '@fixer',
    'Design handoff',
    'Todo continuity',
    'File Operations Rules',
    'cat/head/tail/sed/awk',
    'run_in_background',
    'ask_user_question',
    'durable subagent id',
  ]) {
    assert.equal(PERSONA.includes(unwanted), false, `PERSONA must not include: ${unwanted}`);
  }

  // Specialist ROLE_PERSONAS keep upstream v3.0.9 guardrails without tool catalogs or legacy bloat
  for (const roleId of ROLE_IDS) {
    const prompt = ROLE_PERSONAS[roleId];
    assert.ok(
      prompt.includes("A <user_request> block is the user's own words and outranks the caller's interpretation; follow it and flag any conflict."),
      `${roleId} must include <user_request> precedence rule`,
    );
    assert.ok(
      prompt.includes('If a task is outside your role, do not attempt partial work. Return a brief reason to the orchestrator.'),
      `${roleId} must include task rejection instruction`,
    );
  }
  for (const roleId of ['oracle', 'explorer']) {
    assert.ok(
      ROLE_PERSONAS[roleId].includes('READ-ONLY: inspect and report; do not modify files.'),
      `${roleId} must include upstream read-only rule`,
    );
  }
  for (const roleId of ['designer', 'fixer', 'fast-generic']) {
    assert.ok(
      ROLE_PERSONAS[roleId].includes('Before destructive or broad shell operations, verify the target set and quote paths; dry-run first when practical.'),
      `${roleId} must include upstream writable shell guardrail`,
    );
  }

  assert.ok(ROLE_PERSONAS.fixer.includes('subagent_designer'));
  assert.equal(ROLE_PERSONAS.fixer.includes('@designer'), false);
  assert.equal(ROLE_PERSONAS.fixer.includes('NO external research'), false);

  assert.ok(ROLE_PERSONAS.explorer.includes('codebase navigation'));
  assert.ok(ROLE_PERSONAS.explorer.includes('external docs/library research'));
  assert.ok(ROLE_PERSONAS.explorer.includes('link official docs'));
  for (const catalog of ['**Tools & Capabilities**', 'web_search', 'web_fetch']) {
    assert.equal(ROLE_PERSONAS.explorer.includes(catalog), false, `explorer must not include ${catalog}`);
  }

  assert.match(
    ROLE_PERSONAS['fast-generic'],
    /fast generic execution agent for routine mechanical command work/i,
  );
  assert.ok(ROLE_PERSONAS['fast-generic'].includes('Do not edit code or make architecture/design decisions.'));
  assert.ok(FAST_GENERIC_ADVERTISEMENT.includes('subagent_fast_generic'));
  assert.ok(FAST_GENERIC_ADVERTISEMENT.includes('routine mechanical command work'));
  assert.equal(FAST_GENERIC_ADVERTISEMENT.includes('Permissions:'), false);
  assert.equal(FAST_GENERIC_ADVERTISEMENT.includes('@fast-generic'), false);

  for (const [label, prompt] of [['PERSONA', PERSONA], ...ROLE_IDS.map(id => [`ROLE_PERSONAS.${id}`, ROLE_PERSONAS[id]])]) {
    for (const bloat of [
      'cat/head/tail/sed/awk',
      'Prefer dedicated file tools',
      'Bash is allowed',
      'Use bash for execution',
    ]) {
      assert.equal(prompt.includes(bloat), false, `${label} must not contain pre-v3.0.9 bloat: ${bloat}`);
    }
  }

  // ROLE_TABLE short descriptions for core specialists match upstream v3.0.9 SPECIALIST_DESCRIPTIONS verbatim
  assert.deepEqual(
    {
      oracle: ROLE_TABLE.oracle.description,
      designer: ROLE_TABLE.designer.description,
      fixer: ROLE_TABLE.fixer.description,
      explorer: ROLE_TABLE.explorer.description,
    },
    {
      oracle:
        'Escalate major architecture, high-risk trade-offs, simplification, or debugging after two failed fixes. Not for routine verification.',
      designer:
        'Delegate all UI/UX: layout, hierarchy, motion, styling and responsive behavior. Review user-facing copy separately without changing visuals.',
      fixer:
        'Use for bounded multi-file or mechanical edits. Not for investigation, design judgment, small clear fixes, or context-heavy writing.',
      explorer:
        'Read-only codebase recon, parallel searches, official docs, current APIs and tricky bugs. Do known-file reads and use facts already in context directly.',
    },
  );
});

test('preset plugin list mounts skills infrastructure and five role rows without council/observer', () => {
  const plugins = presetMod.definition?.plugins ?? presetMod.plugins;
  assert.ok(Array.isArray(plugins), 'preset.definition.plugins must be an array');

  const flatRows = plugins.flatMap(r => (r.group && Array.isArray(r.config) ? r.config : [r]));
  const ids = flatRows.map(p => p?.id ?? '').filter(Boolean);
  const names = flatRows.map(p => p?.name ?? '').filter(Boolean);

  assert.ok(
    names.some(n => /skill-filesystem/.test(n)) || ids.includes('skill-filesystem'),
    'preset must mount skill-filesystem',
  );
  assert.ok(
    names.some(n => /tool-skill/.test(n)) || ids.includes('tool-skill'),
    'preset must mount tool-skill',
  );
  assert.ok(
    ids.includes('omds-bundled-skills') || names.some(n => /bundled-skills\.js$/.test(n)),
    'preset must mount omds-bundled-skills',
  );

  for (const expectedId of [
    'tool-subagent-oracle',
    'tool-subagent-designer',
    'tool-subagent-fixer',
    'tool-subagent-explorer',
    'tool-subagent-fast-generic',
  ]) {
    assert.ok(ids.includes(expectedId), `preset must mount ${expectedId}`);
  }

  assert.equal(
    names.some(n => /council-mode\.js/.test(n)) ||
      ids.some(id => /council|librarian|observer/.test(id)),
    false,
    'preset must not mount council/librarian/observer rows',
  );
});
