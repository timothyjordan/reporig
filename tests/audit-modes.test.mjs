import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
  // and preserves any existing reporig-managed THIRD_PARTY_NOTICES.md untouched
  const migrateRepo = createTempDir(t, 'reporig-apply-audit-migrate-');
  const existingManagedNotices =
    '<!-- reporig:third-party-notices -->\n# Third-Party Notices\n\nExisting notice content.\n';
  writeFiles(migrateRepo, {
    '.claude/skills/team-deploy/SKILL.md':
      '---\nname: team-deploy\ndescription: Team deploy helper.\n---\n# Team Deploy\n',
    '.agents/THIRD_PARTY_NOTICES.md': existingManagedNotices,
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
  assert.equal(
    fs.readFileSync(path.join(migrateRepo, '.agents', 'THIRD_PARTY_NOTICES.md'), 'utf8'),
    existingManagedNotices,
    'apply-audit --migrate-claude-skills must never delete an existing THIRD_PARTY_NOTICES.md',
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

function gitRun(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: 'Reporig Test',
      GIT_AUTHOR_EMAIL: 'test@reporig.dev',
      GIT_COMMITTER_NAME: 'Reporig Test',
      GIT_COMMITTER_EMAIL: 'test@reporig.dev',
    },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

test('TJ-2380: preset --mode audit, apply in audit mode, fence guards, and --ack-findings', (t) => {
  const mitRepo = createTempDir(t, 'reporig-audit-mode-mit-');
  const unlicensedRepo = createTempDir(t, 'reporig-audit-mode-unlicensed-');
  const scratchDir = createTempDir(t, 'reporig-audit-mode-scratch-');

  writeFiles(mitRepo, {
    LICENSE:
      'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\n',
    'package.json': JSON.stringify({
      name: 'mit-audit-app',
      scripts: { test: 'node --test' },
    }),
    '.agents/skills/custom-local/SKILL.md':
      '---\nname: custom-local\ndescription: Custom team skill.\n---\n# Custom\n',
    'AGENTS.md': '# Old Agents\n',
  });

  writeFiles(unlicensedRepo, {
    'package.json': JSON.stringify({ name: 'private-audit-app' }),
  });

  // 1. preset --mode audit rejects --id
  const badPreset = runCli([
    'preset',
    '--mode',
    'audit',
    '--id',
    'lightweight',
    '--cwd',
    mitRepo,
  ]);
  assert.equal(badPreset.exitCode, 1);
  assert.equal(badPreset.json?.ok, false);
  assert.match(badPreset.json?.error ?? '', /--id|--mode/i);

  // 2. preset --mode audit generates schema-valid audit configs respecting host license
  const mitPreset = runCli(['preset', '--mode', 'audit', '--cwd', mitRepo]);
  assert.equal(mitPreset.exitCode, 0, JSON.stringify(mitPreset));
  assert.equal(mitPreset.json.managementMode, 'audit');
  assert.equal(mitPreset.json.sdlc, null);
  assert.equal(mitPreset.json.providers, null);
  assert.deepEqual(mitPreset.json.skills.packs, []);
  assert.equal(mitPreset.json.skills.thirdPartyNotices, 'file');
  assert.equal(mitPreset.json.audit.rubricVersion, '2026-12-29');

  const unlicensedPreset = runCli([
    'preset',
    '--mode',
    'audit',
    '--cwd',
    unlicensedRepo,
  ]);
  assert.equal(unlicensedPreset.exitCode, 0, JSON.stringify(unlicensedPreset));
  assert.equal(unlicensedPreset.json.managementMode, 'audit');
  assert.equal(unlicensedPreset.json.skills.thirdPartyNotices, 'none');

  // 3. apply in audit mode with --agents-md writes unfenced AGENTS.md, self-vendors reporig + reporig-audit,
  // copies references/audit-rubric.md, links .claude/skills, writes THIRD_PARTY_NOTICES.md,
  // stamps audit.rubricVersion and lastAuditedAt, and preserves custom skills.
  const auditDraftPath = path.join(scratchDir, 'audit-draft.json');
  fs.writeFileSync(auditDraftPath, `${JSON.stringify(mitPreset.json, null, 2)}\n`, 'utf8');
  const cleanAgentsPath = path.join(scratchDir, 'clean-agents.md');
  const cleanAgentsContent = [
    '# AGENTS.md',
    '',
    '## Commands',
    '- Test: `npm test`',
    '',
    '## Boundaries',
    '- Never commit secrets.',
    '',
  ].join('\n');
  fs.writeFileSync(cleanAgentsPath, cleanAgentsContent, 'utf8');

  const dryApply = runCli([
    'apply',
    '--cwd',
    mitRepo,
    '--config',
    auditDraftPath,
    '--agents-md',
    cleanAgentsPath,
    '--dry-run',
  ]);
  assert.equal(dryApply.exitCode, 0, JSON.stringify(dryApply));
  assert.equal(dryApply.json.dryRun, true);
  assert.equal(dryApply.json.agentsMdPreview, cleanAgentsContent);
  assert.equal(fs.existsSync(path.join(mitRepo, '.agents', 'reporig.json')), false);

  const realApply = runCli([
    'apply',
    '--cwd',
    mitRepo,
    '--config',
    auditDraftPath,
    '--agents-md',
    cleanAgentsPath,
  ]);
  assert.equal(realApply.exitCode, 0, JSON.stringify(realApply));
  assert.equal(realApply.json.ok, true);
  assert.equal(realApply.json.dryRun, false);
  const writtenAgents = fs.readFileSync(path.join(mitRepo, 'AGENTS.md'), 'utf8');
  assert.equal(writtenAgents, cleanAgentsContent);
  assert.equal(writtenAgents.includes('<!-- reporig:start -->'), false);
  assert.equal(
    fs.existsSync(
      path.join(mitRepo, '.agents', 'skills', 'reporig', 'references', 'audit-rubric.md'),
    ),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(mitRepo, '.agents', 'skills', 'reporig-audit', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(mitRepo, '.agents', 'skills', 'custom-local', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.lstatSync(path.join(mitRepo, '.claude', 'skills')).isSymbolicLink(),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(mitRepo, '.agents', 'THIRD_PARTY_NOTICES.md')),
    true,
  );
  const persistedAuditCfg = JSON.parse(
    fs.readFileSync(path.join(mitRepo, '.agents', 'reporig.json'), 'utf8'),
  );
  assert.equal(persistedAuditCfg.managementMode, 'audit');
  assert.equal(persistedAuditCfg.audit.rubricVersion, '2026-12-29');
  assert.ok(
    typeof persistedAuditCfg.audit.lastAuditedAt === 'string' &&
      persistedAuditCfg.audit.lastAuditedAt.length > 0,
  );

  // 4. Fence guards (Review Focus #2):
  // (a) --agents-md with a fence fails cleanly in audit mode
  const fencedScratch = path.join(scratchDir, 'fenced.md');
  fs.writeFileSync(
    fencedScratch,
    '# AGENTS.md\n<!-- reporig:start -->\nManaged\n<!-- reporig:end -->\n',
    'utf8',
  );
  const fencedErr = runCli([
    'apply',
    '--cwd',
    mitRepo,
    '--config',
    auditDraftPath,
    '--agents-md',
    fencedScratch,
  ]);
  assert.equal(fencedErr.exitCode, 1);
  assert.match(fencedErr.json?.error ?? '', /fence/i);

  // (b) --agents-md rejected in managementMode full
  const fullPreset = runCli([
    'preset',
    '--id',
    'lightweight',
    '--cwd',
    unlicensedRepo,
  ]);
  const fullDraftPath = path.join(scratchDir, 'full-draft.json');
  fs.writeFileSync(fullDraftPath, `${JSON.stringify(fullPreset.json, null, 2)}\n`, 'utf8');
  const fullAgentsFlagErr = runCli([
    'apply',
    '--cwd',
    unlicensedRepo,
    '--config',
    fullDraftPath,
    '--agents-md',
    cleanAgentsPath,
    '--dry-run',
  ]);
  assert.equal(fullAgentsFlagErr.exitCode, 1);
  assert.match(fullAgentsFlagErr.json?.error ?? '', /--agents-md|audit/i);

  // (c) Omitting --agents-md on an already-fenced AGENTS.md in audit mode preserves file verbatim and warns
  const fencedRepo = createTempDir(t, 'reporig-audit-fenced-existing-');
  const existingFencedContent =
    '# AGENTS.md\n\n<!-- reporig:start -->\nExisting rules\n<!-- reporig:end -->\n';
  writeFiles(fencedRepo, {
    'AGENTS.md': existingFencedContent,
    'package.json': JSON.stringify({ name: 'fenced-audit' }),
  });
  const fencedAuditPreset = runCli(['preset', '--mode', 'audit', '--cwd', fencedRepo]);
  const fencedAuditDraft = path.join(scratchDir, 'fenced-audit-draft.json');
  fs.writeFileSync(
    fencedAuditDraft,
    `${JSON.stringify(fencedAuditPreset.json, null, 2)}\n`,
    'utf8',
  );
  const preserveFencedRes = runCli([
    'apply',
    '--cwd',
    fencedRepo,
    '--config',
    fencedAuditDraft,
    '--skip-skills',
  ]);
  assert.equal(preserveFencedRes.exitCode, 0, JSON.stringify(preserveFencedRes));
  assert.equal(
    fs.readFileSync(path.join(fencedRepo, 'AGENTS.md'), 'utf8'),
    existingFencedContent,
    'Expected existing fenced AGENTS.md to remain verbatim when --agents-md is omitted in audit mode',
  );
  assert.ok(
    preserveFencedRes.json.warnings.some((w) => /fence/i.test(w)),
    'Expected warning when existing AGENTS.md contains a reporig fence in audit mode',
  );

  // 5. ack-upgrades --ack-findings and draft-upgrades --ack-findings persist acknowledgedFindings and rubric timestamps
  const ackRes = runCli([
    'ack-upgrades',
    '--cwd',
    mitRepo,
    '--ack-findings',
    'exec-autonomy-tiers',
  ]);
  assert.equal(ackRes.exitCode, 0, JSON.stringify(ackRes));
  const afterAckCfg = JSON.parse(
    fs.readFileSync(path.join(mitRepo, '.agents', 'reporig.json'), 'utf8'),
  );
  assert.deepEqual(afterAckCfg.audit.acknowledgedFindings, ['exec-autonomy-tiers']);
  assert.equal(afterAckCfg.audit.rubricVersion, '2026-12-29');

  const upgradeDraftOut = path.join(scratchDir, 'upgraded-audit-draft.json');
  const draftRes = runCli([
    'draft-upgrades',
    '--cwd',
    mitRepo,
    '--out',
    upgradeDraftOut,
    '--ack-findings',
    'tier1-over-target',
  ]);
  assert.equal(draftRes.exitCode, 0, JSON.stringify(draftRes));
  const draftedCfg = JSON.parse(fs.readFileSync(upgradeDraftOut, 'utf8'));
  assert.deepEqual(draftedCfg.audit.acknowledgedFindings, [
    'exec-autonomy-tiers',
    'tier1-over-target',
  ]);
  assert.equal(draftedCfg.audit.rubricVersion, '2026-12-29');

  // 6. Applying a same-mode draft with audit.acknowledgedFindings: [] clears prior acknowledgments
  const clearAckDraftPath = path.join(scratchDir, 'clear-ack-draft.json');
  const clearedDraft = {
    ...afterAckCfg,
    audit: {
      ...afterAckCfg.audit,
      acknowledgedFindings: [],
    },
  };
  fs.writeFileSync(
    clearAckDraftPath,
    `${JSON.stringify(clearedDraft, null, 2)}\n`,
    'utf8',
  );
  const clearAckRes = runCli([
    'apply',
    '--cwd',
    mitRepo,
    '--config',
    clearAckDraftPath,
    '--skip-skills',
  ]);
  assert.equal(clearAckRes.exitCode, 0, JSON.stringify(clearAckRes));
  const afterClearCfg = JSON.parse(
    fs.readFileSync(path.join(mitRepo, '.agents', 'reporig.json'), 'utf8'),
  );
  assert.deepEqual(afterClearCfg.audit.acknowledgedFindings, []);
});

test('TJ-2380: upgrading Option 2 (managementMode audit) to Option 3 (managementMode full) splices fence, preserves acknowledgedFindings, and installs packs', (t) => {
  const repoDir = createTempDir(t, 'reporig-opt2-to-opt3-');
  const scratchDir = createTempDir(t, 'reporig-opt2-to-opt3-scratch-');
  const packParent = createTempDir(t, 'reporig-opt2-to-opt3-pack-');
  const localPackDir = path.join(packParent, 'local-craft-pack');
  fs.mkdirSync(localPackDir, { recursive: true });
  gitRun(localPackDir, ['init', '-b', 'main']);
  writeFiles(localPackDir, {
    LICENSE: 'MIT License\n\nCopyright (c) 2026 Local Craft\n',
    'skills/craft-helper/SKILL.md':
      '---\nname: craft-helper\ndescription: Local craft helper skill.\n---\n# Craft Helper\n',
  });
  gitRun(localPackDir, ['add', '-A']);
  gitRun(localPackDir, ['commit', '-m', 'init craft pack']);

  // Set up an Option 2 (audit-managed) repository first
  writeFiles(repoDir, {
    LICENSE:
      'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\n',
    'package.json': JSON.stringify({
      name: 'upgrade-demo',
      scripts: { test: 'node --test' },
    }),
    'AGENTS.md': '# AGENTS.md\n\n## Custom Team Notes\n\nKeep routes stateless.\n',
  });

  const auditPreset = runCli(['preset', '--mode', 'audit', '--cwd', repoDir]);
  assert.equal(auditPreset.exitCode, 0);
  const auditDraftPath = path.join(scratchDir, 'opt2-draft.json');
  fs.writeFileSync(auditDraftPath, `${JSON.stringify(auditPreset.json, null, 2)}\n`, 'utf8');
  const applyOpt2 = runCli(['apply', '--cwd', repoDir, '--config', auditDraftPath]);
  assert.equal(applyOpt2.exitCode, 0, JSON.stringify(applyOpt2));

  // Record an acknowledged finding while in Option 2
  const ackOpt2 = runCli([
    'ack-upgrades',
    '--cwd',
    repoDir,
    '--ack-findings',
    'exec-autonomy-tiers',
  ]);
  assert.equal(ackOpt2.exitCode, 0, JSON.stringify(ackOpt2));

  // Now upgrade to Option 3 (managementMode: full) with a local third-party pack (Review Focus #5)
  const fullPreset = runCli(['preset', '--id', 'lightweight', '--cwd', repoDir]);
  assert.equal(fullPreset.exitCode, 0);
  const fullUpgradeDraft = {
    ...fullPreset.json,
    skills: {
      packs: [
        {
          source: 'acme/local-craft-pack',
          url: pathToFileURL(localPackDir).href,
          kind: 'craft',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
      thirdPartyNotices: 'file',
    },
  };
  const fullDraftPath = path.join(scratchDir, 'opt3-draft.json');
  fs.writeFileSync(fullDraftPath, `${JSON.stringify(fullUpgradeDraft, null, 2)}\n`, 'utf8');

  const applyOpt3 = runCli(['apply', '--cwd', repoDir, '--config', fullDraftPath]);
  assert.equal(applyOpt3.exitCode, 0, JSON.stringify(applyOpt3));

  // Verify fence spliced around existing header, acknowledgedFindings preserved, pack installed alongside reporig & reporig-audit
  const finalAgents = fs.readFileSync(path.join(repoDir, 'AGENTS.md'), 'utf8');
  assert.match(finalAgents, /Keep routes stateless\./);
  assert.match(finalAgents, /<!-- reporig:start -->/);
  assert.match(finalAgents, /<!-- reporig:end -->/);

  const finalConfig = JSON.parse(
    fs.readFileSync(path.join(repoDir, '.agents', 'reporig.json'), 'utf8'),
  );
  assert.equal(finalConfig.managementMode, 'full');
  assert.equal(finalConfig.audit.rubricVersion, '2026-12-29');
  assert.deepEqual(finalConfig.audit.acknowledgedFindings, ['exec-autonomy-tiers']);
  assert.deepEqual(
    finalConfig.skills.packs.map((p) => p.source),
    ['acme/local-craft-pack'],
  );

  assert.equal(
    fs.existsSync(path.join(repoDir, '.agents', 'skills', 'craft-helper', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(repoDir, '.agents', 'skills', 'reporig', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(repoDir, '.agents', 'skills', 'reporig-audit', 'SKILL.md')),
    true,
  );
});

test('audit-modes.test.mjs obeys prose hygiene (no em dashes or spaced hyphens)', () => {
  const text = fs.readFileSync(SELF_PATH, 'utf8');
  assert.equal(text.includes('\u2014'), false, `Found em dash in ${SELF_PATH}`);
  assert.equal(/\x20--?\x20/.test(text), false, `Found spaced hyphen in ${SELF_PATH}`);
});
