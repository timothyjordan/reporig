import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { REPORIG_VERSION } from '../skills/reporig/scripts/catalog.mjs';
import { buildConfigFromPreset } from '../skills/reporig/scripts/schema.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_PATH = path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'cli.mjs');
const REPO_SELF_SKILL_MD = path.join(REPO_ROOT, 'skills', 'reporig', 'SKILL.md');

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
      GIT_AUTHOR_NAME: 'Reporig E2E Test',
      GIT_AUTHOR_EMAIL: 'e2e@reporig.dev',
      GIT_COMMITTER_NAME: 'Reporig E2E Test',
      GIT_COMMITTER_EMAIL: 'e2e@reporig.dev',
    },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function createGitFixtureRepo(t, repoName, files) {
  const parentDir = createTempDir(t, 'reporig-cli-fixture-');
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

function runCli(args, options = {}) {
  const result = spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd: options.cwd ?? REPO_ROOT,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
    },
    encoding: 'utf8',
    timeout: 30000,
  });

  const rawOut = (result.stdout || '').trim();
  let json = null;
  if (rawOut.length > 0) {
    try {
      json = JSON.parse(rawOut);
    } catch {
      json = null;
    }
  }

  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    json,
  };
}

test('E2E lifecycle: inspect -> preset -> validate -> apply --dry-run -> apply -> inspect -> check-updates -> update-skills -> pack deselection', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-vite-ts-');
  const scratchDir = createTempDir(t, 'reporig-e2e-scratch-');

  const initialGitignore = 'node_modules/\ndist/\n';
  writeFiles(targetRepo, {
    'package.json': JSON.stringify(
      {
        name: 'vite-ts-portal',
        version: '0.1.0',
        scripts: {
          dev: 'vite',
          build: 'tsc && vite build',
          lint: 'eslint .',
          typecheck: 'tsc --noEmit',
          'test:unit': 'vitest run',
          'test:e2e': 'playwright test',
        },
        dependencies: {
          react: '^19.0.0',
          'react-dom': '^19.0.0',
        },
        devDependencies: {
          vite: '^6.0.0',
          typescript: '^5.7.0',
          '@playwright/test': '^1.50.0',
        },
      },
      null,
      2,
    ),
    'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
    'vite.config.ts': 'export default {};\n',
    'playwright.config.ts': 'export default {};\n',
    'eslint.config.js': 'export default [{ rules: {} }];\n',
    '.gitignore': initialGitignore,
    '.github/workflows/ci.yml': 'name: CI\non: [push]\n',
    '.git/config': [
      '[core]',
      '\trepositoryformatversion = 0',
      '[remote "origin"]',
      '\turl = git@github.com:acme/vite-ts-portal.git',
    ].join('\n'),
    'src/App.tsx': 'export function App() { return <main>Hello</main>; }\n',
  });

  const spineRepo = createGitFixtureRepo(t, 'superpowers', {
    'skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Brainstorming v1\n',
    'skills/test-driven-development/SKILL.md':
      '---\nname: test-driven-development\n---\n# TDD v1\n',
  });

  const oracleRepo = createGitFixtureRepo(t, 'spec-oracle', {
    'SKILL.md': '---\nname: spec-oracle\n---\n# Spec Oracle v1\n',
    'scripts/oracle.mjs': 'export const oracleVersion = 1;\n',
  });

  const craftRepo = createGitFixtureRepo(t, 'ui-polish', {
    'skills/polish-ui/SKILL.md': '---\nname: polish-ui\n---\n# Polish UI v1\n',
    'skills/legacy-polish/SKILL.md':
      '---\nname: legacy-polish\n---\n# Legacy Polish v1\n',
  });

  const selfRepo = createGitFixtureRepo(t, 'reporig-self', {
    'skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Reporig Skill v1\n',
    'skills/reporig/scripts/marker.txt': 'v1\n',
  });

  // 1. inspect on fresh TS + Vite temp repo returns mode: "setup"
  const inspectSetup = runCli(['inspect', '--cwd', targetRepo]);
  assert.equal(inspectSetup.status, 0, `inspect failed: ${inspectSetup.stderr}`);
  assert.ok(inspectSetup.json, 'Expected JSON output from inspect');
  assert.equal(inspectSetup.json.mode, 'setup');
  assert.equal(inspectSetup.json.projectName, 'vite-ts-portal');
  assert.equal(inspectSetup.json.packageManager, 'pnpm');
  assert.ok(inspectSetup.json.languages.includes('js-ts'));
  assert.equal(inspectSetup.json.hasFrontendUi, true);
  assert.equal(inspectSetup.json.hasWebSurface, true);
  assert.equal(inspectSetup.json.gitRemoteHost, 'github');
  assert.equal(inspectSetup.json.ciProvider, 'github-actions');
  assert.deepEqual(inspectSetup.json.commands, {
    install: 'pnpm install',
    dev: 'pnpm dev',
    build: 'pnpm build',
    lint: 'pnpm lint',
    typecheck: 'pnpm typecheck',
    testUnit: 'pnpm test:unit',
    testE2e: 'pnpm test:e2e',
  });

  // 2. preset --id adversarial-zero-trust generates a valid draft config pre-filled with detected commands and curated packs
  const presetRes = runCli([
    'preset',
    '--id',
    'adversarial-zero-trust',
    '--cwd',
    targetRepo,
  ]);
  assert.equal(presetRes.status, 0, `preset failed: ${presetRes.stderr}`);
  assert.ok(presetRes.json, 'Expected JSON output from preset');
  const draft = presetRes.json;
  assert.equal(draft.schemaVersion, 1);
  assert.equal(draft.project.name, 'vite-ts-portal');
  assert.equal(draft.project.packageManager, 'pnpm');
  assert.deepEqual(draft.project.commands, inspectSetup.json.commands);
  assert.deepEqual(draft.harnesses, ['claude-code']);
  assert.equal(draft.sdlc.preset, 'adversarial-zero-trust');
  assert.equal(draft.sdlc.e2eTool, 'playwright');
  assert.equal(draft.sdlc.writingStyle.noEmDashes, false);
  assert.equal(draft.providers.source.id, 'github');
  assert.equal(draft.providers.ci.id, 'github-actions');
  assert.equal(draft.providers.specs.id, 'in-repo');
  assert.equal(draft.providers.specs.specsDir, 'docs/superpowers/specs');
  assert.equal(draft.providers.specs.plansDir, 'docs/superpowers/plans');
  assert.deepEqual(
    draft.skills.packs.map((p) => p.source),
    [
      'obra/superpowers',
      'pbakaus/impeccable',
      'timothyjordan/a14y',
    ],
  );

  // 3. Customize draft to use local git skill repos + claude-code + antigravity + linear, validate, dry-run, then apply
  draft.harnesses = ['claude-code', 'antigravity'];
  draft.providers.issues = {
    id: 'linear',
    projectHint: 'Portal Core',
    customName: null,
    notes: null,
  };
  draft.skills.packs = [
    {
      source: 'obra/superpowers',
      url: spineRepo.url,
      kind: 'spine',
      installedDirs: [],
      commitSha: null,
      installedAt: null,
    },
    {
      source: 'acme/spec-oracle',
      url: oracleRepo.url,
      kind: 'verification',
      installedDirs: [],
      commitSha: null,
      installedAt: null,
    },
    {
      source: 'acme/ui-polish',
      url: craftRepo.url,
      kind: 'craft',
      installedDirs: [],
      commitSha: null,
      installedAt: null,
    },
  ];

  const draftPath = path.join(scratchDir, 'draft-reporig.json');
  fs.writeFileSync(draftPath, JSON.stringify(draft, null, 2), 'utf8');

  const validateRes = runCli(['validate', '--config', draftPath]);
  assert.equal(validateRes.status, 0, `validate failed: ${validateRes.stderr}`);
  assert.equal(validateRes.json.valid, true);
  assert.deepEqual(validateRes.json.errors, []);
  assert.equal(validateRes.json.config.providers.issues.id, 'linear');

  // Dry-run writes zero files inside targetRepo
  const dryRunRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--dry-run',
  ]);
  assert.equal(dryRunRes.status, 0, `apply --dry-run failed: ${dryRunRes.stderr}`);
  assert.equal(dryRunRes.json.dryRun, true);
  assert.match(dryRunRes.json.agentsMdPreview, /<!-- reporig:start -->/);
  assert.match(dryRunRes.json.agentsMdPreview, /<!-- reporig:end -->/);
  assert.equal(dryRunRes.json.claudeMdWouldWrite, true);
  assert.equal(dryRunRes.json.gitignoreWouldUpdate, true);
  assert.match(dryRunRes.json.eslintWarning ?? '', /eslint\.config\.js/);
  assert.match(dryRunRes.json.eslintWarning ?? '', /\.agents/);

  assert.equal(fs.existsSync(path.join(targetRepo, 'AGENTS.md')), false);
  assert.equal(fs.existsSync(path.join(targetRepo, 'CLAUDE.md')), false);
  assert.equal(fs.existsSync(path.join(targetRepo, '.agents')), false);
  assert.equal(
    fs.readFileSync(path.join(targetRepo, '.gitignore'), 'utf8'),
    initialGitignore,
  );

  // Real apply writes AGENTS.md, CLAUDE.md, .agents/reporig.json, .agents/references/*, .agents/skills/*, and updates .gitignore
  const applyRes = runCli(['apply', '--cwd', targetRepo, '--config', draftPath]);
  assert.equal(applyRes.status, 0, `apply failed: ${applyRes.stderr}`);
  assert.equal(applyRes.json.ok, true);
  assert.equal(applyRes.json.dryRun, false);
  assert.equal(applyRes.json.gitignoreUpdated, true);
  assert.match(applyRes.json.eslintWarning ?? '', /\.agents/);

  const agentsMdContent = fs.readFileSync(
    path.join(targetRepo, 'AGENTS.md'),
    'utf8',
  );
  assert.match(agentsMdContent, /<!-- reporig:start -->/);
  assert.match(agentsMdContent, /<!-- reporig:end -->/);
  assert.match(agentsMdContent, /linear-antigravity-shim\.md/);
  assert.match(agentsMdContent, /`acme\/spec-oracle`/);
  assert.doesNotMatch(agentsMdContent, /testbotpro-workflow\.md/);
  assert.match(agentsMdContent, /playwright-e2e\.md/);

  assert.equal(
    fs.readFileSync(path.join(targetRepo, 'CLAUDE.md'), 'utf8'),
    '@AGENTS.md\n',
  );

  const refsDir = path.join(targetRepo, '.agents', 'references');
  assert.equal(
    fs.existsSync(path.join(refsDir, 'linear-antigravity-shim.md')),
    true,
  );
  assert.equal(fs.existsSync(path.join(refsDir, 'linear-cli.mjs')), true);
  assert.equal(fs.existsSync(path.join(refsDir, 'testbotpro-workflow.md')), false);
  assert.equal(fs.existsSync(path.join(refsDir, 'playwright-e2e.md')), true);
  assert.equal(fs.existsSync(path.join(refsDir, 'spine-precedence.md')), false);

  const skillsDir = path.join(targetRepo, '.agents', 'skills');
  assert.equal(
    fs.existsSync(path.join(skillsDir, 'reporig', 'scripts', 'cli.mjs')),
    true,
  );
  if (fs.existsSync(REPO_SELF_SKILL_MD)) {
    assert.equal(
      fs.existsSync(path.join(skillsDir, 'reporig', 'SKILL.md')),
      true,
    );
  }
  assert.equal(
    fs.existsSync(path.join(skillsDir, 'brainstorming', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(skillsDir, 'test-driven-development', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(skillsDir, 'spec-oracle', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(skillsDir, 'polish-ui', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(skillsDir, 'legacy-polish', 'SKILL.md')),
    true,
  );

  const updatedGitignore = fs.readFileSync(
    path.join(targetRepo, '.gitignore'),
    'utf8',
  );
  assert.match(updatedGitignore, /^\.env\*$/m);
  assert.match(updatedGitignore, /^!\.env\.example$/m);

  const persistedConfigPath = path.join(targetRepo, '.agents', 'reporig.json');
  const persistedConfig = JSON.parse(fs.readFileSync(persistedConfigPath, 'utf8'));
  assert.equal(persistedConfig.skills.packs[0].commitSha, spineRepo.headSha);
  assert.equal(persistedConfig.skills.packs[1].commitSha, oracleRepo.headSha);
  assert.equal(persistedConfig.skills.packs[2].commitSha, craftRepo.headSha);
  assert.deepEqual(persistedConfig.skills.packs[2].installedDirs, [
    'legacy-polish',
    'polish-ui',
  ]);

  // 4. Subsequent inspect (invoked via the self-vendored CLI with default --cwd = process.cwd()) returns mode: "update"
  const vendoredCliPath = path.join(skillsDir, 'reporig', 'scripts', 'cli.mjs');
  const vendoredInspectRaw = spawnSync(process.execPath, [vendoredCliPath, 'inspect'], {
    cwd: targetRepo,
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(vendoredInspectRaw.status, 0, vendoredInspectRaw.stderr);
  const inspectUpdateJson = JSON.parse(vendoredInspectRaw.stdout);
  assert.equal(inspectUpdateJson.mode, 'update');
  assert.equal(inspectUpdateJson.existingFiles.agentsMd.exists, true);
  assert.equal(inspectUpdateJson.existingFiles.agentsMd.hasReporigFence, true);
  assert.equal(inspectUpdateJson.existingFiles.claudeMd, true);
  assert.equal(inspectUpdateJson.existingFiles.reporigJson, true);
  assert.ok(inspectUpdateJson.installedSkills.includes('brainstorming'));
  assert.ok(inspectUpdateJson.installedSkills.includes('spec-oracle'));
  assert.ok(inspectUpdateJson.installedSkills.includes('polish-ui'));

  // 5. Before upstream commit, check-updates with --self-url none reports hasUpdate: false
  const checkBefore = runCli([
    'check-updates',
    '--cwd',
    targetRepo,
    '--self-url',
    'none',
  ]);
  assert.equal(checkBefore.status, 0, `check-updates failed: ${checkBefore.stderr}`);
  assert.equal(checkBefore.json.updates.length, 3);
  assert.equal(
    checkBefore.json.updates.every((u) => u.hasUpdate === false),
    true,
  );

  // Push a new commit to local upstream craftRepo and selfRepo
  fs.rmSync(path.join(craftRepo.repoDir, 'skills', 'legacy-polish'), {
    recursive: true,
    force: true,
  });
  writeFiles(craftRepo.repoDir, {
    'skills/polish-ui/SKILL.md': '---\nname: polish-ui\n---\n# Polish UI v2\n',
    'skills/fresh-polish/SKILL.md':
      '---\nname: fresh-polish\n---\n# Fresh Polish v2\n',
  });
  gitRun(craftRepo.repoDir, ['add', '-A']);
  gitRun(craftRepo.repoDir, ['commit', '-m', 'craft pack v2']);
  const craftV2Sha = gitRun(craftRepo.repoDir, ['rev-parse', 'HEAD']);

  writeFiles(selfRepo.repoDir, {
    'skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Reporig Skill v2\n',
    'skills/reporig/scripts/marker.txt': 'v2\n',
  });
  gitRun(selfRepo.repoDir, ['add', '-A']);
  gitRun(selfRepo.repoDir, ['commit', '-m', 'reporig self v2']);
  const selfV2Sha = gitRun(selfRepo.repoDir, ['rev-parse', 'HEAD']);

  const checkAfter = runCli([
    'check-updates',
    '--cwd',
    targetRepo,
    '--self-url',
    selfRepo.url,
  ]);
  assert.equal(checkAfter.status, 0);
  assert.equal(checkAfter.json.updates.length, 4);

  const craftUpdateEntry = checkAfter.json.updates.find(
    (u) => u.source === 'acme/ui-polish',
  );
  assert.ok(craftUpdateEntry);
  assert.equal(craftUpdateEntry.hasUpdate, true);
  assert.equal(craftUpdateEntry.currentSha, craftRepo.headSha);
  assert.equal(craftUpdateEntry.remoteSha, craftV2Sha);

  const selfUpdateEntry = checkAfter.json.updates.find(
    (u) => u.source === 'timothyjordan/reporig',
  );
  assert.ok(selfUpdateEntry);
  assert.equal(selfUpdateEntry.hasUpdate, true);
  assert.equal(selfUpdateEntry.remoteSha, selfV2Sha);

  // update-skills refreshes .agents/skills/ and updates .agents/reporig.json commitSha
  const updateRes = runCli([
    'update-skills',
    '--cwd',
    targetRepo,
    '--packs',
    'acme/ui-polish,timothyjordan/reporig',
    '--self-url',
    selfRepo.url,
  ]);
  assert.equal(updateRes.status, 0, `update-skills failed: ${updateRes.stderr}`);
  assert.equal(updateRes.json.ok, true);
  assert.deepEqual(updateRes.json.updatedSources, ['acme/ui-polish']);
  assert.equal(updateRes.json.selfUpdated, true);

  assert.equal(fs.existsSync(path.join(skillsDir, 'legacy-polish')), false);
  assert.match(
    fs.readFileSync(path.join(skillsDir, 'polish-ui', 'SKILL.md'), 'utf8'),
    /Polish UI v2/,
  );
  assert.match(
    fs.readFileSync(path.join(skillsDir, 'fresh-polish', 'SKILL.md'), 'utf8'),
    /Fresh Polish v2/,
  );
  assert.match(
    fs.readFileSync(path.join(skillsDir, 'reporig', 'SKILL.md'), 'utf8'),
    /Reporig Skill v2/,
  );

  const updatedPersisted = JSON.parse(
    fs.readFileSync(persistedConfigPath, 'utf8'),
  );
  assert.equal(updatedPersisted.skills.packs[2].commitSha, craftV2Sha);
  assert.deepEqual(updatedPersisted.skills.packs[2].installedDirs, [
    'fresh-polish',
    'polish-ui',
  ]);

  // 6. Deselect acme/ui-polish, add custom human header edit + ESLint ignores, and re-apply
  const editedAgentsMd = agentsMdContent.replace(
    'Add a short 1 to 2 sentence summary of this repository.',
    'Custom human-maintained architecture notes for Portal Core.',
  );
  fs.writeFileSync(path.join(targetRepo, 'AGENTS.md'), editedAgentsMd, 'utf8');
  fs.writeFileSync(
    path.join(targetRepo, 'eslint.config.js'),
    "export default [{ ignores: ['.agents/**'] }];\n",
    'utf8',
  );

  const deselectDraft = {
    ...updatedPersisted,
    skills: {
      ...updatedPersisted.skills,
      packs: updatedPersisted.skills.packs.slice(0, 2),
    },
  };
  const deselectPath = path.join(scratchDir, 'deselect-reporig.json');
  fs.writeFileSync(deselectPath, JSON.stringify(deselectDraft, null, 2), 'utf8');

  const reapplyRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    deselectPath,
  ]);
  assert.equal(reapplyRes.status, 0, `reapply failed: ${reapplyRes.stderr}`);
  assert.equal(reapplyRes.json.eslintWarning, null);
  assert.equal(reapplyRes.json.gitignoreUpdated, false);
  assert.deepEqual(reapplyRes.json.skills.removedDirs, [
    'fresh-polish',
    'polish-ui',
  ]);
  assert.equal(fs.existsSync(path.join(skillsDir, 'fresh-polish')), false);
  assert.equal(fs.existsSync(path.join(skillsDir, 'polish-ui')), false);
  assert.match(
    fs.readFileSync(path.join(targetRepo, 'AGENTS.md'), 'utf8'),
    /Custom human-maintained architecture notes for Portal Core\./,
  );
});

test('preset smart defaults adapt to non-JS backend repos and Playwright script commands, and apply --skip-skills appends to unfenced AGENTS.md', (t) => {
  const pyRepo = createTempDir(t, 'reporig-e2e-python-');
  writeFiles(pyRepo, {
    'pyproject.toml': [
      '[project]',
      'name = "ledger-worker"',
      'version = "0.1.0"',
      '[tool.ruff]',
      'line-length = 100',
    ].join('\n'),
    'uv.lock': 'version = 1\n',
    'AGENTS.md': '# Team Handbook\n\nExisting rules stay at the top.\n',
  });

  const pyPreset = runCli(['preset', '--id', 'spec-driven', '--cwd', pyRepo]);
  assert.equal(pyPreset.status, 0);
  assert.equal(pyPreset.json.project.name, 'ledger-worker');
  assert.equal(pyPreset.json.project.packageManager, 'uv');
  assert.equal(pyPreset.json.sdlc.e2eTool, 'none');
  assert.equal(pyPreset.json.providers.source.id, 'git-only');
  assert.equal(pyPreset.json.providers.ci.id, 'local-only');
  assert.deepEqual(
    pyPreset.json.skills.packs.map((p) => p.source),
    ['obra/superpowers'],
  );

  // Switch harnesses to codex only (no CLAUDE.md should be written) and apply with --skip-skills
  const cfg = {
    ...pyPreset.json,
    harnesses: ['codex'],
  };
  const cfgPath = path.join(pyRepo, '.agents', 'reporig.json');
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf8');

  const applySkip = runCli(['apply', '--cwd', pyRepo, '--skip-skills']);
  assert.equal(applySkip.status, 0, `apply --skip-skills failed: ${applySkip.stderr}`);
  assert.equal(applySkip.json.agentsMd.appendedToUnfencedFile, true);
  assert.equal(applySkip.json.claudeMd.written, false);
  assert.equal(applySkip.json.skills.skipped, true);
  assert.equal(applySkip.json.gitignoreUpdated, true);
  assert.equal(fs.existsSync(path.join(pyRepo, 'CLAUDE.md')), false);
  assert.equal(fs.existsSync(path.join(pyRepo, '.agents', 'skills')), false);
  assert.equal(
    fs.readFileSync(path.join(pyRepo, '.gitignore'), 'utf8'),
    '.env*\n!.env.example\n',
  );

  const mergedAgents = fs.readFileSync(path.join(pyRepo, 'AGENTS.md'), 'utf8');
  assert.match(mergedAgents, /^# Team Handbook\n\nExisting rules stay at the top\.\n\n<!-- reporig:start -->/);

  // Pure backend/CLI repo picking adversarial-zero-trust gets e2eTool: 'none' (no spurious playwright-e2e.md)
  const pyAzPreset = runCli([
    'preset',
    '--id',
    'adversarial-zero-trust',
    '--cwd',
    pyRepo,
  ]);
  assert.equal(pyAzPreset.status, 0);
  assert.equal(pyAzPreset.json.sdlc.e2eTool, 'none');

  // Verify Playwright script command triggers sdlc.e2eTool = 'playwright' even when commands.testE2e is 'pnpm test:e2e'
  const pwRepo = createTempDir(t, 'reporig-e2e-pw-cmd-');
  writeFiles(pwRepo, {
    'package.json': JSON.stringify({
      name: 'pw-site',
      dependencies: {
        react: '^19.0.0',
      },
      scripts: {
        'test:e2e': 'playwright test',
      },
    }),
    'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
  });
  const pwPreset = runCli(['preset', '--id', 'spec-driven', '--cwd', pwRepo]);
  assert.equal(pwPreset.status, 0);
  assert.equal(pwPreset.json.project.commands.testE2e, 'pnpm test:e2e');
  assert.equal(pwPreset.json.sdlc.e2eTool, 'playwright');

  const pwTddPreset = runCli(['preset', '--id', 'test-driven', '--cwd', pwRepo]);
  assert.equal(pwTddPreset.status, 0);
  assert.equal(pwTddPreset.json.sdlc.e2eTool, 'playwright');

  // Verify repo-local harness markers (.cursor and .github/copilot-instructions.md) infer matching harnesses
  const markerRepo = createTempDir(t, 'reporig-e2e-harness-markers-');
  writeFiles(markerRepo, {
    '.cursor/rules/general.mdc': '# Cursor Rule\n',
    '.github/copilot-instructions.md': '# Copilot Rule\n',
  });
  const markerPreset = runCli(['preset', '--id', 'lightweight', '--cwd', markerRepo]);
  assert.equal(markerPreset.status, 0);
  assert.deepEqual(markerPreset.json.harnesses, ['cursor', 'github-copilot']);
});

test('vendored .agents/skills/reporig/scripts/cli.mjs update-skills without --packs updates self-vendored reporig skill and .reporig-sha', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-self-update-all-');
  const scratchDir = createTempDir(t, 'reporig-e2e-self-update-cfg-');

  const packRepo = createGitFixtureRepo(t, 'core-pack', {
    'skills/core-skill/SKILL.md': '---\nname: core-skill\n---\n# Core v1\n',
  });
  const selfUpstream = createGitFixtureRepo(t, 'reporig-upstream-self', {
    'skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Reporig Upstream v2\n',
    'skills/reporig/scripts/upstream-marker.txt': 'upstream-v2\n',
  });

  const presetRes = runCli(['preset', '--id', 'lightweight', '--cwd', targetRepo]);
  assert.equal(presetRes.status, 0);
  const draft = {
    ...presetRes.json,
    skills: {
      packs: [
        {
          source: 'acme/core-pack',
          url: packRepo.url,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  };
  const draftPath = path.join(scratchDir, 'draft.json');
  fs.writeFileSync(draftPath, JSON.stringify(draft, null, 2), 'utf8');

  const applyRes = runCli(['apply', '--cwd', targetRepo, '--config', draftPath]);
  assert.equal(applyRes.status, 0, applyRes.stderr);

  const vendoredSkillDir = path.join(targetRepo, '.agents', 'skills', 'reporig');
  const vendoredCliPath = path.join(vendoredSkillDir, 'scripts', 'cli.mjs');
  assert.equal(fs.existsSync(vendoredCliPath), true);

  // Advance packRepo to v2 as well, then invoke the VENDORED cli.mjs WITHOUT --packs!
  writeFiles(packRepo.repoDir, {
    'skills/core-skill/SKILL.md': '---\nname: core-skill\n---\n# Core v2\n',
  });
  gitRun(packRepo.repoDir, ['add', '-A']);
  gitRun(packRepo.repoDir, ['commit', '-m', 'core v2']);
  const packV2Sha = gitRun(packRepo.repoDir, ['rev-parse', 'HEAD']);

  const vendoredUpdateRaw = spawnSync(
    process.execPath,
    [
      vendoredCliPath,
      'update-skills',
      '--cwd',
      targetRepo,
      '--self-url',
      selfUpstream.url,
    ],
    {
      cwd: targetRepo,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      encoding: 'utf8',
      timeout: 30000,
    },
  );
  assert.equal(vendoredUpdateRaw.status, 0, vendoredUpdateRaw.stderr);
  const vendoredUpdateJson = JSON.parse(vendoredUpdateRaw.stdout.trim());
  assert.equal(vendoredUpdateJson.ok, true);
  assert.deepEqual(vendoredUpdateJson.updatedSources, ['acme/core-pack']);
  assert.equal(vendoredUpdateJson.selfUpdated, true);
  assert.equal(vendoredUpdateJson.packs[0].commitSha, packV2Sha);

  assert.equal(
    fs.readFileSync(path.join(vendoredSkillDir, '.reporig-sha'), 'utf8').trim(),
    selfUpstream.headSha,
  );
  assert.match(
    fs.readFileSync(path.join(vendoredSkillDir, 'SKILL.md'), 'utf8'),
    /Reporig Upstream v2/,
  );
  assert.equal(
    fs.readFileSync(
      path.join(vendoredSkillDir, 'scripts', 'upstream-marker.txt'),
      'utf8',
    ),
    'upstream-v2\n',
  );
});

test('CLI error handling returns structured JSON and exits 1 on invalid usage, invalid configs, or malformed fences', (t) => {
  const tempDir = createTempDir(t, 'reporig-e2e-errors-');

  const noCmd = runCli([]);
  assert.equal(noCmd.status, 1);
  assert.equal(noCmd.json?.ok, false);
  assert.match(noCmd.json?.error ?? '', /subcommand/i);

  const badCmd = runCli(['unknown-cmd']);
  assert.equal(badCmd.status, 1);
  assert.equal(badCmd.json?.ok, false);
  assert.match(badCmd.json?.error ?? '', /unknown-cmd/i);

  const badFlag = runCli(['inspect', '--not-a-flag']);
  assert.equal(badFlag.status, 1);
  assert.equal(badFlag.json?.ok, false);

  const badPreset = runCli(['preset', '--id', 'not-a-preset', '--cwd', tempDir]);
  assert.equal(badPreset.status, 1);
  assert.equal(badPreset.json?.ok, false);
  assert.match(badPreset.json?.error ?? '', /Unknown SDLC preset/i);

  const missingValidate = runCli([
    'validate',
    '--config',
    path.join(tempDir, 'missing.json'),
  ]);
  assert.equal(missingValidate.status, 1);
  assert.equal(missingValidate.json?.valid, false);
  assert.equal(missingValidate.json?.config, null);
  assert.ok(Array.isArray(missingValidate.json?.errors));
  assert.ok(missingValidate.json.errors.length > 0);

  const invalidConfigPath = path.join(tempDir, 'invalid.json');
  fs.writeFileSync(
    invalidConfigPath,
    JSON.stringify({ schemaVersion: 1, project: { name: 'x' } }),
    'utf8',
  );
  const badValidate = runCli(['validate', '--config', invalidConfigPath]);
  assert.equal(badValidate.status, 1);
  assert.equal(badValidate.json?.valid, false);
  assert.ok(badValidate.json.errors.length > 0);

  // Malformed fence in AGENTS.md aborts apply cleanly before writing .agents/reporig.json
  const malformedRepo = createTempDir(t, 'reporig-e2e-malformed-');
  const validPreset = runCli(['preset', '--id', 'lightweight', '--cwd', malformedRepo]);
  assert.equal(validPreset.status, 0);
  const extCfgPath = path.join(tempDir, 'valid-lightweight.json');
  fs.writeFileSync(extCfgPath, JSON.stringify(validPreset.json, null, 2), 'utf8');
  fs.writeFileSync(
    path.join(malformedRepo, 'AGENTS.md'),
    '# Broken\n<!-- reporig:start -->\nNo closing fence.\n',
    'utf8',
  );

  const malformedApply = runCli([
    'apply',
    '--cwd',
    malformedRepo,
    '--config',
    extCfgPath,
    '--skip-skills',
  ]);
  assert.equal(malformedApply.status, 1);
  assert.equal(malformedApply.json?.ok, false);
  assert.match(malformedApply.json?.error ?? '', /Malformed reporig fence/i);
  assert.equal(
    fs.existsSync(path.join(malformedRepo, '.agents', 'reporig.json')),
    false,
  );

  // Explicit empty or whitespace --config must fail with CliError rather than falling back to <cwd>/.agents/reporig.json
  const seededRepo = createTempDir(t, 'reporig-e2e-empty-config-flag-');
  fs.mkdirSync(path.join(seededRepo, '.agents'), { recursive: true });
  fs.writeFileSync(
    path.join(seededRepo, '.agents', 'reporig.json'),
    JSON.stringify(validPreset.json, null, 2),
    'utf8',
  );

  for (const blankCfg of ['', '   ']) {
    const emptyCfgApply = runCli([
      'apply',
      '--cwd',
      seededRepo,
      '--config',
      blankCfg,
      '--skip-skills',
    ]);
    assert.equal(emptyCfgApply.status, 1);
    assert.equal(emptyCfgApply.json?.ok, false);
    assert.match(emptyCfgApply.json?.error ?? '', /--config/i);
  }
});

test('apply writes AGENTS.md before syncing skills so an AGENTS.md write error never leaves unrecorded orphaned skills that collision-prefix on retry', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-write-order-');
  const scratchDir = createTempDir(t, 'reporig-e2e-write-order-cfg-');

  const packRepo = createGitFixtureRepo(t, 'orbit-pack', {
    'skills/orbit-check/SKILL.md':
      '---\nname: orbit-check\n---\n# Orbit Check v1\n',
  });

  const presetRes = runCli(['preset', '--id', 'lightweight', '--cwd', targetRepo]);
  assert.equal(presetRes.status, 0);
  const draft = {
    ...presetRes.json,
    skills: {
      packs: [
        {
          source: 'acme/orbit-pack',
          url: packRepo.url,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  };
  const draftPath = path.join(scratchDir, 'draft.json');
  fs.writeFileSync(draftPath, JSON.stringify(draft, null, 2), 'utf8');

  // Seed a read-only AGENTS.md so fs.writeFileSync(AGENTS.md) fails before syncSkillPacks runs
  const agentsPath = path.join(targetRepo, 'AGENTS.md');
  fs.writeFileSync(agentsPath, '# Custom Notes\n', { encoding: 'utf8', mode: 0o444 });
  t.after(() => {
    try {
      fs.chmodSync(agentsPath, 0o644);
    } catch {
      // Ignore cleanup errors if already writable or removed
    }
  });

  const failedApply = runCli(['apply', '--cwd', targetRepo, '--config', draftPath]);
  assert.equal(failedApply.status, 1, 'Expected apply to fail on read-only AGENTS.md');
  assert.equal(failedApply.json?.ok, false);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'orbit-check')),
    false,
    'Expected .agents/skills/orbit-check not to be created when AGENTS.md write fails',
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'reporig.json')),
    false,
  );

  // Restore write permissions and verify retry installs orbit-check cleanly without collision prefixing
  fs.chmodSync(agentsPath, 0o644);
  const retryApply = runCli(['apply', '--cwd', targetRepo, '--config', draftPath]);
  assert.equal(retryApply.status, 0, `Retry apply failed: ${retryApply.stderr}`);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'orbit-check', 'SKILL.md')),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'orbit-pack-orbit-check')),
    false,
    'Expected retry not to collision-prefix orbit-check',
  );
});

test('apply rolls back AGENTS.md, CLAUDE.md, .gitignore, and .agents/references when syncSkillPacks fails on both fresh setup and update mode', (t) => {
  const scratchDir = createTempDir(t, 'reporig-e2e-rollback-cfg-');
  const missingRepoUrl = pathToFileURL(
    path.join(scratchDir, 'does-not-exist.git'),
  ).href;

  // Part A: Fresh setup rollback leaves greenfield repo completely untouched
  const freshRepo = createTempDir(t, 'reporig-e2e-rollback-fresh-');
  const freshGitignore = 'node_modules/\n';
  writeFiles(freshRepo, {
    '.gitignore': freshGitignore,
  });

  const freshPreset = runCli([
    'preset',
    '--id',
    'adversarial-zero-trust',
    '--cwd',
    freshRepo,
  ]);
  assert.equal(freshPreset.status, 0);
  const freshBadDraft = {
    ...freshPreset.json,
    harnesses: ['claude-code', 'antigravity'],
    sdlc: {
      ...freshPreset.json.sdlc,
      e2eTool: 'playwright',
    },
    providers: {
      ...freshPreset.json.providers,
      issues: {
        id: 'linear',
        projectHint: 'Orbit',
        customName: null,
        notes: null,
      },
    },
    skills: {
      packs: [
        {
          source: 'acme/missing-pack',
          url: missingRepoUrl,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  };
  const freshBadDraftPath = path.join(scratchDir, 'fresh-bad-draft.json');
  fs.writeFileSync(freshBadDraftPath, JSON.stringify(freshBadDraft, null, 2), 'utf8');

  const failedFresh = runCli([
    'apply',
    '--cwd',
    freshRepo,
    '--config',
    freshBadDraftPath,
  ]);
  assert.equal(failedFresh.status, 1, 'Expected fresh apply to fail on missing git URL');
  assert.equal(failedFresh.json?.ok, false);
  assert.equal(
    fs.existsSync(path.join(freshRepo, 'AGENTS.md')),
    false,
    'Expected AGENTS.md to be rolled back on fresh setup failure',
  );
  assert.equal(
    fs.existsSync(path.join(freshRepo, 'CLAUDE.md')),
    false,
    'Expected CLAUDE.md to be rolled back on fresh setup failure',
  );
  assert.equal(
    fs.readFileSync(path.join(freshRepo, '.gitignore'), 'utf8'),
    freshGitignore,
    'Expected .gitignore to be restored to original content on fresh setup failure',
  );
  assert.equal(
    fs.existsSync(path.join(freshRepo, '.agents')),
    false,
    'Expected .agents directory to be removed cleanly on fresh setup failure',
  );

  // Part B: Update mode rollback restores prior AGENTS.md, CLAUDE.md, .gitignore, .agents/references, and .agents/reporig.json byte-for-byte
  const existingRepo = createTempDir(t, 'reporig-e2e-rollback-update-');
  const goodPack = createGitFixtureRepo(t, 'good-pack', {
    'skills/good-skill/SKILL.md':
      '---\nname: good-skill\n---\n# Good Skill v1\n',
  });

  const basePreset = runCli(['preset', '--id', 'lightweight', '--cwd', existingRepo]);
  assert.equal(basePreset.status, 0);
  const initialConfig = {
    ...basePreset.json,
    harnesses: ['codex'],
    sdlc: {
      ...basePreset.json.sdlc,
      e2eTool: 'playwright',
    },
    skills: {
      packs: [
        {
          source: 'acme/good-pack',
          url: goodPack.url,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  };
  const initialDraftPath = path.join(scratchDir, 'initial-good.json');
  fs.writeFileSync(initialDraftPath, JSON.stringify(initialConfig, null, 2), 'utf8');

  const initialApply = runCli([
    'apply',
    '--cwd',
    existingRepo,
    '--config',
    initialDraftPath,
  ]);
  assert.equal(initialApply.status, 0, initialApply.stderr);

  // Add an unmanaged custom reference file and capture snapshots before failing update
  const customRefPath = path.join(existingRepo, '.agents', 'references', 'team-notes.md');
  fs.writeFileSync(customRefPath, '# Team Notes\n', 'utf8');

  const beforeAgentsMd = fs.readFileSync(path.join(existingRepo, 'AGENTS.md'), 'utf8');
  const beforeReporigJson = fs.readFileSync(
    path.join(existingRepo, '.agents', 'reporig.json'),
    'utf8',
  );
  const beforePlaywrightRef = fs.readFileSync(
    path.join(existingRepo, '.agents', 'references', 'playwright-e2e.md'),
    'utf8',
  );

  // Attempt an update that enables claude-code + linear + antigravity, disables playwright, and adds a broken pack URL
  const brokenUpdate = {
    ...JSON.parse(beforeReporigJson),
    harnesses: ['claude-code', 'antigravity'],
    sdlc: {
      ...JSON.parse(beforeReporigJson).sdlc,
      e2eTool: 'none',
      prGate: 'local-test-before-pr',
    },
    providers: {
      ...JSON.parse(beforeReporigJson).providers,
      issues: {
        id: 'linear',
        projectHint: 'Core',
        customName: null,
        notes: null,
      },
    },
    skills: {
      packs: [
        ...JSON.parse(beforeReporigJson).skills.packs,
        {
          source: 'acme/broken-pack',
          url: missingRepoUrl,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  };
  const brokenUpdatePath = path.join(scratchDir, 'broken-update.json');
  fs.writeFileSync(brokenUpdatePath, JSON.stringify(brokenUpdate, null, 2), 'utf8');

  // Remove .env* from .gitignore right before broken update to also test .gitignore restoration on update failure
  fs.writeFileSync(path.join(existingRepo, '.gitignore'), 'dist/\n', 'utf8');

  const failedUpdate = runCli([
    'apply',
    '--cwd',
    existingRepo,
    '--config',
    brokenUpdatePath,
  ]);
  assert.equal(failedUpdate.status, 1, 'Expected update apply to fail on broken pack URL');
  assert.equal(failedUpdate.json?.ok, false);

  assert.equal(
    fs.readFileSync(path.join(existingRepo, 'AGENTS.md'), 'utf8'),
    beforeAgentsMd,
    'Expected AGENTS.md restored byte-for-byte on update failure',
  );
  assert.equal(
    fs.existsSync(path.join(existingRepo, 'CLAUDE.md')),
    false,
    'Expected newly created CLAUDE.md removed on update failure',
  );
  assert.equal(
    fs.readFileSync(path.join(existingRepo, '.gitignore'), 'utf8'),
    'dist/\n',
    'Expected .gitignore restored byte-for-byte on update failure',
  );
  assert.equal(
    fs.readFileSync(path.join(existingRepo, '.agents', 'reporig.json'), 'utf8'),
    beforeReporigJson,
    'Expected .agents/reporig.json untouched on update failure',
  );
  assert.equal(
    fs.readFileSync(
      path.join(existingRepo, '.agents', 'references', 'playwright-e2e.md'),
      'utf8',
    ),
    beforePlaywrightRef,
    'Expected pruned playwright-e2e.md restored on update failure',
  );
  assert.equal(
    fs.existsSync(
      path.join(existingRepo, '.agents', 'references', 'linear-antigravity-shim.md'),
    ),
    false,
    'Expected newly written linear-antigravity-shim.md removed on update failure',
  );
  assert.equal(
    fs.existsSync(path.join(existingRepo, '.agents', 'references', 'linear-cli.mjs')),
    false,
    'Expected newly written linear-cli.mjs removed on update failure',
  );
  assert.equal(
    fs.readFileSync(customRefPath, 'utf8'),
    '# Team Notes\n',
    'Expected unmanaged custom reference file preserved on update failure',
  );
  assert.equal(
    fs.existsSync(path.join(existingRepo, '.agents', 'skills', 'good-skill', 'SKILL.md')),
    true,
    'Expected existing vendored skills preserved on update failure',
  );
});

test('preset baseline populates evaluatedUpgrades, respecting setup-time declines, and surfaces later signals', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-baseline-');
  const scratchDir = createTempDir(t, 'reporig-e2e-scratch-');

  writeFiles(targetRepo, {
    'package.json': JSON.stringify(
      {
        name: 'baseline-app',
        version: '0.1.0',
        scripts: {
          build: 'tsc',
        },
        dependencies: {
          react: '^19.0.0',
          'react-dom': '^19.0.0',
        },
      },
      null,
      2,
    ),
    '.gitignore': 'node_modules/\n',
  });

  const presetRes = runCli([
    'preset',
    '--id',
    'spec-driven',
    '--cwd',
    targetRepo,
  ]);
  assert.equal(presetRes.status, 0, `preset failed: ${presetRes.stderr}`);
  assert.ok(presetRes.json, 'Expected JSON output from preset');
  const draft = presetRes.json;

  assert.ok(
    Array.isArray(draft.evaluatedUpgrades),
    'Expected evaluatedUpgrades array in preset output',
  );
  assert.ok(
    draft.evaluatedUpgrades.includes('2026-11-13-decouple-testbotpro'),
    'Expected decouple-testbotpro in baseline evaluatedUpgrades',
  );
  assert.ok(
    draft.evaluatedUpgrades.includes('2026-11-13-neutral-no-em-dashes'),
    'Expected neutral-no-em-dashes in baseline evaluatedUpgrades',
  );
  assert.ok(
    draft.evaluatedUpgrades.includes('2026-11-13-default-harnesses-check'),
    'Expected default-harnesses-check in baseline evaluatedUpgrades',
  );
  assert.ok(
    draft.evaluatedUpgrades.includes('signal:curated-skill:pbakaus/impeccable'),
    'Expected curated-skill signal in baseline evaluatedUpgrades',
  );

  // User declines pbakaus/impeccable during setup
  draft.skills.packs = draft.skills.packs.filter(
    (p) => p.source !== 'pbakaus/impeccable',
  );

  const customDraftPath = path.join(scratchDir, 'custom-draft.json');
  fs.writeFileSync(customDraftPath, JSON.stringify(draft, null, 2), 'utf8');

  const applyRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    customDraftPath,
    '--skip-skills',
  ]);
  assert.equal(applyRes.status, 0, `apply failed: ${applyRes.stderr}`);

  const persistedJson = JSON.parse(
    fs.readFileSync(path.join(targetRepo, '.agents', 'reporig.json'), 'utf8'),
  );
  assert.equal(persistedJson.reporigVersion, REPORIG_VERSION);
  assert.deepEqual(persistedJson.evaluatedUpgrades, draft.evaluatedUpgrades);

  // Immediate check-upgrades reports hasRecommendations: false (setup-time decline respected)
  const checkRes1 = runCli(['check-upgrades', '--cwd', targetRepo]);
  assert.equal(checkRes1.status, 0, `check-upgrades failed: ${checkRes1.stderr}`);
  assert.equal(checkRes1.json?.ok, true);
  assert.equal(checkRes1.json?.hasRecommendations, false);
  assert.equal(checkRes1.json?.vetoItems.length, 0);

  // Later: user adds @playwright/test and a lint script
  const pkgPath = path.join(targetRepo, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.scripts.lint = 'eslint .';
  pkg.devDependencies = {
    '@playwright/test': '^1.50.0',
  };
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

  // check-upgrades now surfaces new signals
  const checkRes2 = runCli(['check-upgrades', '--cwd', targetRepo]);
  assert.equal(checkRes2.status, 0, `check-upgrades failed: ${checkRes2.stderr}`);
  assert.equal(checkRes2.json?.ok, true);
  assert.equal(checkRes2.json?.hasRecommendations, true);
  const vetoIds = checkRes2.json?.vetoItems.map((item) => item.id);
  assert.ok(
    vetoIds.includes('signal:playwright-e2e'),
    'Expected signal:playwright-e2e in vetoItems',
  );
  assert.ok(
    vetoIds.includes('signal:command:lint:npm run lint'),
    'Expected signal:command:lint:npm run lint in vetoItems',
  );
});

test('upgrading a 0.1.0 repo: update-skills preserves version, check-upgrades detects advisories, draft-upgrades drafts changes, apply prunes deprecated skills', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-upgrade-');
  const scratchDir = createTempDir(t, 'reporig-e2e-upgrade-scratch-');

  const selfRepo = createGitFixtureRepo(t, 'reporig-self-upgrade', {
    'skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Reporig Skill v2\n',
    'skills/reporig/scripts/marker.txt': 'v2\n',
  });

  const testbotRepo = createGitFixtureRepo(t, 'testbotpro-fixture', {
    'skills/testbotpro/SKILL.md': '---\nname: testbotpro\n---\n# Testbotpro\n',
  });

  const base010 = buildConfigFromPreset('adversarial-zero-trust', {
    project: {
      name: 'legacy-app',
      packageManager: 'npm',
      commands: {
        install: 'npm install',
        dev: null,
        build: null,
        lint: null,
        typecheck: null,
        testUnit: null,
        testE2e: null,
      },
    },
    harnesses: ['claude-code', 'antigravity'],
    sdlc: {
      writingStyle: {
        noEmDashes: true,
      },
    },
    skills: {
      packs: [
        {
          source: 'timothyjordan/testbotpro',
          url: testbotRepo.url,
          kind: 'custom',
          installedDirs: ['testbotpro'],
          commitSha: testbotRepo.headSha,
          installedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          source: 'timothyjordan/reporig',
          url: selfRepo.url,
          kind: 'custom',
          installedDirs: ['reporig'],
          commitSha: selfRepo.headSha,
          installedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      spinePrecedence: null,
    },
  });
  const config010 = {
    ...base010,
    reporigVersion: '0.1.0',
    updatedAt: '2026-01-01T00:00:00.000Z',
    evaluatedUpgrades: [],
  };

  writeFiles(targetRepo, {
    'package.json': JSON.stringify({ name: 'legacy-app', version: '0.1.0' }, null, 2),
    '.gitignore': 'node_modules/\n',
    'CLAUDE.md': '# Claude\n',
    '.agents/reporig.json': JSON.stringify(config010, null, 2),
    '.agents/skills/testbotpro/SKILL.md': '---\nname: testbotpro\n---\n# Testbotpro\n',
    '.agents/skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Reporig Skill v1\n',
    '.agents/skills/reporig/scripts/marker.txt': 'v1\n',
    '.agents/references/testbotpro-workflow.md': '# Testbotpro Workflow\n',
    'AGENTS.md': '<!-- reporig:start -->\n# Managed Rules\n<!-- reporig:end -->\n',
  });

  // 1. update-skills refreshes reporig while preserving reporigVersion 0.1.0 and evaluatedUpgrades
  const updateRes = runCli([
    'update-skills',
    '--cwd',
    targetRepo,
    '--packs',
    'timothyjordan/reporig',
    '--self-url',
    selfRepo.url,
  ]);
  assert.equal(updateRes.status, 0, `update-skills failed: ${updateRes.stderr}`);
  const postUpdateJson = JSON.parse(
    fs.readFileSync(path.join(targetRepo, '.agents', 'reporig.json'), 'utf8'),
  );
  assert.equal(
    postUpdateJson.reporigVersion,
    '0.1.0',
    'update-skills must preserve reporigVersion 0.1.0',
  );
  assert.deepEqual(
    postUpdateJson.evaluatedUpgrades,
    [],
    'update-skills must leave evaluatedUpgrades empty',
  );
  assert.equal(
    fs.readFileSync(path.join(targetRepo, '.agents', 'skills', 'reporig', 'scripts', 'marker.txt'), 'utf8'),
    'v2\n',
    'Expected reporig skill updated to v2',
  );

  // 2. check-upgrades reports 0.1.0 to current items
  const checkRes = runCli(['check-upgrades', '--cwd', targetRepo]);
  assert.equal(checkRes.status, 0, `check-upgrades failed: ${checkRes.stderr}`);
  assert.equal(checkRes.json?.ok, true);
  assert.equal(checkRes.json?.previousReporigVersion, '0.1.0');
  assert.equal(checkRes.json?.currentReporigVersion, REPORIG_VERSION);
  assert.equal(checkRes.json?.versionChanged, true);
  assert.equal(checkRes.json?.hasRecommendations, true);

  const vetoItemIds = checkRes.json?.vetoItems.map((i) => i.id);
  assert.ok(vetoItemIds.includes('2026-11-13-decouple-testbotpro'));
  assert.ok(vetoItemIds.includes('2026-11-13-neutral-no-em-dashes'));
  assert.ok(vetoItemIds.includes('drift:managed-files'));

  const questionItemIds = checkRes.json?.questionnaireItems.map((i) => i.id);
  assert.ok(questionItemIds.includes('2026-11-13-default-harnesses-check'));

  // 3. draft-upgrades with veto and answer flags writes scratch draft
  const draftOutFile = path.join(scratchDir, 'draft-upgrade.json');
  const draftRes = runCli([
    'draft-upgrades',
    '--cwd',
    targetRepo,
    '--veto',
    '2026-11-13-neutral-no-em-dashes',
    '--answer',
    '2026-11-13-default-harnesses-check=repo-inferred',
    '--out',
    draftOutFile,
  ]);
  assert.equal(draftRes.status, 0, `draft-upgrades failed: ${draftRes.stderr}`);
  assert.equal(draftRes.json?.ok, true);
  assert.equal(draftRes.json?.draftPath, draftOutFile);
  assert.deepEqual(draftRes.json?.vetoedIds, ['2026-11-13-neutral-no-em-dashes']);
  assert.ok(
    draftRes.json?.acceptedVetoIds.includes('2026-11-13-decouple-testbotpro'),
  );
  assert.ok(
    draftRes.json?.acceptedVetoIds.includes('drift:managed-files'),
  );
  assert.equal(draftRes.json?.requiresApply, true);
  assert.equal(draftRes.json?.requiresSkillSync, true);

  const draftedConfig = JSON.parse(fs.readFileSync(draftOutFile, 'utf8'));
  assert.equal(
    draftedConfig.sdlc.writingStyle.noEmDashes,
    true,
    'veto neutral-no-em-dashes must preserve noEmDashes: true',
  );
  assert.equal(
    draftedConfig.skills.packs.some((p) => p.source === 'timothyjordan/testbotpro'),
    false,
    'accepted decouple-testbotpro must remove testbotpro pack',
  );
  assert.deepEqual(
    draftedConfig.harnesses,
    ['claude-code'],
    'answering repo-inferred must set harnesses to inferred list',
  );
  assert.ok(
    draftedConfig.evaluatedUpgrades.includes('2026-11-13-decouple-testbotpro'),
  );
  assert.ok(
    draftedConfig.evaluatedUpgrades.includes('2026-11-13-neutral-no-em-dashes'),
  );
  assert.ok(
    draftedConfig.evaluatedUpgrades.includes('2026-11-13-default-harnesses-check'),
  );

  // 4. apply stamps REPORIG_VERSION and prunes testbotpro files
  const applyRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftOutFile,
  ]);
  assert.equal(applyRes.status, 0, `apply failed: ${applyRes.stderr}`);

  const finalConfig = JSON.parse(
    fs.readFileSync(path.join(targetRepo, '.agents', 'reporig.json'), 'utf8'),
  );
  assert.equal(finalConfig.reporigVersion, REPORIG_VERSION);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'skills', 'testbotpro')),
    false,
    'Expected .agents/skills/testbotpro pruned',
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'references', 'testbotpro-workflow.md')),
    false,
    'Expected .agents/references/testbotpro-workflow.md pruned',
  );

  const followUpCheck = runCli(['check-upgrades', '--cwd', targetRepo]);
  assert.equal(followUpCheck.status, 0);
  assert.equal(followUpCheck.json?.ok, true);
  assert.equal(followUpCheck.json?.hasRecommendations, false);
  assert.deepEqual(followUpCheck.json?.vetoItems, []);
  assert.deepEqual(followUpCheck.json?.questionnaireItems, []);
});

test('ack-upgrades leaves repo files untouched byte-for-byte while persisting evaluatedUpgrades and version stamp', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-ack-');

  const baseAck = buildConfigFromPreset('adversarial-zero-trust', {
    project: {
      name: 'ack-app',
      packageManager: 'npm',
      commands: {
        install: 'npm install',
        dev: null,
        build: null,
        lint: null,
        typecheck: null,
        testUnit: null,
        testE2e: null,
      },
    },
    harnesses: ['claude-code'],
  });
  const config010 = {
    ...baseAck,
    reporigVersion: '0.1.0',
    updatedAt: '2026-01-01T00:00:00.000Z',
    evaluatedUpgrades: [],
  };

  const initialAgentsMd = '# Title\n\n<!-- reporig:start -->\n# Managed Rules\n<!-- reporig:end -->\n';
  writeFiles(targetRepo, {
    'package.json': JSON.stringify({ name: 'ack-app', version: '0.1.0' }, null, 2),
    '.gitignore': 'node_modules/\n',
    'AGENTS.md': initialAgentsMd,
    '.agents/reporig.json': JSON.stringify(config010, null, 2),
  });

  const ackRes = runCli(['ack-upgrades', '--cwd', targetRepo]);
  assert.equal(ackRes.status, 0, `ack-upgrades failed: ${ackRes.stderr}`);
  assert.equal(ackRes.json?.ok, true);
  assert.equal(ackRes.json?.reporigVersion, REPORIG_VERSION);
  assert.ok(Array.isArray(ackRes.json?.addedEvaluatedIds));
  assert.ok(ackRes.json?.addedEvaluatedIds.length > 0);

  const afterAgentsMd = fs.readFileSync(path.join(targetRepo, 'AGENTS.md'), 'utf8');
  assert.equal(
    afterAgentsMd,
    initialAgentsMd,
    'ack-upgrades must leave AGENTS.md untouched byte-for-byte',
  );

  const afterConfig = JSON.parse(
    fs.readFileSync(path.join(targetRepo, '.agents', 'reporig.json'), 'utf8'),
  );
  assert.equal(afterConfig.reporigVersion, REPORIG_VERSION);
  assert.deepEqual(afterConfig.evaluatedUpgrades, ackRes.json?.evaluatedUpgrades);

  const followUpCheck = runCli(['check-upgrades', '--cwd', targetRepo]);
  assert.equal(followUpCheck.status, 0);
  assert.equal(followUpCheck.json?.ok, true);
  assert.deepEqual(followUpCheck.json?.pendingEvaluatedIds, []);
});

test('CLI error handling for draft-upgrades scratch path and check-upgrades malformed fence', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-guards-');

  const baseGuards = buildConfigFromPreset('adversarial-zero-trust', {
    project: {
      name: 'guards-app',
      packageManager: 'npm',
      commands: {
        install: 'npm install',
        dev: null,
        build: null,
        lint: null,
        typecheck: null,
        testUnit: null,
        testE2e: null,
      },
    },
    harnesses: ['claude-code'],
  });
  const validConfig = {
    ...baseGuards,
    reporigVersion: REPORIG_VERSION,
    updatedAt: '2026-01-01T00:00:00.000Z',
    evaluatedUpgrades: [],
  };

  const initialReporigJson = `${JSON.stringify(validConfig, null, 2)}\n`;
  writeFiles(targetRepo, {
    'package.json': JSON.stringify({ name: 'guards-app' }, null, 2),
    '.gitignore': 'node_modules/\n',
    'AGENTS.md': '<!-- reporig:start -->\n# Rules\n<!-- reporig:end -->\n',
    '.agents/reporig.json': initialReporigJson,
  });

  // 1. draft-upgrades --out pointing to .agents/reporig.json is rejected
  const badOutPath = path.join(targetRepo, '.agents', '..', '.agents', 'reporig.json');
  const draftErrRes = runCli([
    'draft-upgrades',
    '--cwd',
    targetRepo,
    '--out',
    badOutPath,
  ]);
  assert.equal(draftErrRes.status, 1);
  assert.equal(draftErrRes.json?.ok, false);
  assert.equal(
    fs.readFileSync(path.join(targetRepo, '.agents', 'reporig.json'), 'utf8'),
    initialReporigJson,
    'Expected .agents/reporig.json untouched when --out equals reporig.json',
  );

  // 2. check-upgrades exits 1 with ok: false when AGENTS.md has unclosed fence
  writeFiles(targetRepo, {
    'AGENTS.md': '# Header\n<!-- reporig:start -->\nUnclosed managed content\n',
  });
  const unclosedFenceRes = runCli(['check-upgrades', '--cwd', targetRepo]);
  assert.equal(unclosedFenceRes.status, 1);
  assert.equal(unclosedFenceRes.json?.ok, false);
});

test('cli.mjs and cli-e2e.test.mjs contain zero em dashes and zero spaced hyphens', () => {
  const files = [
    CLI_PATH,
    path.join(REPO_ROOT, 'tests', 'cli-e2e.test.mjs'),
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
