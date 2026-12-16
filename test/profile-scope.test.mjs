import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../npm-package/preset/subagent-roles.js';

test('request and created listeners reject foreign preset composition scopes including bundled listener', async () => {
 const requestHandlers = [];
 const createdHandlers = [];
 const scope = { scopeOf: ctx => ctx?.composition, scopeChainOf: composition => composition === undefined ? [] : [composition] };
 const profiles = { a: { roles: { oracle: { temperature: 0.2, effort: 'none' } } }, b: { roles: { oracle: { temperature: 0.8, effort: 'none' } } }, c: { roles: { oracle: { provider: 'p2', model: 'm2', temperature: 0.8, effort: 'low' } } } };
 const make = (composition, profileId) => ({
  composition,
  loader: { config: { bareModuleBaseUrl: new URL('../npm-package/', import.meta.url).href }, internal: { import: async () => scope } },
  get: key => key === 'omdsProfiles' ? { read: id => profiles[id] } : key === 'llm' ? { resolveModelInfo: async () => ({ reasoning: { efforts: [{ id: 'low' }] } }) } : undefined,
  effect: factory => factory(),
  on: (event, handler) => {
   if (event === 'agent/request') requestHandlers.push(handler);
   if (event === 'agent/created') createdHandlers.push(handler);
   return () => {};
  },
 });
 apply(make('bundled'), {}); apply(make('a', 'a'), { profileId: 'a' }); apply(make('b', 'b'), { profileId: 'b' }); apply(make('c', 'c'), { profileId: 'c' });
 const agent = (composition, extra = {}) => ({ ...extra, ctx: { composition }, session: { header: { origin: 'subagent', delegationDepth: 1 }, ownEvents: () => [{ type: 'subagent/descriptor', data: { persona: 'Internal role id: oh-my-dsh-slim-role:oracle.', mode: 'continuable' } }] } });
 const run = payload => requestHandlers.reduceRight((next, handler) => () => handler(payload, next), async () => ({ temperature: 0.4, reasoningEffort: 'high' }))();
 const [a, b] = await Promise.all([run({ agent: agent('a') }), run({ agent: agent('b') })]);
 assert.equal(a.temperature, 0.2); assert.equal(b.temperature, 0.8);
 assert.equal(a.reasoningEffort, 'high'); assert.equal(b.reasoningEffort, 'high');

 const selected = [];
 const createdA = agent('a', { model: { current: () => ({ provider: 'p1', model: 'm1', reasoningEffort: 'high' }), select: (s) => selected.push(s) } });
 for (const handler of createdHandlers) await handler({ agent: createdA });
 assert.deepEqual(selected, [], 'foreign composition listeners (b / bundled) must not select on agent a');
});
