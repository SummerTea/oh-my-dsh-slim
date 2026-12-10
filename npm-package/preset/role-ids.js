// preset/role-ids.js — the single role roster.
//
// Dependency-free on purpose: preset/config.js, preset/roles.js and
// lib/config-settings.js all import it, and config-settings.js is imported by
// config.js, so a shared module is what keeps the settings schema from
// drifting behind the roles the preset actually mounts.
//
// The client bundle cannot import Node modules; it keeps a literal copy and
// test/package.test.mjs pins the two lists together.

/** Every delegation role, in presentation and registration order. */
export const ROLE_IDS = Object.freeze([
  'oracle',
  'designer',
  'fixer',
  'explorer',
  'fast-generic',
]);
