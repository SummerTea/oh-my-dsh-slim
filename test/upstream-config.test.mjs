import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadConfig, resetConfigForTests } from '../npm-package/preset/config.js';
import { ROLE_IDS } from '../npm-package/preset/role-ids.js';

function withTempConfig(doc, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'omds-cfg-test-'));
  const filePath = join(dir, 'config.json');
  writeFileSync(filePath, typeof doc === 'string' ? doc : JSON.stringify(doc));
  const prevCfg = process.env.OH_MY_DSH_SLIM_CONFIG;
  const prevHome = process.env.DSH_HOME;
  process.env.OH_MY_DSH_SLIM_CONFIG = filePath;
  process.env.DSH_HOME = join(dir, 'empty-dsh-home');
  resetConfigForTests();
  try {
    return fn(filePath, dir);
  } finally {
    if (prevCfg === undefined) delete process.env.OH_MY_DSH_SLIM_CONFIG;
    else process.env.OH_MY_DSH_SLIM_CONFIG = prevCfg;
    if (prevHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = prevHome;
    resetConfigForTests();
    rmSync(dir, { recursive: true, force: true });
  }
}

test('factory defaults establish five specialist roles, oracle simplify skill, empty remote MCPs, and session inheritance', () => {
  withTempConfig({}, () => {
    const cfg = loadConfig();
    assert.deepEqual(Object.keys(cfg.roles).sort(), [...ROLE_IDS].sort());
    assert.deepEqual(cfg.servers, {});
    assert.deepEqual(cfg.orchestrator.skills, ['*']);
    assert.deepEqual(cfg.roles.oracle.skills, ['simplify']);
    assert.deepEqual(cfg.roles.explorer.skills, []);
    assert.deepEqual(cfg.roles.designer.skills, []);
    assert.deepEqual(cfg.roles.fixer.skills, []);
    assert.deepEqual(cfg.roles['fast-generic'].skills, []);
    assert.deepEqual(cfg.roles.explorer.mcps, []);
    assert.deepEqual(cfg.roles.oracle.mcps, []);

    for (const roleId of ROLE_IDS) {
      assert.equal(cfg.roles[roleId].provider, undefined);
      assert.equal(cfg.roles[roleId].model, undefined);
      assert.equal(cfg.roles[roleId].effort, undefined);
      assert.equal(cfg.roles[roleId].maxTokens, undefined);
    }
  });
});

test('merge precedence applies presets < roles < advanced.roles with whole-array replace for skills and union for deny', () => {
  withTempConfig(
    {
      preset: 'my-dsh-normal',
      orchestrator: { skills: ['*', '!ai-estimates'] },
      presets: {
        'my-dsh-normal': {
          explorer: { skills: ['codemap'], deny: ['grep'] },
        },
      },
      roles: {
        explorer: { skills: ['deepwork'] },
        oracle: {
          provider: 'deepseek-official',
          model: 'deepseek-chat',
          effort: 'high',
          skills: ['*', '!deepwork'],
        },
      },
      advanced: {
        roles: {
          explorer: { deny: ['bash'], personaAppend: 'Verify every path.' },
        },
      },
    },
    () => {
      const cfg = loadConfig();
      assert.deepEqual(cfg.roles.explorer.skills, ['deepwork']);
      assert.ok(cfg.roles.explorer.deny.includes('bash'));
      assert.ok(cfg.roles.explorer.deny.includes('edit'));
      assert.equal(cfg.roles.explorer.personaAppend, 'Verify every path.');

      assert.equal(cfg.roles.oracle.provider, 'deepseek-official');
      assert.equal(cfg.roles.oracle.model, 'deepseek-chat');
      assert.equal(cfg.roles.oracle.effort, 'high');
      assert.deepEqual(cfg.roles.oracle.skills, ['*', '!deepwork']);

      assert.deepEqual(cfg.orchestrator.skills, ['*', '!ai-estimates']);
    },
  );
});

test('half-route provider or model alone falls back to session inheritance', () => {
  withTempConfig(
    {
      roles: {
        oracle: { provider: 'deepseek-official' },
        fixer: { model: 'deepseek-chat' },
      },
    },
    () => {
      const cfg = loadConfig();
      assert.equal(cfg.roles.oracle.provider, undefined);
      assert.equal(cfg.roles.oracle.model, undefined);
      assert.equal(cfg.roles.fixer.provider, undefined);
      assert.equal(cfg.roles.fixer.model, undefined);
    },
  );
});

test('validateSkillGrants rejects malformed role or orchestrator skill grants', () => {
  withTempConfig(
    {
      roles: {
        oracle: { skills: ['Bad_Skill_Name'] },
      },
    },
    () => {
      assert.throws(() => loadConfig(), /skill|Bad_Skill_Name|oracle/i);
    },
  );

  withTempConfig(
    {
      orchestrator: { skills: 'simplify' },
    },
    () => {
      assert.throws(() => loadConfig(), /skill|orchestrator|array/i);
    },
  );
});

test('legacy pre-refactor config keys (librarian, observer, council seats) are tolerated cleanly without throwing', () => {
  withTempConfig(
    {
      preset: 'my-dsh-normal',
      presets: {
        'my-dsh-normal': {
          librarian: { enabled: true, mcps: ['context7'] },
          observer: { enabled: false },
          'councillor-alpha': { enabled: true, provider: 'p', model: 'm' },
          council: { enabled: true },
        },
      },
      roles: {
        librarian: { mcps: ['gh_grep'] },
        observer: { enabled: true },
        'councillor-beta': { enabled: true },
        council: { enabled: false },
        fixer: { enabled: true, skills: ['step-back'] },
      },
      advanced: {
        roles: {
          'councillor-gamma': { personaAppend: 'legacy' },
        },
      },
    },
    () => {
      const cfg = loadConfig();
      assert.deepEqual(Object.keys(cfg.roles).sort(), [...ROLE_IDS].sort());
      assert.equal(cfg.roles.librarian, undefined);
      assert.equal(cfg.roles.observer, undefined);
      assert.equal(cfg.roles.council, undefined);
      assert.equal(cfg.roles['councillor-alpha'], undefined);
      assert.deepEqual(cfg.roles.fixer.skills, ['step-back']);
    },
  );
});

test('OH_MY_DSH_SLIM_CONFIG takes precedence over native settings and legacy home file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'omds-cfg-prio-'));
  const overridePath = join(dir, 'override.json');
  const homeDir = join(dir, 'dsh-home');
  writeFileSync(overridePath, JSON.stringify({ roles: { oracle: { skills: ['codemap'] } } }));
  const prevCfg = process.env.OH_MY_DSH_SLIM_CONFIG;
  const prevHome = process.env.DSH_HOME;
  process.env.OH_MY_DSH_SLIM_CONFIG = overridePath;
  process.env.DSH_HOME = homeDir;
  resetConfigForTests();
  try {
    const mockSettingsCtx = {
      get: key =>
        key === 'settings'
          ? {
              describe: () => [
                {
                  ns: 'oh-my-dsh-slim',
                  user: { roles: { oracle: { skills: ['deepwork'] } } },
                  value: { roles: { oracle: { skills: ['deepwork'] } } },
                },
              ],
            }
          : undefined,
    };
    const cfg = loadConfig(mockSettingsCtx);
    assert.deepEqual(cfg.roles.oracle.skills, ['codemap']);
  } finally {
    if (prevCfg === undefined) delete process.env.OH_MY_DSH_SLIM_CONFIG;
    else process.env.OH_MY_DSH_SLIM_CONFIG = prevCfg;
    if (prevHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = prevHome;
    resetConfigForTests();
    rmSync(dir, { recursive: true, force: true });
  }
});
