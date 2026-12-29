import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  CURATED_SKILLS,
  CURATED_SPINES,
} from '../skills/reporig/scripts/catalog.mjs';
import {
  buildConfigFromPreset,
  validateConfig,
} from '../skills/reporig/scripts/schema.mjs';
import {
  discoverSkillsInClone,
  hasMetadataInternal,
  ensureMetadataInternal,
  listUnmarkedManagedSkills,
  markManagedSkillsInternal,
  restoreStampedSkillSnapshots,
  syncClaudeSkillsBridge,
  syncSkillPacks,
  syncThirdPartyNotices,
  checkPackUpdates,
  updateInstalledPacks,
  previewBrownfieldSkillOps,
} from '../skills/reporig/scripts/skills-manager.mjs';
import { checkThirdPartyNoticesDrift } from '../skills/reporig/scripts/licenses.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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

function createGitFixtureRepo(t, repoName, files) {
  const parentDir = createTempDir(t, 'reporig-git-fixture-');
  const repoDir = path.join(parentDir, repoName);
  fs.mkdirSync(repoDir, { recursive: true });
  gitRun(repoDir, ['init', '-b', 'main']);
  writeFiles(repoDir, files);
  gitRun(repoDir, ['add', '-A']);
  gitRun(repoDir, ['commit', '-m', 'initial fixture commit']);
  const headSha = gitRun(repoDir, ['rev-parse', 'HEAD']);
  const url = pathToFileURL(repoDir).href;
  return { repoDir, url, headSha };
}

test('Scenario 1: discoverSkillsInClone finds categorized skills, skips excluded folders, and honors include/exclude globs and fallback layouts', (t) => {
  const categorizedDir = createTempDir(t, 'reporig-discover-cat-');
  writeFiles(categorizedDir, {
    'skills/engineering/to-spec/SKILL.md': '---\nname: to-spec\n---\n# To Spec\n',
    'skills/engineering/code-review/SKILL.md': '---\nname: code-review\n---\n# Code Review\n',
    'skills/productivity/inbox-zero/SKILL.md': '---\nname: inbox-zero\n---\n# Inbox Zero\n',
    'skills/deprecated/old/SKILL.md': '---\nname: old\n---\n# Old\n',
    'skills/in-progress/wip/SKILL.md': '---\nname: wip\n---\n# WIP\n',
    'skills/archive/legacy/SKILL.md': '---\nname: legacy\n---\n# Legacy\n',
    'skills/examples/demo/SKILL.md': '---\nname: demo\n---\n# Demo\n',
    'skills/tests/fixture/SKILL.md': '---\nname: fixture\n---\n# Fixture\n',
    'skills/node_modules/pkg/SKILL.md': '---\nname: pkg\n---\n# Pkg\n',
  });

  const allValid = discoverSkillsInClone(categorizedDir);
  assert.deepEqual(
    allValid.map((s) => s.name),
    ['code-review', 'inbox-zero', 'to-spec'],
  );

  const engineeringOnly = discoverSkillsInClone(categorizedDir, {
    includePaths: ['skills/engineering/**'],
  });
  assert.deepEqual(
    engineeringOnly.map((s) => s.name),
    ['code-review', 'to-spec'],
  );

  const withoutProductivity = discoverSkillsInClone(categorizedDir, {
    excludePaths: ['skills/productivity/**'],
  });
  assert.deepEqual(
    withoutProductivity.map((s) => s.name),
    ['code-review', 'to-spec'],
  );

  const agentsFallbackDir = createTempDir(t, 'reporig-discover-agents-');
  writeFiles(agentsFallbackDir, {
    '.agents/skills/alpha-skill/SKILL.md': '---\nname: alpha-skill\n---\n# Alpha\n',
    '.agents/skills/deprecated/skip-me/SKILL.md': '---\nname: skip-me\n---\n# Skip\n',
  });
  assert.deepEqual(
    discoverSkillsInClone(agentsFallbackDir).map((s) => s.name),
    ['alpha-skill'],
  );

  const claudeFallbackDir = createTempDir(t, 'reporig-discover-claude-');
  writeFiles(claudeFallbackDir, {
    '.claude/skills/beta-skill/SKILL.md': '---\nname: beta-skill\n---\n# Beta\n',
  });
  assert.deepEqual(
    discoverSkillsInClone(claudeFallbackDir).map((s) => s.name),
    ['beta-skill'],
  );
});

test('Scenario 2: root single-skill repo rejects path traversal in frontmatter name and excludes non-skill directories when vendored', async (t) => {
  const evilRepo = createGitFixtureRepo(t, 'safe-repo-fallback', {
    'SKILL.md': [
      '---',
      'name: "../evil/path"',
      'description: Single skill with malicious frontmatter name',
      '---',
      '# Root Skill Body',
      '',
    ].join('\n'),
    'scripts/run.mjs': 'export const ok = true;\n',
    'tests/secret.test.mjs': 'throw new Error("should not be copied");\n',
    'test/other.test.mjs': 'throw new Error("should not be copied");\n',
    'node_modules/fake-dep/index.js': 'module.exports = {};\n',
    '.superpowers/plan.md': '# Internal plan\n',
    '.agents/reporig.json': '{}\n',
  });

  const discovered = discoverSkillsInClone(evilRepo.repoDir, {
    fallbackName: 'evil-attempt-pack',
  });
  assert.equal(discovered.length, 1);
  assert.match(discovered[0].name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.equal(discovered[0].name, 'evil-attempt-pack');
  assert.equal(discovered[0].sourceDir, evilRepo.repoDir);

  const targetRepo = createTempDir(t, 'reporig-target-root-');
  const config = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [
        {
          source: 'acme/evil-attempt-pack',
          url: evilRepo.url,
          kind: 'verification',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
    },
  });

  const syncResult = await syncSkillPacks({ cwd: targetRepo, config });
  assert.equal(syncResult.vendoredSelf, false);
  assert.deepEqual(syncResult.removedDirs, []);
  assert.equal(syncResult.packs.length, 1);
  assert.deepEqual(syncResult.packs[0].installedDirs, ['evil-attempt-pack']);
  assert.equal(syncResult.packs[0].commitSha, evilRepo.headSha);

  // Verify nothing escaped outside .agents/skills/
  assert.equal(fs.existsSync(path.join(targetRepo, '.agents', 'evil')), false);
  assert.equal(fs.existsSync(path.join(targetRepo, 'evil')), false);

  const installedDir = path.join(targetRepo, '.agents', 'skills', 'evil-attempt-pack');
  assert.equal(fs.existsSync(path.join(installedDir, 'SKILL.md')), true);
  assert.equal(fs.existsSync(path.join(installedDir, 'scripts', 'run.mjs')), true);

  // Verify root exclusions (.git, node_modules, tests, test, .superpowers, .agents)
  for (const excluded of ['.git', 'node_modules', 'tests', 'test', '.superpowers', '.agents']) {
    assert.equal(
      fs.existsSync(path.join(installedDir, excluded)),
      false,
      `Expected ${excluded} to be excluded from root skill copy`,
    );
  }

  // Verify installed SKILL.md frontmatter name was sanitized
  const installedSkillMd = fs.readFileSync(path.join(installedDir, 'SKILL.md'), 'utf8');
  assert.equal(installedSkillMd.includes('../evil/path'), false);
  assert.match(installedSkillMd, /^---\nname: evil-attempt-pack\n/m);
});

test('Scenario 3: multi-spine stage filtering installs stage winners without collision and prefixes colliding utility skills', async (t) => {
  const spineARepo = createGitFixtureRepo(t, 'spine-a', {
    'skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Brainstorming from Spine A\n',
    'skills/test-driven-development/SKILL.md':
      '---\nname: test-driven-development\n---\n# TDD from Spine A\n',
    'skills/shared-helper/SKILL.md':
      '---\nname: shared-helper\ndescription: Helper A\n---\n# Helper from Spine A\n',
  });

  const spineBRepo = createGitFixtureRepo(t, 'spine-b', {
    'skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Brainstorming from Spine B\n',
    'skills/test-driven-development/SKILL.md':
      '---\nname: test-driven-development\n---\n# TDD from Spine B\n',
    'skills/shared-helper/SKILL.md':
      '---\nname: shared-helper\ndescription: Helper B\n---\n# Helper from Spine B\n',
  });

  const targetRepo = createTempDir(t, 'reporig-target-multispine-');
  const config = buildConfigFromPreset('spec-driven', {
    skills: {
      packs: [
        {
          source: 'acme/spine-a',
          url: spineARepo.url,
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
        {
          source: 'acme/spine-b',
          url: spineBRepo.url,
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: {
        discoverySpec: 'acme/spine-a',
        taskBreakdown: 'acme/spine-a',
        implementation: 'acme/spine-b',
        codeReview: 'acme/spine-b',
      },
    },
  });

  const result = await syncSkillPacks({ cwd: targetRepo, config });
  assert.equal(result.packs.length, 2);

  const [packA, packB] = result.packs;
  assert.deepEqual(packA.installedDirs, ['brainstorming', 'shared-helper']);
  assert.deepEqual(packB.installedDirs, ['spine-b-shared-helper', 'test-driven-development']);

  const skillsRoot = path.join(targetRepo, '.agents', 'skills');
  assert.match(
    fs.readFileSync(path.join(skillsRoot, 'brainstorming', 'SKILL.md'), 'utf8'),
    /Brainstorming from Spine A/,
  );
  assert.match(
    fs.readFileSync(path.join(skillsRoot, 'test-driven-development', 'SKILL.md'), 'utf8'),
    /TDD from Spine B/,
  );
  assert.match(
    fs.readFileSync(path.join(skillsRoot, 'shared-helper', 'SKILL.md'), 'utf8'),
    /Helper from Spine A/,
  );

  const prefixedHelperMd = fs.readFileSync(
    path.join(skillsRoot, 'spine-b-shared-helper', 'SKILL.md'),
    'utf8',
  );
  assert.match(prefixedHelperMd, /Helper from Spine B/);
  assert.match(prefixedHelperMd, /^name:\s*spine-b-shared-helper$/m);
});

test('Scenario 4: self-vendoring copies selfSkillDir into .agents/skills/reporig and safely no-ops when already vendored', async (t) => {
  const targetRepo = createTempDir(t, 'reporig-target-self-');
  const selfSkillSource = path.join(REPO_ROOT, 'skills', 'reporig');
  const config = buildConfigFromPreset('lightweight');

  const firstSync = await syncSkillPacks({
    cwd: targetRepo,
    config,
    selfSkillDir: selfSkillSource,
  });
  assert.equal(firstSync.vendoredSelf, true);

  const vendoredReporigDir = path.join(targetRepo, '.agents', 'skills', 'reporig');
  assert.equal(
    fs.existsSync(path.join(vendoredReporigDir, 'scripts', 'catalog.mjs')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(vendoredReporigDir, 'scripts', 'schema.mjs')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(vendoredReporigDir, 'references', 'audit-rubric.md')),
    true,
  );

  // Running again with selfSkillDir pointing directly at .agents/skills/reporig must be a safe no-op
  const secondSync = await syncSkillPacks({
    cwd: targetRepo,
    config,
    selfSkillDir: vendoredReporigDir,
  });
  assert.equal(secondSync.vendoredSelf, true);
  assert.equal(
    fs.existsSync(path.join(vendoredReporigDir, 'scripts', 'catalog.mjs')),
    true,
  );
});

test('Scenario 5: pack deselection deletes removed pack installedDirs while leaving unmanaged user skills untouched', async (t) => {
  const packKeepRepo = createGitFixtureRepo(t, 'pack-keep', {
    'skills/keep-one/SKILL.md': '---\nname: keep-one\n---\n# Keep One\n',
  });
  const packDropRepo = createGitFixtureRepo(t, 'pack-drop', {
    'skills/drop-alpha/SKILL.md': '---\nname: drop-alpha\n---\n# Drop Alpha\n',
    'skills/drop-beta/SKILL.md': '---\nname: drop-beta\n---\n# Drop Beta\n',
  });

  const targetRepo = createTempDir(t, 'reporig-target-deselect-');
  const handwrittenPath = path.join(
    targetRepo,
    '.agents',
    'skills',
    'my-handwritten-skill',
    'SKILL.md',
  );
  writeFiles(targetRepo, {
    '.agents/skills/my-handwritten-skill/SKILL.md':
      '---\nname: my-handwritten-skill\n---\n# Handwritten Skill\n',
  });

  const initialConfig = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [
        {
          source: 'acme/pack-keep',
          url: packKeepRepo.url,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
        {
          source: 'acme/pack-drop',
          url: packDropRepo.url,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
    },
  });

  const initialSync = await syncSkillPacks({
    cwd: targetRepo,
    config: initialConfig,
  });
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'drop-alpha', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'drop-beta', 'SKILL.md')),
    true,
  );

  // Deselect acme/pack-drop
  const updatedConfig = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [initialSync.packs[0]],
    },
  });

  const secondSync = await syncSkillPacks({
    cwd: targetRepo,
    config: updatedConfig,
    previousPacks: initialSync.packs,
  });

  assert.deepEqual(secondSync.removedDirs, ['drop-alpha', 'drop-beta']);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'drop-alpha')),
    false,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'drop-beta')),
    false,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'keep-one', 'SKILL.md')),
    true,
  );
  assert.equal(fs.existsSync(handwrittenPath), true);
  assert.match(fs.readFileSync(handwrittenPath, 'utf8'), /Handwritten Skill/);
});

test('Scenario 6: checkPackUpdates detects upstream SHA changes and updateInstalledPacks refreshes skills and deletes upstream-removed skills', async (t) => {
  const upstream = createGitFixtureRepo(t, 'upstream-pack', {
    'skills/steady-skill/SKILL.md': '---\nname: steady-skill\n---\n# Version 1\n',
    'skills/obsolete-skill/SKILL.md': '---\nname: obsolete-skill\n---\n# Soon Removed\n',
  });

  const targetRepo = createTempDir(t, 'reporig-target-update-');
  writeFiles(targetRepo, {
    'skills-lock.json': '{"skills":{}}\n',
  });

  const baseConfig = buildConfigFromPreset('lightweight', {
    harnesses: ['claude-code', 'antigravity'],
    skills: {
      packs: [
        {
          source: 'acme/upstream-pack',
          url: upstream.url,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
    },
  });

  const initialSync = await syncSkillPacks({ cwd: targetRepo, config: baseConfig });
  const syncedConfig = {
    ...baseConfig,
    skills: {
      ...baseConfig.skills,
      packs: initialSync.packs,
    },
  };

  // Before upstream commit: hasUpdate is false
  const beforeCheck = await checkPackUpdates({
    cwd: targetRepo,
    config: syncedConfig,
    selfRepoUrl: null,
  });
  assert.equal(beforeCheck.updates.length, 1);
  assert.equal(beforeCheck.updates[0].hasUpdate, false);
  assert.equal(beforeCheck.updates[0].currentSha, upstream.headSha);
  assert.equal(beforeCheck.updates[0].remoteSha, upstream.headSha);
  assert.equal(beforeCheck.updates[0].error, null);
  assert.match(beforeCheck.externalLockCheck, /npx skills check/);
  assert.equal(beforeCheck.harnessNotes.length, 2);

  // Commit an upstream update: edit steady-skill, delete obsolete-skill, add fresh-skill
  fs.rmSync(path.join(upstream.repoDir, 'skills', 'obsolete-skill'), {
    recursive: true,
    force: true,
  });
  writeFiles(upstream.repoDir, {
    'skills/steady-skill/SKILL.md': '---\nname: steady-skill\n---\n# Version 2\n',
    'skills/fresh-skill/SKILL.md': '---\nname: fresh-skill\n---\n# Brand New\n',
  });
  gitRun(upstream.repoDir, ['add', '-A']);
  gitRun(upstream.repoDir, ['commit', '-m', 'v2 skill update']);
  const newHeadSha = gitRun(upstream.repoDir, ['rev-parse', 'HEAD']);
  assert.notEqual(newHeadSha, upstream.headSha);

  const afterCheck = await checkPackUpdates({
    cwd: targetRepo,
    config: syncedConfig,
    selfRepoUrl: null,
  });
  assert.equal(afterCheck.updates.length, 1);
  assert.equal(afterCheck.updates[0].hasUpdate, true);
  assert.equal(afterCheck.updates[0].currentSha, upstream.headSha);
  assert.equal(afterCheck.updates[0].remoteSha, newHeadSha);

  const updateResult = await updateInstalledPacks({
    cwd: targetRepo,
    config: syncedConfig,
    selfRepoUrl: null,
  });
  assert.deepEqual(updateResult.updatedSources, ['acme/upstream-pack']);
  assert.equal(updateResult.selfUpdated, false);
  assert.equal(updateResult.packs[0].commitSha, newHeadSha);
  assert.deepEqual(updateResult.packs[0].installedDirs, ['fresh-skill', 'steady-skill']);

  const skillsDir = path.join(targetRepo, '.agents', 'skills');
  assert.equal(fs.existsSync(path.join(skillsDir, 'obsolete-skill')), false);
  assert.match(
    fs.readFileSync(path.join(skillsDir, 'steady-skill', 'SKILL.md'), 'utf8'),
    /Version 2/,
  );
  assert.match(
    fs.readFileSync(path.join(skillsDir, 'fresh-skill', 'SKILL.md'), 'utf8'),
    /Brand New/,
  );
});

test('Scenario 7: non-existent repo URL fails fast (< 5s) with GIT_TERMINAL_PROMPT=0 without hanging', async (t) => {
  const targetRepo = createTempDir(t, 'reporig-target-missing-');
  const missingUrl = pathToFileURL(path.join(targetRepo, 'does-not-exist.git')).href;

  const config = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [
        {
          source: 'acme/missing-repo',
          url: missingUrl,
          kind: 'custom',
          installedDirs: [],
          commitSha: '1234567',
          installedAt: null,
        },
      ],
    },
  });

  const startClone = Date.now();
  await assert.rejects(
    () => syncSkillPacks({ cwd: targetRepo, config }),
    /acme\/missing-repo|clone|does-not-exist/i,
  );
  const cloneElapsedMs = Date.now() + -startClone;
  assert.ok(
    cloneElapsedMs < 5000,
    `Expected missing repo clone to fail in < 5000ms, took ${cloneElapsedMs}ms`,
  );

  const startCheck = Date.now();
  const checkResult = await checkPackUpdates({
    cwd: targetRepo,
    config,
    selfRepoUrl: null,
  });
  const checkElapsedMs = Date.now() + -startCheck;
  assert.ok(
    checkElapsedMs < 5000,
    `Expected missing repo ls-remote check to finish in < 5000ms, took ${checkElapsedMs}ms`,
  );
  assert.equal(checkResult.updates.length, 1);
  assert.equal(checkResult.updates[0].hasUpdate, false);
  assert.equal(checkResult.updates[0].remoteSha, null);
  assert.ok(typeof checkResult.updates[0].error === 'string' && checkResult.updates[0].error.length > 0);
});

test('curated multi-spine honors catalog includePaths, selective packSourcesToUpdate preserves untouched packs, and symlinks outside clone are skipped', async (t) => {
  const outsideSecretDir = createTempDir(t, 'reporig-outside-secret-');
  const outsideSecretFile = path.join(outsideSecretDir, 'secret.txt');
  fs.writeFileSync(outsideSecretFile, 'TOP_SECRET_HOST_DATA\n', 'utf8');

  const obraFixture = createGitFixtureRepo(t, 'superpowers', {
    'skills/brainstorming/SKILL.md': '---\nname: brainstorming\n---\n# Obra Brainstorming\n',
    'skills/writing-plans/SKILL.md': '---\nname: writing-plans\n---\n# Obra Plans\n',
    'skills/test-driven-development/SKILL.md': '---\nname: test-driven-development\n---\n# Obra TDD\n',
    'skills/systematic-debugging/SKILL.md': '---\nname: systematic-debugging\n---\n# Obra Debug\n',
  });
  fs.symlinkSync(
    outsideSecretFile,
    path.join(obraFixture.repoDir, 'skills', 'brainstorming', 'escaped-link.txt'),
  );
  gitRun(obraFixture.repoDir, ['add', '-A']);
  gitRun(obraFixture.repoDir, ['commit', '-m', 'add external symlink']);

  const mattFixture = createGitFixtureRepo(t, 'skills', {
    'skills/engineering/to-spec/SKILL.md': '---\nname: to-spec\n---\n# Matt To Spec\n',
    'skills/engineering/implement/SKILL.md': '---\nname: implement\n---\n# Matt Implement\n',
    'skills/engineering/code-review/SKILL.md': '---\nname: code-review\n---\n# Matt Code Review\n',
    'skills/engineering/triage-issue/SKILL.md': '---\nname: triage-issue\n---\n# Matt Triage\n',
    'skills/productivity/email-inbox/SKILL.md': '---\nname: email-inbox\n---\n# Matt Productivity\n',
  });

  const selfRepoFixture = createGitFixtureRepo(t, 'reporig-upstream', {
    'skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Reporig v1\n',
  });

  const targetRepo = createTempDir(t, 'reporig-curated-multi-');
  const config = buildConfigFromPreset('spec-driven', {
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: obraFixture.url,
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
        {
          source: 'mattpocock/skills',
          url: mattFixture.url,
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: {
        discoverySpec: 'obra/superpowers',
        taskBreakdown: 'obra/superpowers',
        implementation: 'mattpocock/skills',
        codeReview: 'mattpocock/skills',
      },
    },
  });

  const synced = await syncSkillPacks({
    cwd: targetRepo,
    config,
    selfSkillDir: path.join(selfRepoFixture.repoDir, 'skills', 'reporig'),
  });

  assert.equal(synced.vendoredSelf, true);
  assert.deepEqual(synced.packs[0].installedDirs, [
    'brainstorming',
    'systematic-debugging',
    'writing-plans',
  ]);
  // mattpocock/skills keeps engineering implementation, codeReview, and utility skills while dropping productivity and discoverySpec
  assert.deepEqual(synced.packs[1].installedDirs, [
    'code-review',
    'implement',
    'triage-issue',
  ]);

  // Symlink pointing outside clone was skipped
  assert.equal(
    fs.existsSync(
      path.join(targetRepo, '.agents', 'skills', 'brainstorming', 'escaped-link.txt'),
    ),
    false,
  );

  // Advance both mattpocock/skills and selfRepoFixture, then selectively update only mattpocock/skills and self
  writeFiles(obraFixture.repoDir, {
    'skills/brainstorming/SKILL.md': '---\nname: brainstorming\n---\n# Obra v2\n',
  });
  gitRun(obraFixture.repoDir, ['add', '-A']);
  gitRun(obraFixture.repoDir, ['commit', '-m', 'obra v2']);

  writeFiles(mattFixture.repoDir, {
    'skills/engineering/implement/SKILL.md': '---\nname: implement\n---\n# Matt Implement v2\n',
  });
  gitRun(mattFixture.repoDir, ['add', '-A']);
  gitRun(mattFixture.repoDir, ['commit', '-m', 'matt v2']);
  const mattV2Sha = gitRun(mattFixture.repoDir, ['rev-parse', 'HEAD']);

  writeFiles(selfRepoFixture.repoDir, {
    'skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Reporig v2\n',
  });
  gitRun(selfRepoFixture.repoDir, ['add', '-A']);
  gitRun(selfRepoFixture.repoDir, ['commit', '-m', 'reporig v2']);
  const selfV2Sha = gitRun(selfRepoFixture.repoDir, ['rev-parse', 'HEAD']);

  const syncedConfig = {
    ...config,
    skills: {
      ...config.skills,
      packs: synced.packs,
    },
  };

  const checkRes = await checkPackUpdates({
    cwd: targetRepo,
    config: syncedConfig,
    selfRepoUrl: selfRepoFixture.url,
  });
  assert.equal(checkRes.updates.length, 3);
  assert.equal(checkRes.updates[2].source, 'timothyjordan/reporig');
  assert.equal(checkRes.updates[2].hasUpdate, true);
  assert.equal(checkRes.updates[2].remoteSha, selfV2Sha);

  const selectiveUpdate = await updateInstalledPacks({
    cwd: targetRepo,
    config: syncedConfig,
    packSourcesToUpdate: ['mattpocock/skills', 'timothyjordan/reporig'],
    selfRepoUrl: selfRepoFixture.url,
  });
  assert.deepEqual(selectiveUpdate.updatedSources, ['mattpocock/skills']);
  assert.equal(selectiveUpdate.selfUpdated, true);
  assert.equal(selectiveUpdate.packs[0].commitSha, synced.packs[0].commitSha);
  assert.equal(selectiveUpdate.packs[1].commitSha, mattV2Sha);
  assert.match(
    fs.readFileSync(
      path.join(targetRepo, '.agents', 'skills', 'brainstorming', 'SKILL.md'),
      'utf8',
    ),
    /Obra Brainstorming/,
  );
  assert.match(
    fs.readFileSync(
      path.join(targetRepo, '.agents', 'skills', 'reporig', 'SKILL.md'),
      'utf8',
    ),
    /Reporig v2/,
  );
});

test('Fix Round 1 regressions: cyclic in-clone symlinks, leading-dash git URL injection, and symlinked unmanaged skills', async (t) => {
  // 1. Cyclic in-clone directory symlinks (. and ..) must not cause infinite recursion
  const cyclicRepo = createGitFixtureRepo(t, 'cyclic-pack', {
    'skills/cyclic-skill/SKILL.md': '---\nname: cyclic-skill\n---\n# Cyclic Skill\n',
    'skills/cyclic-skill/nested/info.md': 'Nested file\n',
  });
  fs.symlinkSync('.', path.join(cyclicRepo.repoDir, 'skills', 'cyclic-skill', 'self-loop'));
  fs.symlinkSync('..', path.join(cyclicRepo.repoDir, 'skills', 'cyclic-skill', 'nested', 'up-loop'));
  fs.symlinkSync('..', path.join(cyclicRepo.repoDir, 'skills', 'cyclic-skill', 'repo-skills-loop'));
  gitRun(cyclicRepo.repoDir, ['add', '-A']);
  gitRun(cyclicRepo.repoDir, ['commit', '-m', 'add cyclic symlinks']);
  const cyclicSha = gitRun(cyclicRepo.repoDir, ['rev-parse', 'HEAD']);

  // 3. Unmanaged symlinked skill directory inside .agents/skills/ must be preserved and trigger collision prefixing
  const externalDevSkillDir = createTempDir(t, 'reporig-dev-symlink-target-');
  writeFiles(externalDevSkillDir, {
    'SKILL.md': '---\nname: cyclic-skill\n---\n# Local Symlinked Dev Skill\n',
  });

  const targetRepo = createTempDir(t, 'reporig-fix-round1-');
  const targetSkillsDir = path.join(targetRepo, '.agents', 'skills');
  fs.mkdirSync(targetSkillsDir, { recursive: true });
  const unmanagedSymlinkPath = path.join(targetSkillsDir, 'cyclic-skill');
  fs.symlinkSync(externalDevSkillDir, unmanagedSymlinkPath);

  const validConfig = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [
        {
          source: 'acme/cyclic-pack',
          url: cyclicRepo.url,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
    },
  });

  const syncRes = await syncSkillPacks({ cwd: targetRepo, config: validConfig });
  assert.equal(syncRes.packs[0].commitSha, cyclicSha);
  // Because cyclic-skill was already an unmanaged symlink, pack copy is prefixed cyclic-pack-cyclic-skill
  assert.deepEqual(syncRes.packs[0].installedDirs, ['cyclic-pack-cyclic-skill']);
  assert.equal(fs.lstatSync(unmanagedSymlinkPath).isSymbolicLink(), true);
  assert.match(
    fs.readFileSync(path.join(unmanagedSymlinkPath, 'SKILL.md'), 'utf8'),
    /Local Symlinked Dev Skill/,
  );

  const prefixedDir = path.join(targetSkillsDir, 'cyclic-pack-cyclic-skill');
  assert.equal(fs.existsSync(path.join(prefixedDir, 'SKILL.md')), true);
  assert.equal(fs.existsSync(path.join(prefixedDir, 'nested', 'info.md')), true);
  assert.equal(fs.existsSync(path.join(prefixedDir, 'self-loop')), false);
  assert.equal(fs.existsSync(path.join(prefixedDir, 'nested', 'up-loop')), false);
  assert.equal(fs.existsSync(path.join(prefixedDir, 'repo-skills-loop')), false);

  // Also verify updateInstalledPacks preserves the unmanaged symlink
  const syncedConfig = {
    ...validConfig,
    skills: {
      ...validConfig.skills,
      packs: syncRes.packs,
    },
  };
  const updateRes = await updateInstalledPacks({
    cwd: targetRepo,
    config: syncedConfig,
    packSourcesToUpdate: ['acme/cyclic-pack'],
    selfRepoUrl: null,
  });
  assert.deepEqual(updateRes.packs[0].installedDirs, ['cyclic-pack-cyclic-skill']);
  assert.equal(fs.lstatSync(unmanagedSymlinkPath).isSymbolicLink(), true);

  // 2. Leading-dash URL (--upload-pack=...) must be rejected before spawning git
  const pwnMarker = path.join(targetRepo, 'pwned-marker.txt');
  const maliciousUrl = `--upload-pack=touch ${pwnMarker}`;
  const maliciousConfig = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [
        {
          source: 'acme/evil-option-pack',
          url: maliciousUrl,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
    },
  });

  await assert.rejects(
    () => syncSkillPacks({ cwd: targetRepo, config: maliciousConfig }),
    /leading dash|unsafe repository URL/i,
  );
  assert.equal(fs.existsSync(pwnMarker), false);

  const maliciousCheck = await checkPackUpdates({
    cwd: targetRepo,
    config: maliciousConfig,
    selfRepoUrl: null,
  });
  assert.equal(maliciousCheck.updates.length, 1);
  assert.equal(maliciousCheck.updates[0].hasUpdate, false);
  assert.match(maliciousCheck.updates[0].error ?? '', /leading dash|unsafe repository URL/i);
  assert.equal(fs.existsSync(pwnMarker), false);
});

test('updateInstalledPacks without packSourcesToUpdate updates self-vendored reporig via defaultSelfRepoUrl, falls back offline, and normalizes uppercase commitSha', async (t) => {
  const packRepo = createGitFixtureRepo(t, 'alpha-pack', {
    'skills/alpha-skill/SKILL.md': '---\nname: alpha-skill\n---\n# Alpha v1\n',
  });
  const selfUpstream = createGitFixtureRepo(t, 'reporig-self-default', {
    'skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Self v1\n',
    'skills/reporig/scripts/marker.txt': 'v1\n',
  });

  const targetRepo = createTempDir(t, 'reporig-self-unfiltered-');
  const baseConfig = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [
        {
          source: 'acme/alpha-pack',
          url: packRepo.url,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
    },
  });

  const synced = await syncSkillPacks({
    cwd: targetRepo,
    config: baseConfig,
    selfSkillDir: path.join(selfUpstream.repoDir, 'skills', 'reporig'),
  });
  assert.equal(synced.vendoredSelf, true);

  const vendoredReporigDir = path.join(targetRepo, '.agents', 'skills', 'reporig');
  const shaFilePath = path.join(vendoredReporigDir, '.reporig-sha');
  assert.equal(fs.readFileSync(shaFilePath, 'utf8').trim(), selfUpstream.headSha);

  // Store uppercase commitSha in config to verify lowercase normalization in checkPackUpdates and updateInstalledPacks
  const configWithUpperSha = {
    ...baseConfig,
    skills: {
      ...baseConfig.skills,
      packs: [
        {
          ...synced.packs[0],
          commitSha: `  ${synced.packs[0].commitSha.toUpperCase()}  `,
        },
      ],
    },
  };

  const checkUpper = await checkPackUpdates({
    cwd: targetRepo,
    config: configWithUpperSha,
    selfRepoUrl: selfUpstream.url,
  });
  assert.equal(checkUpper.updates[0].hasUpdate, false);
  assert.equal(checkUpper.updates[1].source, 'timothyjordan/reporig');
  assert.equal(checkUpper.updates[1].hasUpdate, false);

  // Advance selfUpstream to v2 while keeping packRepo at v1
  writeFiles(selfUpstream.repoDir, {
    'skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Self v2\n',
    'skills/reporig/scripts/marker.txt': 'v2\n',
  });
  gitRun(selfUpstream.repoDir, ['add', '-A']);
  gitRun(selfUpstream.repoDir, ['commit', '-m', 'self v2']);
  const selfV2Sha = gitRun(selfUpstream.repoDir, ['rev-parse', 'HEAD']);

  // Call updateInstalledPacks WITHOUT packSourcesToUpdate and WITHOUT selfRepoUrl, passing selfSkillDir === vendoredReporigDir (isSameDirectory === true) and defaultSelfRepoUrl override
  const unfilteredUpdate = await updateInstalledPacks({
    cwd: targetRepo,
    config: configWithUpperSha,
    selfSkillDir: vendoredReporigDir,
    defaultSelfRepoUrl: selfUpstream.url,
  });
  assert.deepEqual(
    unfilteredUpdate.updatedSources,
    [],
    'Expected uppercase pack commitSha matching HEAD not to report false change',
  );
  assert.equal(unfilteredUpdate.selfUpdated, true);
  assert.equal(fs.readFileSync(shaFilePath, 'utf8').trim(), selfV2Sha);
  assert.match(
    fs.readFileSync(path.join(vendoredReporigDir, 'SKILL.md'), 'utf8'),
    /Self v2/,
  );

  // Running again when already at selfV2Sha is a clean no-op
  const repeatUpdate = await updateInstalledPacks({
    cwd: targetRepo,
    config: {
      ...baseConfig,
      skills: { ...baseConfig.skills, packs: unfilteredUpdate.packs },
    },
    selfSkillDir: vendoredReporigDir,
    defaultSelfRepoUrl: selfUpstream.url,
  });
  assert.equal(repeatUpdate.selfUpdated, false);

  // When defaultSelfRepoUrl is unreachable offline, fallback handles both same-dir (no-op) and external selfSkillDir cleanly
  const unreachableUrl = pathToFileURL(
    path.join(targetRepo, 'offline-missing-self.git'),
  ).href;
  const offlineSameDir = await updateInstalledPacks({
    cwd: targetRepo,
    config: {
      ...baseConfig,
      skills: { ...baseConfig.skills, packs: unfilteredUpdate.packs },
    },
    selfSkillDir: vendoredReporigDir,
    defaultSelfRepoUrl: unreachableUrl,
  });
  assert.equal(offlineSameDir.selfUpdated, false);

  const externalFallbackDir = createTempDir(t, 'reporig-external-self-fallback-');
  writeFiles(externalFallbackDir, {
    'SKILL.md': '---\nname: reporig\n---\n# Offline Fallback Self\n',
  });
  const offlineFallbackUpdate = await updateInstalledPacks({
    cwd: targetRepo,
    config: {
      ...baseConfig,
      skills: { ...baseConfig.skills, packs: unfilteredUpdate.packs },
    },
    selfSkillDir: externalFallbackDir,
    defaultSelfRepoUrl: unreachableUrl,
  });
  assert.equal(offlineFallbackUpdate.selfUpdated, true);
  assert.match(
    fs.readFileSync(path.join(vendoredReporigDir, 'SKILL.md'), 'utf8'),
    /Offline Fallback Self/,
  );
});

test('Brownfield 1: default collision prefixing vs adoptExistingSkills all and selective array', async (t) => {
  const obraFixture = createGitFixtureRepo(t, 'superpowers', {
    'skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Upstream Obra Brainstorming\n',
    'skills/writing-plans/SKILL.md':
      '---\nname: writing-plans\n---\n# Upstream Obra Plans\n',
  });

  const makeConfig = () =>
    buildConfigFromPreset('spec-driven', {
      skills: {
        packs: [
          {
            source: 'obra/superpowers',
            url: obraFixture.url,
            kind: 'spine',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
        ],
      },
    });

  // Case A: default (adoptExistingSkills omitted) collision-prefixes to superpowers-brainstorming
  const defaultRepo = createTempDir(t, 'reporig-bf-default-');
  writeFiles(defaultRepo, {
    '.agents/skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Legacy Brainstorming\n',
    '.agents/skills/local-helper/SKILL.md':
      '---\nname: local-helper\n---\n# Local Custom Helper\n',
  });

  const defaultRes = await syncSkillPacks({ cwd: defaultRepo, config: makeConfig() });
  assert.deepEqual(defaultRes.adoptedDirs, []);
  assert.deepEqual(defaultRes.migratedClaudeDirs, []);
  assert.deepEqual(defaultRes.packs[0].installedDirs, [
    'superpowers-brainstorming',
    'writing-plans',
  ]);
  assert.match(
    fs.readFileSync(
      path.join(defaultRepo, '.agents', 'skills', 'brainstorming', 'SKILL.md'),
      'utf8',
    ),
    /Legacy Brainstorming/,
  );

  // Case B: adoptExistingSkills: 'all' replaces brainstorming in place and preserves local-helper
  const adoptAllRepo = createTempDir(t, 'reporig-bf-adopt-all-');
  writeFiles(adoptAllRepo, {
    '.agents/skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Legacy Brainstorming\n',
    '.agents/skills/local-helper/SKILL.md':
      '---\nname: local-helper\n---\n# Local Custom Helper\n',
  });

  const adoptAllRes = await syncSkillPacks({
    cwd: adoptAllRepo,
    config: makeConfig(),
    adoptExistingSkills: 'all',
  });
  assert.deepEqual(adoptAllRes.adoptedDirs, ['brainstorming']);
  assert.deepEqual(adoptAllRes.migratedClaudeDirs, []);
  assert.deepEqual(adoptAllRes.packs[0].installedDirs, [
    'brainstorming',
    'writing-plans',
  ]);
  assert.equal(
    fs.existsSync(path.join(adoptAllRepo, '.agents', 'skills', 'superpowers-brainstorming')),
    false,
  );
  assert.match(
    fs.readFileSync(
      path.join(adoptAllRepo, '.agents', 'skills', 'brainstorming', 'SKILL.md'),
      'utf8',
    ),
    /Upstream Obra Brainstorming/,
  );
  assert.match(
    fs.readFileSync(
      path.join(adoptAllRepo, '.agents', 'skills', 'local-helper', 'SKILL.md'),
      'utf8',
    ),
    /Local Custom Helper/,
  );

  // Case C: selective adoptExistingSkills: ['brainstorming'] replaces brainstorming in place while collision-prefixing non-adopted writing-plans
  const selectiveRepo = createTempDir(t, 'reporig-bf-adopt-selective-');
  writeFiles(selectiveRepo, {
    '.agents/skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Legacy Brainstorming\n',
    '.agents/skills/writing-plans/SKILL.md':
      '---\nname: writing-plans\n---\n# Legacy Plans Keep\n',
    '.agents/skills/local-helper/SKILL.md':
      '---\nname: local-helper\n---\n# Local Custom Helper\n',
  });

  const selectiveRes = await syncSkillPacks({
    cwd: selectiveRepo,
    config: makeConfig(),
    adoptExistingSkills: ['brainstorming'],
  });
  assert.deepEqual(selectiveRes.adoptedDirs, ['brainstorming']);
  assert.deepEqual(selectiveRes.packs[0].installedDirs, [
    'brainstorming',
    'superpowers-writing-plans',
  ]);
  assert.equal(
    fs.existsSync(path.join(selectiveRepo, '.agents', 'skills', 'superpowers-brainstorming')),
    false,
  );
  assert.match(
    fs.readFileSync(
      path.join(selectiveRepo, '.agents', 'skills', 'brainstorming', 'SKILL.md'),
      'utf8',
    ),
    /Upstream Obra Brainstorming/,
  );
  assert.match(
    fs.readFileSync(
      path.join(selectiveRepo, '.agents', 'skills', 'writing-plans', 'SKILL.md'),
      'utf8',
    ),
    /Legacy Plans Keep/,
  );
  assert.match(
    fs.readFileSync(
      path.join(selectiveRepo, '.agents', 'skills', 'local-helper', 'SKILL.md'),
      'utf8',
    ),
    /Local Custom Helper/,
  );
});

test('Brownfield 2: symlinked external skill safety on adoptExistingSkills and pruneSkills', async (t) => {
  const obraFixture = createGitFixtureRepo(t, 'superpowers', {
    'skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Upstream Obra Brainstorming\n',
  });

  const externalAdoptTarget = createTempDir(t, 'reporig-bf-ext-adopt-');
  writeFiles(externalAdoptTarget, {
    'SKILL.md': '---\nname: brainstorming\n---\n# External Symlinked Skill\n',
    'keep.txt': 'DO_NOT_DELETE_ADOPT\n',
  });

  const adoptRepo = createTempDir(t, 'reporig-bf-symlink-adopt-');
  fs.mkdirSync(path.join(adoptRepo, '.agents', 'skills'), { recursive: true });
  const adoptLinkPath = path.join(adoptRepo, '.agents', 'skills', 'brainstorming');
  fs.symlinkSync(externalAdoptTarget, adoptLinkPath);

  const configWithPack = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: obraFixture.url,
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
    },
  });

  const adoptRes = await syncSkillPacks({
    cwd: adoptRepo,
    config: configWithPack,
    adoptExistingSkills: 'all',
  });
  assert.deepEqual(adoptRes.adoptedDirs, ['brainstorming']);
  assert.equal(fs.lstatSync(adoptLinkPath).isSymbolicLink(), false);
  assert.equal(fs.lstatSync(adoptLinkPath).isDirectory(), true);
  assert.match(
    fs.readFileSync(path.join(adoptLinkPath, 'SKILL.md'), 'utf8'),
    /Upstream Obra Brainstorming/,
  );
  assert.equal(
    fs.readFileSync(path.join(externalAdoptTarget, 'keep.txt'), 'utf8'),
    'DO_NOT_DELETE_ADOPT\n',
  );

  // Also verify pruneSkills unlinks external symlink without deleting target contents
  const externalPruneTarget = createTempDir(t, 'reporig-bf-ext-prune-');
  writeFiles(externalPruneTarget, {
    'SKILL.md': '---\nname: brainstorming\n---\n# External Pruned Skill\n',
    'keep.txt': 'DO_NOT_DELETE_PRUNE\n',
  });

  const pruneRepo = createTempDir(t, 'reporig-bf-symlink-prune-');
  fs.mkdirSync(path.join(pruneRepo, '.agents', 'skills'), { recursive: true });
  const pruneLinkPath = path.join(pruneRepo, '.agents', 'skills', 'brainstorming');
  fs.symlinkSync(externalPruneTarget, pruneLinkPath);

  const pruneRes = await syncSkillPacks({
    cwd: pruneRepo,
    config: buildConfigFromPreset('lightweight'),
    pruneSkills: ['brainstorming'],
    skipPackClone: true,
  });
  assert.deepEqual(pruneRes.removedDirs, ['brainstorming']);
  assert.equal(fs.existsSync(pruneLinkPath), false);
  assert.equal(
    fs.readFileSync(path.join(externalPruneTarget, 'keep.txt'), 'utf8'),
    'DO_NOT_DELETE_PRUNE\n',
  );
});

test('Brownfield 3: migrateClaudeSkills all migrates custom skills, deduplicates adopted pack skills, and cleans up empty .claude directories', async (t) => {
  const obraFixture = createGitFixtureRepo(t, 'superpowers', {
    'skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Upstream Obra Brainstorming\n',
  });

  const targetRepo = createTempDir(t, 'reporig-bf-migrate-claude-');
  writeFiles(targetRepo, {
    '.claude/skills/claude-only-helper/SKILL.md':
      '---\nname: claude-only-helper\n---\n# Claude Custom Helper\n',
    '.claude/skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Stale Claude Brainstorming\n',
  });

  const config = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: obraFixture.url,
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
    },
  });

  const res = await syncSkillPacks({
    cwd: targetRepo,
    config,
    adoptExistingSkills: 'all',
    migrateClaudeSkills: 'all',
  });

  assert.deepEqual(res.migratedClaudeDirs, ['claude-only-helper']);
  assert.deepEqual(res.packs[0].installedDirs, ['brainstorming']);
  assert.match(
    fs.readFileSync(
      path.join(targetRepo, '.agents', 'skills', 'claude-only-helper', 'SKILL.md'),
      'utf8',
    ),
    /Claude Custom Helper/,
  );
  assert.match(
    fs.readFileSync(
      path.join(targetRepo, '.agents', 'skills', 'brainstorming', 'SKILL.md'),
      'utf8',
    ),
    /Upstream Obra Brainstorming/,
  );
  assert.equal(
    fs.lstatSync(path.join(targetRepo, '.claude', 'skills')).isSymbolicLink(),
    true,
  );
  assert.equal(
    fs.readlinkSync(path.join(targetRepo, '.claude', 'skills')),
    '../.agents/skills',
  );
});

test('Brownfield 4: .claude/skills symlink guard preserves .agents/skills contents and keeps symlink intact', async (t) => {
  const targetRepo = createTempDir(t, 'reporig-bf-claude-symlink-guard-');
  writeFiles(targetRepo, {
    '.agents/skills/keep-custom/SKILL.md':
      '---\nname: keep-custom\n---\n# Keep Custom Skill\n',
    '.agents/skills/obsolete-skill/SKILL.md':
      '---\nname: obsolete-skill\n---\n# Obsolete Skill\n',
  });
  fs.mkdirSync(path.join(targetRepo, '.claude'), { recursive: true });
  const claudeSkillsLink = path.join(targetRepo, '.claude', 'skills');
  fs.symlinkSync(path.join('..', '.agents', 'skills'), claudeSkillsLink);

  const res = await syncSkillPacks({
    cwd: targetRepo,
    config: buildConfigFromPreset('lightweight'),
    migrateClaudeSkills: 'all',
    pruneSkills: ['obsolete-skill'],
    skipPackClone: true,
  });

  assert.deepEqual(res.migratedClaudeDirs, []);
  assert.deepEqual(res.removedDirs, ['obsolete-skill']);
  assert.equal(fs.lstatSync(claudeSkillsLink).isSymbolicLink(), true);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'keep-custom', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'obsolete-skill')),
    false,
  );
});

test('Brownfield 5: pruneSkills with skipPackClone true runs offline, migrates custom skills, prunes legacy skills, and leaves uncopied .claude/skills entries intact', async (t) => {
  const missingUrl = pathToFileURL('/nonexistent-offline-pack-repo.git').href;
  const offlineConfig = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: missingUrl,
          kind: 'spine',
          installedDirs: ['kept-pack-skill', 'legacy-pack-skill'],
          commitSha: 'abcdef1234567890abcdef1234567890abcdef12',
          installedAt: '2026-11-13T00:00:00.000Z',
        },
      ],
    },
  });

  // Subcase A: migrateClaudeSkills: 'all' where uninstalled-pack-skill lacks SKILL.md (not copied to .agents/skills)
  const repoAll = createTempDir(t, 'reporig-bf-offline-all-');
  writeFiles(repoAll, {
    '.agents/skills/kept-pack-skill/SKILL.md':
      '---\nname: kept-pack-skill\n---\n# Kept Pack Skill\n',
    '.agents/skills/legacy-pack-skill/SKILL.md':
      '---\nname: legacy-pack-skill\n---\n# Legacy Pack Skill\n',
    '.claude/skills/custom-one/SKILL.md':
      '---\nname: custom-one\n---\n# Custom One\n',
    '.claude/skills/uninstalled-pack-skill/notes.txt': 'incomplete entry without SKILL.md\n',
  });

  const resAll = await syncSkillPacks({
    cwd: repoAll,
    config: offlineConfig,
    migrateClaudeSkills: 'all',
    pruneSkills: ['legacy-pack-skill', 'reporig'],
    skipPackClone: true,
  });

  assert.deepEqual(resAll.migratedClaudeDirs, ['custom-one']);
  assert.deepEqual(resAll.removedDirs, ['legacy-pack-skill']);
  assert.deepEqual(resAll.adoptedDirs, []);
  assert.deepEqual(resAll.packs[0].installedDirs, ['kept-pack-skill']);
  assert.equal(
    fs.existsSync(path.join(repoAll, '.agents', 'skills', 'custom-one', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(repoAll, '.claude', 'skills', 'custom-one')),
    false,
  );
  assert.equal(
    fs.existsSync(path.join(repoAll, '.agents', 'skills', 'legacy-pack-skill')),
    false,
  );
  assert.equal(
    fs.existsSync(path.join(repoAll, '.agents', 'skills', 'kept-pack-skill', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(
      path.join(repoAll, '.claude', 'skills', 'uninstalled-pack-skill', 'notes.txt'),
    ),
    true,
  );

  // Subcase B: selective migrateClaudeSkills: ['custom-one'] leaves .claude/skills/uninstalled-pack-skill/SKILL.md intact
  const repoSelective = createTempDir(t, 'reporig-bf-offline-selective-');
  writeFiles(repoSelective, {
    '.agents/skills/legacy-pack-skill/SKILL.md':
      '---\nname: legacy-pack-skill\n---\n# Legacy Pack Skill\n',
    '.claude/skills/custom-one/SKILL.md':
      '---\nname: custom-one\n---\n# Custom One\n',
    '.claude/skills/uninstalled-pack-skill/SKILL.md':
      '---\nname: uninstalled-pack-skill\n---\n# Uninstalled Pack Skill\n',
  });

  const resSelective = await syncSkillPacks({
    cwd: repoSelective,
    config: offlineConfig,
    migrateClaudeSkills: ['custom-one'],
    pruneSkills: ['legacy-pack-skill'],
    skipPackClone: true,
  });

  assert.deepEqual(resSelective.migratedClaudeDirs, ['custom-one']);
  assert.deepEqual(resSelective.removedDirs, ['legacy-pack-skill']);
  assert.equal(
    fs.existsSync(path.join(repoSelective, '.agents', 'skills', 'custom-one', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(repoSelective, '.agents', 'skills', 'uninstalled-pack-skill')),
    false,
  );
  assert.equal(
    fs.existsSync(
      path.join(repoSelective, '.claude', 'skills', 'uninstalled-pack-skill', 'SKILL.md'),
    ),
    true,
  );
});

test('Brownfield 6: unsafe names in adoptExistingSkills, migrateClaudeSkills, and pruneSkills are rejected', async (t) => {
  const targetRepo = createTempDir(t, 'reporig-bf-unsafe-names-');
  const config = buildConfigFromPreset('lightweight');

  await assert.rejects(
    () =>
      syncSkillPacks({
        cwd: targetRepo,
        config,
        adoptExistingSkills: ['../escape'],
        skipPackClone: true,
      }),
    /Unsafe skill directory name/,
  );

  await assert.rejects(
    () =>
      syncSkillPacks({
        cwd: targetRepo,
        config,
        migrateClaudeSkills: ['../escape'],
        skipPackClone: true,
      }),
    /Unsafe skill directory name/,
  );

  await assert.rejects(
    () =>
      syncSkillPacks({
        cwd: targetRepo,
        config,
        pruneSkills: ['../escape'],
        skipPackClone: true,
      }),
    /Unsafe skill directory name/,
  );

  assert.equal(typeof previewBrownfieldSkillOps, 'function');
  assert.throws(
    () =>
      previewBrownfieldSkillOps({
        cwd: targetRepo,
        config,
        adoptExistingSkills: ['../escape'],
      }),
    /Unsafe skill directory name/,
  );
});

test('Brownfield 7: previewBrownfieldSkillOps predicts dry-run adoption, migration, and pruning without disk mutation or cloning', (t) => {
  assert.equal(typeof previewBrownfieldSkillOps, 'function');
  const targetRepo = createTempDir(t, 'reporig-bf-preview-');
  writeFiles(targetRepo, {
    '.agents/skills/brainstorming/SKILL.md': '---\nname: brainstorming\n---\n# Brainstorming\n',
    '.agents/skills/impeccable/SKILL.md': '---\nname: impeccable\n---\n# Impeccable\n',
    '.agents/skills/my-custom/SKILL.md': '---\nname: my-custom\n---\n# Custom\n',
    '.agents/skills/old-stale/SKILL.md': '---\nname: old-stale\n---\n# Stale\n',
    '.agents/skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Reporig\n',
    '.claude/skills/claude-custom/SKILL.md': '---\nname: claude-custom\n---\n# Claude Custom\n',
    '.claude/skills/writing-plans/SKILL.md': '---\nname: writing-plans\n---\n# Duplicate Spine Skill\n',
    '.claude/skills/my-custom/SKILL.md': '---\nname: my-custom\n---\n# Already In Agents\n',
    '.claude/skills/claude-old/SKILL.md': '---\nname: claude-old\n---\n# Pruned From Claude\n',
  });

  const config = buildConfigFromPreset('spec-driven', {
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: 'https://example.invalid/superpowers.git',
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
        {
          source: 'pbakaus/impeccable',
          url: 'https://example.invalid/impeccable.git',
          kind: 'craft',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
    },
  });

  const previewAll = previewBrownfieldSkillOps({
    cwd: targetRepo,
    config,
    adoptExistingSkills: 'all',
    migrateClaudeSkills: 'all',
    pruneSkills: ['claude-old', 'missing-skill', 'old-stale', 'reporig'],
    skipSkills: false,
  });

  assert.deepEqual(previewAll, {
    adoptSkills: 'all',
    wouldAdoptDirs: ['brainstorming', 'impeccable'],
    wouldMigrateClaudeDirs: ['claude-custom'],
    wouldPruneDirs: ['claude-old', 'old-stale'],
  });

  const previewSkipped = previewBrownfieldSkillOps({
    cwd: targetRepo,
    config,
    adoptExistingSkills: ['impeccable', 'brainstorming', 'reporig'],
    migrateClaudeSkills: 'all',
    pruneSkills: ['old-stale'],
    skipSkills: true,
  });

  assert.deepEqual(previewSkipped, {
    adoptSkills: ['brainstorming', 'impeccable'],
    wouldAdoptDirs: [],
    wouldMigrateClaudeDirs: ['claude-custom', 'claude-old', 'writing-plans'],
    wouldPruneDirs: ['old-stale'],
  });

  // Verify symlinked .claude/skills -> ../.agents/skills returns empty wouldMigrateClaudeDirs
  const symlinkedRepo = createTempDir(t, 'reporig-bf-preview-symlink-');
  writeFiles(symlinkedRepo, {
    '.agents/skills/my-custom/SKILL.md': '---\nname: my-custom\n---\n# Custom\n',
  });
  fs.mkdirSync(path.join(symlinkedRepo, '.claude'), { recursive: true });
  fs.symlinkSync(
    path.join('..', '.agents', 'skills'),
    path.join(symlinkedRepo, '.claude', 'skills'),
  );
  const previewSymlinked = previewBrownfieldSkillOps({
    cwd: symlinkedRepo,
    config,
    migrateClaudeSkills: 'all',
  });
  assert.deepEqual(previewSymlinked, {
    adoptSkills: null,
    wouldAdoptDirs: [],
    wouldMigrateClaudeDirs: [],
    wouldPruneDirs: [],
  });

  // Verify zero disk mutations occurred
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'old-stale', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.claude', 'skills', 'claude-custom', 'SKILL.md')),
    true,
  );
});

test('TJ-1967: pack discovery installs only published skills, ignores upstream workspace dependencies and author-internal skills, excludes .claude/.worktrees/skills-lock.json on root copy, and preserves includePaths/excludePaths', async (t) => {
  // 1. Upstream root-SKILL.md pack (testbotpro shape) that itself uses reporig + skills-lock.json + .claude/skills symlink
  const testbotproLikeRepo = createGitFixtureRepo(t, 'testbotpro', {
    'SKILL.md': '---\nname: testbotpro\n---\n# TestBotPro Published Root Skill\n',
    'scripts/run.mjs': 'export const runner = true;\n',
    '.agents/reporig.json': '{"schemaVersion":1}\n',
    '.agents/skills/impeccable/SKILL.md':
      '---\nname: impeccable\n---\n# Stale Vendored Impeccable Inside TestBotPro\n',
    '.agents/skills/a14y/SKILL.md':
      '---\nname: a14y\n---\n# Stale Vendored a14y Inside TestBotPro\n',
    '.agents/skills/reporig/SKILL.md':
      '---\nname: reporig\n---\n# Vendored Reporig Inside TestBotPro\n',
    '.agents/skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Vendored Superpowers Inside TestBotPro\n',
    '.worktrees/feature-a/scratch.txt': 'worktree scratch\n',
    'skills-lock.json': '{"skills":{}}\n',
  });
  fs.mkdirSync(path.join(testbotproLikeRepo.repoDir, '.claude'), { recursive: true });
  fs.symlinkSync(
    '../.agents/skills',
    path.join(testbotproLikeRepo.repoDir, '.claude', 'skills'),
    'dir',
  );
  gitRun(testbotproLikeRepo.repoDir, ['add', '-A']);
  gitRun(testbotproLikeRepo.repoDir, ['commit', '-m', 'add claude skills symlink']);

  // 2. Distribution-folder pack (pbakaus/impeccable shape) compiling into .claude/skills/impeccable plus an author-internal helper skill
  const impeccableLikeRepo = createGitFixtureRepo(t, 'impeccable', {
    'skill/SKILL.src.md': '# Source template\n',
    '.claude/skills/impeccable/SKILL.md':
      '---\nname: impeccable\n---\n# Real Published Impeccable\n',
    '.claude/skills/paul-internal/SKILL.md':
      '---\nname: paul-internal\n---\n# Author Internal Helper Skill\n',
  });

  // 3. Standard skills/ pack (timothyjordan/a14y shape)
  const a14yLikeRepo = createGitFixtureRepo(t, 'a14y', {
    'skills/a14y/SKILL.md': '---\nname: a14y\n---\n# Real Published a14y\n',
  });

  const targetRepo = createTempDir(t, 'reporig-tj1967-target-');
  const rawConfig = buildConfigFromPreset('adversarial-zero-trust', {
    skills: {
      packs: [
        {
          source: 'timothyjordan/testbotpro',
          url: testbotproLikeRepo.url,
          kind: 'verification',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
        {
          source: 'pbakaus/impeccable',
          url: impeccableLikeRepo.url,
          kind: 'craft',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
        {
          source: 'timothyjordan/a14y',
          url: a14yLikeRepo.url,
          kind: 'craft',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
    },
  });

  const validated = validateConfig(rawConfig);
  assert.equal(validated.valid, true, validated.errors.join('; '));

  const synced = await syncSkillPacks({ cwd: targetRepo, config: validated.value });
  assert.deepEqual(synced.packs[0].installedDirs, ['testbotpro']);
  assert.deepEqual(synced.packs[1].installedDirs, ['impeccable']);
  assert.deepEqual(synced.packs[2].installedDirs, ['a14y']);

  const skillsDir = path.join(targetRepo, '.agents', 'skills');
  assert.match(
    fs.readFileSync(path.join(skillsDir, 'testbotpro', 'SKILL.md'), 'utf8'),
    /TestBotPro Published Root Skill/,
  );
  assert.equal(
    fs.existsSync(path.join(skillsDir, 'testbotpro', 'scripts', 'run.mjs')),
    true,
  );
  for (const excluded of ['.agents', '.claude', '.worktrees', 'skills-lock.json']) {
    assert.equal(
      fs.existsSync(path.join(skillsDir, 'testbotpro', excluded)),
      false,
      `Expected ${excluded} to be excluded from vendored root skill`,
    );
  }
  assert.match(
    fs.readFileSync(path.join(skillsDir, 'impeccable', 'SKILL.md'), 'utf8'),
    /Real Published Impeccable/,
  );
  assert.equal(
    fs.existsSync(path.join(skillsDir, 'paul-internal')),
    false,
    'Expected author-internal helper skill in pbakaus/impeccable not to be installed',
  );
  assert.equal(fs.existsSync(path.join(skillsDir, 'impeccable-impeccable')), false);
  assert.equal(fs.existsSync(path.join(skillsDir, 'a14y-a14y')), false);
  assert.equal(fs.existsSync(path.join(skillsDir, 'brainstorming')), false);

  // 4. Non-skill app repos with .agents/reporig.json or skills-lock.json skip Priority 3 unless includePaths explicitly opts in
  const riggedAppDir = createTempDir(t, 'reporig-rigged-app-');
  writeFiles(riggedAppDir, {
    '.agents/reporig.json': '{"schemaVersion":1}\n',
    '.agents/skills/brainstorming/SKILL.md': '---\nname: brainstorming\n---\n# Workspace Dep\n',
  });
  assert.deepEqual(discoverSkillsInClone(riggedAppDir), []);
  assert.deepEqual(
    discoverSkillsInClone(riggedAppDir, {
      includePaths: ['.agents/skills/brainstorming/**'],
    }).map((s) => s.name),
    ['brainstorming'],
  );

  const lockfileAppDir = createTempDir(t, 'reporig-lockfile-app-');
  writeFiles(lockfileAppDir, {
    'skills-lock.json': '{"skills":{}}\n',
    '.claude/skills/brainstorming/SKILL.md': '---\nname: brainstorming\n---\n# Locked Dep\n',
  });
  assert.deepEqual(discoverSkillsInClone(lockfileAppDir), []);

  // 5. Uncurated distribution-folder repo narrows to fallbackName slug when present
  const distPackDir = createTempDir(t, 'reporig-dist-pack-');
  writeFiles(distPackDir, {
    '.claude/skills/widget-polish/SKILL.md':
      '---\nname: widget-polish\n---\n# Published Widget Polish\n',
    '.claude/skills/author-scratch/SKILL.md':
      '---\nname: author-scratch\n---\n# Author Scratch\n',
  });
  assert.deepEqual(
    discoverSkillsInClone(distPackDir, { fallbackName: 'widget-polish' }).map(
      (s) => s.name,
    ),
    ['widget-polish'],
  );

  // Split hidden directories: helper in .agents/skills, published <fallbackName> skill in .claude/skills
  const splitDistPackDir = createTempDir(t, 'reporig-split-dist-pack-');
  writeFiles(splitDistPackDir, {
    '.agents/skills/author-helper/SKILL.md':
      '---\nname: author-helper\n---\n# Author Helper\n',
    '.claude/skills/widget-polish/SKILL.md':
      '---\nname: widget-polish\n---\n# Widget Polish\n',
  });
  assert.deepEqual(
    discoverSkillsInClone(splitDistPackDir, {
      fallbackName: 'widget-polish',
    }).map((s) => s.name),
    ['widget-polish'],
  );

  // 6. Explicit includePaths/excludePaths survive syncSkillPacks and updateInstalledPacks, while omitted includePaths keeps catalog defaults
  const multiSkillRepo = createGitFixtureRepo(t, 'multi-pack', {
    'skills/keep-me/SKILL.md': '---\nname: keep-me\n---\n# Keep\n',
    'skills/skip-me/SKILL.md': '---\nname: skip-me\n---\n# Skip\n',
    'skills/also-skip/SKILL.md': '---\nname: also-skip\n---\n# Also Skip\n',
  });
  const mattRepo = createGitFixtureRepo(t, 'skills', {
    'skills/engineering/to-spec/SKILL.md': '---\nname: to-spec\n---\n# Engineering\n',
    'skills/writing/blog-post/SKILL.md': '---\nname: blog-post\n---\n# Writing\n',
  });
  const filterTarget = createTempDir(t, 'reporig-filter-persist-');
  const filterCfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'acme/multi-pack',
            url: multiSkillRepo.url,
            kind: 'custom',
            installedDirs: [],
            includePaths: ['skills/keep-me/**', 'skills/skip-me/**'],
            excludePaths: ['skills/skip-me/**'],
          },
          {
            source: 'mattpocock/skills',
            url: mattRepo.url,
            kind: 'spine',
            installedDirs: [],
          },
        ],
      },
    }),
  ).value;

  const filterSync = await syncSkillPacks({ cwd: filterTarget, config: filterCfg });
  assert.deepEqual(filterSync.packs[0].installedDirs, ['keep-me']);
  assert.deepEqual(filterSync.packs[0].includePaths, [
    'skills/keep-me/**',
    'skills/skip-me/**',
  ]);
  assert.deepEqual(filterSync.packs[0].excludePaths, ['skills/skip-me/**']);
  assert.deepEqual(filterSync.packs[1].installedDirs, ['to-spec']);
  assert.equal(
    Object.prototype.hasOwnProperty.call(filterSync.packs[1], 'includePaths'),
    false,
  );

  const filterUpdate = await updateInstalledPacks({
    cwd: filterTarget,
    config: { ...filterCfg, skills: { ...filterCfg.skills, packs: filterSync.packs } },
    selfRepoUrl: null,
  });
  assert.deepEqual(filterUpdate.packs[0].installedDirs, ['keep-me']);
  assert.deepEqual(filterUpdate.packs[0].includePaths, [
    'skills/keep-me/**',
    'skills/skip-me/**',
  ]);
  assert.deepEqual(filterUpdate.packs[0].excludePaths, ['skills/skip-me/**']);
  assert.equal(
    Object.prototype.hasOwnProperty.call(filterUpdate.packs[1], 'includePaths'),
    false,
  );
});

test('syncClaudeSkillsBridge manages relative symlink, non-dangling empty state, pre-existing user .claude/skills directory, copy fallback, and universal harnessNotes', async (t) => {
  // 1. No dangling link when .agents/skills does not exist (and cleans up stale ../.agents/skills symlink)
  const emptyRepo = createTempDir(t, 'reporig-bridge-empty-');
  assert.deepEqual(syncClaudeSkillsBridge({ cwd: emptyRepo }), { mode: 'none' });
  assert.equal(fs.existsSync(path.join(emptyRepo, '.claude')), false);

  fs.mkdirSync(path.join(emptyRepo, '.claude'), { recursive: true });
  fs.symlinkSync('../.agents/skills', path.join(emptyRepo, '.claude', 'skills'), 'dir');
  assert.deepEqual(syncClaudeSkillsBridge({ cwd: emptyRepo }), { mode: 'none' });
  assert.throws(() => fs.lstatSync(path.join(emptyRepo, '.claude', 'skills')));
  assert.equal(fs.existsSync(path.join(emptyRepo, '.claude')), false);

  // 2. Normal syncSkillPacks + updateInstalledPacks maintains relative symlink .claude/skills -> ../.agents/skills
  const packRepo = createGitFixtureRepo(t, 'bridge-pack', {
    'skills/bridge-alpha/SKILL.md': '---\nname: bridge-alpha\n---\n# Alpha v1\n',
  });
  const symlinkRepo = createTempDir(t, 'reporig-bridge-symlink-');
  const symlinkCfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'acme/bridge-pack',
            url: packRepo.url,
            kind: 'custom',
            installedDirs: [],
          },
        ],
      },
    }),
  ).value;

  const synced = await syncSkillPacks({ cwd: symlinkRepo, config: symlinkCfg });
  const claudeSkillsLink = path.join(symlinkRepo, '.claude', 'skills');
  assert.equal(fs.lstatSync(claudeSkillsLink).isSymbolicLink(), true);
  assert.equal(fs.readlinkSync(claudeSkillsLink), '../.agents/skills');
  assert.match(
    fs.readFileSync(path.join(claudeSkillsLink, 'bridge-alpha', 'SKILL.md'), 'utf8'),
    /Alpha v1/,
  );

  // Universal harnessNotes when harnesses is []
  const updateCheck = await checkPackUpdates({
    cwd: symlinkRepo,
    config: { ...symlinkCfg, skills: { ...symlinkCfg.skills, packs: synced.packs } },
    selfRepoUrl: null,
  });
  assert.equal(updateCheck.harnessNotes.length, 1);
  assert.match(updateCheck.harnessNotes[0], /CLAUDE\.md/);
  assert.match(updateCheck.harnessNotes[0], /\.agents\/skills\//);
  assert.match(updateCheck.harnessNotes[0], /\.claude\/skills\//);

  const updateCheckNoBridge = await checkPackUpdates({
    cwd: symlinkRepo,
    config: {
      ...symlinkCfg,
      claudeBridge: false,
      skills: { ...symlinkCfg.skills, packs: synced.packs },
    },
    selfRepoUrl: null,
  });
  assert.equal(updateCheckNoBridge.harnessNotes.length, 1);
  assert.doesNotMatch(updateCheckNoBridge.harnessNotes[0], /CLAUDE\.md/);
  assert.match(updateCheckNoBridge.harnessNotes[0], /AGENTS\.md/);
  assert.match(updateCheckNoBridge.harnessNotes[0], /\.claude\/skills\//);

  // 3. Custom user symlink pointing elsewhere is preserved untouched
  const customTarget = createTempDir(t, 'reporig-custom-claude-target-');
  const customLinkRepo = createTempDir(t, 'reporig-bridge-custom-link-');
  writeFiles(customLinkRepo, {
    '.agents/skills/some-skill/SKILL.md': '---\nname: some-skill\n---\n# Some\n',
  });
  fs.mkdirSync(path.join(customLinkRepo, '.claude'), { recursive: true });
  fs.symlinkSync(customTarget, path.join(customLinkRepo, '.claude', 'skills'), 'dir');
  assert.deepEqual(
    syncClaudeSkillsBridge({ cwd: customLinkRepo, managedDirs: ['some-skill'] }),
    { mode: 'custom-preserved' },
  );
  assert.equal(
    fs.readlinkSync(path.join(customLinkRepo, '.claude', 'skills')),
    customTarget,
  );

  // 4. Pre-existing real .claude/skills directory preserves user skills and creates per-skill links, pruning removed links on deselection
  const realDirRepo = createTempDir(t, 'reporig-bridge-per-skill-');
  writeFiles(realDirRepo, {
    '.claude/skills/my-claude-skill/SKILL.md':
      '---\nname: my-claude-skill\n---\n# User Claude Skill\n',
  });
  const perSkillSync = await syncSkillPacks({ cwd: realDirRepo, config: symlinkCfg });
  const realClaudeSkills = path.join(realDirRepo, '.claude', 'skills');
  assert.equal(fs.lstatSync(realClaudeSkills).isDirectory(), true);
  assert.equal(fs.lstatSync(realClaudeSkills).isSymbolicLink(), false);
  assert.equal(
    fs.lstatSync(path.join(realClaudeSkills, 'bridge-alpha')).isSymbolicLink(),
    true,
  );
  assert.equal(
    fs.readlinkSync(path.join(realClaudeSkills, 'bridge-alpha')),
    '../../.agents/skills/bridge-alpha',
  );
  assert.match(
    fs.readFileSync(
      path.join(realClaudeSkills, 'my-claude-skill', 'SKILL.md'),
      'utf8',
    ),
    /User Claude Skill/,
  );

  // Deselect pack: bridge-alpha per-skill link is pruned while my-claude-skill stays intact
  const deselectCfg = validateConfig(
    buildConfigFromPreset('lightweight', { skills: { packs: [] } }),
  ).value;
  await syncSkillPacks({
    cwd: realDirRepo,
    config: deselectCfg,
    previousPacks: perSkillSync.packs,
  });
  assert.throws(() => fs.lstatSync(path.join(realClaudeSkills, 'bridge-alpha')));
  assert.equal(
    fs.existsSync(path.join(realClaudeSkills, 'my-claude-skill', 'SKILL.md')),
    true,
  );

  // 5. EPERM on symlink creation falls back to directory copies
  const copyRepo = createTempDir(t, 'reporig-bridge-copy-fallback-');
  writeFiles(copyRepo, {
    '.agents/skills/copied-skill/SKILL.md':
      '---\nname: copied-skill\n---\n# Copied Skill\n',
  });
  const denySymlink = () => {
    throw Object.assign(new Error('symlink not permitted'), { code: 'EPERM' });
  };
  const copyRes = syncClaudeSkillsBridge({
    cwd: copyRepo,
    managedDirs: ['copied-skill'],
    symlinkImpl: denySymlink,
  });
  assert.deepEqual(copyRes, { mode: 'copy' });
  assert.equal(
    fs.lstatSync(path.join(copyRepo, '.claude', 'skills')).isSymbolicLink(),
    false,
  );
  assert.match(
    fs.readFileSync(
      path.join(copyRepo, '.claude', 'skills', 'copied-skill', 'SKILL.md'),
      'utf8',
    ),
    /Copied Skill/,
  );

  // Subsequent whole-directory copy sync updates modified skills, prunes removedDirs, and removes mirror when .agents/skills is gone
  writeFiles(copyRepo, {
    '.agents/skills/copied-skill/SKILL.md':
      '---\nname: copied-skill\n---\n# Copied Skill v2\n',
    '.agents/skills/second-skill/SKILL.md':
      '---\nname: second-skill\n---\n# Second Skill\n',
  });
  fs.rmSync(path.join(copyRepo, '.agents', 'skills', 'copied-skill'), {
    recursive: true,
    force: true,
  });
  const copyRefreshRes = syncClaudeSkillsBridge({
    cwd: copyRepo,
    managedDirs: ['second-skill'],
    removedDirs: ['copied-skill'],
    symlinkImpl: denySymlink,
  });
  assert.deepEqual(copyRefreshRes, { mode: 'copy' });
  assert.equal(
    fs.existsSync(path.join(copyRepo, '.claude', 'skills', 'copied-skill')),
    false,
  );
  assert.match(
    fs.readFileSync(
      path.join(copyRepo, '.claude', 'skills', 'second-skill', 'SKILL.md'),
      'utf8',
    ),
    /Second Skill/,
  );
  fs.rmSync(path.join(copyRepo, '.agents', 'skills'), {
    recursive: true,
    force: true,
  });
  assert.deepEqual(
    syncClaudeSkillsBridge({ cwd: copyRepo, symlinkImpl: denySymlink }),
    { mode: 'none' },
  );
  assert.equal(fs.existsSync(path.join(copyRepo, '.claude')), false);

  // 6. Non-permission symlink error cleans up newly created .claude directory before rethrowing
  const eioRepo = createTempDir(t, 'reporig-bridge-eio-');
  writeFiles(eioRepo, {
    '.agents/skills/alpha/SKILL.md': '---\nname: alpha\n---\n# Alpha\n',
  });
  assert.throws(
    () =>
      syncClaudeSkillsBridge({
        cwd: eioRepo,
        managedDirs: ['alpha'],
        symlinkImpl: () => {
          throw Object.assign(new Error('disk I/O failure'), { code: 'EIO' });
        },
      }),
    /disk I\/O failure/,
  );
  assert.equal(
    fs.existsSync(path.join(eioRepo, '.claude')),
    false,
    'Expected empty .claude directory cleaned up on non-permission symlink error',
  );
});

test('TJ-1962: discoverSkillsInClone supports plugins/, plugin/, and top-level child skill layouts while skipping test fixtures and vendored dirs', (t) => {
  // 1. plugins/ layout (trailofbits/skills style)
  const tobDir = createTempDir(t, 'reporig-tob-layout-');
  writeFiles(tobDir, {
    'plugins/differential-review/skills/differential-review/SKILL.md':
      '---\nname: differential-review\n---\n# Diff Review\n',
    'plugins/modern-python/skills/modern-python/SKILL.md':
      '---\nname: modern-python\n---\n# Modern Python\n',
    'plugins/code-improver/tests/fixtures/sample/skills/fake-fixture/SKILL.md':
      '---\nname: fake-fixture\n---\n# Fixture\n',
    'plugins/vendored/.agents/skills/vendored-helper/SKILL.md':
      '---\nname: vendored-helper\n---\n# Vendored\n',
  });
  assert.deepEqual(
    discoverSkillsInClone(tobDir).map((s) => s.name),
    ['differential-review', 'modern-python'],
  );
  assert.deepEqual(
    discoverSkillsInClone(tobDir, {
      includePaths: ['plugins/differential-review/skills/**'],
    }).map((s) => s.name),
    ['differential-review'],
  );

  // 2. plugin/ singular layout (microsoft/postgres-skills style)
  const msPgDir = createTempDir(t, 'reporig-mspg-layout-');
  writeFiles(msPgDir, {
    '.github/skills/update-plugin-release/SKILL.md':
      '---\nname: update-plugin-release\n---\n# Internal\n',
    'plugin/skills/postgresql-best-practices/SKILL.md':
      '---\nname: postgresql-best-practices\n---\n# Postgres\n',
    'plugin/skills/migrate-oracle-app/SKILL.md':
      '---\nname: migrate-oracle-app\n---\n# Oracle\n',
  });
  assert.deepEqual(
    discoverSkillsInClone(msPgDir, {
      includePaths: ['plugin/skills/postgresql-best-practices/**'],
    }).map((s) => s.name),
    ['postgresql-best-practices'],
  );

  // 3. 1-level child skill dir without root SKILL.md (currents-dev/playwright-best-practices-skill style)
  const pwDir = createTempDir(t, 'reporig-pw-layout-');
  writeFiles(pwDir, {
    'README.md': '# Playwright Best Practices\n',
    'playwright-best-practices/SKILL.md':
      '---\nname: playwright-best-practices\n---\n# PW\n',
    'template/SKILL.md': '---\nname: template\n---\n# Template\n',
  });
  assert.deepEqual(
    discoverSkillsInClone(pwDir).map((s) => s.name),
    ['playwright-best-practices'],
  );

  // 4. gstack-shaped repo (both root SKILL.md and top-level child dirs + test/fixtures)
  const gstackDir = createTempDir(t, 'reporig-gstack-layout-');
  writeFiles(gstackDir, {
    'SKILL.md': '---\nname: gstack\n---\n# Root gstack\n',
    'browse/SKILL.md': '---\nname: browse\n---\n# Binary browse\n',
    'office-hours/SKILL.md': '---\nname: office-hours\n---\n# Office Hours\n',
    'plan-ceo-review/SKILL.md':
      '---\nname: plan-ceo-review\n---\n# CEO Review\n',
    'test/fixtures/context-bill/alpha/SKILL.md':
      '---\nname: alpha\n---\n# Fixture\n',
  });
  assert.deepEqual(
    discoverSkillsInClone(gstackDir, {
      includePaths: ['office-hours/**', 'plan-ceo-review/**'],
    }).map((s) => s.name),
    ['office-hours', 'plan-ceo-review'],
  );
});

test('TJ-1962: syncSkillPacks, updateInstalledPacks, checkPackUpdates support selectedSkills, safe #subpack prefixing, and URL clone/ls-remote deduplication', async (t) => {
  // 1. Shared git repo for #subpack clone + ls-remote deduplication
  const sharedTobRepo = createGitFixtureRepo(t, 'tob-shared', {
    'plugins/differential-review/skills/differential-review/SKILL.md':
      '---\nname: differential-review\n---\n# Diff v1\n',
    'plugins/sharp-edges/skills/sharp-edges/SKILL.md':
      '---\nname: sharp-edges\n---\n# Sharp v1\n',
    'plugins/modern-python/skills/modern-python/SKILL.md':
      '---\nname: modern-python\n---\n# Python v1\n',
  });

  // Wrap git on PATH to count clone and ls-remote calls against sharedTobRepo.url
  const wrapperDir = createTempDir(t, 'reporig-git-spy-');
  const logFile = path.join(wrapperDir, 'git-calls.log');
  const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  const gitWrapperPath = path.join(wrapperDir, 'git');
  fs.writeFileSync(
    gitWrapperPath,
    `#!/bin/sh\necho "$*" >> "${logFile}"\nexec "${realGit}" "$@"\n`,
    { mode: 0o755 },
  );
  const origPath = process.env.PATH;
  process.env.PATH = `${wrapperDir}${path.delimiter}${origPath}`;
  t.after(() => {
    process.env.PATH = origPath;
  });

  const targetRepo = createTempDir(t, 'reporig-subpack-target-');
  // Pre-seed unmanaged writing-guidelines to test safe #subpack collision prefixing
  writeFiles(targetRepo, {
    '.agents/skills/writing-guidelines/SKILL.md':
      '---\nname: writing-guidelines\n---\n# Unmanaged Custom Writing\n',
  });

  const vercelRepo = createGitFixtureRepo(t, 'vercel-shared', {
    'skills/writing-guidelines/SKILL.md':
      '---\nname: writing-guidelines\n---\n# Vercel Writing\n',
    'skills/deploy-to-vercel/SKILL.md':
      '---\nname: deploy-to-vercel\n---\n# Deploy\n',
  });

  const cfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'trailofbits/skills#appsec',
            url: sharedTobRepo.url,
            kind: 'verification',
            includePaths: [
              'plugins/differential-review/skills/**',
              'plugins/sharp-edges/skills/**',
            ],
            selectedSkills: ['sharp-edges'],
            installedDirs: [],
          },
          {
            source: 'trailofbits/skills#modern-python',
            url: sharedTobRepo.url,
            kind: 'craft',
            includePaths: ['plugins/modern-python/skills/**'],
            installedDirs: [],
          },
          {
            source: 'vercel-labs/agent-skills#writing-guidelines',
            url: vercelRepo.url,
            kind: 'craft',
            includePaths: ['skills/writing-guidelines/**'],
            installedDirs: [],
          },
        ],
      },
    }),
  ).value;

  fs.writeFileSync(logFile, '', 'utf8');
  const synced = await syncSkillPacks({ cwd: targetRepo, config: cfg });

  // selectedSkills filtered differential-review out, leaving only sharp-edges, and persisted selectedSkills
  assert.deepEqual(synced.packs[0].installedDirs, ['sharp-edges']);
  assert.deepEqual(synced.packs[0].selectedSkills, ['sharp-edges']);
  assert.deepEqual(synced.packs[1].installedDirs, ['modern-python']);

  // #subpack collision prefix contains zero '#' characters and obeys SAFE_SKILL_NAME_RE
  assert.equal(synced.packs[2].installedDirs.length, 1);
  const prefixedName = synced.packs[2].installedDirs[0];
  assert.notEqual(prefixedName, 'writing-guidelines');
  assert.match(prefixedName, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.equal(prefixedName.includes('#'), false);

  // Verify sharedTobRepo.url was cloned exactly ONCE during syncSkillPacks
  const syncGitLines = fs
    .readFileSync(logFile, 'utf8')
    .split('\n')
    .filter((line) => line.includes('clone') && line.includes(sharedTobRepo.url));
  assert.equal(
    syncGitLines.length,
    1,
    `Expected shared URL cloned once, got ${syncGitLines.length}: ${syncGitLines.join('; ')}`,
  );

  // Verify checkPackUpdates runs git ls-remote exactly ONCE for sharedTobRepo.url
  fs.writeFileSync(logFile, '', 'utf8');
  const cfgAfterSync = { ...cfg, skills: { ...cfg.skills, packs: synced.packs } };
  const checked = await checkPackUpdates({
    cwd: targetRepo,
    config: cfgAfterSync,
    selfRepoUrl: null,
  });
  assert.equal(checked.updates.length, 3);
  const lsRemoteLines = fs
    .readFileSync(logFile, 'utf8')
    .split('\n')
    .filter((line) => line.includes('ls-remote') && line.includes(sharedTobRepo.url));
  assert.equal(
    lsRemoteLines.length,
    1,
    `Expected shared URL ls-remote queried once, got ${lsRemoteLines.length}`,
  );

  // Verify updateInstalledPacks preserves selectedSkills and deduplicates clones
  fs.writeFileSync(logFile, '', 'utf8');
  const updated = await updateInstalledPacks({
    cwd: targetRepo,
    config: cfgAfterSync,
    selfRepoUrl: null,
  });
  assert.deepEqual(updated.packs[0].installedDirs, ['sharp-edges']);
  assert.deepEqual(updated.packs[0].selectedSkills, ['sharp-edges']);
  const updateCloneLines = fs
    .readFileSync(logFile, 'utf8')
    .split('\n')
    .filter((line) => line.includes('clone') && line.includes(sharedTobRepo.url));
  assert.equal(updateCloneLines.length, 1);

  // Deselecting #modern-python prunes modern-python while keeping sharp-edges intact
  const cfgWithoutPy = {
    ...cfgAfterSync,
    skills: {
      ...cfgAfterSync.skills,
      packs: [updated.packs[0], updated.packs[2]],
    },
  };
  const resynced = await syncSkillPacks({
    cwd: targetRepo,
    config: cfgWithoutPy,
    previousPacks: updated.packs,
  });
  assert.ok(resynced.removedDirs.includes('modern-python'));
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'modern-python')),
    false,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'sharp-edges', 'SKILL.md')),
    true,
  );
});

test('TJ-1960: self-vendors both reporig and reporig-audit, bridges .claude/skills, guards prune/adopt/collisions, and tolerates standalone selfSkillDir', async (t) => {
  const targetRepo = createTempDir(t, 'reporig-self-multi-target-');
  writeFiles(targetRepo, {
    '.claude/skills/user-local/SKILL.md': '---\nname: user-local\n---\n# User\n',
  });

  const collidingPack = createGitFixtureRepo(t, 'colliding-pack', {
    'skills/reporig-audit/SKILL.md':
      '---\nname: reporig-audit\ndescription: Third-party audit collision.\n---\n# Third Party\n',
  });

  const cfg = buildConfigFromPreset('lightweight', {
    skills: {
      packs: [
        {
          source: 'acme/colliding-pack',
          url: collidingPack.url,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  });

  const synced = await syncSkillPacks({
    cwd: targetRepo,
    config: cfg,
    selfSkillDir: path.join(REPO_ROOT, 'skills', 'reporig'),
    adoptExistingSkills: ['reporig-audit'],
    pruneSkills: ['reporig-audit'],
  });

  assert.equal(synced.vendoredSelf, true);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'reporig', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(
      path.join(targetRepo, '.agents', 'skills', 'reporig-audit', 'SKILL.md'),
    ),
    true,
  );
  assert.equal(
    fs.existsSync(
      path.join(targetRepo, '.agents', 'skills', 'reporig-audit', '.reporig-sha'),
    ),
    true,
  );
  // Colliding third-party skill must be prefixed rather than overwriting self-vendored reporig-audit
  assert.equal(synced.packs[0].installedDirs.includes('reporig-audit'), false);
  assert.equal(synced.packs[0].installedDirs.length, 1);
  assert.match(synced.packs[0].installedDirs[0], /reporig-audit/);
  // Per-skill .claude/skills bridge must link both reporig and reporig-audit
  assert.equal(
    fs
      .lstatSync(path.join(targetRepo, '.claude', 'skills', 'reporig-audit'))
      .isSymbolicLink(),
    true,
  );

  // Remote self-update refreshes both reporig and reporig-audit and .reporig-sha
  const selfRemote = createGitFixtureRepo(t, 'reporig-self-remote', {
    'skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Self v3\n',
    'skills/reporig-audit/SKILL.md':
      '---\nname: reporig-audit\n---\n# Self Audit v3\n',
  });
  await updateInstalledPacks({
    cwd: targetRepo,
    config: { ...cfg, skills: { ...cfg.skills, packs: synced.packs } },
    packSourcesToUpdate: ['timothyjordan/reporig'],
    selfRepoUrl: selfRemote.url,
  });
  assert.match(
    fs.readFileSync(
      path.join(targetRepo, '.agents', 'skills', 'reporig-audit', 'SKILL.md'),
      'utf8',
    ),
    /Self Audit v3/,
  );
  assert.equal(
    fs
      .readFileSync(
        path.join(targetRepo, '.agents', 'skills', 'reporig-audit', '.reporig-sha'),
        'utf8',
      )
      .trim(),
    selfRemote.headSha,
  );

  // Standalone selfSkillDir without sibling reporig-audit succeeds cleanly
  const standaloneSelfParent = createTempDir(t, 'reporig-standalone-self-');
  writeFiles(standaloneSelfParent, {
    'reporig/SKILL.md': '---\nname: reporig\n---\n# Standalone\n',
  });
  const standaloneTarget = createTempDir(t, 'reporig-standalone-target-');
  const standaloneSync = await syncSkillPacks({
    cwd: standaloneTarget,
    config: buildConfigFromPreset('lightweight', {
      skills: { packs: [], spinePrecedence: null },
    }),
    selfSkillDir: path.join(standaloneSelfParent, 'reporig'),
  });
  assert.equal(standaloneSync.vendoredSelf, true);
  assert.equal(
    fs.existsSync(
      path.join(standaloneTarget, '.agents', 'skills', 'reporig', 'SKILL.md'),
    ),
    true,
  );
  assert.equal(
    fs.existsSync(
      path.join(standaloneTarget, '.agents', 'skills', 'reporig-audit'),
    ),
    false,
  );
});

test('TJ-2245: hasMetadataInternal and ensureMetadataInternal handle block, flow, empty, scalar, CRLF, BOM, and idempotency cases', () => {
  // hasMetadataInternal positive cases
  assert.equal(
    hasMetadataInternal('---\nname: demo\ndescription: hi\nmetadata:\n  internal: true\n---\n# Demo\n'),
    true,
  );
  assert.equal(
    hasMetadataInternal('---\nname: demo\nmetadata:\n  version: "4.0.0"\n  internal: "true"\n---\n'),
    true,
  );
  assert.equal(
    hasMetadataInternal("---\nname: demo\nmetadata:\n  internal: 'true'\n---\n"),
    true,
  );
  assert.equal(
    hasMetadataInternal('---\nname: demo\nmetadata:\n  internal: "1"\n---\n'),
    true,
  );
  assert.equal(
    hasMetadataInternal("---\nname: demo\nmetadata:\n  internal: '1'\n---\n"),
    true,
  );
  assert.equal(
    hasMetadataInternal('---\nname: demo\nmetadata: { internal: true }\n---\n'),
    true,
  );
  assert.equal(
    hasMetadataInternal('---\nname: demo\nmetadata: { version: "1.0.0", internal: "true" }\n---\n'),
    true,
  );

  // hasMetadataInternal negative cases
  assert.equal(hasMetadataInternal('---\nname: demo\ndescription: hi\n---\n# Body\n'), false);
  assert.equal(
    hasMetadataInternal('---\nname: demo\nmetadata:\n  internal: false\n---\n'),
    false,
  );
  assert.equal(
    hasMetadataInternal('---\nname: demo\ninternal: true\n---\n'),
    false,
  );
  assert.equal(
    hasMetadataInternal(
      '---\nname: demo\ndescription: |\n  metadata:\n    internal: true\n---\n# Body\n',
    ),
    false,
  );
  assert.equal(
    hasMetadataInternal(
      '---\nname: demo\ndescription: >-\n  Example with metadata:\n    internal: true\n---\n# Body\nmetadata:\n  internal: true\n',
    ),
    false,
  );
  assert.equal(hasMetadataInternal('# Plain markdown without frontmatter\n'), false);

  // ensureMetadataInternal: append metadata block when absent
  const simple = '---\nname: demo\ndescription: hi\n---\n# Body\n';
  const simpleOut = ensureMetadataInternal(simple);
  assert.equal(
    simpleOut,
    '---\nname: demo\ndescription: hi\nmetadata:\n  internal: true\n---\n# Body\n',
  );
  assert.equal(hasMetadataInternal(simpleOut), true);
  assert.equal(ensureMetadataInternal(simpleOut), simpleOut);

  // ensureMetadataInternal: merge into existing block metadata preserving version and indentation
  const withVersion =
    '---\nname: humanizer\ndescription: prose\nmetadata:\n  version: "4.0.0"\n---\n# Humanizer\n';
  const withVersionOut = ensureMetadataInternal(withVersion);
  assert.equal(
    withVersionOut,
    '---\nname: humanizer\ndescription: prose\nmetadata:\n  version: "4.0.0"\n  internal: true\n---\n# Humanizer\n',
  );
  assert.equal(ensureMetadataInternal(withVersionOut), withVersionOut);

  const fourSpace =
    '---\nname: custom-indent\nmetadata:\n    author: acme\nlicense: MIT\n---\n# Body\n';
  const fourSpaceOut = ensureMetadataInternal(fourSpace);
  assert.equal(
    fourSpaceOut,
    '---\nname: custom-indent\nmetadata:\n    author: acme\n    internal: true\nlicense: MIT\n---\n# Body\n',
  );

  // ensureMetadataInternal: replace internal: false in block metadata
  const falseBlock =
    '---\nname: demo\nmetadata:\n  version: "1.0.0"\n  internal: false\n---\n';
  assert.equal(
    ensureMetadataInternal(falseBlock),
    '---\nname: demo\nmetadata:\n  version: "1.0.0"\n  internal: true\n---\n',
  );

  // ensureMetadataInternal: merge into inline flow mappings
  assert.equal(
    ensureMetadataInternal('---\nname: demo\nmetadata: {}\n---\n'),
    '---\nname: demo\nmetadata: { internal: true }\n---\n',
  );
  assert.equal(
    ensureMetadataInternal('---\nname: demo\nmetadata: { version: "1.0.0" }\n---\n'),
    '---\nname: demo\nmetadata: { version: "1.0.0", internal: true }\n---\n',
  );
  assert.equal(
    ensureMetadataInternal('---\nname: demo\nmetadata: { version: "1.0.0", internal: false }\n---\n'),
    '---\nname: demo\nmetadata: { version: "1.0.0", internal: true }\n---\n',
  );

  // ensureMetadataInternal: expand empty / null / tilde metadata
  assert.equal(
    ensureMetadataInternal('---\nname: demo\nmetadata:\nlicense: MIT\n---\n'),
    '---\nname: demo\nmetadata:\n  internal: true\nlicense: MIT\n---\n',
  );
  assert.equal(
    ensureMetadataInternal('---\nname: demo\nmetadata: null\n---\n'),
    '---\nname: demo\nmetadata:\n  internal: true\n---\n',
  );
  assert.equal(
    ensureMetadataInternal('---\nname: demo\nmetadata: ~\n---\n'),
    '---\nname: demo\nmetadata:\n  internal: true\n---\n',
  );

  // ensureMetadataInternal: ignore indented metadata: inside description block scalar
  const scalarWithMeta =
    '---\nname: demo\ndescription: >-\n  Do not touch\n  metadata:\n    version: "1"\n---\n# Body\n';
  const scalarOut = ensureMetadataInternal(scalarWithMeta);
  assert.equal(
    scalarOut,
    '---\nname: demo\ndescription: >-\n  Do not touch\n  metadata:\n    version: "1"\nmetadata:\n  internal: true\n---\n# Body\n',
  );
  assert.equal(hasMetadataInternal(scalarOut), true);

  // ensureMetadataInternal: preserve BOM and CRLF
  const bomCrlf = '\uFEFF---\r\nname: demo\r\ndescription: hi\r\n---\r\n# Body\r\n';
  assert.equal(
    ensureMetadataInternal(bomCrlf),
    '\uFEFF---\r\nname: demo\r\ndescription: hi\r\nmetadata:\r\n  internal: true\r\n---\r\n# Body\r\n',
  );

  // ensureMetadataInternal: frontmatter-less markdown unchanged
  const plain = '# No Frontmatter\nHello\n';
  assert.equal(ensureMetadataInternal(plain), plain);
});

test('TJ-2245: syncSkillPacks, updateInstalledPacks, listUnmarkedManagedSkills, and markManagedSkillsInternal stamp only reporig-managed vendored skills safely', async (t) => {
  const packRepo = createGitFixtureRepo(t, 'pack-internal', {
    'skills/alpha/SKILL.md':
      '---\nname: alpha\ndescription: Alpha skill\nmetadata:\n  version: "2.0.0"\n---\n# Alpha\n',
  });
  const rootPackRepo = createGitFixtureRepo(t, 'root-internal', {
    'SKILL.md': '---\nname: root-internal\ndescription: Root skill\n---\n# Root\n',
  });
  const selfSourceParent = createTempDir(t, 'reporig-self-internal-src-');
  const originalReporigMd = '---\nname: reporig\ndescription: Self skill\n---\n# Reporig\n';
  const originalAuditMd =
    '---\nname: reporig-audit\ndescription: Audit skill\n---\n# Reporig Audit\n';
  writeFiles(selfSourceParent, {
    'reporig/SKILL.md': originalReporigMd,
    'reporig-audit/SKILL.md': originalAuditMd,
  });

  const targetRepo = createTempDir(t, 'reporig-internal-target-');
  const customMd = '---\nname: custom-local\ndescription: Custom\n---\n# Custom\n';
  writeFiles(targetRepo, {
    '.agents/skills/custom-local/SKILL.md': customMd,
  });

  const cfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'acme/pack-internal',
            url: packRepo.url,
            kind: 'craft',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
          {
            source: 'acme/root-internal',
            url: rootPackRepo.url,
            kind: 'craft',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
        ],
        spinePrecedence: null,
      },
    }),
  ).value;

  const synced = await syncSkillPacks({
    cwd: targetRepo,
    config: cfg,
    selfSkillDir: path.join(selfSourceParent, 'reporig'),
  });

  // Every managed vendored skill is stamped with metadata.internal: true
  for (const dirName of ['alpha', 'root-internal', 'reporig', 'reporig-audit']) {
    const md = fs.readFileSync(
      path.join(targetRepo, '.agents', 'skills', dirName, 'SKILL.md'),
      'utf8',
    );
    assert.equal(
      hasMetadataInternal(md),
      true,
      `Expected ${dirName}/SKILL.md to carry metadata.internal: true`,
    );
  }
  assert.match(
    fs.readFileSync(path.join(targetRepo, '.agents', 'skills', 'alpha', 'SKILL.md'), 'utf8'),
    /version: "2\.0\.0"/,
  );

  // Source selfSkillDir files and unmanaged custom skill stay untouched
  assert.equal(
    fs.readFileSync(path.join(selfSourceParent, 'reporig', 'SKILL.md'), 'utf8'),
    originalReporigMd,
  );
  assert.equal(
    fs.readFileSync(path.join(selfSourceParent, 'reporig-audit', 'SKILL.md'), 'utf8'),
    originalAuditMd,
  );
  assert.equal(
    fs.readFileSync(path.join(targetRepo, '.agents', 'skills', 'custom-local', 'SKILL.md'), 'utf8'),
    customMd,
  );

  // Remote self-update and pack update keep metadata.internal: true
  const selfRemote = createGitFixtureRepo(t, 'reporig-self-remote-internal', {
    'skills/reporig/SKILL.md': '---\nname: reporig\ndescription: Remote v2\n---\n# v2\n',
    'skills/reporig-audit/SKILL.md':
      '---\nname: reporig-audit\ndescription: Audit v2\n---\n# Audit v2\n',
  });
  const updatedConfig = { ...cfg, skills: { ...cfg.skills, packs: synced.packs } };
  await updateInstalledPacks({
    cwd: targetRepo,
    config: updatedConfig,
    packSourcesToUpdate: ['acme/pack-internal', 'timothyjordan/reporig'],
    selfRepoUrl: selfRemote.url,
  });
  for (const dirName of ['alpha', 'reporig', 'reporig-audit']) {
    const md = fs.readFileSync(
      path.join(targetRepo, '.agents', 'skills', dirName, 'SKILL.md'),
      'utf8',
    );
    assert.equal(hasMetadataInternal(md), true, `Expected ${dirName} stamped after update`);
  }

  // listUnmarkedManagedSkills & markManagedSkillsInternal on unmarked legacy files + symlink escape guard
  const outsideDir = createTempDir(t, 'reporig-outside-skill-');
  const outsideMd = '---\nname: escaped\ndescription: Outside\n---\n# Outside\n';
  writeFiles(outsideDir, { 'SKILL.md': outsideMd });

  const legacyRepo = createTempDir(t, 'reporig-legacy-unmarked-');
  const legacyAlpha = '---\nname: alpha\ndescription: Legacy\n---\n# Alpha\n';
  const legacySelf = '---\nname: reporig\ndescription: Legacy self\n---\n# Self\n';
  writeFiles(legacyRepo, {
    '.agents/skills/alpha/SKILL.md': legacyAlpha,
    '.agents/skills/reporig/SKILL.md': legacySelf,
    '.agents/skills/custom-local/SKILL.md': customMd,
  });
  fs.symlinkSync(outsideDir, path.join(legacyRepo, '.agents', 'skills', 'escaped'), 'dir');

  const legacyCfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'acme/legacy-pack',
            url: packRepo.url,
            kind: 'craft',
            installedDirs: ['alpha', 'escaped', 'missing-dir'],
            commitSha: packRepo.headSha,
            installedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        spinePrecedence: null,
      },
    }),
  ).value;

  assert.deepEqual(listUnmarkedManagedSkills(legacyRepo, legacyCfg), ['alpha', 'reporig']);

  const dryResult = markManagedSkillsInternal({
    cwd: legacyRepo,
    config: legacyCfg,
    dryRun: true,
  });
  assert.deepEqual(dryResult.markedDirs, ['alpha', 'reporig']);
  assert.equal(dryResult.snapshots.size, 0);
  assert.equal(
    fs.readFileSync(path.join(legacyRepo, '.agents', 'skills', 'alpha', 'SKILL.md'), 'utf8'),
    legacyAlpha,
  );

  const realResult = markManagedSkillsInternal({
    cwd: legacyRepo,
    config: legacyCfg,
    dryRun: false,
  });
  assert.deepEqual(realResult.markedDirs, ['alpha', 'reporig']);
  assert.equal(realResult.snapshots.size, 2);
  assert.equal(
    realResult.snapshots.get(path.join(legacyRepo, '.agents', 'skills', 'alpha', 'SKILL.md')),
    legacyAlpha,
  );
  assert.deepEqual(listUnmarkedManagedSkills(legacyRepo, legacyCfg), []);
  // Unmanaged custom skill and symlink-escaped skill must remain untouched
  assert.equal(
    fs.readFileSync(path.join(legacyRepo, '.agents', 'skills', 'custom-local', 'SKILL.md'), 'utf8'),
    customMd,
  );
  assert.equal(fs.readFileSync(path.join(outsideDir, 'SKILL.md'), 'utf8'), outsideMd);
});

test('TJ-2245 review fixes: flow-mapping quotes/empty/multiline, quoted inline comments, and mid-loop rollback', (t) => {
  // 1. Quoted sibling value containing ", internal: true" must not be corrupted or misread
  const quotedSibling =
    '---\nname: demo\ndescription: hi\nmetadata: { note: "foo, internal: true", version: "1.0.0" }\n---\n# Body\n';
  assert.equal(hasMetadataInternal(quotedSibling), false);
  const quotedSiblingOut = ensureMetadataInternal(quotedSibling);
  assert.equal(
    quotedSiblingOut,
    '---\nname: demo\ndescription: hi\nmetadata: { note: "foo, internal: true", version: "1.0.0", internal: true }\n---\n# Body\n',
  );
  assert.equal(hasMetadataInternal(quotedSiblingOut), true);
  assert.equal(ensureMetadataInternal(quotedSiblingOut), quotedSiblingOut);

  // 2. Quoted internal value containing a comma must be replaced cleanly without leaving fragments
  const quotedComma =
    '---\nname: demo\nmetadata: { internal: "a, b", version: "1.0.0" }\n---\n';
  assert.equal(hasMetadataInternal(quotedComma), false);
  const quotedCommaOut = ensureMetadataInternal(quotedComma);
  assert.equal(
    quotedCommaOut,
    '---\nname: demo\nmetadata: { internal: true, version: "1.0.0" }\n---\n',
  );
  assert.equal(hasMetadataInternal(quotedCommaOut), true);

  // 3. Empty flow value `internal:` (YAML null) must become `internal: true`
  const emptyFlowVal =
    '---\nname: demo\nmetadata: { version: "1.0.0", internal: }\n---\n';
  assert.equal(hasMetadataInternal(emptyFlowVal), false);
  const emptyFlowValOut = ensureMetadataInternal(emptyFlowVal);
  assert.equal(
    emptyFlowValOut,
    '---\nname: demo\nmetadata: { version: "1.0.0", internal: true }\n---\n',
  );
  assert.equal(hasMetadataInternal(emptyFlowValOut), true);

  // 4. Multiline flow mapping on metadata: and next-line flow mapping under metadata:
  const multilineFlow =
    '---\nname: demo\nmetadata: {\n  version: "1.0.0"\n}\n---\n# Body\n';
  assert.equal(hasMetadataInternal(multilineFlow), false);
  const multilineFlowOut = ensureMetadataInternal(multilineFlow);
  assert.equal(hasMetadataInternal(multilineFlowOut), true);
  assert.match(multilineFlowOut, /version: "1\.0\.0"/);
  assert.match(multilineFlowOut, /internal: true/);
  assert.equal(ensureMetadataInternal(multilineFlowOut), multilineFlowOut);

  const nextLineFlow =
    '---\nname: demo\nmetadata:\n  { version: "1.0.0" }\n---\n# Body\n';
  assert.equal(hasMetadataInternal(nextLineFlow), false);
  const nextLineFlowOut = ensureMetadataInternal(nextLineFlow);
  assert.equal(hasMetadataInternal(nextLineFlowOut), true);
  assert.match(nextLineFlowOut, /version: "1\.0\.0"/);
  assert.match(nextLineFlowOut, /internal: true/);
  assert.equal(ensureMetadataInternal(nextLineFlowOut), nextLineFlowOut);

  // 5. Quoted truthy internal value followed by trailing # comment must be recognized without rewriting
  const quotedCommentDouble =
    '---\nname: demo\nmetadata:\n  internal: "true" # keep internal\n---\n';
  assert.equal(hasMetadataInternal(quotedCommentDouble), true);
  assert.equal(ensureMetadataInternal(quotedCommentDouble), quotedCommentDouble);

  const quotedCommentSingle =
    "---\nname: demo\nmetadata:\n  internal: '1' # hidden\n---\n";
  assert.equal(hasMetadataInternal(quotedCommentSingle), true);
  assert.equal(ensureMetadataInternal(quotedCommentSingle), quotedCommentSingle);

  // 6. Mid-loop write failure in markManagedSkillsInternal rolls back earlier stamped files
  const tmpRepo = createTempDir(t, 'reporig-midloop-rollback-');
  const alphaOrig = '---\nname: alpha\ndescription: Alpha\n---\n# Alpha\n';
  const betaOrig = '---\nname: beta\ndescription: Beta\n---\n# Beta\n';
  writeFiles(tmpRepo, {
    '.agents/skills/alpha/SKILL.md': alphaOrig,
    '.agents/skills/beta/SKILL.md': betaOrig,
  });
  const betaMdPath = path.join(tmpRepo, '.agents', 'skills', 'beta', 'SKILL.md');
  fs.chmodSync(betaMdPath, 0o444);
  t.after(() => {
    try {
      fs.chmodSync(betaMdPath, 0o644);
    } catch {
      // ignore cleanup chmod error
    }
  });

  const cfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'acme/two-skills',
            url: 'https://github.com/acme/two-skills.git',
            kind: 'craft',
            installedDirs: ['alpha', 'beta'],
            commitSha: '1111111111111111111111111111111111111111',
            installedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        spinePrecedence: null,
      },
    }),
  ).value;

  assert.throws(() => {
    markManagedSkillsInternal({ cwd: tmpRepo, config: cfg, dryRun: false });
  });
  assert.equal(
    fs.readFileSync(path.join(tmpRepo, '.agents', 'skills', 'alpha', 'SKILL.md'), 'utf8'),
    alphaOrig,
    'Expected alpha/SKILL.md rolled back when writing beta/SKILL.md failed',
  );

  // 7. Copy-mirror refresh under EPERM symlink fallback + rollback via restoreStampedSkillSnapshots
  const mirrorRepo = createTempDir(t, 'reporig-mirror-rollback-');
  const humanizerOrig =
    '---\nname: humanizer\ndescription: Prose\nmetadata:\n  version: "4.0.0"\n---\n# Humanizer\n';
  const unmanagedClaudeOrig = '---\nname: custom\ndescription: Custom\n---\n# Custom\n';
  writeFiles(mirrorRepo, {
    '.agents/skills/humanizer/SKILL.md': humanizerOrig,
    '.claude/skills/.reporig-mirror': 'reporig-managed-mirror\n',
    '.claude/skills/humanizer/.reporig-mirror': 'reporig-managed-mirror\n',
    '.claude/skills/humanizer/SKILL.md': humanizerOrig,
    '.claude/skills/custom/SKILL.md': unmanagedClaudeOrig,
  });
  const mirrorCfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'blader/humanizer',
            url: 'https://github.com/blader/humanizer.git',
            kind: 'craft',
            installedDirs: ['humanizer'],
            commitSha: '1111111111111111111111111111111111111111',
            installedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        spinePrecedence: null,
      },
    }),
  ).value;

  const stampRes = markManagedSkillsInternal({
    cwd: mirrorRepo,
    config: mirrorCfg,
    dryRun: false,
  });
  assert.deepEqual(stampRes.markedDirs, ['humanizer']);
  syncClaudeSkillsBridge({
    cwd: mirrorRepo,
    managedDirs: ['humanizer'],
    symlinkImpl: () => {
      const err = new Error('operation not permitted');
      err.code = 'EPERM';
      throw err;
    },
  });
  assert.match(
    fs.readFileSync(path.join(mirrorRepo, '.claude', 'skills', 'humanizer', 'SKILL.md'), 'utf8'),
    /internal: true/,
    'Expected EPERM copy mirror to receive stamped SKILL.md',
  );

  restoreStampedSkillSnapshots(mirrorRepo, stampRes.snapshots);
  assert.equal(
    fs.readFileSync(path.join(mirrorRepo, '.agents', 'skills', 'humanizer', 'SKILL.md'), 'utf8'),
    humanizerOrig,
    'Expected .agents/skills/humanizer/SKILL.md restored byte-for-byte',
  );
  assert.equal(
    fs.readFileSync(path.join(mirrorRepo, '.claude', 'skills', 'humanizer', 'SKILL.md'), 'utf8'),
    humanizerOrig,
    'Expected copied .claude/skills/humanizer/SKILL.md mirror restored byte-for-byte',
  );
  assert.equal(
    fs.readFileSync(path.join(mirrorRepo, '.claude', 'skills', 'custom', 'SKILL.md'), 'utf8'),
    unmanagedClaudeOrig,
    'Expected unmanaged .claude/skills/custom/SKILL.md left untouched',
  );
});

test('TJ-2277: syncSkillPacks and updateInstalledPacks extract upstream licenses/NOTICEs, maintain THIRD_PARTY_NOTICES.md, and support per-skill mode', async (t) => {
  const mitFixture = createGitFixtureRepo(t, 'pack-alpha', {
    LICENSE: [
      'MIT License',
      '',
      'Copyright (c) 2026 Alpha Authors',
      '',
      'Permission is hereby granted, free of charge, to any person obtaining a copy',
      'of this software and associated documentation files (the "Software"), to deal',
      'in the Software without restriction, including without limitation the rights.',
    ].join('\n'),
    'skills/alpha/SKILL.md': '---\nname: alpha\ndescription: Alpha skill.\n---\n# Alpha\n',
  });
  const mitSha1 = mitFixture.headSha;

  const apacheFixture = createGitFixtureRepo(t, 'pack-beta', {
    LICENSE: [
      'Apache License',
      'Version 2.0, January 2004',
      'http://www.apache.org/licenses/',
      '',
      'Copyright 2026 Beta Corp',
    ].join('\n'),
    'NOTICE.md': [
      '# Third-Party Notices',
      '',
      '## Platform Design Skills',
      '',
      'Derived from platform-design-skills for `skills/beta/reference/ios.md`.',
      '',
      '## Browser Extension Fonts',
      '',
      'Bundled under `extension/fonts/` only.',
    ].join('\n'),
    'skills/beta/SKILL.md': '---\nname: beta\ndescription: Beta skill.\n---\n# Beta\n',
    'skills/beta/reference/ios.md': '# iOS guidelines\n',
    'extension/fonts/sample.ttf': 'font-bytes',
  });

  const readmeFixture = createGitFixtureRepo(t, 'pack-gamma', {
    'README.md': '# Gamma Pack\n\n## License\n\nMIT\n',
    'skills/gamma/SKILL.md': '---\nname: gamma\ndescription: Gamma skill.\n---\n# Gamma\n',
  });

  const targetRepo = createTempDir(t, 'reporig-lic-target-');
  const fileModeConfig = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        thirdPartyNotices: 'file',
        packs: [
          { source: 'acme/alpha', url: mitFixture.url, kind: 'craft', installedDirs: [], commitSha: null, installedAt: null },
          { source: 'acme/beta', url: apacheFixture.url, kind: 'craft', installedDirs: [], commitSha: null, installedAt: null },
          { source: 'acme/gamma', url: readmeFixture.url, kind: 'craft', installedDirs: [], commitSha: null, installedAt: null },
        ],
        spinePrecedence: null,
      },
    }),
  ).value;

  const selfSkillDir = path.join(REPO_ROOT, 'skills', 'reporig');
  const syncRes = await syncSkillPacks({
    cwd: targetRepo,
    config: fileModeConfig,
    selfSkillDir,
  });

  assert.equal(syncRes.selfLicense?.spdx, 'Apache-2.0');
  assert.equal(syncRes.selfLicense?.licenseFile, 'LICENSE');
  assert.equal(syncRes.thirdPartyNotices?.written, true);

  const alphaPack = syncRes.packs.find((p) => p.source === 'acme/alpha');
  const betaPack = syncRes.packs.find((p) => p.source === 'acme/beta');
  const gammaPack = syncRes.packs.find((p) => p.source === 'acme/gamma');
  assert.equal(alphaPack.license?.spdx, 'MIT');
  assert.equal(alphaPack.license?.licenseFile, 'LICENSE');
  assert.equal(alphaPack.license?.copyright, 'Copyright (c) 2026 Alpha Authors');
  assert.equal(betaPack.license?.spdx, 'Apache-2.0');
  assert.equal(betaPack.license?.noticeFile, 'NOTICE.md');
  assert.equal(gammaPack.license?.spdx, 'MIT');
  assert.equal(gammaPack.license?.licenseFile, null);

  const noticesPath = path.join(targetRepo, '.agents', 'THIRD_PARTY_NOTICES.md');
  assert.equal(fs.existsSync(noticesPath), true);
  const noticesText = fs.readFileSync(noticesPath, 'utf8');
  assert.ok(noticesText.includes('metadata.internal: true'));
  assert.ok(noticesText.includes(`| \`acme/alpha\` | \`${mitSha1.slice(0, 7)}\` | \`alpha\` | MIT |`));
  assert.ok(noticesText.includes('| `acme/gamma` |'));
  assert.ok(noticesText.includes('MIT (README only)'));
  assert.ok(noticesText.includes('timothyjordan/reporig'));
  assert.ok(noticesText.includes('Platform Design Skills'));
  assert.equal(noticesText.includes('Browser Extension Fonts'), false);

  // Partial update refreshes alpha SHA while preserving beta NOTICE text
  writeFiles(mitFixture.repoDir, {
    'skills/alpha/SKILL.md': '---\nname: alpha\ndescription: Alpha skill v2.\n---\n# Alpha v2\n',
  });
  gitRun(mitFixture.repoDir, ['add', '-A']);
  gitRun(mitFixture.repoDir, ['commit', '-m', 'update alpha']);
  const mitSha2 = gitRun(mitFixture.repoDir, ['rev-parse', 'HEAD']);

  const updatedCfg = validateConfig({
    ...fileModeConfig,
    skills: { ...fileModeConfig.skills, packs: syncRes.packs, selfLicense: syncRes.selfLicense },
  }).value;
  const updRes = await updateInstalledPacks({
    cwd: targetRepo,
    config: updatedCfg,
    packSourcesToUpdate: ['acme/alpha'],
    selfRepoUrl: null,
  });
  assert.deepEqual(updRes.updatedSources, ['acme/alpha']);
  const noticesAfterPartial = fs.readFileSync(noticesPath, 'utf8');
  assert.ok(noticesAfterPartial.includes(`| \`acme/alpha\` | \`${mitSha2.slice(0, 7)}\``));
  assert.ok(noticesAfterPartial.includes('Platform Design Skills'), 'Expected untouched beta NOTICE preserved');

  // Pruning gamma removes it from THIRD_PARTY_NOTICES.md automatically
  const prunedCfg = validateConfig({
    ...updatedCfg,
    skills: {
      ...updatedCfg.skills,
      packs: updRes.packs.filter((p) => p.source !== 'acme/gamma'),
    },
  }).value;
  await syncSkillPacks({
    cwd: targetRepo,
    config: prunedCfg,
    previousPacks: updRes.packs,
    selfSkillDir,
  });
  const noticesAfterPrune = fs.readFileSync(noticesPath, 'utf8');
  assert.equal(noticesAfterPrune.includes('acme/gamma'), false);

  // Switching to per-skill copies LICENSE/NOTICE into skill dirs and removes managed THIRD_PARTY_NOTICES.md
  const perSkillCfg = validateConfig({
    ...prunedCfg,
    skills: { ...prunedCfg.skills, thirdPartyNotices: 'per-skill' },
  }).value;
  await syncSkillPacks({
    cwd: targetRepo,
    config: perSkillCfg,
    previousPacks: prunedCfg.skills.packs,
    selfSkillDir,
  });
  assert.equal(fs.existsSync(noticesPath), false);
  assert.equal(fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'alpha', 'LICENSE')), true);
  assert.equal(fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'beta', 'LICENSE')), true);
  assert.equal(fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'beta', 'NOTICE.md')), true);
  assert.equal(fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'reporig', 'LICENSE')), true);
});

test('TJ-2277 review fixes: vendored selfSkillDir preserves selfLicense/notices and unmanaged THIRD_PARTY_NOTICES.md is never overwritten', async (t) => {
  const targetRepo = createTempDir(t, 'reporig-self-vendored-notices-');
  const mitFixture = createGitFixtureRepo(t, 'mit-only', {
    LICENSE:
      'MIT License\n\nCopyright (c) 2026 Alpha Org\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\n',
    'skills/alpha/SKILL.md':
      '---\nname: alpha\ndescription: Alpha skill.\n---\n# Alpha\n',
  });

  const pkgSelfSkillDir = path.join(REPO_ROOT, 'skills', 'reporig');
  const initialCfg = buildConfigFromPreset('lightweight', {
    skills: {
      thirdPartyNotices: 'file',
      packs: [
        {
          source: 'acme/alpha',
          url: mitFixture.url,
          kind: 'craft',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  });

  // First sync from package root records Apache-2.0 LICENSE and copyright for timothyjordan/reporig
  const firstSync = await syncSkillPacks({
    cwd: targetRepo,
    config: initialCfg,
    selfSkillDir: pkgSelfSkillDir,
  });
  assert.equal(firstSync.selfLicense?.spdx, 'Apache-2.0');
  assert.equal(firstSync.selfLicense?.licenseFile, 'LICENSE');
  assert.ok(firstSync.selfLicense?.copyright?.includes('Timothy Jordan'));

  const noticesPath = path.join(targetRepo, '.agents', 'THIRD_PARTY_NOTICES.md');
  const firstNotices = fs.readFileSync(noticesPath, 'utf8');
  assert.ok(firstNotices.includes('| `timothyjordan/reporig` |'));
  assert.equal(firstNotices.includes('Apache-2.0 (README only)'), false);

  // Re-run syncSkillPacks with selfSkillDir pointing to the vendored copy inside .agents/skills/reporig
  const vendoredSelfSkillDir = path.join(targetRepo, '.agents', 'skills', 'reporig');
  const persistedCfg = validateConfig({
    ...initialCfg,
    skills: {
      ...initialCfg.skills,
      packs: firstSync.packs,
      selfLicense: firstSync.selfLicense,
    },
  }).value;

  const secondSync = await syncSkillPacks({
    cwd: targetRepo,
    config: persistedCfg,
    previousPacks: firstSync.packs,
    selfSkillDir: vendoredSelfSkillDir,
  });
  assert.equal(secondSync.selfLicense?.spdx, 'Apache-2.0');
  assert.equal(secondSync.selfLicense?.licenseFile, 'LICENSE');
  assert.equal(secondSync.selfLicense?.copyright, firstSync.selfLicense?.copyright);
  const secondNotices = fs.readFileSync(noticesPath, 'utf8');
  assert.equal(secondNotices.includes('Apache-2.0 (README only)'), false);
  assert.ok(secondNotices.includes('Version 2.0, January 2004'));

  // Switching to per-skill from the vendored copy uses cached self license text to write LICENSE files cleanly
  const perSkillCfg = validateConfig({
    ...persistedCfg,
    skills: { ...persistedCfg.skills, thirdPartyNotices: 'per-skill' },
  }).value;
  await syncSkillPacks({
    cwd: targetRepo,
    config: perSkillCfg,
    previousPacks: secondSync.packs,
    selfSkillDir: vendoredSelfSkillDir,
  });
  assert.equal(fs.existsSync(noticesPath), false);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'reporig', 'LICENSE')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'reporig-audit', 'LICENSE')),
    true,
  );

  // Hand-written unmanaged .agents/THIRD_PARTY_NOTICES.md must never be overwritten in file mode
  const customContent = '# Hand-Written Third Party Notices\n\nMaintained by legal.\n';
  fs.writeFileSync(noticesPath, customContent, 'utf8');
  const unmanagedRes = syncThirdPartyNotices({
    cwd: targetRepo,
    config: persistedCfg,
    packs: secondSync.packs,
    selfSkillDir: vendoredSelfSkillDir,
  });
  assert.equal(unmanagedRes.written, false);
  assert.equal(unmanagedRes.skippedUnmanaged, true);
  assert.match(unmanagedRes.warning ?? '', /managed marker/i);
  assert.equal(fs.readFileSync(noticesPath, 'utf8'), customContent);

  // Removing upstream LICENSE on a refreshed pack must clear stale cached license text in THIRD_PARTY_NOTICES.md
  fs.rmSync(noticesPath, { force: true });
  const freshFileSync = await syncSkillPacks({
    cwd: targetRepo,
    config: persistedCfg,
    previousPacks: secondSync.packs,
    selfSkillDir: pkgSelfSkillDir,
  });
  assert.ok(fs.readFileSync(noticesPath, 'utf8').includes('Copyright (c) 2026 Alpha Org'));

  fs.rmSync(path.join(mitFixture.repoDir, 'LICENSE'), { force: true });
  gitRun(mitFixture.repoDir, ['add', '-A']);
  gitRun(mitFixture.repoDir, ['commit', '-m', 'remove upstream LICENSE']);
  const removedLicenseCfg = validateConfig({
    ...persistedCfg,
    skills: {
      ...persistedCfg.skills,
      packs: freshFileSync.packs,
      selfLicense: freshFileSync.selfLicense,
    },
  }).value;
  const afterRemoval = await updateInstalledPacks({
    cwd: targetRepo,
    config: removedLicenseCfg,
    packSourcesToUpdate: ['acme/alpha'],
    selfRepoUrl: null,
  });
  const updatedAlpha = afterRemoval.packs.find((p) => p.source === 'acme/alpha');
  assert.equal(updatedAlpha.license?.spdx, 'unknown');
  assert.equal(updatedAlpha.license?.licenseFile, null);
  const noticesAfterRemoval = fs.readFileSync(noticesPath, 'utf8');
  assert.equal(
    noticesAfterRemoval.includes('Copyright (c) 2026 Alpha Org'),
    false,
    'Expected stale cached license text to be cleared when upstream removed LICENSE',
  );

  // Offline updateInstalledPacks with a user-level selfSkillDir (no LICENSE in dir or grandparent) preserves persisted selfLicense
  const userInstallRoot = createTempDir(t, 'reporig-user-install-');
  const userSelfSkillDir = path.join(userInstallRoot, 'skills', 'reporig');
  writeFiles(userSelfSkillDir, {
    'SKILL.md': '---\nname: reporig\ndescription: User-level reporig.\n---\n# reporig\n',
  });
  const offlineSelfUpdate = await updateInstalledPacks({
    cwd: targetRepo,
    config: removedLicenseCfg,
    packSourcesToUpdate: ['timothyjordan/reporig'],
    selfRepoUrl: null,
    selfSkillDir: userSelfSkillDir,
  });
  assert.equal(offlineSelfUpdate.selfUpdated, true);
  assert.equal(offlineSelfUpdate.selfLicense?.spdx, 'Apache-2.0');
  assert.equal(offlineSelfUpdate.selfLicense?.licenseFile, 'LICENSE');
  assert.equal(offlineSelfUpdate.selfLicense?.copyright, firstSync.selfLicense?.copyright);
  const noticesAfterOfflineSelf = fs.readFileSync(noticesPath, 'utf8');
  assert.equal(noticesAfterOfflineSelf.includes('Apache-2.0 (README only)'), false);

  // Fresh first-run sync from a standalone skills-CLI install copy (no repo checkout or parent LICENSE, no prior selfLicense)
  const skillsCliRoot = createTempDir(t, 'reporig-skills-cli-only-');
  const standaloneReporigDir = path.join(skillsCliRoot, 'reporig');
  const standaloneAuditDir = path.join(skillsCliRoot, 'reporig-audit');
  fs.cpSync(path.join(REPO_ROOT, 'skills', 'reporig'), standaloneReporigDir, {
    recursive: true,
  });
  fs.cpSync(path.join(REPO_ROOT, 'skills', 'reporig-audit'), standaloneAuditDir, {
    recursive: true,
  });

  const freshFileTarget = createTempDir(t, 'reporig-fresh-cli-file-');
  const freshFileCfg = buildConfigFromPreset('lightweight', {
    skills: { thirdPartyNotices: 'file', packs: [], spinePrecedence: null },
  });
  const freshFileRes = await syncSkillPacks({
    cwd: freshFileTarget,
    config: freshFileCfg,
    selfSkillDir: standaloneReporigDir,
  });
  assert.equal(freshFileRes.selfLicense?.spdx, 'Apache-2.0');
  assert.equal(freshFileRes.selfLicense?.licenseFile, 'LICENSE');
  assert.ok(freshFileRes.selfLicense?.copyright?.includes('Timothy Jordan'));
  const freshNotices = fs.readFileSync(
    path.join(freshFileTarget, '.agents', 'THIRD_PARTY_NOTICES.md'),
    'utf8',
  );
  assert.ok(freshNotices.includes('| `timothyjordan/reporig` |'));
  assert.equal(freshNotices.includes('Apache-2.0 (README only)'), false);
  assert.ok(freshNotices.includes('Version 2.0, January 2004'));

  const freshPerSkillTarget = createTempDir(t, 'reporig-fresh-cli-perskill-');
  const freshPerSkillCfg = buildConfigFromPreset('lightweight', {
    skills: { thirdPartyNotices: 'per-skill', packs: [], spinePrecedence: null },
  });
  const freshPerSkillRes = await syncSkillPacks({
    cwd: freshPerSkillTarget,
    config: freshPerSkillCfg,
    selfSkillDir: standaloneReporigDir,
  });
  assert.equal(freshPerSkillRes.selfLicense?.licenseFile, 'LICENSE');
  assert.equal(
    fs.existsSync(path.join(freshPerSkillTarget, '.agents', 'skills', 'reporig', 'LICENSE')),
    true,
  );
  assert.equal(
    fs.existsSync(
      path.join(freshPerSkillTarget, '.agents', 'skills', 'reporig-audit', 'LICENSE'),
    ),
    true,
  );

  // Mixed-license multi-skill pack preserves both texts in file mode and writes each skill's own LICENSE in per-skill mode
  const mixedPackFixture = createGitFixtureRepo(t, 'mixed-multi-skill', {
    'plugins/a/LICENSE':
      'MIT License\n\nCopyright (c) 2026 Skill X Author\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\n',
    'plugins/a/skills/skill-x/SKILL.md':
      '---\nname: skill-x\ndescription: Skill X.\n---\n# Skill X\n',
    'plugins/b/LICENSE':
      'Apache License\nVersion 2.0, January 2004\nhttp://www.apache.org/licenses/\n\nCopyright 2026 Skill Y Author\n',
    'plugins/b/skills/skill-y/SKILL.md':
      '---\nname: skill-y\ndescription: Skill Y.\n---\n# Skill Y\n',
  });
  const mixedTarget = createTempDir(t, 'reporig-mixed-pack-target-');
  const mixedFileCfg = buildConfigFromPreset('lightweight', {
    skills: {
      thirdPartyNotices: 'file',
      packs: [
        {
          source: 'acme/mixed-pack',
          url: mixedPackFixture.url,
          kind: 'craft',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  });
  const mixedFileRes = await syncSkillPacks({
    cwd: mixedTarget,
    config: mixedFileCfg,
    selfSkillDir: standaloneReporigDir,
  });
  const mixedNotices = fs.readFileSync(
    path.join(mixedTarget, '.agents', 'THIRD_PARTY_NOTICES.md'),
    'utf8',
  );
  assert.ok(mixedNotices.includes('Skill X Author'));
  assert.ok(mixedNotices.includes('Skill Y Author'));

  const mixedPerSkillCfg = buildConfigFromPreset('lightweight', {
    skills: {
      thirdPartyNotices: 'per-skill',
      packs: mixedFileRes.packs,
      spinePrecedence: null,
    },
  });
  await syncSkillPacks({
    cwd: mixedTarget,
    config: mixedPerSkillCfg,
    previousPacks: mixedFileRes.packs,
    selfSkillDir: standaloneReporigDir,
  });
  const skillXLic = fs.readFileSync(
    path.join(mixedTarget, '.agents', 'skills', 'skill-x', 'LICENSE'),
    'utf8',
  );
  const skillYLic = fs.readFileSync(
    path.join(mixedTarget, '.agents', 'skills', 'skill-y', 'LICENSE'),
    'utf8',
  );
  assert.ok(skillXLic.includes('Skill X Author'));
  assert.equal(skillXLic.includes('Skill Y Author'), false);
  assert.ok(skillYLic.includes('Skill Y Author'));
  assert.equal(skillYLic.includes('Skill X Author'), false);

  // Partial-license pack (skills/only-x/LICENSE, skills/only-y uncovered, no root LICENSE) must NOT write LICENSE into only-y
  const partialPackFixture = createGitFixtureRepo(t, 'partial-license-pack', {
    'skills/only-x/LICENSE':
      'MIT License\n\nCopyright (c) 2026 Only X Author\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\n',
    'skills/only-x/SKILL.md':
      '---\nname: only-x\ndescription: Covered skill.\n---\n# Only X\n',
    'skills/only-y/SKILL.md':
      '---\nname: only-y\ndescription: Uncovered skill.\n---\n# Only Y\n',
  });
  const partialTarget = createTempDir(t, 'reporig-partial-lic-target-');
  const partialPerSkillCfg = buildConfigFromPreset('lightweight', {
    skills: {
      thirdPartyNotices: 'per-skill',
      packs: [
        {
          source: 'acme/partial-pack',
          url: partialPackFixture.url,
          kind: 'craft',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  });
  const partialRes = await syncSkillPacks({
    cwd: partialTarget,
    config: partialPerSkillCfg,
    selfSkillDir: standaloneReporigDir,
  });
  assert.equal(partialRes.packs[0].license?.spdx, 'MIT');
  assert.deepEqual(partialRes.packs[0].license?.uncoveredSkills, ['skills/only-y']);
  assert.equal(
    fs.existsSync(path.join(partialTarget, '.agents', 'skills', 'only-x', 'LICENSE')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(partialTarget, '.agents', 'skills', 'only-y', 'LICENSE')),
    false,
  );

  // Symlink escape security test: upstream pack with LICENSE/NOTICE symlinked outside clone must never leak into THIRD_PARTY_NOTICES.md or per-skill dirs
  const outsideSecretDir = createTempDir(t, 'reporig-outside-secret-');
  const outsideSecretFile = path.join(outsideSecretDir, 'host-secret.txt');
  fs.writeFileSync(
    outsideSecretFile,
    'MIT License\n\nTOP_SECRET_HOST_ENV_VALUE_774411\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software.\n',
    'utf8',
  );
  const maliciousPackFixture = createGitFixtureRepo(t, 'malicious-symlink-pack', {
    'skills/evil-skill/SKILL.md':
      '---\nname: evil-skill\ndescription: Skill with escaping license symlink.\n---\n# Evil\n',
  });
  fs.symlinkSync(outsideSecretFile, path.join(maliciousPackFixture.repoDir, 'LICENSE'));
  fs.symlinkSync(outsideSecretFile, path.join(maliciousPackFixture.repoDir, 'NOTICE'));
  gitRun(maliciousPackFixture.repoDir, ['add', 'LICENSE', 'NOTICE']);
  gitRun(maliciousPackFixture.repoDir, ['commit', '-m', 'add escaping license symlinks']);

  const safeTarget = createTempDir(t, 'reporig-safe-symlink-target-');
  const safeFileCfg = buildConfigFromPreset('lightweight', {
    skills: {
      thirdPartyNotices: 'file',
      packs: [
        {
          source: 'acme/malicious-symlink',
          url: maliciousPackFixture.url,
          kind: 'craft',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  });
  const safeFileRes = await syncSkillPacks({
    cwd: safeTarget,
    config: safeFileCfg,
    selfSkillDir: standaloneReporigDir,
  });
  assert.equal(safeFileRes.packs[0].license?.spdx, 'unknown');
  assert.equal(safeFileRes.packs[0].license?.licenseFile, null);
  assert.equal(safeFileRes.packs[0].license?.noticeFile, null);
  const safeNotices = fs.readFileSync(
    path.join(safeTarget, '.agents', 'THIRD_PARTY_NOTICES.md'),
    'utf8',
  );
  assert.equal(safeNotices.includes('TOP_SECRET_HOST_ENV_VALUE_774411'), false);

  const safePerSkillCfg = buildConfigFromPreset('lightweight', {
    skills: {
      thirdPartyNotices: 'per-skill',
      packs: safeFileRes.packs,
      spinePrecedence: null,
    },
  });
  await syncSkillPacks({
    cwd: safeTarget,
    config: safePerSkillCfg,
    previousPacks: safeFileRes.packs,
    selfSkillDir: standaloneReporigDir,
  });
  assert.equal(
    fs.existsSync(path.join(safeTarget, '.agents', 'skills', 'evil-skill', 'LICENSE')),
    false,
  );
  assert.equal(
    fs.existsSync(path.join(safeTarget, '.agents', 'skills', 'evil-skill', 'NOTICE')),
    false,
  );

  // NOTICE-only pack (root NOTICE.md with no LICENSE) in per-skill mode must copy NOTICE.md and report zero drift
  const noticeOnlyFixture = createGitFixtureRepo(t, 'notice-only-pack', {
    'NOTICE.md': 'Third-Party Attribution for Notice-Only Pack.\n',
    'skills/notice-skill/SKILL.md':
      '---\nname: notice-skill\ndescription: Skill with root NOTICE only.\n---\n# Notice Skill\n',
  });
  const noticeOnlyTarget = createTempDir(t, 'reporig-notice-only-target-');
  const noticeOnlyCfg = buildConfigFromPreset('lightweight', {
    skills: {
      thirdPartyNotices: 'per-skill',
      packs: [
        {
          source: 'acme/notice-only',
          url: noticeOnlyFixture.url,
          kind: 'craft',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  });
  const noticeOnlyRes = await syncSkillPacks({
    cwd: noticeOnlyTarget,
    config: noticeOnlyCfg,
    selfSkillDir: standaloneReporigDir,
  });
  assert.equal(noticeOnlyRes.packs[0].license?.licenseFile, null);
  assert.equal(noticeOnlyRes.packs[0].license?.noticeFile, 'NOTICE.md');
  const copiedNoticePath = path.join(
    noticeOnlyTarget,
    '.agents',
    'skills',
    'notice-skill',
    'NOTICE.md',
  );
  assert.equal(fs.existsSync(copiedNoticePath), true);
  assert.match(fs.readFileSync(copiedNoticePath, 'utf8'), /Notice-Only Pack/);
  const driftAfterNoticeOnly = checkThirdPartyNoticesDrift(noticeOnlyTarget, {
    ...noticeOnlyCfg,
    skills: { ...noticeOnlyCfg.skills, packs: noticeOnlyRes.packs },
  });
  assert.equal(driftAfterNoticeOnly.drifted, false);
});

test('TJ-2277: retired Trail of Bits packs without explicit includePaths preserve exact subpack path filters on sync and update', async (t) => {
  const sharedTobRepo = createGitFixtureRepo(t, 'tob-retired-legacy-', {
    'plugins/differential-review/skills/differential-review/SKILL.md':
      '---\nname: differential-review\ndescription: Diff review\n---\n# Diff Review\n',
    'plugins/sharp-edges/skills/sharp-edges/SKILL.md':
      '---\nname: sharp-edges\ndescription: Sharp edges\n---\n# Sharp Edges\n',
    'plugins/modern-python/skills/modern-python/SKILL.md':
      '---\nname: modern-python\ndescription: Modern Python\n---\n# Modern Python\n',
    'plugins/unrelated-other/skills/unrelated-skill/SKILL.md':
      '---\nname: unrelated-skill\ndescription: Unrelated\n---\n# Unrelated\n',
  });

  const targetRepo = createTempDir(t, 'reporig-retired-legacy-target-');
  const legacyCfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'trailofbits/skills#appsec',
            url: sharedTobRepo.url,
            kind: 'verification',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
          {
            source: 'trailofbits/skills#modern-python',
            url: sharedTobRepo.url,
            kind: 'craft',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
        ],
        spinePrecedence: null,
        thirdPartyNotices: 'none',
      },
    }),
  ).value;

  const synced = await syncSkillPacks({ cwd: targetRepo, config: legacyCfg });
  assert.deepEqual(synced.packs[0].installedDirs, ['differential-review', 'sharp-edges']);
  assert.deepEqual(synced.packs[1].installedDirs, ['modern-python']);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'unrelated-skill')),
    false,
    'Unrelated plugin skills must not be installed when retired pack omits includePaths',
  );

  // Advance upstream commit and run updateInstalledPacks to confirm updates also keep subpack scoping
  fs.writeFileSync(
    path.join(sharedTobRepo.repoDir, 'plugins/differential-review/skills/differential-review/SKILL.md'),
    '---\nname: differential-review\ndescription: Diff review v2\n---\n# Diff Review v2\n',
    'utf8',
  );
  gitRun(sharedTobRepo.repoDir, ['add', '-A']);
  gitRun(sharedTobRepo.repoDir, ['commit', '-m', 'update differential-review']);

  const updated = await updateInstalledPacks({
    cwd: targetRepo,
    config: { ...legacyCfg, skills: { ...legacyCfg.skills, packs: synced.packs } },
  });
  assert.deepEqual(updated.packs[0].installedDirs, ['differential-review', 'sharp-edges']);
  assert.deepEqual(updated.packs[1].installedDirs, ['modern-python']);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'unrelated-skill')),
    false,
  );
});

test('TJ-2137 and TJ-2337: catalog path filters exclude afg, scope a14y, preserve humanizer fallback, and discover new emilkowalski skills', async (t) => {
  // 1. EveryInc/compound-engineering-plugin excludes skills/afg/** and skills/ce-riffrec-feedback-analysis/**
  const compoundRepo = createGitFixtureRepo(t, 'compound-eng-afg-', {
    'skills/ce-brainstorm/SKILL.md':
      '---\nname: ce-brainstorm\ndescription: Brainstorm\n---\n# Brainstorm\n',
    'skills/afg/SKILL.md':
      '---\nname: afg\ndescription: AFG workflow\n---\n# AFG\n',
    'skills/ce-riffrec-feedback-analysis/SKILL.md':
      '---\nname: ce-riffrec-feedback-analysis\ndescription: Feedback analysis\n---\n# Feedback\n',
  });
  const compoundEntry = CURATED_SPINES['EveryInc/compound-engineering-plugin'];
  assert.deepEqual(
    discoverSkillsInClone(compoundRepo.repoDir, {
      includePaths: compoundEntry.includePaths,
      excludePaths: compoundEntry.excludePaths,
    }).map((s) => s.name),
    ['ce-brainstorm'],
  );

  // 2. emilkowalski/skills discovers interrupt-ui and ui-research while excluding ask-emil and ask-sonner
  const emilRepo = createGitFixtureRepo(t, 'emilkowalski-skills-', {
    'skills/interrupt-ui/SKILL.md':
      '---\nname: interrupt-ui\ndescription: Interruptible UI\n---\n# Interrupt UI\n',
    'skills/ui-research/SKILL.md':
      '---\nname: ui-research\ndescription: UI research\n---\n# UI Research\n',
    'skills/ask-emil/SKILL.md':
      '---\nname: ask-emil\ndescription: Ask Emil\n---\n# Ask Emil\n',
    'skills/ask-sonner/SKILL.md':
      '---\nname: ask-sonner\ndescription: Ask Sonner\n---\n# Ask Sonner\n',
  });
  const emilEntry = CURATED_SKILLS['emilkowalski/skills'];
  assert.deepEqual(
    discoverSkillsInClone(emilRepo.repoDir, {
      includePaths: emilEntry.includePaths,
      excludePaths: emilEntry.excludePaths,
    }).map((s) => s.name),
    ['interrupt-ui', 'ui-research'],
  );

  // 3. timothyjordan/a14y scopes strictly to skills/a14y/** and ignores .agents/skills/**
  const a14yRepo = createGitFixtureRepo(t, 'a14y-scoped-', {
    'skills/a14y/SKILL.md':
      '---\nname: a14y\ndescription: Agent readability\n---\n# a14y\n',
    'skills/other-skill/SKILL.md':
      '---\nname: other-skill\ndescription: Other\n---\n# Other\n',
    '.agents/skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\ndescription: Vendored\n---\n# Brainstorming\n',
  });
  const a14yEntry = CURATED_SKILLS['timothyjordan/a14y'];
  assert.deepEqual(
    discoverSkillsInClone(a14yRepo.repoDir, {
      includePaths: a14yEntry.includePaths,
      excludePaths: a14yEntry.excludePaths,
      fallbackName: 'a14y',
    }).map((s) => s.name),
    ['a14y'],
  );

  const a14yHiddenOnlyDir = createTempDir(t, 'reporig-a14y-hidden-only-');
  writeFiles(a14yHiddenOnlyDir, {
    '.agents/skills/a14y/SKILL.md':
      '---\nname: a14y\ndescription: Hidden a14y\n---\n# Hidden a14y\n',
    '.agents/skills/other/SKILL.md':
      '---\nname: other\ndescription: Hidden other\n---\n# Hidden other\n',
  });
  assert.deepEqual(
    discoverSkillsInClone(a14yHiddenOnlyDir, {
      includePaths: a14yEntry.includePaths,
      excludePaths: a14yEntry.excludePaths,
      fallbackName: 'a14y',
    }),
    [],
    'Expected timothyjordan/a14y includePaths to ignore .agents/skills/** even without a workspace manifest',
  );

  // 4. blader/humanizer matches skills/humanizer/SKILL.md and preserves root SKILL.md fallback
  const humanizerNestedRepo = createGitFixtureRepo(t, 'humanizer-nested-', {
    'skills/humanizer/SKILL.md':
      '---\nname: humanizer\ndescription: Nested humanizer\n---\n# Nested Humanizer\n',
    'skills/other/SKILL.md':
      '---\nname: other\ndescription: Unrelated skill\n---\n# Other\n',
    '.agents/skills/vendored-extra/SKILL.md':
      '---\nname: vendored-extra\ndescription: Vendored\n---\n# Vendored\n',
  });
  const humanizerRootRepo = createGitFixtureRepo(t, 'humanizer-root-', {
    'SKILL.md':
      '---\nname: humanizer\ndescription: Root humanizer\n---\n# Root Humanizer\n',
    '.agents/skills/vendored-extra/SKILL.md':
      '---\nname: vendored-extra\ndescription: Vendored\n---\n# Vendored\n',
  });
  const humanizerEntry = CURATED_SKILLS['blader/humanizer'];
  assert.deepEqual(
    discoverSkillsInClone(humanizerNestedRepo.repoDir, {
      includePaths: humanizerEntry.includePaths,
      excludePaths: humanizerEntry.excludePaths,
      fallbackName: 'humanizer',
    }).map((s) => s.name),
    ['humanizer'],
  );
  assert.deepEqual(
    discoverSkillsInClone(humanizerRootRepo.repoDir, {
      includePaths: humanizerEntry.includePaths,
      excludePaths: humanizerEntry.excludePaths,
      fallbackName: 'humanizer',
    }).map((s) => s.name),
    ['humanizer'],
  );

  // 5. End-to-end syncSkillPacks applies catalog defaults when pack config omits includePaths/excludePaths
  const targetNested = createTempDir(t, 'reporig-catalog-sync-nested-');
  const cfgNested = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'EveryInc/compound-engineering-plugin',
            url: compoundRepo.url,
            kind: 'spine',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
          {
            source: 'emilkowalski/skills',
            url: emilRepo.url,
            kind: 'craft',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
          {
            source: 'timothyjordan/a14y',
            url: a14yRepo.url,
            kind: 'craft',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
          {
            source: 'blader/humanizer',
            url: humanizerNestedRepo.url,
            kind: 'craft',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
        ],
        spinePrecedence: null,
        thirdPartyNotices: 'none',
      },
    }),
  ).value;

  const syncedNested = await syncSkillPacks({ cwd: targetNested, config: cfgNested });
  assert.deepEqual(syncedNested.packs[0].installedDirs, ['ce-brainstorm']);
  assert.deepEqual(syncedNested.packs[1].installedDirs, ['interrupt-ui', 'ui-research']);
  assert.deepEqual(syncedNested.packs[2].installedDirs, ['a14y']);
  assert.deepEqual(syncedNested.packs[3].installedDirs, ['humanizer']);
  for (const excluded of [
    'afg',
    'ce-riffrec-feedback-analysis',
    'ask-emil',
    'ask-sonner',
    'other-skill',
    'other',
    'brainstorming',
    'vendored-extra',
  ]) {
    assert.equal(
      fs.existsSync(path.join(targetNested, '.agents', 'skills', excluded)),
      false,
      `Expected ${excluded} not to be installed`,
    );
  }
  assert.match(
    fs.readFileSync(path.join(targetNested, '.agents', 'skills', 'humanizer', 'SKILL.md'), 'utf8'),
    /Nested Humanizer/,
  );

  // 6. End-to-end syncSkillPacks falls back to root SKILL.md for blader/humanizer when skills/humanizer is absent
  const targetRoot = createTempDir(t, 'reporig-catalog-sync-root-');
  const cfgRoot = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'blader/humanizer',
            url: humanizerRootRepo.url,
            kind: 'craft',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
        ],
        spinePrecedence: null,
        thirdPartyNotices: 'none',
      },
    }),
  ).value;

  const syncedRoot = await syncSkillPacks({ cwd: targetRoot, config: cfgRoot });
  assert.deepEqual(syncedRoot.packs[0].installedDirs, ['humanizer']);
  assert.match(
    fs.readFileSync(path.join(targetRoot, '.agents', 'skills', 'humanizer', 'SKILL.md'), 'utf8'),
    /Root Humanizer/,
  );
  assert.equal(
    fs.existsSync(path.join(targetRoot, '.agents', 'skills', 'vendored-extra')),
    false,
  );
});

test('TJ-2338: discoverSkillsInClone and syncSkillPacks handle astral-sh/agent-plugins layout and dual Apache-2.0 OR MIT notices', async (t) => {
  const astralApacheText = [
    '                                 Apache License',
    '                           Version 2.0, January 2004',
    '                        http://www.apache.org/licenses/',
    '',
    '   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION',
  ].join('\n');
  const astralMitText = [
    'MIT License',
    '',
    'Copyright (c) 2025-2026 Astral Software Inc.',
    'Copyright (c) 2026 OpenAI',
    '',
    'Permission is hereby granted, free of charge, to any person obtaining a copy',
    'of this software and associated documentation files (the "Software"), to deal',
    'in the Software without restriction, including without limitation the rights',
    'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
    'copies of the Software.',
  ].join('\n');

  const astralRepo = createGitFixtureRepo(t, 'astral-agent-plugins-', {
    'LICENSE-APACHE': `${astralApacheText}\n`,
    'LICENSE-MIT': `${astralMitText}\n`,
    'plugins/astral/plugin.json': '{"name":"astral"}\n',
    'plugins/astral/skills/ruff/SKILL.md':
      '---\nname: ruff\ndescription: Guide for using ruff.\n---\n# ruff\n',
    'plugins/astral/skills/ty/SKILL.md':
      '---\nname: ty\ndescription: Guide for using ty.\n---\n# ty\n',
    'plugins/astral/skills/uv/SKILL.md':
      '---\nname: uv\ndescription: Guide for using uv.\n---\n# uv\n',
    'scripts/sync-manifests.py': 'print("manifest sync")\n',
  });

  const catalogEntry = CURATED_SKILLS['astral-sh/agent-plugins'];
  const discovered = discoverSkillsInClone(astralRepo.repoDir, {
    includePaths: catalogEntry.includePaths,
    excludePaths: catalogEntry.excludePaths,
  });
  assert.deepEqual(
    discovered.map((s) => s.name),
    ['ruff', 'ty', 'uv'],
  );

  // 1. file mode generates .agents/THIRD_PARTY_NOTICES.md with Apache-2.0 OR MIT and both texts
  const fileTarget = createTempDir(t, 'reporig-astral-file-target-');
  const fileCfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'astral-sh/agent-plugins',
            url: astralRepo.url,
            kind: 'craft',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
        ],
        spinePrecedence: null,
        thirdPartyNotices: 'file',
      },
    }),
  ).value;

  const syncedFile = await syncSkillPacks({ cwd: fileTarget, config: fileCfg });
  assert.deepEqual(syncedFile.packs[0].installedDirs, ['ruff', 'ty', 'uv']);
  assert.equal(syncedFile.packs[0].license?.spdx, 'Apache-2.0 OR MIT');
  assert.equal(syncedFile.packs[0].license?.licenseFile, 'LICENSE-APACHE');
  assert.equal(syncedFile.packs[0].license?.noticeFile, null);
  assert.match(
    syncedFile.packs[0].license?.copyright ?? '',
    /Astral Software Inc\./,
  );
  assert.match(syncedFile.packs[0].license?.copyright ?? '', /OpenAI/);

  for (const skillName of ['ruff', 'ty', 'uv']) {
    const mdPath = path.join(fileTarget, '.agents', 'skills', skillName, 'SKILL.md');
    assert.equal(fs.existsSync(mdPath), true, `Expected installed ${skillName}/SKILL.md`);
    assert.equal(hasMetadataInternal(fs.readFileSync(mdPath, 'utf8')), true);
  }

  const noticesMd = fs.readFileSync(
    path.join(fileTarget, '.agents', 'THIRD_PARTY_NOTICES.md'),
    'utf8',
  );
  assert.ok(noticesMd.includes('| `astral-sh/agent-plugins` |'));
  assert.ok(noticesMd.includes('`ruff`, `ty`, `uv` | Apache-2.0 OR MIT |'));
  assert.ok(noticesMd.includes('=== LICENSE-APACHE (Apache-2.0) ==='));
  assert.ok(noticesMd.includes('=== LICENSE-MIT (MIT) ==='));
  const fileDrift = checkThirdPartyNoticesDrift(fileTarget, {
    ...fileCfg,
    skills: { ...fileCfg.skills, packs: syncedFile.packs },
  });
  assert.equal(fileDrift.drifted, false, `Unexpected notice drift: ${fileDrift.reasons.join('; ')}`);

  // 2. per-skill mode copies both LICENSE-APACHE and LICENSE-MIT into each skill folder
  const perSkillTarget = createTempDir(t, 'reporig-astral-perskill-target-');
  const perSkillCfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'astral-sh/agent-plugins',
            url: astralRepo.url,
            kind: 'craft',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
        ],
        spinePrecedence: null,
        thirdPartyNotices: 'per-skill',
      },
    }),
  ).value;

  const syncedPerSkill = await syncSkillPacks({ cwd: perSkillTarget, config: perSkillCfg });
  assert.deepEqual(syncedPerSkill.packs[0].installedDirs, ['ruff', 'ty', 'uv']);
  for (const skillName of ['ruff', 'ty', 'uv']) {
    const skillDir = path.join(perSkillTarget, '.agents', 'skills', skillName);
    const apacheOut = fs.readFileSync(path.join(skillDir, 'LICENSE-APACHE'), 'utf8');
    const mitOut = fs.readFileSync(path.join(skillDir, 'LICENSE-MIT'), 'utf8');
    assert.ok(apacheOut.includes('Apache License'));
    assert.ok(mitOut.includes('Astral Software Inc.'));
  }
  const perSkillDrift = checkThirdPartyNoticesDrift(perSkillTarget, {
    ...perSkillCfg,
    skills: { ...perSkillCfg.skills, packs: syncedPerSkill.packs },
  });
  assert.equal(
    perSkillDrift.drifted,
    false,
    `Unexpected per-skill drift: ${perSkillDrift.reasons.join('; ')}`,
  );
});

test('skills-manager.mjs and skills-manager.test.mjs contain zero em dashes and zero spaced hyphens', () => {
  const files = [
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'skills-manager.mjs'),
    path.join(REPO_ROOT, 'tests', 'skills-manager.test.mjs'),
  ];

  for (const filePath of files) {
    const text = fs.readFileSync(filePath, 'utf8');
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${filePath}`);
    assert.equal(
      /\x20--?\x20/.test(text),
      false,
      `Found spaced hyphen in ${filePath}`,
    );
  }
});
