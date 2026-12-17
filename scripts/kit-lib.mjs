/**
 * kit-lib.mjs: the few things both scripts share.
 * Reads agent-kit.config.json from the repository root, matches paths against
 * simple patterns, and runs git. Needs Node 18 or newer and nothing else.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const CONFIG_FILE = 'agent-kit.config.json';

/** What the scripts use when the config file, or a key in it, is missing. */
export const DEFAULTS = {
  docsGuard: {
    product: ['**'],
    docs: ['*.md', 'docs/'],
    ignore: ['.gitignore', '.gitattributes', '.editorconfig', 'LICENSE*'],
    reasonMinChars: 15,
  },
  sizeCeilings: { 'CLAUDE.md': 60000 },
};

/** Run git and return what it printed. Throws when git fails. */
export function git(args, options = {}) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
}

export function repoRoot() {
  return git(['rev-parse', '--show-toplevel']).trim();
}

/** Keys that start with "_" are notes for people, never settings. */
function withoutNotes(section) {
  const out = {};
  for (const [key, value] of Object.entries(section || {})) {
    if (!key.startsWith('_')) out[key] = value;
  }
  return out;
}

/**
 * The settings: the defaults, with whatever the config file says on top.
 * A config file that cannot be read as JSON is an error, said out loud. A guard
 * that quietly fell back to defaults would be checking the wrong rules.
 */
export function loadConfig(root) {
  const file = join(root, CONFIG_FILE);
  let fromFile = {};
  if (existsSync(file)) {
    try {
      fromFile = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      throw new Error(`${CONFIG_FILE} is not valid JSON (${error.message}). Fix it, or delete it to use the defaults.`);
    }
  }
  const config = {};
  for (const section of Object.keys(DEFAULTS)) {
    const given = withoutNotes(fromFile[section]);
    // sizeCeilings is a list of files, so the file's list replaces the default list.
    config[section] = section === 'sizeCeilings' && Object.keys(given).length > 0
      ? given
      : { ...DEFAULTS[section], ...given };
  }
  return config;
}

/**
 * A path pattern as a regular expression.
 *   *      anything inside one folder
 *   **     anything, across folders
 *   name/  everything under that folder
 */
export function patternToRegExp(pattern) {
  let p = String(pattern).trim().replace(/^\.\//, '');
  if (p.endsWith('/')) p += '**';
  let re = '';
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '*' && p[i + 1] === '*') {
      if (p[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

export function matchesAny(file, patterns) {
  const path = String(file).replace(/\\/g, '/');
  return (patterns || []).some((pattern) => patternToRegExp(pattern).test(path));
}

/** The value after a flag such as `--head abc123`, or undefined. */
export function flagValue(name, argv = process.argv) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}
