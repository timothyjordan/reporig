import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURATED_SKILLS } from '../skills/reporig/scripts/catalog.mjs';
import {
  buildAuditConfig,
  buildConfigFromPreset,
} from '../skills/reporig/scripts/schema.mjs';
import * as inspectMod from '../skills/reporig/scripts/inspect.mjs';
import { applyAgentsMd } from '../skills/reporig/scripts/render-agents-md.mjs';

const { inspectRepo } = inspectMod;

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const EXPECTED_TOP_KEYS = [
  'mode',
  'managementMode',
  'configErrors',
  'currentConfig',
  'projectName',
  'languages',
  'hasFrontendUi',
  'hasWebSurface',
  'hasPlaywright',
  'stackSignals',
  'packageManager',
  'commands',
  'gitRemoteHost',
  'ciProvider',
  'license',
  'catalogLicenseAdvisories',
  'existingFiles',
  'installedSkills',
  'brownfield',
];

const EXPECTED_COMMAND_KEYS = [
  'install',
  'dev',
  'build',
  'lint',
  'typecheck',
  'testUnit',
  'testE2e',
];

function withTempDir(prefix, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  return Promise.resolve()
    .then(() => fn(dir))
    .finally(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

function writeFiles(rootDir, files) {
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(rootDir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
  }
}

test('Fixture 1: inspects JS/TS + Vite + Playwright + pnpm + GitHub Actions repo in setup mode', async () => {
  await withTempDir('reporig-inspect-jsts-', async (dir) => {
    writeFiles(dir, {
      'package.json': JSON.stringify(
        {
          name: 'web-dashboard',
          version: '1.0.0',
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
            '@playwright/test': '^1.50.0',
          },
        },
        null,
        2,
      ),
      'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
      'vite.config.ts': 'export default {};\n',
      'playwright.config.ts': 'export default {};\n',
      'eslint.config.js': 'export default [];\n',
      '.gitignore': 'node_modules/\n.env*\n!.env.example\n',
      '.github/workflows/ci.yml': 'name: CI\non: [push]\n',
      '.git/config': [
        '[core]',
        '\trepositoryformatversion = 0',
        '[remote "origin"]',
        '\turl = git@github.com:acme/web-dashboard.git',
      ].join('\n'),
    });

    const result = await inspectRepo(dir);

    assert.deepEqual(Object.keys(result), EXPECTED_TOP_KEYS);
    assert.deepEqual(Object.keys(result.commands), EXPECTED_COMMAND_KEYS);
    assert.equal(result.mode, 'setup');
    assert.deepEqual(result.configErrors, []);
    assert.equal(result.currentConfig, null);
    assert.equal(result.projectName, 'web-dashboard');
    assert.ok(result.languages.includes('js-ts'));
    assert.equal(result.hasFrontendUi, true);
    assert.equal(result.hasWebSurface, true);
    assert.equal(result.hasPlaywright, true);
    assert.deepEqual(result.stackSignals, {
      hasReact: true,
      hasReactNative: false,
      hasPostgres: false,
      hasSwift: false,
    });
    assert.equal(result.packageManager, 'pnpm');
    assert.equal(result.gitRemoteHost, 'github');
    assert.equal(result.ciProvider, 'github-actions');
    assert.deepEqual(result.commands, {
      install: 'pnpm install',
      dev: 'pnpm dev',
      build: 'pnpm build',
      lint: 'pnpm lint',
      typecheck: 'pnpm typecheck',
      testUnit: 'pnpm test:unit',
      testE2e: 'pnpm test:e2e',
    });
    assert.deepEqual(result.existingFiles, {
      agentsMd: {
        exists: false,
        hasReporigFence: false,
        lineCount: 0,
      },
      claudeMd: false,
      reporigJson: false,
      eslintConfig: 'eslint.config.js',
      gitignore: true,
    });
    assert.deepEqual(result.installedSkills, []);
    assert.equal(result.brownfield.hasFootprint, false);
  });
});

test('Fixture 2: inspects Python + uv.lock + pyproject.toml backend repo without leaking .agents JS files', async () => {
  await withTempDir('reporig-inspect-py-', async (dir) => {
    writeFiles(dir, {
      'pyproject.toml': [
        '[project]',
        'name = "billing-service"',
        'version = "0.2.0"',
        'dependencies = ["fastapi>=0.115.0"]',
        '',
        '[tool.pytest.ini_options]',
        'testpaths = ["tests"]',
        '',
        '[tool.ruff]',
        'line-length = 100',
      ].join('\n'),
      'uv.lock': 'version = 1\n',
      'src/billing/main.py': 'def health():\n    return {"ok": True}\n',
      '.agents/skills/reporig/scripts/helper.mjs': 'export const ok = true;\n',
    });

    const result = await inspectRepo(dir);

    assert.equal(result.mode, 'setup');
    assert.equal(result.projectName, 'billing-service');
    assert.deepEqual(result.languages, ['python']);
    assert.equal(result.packageManager, 'uv');
    assert.equal(result.hasFrontendUi, false);
    assert.equal(result.hasWebSurface, false);
    assert.equal(result.hasPlaywright, false);
    assert.deepEqual(result.stackSignals, {
      hasReact: false,
      hasReactNative: false,
      hasPostgres: false,
      hasSwift: false,
    });
    assert.equal(result.gitRemoteHost, 'none');
    assert.equal(result.ciProvider, 'none');
    assert.deepEqual(Object.keys(result.commands), EXPECTED_COMMAND_KEYS);
    assert.equal(result.commands.install, 'uv sync');
    assert.equal(result.commands.testUnit, 'uv run pytest');
    assert.equal(result.commands.lint, 'uv run ruff check .');
    assert.equal(result.commands.testE2e, null);
    assert.equal(result.brownfield.hasFootprint, false);
  });
});

test('Fixture 3: detects update mode, valid currentConfig, fenced AGENTS.md, CLAUDE.md, and installedSkills', async () => {
  await withTempDir('reporig-inspect-update-', async (dir) => {
    const validCfg = buildConfigFromPreset('adversarial-zero-trust', {
      project: {
        name: 'rigged-service',
        description: 'Already rigged repo',
        packageManager: 'pnpm',
        commands: {
          testUnit: 'pnpm test:unit',
        },
      },
      harnesses: ['claude-code', 'antigravity'],
    });

    const agentsContent = [
      '# AGENTS.md',
      '',
      '## This project',
      'Human notes stay untouched.',
      '',
      '<!-- reporig:start -->',
      '## Workflow rules',
      '- Follow TDD.',
      '<!-- reporig:end -->',
      '',
    ].join('\n');

    writeFiles(dir, {
      '.agents/reporig.json': JSON.stringify(validCfg, null, 2),
      'AGENTS.md': agentsContent,
      'CLAUDE.md': '@AGENTS.md\n',
      '.agents/skills/reporig/SKILL.md': '---\nname: reporig\n---\n',
      '.agents/skills/testbotpro/SKILL.md': '---\nname: testbotpro\n---\n',
      '.agents/skills/not-a-skill/README.md': 'Missing SKILL.md\n',
      '.agents/skills/.DS_Store': '',
    });

    const result = await inspectRepo(dir);

    assert.equal(result.mode, 'update');
    assert.deepEqual(result.configErrors, []);
    assert.ok(result.currentConfig !== null);
    assert.equal(result.currentConfig.project.name, 'rigged-service');
    assert.deepEqual(result.existingFiles.agentsMd, {
      exists: true,
      hasReporigFence: true,
      lineCount: 9,
    });
    assert.equal(result.existingFiles.claudeMd, true);
    assert.equal(result.existingFiles.reporigJson, true);
    assert.deepEqual(result.installedSkills, ['reporig', 'testbotpro']);
    assert.equal(result.brownfield.hasFootprint, false);
  });
});

test('Fixture 4: detects invalid-config mode and populates configErrors when reporig.json is corrupted or invalid', async () => {
  await withTempDir('reporig-inspect-corrupt-', async (dir) => {
    writeFiles(dir, {
      '.agents/reporig.json': '{corrupted json',
    });

    const corruptResult = await inspectRepo(dir);
    assert.equal(corruptResult.mode, 'invalid-config');
    assert.ok(corruptResult.configErrors.length > 0);
    assert.match(corruptResult.configErrors[0], /Invalid JSON/);
    assert.equal(corruptResult.currentConfig, null);
    assert.equal(corruptResult.existingFiles.reporigJson, true);

    writeFiles(dir, {
      '.agents/reporig.json': JSON.stringify({ schemaVersion: 99 }),
    });

    const invalidSchemaResult = await inspectRepo(dir);
    assert.equal(invalidSchemaResult.mode, 'invalid-config');
    assert.ok(invalidSchemaResult.configErrors.length > 0);
    assert.match(invalidSchemaResult.configErrors.join(' '), /schemaVersion/);
    assert.equal(invalidSchemaResult.currentConfig, null);
    assert.equal(invalidSchemaResult.existingFiles.reporigJson, true);
  });
});

test('handles unfenced or reversed-fence AGENTS.md and isolates non-git child dirs from parent .git', async () => {
  await withTempDir('reporig-inspect-parentgit-', async (parentDir) => {
    writeFiles(parentDir, {
      '.git/config': [
        '[remote "origin"]',
        '\turl = https://github.com/owner/parent-repo.git',
      ].join('\n'),
    });

    const childNoGit = path.join(parentDir, 'nested-fixture');
    fs.mkdirSync(childNoGit, { recursive: true });
    writeFiles(childNoGit, {
      'AGENTS.md': '<!-- reporig:end -->\nwrong order\n<!-- reporig:start -->\n',
    });

    const childResult = await inspectRepo(childNoGit);
    assert.equal(childResult.gitRemoteHost, 'none');
    assert.equal(childResult.projectName, 'nested-fixture');
    assert.deepEqual(childResult.existingFiles.agentsMd, {
      exists: true,
      hasReporigFence: false,
      lineCount: 3,
    });

    writeFiles(childNoGit, {
      'AGENTS.md': '# Custom AGENTS\nOnly start marker\n<!-- reporig:start -->',
    });
    const unclosedResult = await inspectRepo(childNoGit);
    assert.equal(unclosedResult.existingFiles.agentsMd.hasReporigFence, false);
    assert.equal(unclosedResult.existingFiles.agentsMd.lineCount, 3);
  });
});

test('reports hasReporigFence true for freshly scaffolded AGENTS.md and false for inline backtick prose mentions', async () => {
  await withTempDir('reporig-inspect-scaffolded-fence-', async (dir) => {
    const config = buildConfigFromPreset('spec-driven');
    const scaffolded = applyAgentsMd({ existingContent: null, config });

    writeFiles(dir, {
      'AGENTS.md': scaffolded.content,
    });

    const scaffoldedInspect = await inspectRepo(dir);
    assert.equal(scaffoldedInspect.existingFiles.agentsMd.exists, true);
    assert.equal(scaffoldedInspect.existingFiles.agentsMd.hasReporigFence, true);
    assert.equal(
      scaffoldedInspect.existingFiles.agentsMd.lineCount,
      scaffolded.totalLineCount,
    );

    writeFiles(dir, {
      'AGENTS.md':
        '# Human Guide\n\nKeep prose outside `<!-- reporig:start -->` and `<!-- reporig:end -->` untouched.\n',
    });

    const inlineOnlyInspect = await inspectRepo(dir);
    assert.equal(inlineOnlyInspect.existingFiles.agentsMd.exists, true);
    assert.equal(inlineOnlyInspect.existingFiles.agentsMd.hasReporigFence, false);
  });
});

test('classifies git remotes (HTTPS and SSH), CI providers, and Go/Cargo/npm/Makefile stacks', async () => {
  await withTempDir('reporig-inspect-remotes-', async (baseDir) => {
    const cases = [
      {
        name: 'gitlab-ssh',
        url: 'git@gitlab.com:acme/platform.git',
        expectedHost: 'gitlab',
        extraFiles: {
          'go.mod': 'module github.com/acme/platform-api/v2\n\ngo 1.23\n',
          '.gitlab-ci.yml': 'stages: [test]\n',
        },
        expectedPkgMgr: 'go',
        expectedProjectName: 'platform-api',
        expectedCi: 'gitlab-ci',
        expectedTestUnit: 'go test ./...',
      },
      {
        name: 'bitbucket-https',
        url: 'https://x-token-auth@bitbucket.org/acme/rust-engine.git',
        expectedHost: 'bitbucket',
        extraFiles: {
          'Cargo.toml': '[package]\nname = "rust-engine"\nversion = "0.1.0"\n',
          'Cargo.lock': '# lock\n',
          '.circleci/config.yml': 'version: 2.1\n',
        },
        expectedPkgMgr: 'cargo',
        expectedProjectName: 'rust-engine',
        expectedCi: 'circleci',
        expectedTestUnit: 'cargo test',
      },
      {
        name: 'self-hosted-other',
        url: 'https://git.example.org/team/c-tool.git',
        expectedHost: 'other',
        extraFiles: {
          Makefile: '.PHONY: build test\nbuild:\n\tcc main.c\ntest:\n\t./a.out\n',
          'main.c': 'int main(void) { return 0; }\n',
        },
        expectedPkgMgr: 'make',
        expectedProjectName: 'self-hosted-other',
        expectedCi: 'none',
        expectedTestUnit: 'make test',
      },
      {
        name: 'npm-fallback-scripts',
        url: 'https://github.com/acme/npm-service',
        expectedHost: 'github',
        extraFiles: {
          'package.json': JSON.stringify({
            name: 'npm-service',
            scripts: {
              start: 'node index.js',
              'check-types': 'tsc --noEmit',
              test: 'echo "Error: no test specified" && exit 1',
              e2e: 'playwright test',
            },
          }),
          'package-lock.json': '{"lockfileVersion":3}\n',
        },
        expectedPkgMgr: 'npm',
        expectedProjectName: 'npm-service',
        expectedCi: 'none',
        expectedTestUnit: null,
      },
    ];

    for (const tc of cases) {
      const subDir = path.join(baseDir, tc.name);
      fs.mkdirSync(subDir, { recursive: true });
      writeFiles(subDir, {
        '.git/config': `[remote "origin"]\n\turl = ${tc.url}\n`,
        ...tc.extraFiles,
      });

      const res = await inspectRepo(subDir);
      assert.equal(res.gitRemoteHost, tc.expectedHost, `${tc.name} remote host`);
      assert.equal(res.packageManager, tc.expectedPkgMgr, `${tc.name} packageManager`);
      assert.equal(res.projectName, tc.expectedProjectName, `${tc.name} projectName`);
      assert.equal(res.ciProvider, tc.expectedCi, `${tc.name} ciProvider`);
      assert.equal(res.commands.testUnit, tc.expectedTestUnit, `${tc.name} testUnit`);

      if (tc.name === 'npm-fallback-scripts') {
        assert.equal(res.commands.install, 'npm install');
        assert.equal(res.commands.dev, 'npm start');
        assert.equal(res.commands.typecheck, 'npm run check-types');
        assert.equal(res.commands.testE2e, 'npm run e2e');
        assert.equal(res.hasPlaywright, true);
      } else {
        assert.equal(res.hasPlaywright, false, `${tc.name} hasPlaywright`);
      }
    }
  });
});

test('detects hasPlaywright across config files, package.json deps, raw scripts, and pyproject.toml', async () => {
  await withTempDir('reporig-inspect-playwright-', async (baseDir) => {
    const configOnlyDir = path.join(baseDir, 'config-only');
    writeFiles(configOnlyDir, {
      'playwright.config.mts': 'export default {};\n',
    });
    assert.equal((await inspectRepo(configOnlyDir)).hasPlaywright, true);

    const depOnlyDir = path.join(baseDir, 'dep-only');
    writeFiles(depOnlyDir, {
      'package.json': JSON.stringify({
        name: 'dep-only-app',
        devDependencies: { '@playwright/test': '^1.50.0' },
      }),
    });
    assert.equal((await inspectRepo(depOnlyDir)).hasPlaywright, true);

    const scriptOnlyDir = path.join(baseDir, 'script-only');
    writeFiles(scriptOnlyDir, {
      'package.json': JSON.stringify({
        name: 'script-only-app',
        scripts: { 'test:e2e': 'playwright test' },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
    });
    const scriptOnlyInspect = await inspectRepo(scriptOnlyDir);
    assert.equal(scriptOnlyInspect.commands.testE2e, 'pnpm test:e2e');
    assert.equal(scriptOnlyInspect.hasPlaywright, true);

    const pyPlaywrightDir = path.join(baseDir, 'py-playwright');
    writeFiles(pyPlaywrightDir, {
      'pyproject.toml': [
        '[project]',
        'name = "py-e2e"',
        'dependencies = ["pytest-playwright>=0.6.0"]',
      ].join('\n'),
    });
    assert.equal((await inspectRepo(pyPlaywrightDir)).hasPlaywright, true);

    const reactNoPwDir = path.join(baseDir, 'react-no-pw');
    writeFiles(reactNoPwDir, {
      'package.json': JSON.stringify({
        name: 'react-no-pw',
        dependencies: { react: '^19.0.0' },
      }),
      'vite.config.ts': 'export default {};\n',
    });
    const reactNoPwInspect = await inspectRepo(reactNoPwDir);
    assert.equal(reactNoPwInspect.hasFrontendUi, true);
    assert.equal(reactNoPwInspect.hasPlaywright, false);
  });
});

test('resolves git worktree commondir remotes, ignores dot-directory scripts in non-JS repos, and rejects missing cwd', async () => {
  await withTempDir('reporig-inspect-worktree-', async (baseDir) => {
    const mainGitDir = path.join(baseDir, 'main-repo', '.git');
    const worktreeGitDir = path.join(mainGitDir, 'worktrees', 'feature-wt');
    const worktreeCheckout = path.join(baseDir, 'wt-checkout');

    writeFiles(baseDir, {
      'main-repo/.git/config': [
        '[core]',
        '\trepositoryformatversion = 0',
        '[remote "origin"]',
        '\turl = https://github.com/acme/worktree-app.git',
      ].join('\n'),
      'main-repo/.git/worktrees/feature-wt/config': '[worktree]\n\tbare = false\n',
      'main-repo/.git/worktrees/feature-wt/commondir': '../..\n',
      'wt-checkout/.git': `gitdir: ${worktreeGitDir}\n`,
      'wt-checkout/pyproject.toml': '[project]\nname = "worktree-py"\n',
      'wt-checkout/.github/scripts/release-helper.js': 'console.log("ci helper");\n',
    });

    const wtResult = await inspectRepo(worktreeCheckout);
    assert.equal(wtResult.gitRemoteHost, 'github');
    assert.equal(wtResult.projectName, 'worktree-py');
    assert.deepEqual(wtResult.languages, ['python']);
    assert.equal(wtResult.hasFrontendUi, false);

    await assert.rejects(
      () => inspectRepo(path.join(baseDir, 'does-not-exist')),
      /does not exist/,
    );
    await assert.rejects(() => inspectRepo(''), /non-empty cwd/);
  });
});

test('exports findCaseInsensitiveRootFile and extractMarkdownHeadings with fence and limit handling', async () => {
  assert.equal(typeof inspectMod.findCaseInsensitiveRootFile, 'function');
  assert.equal(typeof inspectMod.extractMarkdownHeadings, 'function');

  await withTempDir('reporig-inspect-helpers-', async (dir) => {
    assert.deepEqual(inspectMod.findCaseInsensitiveRootFile(dir, 'AGENTS.md'), {
      exists: false,
      filename: null,
      fullPath: null,
    });

    fs.mkdirSync(path.join(dir, 'AGENTS.md'), { recursive: true });
    assert.deepEqual(inspectMod.findCaseInsensitiveRootFile(dir, 'AGENTS.md'), {
      exists: false,
      filename: null,
      fullPath: null,
    });
    fs.rmSync(path.join(dir, 'AGENTS.md'), { recursive: true, force: true });

    writeFiles(dir, {
      'agents.md': '# Guide\n',
    });
    assert.deepEqual(inspectMod.findCaseInsensitiveRootFile(dir, 'AGENTS.md'), {
      exists: true,
      filename: 'agents.md',
      fullPath: path.join(dir, 'agents.md'),
    });
  });

  const mdSample = [
    '# Guide',
    '',
    '```bash',
    '# shell comment',
    '## fake subheading inside bash fence',
    '```',
    '',
    '````markdown',
    '```sh',
    '# nested fence comment',
    '```',
    '````',
    '',
    '## Workflow',
    '~~~python',
    '# python comment inside tilde fence',
    '~~~',
    '   ### Checklist   ',
    '#### Level Four Ignored',
  ].join('\n');

  assert.deepEqual(inspectMod.extractMarkdownHeadings(mdSample), [
    '# Guide',
    '## Workflow',
    '### Checklist',
  ]);
  assert.deepEqual(inspectMod.extractMarkdownHeadings(mdSample, 2), [
    '# Guide',
    '## Workflow',
  ]);

  const thirtyHeadings = Array.from({ length: 30 }, (_, idx) => `## Section ${idx + 1}`).join(
    '\n',
  );
  assert.equal(inspectMod.extractMarkdownHeadings(thirtyHeadings).length, 25);
});

test('detects brownfield instruction files, case variants, CLAUDE.md bridge modes, Cursor rules, and Copilot instructions', async () => {
  await withTempDir('reporig-inspect-brownfield-docs-', async (baseDir) => {
    const repoA = path.join(baseDir, 'repo-a');
    writeFiles(repoA, {
      'agents.md': [
        '# Guide',
        '',
        '```bash',
        '# shell comment',
        'npm test',
        '```',
        '',
        '## Workflow',
        'Run tests before committing.',
        '',
      ].join('\n'),
      'claude.md': ['# Claude Guide', '', '## Testing', 'Use vitest.'].join('\n'),
      '.cursorrules': '# Cursor Legacy\nAlways run lint.\n',
      '.cursor/rules/api.mdc': '---\ndescription: API conventions\n---\n# API Rule\n',
      '.cursor/rules/.DS_Store': '',
      '.github/copilot-instructions.md': '# Copilot Rules\n## Formatting\n',
    });

    const resA = await inspectRepo(repoA);
    assert.equal(resA.existingFiles.agentsMd.exists, true);
    assert.equal(resA.existingFiles.agentsMd.hasReporigFence, false);
    assert.equal(resA.existingFiles.agentsMd.lineCount, 9);
    assert.equal(resA.existingFiles.claudeMd, true);
    assert.equal(resA.brownfield.hasFootprint, true);

    assert.deepEqual(resA.brownfield.instructionFiles, {
      agentsMd: {
        exists: true,
        filename: 'agents.md',
        hasReporigFence: false,
        lineCount: 9,
        headings: ['# Guide', '## Workflow'],
      },
      claudeMd: {
        exists: true,
        filename: 'claude.md',
        isBridgeOnly: false,
        hasAgentsBridge: false,
        lineCount: 4,
        headings: ['# Claude Guide', '## Testing'],
      },
      cursorRules: {
        legacyFile: {
          exists: true,
          lineCount: 2,
          headings: ['# Cursor Legacy'],
        },
        ruleFiles: ['.cursor/rules/api.mdc'],
      },
      copilotInstructions: {
        exists: true,
        lineCount: 2,
        headings: ['# Copilot Rules', '## Formatting'],
      },
    });

    const repoBridgeOnly = path.join(baseDir, 'repo-bridge-only');
    writeFiles(repoBridgeOnly, {
      'CLAUDE.md': '@AGENTS.md\n',
    });
    const resBridgeOnly = await inspectRepo(repoBridgeOnly);
    assert.deepEqual(resBridgeOnly.brownfield.instructionFiles.claudeMd, {
      exists: true,
      filename: 'CLAUDE.md',
      isBridgeOnly: true,
      hasAgentsBridge: true,
      lineCount: 1,
      headings: [],
    });
    assert.equal(resBridgeOnly.brownfield.hasFootprint, false);

    const repoBridgePlusNotes = path.join(baseDir, 'repo-bridge-plus-notes');
    writeFiles(repoBridgePlusNotes, {
      'CLAUDE.md': '@./AGENTS.md\n\n## Claude Notes\nKeep answers concise.\n',
    });
    const resBridgePlusNotes = await inspectRepo(repoBridgePlusNotes);
    assert.deepEqual(resBridgePlusNotes.brownfield.instructionFiles.claudeMd, {
      exists: true,
      filename: 'CLAUDE.md',
      isBridgeOnly: false,
      hasAgentsBridge: true,
      lineCount: 4,
      headings: ['## Claude Notes'],
    });
    assert.equal(resBridgePlusNotes.brownfield.hasFootprint, true);
  });
});

test('classifies brownfield skills via skills-lock.json, catalog matching, shared-skill disambiguation, and symlink deduplication', async () => {
  await withTempDir('reporig-inspect-brownfield-skills-', async (baseDir) => {
    const lockRepo = path.join(baseDir, 'lock-repo');
    writeFiles(lockRepo, {
      'skills-lock.json': JSON.stringify(
        {
          version: 1,
          skills: {
            brainstorming: {
              source: 'obra/superpowers',
              sourceType: 'github',
            },
            'internal-helper': {
              source: 'acme/internal-pack',
            },
            'gitlab-pack': {
              source: 'ops/gitlab-pack',
              sourceType: 'gitlab',
              sourceUrl: 'https://gitlab.com/ops/gitlab-pack.git',
            },
            'local-only': {
              source: 'local/pack',
              sourceType: 'local',
            },
            reporig: {
              source: 'timothyjordan/reporig',
              sourceType: 'github',
            },
          },
        },
        null,
        2,
      ),
      '.agents/skills/brainstorming/SKILL.md': '---\nname: brainstorming\n---\n',
      '.agents/skills/writing-plans/SKILL.md': '---\nname: writing-plans\n---\n',
      '.agents/skills/internal-helper/SKILL.md': '---\nname: internal-helper\n---\n',
      '.agents/skills/reporig/SKILL.md': '---\nname: reporig\n---\n',
      '.agents/skills/local-audit/SKILL.md': '---\nname: local-audit\n---\n',
      '.claude/skills/local-audit/SKILL.md': '---\nname: local-audit\n---\n',
    });

    const lockRes = await inspectRepo(lockRepo);
    assert.equal(lockRes.brownfield.hasFootprint, true);
    assert.equal(lockRes.brownfield.skills.skillsLock.exists, true);
    assert.deepEqual(lockRes.brownfield.skills.recognizedPacks, [
      {
        source: 'acme/internal-pack',
        url: 'https://github.com/acme/internal-pack.git',
        kind: 'custom',
        matchedSkills: ['internal-helper'],
        via: 'skills-lock',
      },
      {
        source: 'local/pack',
        url: null,
        kind: 'custom',
        matchedSkills: ['local-only'],
        via: 'skills-lock',
      },
      {
        source: 'obra/superpowers',
        url: 'https://github.com/obra/superpowers.git',
        kind: 'spine',
        matchedSkills: ['brainstorming', 'writing-plans'],
        via: 'skills-lock',
      },
      {
        source: 'ops/gitlab-pack',
        url: 'https://gitlab.com/ops/gitlab-pack.git',
        kind: 'custom',
        matchedSkills: ['gitlab-pack'],
        via: 'skills-lock',
      },
    ]);
    assert.deepEqual(lockRes.brownfield.skills.customSkills, [
      { name: 'local-audit', locations: ['.agents/skills', '.claude/skills'] },
    ]);

    const singleSpineSkillRepo = path.join(baseDir, 'single-spine-skill');
    writeFiles(singleSpineSkillRepo, {
      '.agents/skills/code-review/SKILL.md': '---\nname: code-review\n---\n',
    });
    const singleRes = await inspectRepo(singleSpineSkillRepo);
    assert.equal(singleRes.brownfield.hasFootprint, true);
    assert.deepEqual(singleRes.brownfield.skills.recognizedPacks, []);
    assert.deepEqual(singleRes.brownfield.skills.customSkills, [
      { name: 'code-review', locations: ['.agents/skills'] },
    ]);

    const catalogRepo = path.join(baseDir, 'catalog-repo');
    writeFiles(catalogRepo, {
      '.agents/skills/to-spec/SKILL.md': '---\nname: to-spec\n---\n',
      '.agents/skills/code-review/SKILL.md': '---\nname: code-review\n---\n',
      '.agents/skills/impeccable/SKILL.md': '---\nname: impeccable\n---\n',
      '.claude/skills/deploy-helper/SKILL.md': '---\nname: deploy-helper\n---\n',
    });
    const catalogRes = await inspectRepo(catalogRepo);
    assert.equal(catalogRes.brownfield.hasFootprint, true);
    assert.equal(catalogRes.brownfield.skills.claudeSkillsIsSymlinkToAgents, false);
    assert.deepEqual(catalogRes.brownfield.skills.agentsSkills, [
      'code-review',
      'impeccable',
      'to-spec',
    ]);
    assert.deepEqual(catalogRes.brownfield.skills.claudeSkills, ['deploy-helper']);
    assert.deepEqual(catalogRes.brownfield.skills.recognizedPacks, [
      {
        source: 'mattpocock/skills',
        url: 'https://github.com/mattpocock/skills.git',
        kind: 'spine',
        matchedSkills: ['code-review', 'to-spec'],
        via: 'catalog-match',
      },
      {
        source: 'pbakaus/impeccable',
        url: 'https://github.com/pbakaus/impeccable.git',
        kind: 'craft',
        matchedSkills: ['impeccable'],
        via: 'catalog-match',
      },
    ]);
    assert.deepEqual(catalogRes.brownfield.skills.customSkills, [
      { name: 'deploy-helper', locations: ['.claude/skills'] },
    ]);

    const disambigAddyRepo = path.join(baseDir, 'disambig-addy');
    writeFiles(disambigAddyRepo, {
      '.agents/skills/interview-me/SKILL.md': '---\nname: interview-me\n---\n',
      '.agents/skills/test-driven-development/SKILL.md':
        '---\nname: test-driven-development\n---\n',
    });
    const disambigAddyRes = await inspectRepo(disambigAddyRepo);
    assert.deepEqual(disambigAddyRes.brownfield.skills.recognizedPacks, [
      {
        source: 'addyosmani/agent-skills',
        url: 'https://github.com/addyosmani/agent-skills.git',
        kind: 'spine',
        matchedSkills: ['interview-me', 'test-driven-development'],
        via: 'catalog-match',
      },
    ]);

    const disambigTieRepo = path.join(baseDir, 'disambig-tie');
    writeFiles(disambigTieRepo, {
      '.agents/skills/brainstorming/SKILL.md': '---\nname: brainstorming\n---\n',
      '.agents/skills/writing-plans/SKILL.md': '---\nname: writing-plans\n---\n',
      '.agents/skills/interview-me/SKILL.md': '---\nname: interview-me\n---\n',
      '.agents/skills/idea-refine/SKILL.md': '---\nname: idea-refine\n---\n',
      '.agents/skills/test-driven-development/SKILL.md':
        '---\nname: test-driven-development\n---\n',
    });
    const disambigTieRes = await inspectRepo(disambigTieRepo);
    assert.deepEqual(disambigTieRes.brownfield.skills.recognizedPacks, [
      {
        source: 'addyosmani/agent-skills',
        url: 'https://github.com/addyosmani/agent-skills.git',
        kind: 'spine',
        matchedSkills: ['idea-refine', 'interview-me'],
        via: 'catalog-match',
      },
      {
        source: 'obra/superpowers',
        url: 'https://github.com/obra/superpowers.git',
        kind: 'spine',
        matchedSkills: ['brainstorming', 'test-driven-development', 'writing-plans'],
        via: 'catalog-match',
      },
    ]);

    const symlinkRepo = path.join(baseDir, 'symlink-repo');
    writeFiles(symlinkRepo, {
      '.agents/skills/brainstorming/SKILL.md': '---\nname: brainstorming\n---\n',
      '.agents/skills/writing-plans/SKILL.md': '---\nname: writing-plans\n---\n',
    });
    fs.mkdirSync(path.join(symlinkRepo, '.claude'), { recursive: true });
    fs.symlinkSync('../.agents/skills', path.join(symlinkRepo, '.claude', 'skills'));

    const symlinkRes = await inspectRepo(symlinkRepo);
    assert.equal(symlinkRes.brownfield.skills.claudeSkillsIsSymlinkToAgents, true);
    assert.deepEqual(symlinkRes.brownfield.skills.claudeSkills, []);
    assert.deepEqual(symlinkRes.brownfield.skills.agentsSkills, [
      'brainstorming',
      'writing-plans',
    ]);
  });
});

test('TJ-1962: detects stackSignals across React, React Native, Postgres, and Swift ecosystems', async () => {
  await withTempDir('reporig-inspect-stack-signals-', async (baseDir) => {
    const rnOnlyDir = path.join(baseDir, 'rn-only');
    writeFiles(rnOnlyDir, {
      'package.json': JSON.stringify({
        name: 'mobile-app',
        dependencies: {
          react: '^19.0.0',
          'react-native': '0.78.0',
          expo: '~53.0.0',
        },
      }),
    });
    assert.deepEqual((await inspectRepo(rnOnlyDir)).stackSignals, {
      hasReact: false,
      hasReactNative: true,
      hasPostgres: false,
      hasSwift: false,
    });

    const rnPlusWebDir = path.join(baseDir, 'rn-plus-web');
    writeFiles(rnPlusWebDir, {
      'package.json': JSON.stringify({
        name: 'universal-app',
        dependencies: {
          react: '^19.0.0',
          'react-native': '0.78.0',
          'react-dom': '^19.0.0',
        },
      }),
    });
    assert.deepEqual((await inspectRepo(rnPlusWebDir)).stackSignals, {
      hasReact: true,
      hasReactNative: true,
      hasPostgres: false,
      hasSwift: false,
    });

    const rnPlusNextDir = path.join(baseDir, 'rn-plus-next');
    writeFiles(rnPlusNextDir, {
      'package.json': JSON.stringify({
        name: 'solito-monorepo',
        dependencies: {
          react: '^19.0.0',
          'react-native': '0.78.0',
          next: '^15.2.0',
        },
      }),
    });
    assert.deepEqual((await inspectRepo(rnPlusNextDir)).stackSignals, {
      hasReact: true,
      hasReactNative: true,
      hasPostgres: false,
      hasSwift: false,
    });

    const pgCases = [
      {
        name: 'js-pg',
        files: {
          'package.json': JSON.stringify({
            name: 'api',
            dependencies: { pg: '^8.13.0' },
          }),
        },
        expected: true,
      },
      {
        name: 'js-drizzle-supabase',
        files: {
          'package.json': JSON.stringify({
            name: 'api',
            dependencies: { 'drizzle-orm': '^0.40.0', '@supabase/supabase-js': '^2.49.0' },
          }),
        },
        expected: true,
      },
      {
        name: 'py-pyproject',
        files: {
          'pyproject.toml': '[project]\nname = "svc"\ndependencies = ["psycopg[binary]>=3.2"]\n',
        },
        expected: true,
      },
      {
        name: 'py-requirements',
        files: {
          'requirements-prod.txt': 'fastapi==0.115.0\nasyncpg==0.30.0\n',
        },
        expected: true,
      },
      {
        name: 'rust-sqlx',
        files: {
          'Cargo.toml': '[package]\nname = "svc"\n[dependencies]\nsqlx = "0.8"\n',
        },
        expected: true,
      },
      {
        name: 'rust-diesel-sqlite',
        files: {
          'Cargo.toml':
            '[package]\nname = "svc"\n[dependencies]\ndiesel = { version = "2.2", features = ["sqlite"] }\n',
        },
        expected: false,
      },
      {
        name: 'rust-diesel-postgres',
        files: {
          'Cargo.toml':
            '[package]\nname = "svc"\n[dependencies]\ndiesel = { version = "2.2", features = ["postgres"] }\n',
        },
        expected: true,
      },
      {
        name: 'go-pgx',
        files: {
          'go.mod': 'module example.com/svc\n\nrequire github.com/jackc/pgx/v5 v5.7.2\n',
        },
        expected: true,
      },
      {
        name: 'prisma-postgres',
        files: {
          'prisma/schema.prisma':
            'datasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}\n',
        },
        expected: true,
      },
      {
        name: 'prisma-sqlite',
        files: {
          'prisma/schema.prisma':
            'datasource db {\n  provider = "sqlite"\n  url = "file:./dev.db"\n}\n',
        },
        expected: false,
      },
      {
        name: 'supabase-toml',
        files: {
          'supabase/config.toml': 'project_id = "local-dev"\n',
        },
        expected: true,
      },
      {
        name: 'docker-compose-pg',
        files: {
          'docker-compose.yml': 'services:\n  db:\n    image: postgres:16-alpine\n',
        },
        expected: true,
      },
    ];

    for (const tc of pgCases) {
      const caseDir = path.join(baseDir, tc.name);
      writeFiles(caseDir, tc.files);
      const res = await inspectRepo(caseDir);
      assert.equal(res.stackSignals.hasPostgres, tc.expected, `${tc.name} hasPostgres`);
    }

    const swiftPkgDir = path.join(baseDir, 'swift-pkg');
    writeFiles(swiftPkgDir, {
      'Package.swift': '// swift-tools-version: 6.0\n',
    });
    assert.equal((await inspectRepo(swiftPkgDir)).stackSignals.hasSwift, true);

    const swiftSrcDir = path.join(baseDir, 'swift-src');
    writeFiles(swiftSrcDir, {
      'Sources/App.swift': 'import SwiftUI\n',
    });
    assert.equal((await inspectRepo(swiftSrcDir)).stackSignals.hasSwift, true);

    const xcodeDir = path.join(baseDir, 'xcode-proj');
    fs.mkdirSync(path.join(xcodeDir, 'DemoApp.xcodeproj'), { recursive: true });
    assert.equal((await inspectRepo(xcodeDir)).stackSignals.hasSwift, true);
  });
});

test('TJ-1962: attributes brownfield #subpack skills via skills-lock.json and unambiguous skillNames', async () => {
  const injectedKeys = [
    'vercel-labs/agent-skills#writing-guidelines',
    'vercel-labs/agent-skills#react-web',
    'synthetic/pack-a',
    'synthetic/pack-b',
  ];
  const previousEntries = new Map(
    injectedKeys.map((key) => [key, CURATED_SKILLS[key]]),
  );

  CURATED_SKILLS['vercel-labs/agent-skills#writing-guidelines'] = {
    source: 'vercel-labs/agent-skills#writing-guidelines',
    url: 'https://github.com/vercel-labs/agent-skills.git',
    label: 'Writing Guidelines',
    kind: 'craft',
    defaultWhen: 'always',
    includePaths: ['skills/writing-guidelines/**'],
    excludePaths: [],
    skillNames: ['writing-guidelines'],
    description: 'Writing guidelines.',
  };
  CURATED_SKILLS['vercel-labs/agent-skills#react-web'] = {
    source: 'vercel-labs/agent-skills#react-web',
    url: 'https://github.com/vercel-labs/agent-skills.git',
    label: 'React Web',
    kind: 'craft',
    defaultWhen: 'hasReact',
    includePaths: ['skills/react-best-practices/**', 'skills/composition-patterns/**'],
    excludePaths: [],
    skillNames: ['composition-patterns', 'react-best-practices'],
    description: 'React web craft.',
  };
  CURATED_SKILLS['synthetic/pack-a'] = {
    source: 'synthetic/pack-a',
    url: 'https://github.com/synthetic/pack-a.git',
    label: 'Pack A',
    kind: 'craft',
    defaultWhen: null,
    includePaths: [],
    excludePaths: [],
    skillNames: ['shared-skill'],
    description: 'Synthetic pack A.',
  };
  CURATED_SKILLS['synthetic/pack-b'] = {
    source: 'synthetic/pack-b',
    url: 'https://github.com/synthetic/pack-b.git',
    label: 'Pack B',
    kind: 'craft',
    defaultWhen: null,
    includePaths: [],
    excludePaths: [],
    skillNames: ['shared-skill'],
    description: 'Synthetic pack B.',
  };

  try {
    await withTempDir('reporig-inspect-subpack-brownfield-', async (baseDir) => {
      const subpackLockDir = path.join(baseDir, 'subpack-lock');
      writeFiles(subpackLockDir, {
        'skills-lock.json': JSON.stringify(
          {
            version: 1,
            skills: {
              'writing-guidelines': {
                source: 'vercel-labs/agent-skills',
                sourceType: 'github',
              },
              'deploy-to-vercel': {
                source: 'vercel-labs/agent-skills',
                sourceType: 'github',
              },
            },
          },
          null,
          2,
        ),
        '.agents/skills/writing-guidelines/SKILL.md': '---\nname: writing-guidelines\n---\n',
        '.agents/skills/deploy-to-vercel/SKILL.md': '---\nname: deploy-to-vercel\n---\n',
      });

      const lockRes = await inspectRepo(subpackLockDir);
      assert.deepEqual(lockRes.brownfield.skills.recognizedPacks, [
        {
          source: 'vercel-labs/agent-skills',
          url: 'https://github.com/vercel-labs/agent-skills.git',
          kind: 'custom',
          matchedSkills: ['deploy-to-vercel'],
          via: 'skills-lock',
        },
        {
          source: 'vercel-labs/agent-skills#writing-guidelines',
          url: 'https://github.com/vercel-labs/agent-skills.git',
          kind: 'craft',
          matchedSkills: ['writing-guidelines'],
          via: 'skills-lock',
        },
      ]);

      const unlockedDir = path.join(baseDir, 'subpack-unlocked');
      writeFiles(unlockedDir, {
        '.agents/skills/composition-patterns/SKILL.md':
          '---\nname: composition-patterns\n---\n',
        '.agents/skills/react-best-practices/SKILL.md':
          '---\nname: react-best-practices\n---\n',
        '.agents/skills/shared-skill/SKILL.md': '---\nname: shared-skill\n---\n',
      });

      const unlockedRes = await inspectRepo(unlockedDir);
      assert.deepEqual(unlockedRes.brownfield.skills.recognizedPacks, [
        {
          source: 'vercel-labs/agent-skills#react-web',
          url: 'https://github.com/vercel-labs/agent-skills.git',
          kind: 'craft',
          matchedSkills: ['composition-patterns', 'react-best-practices'],
          via: 'catalog-match',
        },
      ]);
      assert.deepEqual(unlockedRes.brownfield.skills.customSkills, [
        { name: 'shared-skill', locations: ['.agents/skills'] },
      ]);
    });
  } finally {
    for (const [key, prev] of previousEntries.entries()) {
      if (prev === undefined) {
        delete CURATED_SKILLS[key];
      } else {
        CURATED_SKILLS[key] = prev;
      }
    }
  }
});

test('TJ-1960: excludes both reporig and reporig-audit from brownfield customSkills and hasFootprint', async () => {
  await withTempDir('reporig-inspect-self-skills-', async (dir) => {
    writeFiles(dir, {
      '.agents/skills/reporig/SKILL.md': '---\nname: reporig\n---\n',
      '.agents/skills/reporig-audit/SKILL.md': '---\nname: reporig-audit\n---\n',
      'skills-lock.json': JSON.stringify(
        {
          skills: {
            reporig: { source: 'timothyjordan/reporig', sourceType: 'github' },
            'reporig-audit': {
              source: 'timothyjordan/reporig',
              sourceType: 'github',
            },
          },
        },
        null,
        2,
      ),
    });

    const withLock = await inspectRepo(dir);
    assert.deepEqual(withLock.brownfield.skills.recognizedPacks, []);
    assert.deepEqual(withLock.brownfield.skills.customSkills, []);

    fs.rmSync(path.join(dir, 'skills-lock.json'));
    const withoutLock = await inspectRepo(dir);
    assert.equal(withoutLock.brownfield.hasFootprint, false);
    assert.deepEqual(withoutLock.brownfield.skills.customSkills, []);
    assert.deepEqual(withoutLock.installedSkills, ['reporig', 'reporig-audit']);
  });
});

test('TJ-2277: inspectRepo detects host repository license and computes catalogLicenseAdvisories', async () => {
  await withTempDir('reporig-inspect-license-', async (dir) => {
    writeFiles(dir, {
      LICENSE: [
        'Apache License',
        'Version 2.0, January 2004',
        'http://www.apache.org/licenses/',
      ].join('\n'),
      'package.json': JSON.stringify({ name: 'oss-app', license: 'Apache-2.0' }),
    });

    const res = await inspectRepo(dir);
    assert.deepEqual(res.license, {
      spdx: 'Apache-2.0',
      source: 'LICENSE',
      isOpenSource: true,
    });
    assert.equal(
      res.catalogLicenseAdvisories.some((a) => a.source.startsWith('trailofbits/skills')),
      false,
      'ShareAlike Trail of Bits packs must not be in the curated catalog',
    );
    assert.equal(
      res.catalogLicenseAdvisories.some((a) => a.status === 'incompatible'),
      false,
      'All curated packs should be compatible with an Apache-2.0 host',
    );

    const vercelAdvisory = res.catalogLicenseAdvisories.find(
      (a) => a.source === 'vercel-labs/agent-skills#writing-guidelines',
    );
    assert.ok(vercelAdvisory, 'Expected README-only license warning for vercel-labs/agent-skills');
    assert.equal(vercelAdvisory.status, 'warning');
    assert.equal(vercelAdvisory.code, 'readme-only-license');
    assert.equal(vercelAdvisory.excludeFromDefaults, false);
  });

  await withTempDir('reporig-inspect-license-gpl2-', async (dir) => {
    writeFiles(dir, {
      LICENSE: [
        'GNU GENERAL PUBLIC LICENSE',
        'Version 2, June 1991',
      ].join('\n'),
    });

    const res = await inspectRepo(dir);
    assert.equal(res.license.spdx, 'GPL-2.0-only');
    const apacheAdvisory = res.catalogLicenseAdvisories.find(
      (a) => a.source === 'pbakaus/impeccable',
    );
    assert.ok(apacheAdvisory, 'Expected GPL-2.0-only incompatibility advisory for Apache-2.0 pack');
    assert.equal(apacheAdvisory.status, 'incompatible');
    assert.equal(apacheAdvisory.excludeFromDefaults, true);
  });
});

test('inspectRepo exposes managementMode for unrigged, full, and audit-managed repositories', async () => {
  await withTempDir('reporig-inspect-mgmt-mode-', async (baseDir) => {
    const unriggedDir = path.join(baseDir, 'unrigged');
    writeFiles(unriggedDir, {
      'package.json': JSON.stringify({ name: 'unrigged' }),
    });
    const unriggedRes = await inspectRepo(unriggedDir);
    assert.equal(unriggedRes.mode, 'setup');
    assert.equal(unriggedRes.managementMode, null);

    const fullDir = path.join(baseDir, 'full');
    const fullCfg = buildConfigFromPreset('lightweight', {
      project: { name: 'full-app', packageManager: 'npm', commands: {} },
    });
    writeFiles(fullDir, {
      '.agents/reporig.json': JSON.stringify(fullCfg, null, 2),
    });
    const fullRes = await inspectRepo(fullDir);
    assert.equal(fullRes.mode, 'update');
    assert.equal(fullRes.managementMode, 'full');

    const auditDir = path.join(baseDir, 'audit');
    const auditCfg = buildAuditConfig({
      project: { name: 'audit-app', packageManager: 'npm', commands: {} },
    });
    writeFiles(auditDir, {
      '.agents/reporig.json': JSON.stringify(auditCfg, null, 2),
    });
    const auditRes = await inspectRepo(auditDir);
    assert.equal(auditRes.mode, 'update');
    assert.equal(auditRes.managementMode, 'audit');
  });
});

test('inspect.mjs and inspect.test.mjs contain zero em dashes and zero spaced hyphens', () => {
  const files = [
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'inspect.mjs'),
    path.join(REPO_ROOT, 'tests', 'inspect.test.mjs'),
  ];
  for (const filePath of files) {
    const text = fs.readFileSync(filePath, 'utf8');
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${filePath}`);
    assert.equal(/ --? /.test(text), false, `Found spaced hyphen in ${filePath}`);
  }
});
