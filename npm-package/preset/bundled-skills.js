// preset/bundled-skills.js — register the 9 ported oh-my-opencode-slim skills
// inside the `oh-my-dsh-slim` preset scope so they activate only when this
// preset is selected.
//
// Modeled on `@deepseek-ai/dsh-skill-office`: zero external dependencies,
// BUNDLED_SKILL_RANK = 600 so project/custom/user skills cleanly override any
// bundled skill by name, and scoped registration via `ctx.skills.registerProvider`
// so `standard` / `cordis` / custom profiles do not see these skills.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'omds-bundled-skills';
export const inject = ['skills'];

export const BUNDLED_SKILL_PROVIDER = 'omds-bundled';
export const BUNDLED_SKILL_RANK = 600;
export const BUNDLED_SKILL_NAMES = Object.freeze([
  'ai-estimates',
  'clonedeps',
  'codemap',
  'deanchor',
  'deepwork',
  'simplify',
  'step-back',
  'verification-planning',
  'worktrees',
]);
export const SKILLS_ROOT = fileURLToPath(new URL('../skills', import.meta.url));

const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function persistentReadFailure(error) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  return code === 'ENOENT' || code === 'ENOTDIR';
}

function unquoteYamlScalar(raw) {
  const value = raw.trim();
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value
      .slice(1, -1)
      .replace(/\\(.)/g, (_, ch) => (ch === 'n' ? '\n' : ch === 't' ? '\t' : ch === 'r' ? '\r' : ch));
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

/**
 * Parse YAML frontmatter (`name` and `description`) from a SKILL.md string
 * without requiring a runtime YAML dependency.
 * @param raw - raw file text.
 * @param filePath - path for contextual diagnostics.
 * @returns `{ name, description, content }`.
 */
export function parseSkillFrontmatter(raw, filePath = 'SKILL.md') {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
  if (!match) {
    throw new Error(`omds-bundled-skills: ${filePath} has no YAML frontmatter`);
  }
  const fields = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === '' || /^\s*#/.test(line)) continue;
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const key = kv[1];
    let val = kv[2];
    if (val === '|' || val === '>') {
      const folded = val === '>';
      const collected = [];
      while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]) || lines[i + 1].trim() === '')) {
        i += 1;
        collected.push(lines[i].replace(/^\s+/, ''));
      }
      val = collected.join(folded ? ' ' : '\n').trim();
    } else {
      val = unquoteYamlScalar(val);
    }
    fields[key] = val;
  }
  const skillName = typeof fields.name === 'string' ? fields.name.trim() : '';
  const description = typeof fields.description === 'string' ? fields.description.trim() : '';
  if (!skillName || !SKILL_NAME.test(skillName)) {
    throw new Error(`omds-bundled-skills: ${filePath} has missing or invalid skill name`);
  }
  if (!description) {
    throw new Error(`omds-bundled-skills: ${filePath} has no description`);
  }
  return {
    name: skillName,
    description,
    content: raw.slice(match[0].length).trim(),
  };
}

/**
 * Cordis plugin entry: register the bundled oh-my-opencode-slim skill provider
 * in the calling preset's scope layer.
 * @param ctx - scoped preset context carrying `ctx.skills`.
 * @param config - optional `{ skillsRoot }` override for testing.
 */
export function apply(ctx, config = {}) {
  const skillsRoot = config.skillsRoot ?? SKILLS_ROOT;
  const reportedFailures = new Map();

  function failed(skillName, error, persistent) {
    const failure = String(error);
    if (reportedFailures.get(skillName) !== failure) {
      reportedFailures.set(skillName, failure);
      ctx.logger?.warn?.(`omds-bundled-skills: skill "${skillName}" is unavailable: ${failure}`);
    }
    return { kind: 'failed', error, persistent };
  }

  async function readSkill(skillName, signal, fileOverride) {
    const filePath = typeof fileOverride === 'string' ? fileOverride : join(skillsRoot, skillName, 'SKILL.md');
    let raw;
    try {
      raw = await readFile(filePath, { encoding: 'utf8', signal });
    } catch (error) {
      if (signal?.aborted === true) throw error;
      return failed(skillName, error, persistentReadFailure(error));
    }
    let parsed;
    try {
      parsed = parseSkillFrontmatter(raw, filePath);
      if (parsed.name !== skillName) {
        throw new Error(`omds-bundled-skills: ${filePath} frontmatter name "${parsed.name}" does not match "${skillName}"`);
      }
    } catch (error) {
      return failed(skillName, error, true);
    }
    reportedFailures.delete(skillName);
    return { kind: 'loaded', filePath, ...parsed };
  }

  return ctx.skills.registerProvider((control) => ({
    name: BUNDLED_SKILL_PROVIDER,
    async list(options = {}) {
      const reads = await Promise.all(
        BUNDLED_SKILL_NAMES.map(async (skillName) => ({
          skillName,
          read: await readSkill(skillName, options.signal),
        })),
      );
      const candidates = [];
      for (const { skillName, read } of reads) {
        if (read.kind === 'failed') continue;
        const directory = join(skillsRoot, skillName);
        candidates.push({
          name: read.name,
          description: read.description,
          invocation: { modelInvocable: true, userInvocable: true },
          provider: BUNDLED_SKILL_PROVIDER,
          source: 'bundled',
          rank: BUNDLED_SKILL_RANK,
          resourceBase: { kind: 'directory', path: directory },
          path: read.filePath,
          locator: read.filePath,
        });
      }
      return {
        candidates,
        complete: reads.every(({ read }) => read.kind === 'loaded' || read.persistent),
      };
    },
    async get(candidate, options = {}) {
      const read = await readSkill(candidate.name, options.signal, candidate.locator);
      if (read.kind === 'failed') {
        if (!read.persistent) throw read.error;
        control.invalidate();
        return undefined;
      }
      return {
        name: read.name,
        description: read.description,
        invocation: candidate.invocation,
        source: candidate.source,
        provider: BUNDLED_SKILL_PROVIDER,
        resourceBase: candidate.resourceBase,
        path: read.filePath,
        content: read.content,
      };
    },
  }));
}
