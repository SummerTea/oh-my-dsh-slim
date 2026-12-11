import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  backgroundSection,
  patchRoleSection,
  patchRoleTool,
  providerWording,
  roleDescription,
  schedulingDescription,
} from '../npm-package/preset/role-wording.js';
import {
  patchedContext,
  ROLE_LABEL_SEPARATOR,
  ROLE_TABLE,
  roleIdFromLabel,
} from '../npm-package/preset/roles.js';
import { ROLE_IDS } from '../npm-package/preset/role-ids.js';

test('backgroundSection and roleDescription use subagent_explorer without removed role references', () => {
  const section = backgroundSection('subagent_explorer');
  assert.ok(section.includes('subagent_explorer'));
  assert.ok(section.includes('configured MCP servers'));
  assert.ok(section.includes('role-scoped MCP tools'));
  assert.equal(/subagent_librarian|@librarian|@observer|@council|context7|gh_grep/i.test(section), false);

  const explorerDesc = roleDescription({
    description: ROLE_TABLE.explorer.description,
    mcps: ['docs_mcp', 'code_mcp'],
    backgroundMode: 'continuable',
    schedulable: true,
    inheritsParentContext: false,
  });
  assert.ok(explorerDesc.includes(providerWording(false).description));
  assert.ok(explorerDesc.includes('mcp__docs_mcp__*'));
  assert.ok(explorerDesc.includes('mcp__code_mcp__*'));
  assert.ok(schedulingDescription(true).includes('Defaults to true'));
  assert.ok(schedulingDescription(false).includes('Defaults to false'));
});

test('patchRoleTool rewrites descriptions, preserves route note, and appends foreground MCP note', async () => {
  const routeNote = ' Omit `provider`, `model`, and `reasoning_effort` to use child defaults.';
  const tool = {
    name: 'subagent_explorer',
    description: 'stock desc' + routeNote,
    parameters: {
      prompt: { description: 'old prompt' },
      run_in_background: { description: 'old sched' },
      provider: { type: 'string' },
      model: { type: 'string' },
    },
    output: {
      render: (_args, value) => [{ type: 'text', text: `mode=${value.kind}` }],
    },
  };

  const patched = patchRoleTool(tool, {
    toolName: 'subagent_explorer',
    description: ROLE_TABLE.explorer.description,
    mcps: ['docs_mcp', 'code_mcp'],
    backgroundMode: 'continuable',
  });

  assert.equal(patched.parameters.prompt.description, providerWording(false).promptDescription);
  assert.equal(patched.parameters.run_in_background.description, schedulingDescription(true));
  assert.ok(patched.description.endsWith(routeNote));
  assert.ok(patched.description.includes('mcp__docs_mcp__*/mcp__code_mcp__*'));

  const fgBlocks = await patched.output.render({}, { kind: 'foreground' });
  assert.match(fgBlocks[0].text, /mcp__docs_mcp__\*\/mcp__code_mcp__\*.*not mounted/);
  const bgBlocks = await patched.output.render({}, { kind: 'background' });
  assert.equal(bgBlocks[0].text, 'mode=background');

  // Unmatched tool name returns identical object untouched
  const other = { name: 'subagent_oracle', description: 'keep' };
  assert.equal(
    patchRoleTool(other, { toolName: 'subagent_explorer', description: 'ignore' }),
    other,
  );
});

test('patchRoleSection updates matching continuable schedulable sections and preserves falsy guard', () => {
  const explorerSection = {
    name: 'tool:subagent_explorer',
    text: (ctx) => (ctx.visible ? 'original host section' : ''),
  };
  const patched = patchRoleSection(explorerSection, {
    toolName: 'subagent_explorer',
    backgroundMode: 'continuable',
    schedulable: true,
  });
  assert.equal(patched.text({ visible: true }), backgroundSection('subagent_explorer'));
  assert.equal(patched.text({ visible: false }), '');

  // Non-schedulable section stays untouched
  assert.equal(
    patchRoleSection(explorerSection, {
      toolName: 'subagent_explorer',
      backgroundMode: 'continuable',
      schedulable: false,
    }),
    explorerSection,
  );

  // Unrelated section stays untouched
  const unrelated = { name: 'tool:other', text: () => 'keep' };
  assert.equal(
    patchRoleSection(unrelated, {
      toolName: 'subagent_explorer',
      backgroundMode: 'continuable',
      schedulable: true,
    }),
    unrelated,
  );
});

test('patchedContext intercepts matching tool registration, prefixes labels, and roleIdFromLabel covers all five roles', async () => {
  for (const roleId of ROLE_IDS) {
    assert.equal(roleIdFromLabel(`${roleId}${ROLE_LABEL_SEPARATOR}probe`), roleId);
  }
  assert.equal(roleIdFromLabel(`librarian${ROLE_LABEL_SEPARATOR}probe`), undefined);

  const registered = [];
  let executedArgs;
  const fakeRuntime = {
    register(def) {
      registered.push(def);
      return def;
    },
  };
  const fakeCtx = {
    tools: fakeRuntime,
    get(key) {
      return key === 'tools' ? fakeRuntime : undefined;
    },
  };

  const seen = { patched: false, schedulable: false };
  const wrapped = patchedContext(fakeCtx, seen, {
    roleId: 'fast-generic',
    toolName: 'subagent_fast_generic',
    description: ROLE_TABLE['fast-generic'].description,
    mcps: [],
    config: { provider: 'spawn', backgroundMode: 'continuable' },
  });

  wrapped.tools.register({
    name: 'unrelated_tool',
    description: 'unchanged',
    execute() {},
  });
  wrapped.tools.register({
    name: 'subagent_fast_generic',
    description: 'stock',
    parameters: { prompt: {}, run_in_background: {} },
    execute(args) {
      executedArgs = args;
      return 'ok';
    },
  });

  assert.equal(seen.patched, true);
  assert.equal(seen.schedulable, true);
  assert.equal(registered[0].description, 'unchanged');
  assert.ok(registered[1].description.includes(ROLE_TABLE['fast-generic'].description));

  await registered[1].execute({ description: 'check git status', prompt: 'run' }, {});
  assert.equal(executedArgs.description, `fast-generic${ROLE_LABEL_SEPARATOR}check git status`);
});

test('non-schedulable continuable wording tracks agent-name (0.2.2-rc.2+) vs durable-id (0.2.1) host shapes', () => {
  const namedDesc = roleDescription({
    description: ROLE_TABLE.explorer.description,
    backgroundMode: 'continuable',
    schedulable: false,
    named: true,
    inheritsParentContext: false,
  });
  assert.ok(namedDesc.includes('immediately returns its agent name'));
  assert.equal(namedDesc.includes('durable subagent id'), false);
  assert.equal(namedDesc.includes('run_in_background'), false);

  const idDesc = roleDescription({
    description: ROLE_TABLE.explorer.description,
    backgroundMode: 'continuable',
    schedulable: false,
    named: false,
    inheritsParentContext: false,
  });
  assert.ok(idDesc.includes('immediately returns a durable subagent id'));
  assert.equal(idDesc.includes('run_in_background'), false);

  const patchedNamed = patchRoleTool(
    { name: 'subagent_explorer', description: 'stock', parameters: { prompt: {}, name: {} } },
    { toolName: 'subagent_explorer', description: ROLE_TABLE.explorer.description, backgroundMode: 'continuable' },
  );
  assert.ok(patchedNamed.description.includes('immediately returns its agent name'));
  assert.equal(patchedNamed.description.includes('durable subagent id'), false);
  assert.equal(patchedNamed.description.includes('run_in_background'), false);

  const patchedId = patchRoleTool(
    { name: 'subagent_explorer', description: 'stock', parameters: { prompt: {} } },
    { toolName: 'subagent_explorer', description: ROLE_TABLE.explorer.description, backgroundMode: 'continuable' },
  );
  assert.ok(patchedId.description.includes('immediately returns a durable subagent id'));
  assert.equal(patchedId.description.includes('run_in_background'), false);
});
