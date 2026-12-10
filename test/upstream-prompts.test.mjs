import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ROLE_IDS } from '../npm-package/preset/role-ids.js';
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

  // Orchestrator PERSONA delegates via DSH subagent_* tool names
  for (const tool of ['subagent_oracle', 'subagent_designer', 'subagent_fixer', 'subagent_explorer']) {
    assert.ok(PERSONA.includes(tool), `PERSONA must reference ${tool}`);
  }

  // Explorer combines codebase reconnaissance + built-in web research
  assert.match(ROLE_PERSONAS.explorer, /grep|glob|codebase|search/i);
  assert.match(ROLE_PERSONAS.explorer, /web_search|web_fetch/);
  assert.match(ROLE_PERSONAS.explorer, /documentation|external/i);

  // Fast-generic preserves authors-preset read/shell non-editing execution discipline
  assert.match(
    ROLE_PERSONAS['fast-generic'],
    /fast generic execution agent for routine mechanical command work/i,
  );
  assert.match(ROLE_PERSONAS['fast-generic'], /READ-ONLY for source code/i);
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
