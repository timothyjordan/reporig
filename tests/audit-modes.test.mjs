import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF_PATH), '..');
const CLI_PATH = path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'cli.mjs');

function createTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function writeFiles(rootDir, files) {
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(rootDir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
  }
}

function runCli(args, options = {}) {
  try {
    const stdout = execFileSync(process.execPath, [CLI_PATH, ...args], {
      cwd: options.cwd ?? REPO_ROOT,
      encoding: 'utf8',
      timeout: 20000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return {
      exitCode: 0,
      stdout,
      json: JSON.parse(stdout),
    };
  } catch (err) {
    const stdout = err.stdout ? String(err.stdout) : '';
    let json = null;
    try {
      json = JSON.parse(stdout);
    } catch {
      json = null;
    }
    return {
      exitCode: err.status ?? 1,
      stdout,
      stderr: err.stderr ? String(err.stderr) : '',
      json,
    };
  }
}

test('TJ-2380: apply-audit requires at least one mutation flag and rejects reporig fence markers', (t) => {
  const repoDir = createTempDir(t, 'reporig-apply-audit-guards-');
  const scratchDir = createTempDir(t, 'reporig-apply-audit-scratch-');

  writeFiles(repoDir, {
    'AGENTS.md': '# Existing\n',
  });

  // 1. Fails cleanly when zero mutation flags are supplied
  const noFlags = runCli(['apply-audit', '--cwd', repoDir]);
  assert.equal(noFlags.exitCode, 1);
  assert.equal(noFlags.json?.ok, false);
  assert.match(noFlags.json?.error ?? '', /at least one mutation flag/i);

  // 2. Rejects --agents-md scratch file containing reporig fence markers (Review Focus #2)
  const fencedScratch = path.join(scratchDir, 'fenced-agents.md');
  fs.writeFileSync(
    fencedScratch,
    '# AGENTS.md\n\n<!-- reporig:start -->\nManaged\n<!-- reporig:end -->\n',
    'utf8',
  );
  const fencedRes = runCli([
    'apply-audit',
    '--cwd',
    repoDir,
    '--agents-md',
    fencedScratch,
  ]);
  assert.equal(fencedRes.exitCode, 1);
  assert.equal(fencedRes.json?.ok, false);
  assert.match(fencedRes.json?.error ?? '', /fence/i);
  assert.equal(fs.readFileSync(path.join(repoDir, 'AGENTS.md'), 'utf8'), '# Existing\n');
});

test('TJ-2380: apply-audit dry-run previews without mutations and real apply leaves zero reporig footprint', (t) => {
  const repoDir = createTempDir(t, 'reporig-apply-audit-slim-');
  const scratchDir = createTempDir(t, 'reporig-apply-audit-scratch2-');

  writeFiles(repoDir, {
    'agents.md': '# Old Lowercase Agents\n\nBloated notes.\n',
    'CLAUDE.md': '# Standalone Claude Instructions\n\nCustom content.\n',
    '.cursorrules': 'Legacy cursor rules.\n',
    '.gitignore': 'node_modules/\n',
    'packages/api/index.js': 'export const api = true;\n',
  });

  const nextAgentsPath = path.join(scratchDir, 'AGENTS.md');
  const refPath = path.join(scratchDir, 'architecture.md');
  const scopedPath = path.join(scratchDir, 'api-agents.md');
  const nextAgentsContent = [
    '# AGENTS.md',
    '',
    '## Context map',
    '- **Architecture:** `.agents/references/architecture.md`',
    '- **API rules:** `packages/api/AGENTS.md`',
    '',
    '## Boundaries',
    '- Never commit `.env` files.',
    '',
  ].join('\n');
  fs.writeFileSync(nextAgentsPath, nextAgentsContent, 'utf8');
  fs.writeFileSync(refPath, '# Architecture\n\nClean boundaries.\n', 'utf8');
  fs.writeFileSync(scopedPath, '# API Package Rules\n\nKeep routes stateless.\n', 'utf8');

  // 1. --dry-run previews every operation and mutates zero files (Review Focus #4)
  const dryRun = runCli([
    'apply-audit',
    '--cwd',
    repoDir,
    '--agents-md',
    nextAgentsPath,
    '--write-reference',
    `architecture.md=${refPath}`,
    '--write-scoped-agents',
    `packages/api=${scopedPath}`,
    '--claude-bridge',
    '--remove-legacy-files',
    '.cursorrules',
    '--update-gitignore',
    '--dry-run',
  ]);
  assert.equal(dryRun.exitCode, 0, JSON.stringify(dryRun));
  assert.equal(dryRun.json.ok, true);
  assert.equal(dryRun.json.dryRun, true);
  assert.ok(dryRun.json.changedFiles.includes('AGENTS.md'));
  assert.ok(dryRun.json.changedFiles.includes('.agents/references/architecture.md'));
  assert.ok(dryRun.json.changedFiles.includes('packages/api/AGENTS.md'));
  assert.ok(dryRun.json.changedFiles.includes('.cursorrules'));
  assert.ok(dryRun.json.changedFiles.includes('.gitignore'));
  assert.equal(dryRun.json.claudeMd.wouldWrite, false);
  assert.equal(dryRun.json.claudeMd.preservedExisting, true);
  assert.ok(
    dryRun.json.warnings.some((w) => /CLAUDE\.md/i.test(w)),
    'Expected warning when non-bridge CLAUDE.md is preserved without --replace-claude-md',
  );
  // Verify zero mutations on disk during --dry-run
  assert.equal(fs.existsSync(path.join(repoDir, 'agents.md')), true);
  assert.equal(
    fs.readFileSync(path.join(repoDir, 'agents.md'), 'utf8'),
    '# Old Lowercase Agents\n\nBloated notes.\n',
  );
  assert.equal(fs.existsSync(path.join(repoDir, '.agents', 'references', 'architecture.md')), false);
  assert.equal(fs.existsSync(path.join(repoDir, 'packages', 'api', 'AGENTS.md')), false);
  assert.equal(fs.existsSync(path.join(repoDir, '.cursorrules')), true);
  assert.equal(fs.readFileSync(path.join(repoDir, '.gitignore'), 'utf8'), 'node_modules/\n');

  // 2. Real apply with --replace-claude-md writes clean unfenced files and zero reporig footprint
  const applied = runCli([
    'apply-audit',
    '--cwd',
    repoDir,
    '--agents-md',
    nextAgentsPath,
    '--write-reference',
    `architecture.md=${refPath}`,
    '--write-scoped-agents',
    `packages/api=${scopedPath}`,
    '--replace-claude-md',
    '--remove-legacy-files',
    '.cursorrules',
    '--update-gitignore',
  ]);
  assert.equal(applied.exitCode, 0, JSON.stringify(applied));
  assert.equal(applied.json.ok, true);
  assert.equal(applied.json.dryRun, false);
  assert.equal(applied.json.agentsMd.normalizedCaseFrom, 'agents.md');
  assert.equal(applied.json.claudeMd.written, true);
  assert.equal(applied.json.claudeMd.replacedExisting, true);
  assert.deepEqual(applied.json.references, ['architecture.md']);
  assert.deepEqual(applied.json.scopedAgents, ['packages/api/AGENTS.md']);
  assert.deepEqual(applied.json.removedLegacyFiles, ['.cursorrules']);
  assert.equal(applied.json.gitignore.updated, true);

  // Verify exact disk state: uppercase AGENTS.md without fence, @AGENTS.md bridge, .gitignore hygiene, zero reporig footprint
  assert.ok(fs.readdirSync(repoDir).includes('AGENTS.md'));
  assert.equal(fs.readdirSync(repoDir).includes('agents.md'), false);
  const writtenAgents = fs.readFileSync(path.join(repoDir, 'AGENTS.md'), 'utf8');
  assert.equal(writtenAgents, nextAgentsContent);
  assert.equal(writtenAgents.includes('<!-- reporig:start -->'), false);
  assert.equal(fs.readFileSync(path.join(repoDir, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n');
  assert.equal(fs.existsSync(path.join(repoDir, '.cursorrules')), false);
  const gitignoreText = fs.readFileSync(path.join(repoDir, '.gitignore'), 'utf8');
  assert.match(gitignoreText, /^\.env\*$/m);
  assert.match(gitignoreText, /^!\.env\.example$/m);
  assert.equal(gitignoreText.includes('linear-key.txt'), false);

  // Zero reporig footprint: no reporig.json, no self-vendored skills
  assert.equal(fs.existsSync(path.join(repoDir, '.agents', 'reporig.json')), false);
  assert.equal(fs.existsSync(path.join(repoDir, '.agents', 'skills', 'reporig')), false);
  assert.equal(fs.existsSync(path.join(repoDir, '.agents', 'skills', 'reporig-audit')), false);
});

test('TJ-2380: apply-audit migrates custom .claude/skills without vendoring reporig and rolls back on write failure', (t) => {
  // 1. --migrate-claude-skills all consolidates custom skills into .agents/skills without adding reporig
  const migrateRepo = createTempDir(t, 'reporig-apply-audit-migrate-');
  writeFiles(migrateRepo, {
    '.claude/skills/team-deploy/SKILL.md':
      '---\nname: team-deploy\ndescription: Team deploy helper.\n---\n# Team Deploy\n',
  });

  const migrated = runCli([
    'apply-audit',
    '--cwd',
    migrateRepo,
    '--migrate-claude-skills',
    'all',
  ]);
  assert.equal(migrated.exitCode, 0, JSON.stringify(migrated));
  assert.equal(migrated.json.ok, true);
  assert.deepEqual(migrated.json.migratedClaudeSkills, ['team-deploy']);
  assert.equal(
    fs.existsSync(path.join(migrateRepo, '.agents', 'skills', 'team-deploy', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.lstatSync(path.join(migrateRepo, '.claude', 'skills')).isSymbolicLink(),
    true,
  );
  assert.equal(fs.existsSync(path.join(migrateRepo, '.agents', 'skills', 'reporig')), false);
  assert.equal(fs.existsSync(path.join(migrateRepo, '.agents', 'skills', 'reporig-audit')), false);
  assert.equal(fs.existsSync(path.join(migrateRepo, '.agents', 'reporig.json')), false);

  // 2. Mid-flight write failure rolls back prior AGENTS.md and leaves repo intact (Review Focus #4)
  const rollbackRepo = createTempDir(t, 'reporig-apply-audit-rollback-');
  const scratchDir = createTempDir(t, 'reporig-apply-audit-rollback-scratch-');
  const originalAgents = '# Original AGENTS.md\n\nKeep me intact on rollback.\n';
  writeFiles(rollbackRepo, {
    'AGENTS.md': originalAgents,
    '.gitignore': 'node_modules/\n',
  });
  const nextAgentsPath = path.join(scratchDir, 'next-agents.md');
  fs.writeFileSync(nextAgentsPath, '# Replacement AGENTS.md\n', 'utf8');

  // Make .gitignore read-only so writing .gitignore fails after AGENTS.md is already written
  const gitignorePath = path.join(rollbackRepo, '.gitignore');
  fs.chmodSync(gitignorePath, 0o444);
  try {
    const failed = runCli([
      'apply-audit',
      '--cwd',
      rollbackRepo,
      '--agents-md',
      nextAgentsPath,
      '--update-gitignore',
    ]);
    assert.equal(failed.exitCode, 1);
    assert.equal(failed.json?.ok, false);
    assert.equal(
      fs.readFileSync(path.join(rollbackRepo, 'AGENTS.md'), 'utf8'),
      originalAgents,
      'Expected AGENTS.md to roll back to original content after mid-flight write failure',
    );
    assert.equal(
      fs.readFileSync(gitignorePath, 'utf8'),
      'node_modules/\n',
    );
  } finally {
    fs.chmodSync(gitignorePath, 0o644);
  }
});

test('audit-modes.test.mjs obeys prose hygiene (no em dashes or spaced hyphens)', () => {
  const text = fs.readFileSync(SELF_PATH, 'utf8');
  assert.equal(text.includes('\u2014'), false, `Found em dash in ${SELF_PATH}`);
  assert.equal(/\x20--?\x20/.test(text), false, `Found spaced hyphen in ${SELF_PATH}`);
});
