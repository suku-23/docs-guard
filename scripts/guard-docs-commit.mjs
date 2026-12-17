#!/usr/bin/env node
/**
 * guard-docs-commit.mjs: a change to the product ships with its documentation,
 * or the commit message says why it needs none.
 *
 * Run by the commit-msg hook. It looks at the files staged for this commit:
 *
 *   - no product file staged          -> allowed
 *   - product file + a doc staged     -> allowed
 *   - product file, no doc, and a line in the message like
 *         Docs: none - renames a local variable, nothing a reader would see
 *                                      -> allowed (the reason must be real: 15+ characters)
 *   - product file, no doc, no reason -> REFUSED
 *
 * What counts as product and as a doc is in agent-kit.config.json ("docsGuard").
 *
 * What this does NOT prove: that the doc is true, or that it is the right doc.
 * It proves one was touched. It also cannot see a `git commit --amend` that only
 * edits the message, and `git commit --no-verify` skips every hook.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DEFAULTS, git, loadConfig, matchesAny, repoRoot } from './kit-lib.mjs';

/** The message as git will keep it: no comment lines, nothing below the scissors line. */
export function cleanMessage(raw) {
  const text = String(raw || '');
  const cut = text.search(/^# -{4,} >8 -{4,}/m);
  return (cut >= 0 ? text.slice(0, cut) : text)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('#'))
    .join('\n')
    .trim();
}

/**
 * The whole rule, with no git in it, so it can be tested directly.
 * @param {{ staged: string[], message: string, rules?: object }} input
 * @returns {{ ok: boolean, reason: string, product: string[], documents: string[] }}
 */
export function docsVerdict({ staged, message, rules = DEFAULTS.docsGuard }) {
  const r = { ...DEFAULTS.docsGuard, ...rules };
  const documents = staged.filter((f) => matchesAny(f, r.docs));
  const product = staged.filter(
    (f) => !matchesAny(f, r.docs) && !matchesAny(f, r.ignore) && matchesAny(f, r.product),
  );
  const text = cleanMessage(message);
  const firstLine = text.split('\n')[0] || '';

  if (/^(Merge|Revert) /.test(firstLine)) {
    return { ok: true, reason: 'a merge or a revert carries the docs of what it merges or reverts', product, documents };
  }
  if (product.length === 0) {
    return { ok: true, reason: 'no product files in this commit', product, documents };
  }
  if (documents.length > 0) {
    return { ok: true, reason: `documented in ${documents.join(', ')}`, product, documents };
  }
  const min = Math.max(1, Number(r.reasonMinChars) || 15);
  const escape = text.match(new RegExp(`^Docs:\\s*none\\s*[—–-]\\s*(.{${min},})$`, 'im'));
  if (escape) {
    return { ok: true, reason: `no docs needed: ${escape[1].trim()}`, product, documents };
  }
  const short = /^Docs:\s*none\b/im.test(text);
  return {
    ok: false,
    reason: short
      ? `"Docs: none" needs a reason of at least ${min} characters after a dash, e.g. "Docs: none - renames a local variable, nothing a reader would see".`
      : 'This commit changes the product but no document. Add the doc to the SAME commit, or, if it really needs none, add a line to the message: "Docs: none - <reason>".',
    product,
    documents,
  };
}

function stagedFiles() {
  return git(['diff', '--cached', '--name-only'])
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

const runDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectly) {
  try {
    const config = loadConfig(repoRoot());
    const messageFile = process.argv[2];
    const message = messageFile ? readFileSync(messageFile, 'utf8') : '';
    const verdict = docsVerdict({ staged: stagedFiles(), message, rules: config.docsGuard });
    if (!verdict.ok) {
      const shown = verdict.product.slice(0, 8).join(', ') + (verdict.product.length > 8 ? ', ...' : '');
      console.error('\n  COMMIT REFUSED: the docs ship with the change.');
      console.error(`  ${verdict.reason}`);
      console.error(`  Product files in this commit: ${shown}`);
      console.error(`  Docs are: ${config.docsGuard.docs.join(', ')} (agent-kit.config.json)\n`);
      process.exit(1);
    }
  } catch (error) {
    // The guard could not run. Say so and stop the commit: a guard that fails open is not a guard.
    console.error(`\n  COMMIT REFUSED: the docs guard could not run: ${error.message.split('\n')[0]}\n`);
    process.exit(2);
  }
}
