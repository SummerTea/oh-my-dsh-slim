// Opt-in REAL-MODEL delegation smoke: boot an installed DSH host, mount the
// production role composition and one production role row, and let a real
// provider run the child. Everything else in this repo can pass with a fake
// route; this is the only check that a delegation actually completes against a
// live model through this preset's child composition.
//
// It asserts, from the child's own first prompt and its settlement notice:
//   * the role persona reached the child
//   * the role's restricted tool surface really applied
//   * the child finished a real model turn and its answer came back
//
// Usage (opt-in), from the repository root:
//   DSH_HOST_ANCHOR=<installed dsh>/lib/bin.js OMDS_REAL_MODEL=1 \
//     node --expose-internals test/real-model-delegation.cjs
//
// Provider configuration comes from the environment so no secret lives in the
// repository:
//   OMDS_REAL_PROVIDER   provider id to register          (default asiainfo)
//   OMDS_REAL_MODEL      model id under that provider     (default volc/deepseek-v4-1-flash)
//   OMDS_REAL_BASE_URL   OpenAI-compatible base URL       (required)
//   OMDS_REAL_API_KEY_ENV  env var holding the key        (default ASIAINFO_API_KEY)
// A managed credential store is honoured too: when $DSH_HOME/.credentials.yaml
// exists it is copied into the isolated home, so `apiKeyEnv` resolves the same
// way it does in the desktop app.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { randomUUID } = require('node:crypto');

const anchor = process.env.DSH_HOST_ANCHOR;
if (!anchor || !path.isAbsolute(anchor)) throw new Error('Set DSH_HOST_ANCHOR to an absolute installed DSH host JS entry');
if (process.env.OMDS_REAL_MODEL !== '1') {
  console.log('SKIP real-model delegation: set OMDS_REAL_MODEL=1 (and the OMDS_REAL_* provider variables) to run it');
  process.exit(0);
}
const PROVIDER = process.env.OMDS_REAL_PROVIDER ?? 'asiainfo';
const MODEL = process.env.OMDS_REAL_MODEL_ID ?? 'volc/deepseek-v4-1-flash';
const BASE_URL = process.env.OMDS_REAL_BASE_URL;
const API_KEY_ENV = process.env.OMDS_REAL_API_KEY_ENV ?? 'ASIAINFO_API_KEY';
if (!BASE_URL) throw new Error('Set OMDS_REAL_BASE_URL to the provider\'s OpenAI-compatible base URL');

const requireHost = createRequire(anchor);
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'omds-real-model-'));
fs.chmodSync(temporary, 0o700);
// The preset resolves bare `@deepseek-ai/*` imports through the host loader
// against this profile's base URL. A bare temp profile has no node_modules, so
// link the installed host's scope in.
fs.mkdirSync(path.join(temporary, 'node_modules'), { recursive: true });
fs.symlinkSync(
  path.join(path.dirname(requireHost.resolve('@deepseek-ai/dsh/package.json')), '..'),
  path.join(temporary, 'node_modules', '@deepseek-ai'),
  'dir',
);
const originalHome = process.env.DSH_HOME;
process.env.DSH_HOME = temporary;
delete process.env.DSH_PROFILE;
process.argv[1] = anchor;

// The managed credential store is the only place the key lives in the desktop
// profile; copy it into the isolated home (0700) and delete it with the run.
if (originalHome !== undefined) {
  const credentials = path.join(originalHome, '.credentials.yaml');
  if (fs.existsSync(credentials)) {
    fs.copyFileSync(credentials, path.join(temporary, '.credentials.yaml'));
    fs.chmodSync(path.join(temporary, '.credentials.yaml'), 0o600);
  }
}

const hostImport = (name) => import(pathToFileURL(requireHost.resolve(name)).href);
const packageDir = path.resolve(__dirname, '../npm-package');
const log = (...args) => console.log('[real-model]', ...args);

const CONFIG_PATH = path.join(temporary, 'config.json');
process.env.OH_MY_DSH_SLIM_CONFIG = CONFIG_PATH;
fs.writeFileSync(CONFIG_PATH, JSON.stringify({
  roles: { 'fast-generic': { enabled: true } },
}));

(async () => {
  let ctx;
  try {
    const yaml = requireHost('js-yaml');
    const { boot } = await hostImport('@deepseek-ai/dsh-app-boot');
    const baseDir = path.dirname(requireHost.resolve('@deepseek-ai/dsh-base/package.json'));
    const JsExpr = new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: (data) => ({ __jsExpr: data }) });
    const rows = yaml.load(fs.readFileSync(path.join(baseDir, 'cordis.patch.yml'), 'utf8'), {
      schema: yaml.JSON_SCHEMA.extend(JsExpr),
    }).flatMap((patch) => patch.insert ?? []);
    for (const row of rows) if (['session-title-llm', 'session-query-sqlite', 'hmr'].includes(row.id)) row.disabled = true;
    // A real provider, registered the way the desktop profile registers it.
    const providerRow = {
      id: 'llm-pi-ai',
      name: '@deepseek-ai/dsh-llm-pi-ai',
      config: {
        providers: {
          [PROVIDER]: {
            apiKeyEnv: API_KEY_ENV,
            api: 'openai-completions',
            baseURL: BASE_URL,
            models: [{ id: MODEL, name: MODEL, contextWindow: 1000000, input: ['text', 'image'], reasoningEfforts: { high: 'high', max: 'max' } }],
          },
        },
      },
    };
    const existing = rows.findIndex((row) => row.id === 'llm-pi-ai');
    if (existing >= 0) rows[existing] = providerRow; else rows.push(providerRow);
    const configPath = path.join(temporary, 'smoke.yml');
    fs.writeFileSync(configPath, yaml.dump(rows));
    fs.writeFileSync(path.join(temporary, 'package.json'), JSON.stringify({ name: 'omds-real-model-smoke', private: true }));
    const smokeHome = path.join(temporary, 'home');
    fs.mkdirSync(smokeHome);
    const profileContext = {
      home: smokeHome, dir: temporary, patchPath: path.join(temporary, 'cordis.patch.yml'),
      installAnchor: anchor, name: 'omds-real-model-smoke', startedBundles: [], bundles: [], overlays: [], overlayPaths: [],
    };
    ctx = await boot('omds-real-model-smoke', configPath, [], (root) => { root.provide('profileContext', profileContext); }, pathToFileURL(anchor).href);
    log('booted');

    const composition = await import(pathToFileURL(path.join(packageDir, 'preset/role-composition.js')).href);
    const roles = await import(pathToFileURL(path.join(packageDir, 'preset/roles.js')).href);
    const config = await import(pathToFileURL(path.join(packageDir, 'preset/config.js')).href);
    const bundled = await import(pathToFileURL(path.join(packageDir, 'preset/bundled-skills.js')).href);
    config.resetConfigForTests();

    const assemblies = new Map();
    const created = new Map();
    const settled = [];
    ctx.on('agent/created', ({ agent }) => {
      const descriptor = (agent.session?.ownEvents?.() ?? []).find((event) => event.type === 'subagent/descriptor');
      if (descriptor !== undefined) created.set(agent.id, { label: descriptor.data?.label, role: roles.roleIdForAgent(agent), agent });
    });
    ctx.on('system-prompt/assemble', async (assembly, context, next) => {
      const id = context.agent?.id;
      if (id !== undefined) {
        assemblies.set(id, {
          isChild: (context.agent?.session?.ownEvents?.() ?? []).some((event) => event.type === 'subagent/descriptor'),
          text: assembly.sections.map((section) => String(section.text)).join('\n'),
          tools: context.toolStep
            ? context.toolStep.declarations.map((tool) => tool.name)
            : context.toolSet
              ? [...context.toolSet.view(context.scope).keys()]
              : (assembly.tools ? assembly.tools.map((tool) => tool.name) : (context.agent?.ctx?.tools?.schemas?.(context.scope) ?? []).map((tool) => tool.name)),
        });
      }
      return next();
    });
    ctx.on('agent/inbox/inserted', ({ agent, message }) => {
      if (message?.source?.kind !== 'subagent-settled') return;
      settled.push({
        parent: agent?.id,
        child: message.source.senderSessionId,
        text: (message.content ?? []).filter((block) => block.type === 'text').map((block) => block.text).join(''),
      });
    });

    await ctx.plugin(composition);
    // Skills infrastructure, exactly as the preset mounts it (whole module, so
    // its `inject` list travels with it), so the child's catalog comes from the
    // bundled provider plus the role's shadow layer.
    // The base composition already mounts skill-filesystem and tool-skill in
    // the host plane (only web mode moves them into the preset), so this smoke
    // adds just the bundled provider — registering the other two again would
    // collide on the provider name "filesystem".
    await ctx.plugin({ name: bundled.name, inject: bundled.inject, apply: bundled.apply });
    for (const [roleId, toolId] of [['fast-generic', 'tool-subagent-fast-generic']]) {
      await ctx.plugin(roles, {
        definition: { roleId, toolName: toolId.replace(/-/g, '_').replace('tool_subagent_', 'subagent_') },
        provider: 'spawn',
        backgroundMode: 'continuable',
        maxDepth: 1,
      });
    }

    await new Promise((resolve, reject) => {
      ctx.inject(['agents', 'systemPrompt', 'tools', 'loader', 'subagents'], async (c) => {
        try {
          const scope = await hostImport('@deepseek-ai/dsh-scope');
          const parent = (await c.agents.create({ sessionId: 'real-model-root-' + randomUUID(), meta: { cwd: process.cwd() } })).agent;
          parent.options = { ...parent.options, provider: PROVIDER, model: MODEL };
          parent.model?.select?.({ provider: PROVIDER, model: MODEL });

          const call = async (toolName, description, prompt) => {
            const tool = c.tools.get(toolName, scope.scopeOf(parent.ctx));
            assert.ok(tool, `the production row registered ${toolName}`);
            return tool.execute({ description, prompt }, { agent: parent, signal: new AbortController().signal });
          };

          // ---- 1. a REAL child turn through the preset composition ----
          const result = await call('subagent_fast_generic', 'real model probe', [
            'Run exactly this shell command in the current directory and report its exit code and first line of output:',
            'git status --porcelain',
            'Do not edit any file. Keep the answer to two lines.',
          ].join('\n'));
          log('delegation result', JSON.stringify(result));
          assert.equal(result.kind, 'activation');
          const childId = created.size === 1 ? [...created.keys()][0] : undefined;
          assert.ok(childId, 'the tool created a child');

          // Wait for the settlement notice (the child runs a real model turn).
          const deadline = Date.now() + 180000;
          while (settled.length === 0 && Date.now() < deadline) await new Promise((done) => setTimeout(done, 500));
          assert.ok(settled.some((entry) => entry.child === childId), 'the child settled within 180s');
          log('settled', JSON.stringify(settled));

          const child = created.get(childId);
          assert.equal(child.role, 'fast-generic', 'roleIdForAgent resolves the role from the wrapper label');
          assert.equal(child.label, 'fast-generic · real model probe', 'the wrapper prefixes the label');
          const childAssembly = assemblies.get(childId);
          assert.ok(childAssembly, 'the child assembled its first prompt');
          assert.match(childAssembly.text, /You are a fast generic execution agent for routine mechanical command work/, 'the fast-generic persona reached the child');
          const shellTool = process.platform === 'win32' ? 'pwsh' : 'bash';
          for (const name of ['read', 'glob', 'grep', shellTool]) assert.ok(childAssembly.tools.includes(name), 'fast-generic keeps ' + name);
          for (const name of ['edit', 'apply_patch', 'write', 'skill', 'subagent', 'subagent_fork', 'subagent_fast_generic', 'workflow']) {
            assert.ok(!childAssembly.tools.includes(name), 'fast-generic must not have ' + name + ': ' + JSON.stringify(childAssembly.tools));
          }

          // The settlement notice carries the child's outcome and final answer
          // (the smoke disables session-query-sqlite, so the notice is the read
          // path — the same one an orchestrator sees).
          const notice = settled.find((entry) => entry.child === childId);
          const text = notice?.text ?? '';
          assert.ok(text.trim().length > 0, 'the settlement notice carries the child answer, got: ' + JSON.stringify(text));
          log('child answer', text.slice(0, 400).replace(/\n/g, ' ⏎ '));
          assert.ok(text.length > 0, 'the child answer is non-empty');
          log('REAL_MODEL_DELEGATION_PASS', JSON.stringify({ tools: childAssembly.tools.length, answerChars: text.length }));

          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
  } catch (error) {
    console.error('[real-model] FAILED', error);
    process.exitCode = 1;
  } finally {
    setTimeout(async () => {
      if (ctx) await ctx.fiber.dispose().catch(() => {});
      assert.ok(path.basename(temporary).startsWith('omds-real-model-'), 'refusing to delete an unexpected path');
      fs.rmSync(temporary, { recursive: true, force: true });
      process.exit(process.exitCode ?? 0);
    }, 2000);
  }
})().catch((error) => { console.error(error); process.exit(1); });
