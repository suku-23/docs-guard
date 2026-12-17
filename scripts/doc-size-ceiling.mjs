#!/usr/bin/env node
/**
 * doc-size-ceiling.mjs: the file every agent re-reads on every step stays small.
 *
 *   node scripts/doc-size-ceiling.mjs                  every file in "sizeCeilings", as it is on disk
 *   node scripts/doc-size-ceiling.mjs --staged         only files this commit changes, as staged (the commit hook)
 *   node scripts/doc-size-ceiling.mjs CLAUDE.md 30000  one file against one ceiling
 *
 * Exit 0: under the ceiling. Exit 1: over it. Exit 2: the check could not run.
 *
 * The ceiling is in BYTES of the file as it is read, so re-wrapping lines hides
 * nothing. It proves the size. It does not prove the words are true.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { git, loadConfig, repoRoot } from './kit-lib.mjs';

/** The rule, with no files in it. Returns null when the size fits, or the complaint. */
export function overCeiling(file, bytes, ceiling) {
  return bytes > ceiling
    ? `${file} is ${bytes} bytes, over its ${ceiling}-byte ceiling. Move the story to the document that owns it and keep one line here.`
    : null;
}

function sizeOnDisk(root, file) {
  const path = join(root, file);
  return existsSync(path) ? Buffer.byteLength(readFileSync(path)) : null;
}

/** Size of the staged copy, or null when this commit does not change the file. */
function sizeStaged(file, changed) {
  if (!changed.has(file)) return null;
  try {
    return Number(git(['cat-file', '-s', `:${file}`]).trim());
  } catch {
    return null; // staged as a deletion
  }
}

function main() {
  const root = repoRoot();
  const args = process.argv.slice(2);
  const staged = args.includes('--staged');
  const positional = args.filter((a) => !a.startsWith('--'));

  let ceilings;
  if (positional.length === 2) {
    const bytes = Number(positional[1]);
    if (!Number.isFinite(bytes) || bytes <= 0) throw new Error(`"${positional[1]}" is not a number of bytes`);
    if (!existsSync(join(root, positional[0]))) throw new Error(`${positional[0]} does not exist`);
    ceilings = { [positional[0]]: bytes };
  } else if (positional.length === 0) {
    ceilings = loadConfig(root).sizeCeilings;
  } else {
    throw new Error('give a file AND a ceiling in bytes, or neither');
  }

  const changed = staged
    ? new Set(git(['diff', '--cached', '--name-only']).split('\n').map((s) => s.trim()).filter(Boolean))
    : null;

  const problems = [];
  for (const [file, ceiling] of Object.entries(ceilings)) {
    const size = staged ? sizeStaged(file, changed) : sizeOnDisk(root, file);
    if (size === null) {
      if (!staged) console.log(`size ceiling: ${file} not found, nothing to measure`);
      continue;
    }
    const problem = overCeiling(file, size, Number(ceiling));
    if (problem) problems.push(problem);
    else if (!staged) console.log(`size ceiling: ${file} is ${size} of ${ceiling} bytes (${Math.round((size / ceiling) * 100)}%)`);
  }

  if (problems.length === 0) return 0;
  console.error(`\n  ${staged ? 'COMMIT REFUSED' : 'SIZE CEILING FAILED'}: an always-read file is too big.`);
  for (const p of problems) console.error(`  ${p}`);
  console.error('  To raise a ceiling, change "sizeCeilings" in agent-kit.config.json and say why in the same commit.\n');
  return 1;
}

const runDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectly) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(`\n  size ceiling: the check could not run: ${error.message.split('\n')[0]}\n`);
    process.exit(2);
  }
}
