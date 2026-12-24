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
      ...(options.env ?? {}),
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
  assert.deepEqual(draft.harnesses, []);
  assert.equal(draft.providers.issues.includeCliFallback, false);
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
      'cloudflare/security-audit-skill',
      'blader/humanizer',
      'pbakaus/impeccable',
      'emilkowalski/skills',
      'addyosmani/web-quality-skills',
      'timothyjordan/a14y',
      'timothyjordan/testbotpro',
      'currents-dev/playwright-best-practices-skill',
      'vercel-labs/agent-skills#writing-guidelines',
      'vercel-labs/agent-skills#react-web',
    ],
  );

  // 3. Customize draft to use local git skill repos + linear with includeCliFallback, validate, dry-run, then apply
  draft.providers.issues = {
    id: 'linear',
    projectHint: 'Portal Core',
    includeCliFallback: true,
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
      includePaths: ['SKILL.md'],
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
  assert.deepEqual(dryRunRes.json.skills.plannedPacks[1].includePaths, ['SKILL.md']);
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
  assert.match(agentsMdContent, /linear-cli-shim\.md/);
  assert.match(agentsMdContent, /`acme\/spec-oracle`/);
  assert.doesNotMatch(agentsMdContent, /testbotpro-workflow\.md/);
  assert.match(agentsMdContent, /playwright-e2e\.md/);

  assert.equal(
    fs.readFileSync(path.join(targetRepo, 'CLAUDE.md'), 'utf8'),
    '@AGENTS.md\n',
  );

  const refsDir = path.join(targetRepo, '.agents', 'references');
  assert.equal(
    fs.existsSync(path.join(refsDir, 'linear-cli-shim.md')),
    true,
  );
  assert.equal(fs.existsSync(path.join(refsDir, 'linear-cli.mjs')), true);
  assert.equal(fs.existsSync(path.join(refsDir, 'testbotpro-workflow.md')), false);
  assert.equal(fs.existsSync(path.join(refsDir, 'playwright-e2e.md')), true);
  assert.equal(fs.existsSync(path.join(refsDir, 'spine-precedence.md')), false);

  const skillsDir = path.join(targetRepo, '.agents', 'skills');
  const claudeSkillsLink = path.join(targetRepo, '.claude', 'skills');
  assert.equal(fs.lstatSync(claudeSkillsLink).isSymbolicLink(), true);
  assert.equal(fs.readlinkSync(claudeSkillsLink), '../.agents/skills');
  assert.equal(
    fs.existsSync(path.join(claudeSkillsLink, 'spec-oracle', 'SKILL.md')),
    true,
  );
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
    [
      'obra/superpowers',
      'cloudflare/security-audit-skill',
      'blader/humanizer',
      'vercel-labs/agent-skills#writing-guidelines',
      'astral-sh/agent-plugins',
    ],
  );

  // Apply with --skip-skills: CLAUDE.md is universally written, while neither .agents/skills nor .claude/skills dangling symlink is created
  const cfg = {
    ...pyPreset.json,
  };
  const cfgPath = path.join(pyRepo, '.agents', 'reporig.json');
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf8');

  const applySkip = runCli(['apply', '--cwd', pyRepo, '--skip-skills']);
  assert.equal(applySkip.status, 0, `apply --skip-skills failed: ${applySkip.stderr}`);
  assert.equal(applySkip.json.agentsMd.appendedToUnfencedFile, true);
  assert.equal(applySkip.json.claudeMd.written, true);
  assert.equal(applySkip.json.skills.skipped, true);
  assert.equal(applySkip.json.gitignoreUpdated, true);
  assert.equal(
    fs.readFileSync(path.join(pyRepo, 'CLAUDE.md'), 'utf8'),
    '@AGENTS.md\n',
  );
  assert.equal(fs.existsSync(path.join(pyRepo, '.agents', 'skills')), false);
  assert.throws(
    () => fs.lstatSync(path.join(pyRepo, '.claude', 'skills')),
    'Expected apply --skip-skills without .agents/skills not to create dangling .claude/skills symlink',
  );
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
  assert.equal(pyAzPreset.json.sdlc.prGate, 'pr-with-test-plan');

  // Pure backend/CLI repo picking adversarial-zero-trust-pr adapts e2eTool to 'none' while preserving pr-green-then-test
  const pyAzPrPreset = runCli([
    'preset',
    '--id',
    'adversarial-zero-trust-pr',
    '--cwd',
    pyRepo,
  ]);
  assert.equal(pyAzPrPreset.status, 0);
  assert.equal(pyAzPrPreset.json.sdlc.preset, 'adversarial-zero-trust-pr');
  assert.equal(pyAzPrPreset.json.sdlc.prGate, 'pr-green-then-test');
  assert.equal(pyAzPrPreset.json.sdlc.prGateCustom, null);
  assert.equal(pyAzPrPreset.json.sdlc.e2eTool, 'none');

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

  // Verify preset always emits universal harnesses: [] regardless of repo-local editor files
  const markerRepo = createTempDir(t, 'reporig-e2e-harness-markers-');
  writeFiles(markerRepo, {
    '.cursor/rules/general.mdc': '# Cursor Rule\n',
    '.github/copilot-instructions.md': '# Copilot Rule\n',
  });
  const markerPreset = runCli(['preset', '--id', 'lightweight', '--cwd', markerRepo]);
  assert.equal(markerPreset.status, 0);
  assert.deepEqual(markerPreset.json.harnesses, []);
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
  assert.equal(
    fs.existsSync(path.join(freshRepo, '.claude')),
    false,
    'Expected .claude directory not to be left behind on fresh setup failure',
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

  // Add an unmanaged custom reference file and custom CLAUDE.md note, then capture snapshots before failing update
  const customRefPath = path.join(existingRepo, '.agents', 'references', 'team-notes.md');
  fs.writeFileSync(customRefPath, '# Team Notes\n', 'utf8');
  fs.writeFileSync(
    path.join(existingRepo, 'CLAUDE.md'),
    '# Custom Claude Notes Without Bridge\n',
    'utf8',
  );

  const beforeAgentsMd = fs.readFileSync(path.join(existingRepo, 'AGENTS.md'), 'utf8');
  const beforeClaudeMd = fs.readFileSync(path.join(existingRepo, 'CLAUDE.md'), 'utf8');
  const beforeReporigJson = fs.readFileSync(
    path.join(existingRepo, '.agents', 'reporig.json'),
    'utf8',
  );
  const beforePlaywrightRef = fs.readFileSync(
    path.join(existingRepo, '.agents', 'references', 'playwright-e2e.md'),
    'utf8',
  );

  // Attempt an update that enables linear + includeCliFallback, disables playwright, and adds a broken pack URL
  const brokenUpdate = {
    ...JSON.parse(beforeReporigJson),
    harnesses: [],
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
        includeCliFallback: true,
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
    fs.readFileSync(path.join(existingRepo, 'CLAUDE.md'), 'utf8'),
    beforeClaudeMd,
    'Expected CLAUDE.md restored byte-for-byte on update failure',
  );
  assert.equal(
    fs.readlinkSync(path.join(existingRepo, '.claude', 'skills')),
    '../.agents/skills',
    'Expected .claude/skills symlink preserved on update failure',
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
      path.join(existingRepo, '.agents', 'references', 'linear-cli-shim.md'),
    ),
    false,
    'Expected newly written linear-cli-shim.md removed on update failure',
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

  // Case C: apply --skip-skills creates .claude/skills symlink and rolls back .claude when persisting .agents/reporig.json fails, and dry-run flags .claude/** ESLint ignore on copy mirrors
  const bridgeRollbackRepo = createTempDir(t, 'reporig-cli-bridge-rollback-');
  writeFiles(bridgeRollbackRepo, {
    '.agents/skills/reporig/SKILL.md': '---\nname: reporig\n---\n# Reporig\n',
    '.agents/reporig.json': beforeReporigJson,
    'eslint.config.mjs': 'export default [{ ignores: [".agents/**"] }];\n',
  });
  const lockedReporigJson = path.join(bridgeRollbackRepo, '.agents', 'reporig.json');
  fs.chmodSync(lockedReporigJson, 0o444);
  t.after(() => {
    try {
      fs.chmodSync(lockedReporigJson, 0o644);
    } catch {
      // Ignore cleanup chmod error
    }
  });

  if (process.getuid?.() !== 0) {
    const validSkipDraft = {
      ...JSON.parse(beforeReporigJson),
      skills: { packs: [], spinePrecedence: null },
    };
    const validSkipDraftPath = path.join(scratchDir, 'valid-skip-draft.json');
    fs.writeFileSync(
      validSkipDraftPath,
      JSON.stringify(validSkipDraft, null, 2),
      'utf8',
    );
    const failedPersist = runCli([
      'apply',
      '--cwd',
      bridgeRollbackRepo,
      '--config',
      validSkipDraftPath,
      '--skip-skills',
    ]);
    assert.equal(failedPersist.status, 1);
    assert.equal(
      fs.existsSync(path.join(bridgeRollbackRepo, '.claude')),
      false,
      'Expected newly created .claude/skills and .claude rolled back when persisting .agents/reporig.json fails',
    );
    assert.equal(
      fs.existsSync(path.join(bridgeRollbackRepo, 'AGENTS.md')),
      false,
    );
    assert.equal(
      fs.existsSync(path.join(bridgeRollbackRepo, 'CLAUDE.md')),
      false,
    );
  }

  fs.chmodSync(lockedReporigJson, 0o644);
  writeFiles(bridgeRollbackRepo, {
    '.claude/skills/.reporig-mirror': 'reporig-managed-mirror\n',
  });
  const mirrorDryRun = runCli([
    'apply',
    '--cwd',
    bridgeRollbackRepo,
    '--dry-run',
    '--skip-skills',
  ]);
  assert.equal(mirrorDryRun.status, 0);
  assert.match(mirrorDryRun.json.eslintWarning ?? '', /\.claude\/\*\*/);
});

test('E2E profiles lifecycle: list, match, save, overwrite, cross-repo draft with e2eTool adaptation, and delete', (t) => {
  const profilesDir = createTempDir(t, 'reporig-e2e-profiles-home-');
  const profilesPath = path.join(profilesDir, 'reporig', 'profiles.json');
  const env = { REPORIG_PROFILES_PATH: profilesPath };

  const webRepo = createTempDir(t, 'reporig-e2e-profiles-web-');
  const pyRepo = createTempDir(t, 'reporig-e2e-profiles-py-');
  const scratchDir = createTempDir(t, 'reporig-e2e-profiles-scratch-');

  writeFiles(webRepo, {
    'package.json': JSON.stringify(
      {
        name: 'portal-web',
        version: '0.1.0',
        scripts: {
          dev: 'vite',
          build: 'vite build',
          'test:unit': 'vitest run',
          'test:e2e': 'playwright test',
        },
        dependencies: { react: '^19.0.0' },
        devDependencies: { '@playwright/test': '^1.50.0' },
      },
      null,
      2,
    ),
    'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
    'playwright.config.ts': 'export default {};\n',
    '.github/workflows/ci.yml': 'name: CI\non: [push]\n',
    'src/App.tsx': 'export const App = () => null;\n',
  });

  writeFiles(pyRepo, {
    'pyproject.toml': [
      '[project]',
      'name = "py-worker"',
      'version = "0.1.0"',
      '',
      '[tool.uv]',
      'dev-dependencies = ["pytest", "ruff"]',
    ].join('\n'),
    'uv.lock': 'version = 1\n',
    'tests/test_worker.py': 'def test_ok():\n    assert True\n',
  });

  // 1. profiles list on missing file exits 0 without creating profiles.json
  const emptyList = runCli(['profiles', 'list'], { env });
  assert.equal(emptyList.status, 0, `profiles list failed: ${emptyList.stderr}`);
  assert.deepEqual(emptyList.json, {
    ok: true,
    profilesPath,
    exists: false,
    profiles: [],
  });
  assert.equal(fs.existsSync(profilesPath), false);

  // 2. Rig webRepo with Linear + protectedPaths + Playwright
  const webPreset = runCli(['preset', '--id', 'adversarial-zero-trust', '--cwd', webRepo], { env });
  assert.equal(webPreset.status, 0);

  const webDraft = {
    ...webPreset.json,
    project: {
      ...webPreset.json.project,
      description: 'Portal web app.',
    },
    harnesses: ['claude-code', 'antigravity'],
    sdlc: {
      ...webPreset.json.sdlc,
      prGate: 'local-test-before-pr',
      e2eTool: 'playwright',
      autonomy: {
        ...webPreset.json.sdlc.autonomy,
        protectedPaths: ['src/gen/**'],
      },
    },
    providers: {
      ...webPreset.json.providers,
      issues: {
        id: 'linear',
        projectHint: 'portal',
        customName: null,
        notes: null,
      },
    },
  };
  const webDraftPath = path.join(scratchDir, 'web-draft.json');
  fs.writeFileSync(webDraftPath, JSON.stringify(webDraft, null, 2), 'utf8');

  const webApply = runCli(
    ['apply', '--cwd', webRepo, '--config', webDraftPath, '--skip-skills'],
    { env },
  );
  assert.equal(webApply.status, 0);
  const webReporigJson = path.join(webRepo, '.agents', 'reporig.json');

  // 3. profiles match before saving reports matched: false
  const unmatched = runCli(
    ['profiles', 'match', '--config', webReporigJson, '--cwd', webRepo],
    { env },
  );
  assert.equal(unmatched.status, 0);
  assert.equal(unmatched.json?.matched, false);
  assert.equal(unmatched.json?.matchedProfile, null);
  assert.equal(unmatched.json?.profileCount, 0);

  // 4. profiles save creates profiles.json, strips protectedPaths & commitSha, and blocks duplicate save without --overwrite
  const saved = runCli(
    ['profiles', 'save', '--name', 'personal', '--config', webReporigJson],
    { env },
  );
  assert.equal(saved.status, 0, `profiles save failed: ${saved.stderr}`);
  assert.equal(saved.json?.ok, true);
  assert.equal(saved.json?.overwritten, false);
  assert.equal(saved.json?.profile?.name, 'personal');
  assert.equal(
    Object.hasOwn(saved.json.profile.preferences.sdlc.autonomy, 'protectedPaths'),
    false,
  );

  const dupSave = runCli(
    ['profiles', 'save', '--name', 'personal', '--config', webReporigJson],
    { env },
  );
  assert.equal(dupSave.status, 1);
  assert.equal(dupSave.json?.ok, false);

  const overwriteSave = runCli(
    ['profiles', 'save', '--name', 'personal', '--config', webReporigJson, '--overwrite'],
    { env },
  );
  assert.equal(overwriteSave.status, 0);
  assert.equal(overwriteSave.json?.overwritten, true);

  // 5. profiles match on webRepo now reports matched: true ("personal")
  const webMatch = runCli(
    ['profiles', 'match', '--config', webReporigJson, '--cwd', webRepo],
    { env },
  );
  assert.equal(webMatch.status, 0);
  assert.equal(webMatch.json?.matched, true);
  assert.equal(webMatch.json?.matchedProfile, 'personal');
  assert.equal(webMatch.json?.profileCount, 1);

  // 6. On pyRepo (no Playwright, no frontend UI), profiles draft adapts e2eTool -> 'none' and flags projectHint
  const pyDraftRes = runCli(
    ['profiles', 'draft', '--name', 'personal', '--cwd', pyRepo],
    { env },
  );
  assert.equal(pyDraftRes.status, 0, `profiles draft failed: ${pyDraftRes.stderr}`);
  assert.equal(pyDraftRes.json?.ok, true);
  assert.equal(pyDraftRes.json?.config?.project?.name, 'py-worker');
  assert.equal(pyDraftRes.json?.config?.project?.packageManager, 'uv');
  assert.equal(pyDraftRes.json?.config?.project?.commands?.testUnit, 'uv run pytest');
  assert.equal(pyDraftRes.json?.config?.sdlc?.e2eTool, 'none');
  assert.deepEqual(pyDraftRes.json?.config?.sdlc?.autonomy?.protectedPaths, []);
  assert.deepEqual(pyDraftRes.json?.confirmationsNeeded, ['providers.issues.projectHint']);

  // 7. Apply pyRepo draft with updated projectHint ('py-worker') and verify profiles match --cwd pyRepo STILL matches 'personal'
  const pyCustomized = {
    ...pyDraftRes.json.config,
    project: {
      ...pyDraftRes.json.config.project,
      description: 'Python background worker.',
    },
    providers: {
      ...pyDraftRes.json.config.providers,
      issues: {
        ...pyDraftRes.json.config.providers.issues,
        projectHint: 'py-worker',
      },
    },
  };
  const pyDraftPath = path.join(scratchDir, 'py-draft.json');
  fs.writeFileSync(pyDraftPath, JSON.stringify(pyCustomized, null, 2), 'utf8');

  const pyApply = runCli(
    ['apply', '--cwd', pyRepo, '--config', pyDraftPath, '--skip-skills'],
    { env },
  );
  assert.equal(pyApply.status, 0);

  const pyReporigJson = path.join(pyRepo, '.agents', 'reporig.json');
  const pyMatch = runCli(
    ['profiles', 'match', '--config', pyReporigJson, '--cwd', pyRepo],
    { env },
  );
  assert.equal(pyMatch.status, 0);
  assert.equal(pyMatch.json?.matched, true);
  assert.equal(pyMatch.json?.matchedProfile, 'personal');

  // 8. Different workflow preset reports matched: false, saves as second profile 'oss', and deletes cleanly
  const ossPreset = runCli(['preset', '--id', 'lightweight', '--cwd', pyRepo], { env });
  assert.equal(ossPreset.status, 0);
  const ossCfgPath = path.join(scratchDir, 'oss.json');
  fs.writeFileSync(ossCfgPath, JSON.stringify(ossPreset.json, null, 2), 'utf8');

  const ossMatch = runCli(['profiles', 'match', '--config', ossCfgPath, '--cwd', pyRepo], { env });
  assert.equal(ossMatch.status, 0);
  assert.equal(ossMatch.json?.matched, false);

  const ossSave = runCli(
    ['profiles', '--action', 'save', '--name', 'oss', '--config', ossCfgPath],
    { env },
  );
  assert.equal(ossSave.status, 0);

  const twoList = runCli(['profiles', 'list'], { env });
  assert.equal(twoList.status, 0);
  assert.deepEqual(
    twoList.json?.profiles.map((p) => p.name),
    ['oss', 'personal'],
  );

  const delRes = runCli(['profiles', 'delete', '--name', 'oss'], { env });
  assert.equal(delRes.status, 0);
  assert.deepEqual(delRes.json?.remainingProfiles, ['personal']);
});

test('profiles CLI error handling and strict repo-only isolation when REPORIG_PROFILES_PATH is corrupted', (t) => {
  const tempDir = createTempDir(t, 'reporig-e2e-profiles-err-');
  const repoDir = createTempDir(t, 'reporig-e2e-profiles-iso-repo-');
  const corruptedProfilesPath = path.join(tempDir, 'corrupted-profiles.json');
  fs.writeFileSync(corruptedProfilesPath, '{not-valid-json', 'utf8');
  const env = { REPORIG_PROFILES_PATH: corruptedProfilesPath };

  // Existing repo-scoped subcommands never read or modify REPORIG_PROFILES_PATH
  const inspectRes = runCli(['inspect', '--cwd', repoDir], { env });
  assert.equal(inspectRes.status, 0);

  const presetRes = runCli(['preset', '--id', 'lightweight', '--cwd', repoDir], { env });
  assert.equal(presetRes.status, 0);
  const cfgPath = path.join(tempDir, 'valid.json');
  fs.writeFileSync(cfgPath, JSON.stringify(presetRes.json, null, 2), 'utf8');

  const validateRes = runCli(['validate', '--config', cfgPath], { env });
  assert.equal(validateRes.status, 0);

  const applyRes = runCli(
    ['apply', '--cwd', repoDir, '--config', cfgPath, '--skip-skills'],
    { env },
  );
  assert.equal(applyRes.status, 0);
  assert.equal(
    fs.readFileSync(corruptedProfilesPath, 'utf8'),
    '{not-valid-json',
    'Expected apply not to touch REPORIG_PROFILES_PATH',
  );

  // Explicit profiles commands fail cleanly with exit 1 on corrupted profiles.json or invalid args
  const missingAction = runCli(['profiles'], { env });
  assert.equal(missingAction.status, 1);
  assert.match(missingAction.json?.error ?? '', /Missing required profiles action/i);

  const badAction = runCli(['profiles', 'unknown'], { env });
  assert.equal(badAction.status, 1);
  assert.match(badAction.json?.error ?? '', /Unknown profiles action/i);

  const corruptedList = runCli(['profiles', 'list'], { env });
  assert.equal(corruptedList.status, 1);
  assert.match(corruptedList.json?.error ?? '', /Invalid JSON in profiles file/i);

  const missingNameDraft = runCli(['profiles', 'draft', '--cwd', repoDir], { env });
  assert.equal(missingNameDraft.status, 1);
  assert.match(missingNameDraft.json?.error ?? '', /--name/i);

  const missingCfgMatch = runCli(['profiles', 'match'], { env });
  assert.equal(missingCfgMatch.status, 1);
  assert.match(missingCfgMatch.json?.error ?? '', /--config/i);

  const reservedSave = runCli(['profiles', 'save', '--name', '__proto__', '--config', cfgPath]);
  assert.equal(reservedSave.status, 1);
  assert.match(reservedSave.json?.error ?? '', /reserved/i);

  const cleanProfilesPath = path.join(tempDir, 'clean-profiles.json');
  const fakeSecret = `gh${'p_'}1234567890abcdef1234567890`;
  const secretCfgPath = path.join(tempDir, 'secret.json');
  fs.writeFileSync(
    secretCfgPath,
    JSON.stringify(
      {
        ...presetRes.json,
        project: { ...presetRes.json.project, description: fakeSecret },
      },
      null,
      2,
    ),
    'utf8',
  );
  const secretSave = runCli([
    'profiles',
    'save',
    '--name',
    'leaked',
    '--config',
    secretCfgPath,
    '--profiles-file',
    cleanProfilesPath,
  ]);
  assert.equal(secretSave.status, 1);
  assert.equal(secretSave.json?.ok, false);
  assert.match(
    `${secretSave.json?.error ?? ''} ${(secretSave.json?.errors ?? []).join(' ')}`,
    /Secret or API token/i,
  );
  assert.equal(fs.existsSync(cleanProfilesPath), false);
});

test('E2E brownfield lifecycle: inspect -> preset -> apply --dry-run -> apply -> offline prune and claude.md normalization', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-brownfield-');
  const scratchDir = createTempDir(t, 'reporig-e2e-brownfield-scratch-');

  const externalTargetDir = createTempDir(t, 'reporig-e2e-bf-ext-link-');
  const externalCursorRuleTarget = path.join(externalTargetDir, 'shared-cursorrules.md');
  fs.writeFileSync(externalCursorRuleTarget, '# Shared External Cursor Rules\n', 'utf8');

  writeFiles(targetRepo, {
    'package.json': JSON.stringify(
      {
        name: 'legacy-billing-service',
        version: '1.2.0',
        scripts: {
          lint: 'eslint .',
          test: 'node --test',
        },
      },
      null,
      2,
    ),
    'package-lock.json': '{"lockfileVersion":3}\n',
    'agents.md': '# Legacy Billing Agents\n\nKeep domain invariants intact.\n',
    'CLAUDE.md': '# Legacy Claude Instructions\n\nAlways run npm test before commits.\n',
    '.cursor/rules/legacy.mdc': '---\ndescription: legacy cursor rule\n---\nPrefer ESM.\n',
    '.github/copilot-instructions.md': '# Copilot Legacy Rules\n\nUse strict assertions.\n',
    'skills-lock.json': JSON.stringify(
      {
        version: 1,
        skills: {
          brainstorming: {
            source: 'obra/superpowers',
            sourceType: 'github',
          },
        },
      },
      null,
      2,
    ),
    '.agents/skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Stale Brainstorming v0\n',
    '.agents/skills/my-custom/SKILL.md':
      '---\nname: my-custom\n---\n# My Custom Repo Skill\n',
    '.claude/skills/claude-custom/SKILL.md':
      '---\nname: claude-custom\n---\n# Claude Custom Repo Skill\n',
  });
  // Make .cursorrules a symlink to an external file to verify symlink-safe legacy cleanup
  fs.symlinkSync(externalCursorRuleTarget, path.join(targetRepo, '.cursorrules'));

  const obraRepo = createGitFixtureRepo(t, 'superpowers', {
    'skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\n---\n# Brainstorming Upstream v1\n',
    'skills/test-driven-development/SKILL.md':
      '---\nname: test-driven-development\n---\n# TDD Upstream v1\n',
  });

  // 1. inspect detects full brownfield footprint, lowercase agents.md, obra/superpowers, and both custom skills
  const inspectRes = runCli(['inspect', '--cwd', targetRepo]);
  assert.equal(inspectRes.status, 0, `inspect failed: ${inspectRes.stderr}`);
  assert.equal(inspectRes.json.mode, 'setup');
  assert.equal(inspectRes.json.brownfield.hasFootprint, true);
  assert.equal(
    inspectRes.json.brownfield.instructionFiles.agentsMd.filename,
    'agents.md',
  );
  assert.equal(
    inspectRes.json.brownfield.instructionFiles.claudeMd.filename,
    'CLAUDE.md',
  );
  assert.equal(
    inspectRes.json.brownfield.instructionFiles.claudeMd.isBridgeOnly,
    false,
  );
  assert.deepEqual(
    inspectRes.json.brownfield.skills.recognizedPacks.map((p) => p.source),
    ['obra/superpowers'],
  );
  assert.deepEqual(inspectRes.json.brownfield.skills.customSkills, [
    { name: 'claude-custom', locations: ['.claude/skills'] },
    { name: 'my-custom', locations: ['.agents/skills'] },
  ]);

  // 2. preset emits universal harnesses: [] even in brownfield repos
  const presetRes = runCli(['preset', '--id', 'spec-driven', '--cwd', targetRepo]);
  assert.equal(presetRes.status, 0, `preset failed: ${presetRes.stderr}`);
  assert.deepEqual(presetRes.json.harnesses, []);

  const draft = {
    ...presetRes.json,
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: obraRepo.url,
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  };
  const draftPath = path.join(scratchDir, 'brownfield-draft.json');
  fs.writeFileSync(draftPath, JSON.stringify(draft, null, 2), 'utf8');

  const headerPath = path.join(scratchDir, 'reconciled-header.md');
  const reconciledHeaderText = [
    '# AGENTS.md',
    '',
    '## This project',
    '',
    '**legacy-billing-service**: Billing domain service keeping ledger invariants intact.',
    '',
    '| Action | Command |',
    '|---|---|',
    '| Install | `npm install` |',
    '| Lint | `npm run lint` |',
    '| Unit tests | `npm test` |',
  ].join('\n');
  fs.writeFileSync(headerPath, `${reconciledHeaderText}\n`, 'utf8');

  const brownfieldFlags = [
    '--non-managed-header',
    headerPath,
    '--replace-claude-md',
    '--adopt-skills',
    'all',
    '--migrate-claude-skills',
    'all',
    '--prune-skills',
    'old-unused',
    '--remove-legacy-files',
    '.cursorrules,.cursor/rules/legacy.mdc,skills-lock.json',
  ];

  // 3. apply --dry-run mutates zero files and previews all brownfield operations
  const dryRunRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    ...brownfieldFlags,
    '--dry-run',
  ]);
  assert.equal(
    dryRunRes.status,
    0,
    `dry-run failed: ${dryRunRes.json?.error || dryRunRes.stderr}`,
  );
  assert.equal(dryRunRes.json.ok, true);
  assert.equal(dryRunRes.json.dryRun, true);
  assert.equal(dryRunRes.json.agentsMd.reconciledNonManagedHeader, true);
  assert.equal(dryRunRes.json.agentsMd.wouldNormalizeCaseFrom, 'agents.md');
  assert.equal(dryRunRes.json.agentsMd.appendedToUnfencedFile, false);
  assert.equal(dryRunRes.json.claudeMd.replacedExisting, true);
  assert.equal(dryRunRes.json.claudeMd.wouldNormalizeCaseFrom, null);
  assert.equal(dryRunRes.json.skills.adoptSkills, 'all');
  assert.deepEqual(dryRunRes.json.skills.wouldAdoptDirs, ['brainstorming']);
  assert.deepEqual(dryRunRes.json.skills.wouldMigrateClaudeDirs, ['claude-custom']);
  assert.deepEqual(dryRunRes.json.skills.wouldPruneDirs, []);
  assert.deepEqual(dryRunRes.json.legacyFilesWouldRemove, [
    '.cursor/rules/legacy.mdc',
    '.cursorrules',
    'skills-lock.json',
  ]);

  // Verify zero disk mutations after --dry-run
  assert.equal(fs.readdirSync(targetRepo).includes('agents.md'), true);
  assert.equal(fs.readdirSync(targetRepo).includes('AGENTS.md'), false);
  assert.match(
    fs.readFileSync(path.join(targetRepo, 'CLAUDE.md'), 'utf8'),
    /Legacy Claude Instructions/,
  );
  assert.equal(fs.lstatSync(path.join(targetRepo, '.cursorrules')).isSymbolicLink(), true);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.cursor', 'rules', 'legacy.mdc')),
    true,
  );
  assert.equal(fs.existsSync(path.join(targetRepo, 'skills-lock.json')), true);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.claude', 'skills', 'claude-custom', 'SKILL.md')),
    true,
  );

  // 4. Live apply normalizes AGENTS.md case, reconciles header, replaces CLAUDE.md, adopts/migrates skills, and deletes allowlisted legacy files
  const applyRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    ...brownfieldFlags,
  ]);
  assert.equal(applyRes.status, 0, `apply failed: ${applyRes.stderr}`);
  assert.equal(applyRes.json.ok, true);
  assert.equal(applyRes.json.agentsMd.reconciledNonManagedHeader, true);
  assert.equal(applyRes.json.agentsMd.normalizedCaseFrom, 'agents.md');
  assert.equal(applyRes.json.claudeMd.written, true);
  assert.equal(applyRes.json.claudeMd.replacedExisting, true);
  assert.equal(applyRes.json.claudeMd.normalizedCaseFrom, null);
  assert.deepEqual(applyRes.json.skills.adoptedDirs, ['brainstorming']);
  assert.deepEqual(applyRes.json.skills.migratedClaudeDirs, ['claude-custom']);
  assert.deepEqual(applyRes.json.legacyFilesRemoved, [
    '.cursor/rules/legacy.mdc',
    '.cursorrules',
    'skills-lock.json',
  ]);

  const rootEntriesAfter = fs.readdirSync(targetRepo);
  assert.equal(rootEntriesAfter.includes('AGENTS.md'), true);
  assert.equal(rootEntriesAfter.includes('agents.md'), false);

  const finalAgentsMd = fs.readFileSync(path.join(targetRepo, 'AGENTS.md'), 'utf8');
  assert.match(finalAgentsMd, /Billing domain service keeping ledger invariants intact\./);
  assert.match(finalAgentsMd, /<!-- reporig:start -->/);
  assert.doesNotMatch(finalAgentsMd, /# Legacy Billing Agents/);

  assert.equal(
    fs.readFileSync(path.join(targetRepo, 'CLAUDE.md'), 'utf8'),
    '@AGENTS.md\n',
  );

  // Adopted brainstorming in place without collision prefixing
  const skillsDir = path.join(targetRepo, '.agents', 'skills');
  assert.match(
    fs.readFileSync(path.join(skillsDir, 'brainstorming', 'SKILL.md'), 'utf8'),
    /Brainstorming Upstream v1/,
  );
  assert.equal(
    fs.existsSync(path.join(skillsDir, 'superpowers-brainstorming')),
    false,
  );
  assert.match(
    fs.readFileSync(path.join(skillsDir, 'claude-custom', 'SKILL.md'), 'utf8'),
    /Claude Custom Repo Skill/,
  );
  assert.match(
    fs.readFileSync(path.join(skillsDir, 'my-custom', 'SKILL.md'), 'utf8'),
    /My Custom Repo Skill/,
  );
  assert.equal(
    fs.readlinkSync(path.join(targetRepo, '.claude', 'skills')),
    '../.agents/skills',
  );

  // Deleted allowlisted legacy files safely without deleting external symlink target or unlisted .github/copilot-instructions.md
  assert.equal(fs.existsSync(path.join(targetRepo, '.cursorrules')), false);
  assert.equal(
    fs.readFileSync(externalCursorRuleTarget, 'utf8'),
    '# Shared External Cursor Rules\n',
  );
  assert.equal(fs.existsSync(path.join(targetRepo, '.cursor')), false);
  assert.equal(fs.existsSync(path.join(targetRepo, 'skills-lock.json')), false);
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.github', 'copilot-instructions.md')),
    true,
  );

  // Remove remaining .github/copilot-instructions.md via offline --skip-skills apply and verify brownfield.hasFootprint becomes false
  const removeCopilotRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--skip-skills',
    '--remove-legacy-files',
    '.github/copilot-instructions.md',
  ]);
  assert.equal(removeCopilotRes.status, 0, removeCopilotRes.stderr);
  assert.deepEqual(removeCopilotRes.json.legacyFilesRemoved, [
    '.github/copilot-instructions.md',
  ]);

  const inspectAfter = runCli(['inspect', '--cwd', targetRepo]);
  assert.equal(inspectAfter.status, 0);
  assert.equal(inspectAfter.json.mode, 'update');
  assert.equal(inspectAfter.json.brownfield.hasFootprint, false);

  // 5. Verify offline --skip-skills with --migrate-claude-skills, --prune-skills, and lowercase claude.md normalization
  const offlineRepo = createTempDir(t, 'reporig-e2e-bf-offline-');
  writeFiles(offlineRepo, {
    'claude.md': '# Lowercase Claude Rules\n',
    '.agents/skills/obsolete-pack-skill/SKILL.md':
      '---\nname: obsolete-pack-skill\n---\n# Obsolete Skill\n',
    '.claude/skills/offline-claude-skill/SKILL.md':
      '---\nname: offline-claude-skill\n---\n# Offline Claude Skill\n',
  });
  const offlinePreset = runCli(['preset', '--id', 'lightweight', '--cwd', offlineRepo]);
  assert.equal(offlinePreset.status, 0);
  assert.deepEqual(offlinePreset.json.harnesses, []);
  const offlineCfgPath = path.join(scratchDir, 'offline-cfg.json');
  fs.writeFileSync(offlineCfgPath, JSON.stringify(offlinePreset.json, null, 2), 'utf8');

  const offlineDry = runCli([
    'apply',
    '--cwd',
    offlineRepo,
    '--config',
    offlineCfgPath,
    '--skip-skills',
    '--replace-claude-md',
    '--migrate-claude-skills',
    'offline-claude-skill',
    '--prune-skills',
    'obsolete-pack-skill',
    '--dry-run',
  ]);
  assert.equal(offlineDry.status, 0, offlineDry.stderr);
  assert.equal(offlineDry.json.claudeMd.wouldNormalizeCaseFrom, 'claude.md');
  assert.equal(offlineDry.json.claudeMd.replacedExisting, true);
  assert.deepEqual(offlineDry.json.skills.wouldMigrateClaudeDirs, [
    'offline-claude-skill',
  ]);
  assert.deepEqual(offlineDry.json.skills.wouldPruneDirs, ['obsolete-pack-skill']);

  const offlineApply = runCli([
    'apply',
    '--cwd',
    offlineRepo,
    '--config',
    offlineCfgPath,
    '--skip-skills',
    '--replace-claude-md',
    '--migrate-claude-skills',
    'offline-claude-skill',
    '--prune-skills',
    'obsolete-pack-skill',
  ]);
  assert.equal(offlineApply.status, 0, offlineApply.stderr);
  assert.equal(offlineApply.json.claudeMd.normalizedCaseFrom, 'claude.md');
  assert.equal(offlineApply.json.skills.skipped, true);
  assert.deepEqual(offlineApply.json.skills.migratedClaudeDirs, [
    'offline-claude-skill',
  ]);
  assert.deepEqual(offlineApply.json.skills.removedDirs, ['obsolete-pack-skill']);
  assert.equal(fs.readdirSync(offlineRepo).includes('CLAUDE.md'), true);
  assert.equal(fs.readdirSync(offlineRepo).includes('claude.md'), false);
  assert.equal(
    fs.existsSync(
      path.join(offlineRepo, '.agents', 'skills', 'offline-claude-skill', 'SKILL.md'),
    ),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(offlineRepo, '.agents', 'skills', 'obsolete-pack-skill')),
    false,
  );
});

test('brownfield allowlist and input validation errors exit 1 with structured JSON and leave repository untouched', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-bf-validation-');
  const scratchDir = createTempDir(t, 'reporig-e2e-bf-val-scratch-');
  const outsideDir = createTempDir(t, 'reporig-e2e-bf-outside-');

  const originalPkgJson = '{"name":"safe-repo","version":"1.0.0"}\n';
  const originalAgentsMd = '# Safe Agents\n';
  writeFiles(targetRepo, {
    'package.json': originalPkgJson,
    'AGENTS.md': originalAgentsMd,
  });
  writeFiles(outsideDir, {
    'outside.txt': 'DO NOT TOUCH\n',
    'escaped.mdc': 'DO NOT DELETE VIA SYMLINKED PARENT\n',
  });

  const presetRes = runCli(['preset', '--id', 'lightweight', '--cwd', targetRepo]);
  assert.equal(presetRes.status, 0);
  const cfgPath = path.join(scratchDir, 'valid-cfg.json');
  fs.writeFileSync(cfgPath, JSON.stringify(presetRes.json, null, 2), 'utf8');

  const fencedBadHeaderPath = path.join(scratchDir, 'fenced-header.md');
  fs.writeFileSync(
    fencedBadHeaderPath,
    '# Header\n<!-- reporig:start -->\nSneaky fence\n<!-- reporig:end -->\n',
    'utf8',
  );

  const invalidFlagMatrix = [
    ['--remove-legacy-files', 'package.json'],
    ['--remove-legacy-files', '.cursor/rules/../../outside.txt'],
    ['--remove-legacy-files', '.cursor/rules/..'],
    ['--remove-legacy-files', '.cursor/rules/.'],
    ['--remove-legacy-files', ''],
    ['--non-managed-header', ''],
    ['--non-managed-header', path.join(scratchDir, 'nope.md')],
    ['--non-managed-header', fencedBadHeaderPath],
    ['--adopt-skills', '../bad'],
    ['--adopt-skills', ''],
    ['--migrate-claude-skills', '../bad'],
    ['--prune-skills', '../bad'],
  ];

  for (const extraArgs of invalidFlagMatrix) {
    const res = runCli([
      'apply',
      '--cwd',
      targetRepo,
      '--config',
      cfgPath,
      '--skip-skills',
      ...extraArgs,
    ]);
    assert.equal(
      res.status,
      1,
      `Expected status 1 for args ${JSON.stringify(extraArgs)}, got ${res.status}`,
    );
    assert.equal(res.json?.ok, false);
    assert.equal(typeof res.json?.error, 'string');
    assert.ok(res.json.error.length > 0);
    assert.doesNotMatch(res.json.error, /Unknown option/i);
  }

  // Symlinked parent directory (.cursor/rules -> outsideDir) must be rejected with CliError
  fs.mkdirSync(path.join(targetRepo, '.cursor'), { recursive: true });
  fs.symlinkSync(outsideDir, path.join(targetRepo, '.cursor', 'rules'));

  const symlinkEscapeRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    cfgPath,
    '--skip-skills',
    '--remove-legacy-files',
    '.cursor/rules/escaped.mdc',
  ]);
  assert.equal(symlinkEscapeRes.status, 1);
  assert.equal(symlinkEscapeRes.json?.ok, false);
  assert.doesNotMatch(symlinkEscapeRes.json?.error ?? '', /Unknown option/i);
  assert.equal(
    fs.readFileSync(path.join(outsideDir, 'escaped.mdc'), 'utf8'),
    'DO NOT DELETE VIA SYMLINKED PARENT\n',
  );

  assert.equal(
    fs.readFileSync(path.join(targetRepo, 'package.json'), 'utf8'),
    originalPkgJson,
  );
  assert.equal(
    fs.readFileSync(path.join(targetRepo, 'AGENTS.md'), 'utf8'),
    originalAgentsMd,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'reporig.json')),
    false,
  );
});

test('brownfield rollback on pack clone failure restores exact lowercase agents.md, CLAUDE.md, and .cursorrules', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-bf-rollback-');
  const scratchDir = createTempDir(t, 'reporig-e2e-bf-rollback-scratch-');
  const unreachableUrl = pathToFileURL(
    path.join(scratchDir, 'unreachable-brownfield-pack.git'),
  ).href;

  const originalAgents = '# Lowercase Agents Rules\n\nPreserve exact filename on rollback.\n';
  const originalClaude = '# Standalone Claude Prose\n\nPreserve exact content on rollback.\n';
  const originalCursorrules = 'Always run unit tests.\n';

  writeFiles(targetRepo, {
    'agents.md': originalAgents,
    'CLAUDE.md': originalClaude,
    '.cursorrules': originalCursorrules,
  });

  const headerPath = path.join(scratchDir, 'header.md');
  fs.writeFileSync(headerPath, '# Reconciled Header\n', 'utf8');

  const presetRes = runCli(['preset', '--id', 'lightweight', '--cwd', targetRepo]);
  assert.equal(presetRes.status, 0);
  const brokenDraft = {
    ...presetRes.json,
    harnesses: ['claude-code', 'cursor'],
    skills: {
      packs: [
        {
          source: 'acme/unreachable-pack',
          url: unreachableUrl,
          kind: 'custom',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  };
  const draftPath = path.join(scratchDir, 'broken-draft.json');
  fs.writeFileSync(draftPath, JSON.stringify(brokenDraft, null, 2), 'utf8');

  const failedRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--non-managed-header',
    headerPath,
    '--replace-claude-md',
    '--remove-legacy-files',
    '.cursorrules',
  ]);
  assert.equal(failedRes.status, 1, 'Expected apply to fail on unreachable pack URL');
  assert.equal(failedRes.json?.ok, false);
  assert.match(failedRes.json?.error ?? '', /Failed to clone/i);

  const rootEntries = fs.readdirSync(targetRepo);
  assert.equal(
    rootEntries.includes('agents.md'),
    true,
    `Expected exact lowercase agents.md restored, got: ${JSON.stringify(rootEntries)}`,
  );
  assert.equal(
    rootEntries.includes('AGENTS.md'),
    false,
    `Expected uppercase AGENTS.md not present after rollback, got: ${JSON.stringify(rootEntries)}`,
  );
  assert.equal(
    fs.readFileSync(path.join(targetRepo, 'agents.md'), 'utf8'),
    originalAgents,
  );
  assert.equal(
    fs.readFileSync(path.join(targetRepo, 'CLAUDE.md'), 'utf8'),
    originalClaude,
  );
  assert.equal(
    fs.readFileSync(path.join(targetRepo, '.cursorrules'), 'utf8'),
    originalCursorrules,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'reporig.json')),
    false,
  );
  assert.equal(fs.existsSync(path.join(targetRepo, '.agents')), false);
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
  assert.equal(
    draft.evaluatedUpgrades.includes('2026-11-13-decouple-testbotpro'),
    false,
    'Retired decouple-testbotpro must not appear in baseline evaluatedUpgrades',
  );
  assert.ok(
    draft.evaluatedUpgrades.includes('2026-11-13-neutral-no-em-dashes'),
    'Expected neutral-no-em-dashes in baseline evaluatedUpgrades',
  );
  assert.ok(
    draft.evaluatedUpgrades.includes('2026-11-13-universal-harnesses'),
    'Expected universal-harnesses in baseline evaluatedUpgrades',
  );
  assert.ok(
    draft.evaluatedUpgrades.includes('signal:curated-skill:pbakaus/impeccable'),
    'Expected curated-skill signal in baseline evaluatedUpgrades',
  );
  assert.ok(
    draft.evaluatedUpgrades.includes('signal:curated-skill:timothyjordan/testbotpro'),
    'Expected testbotpro curated-skill signal in JS/TS baseline evaluatedUpgrades',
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
    vetoIds.includes('signal:curated-skill:currents-dev/playwright-best-practices-skill'),
    'Expected Playwright craft skill signal in vetoItems',
  );
  assert.ok(
    vetoIds.includes('signal:command:lint:npm run lint'),
    'Expected signal:command:lint:npm run lint in vetoItems',
  );

  // Later still: user adds prisma/schema.prisma with postgresql provider and answers signal:postgres-craft via draft-upgrades
  writeFiles(targetRepo, {
    'prisma/schema.prisma':
      'datasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}\n',
  });
  const checkResPg = runCli(['check-upgrades', '--cwd', targetRepo]);
  assert.equal(checkResPg.status, 0);
  assert.ok(
    checkResPg.json?.questionnaireItems.some((q) => q.id === 'signal:postgres-craft'),
    'Expected signal:postgres-craft questionnaire when PostgreSQL schema is added',
  );
  const pgDraftOut = path.join(scratchDir, 'pg-draft.json');
  const draftPgRes = runCli([
    'draft-upgrades',
    '--cwd',
    targetRepo,
    '--answer',
    'signal:postgres-craft=microsoft-postgres',
    '--out',
    pgDraftOut,
  ]);
  assert.equal(draftPgRes.status, 0, `draft-upgrades postgres failed: ${draftPgRes.stderr}`);
  const pgDrafted = JSON.parse(fs.readFileSync(pgDraftOut, 'utf8'));
  assert.ok(
    pgDrafted.skills.packs.some(
      (p) => p.source === 'microsoft/postgres-skills#postgresql-best-practices',
    ),
  );
  assert.ok(pgDrafted.evaluatedUpgrades.includes('signal:postgres-craft'));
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
  assert.equal(vetoItemIds.includes('2026-11-13-decouple-testbotpro'), false);
  assert.ok(vetoItemIds.includes('2026-11-13-neutral-no-em-dashes'));
  assert.ok(vetoItemIds.includes('drift:managed-files'));
  assert.ok(vetoItemIds.includes('signal:curated-skill:cloudflare/security-audit-skill'));
  assert.equal(vetoItemIds.includes('signal:curated-skill:trailofbits/skills#appsec'), false);
  assert.ok(vetoItemIds.includes('signal:curated-skill:blader/humanizer'));
  assert.ok(
    vetoItemIds.includes('signal:curated-skill:vercel-labs/agent-skills#writing-guidelines'),
  );
  assert.ok(Array.isArray(checkRes.json?.availableOptionalPacks));

  const questionItemIds = checkRes.json?.questionnaireItems.map((i) => i.id);
  assert.ok(questionItemIds.includes('2026-11-13-universal-harnesses'));

  // 3. draft-upgrades with veto and answer flags writes scratch draft
  const vetoList = [
    '2026-11-13-neutral-no-em-dashes',
    'signal:curated-skill:cloudflare/security-audit-skill',
    'signal:curated-skill:blader/humanizer',
    'signal:curated-skill:vercel-labs/agent-skills#writing-guidelines',
  ];
  const draftOutFile = path.join(scratchDir, 'draft-upgrade.json');
  const draftRes = runCli([
    'draft-upgrades',
    '--cwd',
    targetRepo,
    '--veto',
    vetoList.join(','),
    '--answer',
    '2026-11-13-universal-harnesses=universal-layout',
    '--out',
    draftOutFile,
  ]);
  assert.equal(draftRes.status, 0, `draft-upgrades failed: ${draftRes.stderr}`);
  assert.equal(draftRes.json?.ok, true);
  assert.equal(draftRes.json?.draftPath, draftOutFile);
  assert.deepEqual(draftRes.json?.vetoedIds.sort(), [...vetoList].sort());
  assert.ok(
    draftRes.json?.acceptedVetoIds.includes('drift:managed-files'),
  );
  assert.equal(draftRes.json?.requiresApply, true);
  assert.equal(draftRes.json?.requiresSkillSync, false);

  const draftedConfig = JSON.parse(fs.readFileSync(draftOutFile, 'utf8'));
  assert.equal(
    draftedConfig.sdlc.writingStyle.noEmDashes,
    true,
    'veto neutral-no-em-dashes must preserve noEmDashes: true',
  );
  assert.equal(
    draftedConfig.skills.packs.some((p) => p.source === 'timothyjordan/testbotpro'),
    true,
    'retired decouple-testbotpro must keep timothyjordan/testbotpro pack',
  );
  assert.deepEqual(
    draftedConfig.harnesses,
    [],
    'answering universal-layout must set harnesses to []',
  );
  assert.equal(
    draftedConfig.evaluatedUpgrades.includes('2026-11-13-decouple-testbotpro'),
    false,
  );
  assert.ok(
    draftedConfig.evaluatedUpgrades.includes('2026-11-13-neutral-no-em-dashes'),
  );
  assert.ok(
    draftedConfig.evaluatedUpgrades.includes('2026-11-13-universal-harnesses'),
  );

  // 4. apply stamps REPORIG_VERSION, keeps testbotpro skill, updates Rule 4, and prunes legacy testbotpro-workflow.md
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
    true,
    'Expected .agents/skills/testbotpro preserved',
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, '.agents', 'references', 'testbotpro-workflow.md')),
    false,
    'Expected legacy .agents/references/testbotpro-workflow.md pruned',
  );
  const upgradedAgentsMd = fs.readFileSync(path.join(targetRepo, 'AGENTS.md'), 'utf8');
  assert.match(upgradedAgentsMd, /Use the vendored `testbotpro` skill/);

  const followUpCheck = runCli(['check-upgrades', '--cwd', targetRepo]);
  assert.equal(followUpCheck.status, 0);
  assert.equal(followUpCheck.json?.ok, true);
  assert.equal(followUpCheck.json?.hasRecommendations, false);
  assert.deepEqual(followUpCheck.json?.vetoItems, []);
  assert.deepEqual(followUpCheck.json?.questionnaireItems, []);
  assert.equal(
    followUpCheck.json?.availableOptionalPacks.some(
      (p) => p.source === 'timothyjordan/testbotpro',
    ),
    false,
  );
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

test('TJ-1960: E2E three-tier progressive disclosure migration, dry-run preview, validation guards, pointer warnings, and rollback', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-pd-target-');
  const scratchDir = createTempDir(t, 'reporig-e2e-pd-scratch-');

  const packRepo = createGitFixtureRepo(t, 'pd-spine-pack', {
    LICENSE:
      'MIT License\n\nCopyright (c) 2025 Example Spine\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\n',
    'skills/brainstorming/SKILL.md':
      '---\nname: brainstorming\ndescription: Use when brainstorming.\n---\n# Brainstorming\n',
  });

  const bloatedWiki = [
    '# AGENTS.md',
    '',
    '## Company Engineering Wiki',
    '',
    ...Array.from({ length: 145 }, (_, idx) => `Legacy inline wiki line ${idx + 1}.`),
    '',
  ].join('\n');

  writeFiles(targetRepo, {
    'package.json': JSON.stringify(
      { name: 'pd-monorepo', scripts: { test: 'node --test' } },
      null,
      2,
    ),
    'packages/api/index.mjs': 'export const ok = true;\n',
    'docs/architecture.md': '# Architecture Overview\n',
    'AGENTS.md': bloatedWiki,
    '.gitignore': 'node_modules/\n',
  });

  const initialAudit = runCli(['audit', '--cwd', targetRepo]);
  assert.equal(initialAudit.status, 0);
  assert.equal(initialAudit.json?.status, 'needs-migration');
  assert.equal(initialAudit.json?.needsProgressiveDisclosureMigration, true);

  const cfg = buildConfigFromPreset('spec-driven', {
    project: {
      name: 'pd-monorepo',
      description: 'Monorepo service.',
      packageManager: 'npm',
      commands: {
        install: 'npm install',
        testUnit: 'npm test',
      },
    },
    sdlc: { e2eTool: 'none' },
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: packRepo.url,
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  });

  const draftPath = path.join(scratchDir, 'draft.json');
  const headerPath = path.join(scratchDir, 'header.md');
  const refScratchPath = path.join(scratchDir, 'db-runbook.md');
  const scopedScratchPath = path.join(scratchDir, 'api-agents.md');

  fs.writeFileSync(draftPath, JSON.stringify(cfg, null, 2), 'utf8');
  fs.writeFileSync(
    refScratchPath,
    '# Database Runbook\n\nRun migrations inside transactions.\n',
    'utf8',
  );
  fs.writeFileSync(
    scopedScratchPath,
    '# API Package Rules\n\nValidate request schemas at route boundaries.\n',
    'utf8',
  );
  fs.writeFileSync(
    headerPath,
    [
      '# AGENTS.md',
      '',
      '## This project',
      '',
      '**pd-monorepo**: Monorepo service. (Package manager: `npm`)',
      '',
      '| Action | Command |',
      '|---|---|',
      '| Install | `npm install` |',
      '| Unit tests | `npm test` |',
      '',
      '## Context map',
      '',
      '- **Specs and plans:** `docs/specs/` and `docs/plans/`',
      '- **Architecture:** `docs/architecture.md`',
      '- **Database runbook:** `.agents/references/database-runbook.md`',
      '- **API package rules:** `packages/api/AGENTS.md`',
      '',
      '## Repo boundaries',
      '',
      '- Protected or generated paths: none listed yet.',
    ].join('\n'),
    'utf8',
  );

  // Validation guards: managed name, in-place scratch path, escaping symlink, and fenced scoped AGENTS.md
  const badManagedName = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--write-reference',
    `linear-cli-shim.md=${refScratchPath}`,
  ]);
  assert.equal(badManagedName.status, 1);

  fs.mkdirSync(path.join(targetRepo, '.agents', 'references'), { recursive: true });
  const inPlaceRefPath = path.join(
    targetRepo,
    '.agents',
    'references',
    'in-place.md',
  );
  fs.writeFileSync(inPlaceRefPath, '# Existing\n', 'utf8');
  const badInPlace = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--write-reference',
    `in-place.md=${inPlaceRefPath}`,
  ]);
  assert.equal(badInPlace.status, 1);
  fs.rmSync(path.join(targetRepo, '.agents'), { recursive: true, force: true });

  const outsideDir = createTempDir(t, 'reporig-e2e-outside-');
  fs.symlinkSync(outsideDir, path.join(targetRepo, 'packages', 'escaped-link'), 'dir');
  const badEscapingLink = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--write-scoped-agents',
    `packages/escaped-link=${scopedScratchPath}`,
  ]);
  assert.equal(badEscapingLink.status, 1);
  fs.unlinkSync(path.join(targetRepo, 'packages', 'escaped-link'));

  const fencedScopedPath = path.join(scratchDir, 'fenced-scoped.md');
  fs.writeFileSync(
    fencedScopedPath,
    '# Bad\n<!-- reporig:start -->\n<!-- reporig:end -->\n',
    'utf8',
  );
  const badFencedScoped = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--write-scoped-agents',
    `packages/api=${fencedScopedPath}`,
  ]);
  assert.equal(badFencedScoped.status, 1);

  // Broken pointer warning surfaced during dry-run when header references missing file
  const brokenHeaderPath = path.join(scratchDir, 'broken-header.md');
  fs.writeFileSync(
    brokenHeaderPath,
    '# AGENTS.md\n\nSee `.agents/references/does-not-exist.md`.\n',
    'utf8',
  );
  const brokenDryRun = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--non-managed-header',
    brokenHeaderPath,
    '--dry-run',
  ]);
  assert.equal(brokenDryRun.status, 0);
  assert.ok(
    brokenDryRun.json?.warnings?.some((w) => w.includes('does-not-exist.md')),
  );

  // Clean dry-run previews custom references and scoped AGENTS.md with zero disk writes
  const dryRunRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--non-managed-header',
    headerPath,
    '--write-reference',
    `database-runbook.md=${refScratchPath}`,
    '--write-scoped-agents',
    `packages/api=${scopedScratchPath}`,
    '--dry-run',
  ]);
  assert.equal(dryRunRes.status, 0);
  assert.deepEqual(dryRunRes.json?.referencesWouldWriteCustom, [
    'database-runbook.md',
  ]);
  assert.deepEqual(dryRunRes.json?.scopedAgentsWouldWrite, [
    'packages/api/AGENTS.md',
  ]);
  assert.deepEqual(dryRunRes.json?.warnings, []);
  assert.equal(
    fs.existsSync(
      path.join(targetRepo, '.agents', 'references', 'database-runbook.md'),
    ),
    false,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, 'packages', 'api', 'AGENTS.md')),
    false,
  );

  // Rollback check: failing pack URL restores AGENTS.md and removes newly written custom ref and scoped AGENTS.md
  const badCfg = structuredClone(cfg);
  badCfg.skills.packs[0].url = pathToFileURL(
    path.join(scratchDir, 'missing-git-repo'),
  ).href;
  const badDraftPath = path.join(scratchDir, 'bad-draft.json');
  fs.writeFileSync(badDraftPath, JSON.stringify(badCfg, null, 2), 'utf8');

  const failedApply = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    badDraftPath,
    '--non-managed-header',
    headerPath,
    '--write-reference',
    `database-runbook.md=${refScratchPath}`,
    '--write-scoped-agents',
    `packages/api=${scopedScratchPath}`,
  ]);
  assert.equal(failedApply.status, 1);
  assert.equal(
    fs.readFileSync(path.join(targetRepo, 'AGENTS.md'), 'utf8'),
    bloatedWiki,
  );
  assert.equal(
    fs.existsSync(
      path.join(targetRepo, '.agents', 'references', 'database-runbook.md'),
    ),
    false,
  );
  assert.equal(
    fs.existsSync(path.join(targetRepo, 'packages', 'api', 'AGENTS.md')),
    false,
  );

  // Real apply writes Tier 1 header, custom reference, scoped AGENTS.md, and vendors both reporig and reporig-audit
  const realApply = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--non-managed-header',
    headerPath,
    '--write-reference',
    `database-runbook.md=${refScratchPath}`,
    '--write-scoped-agents',
    `packages/api=${scopedScratchPath}`,
  ]);
  assert.equal(realApply.status, 0);
  assert.deepEqual(realApply.json?.referencesWrittenCustom, [
    'database-runbook.md',
  ]);
  assert.deepEqual(realApply.json?.scopedAgentsWritten, [
    'packages/api/AGENTS.md',
  ]);
  assert.equal(
    fs.existsSync(
      path.join(targetRepo, '.agents', 'skills', 'reporig-audit', 'SKILL.md'),
    ),
    true,
  );

  const postAudit = runCli(['audit', '--cwd', targetRepo]);
  assert.equal(postAudit.status, 0);
  assert.equal(
    postAudit.json?.status,
    'healthy',
    `Expected healthy post-migration audit, got: ${JSON.stringify(postAudit.json?.findings)}`,
  );
  assert.equal(postAudit.json?.needsProgressiveDisclosureMigration, false);

  // Regression guards: case-insensitive reserved dirs, duplicate physical dirs via symlink, and lowercase agents.md symlink
  const badCaseReserved = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--write-scoped-agents',
    `.Agents=${scopedScratchPath}`,
    '--dry-run',
  ]);
  assert.equal(badCaseReserved.status, 1);

  fs.symlinkSync(
    path.join(targetRepo, 'packages', 'api'),
    path.join(targetRepo, 'packages', 'api-alias'),
  );
  const badDuplicatePhysicalDir = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--write-scoped-agents',
    `packages/api=${scopedScratchPath}`,
    '--write-scoped-agents',
    `packages/api-alias=${scopedScratchPath}`,
    '--dry-run',
  ]);
  assert.equal(badDuplicatePhysicalDir.status, 1);

  const webPkgDir = path.join(targetRepo, 'packages', 'web');
  fs.mkdirSync(webPkgDir, { recursive: true });
  const outsideSecretFile = path.join(scratchDir, 'outside-secret.md');
  fs.writeFileSync(outsideSecretFile, 'DO NOT OVERWRITE\n', 'utf8');
  fs.symlinkSync(outsideSecretFile, path.join(webPkgDir, 'agents.md'));

  const badCaseSymlinkFile = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--write-scoped-agents',
    `packages/web=${scopedScratchPath}`,
    '--skip-skills',
  ]);
  assert.equal(badCaseSymlinkFile.status, 1);
  assert.equal(fs.readFileSync(outsideSecretFile, 'utf8'), 'DO NOT OVERWRITE\n');
});

test('cli apply honors claudeBridge: false across greenfield, existing CLAUDE.md, replace-claude-md, and pointer checks', (t) => {
  const scratchDir = createTempDir(t, 'reporig-claude-bridge-scratch-');
  const greenfieldRepo = createTempDir(t, 'reporig-claude-bridge-green-');

  const cfg = buildConfigFromPreset('lightweight', {
    project: { name: 'native-agents-app', packageManager: 'npm' },
    claudeBridge: false,
  });
  const cfgPath = path.join(scratchDir, 'draft.json');
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf8');

  // 1. Greenfield apply skips CLAUDE.md while still creating AGENTS.md and .claude/skills
  const dryRun = runCli(['apply', '--cwd', greenfieldRepo, '--config', cfgPath, '--dry-run']);
  assert.equal(dryRun.status, 0);
  assert.equal(dryRun.json?.claudeMdWouldWrite, false);
  assert.equal(dryRun.json?.claudeMd?.wouldWrite, false);

  const greenApply = runCli(['apply', '--cwd', greenfieldRepo, '--config', cfgPath]);
  assert.equal(greenApply.status, 0);
  assert.equal(greenApply.json?.claudeMd?.written, false);
  assert.equal(fs.existsSync(path.join(greenfieldRepo, 'AGENTS.md')), true);
  assert.equal(fs.existsSync(path.join(greenfieldRepo, 'CLAUDE.md')), false);
  assert.equal(fs.lstatSync(path.join(greenfieldRepo, '.claude', 'skills')).isSymbolicLink() || fs.existsSync(path.join(greenfieldRepo, '.claude', 'skills')), true);

  // 2. Pointer check flags reference to missing CLAUDE.md when claudeBridge is false
  const badHeaderPath = path.join(scratchDir, 'bad-header.md');
  fs.writeFileSync(
    badHeaderPath,
    '# AGENTS.md\n\n## Context map\n\n- See [CLAUDE.md](CLAUDE.md) for details.\n',
    'utf8',
  );
  const brokenPointerDry = runCli([
    'apply',
    '--cwd',
    greenfieldRepo,
    '--config',
    cfgPath,
    '--non-managed-header',
    badHeaderPath,
    '--dry-run',
  ]);
  assert.equal(brokenPointerDry.status, 0);
  assert.ok(
    brokenPointerDry.json?.warnings?.some((w) => w.includes('CLAUDE.md')),
    `Expected broken pointer warning for CLAUDE.md, got: ${JSON.stringify(brokenPointerDry.json?.warnings)}`,
  );

  // 3. --replace-claude-md fails cleanly when claudeBridge is false
  const replaceErr = runCli([
    'apply',
    '--cwd',
    greenfieldRepo,
    '--config',
    cfgPath,
    '--replace-claude-md',
    '--skip-skills',
  ]);
  assert.equal(replaceErr.status, 1);
  assert.match(replaceErr.json?.error ?? '', /replace-claude-md|claudeBridge/i);
  assert.equal(fs.existsSync(path.join(greenfieldRepo, 'CLAUDE.md')), false);

  // 4. Existing lowercase claude.md is preserved untouched (no delete, no overwrite, no case rename) with warning
  const brownfieldRepo = createTempDir(t, 'reporig-claude-bridge-brown-');
  const originalClaudeContent = '# Custom local instructions\nKeep me intact.\n';
  fs.writeFileSync(path.join(brownfieldRepo, 'claude.md'), originalClaudeContent, 'utf8');

  const brownApply = runCli([
    'apply',
    '--cwd',
    brownfieldRepo,
    '--config',
    cfgPath,
    '--skip-skills',
  ]);
  assert.equal(brownApply.status, 0);
  assert.equal(brownApply.json?.claudeMd?.written, false);
  assert.ok(
    fs.readdirSync(brownfieldRepo).includes('claude.md'),
    'Expected lowercase claude.md to remain unrenamed when claudeBridge is false',
  );
  assert.equal(
    fs.readFileSync(path.join(brownfieldRepo, 'claude.md'), 'utf8'),
    originalClaudeContent,
  );
  assert.ok(
    brownApply.json?.warnings?.some(
      (w) => /claudeBridge is false/i.test(w) && /claude\.md/i.test(w) && /AGENTS\.md/.test(w),
    ),
    `Expected warning about existing claude.md suppressing AGENTS.md, got: ${JSON.stringify(brownApply.json?.warnings)}`,
  );
});

test('TJ-2245: check-upgrades, draft-upgrades, apply --dry-run, apply --skip-skills, ack-upgrades, and rollback handle metadata.internal vendored skills', (t) => {
  const targetRepo = createTempDir(t, 'reporig-e2e-internal-');
  const scratchDir = createTempDir(t, 'reporig-e2e-internal-scratch-');

  const baseConfig = buildConfigFromPreset('lightweight', {
    project: {
      name: 'skill-publisher-app',
      description: 'Publishes a skill while using reporig',
      packageManager: 'npm',
      commands: {
        install: null,
        dev: null,
        build: null,
        lint: null,
        typecheck: null,
        testUnit: null,
        testE2e: null,
      },
    },
    harnesses: [],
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
    evaluatedUpgrades: [
      '2026-11-13-decouple-testbotpro',
      '2026-11-13-neutral-no-em-dashes',
      '2026-11-13-universal-harnesses',
      'signal:curated-skill:blader/humanizer',
      'signal:curated-skill:cloudflare/security-audit-skill',
      'signal:curated-skill:vercel-labs/agent-skills#writing-guidelines',
    ],
  });

  const publishedSkillMd =
    '---\nname: my-public-skill\ndescription: Public skill\n---\n# Public\n';
  const legacyHumanizerMd =
    '---\nname: humanizer\ndescription: Prose\nmetadata:\n  version: "4.0.0"\n---\n# Humanizer\n';
  const legacyReporigMd =
    '---\nname: reporig\ndescription: Self skill\n---\n# Reporig\n';
  const customSkillMd =
    '---\nname: team-custom\ndescription: Custom\n---\n# Team Custom\n';

  writeFiles(targetRepo, {
    '.gitignore': '.env*\n!.env.example\n',
    'CLAUDE.md': '@AGENTS.md\n',
    '.agents/reporig.json': `${JSON.stringify(baseConfig, null, 2)}\n`,
    'skills/my-public-skill/SKILL.md': publishedSkillMd,
    '.agents/skills/humanizer/SKILL.md': legacyHumanizerMd,
    '.agents/skills/reporig/SKILL.md': legacyReporigMd,
    '.agents/skills/team-custom/SKILL.md': customSkillMd,
    // Pre-existing copy mirror in .claude/skills
    '.claude/skills/.reporig-mirror': 'reporig-managed-mirror\n',
    '.claude/skills/humanizer/.reporig-mirror': 'reporig-managed-mirror\n',
    '.claude/skills/humanizer/SKILL.md': legacyHumanizerMd,
  });

  // Align AGENTS.md first so only drift:internal-vendored-skills triggers
  const preAgentsRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--dry-run',
    '--skip-skills',
  ]);
  assert.equal(preAgentsRes.status, 0, `pre dry-run failed: ${preAgentsRes.stderr}`);
  fs.writeFileSync(
    path.join(targetRepo, 'AGENTS.md'),
    preAgentsRes.json.agentsMdPreview,
    'utf8',
  );

  // 1. check-upgrades surfaces drift:internal-vendored-skills
  const check1 = runCli(['check-upgrades', '--cwd', targetRepo]);
  assert.equal(check1.status, 0, `check-upgrades failed: ${check1.stderr}`);
  assert.equal(check1.json?.hasRecommendations, true);
  const driftItem = check1.json?.vetoItems?.find(
    (i) => i.id === 'drift:internal-vendored-skills',
  );
  assert.ok(driftItem, 'Expected drift:internal-vendored-skills in vetoItems');
  assert.deepEqual(driftItem.unmarkedSkillDirs, ['humanizer', 'reporig']);
  assert.equal(driftItem.requiresApply, true);
  assert.equal(driftItem.requiresSkillSync, false);

  // 2. ack-upgrades leaves vendored SKILL.md untouched and does not record drift id
  const ackRes = runCli(['ack-upgrades', '--cwd', targetRepo]);
  assert.equal(ackRes.status, 0, `ack-upgrades failed: ${ackRes.stderr}`);
  assert.equal(
    ackRes.json?.evaluatedUpgrades?.includes('drift:internal-vendored-skills'),
    false,
  );
  assert.equal(
    fs.readFileSync(path.join(targetRepo, '.agents', 'skills', 'humanizer', 'SKILL.md'), 'utf8'),
    legacyHumanizerMd,
  );

  // 3. draft-upgrades returns requiresApply: true, requiresSkillSync: false
  const draftPath = path.join(scratchDir, 'upgrade-draft.json');
  const draftRes = runCli([
    'draft-upgrades',
    '--cwd',
    targetRepo,
    '--out',
    draftPath,
  ]);
  assert.equal(draftRes.status, 0, `draft-upgrades failed: ${draftRes.stderr}`);
  assert.equal(draftRes.json?.requiresApply, true);
  assert.equal(draftRes.json?.requiresSkillSync, false);
  assert.ok(
    draftRes.json?.acceptedVetoIds?.includes('drift:internal-vendored-skills'),
  );

  // 4. apply --dry-run predicts wouldMarkInternalDirs without mutating disk
  const dryRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--dry-run',
    '--skip-skills',
  ]);
  assert.equal(dryRes.status, 0, `apply --dry-run failed: ${dryRes.stderr}`);
  assert.deepEqual(dryRes.json?.skills?.wouldMarkInternalDirs, [
    'humanizer',
    'reporig',
  ]);
  assert.equal(
    fs.readFileSync(path.join(targetRepo, '.agents', 'skills', 'humanizer', 'SKILL.md'), 'utf8'),
    legacyHumanizerMd,
  );

  // 5. apply --skip-skills stamps managed skills, refreshes .claude/skills mirror, preserves published & custom skills
  const applyRes = runCli([
    'apply',
    '--cwd',
    targetRepo,
    '--config',
    draftPath,
    '--skip-skills',
  ]);
  assert.equal(applyRes.status, 0, `apply --skip-skills failed: ${applyRes.stderr}`);
  assert.deepEqual(applyRes.json?.skills?.markedInternalDirs, [
    'humanizer',
    'reporig',
  ]);

  const stampedHumanizer = fs.readFileSync(
    path.join(targetRepo, '.agents', 'skills', 'humanizer', 'SKILL.md'),
    'utf8',
  );
  assert.match(stampedHumanizer, /version: "4\.0\.0"/);
  assert.match(stampedHumanizer, /\nmetadata:\n  version: "4\.0\.0"\n  internal: true\n/);

  const stampedReporig = fs.readFileSync(
    path.join(targetRepo, '.agents', 'skills', 'reporig', 'SKILL.md'),
    'utf8',
  );
  assert.match(stampedReporig, /\nmetadata:\n  internal: true\n/);

  // Mirror in .claude/skills/humanizer/SKILL.md also carries internal: true
  const mirroredHumanizer = fs.readFileSync(
    path.join(targetRepo, '.claude', 'skills', 'humanizer', 'SKILL.md'),
    'utf8',
  );
  assert.match(mirroredHumanizer, /internal: true/);

  // Published skill and custom unmanaged skill remain untouched
  assert.equal(
    fs.readFileSync(path.join(targetRepo, 'skills', 'my-public-skill', 'SKILL.md'), 'utf8'),
    publishedSkillMd,
  );
  assert.equal(
    fs.readFileSync(path.join(targetRepo, '.agents', 'skills', 'team-custom', 'SKILL.md'), 'utf8'),
    customSkillMd,
  );

  // 6. Follow-up check-upgrades is clean
  const check2 = runCli(['check-upgrades', '--cwd', targetRepo]);
  assert.equal(check2.status, 0);
  assert.equal(check2.json?.hasRecommendations, false);
  assert.deepEqual(check2.json?.vetoItems, []);

  // 7. Rollback restores stamped vendored SKILL.md files if apply fails writing .agents/reporig.json
  const rollbackRepo = createTempDir(t, 'reporig-e2e-internal-rollback-');
  const rollbackDraftPath = path.join(scratchDir, 'rollback-draft.json');
  fs.writeFileSync(rollbackDraftPath, `${JSON.stringify(baseConfig, null, 2)}\n`, 'utf8');
  writeFiles(rollbackRepo, {
    '.gitignore': '.env*\n!.env.example\n',
    'CLAUDE.md': '@AGENTS.md\n',
    '.agents/skills/humanizer/SKILL.md': legacyHumanizerMd,
    '.agents/skills/reporig/SKILL.md': legacyReporigMd,
    '.claude/skills/.reporig-mirror': 'reporig-managed-mirror\n',
    '.claude/skills/humanizer/.reporig-mirror': 'reporig-managed-mirror\n',
    '.claude/skills/humanizer/SKILL.md': legacyHumanizerMd,
  });
  // Make .agents/reporig.json an unwritable directory so writeFileSync throws EISDIR after stamping
  fs.mkdirSync(path.join(rollbackRepo, '.agents', 'reporig.json'), { recursive: true });

  const failApply = runCli([
    'apply',
    '--cwd',
    rollbackRepo,
    '--config',
    rollbackDraftPath,
    '--skip-skills',
  ]);
  assert.equal(failApply.status, 1, 'Expected apply to fail when reporig.json path is a directory');
  assert.equal(
    fs.readFileSync(path.join(rollbackRepo, '.agents', 'skills', 'humanizer', 'SKILL.md'), 'utf8'),
    legacyHumanizerMd,
    'Expected humanizer/SKILL.md rolled back byte-for-byte',
  );
  assert.equal(
    fs.readFileSync(path.join(rollbackRepo, '.claude', 'skills', 'humanizer', 'SKILL.md'), 'utf8'),
    legacyHumanizerMd,
    'Expected mirrored .claude/skills/humanizer/SKILL.md rolled back byte-for-byte',
  );
  assert.equal(
    fs.readFileSync(path.join(rollbackRepo, '.agents', 'skills', 'reporig', 'SKILL.md'), 'utf8'),
    legacyReporigMd,
    'Expected reporig/SKILL.md rolled back byte-for-byte',
  );
});

test('TJ-2277: E2E license-aware preset defaults, apply notices generation, pack pruning, and rollback', (t) => {
  const scratchDir = createTempDir(t, 'reporig-e2e-lic-scratch-');
  const mitFixture = createGitFixtureRepo(t, 'sample-mit-pack', {
    LICENSE: [
      'MIT License',
      '',
      'Copyright (c) 2026 Sample Pack Authors',
      '',
      'Permission is hereby granted, free of charge, to any person obtaining a copy',
      'of this software and associated documentation files (the "Software"), to deal',
      'in the Software without restriction.',
    ].join('\n'),
    'skills/sample-mit/SKILL.md': '---\nname: sample-mit\ndescription: Sample MIT skill.\n---\n# Sample MIT\n',
  });

  const targetRepo = createTempDir(t, 'reporig-e2e-lic-target-');
  writeFiles(targetRepo, {
    LICENSE: [
      'Apache License',
      'Version 2.0, January 2004',
      'http://www.apache.org/licenses/',
    ].join('\n'),
    'package.json': JSON.stringify({ name: 'oss-service', license: 'Apache-2.0' }),
  });

  // 1. preset defaults thirdPartyNotices to "file" and excludes CC-BY-SA-4.0 packs on Apache-2.0 host
  const presetRes = runCli(['preset', '--id', 'lightweight', '--cwd', targetRepo]);
  assert.equal(presetRes.status, 0, `preset failed: ${presetRes.stderr}`);
  assert.equal(presetRes.json?.skills?.thirdPartyNotices, 'file');
  const presetSources = presetRes.json?.skills?.packs?.map((p) => p.source) ?? [];
  assert.equal(presetSources.includes('trailofbits/skills#appsec'), false);
  assert.equal(presetSources.includes('cloudflare/security-audit-skill'), true);

  // 2. apply --dry-run previews thirdPartyNotices and licenseWarnings
  const draftConfig = {
    ...presetRes.json,
    skills: {
      packs: [
        {
          source: 'acme/sample-mit',
          url: mitFixture.url,
          kind: 'craft',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
        {
          source: 'trailofbits/skills#appsec',
          url: mitFixture.url,
          kind: 'verification',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
      thirdPartyNotices: 'file',
    },
  };
  const draftPath = path.join(scratchDir, 'draft.json');
  fs.writeFileSync(draftPath, `${JSON.stringify(draftConfig, null, 2)}\n`, 'utf8');

  const dryRes = runCli(['apply', '--cwd', targetRepo, '--config', draftPath, '--dry-run']);
  assert.equal(dryRes.status, 0, `apply --dry-run failed: ${dryRes.stderr}`);
  assert.equal(dryRes.json?.thirdPartyNotices?.mode, 'file');
  assert.equal(dryRes.json?.thirdPartyNotices?.wouldWrite, true);
  assert.ok(
    dryRes.json?.licenseWarnings?.some((w) => w.includes('CC-BY-SA-4.0') && w.includes('metadata.internal: true')),
  );

  // 3. Real apply with MIT pack writes THIRD_PARTY_NOTICES.md and records pack.license + selfLicense
  draftConfig.skills.packs = [draftConfig.skills.packs[0]];
  fs.writeFileSync(draftPath, `${JSON.stringify(draftConfig, null, 2)}\n`, 'utf8');

  const applyRes = runCli(['apply', '--cwd', targetRepo, '--config', draftPath]);
  assert.equal(applyRes.status, 0, `apply failed: ${applyRes.stderr}`);
  assert.equal(applyRes.json?.thirdPartyNotices?.written, true);

  const persisted = JSON.parse(
    fs.readFileSync(path.join(targetRepo, '.agents', 'reporig.json'), 'utf8'),
  );
  assert.equal(persisted.skills.thirdPartyNotices, 'file');
  assert.equal(persisted.skills.packs[0].license?.spdx, 'MIT');
  assert.equal(persisted.skills.packs[0].license?.licenseFile, 'LICENSE');
  assert.equal(persisted.skills.selfLicense?.spdx, 'Apache-2.0');

  const noticesPath = path.join(targetRepo, '.agents', 'THIRD_PARTY_NOTICES.md');
  const noticesBefore = fs.readFileSync(noticesPath, 'utf8');
  assert.ok(noticesBefore.includes('acme/sample-mit'));
  assert.ok(noticesBefore.includes('Copyright (c) 2026 Sample Pack Authors'));

  // 4. Rollback restores THIRD_PARTY_NOTICES.md when reporig.json write fails
  const rollbackRepo = createTempDir(t, 'reporig-e2e-lic-rollback-');
  const rollbackNoticesPath = path.join(rollbackRepo, '.agents', 'THIRD_PARTY_NOTICES.md');
  writeFiles(rollbackRepo, {
    '.agents/THIRD_PARTY_NOTICES.md': noticesBefore,
  });
  fs.mkdirSync(path.join(rollbackRepo, '.agents', 'reporig.json'), { recursive: true });
  const noneDraftPath = path.join(scratchDir, 'none-draft.json');
  fs.writeFileSync(
    noneDraftPath,
    `${JSON.stringify({ ...persisted, skills: { ...persisted.skills, thirdPartyNotices: 'none' } }, null, 2)}\n`,
    'utf8',
  );
  const failRes = runCli([
    'apply',
    '--cwd',
    rollbackRepo,
    '--config',
    noneDraftPath,
    '--skip-skills',
  ]);
  assert.equal(failRes.status, 1);
  assert.equal(fs.readFileSync(rollbackNoticesPath, 'utf8'), noticesBefore);

  // 5. Dual-licensed Rust workspace (LICENSE-MIT + LICENSE-APACHE + [workspace.package]) sets thirdPartyNotices file and excludes CC-BY-SA
  const rustRepo = createTempDir(t, 'reporig-e2e-rust-dual-');
  writeFiles(rustRepo, {
    'LICENSE-MIT':
      'MIT License\n\nCopyright (c) 2026 Rust Org\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\n',
    'LICENSE-APACHE':
      'Apache License\nVersion 2.0, January 2004\nhttp://www.apache.org/licenses/\n\nCopyright 2026 Rust Org\n',
    'Cargo.toml': '[workspace]\nmembers = ["crates/core"]\n\n[workspace.package]\nlicense = "MIT OR Apache-2.0"\n',
  });
  const rustPreset = runCli(['preset', '--id', 'adversarial-zero-trust', '--cwd', rustRepo]);
  assert.equal(rustPreset.status, 0, `rustPreset failed: ${rustPreset.stderr}`);
  assert.equal(rustPreset.json?.skills?.thirdPartyNotices, 'file');
  const rustSources = rustPreset.json?.skills?.packs?.map((p) => p.source) ?? [];
  assert.equal(rustSources.includes('trailofbits/skills#appsec'), false);

  // 6. Non-OSS repo apply omits info-severity README-only warnings for vercel-labs/agent-skills#writing-guidelines
  const privateRepo = createTempDir(t, 'reporig-e2e-private-readme-only-');
  writeFiles(privateRepo, {
    'package.json': JSON.stringify({ name: 'private-app', private: true }),
  });
  const privateDraftPath = path.join(scratchDir, 'private-draft.json');
  const privateCfg = buildConfigFromPreset('lightweight', {
    skills: {
      thirdPartyNotices: 'none',
      packs: [
        {
          source: 'vercel-labs/agent-skills#writing-guidelines',
          url: 'https://github.com/vercel-labs/agent-skills.git',
          kind: 'craft',
          installedDirs: ['writing-guidelines'],
          commitSha: '18e8440',
          installedAt: '2026-12-11T00:00:00.000Z',
        },
      ],
      spinePrecedence: null,
    },
  });
  fs.writeFileSync(privateDraftPath, `${JSON.stringify(privateCfg, null, 2)}\n`, 'utf8');
  const privateDryRun = runCli([
    'apply',
    '--cwd',
    privateRepo,
    '--config',
    privateDraftPath,
    '--skip-skills',
    '--dry-run',
  ]);
  assert.equal(privateDryRun.status, 0);
  assert.deepEqual(privateDryRun.json?.licenseWarnings, []);
  const privateApply = runCli([
    'apply',
    '--cwd',
    privateRepo,
    '--config',
    privateDraftPath,
    '--skip-skills',
  ]);
  assert.equal(privateApply.status, 0);
  assert.deepEqual(privateApply.json?.licenseWarnings, []);
});

test('TJ-2323: preset pre-selects testbotpro on compatible JS/TS repos only and check-upgrades exposes availableOptionalPacks on non-JS repos', (t) => {
  const scratchDir = createTempDir(t, 'reporig-tj2323-scratch-');

  // 1. JS/TS MIT repo pre-selects timothyjordan/testbotpro
  const jsRepo = createTempDir(t, 'reporig-tj2323-js-');
  writeFiles(jsRepo, {
    'package.json': JSON.stringify({ name: 'js-demo', version: '1.0.0', license: 'MIT' }, null, 2),
    'src/index.ts': 'export const ok = true;\n',
  });
  const jsPreset = runCli(['preset', '--id', 'spec-driven', '--cwd', jsRepo]);
  assert.equal(jsPreset.status, 0, `js preset failed: ${jsPreset.stderr}`);
  assert.ok(
    jsPreset.json.skills.packs.some((p) => p.source === 'timothyjordan/testbotpro'),
    'Expected JS/TS MIT repo preset to include timothyjordan/testbotpro',
  );

  // 2. JS/TS GPL-2.0-only repo skips Apache-2.0 timothyjordan/testbotpro by default
  const gplRepo = createTempDir(t, 'reporig-tj2323-gpl-');
  writeFiles(gplRepo, {
    'package.json': JSON.stringify({ name: 'gpl-demo', version: '1.0.0', license: 'GPL-2.0-only' }, null, 2),
    'src/index.ts': 'export const ok = true;\n',
  });
  const gplPreset = runCli(['preset', '--id', 'spec-driven', '--cwd', gplRepo]);
  assert.equal(gplPreset.status, 0, `gpl preset failed: ${gplPreset.stderr}`);
  assert.equal(
    gplPreset.json.skills.packs.some((p) => p.source === 'timothyjordan/testbotpro'),
    false,
    'Expected GPL-2.0-only JS/TS repo preset to skip Apache-2.0 timothyjordan/testbotpro',
  );

  // 3. Go repo omits timothyjordan/testbotpro from preset, applies cleanly, and exposes it in check-upgrades availableOptionalPacks
  const goRepo = createTempDir(t, 'reporig-tj2323-go-');
  writeFiles(goRepo, {
    'go.mod': 'module example.com/godemo\n\ngo 1.22\n',
    'main.go': 'package main\nfunc main() {}\n',
  });
  const goPreset = runCli(['preset', '--id', 'spec-driven', '--cwd', goRepo]);
  assert.equal(goPreset.status, 0, `go preset failed: ${goPreset.stderr}`);
  assert.equal(
    goPreset.json.skills.packs.some((p) => p.source === 'timothyjordan/testbotpro'),
    false,
    'Expected Go repo preset to omit timothyjordan/testbotpro',
  );
  const goDraftPath = path.join(scratchDir, 'go-draft.json');
  fs.writeFileSync(goDraftPath, `${JSON.stringify(goPreset.json, null, 2)}\n`, 'utf8');
  const goApply = runCli(['apply', '--cwd', goRepo, '--config', goDraftPath, '--skip-skills']);
  assert.equal(goApply.status, 0, `go apply failed: ${goApply.stderr}`);

  const goCheck = runCli(['check-upgrades', '--cwd', goRepo]);
  assert.equal(goCheck.status, 0, `go check-upgrades failed: ${goCheck.stderr}`);
  assert.equal(goCheck.json?.hasRecommendations, false);
  const tbpOpt = goCheck.json?.availableOptionalPacks?.find(
    (p) => p.source === 'timothyjordan/testbotpro',
  );
  assert.ok(tbpOpt, 'Expected timothyjordan/testbotpro in Go repo availableOptionalPacks');
  assert.equal(tbpOpt.previouslyDeclined, false);
  assert.equal(tbpOpt.licenseCompatibility.status, 'compatible');
});

test('TJ-2361: check-upgrades, draft-upgrades, and apply --skip-skills migrate custom fix-until-green PR gate to built-in pr-green-then-test template', (t) => {
  const repoDir = createTempDir(t, 'reporig-tj2361-e2e-');
  const scratchDir = createTempDir(t, 'reporig-tj2361-scratch-');
  writeFiles(repoDir, {
    'package.json': JSON.stringify(
      { name: 'custom-pr-repo', version: '1.0.0', scripts: { test: 'node --test' } },
      null,
      2,
    ),
    '.github/workflows/ci.yml': 'name: CI\non: [push]\njobs: {}\n',
  });

  const presetRes = runCli(['preset', '--id', 'adversarial-zero-trust', '--cwd', repoDir]);
  assert.equal(presetRes.status, 0, `preset failed: ${presetRes.stderr}`);

  const initialCfg = presetRes.json;
  initialCfg.sdlc.prGate = 'custom';
  initialCfg.sdlc.prGateCustom = 'Open PR and fix until green, then let me know to test.';
  initialCfg.evaluatedUpgrades = (initialCfg.evaluatedUpgrades ?? []).filter(
    (id) => id !== '2026-12-22-pr-green-then-test-custom-migration',
  );
  initialCfg.providers.source = { id: 'github', customName: null, notes: null };
  initialCfg.providers.ci = { id: 'github-actions', customName: null, notes: null };
  const initialDraftPath = path.join(scratchDir, 'initial.json');
  fs.writeFileSync(initialDraftPath, `${JSON.stringify(initialCfg, null, 2)}\n`, 'utf8');

  const initialApply = runCli([
    'apply',
    '--cwd',
    repoDir,
    '--config',
    initialDraftPath,
    '--skip-skills',
  ]);
  assert.equal(initialApply.status, 0, `initial apply failed: ${initialApply.stderr}`);

  const check1 = runCli(['check-upgrades', '--cwd', repoDir]);
  assert.equal(check1.status, 0, `check-upgrades failed: ${check1.stderr}`);
  assert.equal(check1.json?.hasRecommendations, true);
  const qItem = check1.json?.questionnaireItems?.find(
    (q) => q.id === '2026-12-22-pr-green-then-test-custom-migration',
  );
  assert.ok(qItem, 'Expected 2026-12-22-pr-green-then-test-custom-migration questionnaire item');

  const upgradedDraftPath = path.join(scratchDir, 'upgraded.json');
  const draftRes = runCli([
    'draft-upgrades',
    '--cwd',
    repoDir,
    '--out',
    upgradedDraftPath,
    '--answer',
    '2026-12-22-pr-green-then-test-custom-migration=switch-to-preset-pr',
  ]);
  assert.equal(draftRes.status, 0, `draft-upgrades failed: ${draftRes.stderr}`);
  assert.equal(draftRes.json?.requiresApply, true);
  assert.equal(draftRes.json?.requiresSkillSync, false);

  const upgradedApply = runCli([
    'apply',
    '--cwd',
    repoDir,
    '--config',
    upgradedDraftPath,
    '--skip-skills',
  ]);
  assert.equal(upgradedApply.status, 0, `upgraded apply failed: ${upgradedApply.stderr}`);

  const finalCfg = JSON.parse(
    fs.readFileSync(path.join(repoDir, '.agents', 'reporig.json'), 'utf8'),
  );
  assert.equal(finalCfg.sdlc.preset, 'adversarial-zero-trust-pr');
  assert.equal(finalCfg.sdlc.prGate, 'pr-green-then-test');
  assert.equal(finalCfg.sdlc.prGateCustom, null);
  assert.equal(
    finalCfg.evaluatedUpgrades.includes('2026-12-22-pr-green-then-test-custom-migration'),
    true,
  );

  const finalAgents = fs.readFileSync(path.join(repoDir, 'AGENTS.md'), 'utf8');
  assert.match(
    finalAgents,
    /^7\. \*\*PR and merge gate:\*\* Push the feature branch and open a PR via GitHub MCP or `gh pr create` with step-by-step verification instructions in the description, wait for CI and automated PR review checks, fix any reported issues until all checks are green, then stop and notify the user for testing before merge; never merge without explicit user approval\. Confirm GitHub Actions checks pass\.$/m,
  );

  const check2 = runCli(['check-upgrades', '--cwd', repoDir]);
  assert.equal(check2.status, 0);
  assert.equal(check2.json?.hasRecommendations, false);
});

test('TJ-2338: Python repo inspect and preset pre-select astral-sh/agent-plugins with zero license advisories across MIT and GPL-2.0-only hosts', (t) => {
  // 1. MIT Python repo detects python, emits zero catalog advisories for astral-sh/agent-plugins, and pre-selects it in preset
  const mitPyRepo = createTempDir(t, 'reporig-tj2338-py-mit-');
  writeFiles(mitPyRepo, {
    'pyproject.toml': [
      '[project]',
      'name = "py-mit-app"',
      'version = "0.1.0"',
      'license = "MIT"',
    ].join('\n'),
    'src/app.py': 'def main() -> int:\n    return 0\n',
  });

  const mitInspect = runCli(['inspect', '--cwd', mitPyRepo]);
  assert.equal(mitInspect.status, 0, `inspect failed: ${mitInspect.stderr}`);
  assert.ok(mitInspect.json.languages.includes('python'));
  assert.equal(mitInspect.json.license.spdx, 'MIT');
  assert.equal(
    mitInspect.json.catalogLicenseAdvisories.some(
      (a) => a.source === 'astral-sh/agent-plugins',
    ),
    false,
  );

  const mitPreset = runCli(['preset', '--id', 'spec-driven', '--cwd', mitPyRepo]);
  assert.equal(mitPreset.status, 0, `preset failed: ${mitPreset.stderr}`);
  const astralPack = mitPreset.json.skills.packs.find(
    (p) => p.source === 'astral-sh/agent-plugins',
  );
  assert.ok(astralPack, 'Expected MIT Python repo preset to include astral-sh/agent-plugins');
  assert.equal(astralPack.kind, 'craft');
  assert.equal(astralPack.url, 'https://github.com/astral-sh/agent-plugins.git');
  assert.equal(
    mitPreset.json.evaluatedUpgrades.includes('signal:curated-skill:astral-sh/agent-plugins'),
    true,
  );

  // 2. GPL-2.0-only Python repo STILL pre-selects dual-licensed Apache-2.0 OR MIT astral-sh/agent-plugins with zero advisories
  const gplPyRepo = createTempDir(t, 'reporig-tj2338-py-gpl2-');
  writeFiles(gplPyRepo, {
    'pyproject.toml': [
      '[project]',
      'name = "py-gpl2-app"',
      'version = "0.1.0"',
      'license = "GPL-2.0-only"',
    ].join('\n'),
    'src/app.py': 'def main() -> int:\n    return 0\n',
  });

  const gplInspect = runCli(['inspect', '--cwd', gplPyRepo]);
  assert.equal(gplInspect.status, 0, `gpl inspect failed: ${gplInspect.stderr}`);
  assert.equal(gplInspect.json.license.spdx, 'GPL-2.0-only');
  assert.equal(
    gplInspect.json.catalogLicenseAdvisories.some(
      (a) => a.source === 'astral-sh/agent-plugins',
    ),
    false,
  );

  const gplPreset = runCli(['preset', '--id', 'spec-driven', '--cwd', gplPyRepo]);
  assert.equal(gplPreset.status, 0, `gpl preset failed: ${gplPreset.stderr}`);
  assert.equal(
    gplPreset.json.skills.packs.some((p) => p.source === 'astral-sh/agent-plugins'),
    true,
    'Expected GPL-2.0-only Python repo preset to include dual-licensed astral-sh/agent-plugins',
  );

  // 3. Non-Python repo omits astral-sh/agent-plugins from preset
  const goRepo = createTempDir(t, 'reporig-tj2338-go-only-');
  writeFiles(goRepo, {
    'go.mod': 'module example.com/nopy\n\ngo 1.22\n',
    'main.go': 'package main\nfunc main() {}\n',
  });
  const goPreset = runCli(['preset', '--id', 'spec-driven', '--cwd', goRepo]);
  assert.equal(goPreset.status, 0, `go preset failed: ${goPreset.stderr}`);
  assert.equal(
    goPreset.json.skills.packs.some((p) => p.source === 'astral-sh/agent-plugins'),
    false,
  );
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
