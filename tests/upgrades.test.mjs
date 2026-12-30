import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPORIG_VERSION,
  CURATED_SKILLS,
} from '../skills/reporig/scripts/catalog.mjs';
import {
  buildAuditConfig,
  buildConfigFromPreset,
  validateConfig,
} from '../skills/reporig/scripts/schema.mjs';
import { loadAuditRubricMeta } from '../skills/reporig/scripts/rubric.mjs';
import { applyAgentsMd } from '../skills/reporig/scripts/render-agents-md.mjs';
import {
  computeGitignoreUpdate,
  detectEslintIgnoreTarget,
  checkEslintIgnoreHygiene,
  inferRepoHarnesses,
  compareSemver,
  matchesPrGreenThenTestCustomGate,
  UPGRADE_ADVISORIES,
  collectBaselineEvaluatedIds,
  evaluateRepoUpgrades,
  draftUpgradedConfig,
} from '../skills/reporig/scripts/upgrades.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('compareSemver handles less than, equality, greater than, and invalid formats', () => {
  assert.equal(compareSemver('0.1.0', '0.1.1'), -1);
  assert.equal(compareSemver('0.1.1', '0.1.1'), 0);
  assert.equal(compareSemver('0.2.0', '0.1.1'), 1);
  assert.equal(compareSemver('1.0.0', '0.9.9'), 1);
  assert.equal(compareSemver('0.1.0', '1.0.0'), -1);
  assert.equal(compareSemver('0.10.0', '0.2.0'), 1);

  assert.equal(compareSemver('0.1', '0.1.0'), null);
  assert.equal(compareSemver('0.1.0-alpha', '0.1.0'), null);
  assert.equal(compareSemver('v0.1.0', '0.1.0'), null);
  assert.equal(compareSemver('unreleased', '0.1.0'), null);
  assert.equal(compareSemver(null, '0.1.0'), null);
  assert.equal(compareSemver('0.1.0', undefined), null);
  assert.equal(compareSemver(123, '0.1.0'), null);
});

test('computeGitignoreUpdate, detectEslintIgnoreTarget, checkEslintIgnoreHygiene, and inferRepoHarnesses work as expected', () => {
  const nullResult = computeGitignoreUpdate(null);
  assert.equal(nullResult.shouldUpdate, true);
  assert.equal(nullResult.content, '.env*\n!.env.example\n');

  const cleanResult = computeGitignoreUpdate('.env*\n!.env.example\n');
  assert.equal(cleanResult.shouldUpdate, false);

  const missingExample = computeGitignoreUpdate('node_modules\n.env*\n');
  assert.equal(missingExample.shouldUpdate, true);
  assert.ok(missingExample.content.includes('!.env.example'));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-upgrades-helpers-'));
  try {
    assert.equal(detectEslintIgnoreTarget(tmp), null);
    assert.equal(checkEslintIgnoreHygiene(tmp), null);
    assert.deepEqual(inferRepoHarnesses(tmp), ['claude-code']);

    fs.writeFileSync(path.join(tmp, 'CLAUDE.md'), '# Claude');
    fs.mkdirSync(path.join(tmp, '.cursor'));
    assert.deepEqual(inferRepoHarnesses(tmp), ['claude-code', 'cursor']);

    fs.writeFileSync(path.join(tmp, 'eslint.config.mjs'), 'export default [];\n');
    const detected = detectEslintIgnoreTarget(tmp);
    assert.notEqual(detected, null);
    assert.equal(detected.fileName, 'eslint.config.mjs');
    assert.match(detected.warning, /without "\.agents\/\*\*"/);
    assert.equal(detected.externalAction, "Add '.agents/**' to ignores in eslint.config.mjs");
    assert.equal(checkEslintIgnoreHygiene(tmp), detected.warning);

    fs.writeFileSync(path.join(tmp, 'eslint.config.mjs'), 'export default [{ ignores: [".agents/**"] }];\n');
    assert.equal(detectEslintIgnoreTarget(tmp), null);
    assert.equal(checkEslintIgnoreHygiene(tmp), null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('legacy 0.1.0 config surfaces testbotpro, no-em-dashes, and universal-harnesses advisories', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-upgrades-legacy-'));
  try {
    const rawLegacy = buildConfigFromPreset('spec-driven', {
      reporigVersion: '0.1.0',
      project: { name: 'legacy-demo', description: 'desc', packageManager: 'npm' },
      harnesses: ['claude-code', 'antigravity'],
      sdlc: {
        writingStyle: { plainEnglish: true, noEmDashes: true },
      },
      providers: {
        issues: { id: 'linear', projectHint: 'reporig' },
      },
      skills: {
        packs: [
          {
            source: 'obra/superpowers',
            url: 'https://github.com/obra/superpowers.git',
            kind: 'spine',
            installedDirs: ['superpowers'],
            commitSha: 'abc',
            installedAt: new Date().toISOString(),
          },
          {
            source: 'timothyjordan/testbotpro',
            url: 'https://github.com/timothyjordan/testbotpro.git',
            kind: 'verification',
            installedDirs: ['testbotpro'],
            commitSha: 'def',
            installedAt: new Date().toISOString(),
          },
        ],
      },
    });
    delete rawLegacy.evaluatedUpgrades;

    const validated = validateConfig(rawLegacy);
    assert.equal(validated.valid, true);

    const inspection = {
      commands: {
        install: 'npm install',
        dev: null,
        build: null,
        lint: null,
        typecheck: null,
        testUnit: 'npm test',
        testE2e: null,
      },
      ciProvider: 'github-actions',
      hasPlaywright: false,
      hasFrontendUi: false,
      hasWebSurface: false,
    };

    const evaluatedLinear = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: rawLegacy,
      config: validated.value,
      inspection,
    });

    assert.equal(evaluatedLinear.previousReporigVersion, '0.1.0');
    assert.equal(evaluatedLinear.currentReporigVersion, REPORIG_VERSION);
    assert.equal(evaluatedLinear.versionChanged, true);
    assert.equal(evaluatedLinear.hasRecommendations, true);

    const vetoIds = evaluatedLinear.vetoItems.map((item) => item.id);
    assert.equal(vetoIds.includes('2026-11-13-decouple-testbotpro'), false);
    assert.ok(vetoIds.includes('2026-11-13-neutral-no-em-dashes'));

    const questionIds = evaluatedLinear.questionnaireItems.map((item) => item.id);
    assert.ok(questionIds.includes('2026-11-13-universal-harnesses'));

    const harnessQuestionLinear = evaluatedLinear.questionnaireItems.find(
      (item) => item.id === '2026-11-13-universal-harnesses',
    );
    const cliOptLinear = harnessQuestionLinear.options.find(
      (opt) => opt.id === 'universal-with-cli-fallback',
    );
    const mcpOptLinear = harnessQuestionLinear.options.find(
      (opt) => opt.id === 'universal-mcp-only',
    );
    const keepOptLinear = harnessQuestionLinear.options.find(
      (opt) => opt.id === 'keep-current',
    );
    assert.equal(cliOptLinear.recommended, true);
    assert.equal(mcpOptLinear.recommended, false);
    assert.equal(keepOptLinear.recommended, false);

    const rawGithubIssues = structuredClone(rawLegacy);
    rawGithubIssues.providers.issues.id = 'github-issues';
    const valGithub = validateConfig(rawGithubIssues).value;

    const evaluatedGithub = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: rawGithubIssues,
      config: valGithub,
      inspection,
    });
    const harnessQuestionGithub = evaluatedGithub.questionnaireItems.find(
      (item) => item.id === '2026-11-13-universal-harnesses',
    );
    const universalOptGithub = harnessQuestionGithub.options.find(
      (opt) => opt.id === 'universal-layout',
    );
    const keepOptGithub = harnessQuestionGithub.options.find(
      (opt) => opt.id === 'keep-current',
    );
    assert.equal(universalOptGithub.recommended, true);
    assert.equal(keepOptGithub.recommended, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('pre-existing 0.1.1 config without evaluatedUpgrades skips 0.1.1 advisories, but synthetic 0.2.0 advisory fires', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-upgrades-existing-'));
  try {
    const rawExisting = buildConfigFromPreset('spec-driven', {
      reporigVersion: '0.1.1',
      project: { name: 'app', description: '', packageManager: 'npm' },
      harnesses: [],
      sdlc: {
        writingStyle: { plainEnglish: true, noEmDashes: true },
      },
      providers: {
        issues: { id: 'linear' },
      },
      skills: {
        packs: [
          {
            source: 'timothyjordan/testbotpro',
            url: 'https://github.com/timothyjordan/testbotpro.git',
            kind: 'verification',
            installedDirs: ['testbotpro'],
            commitSha: 'def',
            installedAt: new Date().toISOString(),
          },
        ],
      },
    });
    delete rawExisting.evaluatedUpgrades;

    const validated = validateConfig(rawExisting);
    assert.equal(validated.valid, true);
    const config = validated.value;
    const inspection = { commands: {}, ciProvider: 'github-actions', hasPlaywright: false };

    const evaluatedStandard = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: rawExisting,
      config,
      inspection,
    });
    const vetoIdsStandard = evaluatedStandard.vetoItems.map((item) => item.id);
    assert.equal(vetoIdsStandard.includes('2026-11-13-decouple-testbotpro'), false);
    assert.equal(vetoIdsStandard.includes('2026-11-13-neutral-no-em-dashes'), false);
    assert.equal(
      evaluatedStandard.questionnaireItems.some((item) => item.id === '2026-11-13-universal-harnesses'),
      false,
    );

    // Legacy 0.1.1 config with harnesses still fires universal-harnesses advisory
    const rawLegacy011 = structuredClone(rawExisting);
    rawLegacy011.harnesses = ['claude-code', 'antigravity'];
    const valLegacy011 = validateConfig(rawLegacy011).value;
    const evaluatedLegacy011 = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: rawLegacy011,
      config: valLegacy011,
      inspection,
    });
    assert.equal(
      evaluatedLegacy011.questionnaireItems.some(
        (item) => item.id === '2026-11-13-universal-harnesses',
      ),
      true,
    );

    const syntheticAdvisories = [
      ...UPGRADE_ADVISORIES,
      {
        id: '2026-12-01-synthetic-future-advisory',
        kind: 'veto',
        category: 'recommendation-change',
        introducedIn: '0.2.0',
        title: 'Synthetic Future Advisory',
        rationale: 'Testing future advisory trigger.',
        recommendedAction: 'Apply future change',
        changesConfig: true,
        requiresApply: true,
        requiresSkillSync: false,
        trackInEvaluated: true,
        externalAction: null,
        appliesWhen: () => true,
        transform: (draft) => {
          draft.project.name = 'future-app';
        },
      },
    ];

    const evaluatedSynthetic = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: rawExisting,
      config,
      inspection,
      advisories: syntheticAdvisories,
    });
    const syntheticVetoIds = evaluatedSynthetic.vetoItems.map((item) => item.id);
    assert.ok(syntheticVetoIds.includes('2026-12-01-synthetic-future-advisory'));
    assert.ok(evaluatedSynthetic.pendingEvaluatedIds.includes('2026-12-01-synthetic-future-advisory'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('collectBaselineEvaluatedIds records advisories and active signals, preventing duplicate nags', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-baseline-'));
  try {
    fs.writeFileSync(path.join(tmp, 'eslint.config.js'), 'export default [];\n');

    const inspection = {
      commands: {
        install: 'pnpm install',
        dev: 'pnpm dev',
        build: null,
        lint: 'pnpm lint',
        typecheck: null,
        testUnit: 'pnpm test',
        testE2e: 'pnpm test:e2e',
      },
      ciProvider: 'github-actions',
      hasPlaywright: true,
      hasFrontendUi: true,
      hasWebSurface: false,
    };

    const baselineIds = collectBaselineEvaluatedIds(tmp, inspection);
    assert.equal(baselineIds.includes('2026-11-13-decouple-testbotpro'), false);
    assert.ok(baselineIds.includes('2026-11-13-neutral-no-em-dashes'));
    assert.ok(baselineIds.includes('signal:curated-skill:pbakaus/impeccable'));
    assert.ok(baselineIds.includes('signal:playwright-e2e'));
    assert.ok(baselineIds.includes('signal:ci-provider:github-actions'));
    assert.ok(baselineIds.includes('signal:command:install:pnpm install'));
    assert.ok(baselineIds.includes('signal:command:lint:pnpm lint'));
    assert.ok(baselineIds.includes('hygiene:eslint-ignore'));
    assert.equal(baselineIds.includes('signal:command:testE2e:pnpm test:e2e'), false);

    const configWithBaseline = buildConfigFromPreset('spec-driven', {
      evaluatedUpgrades: baselineIds,
      project: { commands: { install: 'pnpm install' } },
    });

    const evaluated = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: { evaluatedUpgrades: baselineIds },
      config: configWithBaseline,
      inspection,
    });
    assert.equal(evaluated.vetoItems.some((item) => item.id.startsWith('signal:')), false);
    assert.equal(evaluated.vetoItems.some((item) => item.id === 'hygiene:eslint-ignore'), false);

    const inspectionWithNewCommand = {
      ...inspection,
      commands: {
        ...inspection.commands,
        build: 'pnpm build',
      },
    };
    const evaluatedNewSignal = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: { evaluatedUpgrades: baselineIds },
      config: configWithBaseline,
      inspection: inspectionWithNewCommand,
    });
    const newVetoIds = evaluatedNewSignal.vetoItems.map((item) => item.id);
    assert.ok(newVetoIds.includes('signal:command:build:pnpm build'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('drift:managed-files detects file changes, throws on malformed fence, and stays out of pendingEvaluatedIds', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-drift-'));
  try {
    const config = buildConfigFromPreset('spec-driven', {
      project: { name: 'drift-test', description: 'drift test', packageManager: 'npm', commands: {} },
      harnesses: ['claude-code', 'antigravity'],
      providers: { issues: { id: 'linear', projectHint: 'reporig' } },
    });
    const inspection = { commands: {}, ciProvider: 'none', hasPlaywright: false };

    const evaluatedMissingFiles = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: { evaluatedUpgrades: [] },
      config,
      inspection,
    });
    const driftItem = evaluatedMissingFiles.vetoItems.find((item) => item.id === 'drift:managed-files');
    assert.notEqual(driftItem, undefined);
    assert.equal(driftItem.trackInEvaluated, false);
    assert.equal(driftItem.changesConfig, false);
    assert.equal(driftItem.requiresApply, true);
    assert.equal(evaluatedMissingFiles.pendingEvaluatedIds.includes('drift:managed-files'), false);
    assert.match(driftItem.recommendedAction, /AGENTS\.md/);

    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), '<!-- reporig:start -->\nOnly start marker without end\n');
    assert.throws(
      () => {
        evaluateRepoUpgrades({
          cwd: tmp,
          rawConfigObject: { evaluatedUpgrades: [] },
          config,
          inspection,
        });
      },
      /Malformed reporig fence/,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('draftUpgradedConfig applies accepted veto items, records evaluated upgrades, and handles questionnaire answers', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-draft-'));
  try {
    const rawLegacy = buildConfigFromPreset('spec-driven', {
      reporigVersion: '0.1.0',
      project: { name: 'legacy-demo', description: 'desc', packageManager: 'npm' },
      harnesses: ['claude-code', 'antigravity'],
      sdlc: {
        writingStyle: { plainEnglish: true, noEmDashes: true },
      },
      providers: {
        issues: { id: 'linear', projectHint: 'reporig' },
        ci: { id: 'local-only' },
      },
      skills: {
        packs: [
          {
            source: 'timothyjordan/testbotpro',
            url: 'https://github.com/timothyjordan/testbotpro.git',
            kind: 'verification',
            installedDirs: ['testbotpro'],
            commitSha: 'def',
            installedAt: new Date().toISOString(),
          },
        ],
      },
    });
    delete rawLegacy.evaluatedUpgrades;
    const config = validateConfig(rawLegacy).value;
    const inspection = {
      commands: {
        install: 'npm install',
        dev: null,
        build: null,
        lint: null,
        typecheck: null,
        testUnit: 'npm test',
        testE2e: null,
      },
      ciProvider: 'github-actions',
      hasPlaywright: false,
    };

    const draftAll = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: rawLegacy,
      config,
      inspection,
      accept: 'all',
      answers: {
        '2026-11-13-universal-harnesses': 'universal-with-cli-fallback',
      },
    });

    assert.equal(draftAll.config.reporigVersion, REPORIG_VERSION);
    assert.equal(draftAll.config.sdlc.writingStyle.noEmDashes, false);
    assert.equal(draftAll.config.skills.packs.some((p) => p.source === 'timothyjordan/testbotpro'), true);
    assert.deepEqual(draftAll.config.harnesses, []);
    assert.equal(draftAll.config.providers.issues.includeCliFallback, true);
    assert.equal(draftAll.requiresApply, true);
    assert.equal(draftAll.requiresSkillSync, true);
    assert.equal(draftAll.config.evaluatedUpgrades.includes('2026-11-13-decouple-testbotpro'), false);
    assert.ok(draftAll.config.evaluatedUpgrades.includes('2026-11-13-neutral-no-em-dashes'));
    assert.ok(draftAll.config.evaluatedUpgrades.includes('2026-11-13-universal-harnesses'));

    const alwaysSkillSignalIds = Object.values(CURATED_SKILLS)
      .filter((s) => s.choiceGroup === null && s.defaultWhen === 'always')
      .map((s) => `signal:curated-skill:${s.source}`);

    const draftVetoNoEmDashes = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: rawLegacy,
      config,
      inspection,
      accept: 'all',
      veto: ['2026-11-13-neutral-no-em-dashes', ...alwaysSkillSignalIds],
      answers: {
        '2026-11-13-universal-harnesses': 'keep-current',
      },
    });

    assert.ok(draftVetoNoEmDashes.vetoedIds.includes('2026-11-13-neutral-no-em-dashes'));
    assert.equal(draftVetoNoEmDashes.config.sdlc.writingStyle.noEmDashes, true);
    assert.equal(draftVetoNoEmDashes.config.skills.packs.some((p) => p.source === 'timothyjordan/testbotpro'), true);
    assert.equal(draftVetoNoEmDashes.requiresSkillSync, false);
    assert.equal(draftVetoNoEmDashes.requiresApply, true);
    assert.deepEqual(draftVetoNoEmDashes.config.harnesses, ['claude-code', 'antigravity']);
    assert.ok(draftVetoNoEmDashes.config.evaluatedUpgrades.includes('2026-11-13-neutral-no-em-dashes'));
    assert.ok(draftVetoNoEmDashes.config.evaluatedUpgrades.includes('2026-11-13-universal-harnesses'));

    const draftUniversalMcpOnly = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: rawLegacy,
      config,
      inspection,
      accept: 'all',
      veto: 'drift:managed-files',
      answers: {
        '2026-11-13-universal-harnesses': 'universal-mcp-only',
      },
    });
    assert.deepEqual(draftUniversalMcpOnly.config.harnesses, []);
    assert.equal(draftUniversalMcpOnly.config.providers.issues.includeCliFallback, false);
    assert.equal(draftUniversalMcpOnly.requiresApply, true);
    assert.ok(draftUniversalMcpOnly.vetoedIds.includes('drift:managed-files'));

    fs.writeFileSync(path.join(tmp, 'eslint.config.mjs'), 'export default [];\n');
    const draftWithExternalAction = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: rawLegacy,
      config,
      inspection,
      accept: 'hygiene:eslint-ignore',
      answers: {
        '2026-11-13-universal-harnesses': 'keep-current',
      },
    });
    assert.ok(draftWithExternalAction.externalActions.includes("Add '.agents/**' to ignores in eslint.config.mjs"));

    const draftNone = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: rawLegacy,
      config,
      inspection,
      accept: 'none',
      answers: {},
    });
    assert.equal(draftNone.acceptedVetoIds.length, 0);
    assert.equal(draftNone.requiresApply, false);
    assert.equal(draftNone.requiresSkillSync, false);
    assert.deepEqual(draftNone.config.harnesses, ['claude-code', 'antigravity']);
    assert.equal(draftNone.config.sdlc.writingStyle.noEmDashes, true);
    assert.ok(draftNone.config.evaluatedUpgrades.includes('2026-11-13-universal-harnesses'));

    assert.throws(
      () => {
        draftUpgradedConfig({
          cwd: tmp,
          rawConfigObject: rawLegacy,
          config,
          inspection,
          accept: 'all',
          answers: {},
        });
      },
      (err) => err.errors && err.errors.some((e) => e.includes('Missing required answer')),
    );

    assert.throws(
      () => {
        draftUpgradedConfig({
          cwd: tmp,
          rawConfigObject: rawLegacy,
          config,
          inspection,
          accept: 'all',
          answers: { '2026-11-13-universal-harnesses': 'invalid-option' },
        });
      },
      (err) => err.errors && err.errors.some((e) => e.includes('Invalid option')),
    );

    assert.throws(
      () => {
        draftUpgradedConfig({
          cwd: tmp,
          rawConfigObject: rawLegacy,
          config,
          inspection,
          accept: 'none',
          veto: ['2026-11-13-neutral-no-em-dashes'],
        });
      },
      (err) => err.errors && err.errors.some((e) => e.includes('Combining')),
    );

    assert.throws(
      () => {
        draftUpgradedConfig({
          cwd: tmp,
          rawConfigObject: rawLegacy,
          config,
          inspection,
          accept: ['unknown-upgrade-id'],
        });
      },
      (err) => err.errors && err.errors.some((e) => e.includes('Unknown upgrade ID')),
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('TJ-1962: matchesCatalogCondition drives curated-skill signals and signal:postgres-craft questionnaire', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-upgrades-tj1962-'));
  try {
    const baseCfg = buildConfigFromPreset('spec-driven', {
      project: { name: 'pg-go-app', description: 'API service', packageManager: 'go' },
      evaluatedUpgrades: [
        '2026-11-13-decouple-testbotpro',
        '2026-11-13-neutral-no-em-dashes',
        '2026-11-13-universal-harnesses',
      ],
      skills: {
        packs: [
          {
            source: 'obra/superpowers',
            url: 'https://github.com/obra/superpowers.git',
            kind: 'spine',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
        ],
      },
    });
    const config = validateConfig(baseCfg).value;
    const pgGoInspection = {
      languages: ['go'],
      hasFrontendUi: false,
      hasWebSurface: false,
      hasPlaywright: false,
      stackSignals: {
        hasReact: true,
        hasReactNative: false,
        hasPostgres: true,
        hasSwift: false,
      },
      commands: {},
      ciProvider: 'none',
    };

    const evaluated = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: baseCfg,
      config,
      inspection: pgGoInspection,
    });

    const vetoIds = evaluated.vetoItems.map((item) => item.id);
    assert.ok(vetoIds.includes('signal:curated-skill:cloudflare/security-audit-skill'));
    assert.equal(vetoIds.includes('signal:curated-skill:trailofbits/skills#appsec'), false);
    assert.ok(vetoIds.includes('signal:curated-skill:blader/humanizer'));
    assert.ok(vetoIds.includes('signal:curated-skill:vercel-labs/agent-skills#writing-guidelines'));
    assert.ok(vetoIds.includes('signal:curated-skill:vercel-labs/agent-skills#react-web'));
    assert.ok(vetoIds.includes('signal:curated-skill:samber/cc-skills-golang'));
    assert.equal(
      vetoIds.includes('signal:curated-skill:supabase/agent-skills#postgres-best-practices'),
      false,
      'Postgres choiceGroup must surface via signal:postgres-craft questionnaire instead of single veto',
    );

    const pgQuestion = evaluated.questionnaireItems.find(
      (item) => item.id === 'signal:postgres-craft',
    );
    assert.ok(pgQuestion, 'Expected signal:postgres-craft questionnaire item');
    assert.deepEqual(
      pgQuestion.options.map((o) => ({ id: o.id, recommended: o.recommended })),
      [
        { id: 'supabase-postgres', recommended: true },
        { id: 'microsoft-postgres', recommended: false },
        { id: 'none', recommended: false },
      ],
    );

    // Answer 1: supabase-postgres
    const draftSupabase = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: baseCfg,
      config,
      inspection: pgGoInspection,
      accept: ['drift:managed-files'],
      answers: { 'signal:postgres-craft': 'supabase-postgres' },
    });
    assert.ok(
      draftSupabase.config.skills.packs.some(
        (p) => p.source === 'supabase/agent-skills#postgres-best-practices',
      ),
    );
    assert.equal(draftSupabase.requiresApply, true);
    assert.equal(draftSupabase.requiresSkillSync, true);
    assert.ok(draftSupabase.config.evaluatedUpgrades.includes('signal:postgres-craft'));

    // Answer 2: microsoft-postgres
    const draftMicrosoft = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: baseCfg,
      config,
      inspection: pgGoInspection,
      accept: ['drift:managed-files'],
      answers: { 'signal:postgres-craft': 'microsoft-postgres' },
    });
    assert.ok(
      draftMicrosoft.config.skills.packs.some(
        (p) => p.source === 'microsoft/postgres-skills#postgresql-best-practices',
      ),
    );
    assert.equal(draftMicrosoft.requiresApply, true);
    assert.equal(draftMicrosoft.requiresSkillSync, true);
    assert.ok(draftMicrosoft.config.evaluatedUpgrades.includes('signal:postgres-craft'));

    // Answer 3: none records signal:postgres-craft without adding a Postgres pack
    const draftPgNone = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: baseCfg,
      config,
      inspection: pgGoInspection,
      accept: ['drift:managed-files'],
      answers: { 'signal:postgres-craft': 'none' },
    });
    assert.equal(
      draftPgNone.config.skills.packs.some((p) => p.source.includes('postgres')),
      false,
    );
    assert.ok(draftPgNone.config.evaluatedUpgrades.includes('signal:postgres-craft'));

    // Review Focus #5: having either Postgres pack installed suppresses signal:postgres-craft even with empty evaluatedUpgrades
    const cfgWithMicrosoft = structuredClone(config);
    cfgWithMicrosoft.evaluatedUpgrades = [];
    cfgWithMicrosoft.skills.packs.push({
      source: 'microsoft/postgres-skills#postgresql-best-practices',
      url: 'https://github.com/microsoft/postgres-skills.git',
      kind: 'craft',
      installedDirs: ['postgresql-best-practices'],
      commitSha: '1234567',
      installedAt: new Date().toISOString(),
    });
    const evalWithMs = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: cfgWithMicrosoft,
      config: cfgWithMicrosoft,
      inspection: pgGoInspection,
    });
    assert.equal(
      evalWithMs.questionnaireItems.some((item) => item.id === 'signal:postgres-craft'),
      false,
      'Expected signal:postgres-craft suppressed when microsoft Postgres pack is already installed',
    );

    // collectBaselineEvaluatedIds records signal:postgres-craft when hasPostgres is true
    const baselinePgIds = collectBaselineEvaluatedIds(tmp, pgGoInspection);
    assert.ok(baselinePgIds.includes('signal:postgres-craft'));
    assert.ok(baselinePgIds.includes('signal:curated-skill:samber/cc-skills-golang'));
    assert.equal(
      baselinePgIds.includes(
        'signal:curated-skill:supabase/agent-skills#postgres-best-practices',
      ),
      false,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('TJ-1960: hygiene:progressive-disclosure fires on bloated or wiki-inlined AGENTS.md, records setup declines, and catches post-setup regressions', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-upg-pd-'));
  try {
    const config = buildConfigFromPreset('spec-driven', {
      project: {
        name: 'pd-app',
        description: 'Service testing progressive disclosure upgrades.',
        packageManager: 'pnpm',
        commands: {
          install: 'pnpm install',
          lint: 'pnpm lint',
          testUnit: 'pnpm test',
        },
      },
      sdlc: {
        e2eTool: 'none',
      },
    });
    config.reporigVersion = REPORIG_VERSION;

    const cleanAgents = applyAgentsMd({ existingContent: null, config });
    fs.mkdirSync(path.join(tmp, '.agents'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), cleanAgents.content, 'utf8');
    fs.writeFileSync(path.join(tmp, 'CLAUDE.md'), '@AGENTS.md\n', 'utf8');
    fs.writeFileSync(path.join(tmp, '.gitignore'), '.env*\n!.env.example\n', 'utf8');

    // Clean repo at setup time does NOT record hygiene:progressive-disclosure in baseline
    const cleanBaseline = collectBaselineEvaluatedIds(tmp, {});
    assert.equal(cleanBaseline.includes('hygiene:progressive-disclosure'), false);

    config.evaluatedUpgrades = cleanBaseline;
    fs.writeFileSync(
      path.join(tmp, '.agents', 'reporig.json'),
      `${JSON.stringify(config, null, 2)}\n`,
      'utf8',
    );

    const healthyEval = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection: {},
    });
    assert.equal(healthyEval.hasRecommendations, false);

    // Post-setup regression: team dumps a 35-line inline wiki section into AGENTS.md
    const wikiLines = Array.from(
      { length: 35 },
      (_, idx) => `Inline wiki step ${idx + 1}`,
    ).join('\n');
    const regressedAgents = applyAgentsMd({
      existingContent: null,
      nonManagedHeader: `# AGENTS.md\n\n## Monolithic Runbook\n\n${wikiLines}\n`,
      config,
    });
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), regressedAgents.content, 'utf8');

    const regressedEval = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection: {},
    });
    const pdItem = regressedEval.vetoItems.find(
      (i) => i.id === 'hygiene:progressive-disclosure',
    );
    assert.ok(pdItem, 'Expected hygiene:progressive-disclosure veto item');
    assert.equal(pdItem.category, 'hygiene');
    assert.equal(pdItem.changesConfig, false);
    assert.equal(pdItem.requiresApply, true);
    assert.equal(pdItem.trackInEvaluated, true);
    assert.match(pdItem.rationale, /monolithic-wiki-sections/);

    // Setup-time brownfield decline: collectBaselineEvaluatedIds includes hygiene:progressive-disclosure when bloated
    const bloatedBaseline = collectBaselineEvaluatedIds(tmp, {});
    assert.ok(bloatedBaseline.includes('hygiene:progressive-disclosure'));

    // Once recorded in evaluatedUpgrades (via setup decline or ack-upgrades veto), it does not re-nag
    const vetoedCfg = { ...config, evaluatedUpgrades: bloatedBaseline };
    const suppressedEval = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: vetoedCfg,
      config: vetoedCfg,
      inspection: {},
    });
    assert.equal(
      suppressedEval.vetoItems.some(
        (i) => i.id === 'hygiene:progressive-disclosure',
      ),
      false,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('computeGitignoreUpdate handles includeCliFallback true vs false idempotently and evaluateRepoUpgrades detects Linear CLI drift', () => {
  const withFallbackCfg = {
    providers: { issues: { id: 'linear', includeCliFallback: true } },
  };
  const withoutFallbackCfg = {
    providers: { issues: { id: 'linear', includeCliFallback: false } },
  };

  // Null existing content
  const createdWithFallback = computeGitignoreUpdate(null, withFallbackCfg);
  assert.equal(createdWithFallback.shouldUpdate, true);
  assert.equal(
    createdWithFallback.content,
    '.env*\n!.env.example\nlinear-key.txt\n.linear-key\n',
  );

  const createdWithoutFallback = computeGitignoreUpdate(null, withoutFallbackCfg);
  assert.equal(createdWithoutFallback.shouldUpdate, true);
  assert.equal(createdWithoutFallback.content, '.env*\n!.env.example\n');

  // Existing .env* + !.env.example only: appends both key files when includeCliFallback is true
  const appended = computeGitignoreUpdate('.env*\n!.env.example\n', withFallbackCfg);
  assert.equal(appended.shouldUpdate, true);
  assert.equal(
    appended.content,
    '.env*\n!.env.example\nlinear-key.txt\n.linear-key\n',
  );

  // Idempotent when both are already present
  const idempotent = computeGitignoreUpdate(appended.content, withFallbackCfg);
  assert.equal(idempotent.shouldUpdate, false);
  assert.equal(idempotent.content, appended.content);

  // Partial presence does not duplicate existing key entry
  const partial = computeGitignoreUpdate(
    'node_modules/\n.env*\n!.env.example\nlinear-key.txt\n',
    withFallbackCfg,
  );
  assert.equal(partial.shouldUpdate, true);
  assert.equal(
    partial.content,
    'node_modules/\n.env*\n!.env.example\nlinear-key.txt\n.linear-key\n',
  );

  // When includeCliFallback is false, existing .env* + !.env.example needs no update
  const cleanWithoutFallback = computeGitignoreUpdate(
    '.env*\n!.env.example\n',
    withoutFallbackCfg,
  );
  assert.equal(cleanWithoutFallback.shouldUpdate, false);

  // When issue tracker is not linear, includeCliFallback: true does not add Linear key files
  const nonLinearWithFlag = computeGitignoreUpdate('.env*\n!.env.example\n', {
    providers: { issues: { id: 'github-issues', includeCliFallback: true } },
  });
  assert.equal(nonLinearWithFlag.shouldUpdate, false);

  // Drift detection flags .gitignore, linear-cli.mjs, and linear-cli-shim.md
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-linear-drift-'));
  try {
    const config = buildConfigFromPreset('spec-driven', {
      project: { name: 'linear-drift-demo', description: 'demo', packageManager: 'npm' },
      harnesses: [],
      providers: {
        issues: {
          id: 'linear',
          projectHint: 'demo',
          includeCliFallback: true,
          customName: null,
          notes: null,
        },
      },
      evaluatedUpgrades: collectBaselineEvaluatedIds(tmp, {}),
    });
    const agents = applyAgentsMd({ existingContent: null, config });
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), agents.content, 'utf8');
    fs.writeFileSync(path.join(tmp, 'CLAUDE.md'), '@AGENTS.md\n', 'utf8');
    fs.writeFileSync(path.join(tmp, '.gitignore'), '.env*\n!.env.example\n', 'utf8');

    const refsDir = path.join(tmp, '.agents', 'references');
    fs.mkdirSync(refsDir, { recursive: true });
    fs.writeFileSync(path.join(refsDir, 'linear-cli.mjs'), '// stale cli\n', 'utf8');
    fs.writeFileSync(path.join(refsDir, 'linear-cli-shim.md'), '# stale shim\n', 'utf8');

    const evaluated = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection: {},
    });
    const driftItem = evaluated.vetoItems.find((i) => i.id === 'drift:managed-files');
    assert.ok(driftItem, 'Expected drift:managed-files item');
    assert.ok(driftItem.driftedPaths.includes('.gitignore'));
    assert.ok(driftItem.driftedPaths.includes('.agents/references/linear-cli.mjs'));
    assert.ok(driftItem.driftedPaths.includes('.agents/references/linear-cli-shim.md'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('upgrades drift detection skips CLAUDE.md when claudeBridge is false', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-claude-bridge-drift-'));
  try {
    const config = buildConfigFromPreset('lightweight', {
      project: { name: 'native-agents-drift', description: 'demo', packageManager: 'npm' },
      harnesses: [],
      claudeBridge: false,
      evaluatedUpgrades: collectBaselineEvaluatedIds(tmp, {}),
    });
    const agents = applyAgentsMd({ existingContent: null, config });
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), agents.content, 'utf8');

    // 1. Missing CLAUDE.md produces zero CLAUDE.md drift
    const evalMissing = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection: {},
    });
    const driftMissing = evalMissing.vetoItems.find((i) => i.id === 'drift:managed-files');
    assert.equal(
      driftMissing?.driftedPaths?.includes('CLAUDE.md') ?? false,
      false,
      `Did not expect CLAUDE.md drift when claudeBridge is false, got: ${JSON.stringify(driftMissing)}`,
    );

    // 2. Existing lowercase claude.md also produces zero CLAUDE.md drift
    fs.writeFileSync(path.join(tmp, 'claude.md'), '# custom prose\n', 'utf8');
    const evalLower = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection: {},
    });
    const driftLower = evalLower.vetoItems.find((i) => i.id === 'drift:managed-files');
    assert.equal(
      driftLower?.driftedPaths?.includes('CLAUDE.md') ?? false,
      false,
      `Did not expect CLAUDE.md case-rename drift when claudeBridge is false, got: ${JSON.stringify(driftLower)}`,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('TJ-2245: evaluateRepoUpgrades detects unmarked vendored skills and draftUpgradedConfig sets requiresApply without forcing skill sync', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-internal-drift-'));
  try {
    const config = buildConfigFromPreset('lightweight', {
      project: { name: 'vendored-drift-demo', description: 'demo', packageManager: 'npm' },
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
      evaluatedUpgrades: collectBaselineEvaluatedIds(tmp, {}),
    });

    const agents = applyAgentsMd({ existingContent: null, config });
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), agents.content, 'utf8');
    fs.writeFileSync(path.join(tmp, 'CLAUDE.md'), '@AGENTS.md\n', 'utf8');
    fs.writeFileSync(path.join(tmp, '.gitignore'), '.env*\n!.env.example\n', 'utf8');

    const skillsDir = path.join(tmp, '.agents', 'skills');
    fs.mkdirSync(path.join(skillsDir, 'humanizer'), { recursive: true });
    fs.mkdirSync(path.join(skillsDir, 'reporig'), { recursive: true });
    fs.mkdirSync(path.join(skillsDir, 'custom-local'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '.claude'), { recursive: true });
    fs.symlinkSync('../.agents/skills', path.join(tmp, '.claude', 'skills'), 'dir');

    fs.writeFileSync(
      path.join(skillsDir, 'humanizer', 'SKILL.md'),
      '---\nname: humanizer\ndescription: Prose\nmetadata:\n  version: "4.0.0"\n---\n# Humanizer\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(skillsDir, 'reporig', 'SKILL.md'),
      '---\nname: reporig\ndescription: Reporig\n---\n# Reporig\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(skillsDir, 'custom-local', 'SKILL.md'),
      '---\nname: custom-local\ndescription: Custom\n---\n# Custom\n',
      'utf8',
    );

    const evalUnmarked = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection: {},
    });
    assert.equal(evalUnmarked.hasRecommendations, true);
    const item = evalUnmarked.vetoItems.find(
      (i) => i.id === 'drift:internal-vendored-skills',
    );
    assert.ok(item, 'Expected drift:internal-vendored-skills veto item');
    assert.equal(item.kind, 'veto');
    assert.equal(item.category, 'drift');
    assert.equal(item.changesConfig, false);
    assert.equal(item.requiresApply, true);
    assert.equal(item.requiresSkillSync, false);
    assert.equal(item.trackInEvaluated, false);
    assert.deepEqual(item.unmarkedSkillDirs, ['humanizer', 'reporig']);
    assert.equal(
      evalUnmarked.pendingEvaluatedIds.includes('drift:internal-vendored-skills'),
      false,
    );

    // Accepting drift:internal-vendored-skills sets requiresApply without requiresSkillSync
    const acceptedDraft = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection: {},
      accept: 'all',
    });
    assert.ok(acceptedDraft.acceptedVetoIds.includes('drift:internal-vendored-skills'));
    assert.equal(acceptedDraft.requiresApply, true);
    assert.equal(acceptedDraft.requiresSkillSync, false);
    assert.deepEqual(acceptedDraft.config.skills.packs, config.skills.packs);

    // Vetoing all items sets requiresApply false
    const vetoedDraft = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection: {},
      accept: 'none',
    });
    assert.equal(vetoedDraft.requiresApply, false);
    assert.equal(vetoedDraft.requiresSkillSync, false);

    // Once managed skills have metadata.internal: true, drift disappears even if custom-local lacks it
    fs.writeFileSync(
      path.join(skillsDir, 'humanizer', 'SKILL.md'),
      '---\nname: humanizer\ndescription: Prose\nmetadata:\n  version: "4.0.0"\n  internal: true\n---\n# Humanizer\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(skillsDir, 'reporig', 'SKILL.md'),
      '---\nname: reporig\ndescription: Reporig\nmetadata:\n  internal: true\n---\n# Reporig\n',
      'utf8',
    );
    const evalClean = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection: {},
    });
    assert.equal(
      evalClean.vetoItems.some((i) => i.id === 'drift:internal-vendored-skills'),
      false,
    );
    assert.equal(evalClean.hasRecommendations, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('TJ-2277: evaluateRepoUpgrades surfaces incompatible pack, missing license, notice setup, and drift:third-party-notices advisories', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-upgrades-lic-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'LICENSE'),
      'Apache License\nVersion 2.0, January 2004\nhttp://www.apache.org/licenses/\n',
      'utf8',
    );
    fs.writeFileSync(path.join(tmp, 'CLAUDE.md'), '@AGENTS.md\n', 'utf8');
    fs.writeFileSync(path.join(tmp, '.gitignore'), '.env*\n!.env.example\n', 'utf8');

    const config = validateConfig(
      buildConfigFromPreset('lightweight', {
        reporigVersion: REPORIG_VERSION,
        evaluatedUpgrades: [
          '2026-11-13-decouple-testbotpro',
          '2026-11-13-neutral-no-em-dashes',
          '2026-11-13-universal-harnesses',
          'signal:curated-skill:cloudflare/security-audit-skill',
          'signal:curated-skill:blader/humanizer',
          'signal:curated-skill:vercel-labs/agent-skills#writing-guidelines',
        ],
        skills: {
          thirdPartyNotices: 'none',
          packs: [
            {
              source: 'trailofbits/skills#appsec',
              url: 'https://github.com/trailofbits/skills.git',
              kind: 'verification',
              installedDirs: ['differential-review'],
              commitSha: '149d7b21f4067765b82e67029730b42d228ef4b4',
              installedAt: '2026-12-01T00:00:00.000Z',
              license: {
                spdx: 'CC-BY-SA-4.0',
                licenseFile: 'LICENSE',
                noticeFile: null,
                copyright: null,
              },
            },
            {
              source: 'acme/unlicensed-pack',
              url: 'https://github.com/acme/unlicensed-pack.git',
              kind: 'custom',
              installedDirs: ['mystery'],
              commitSha: 'abcdef1234567890abcdef1234567890abcdef12',
              installedAt: '2026-12-01T00:00:00.000Z',
              license: {
                spdx: 'unknown',
                licenseFile: null,
                noticeFile: null,
                copyright: null,
              },
            },
          ],
          spinePrecedence: null,
        },
      }),
    ).value;

    const agents = applyAgentsMd({ existingContent: null, config });
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), agents.content, 'utf8');

    const inspection = {
      license: { spdx: 'Apache-2.0', source: 'LICENSE', isOpenSource: true },
      languages: ['python'],
      commands: {},
    };

    const eval1 = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection,
    });
    assert.equal(eval1.hasRecommendations, true);

    // Incompatible pack veto item
    const incompatVeto = eval1.vetoItems.find(
      (i) => i.id === 'license:incompatible:trailofbits/skills#appsec',
    );
    assert.ok(incompatVeto, 'Expected license:incompatible veto item');
    assert.match(incompatVeto.rationale, /CC-BY-SA-4\.0/);
    assert.match(incompatVeto.rationale, /metadata\.internal: true/);

    // Retired ShareAlike Python pack (trailofbits/skills#modern-python) must NOT be recommended,
    // while dual-licensed permissive astral-sh/agent-plugins IS recommended on Python repos
    assert.equal(
      eval1.vetoItems.some(
        (i) => i.id === 'signal:curated-skill:trailofbits/skills#modern-python',
      ),
      false,
    );
    assert.equal(
      eval1.vetoItems.some(
        (i) => i.id === 'signal:curated-skill:astral-sh/agent-plugins',
      ),
      true,
    );

    // Questionnaire items for third-party notices setup and unlicensed pack
    const noticesQ = eval1.questionnaireItems.find(
      (q) => q.id === '2026-12-11-third-party-notices',
    );
    assert.ok(noticesQ, 'Expected 2026-12-11-third-party-notices questionnaire');
    const missingLicQ = eval1.questionnaireItems.find(
      (q) => q.id === 'license:missing:acme/unlicensed-pack',
    );
    assert.ok(missingLicQ, 'Expected license:missing questionnaire');

    // Drafting removes trailofbits/skills#appsec, keeps acknowledged unlicensed pack, adds astral-sh/agent-plugins, and enables file notices
    const drafted = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: config,
      config,
      inspection,
      accept: 'all',
      answers: {
        '2026-12-11-third-party-notices': 'file',
        'license:missing:acme/unlicensed-pack': 'keep-acknowledged',
      },
    });
    assert.equal(drafted.requiresApply, true);
    assert.equal(drafted.requiresSkillSync, true);
    assert.equal(drafted.config.skills.thirdPartyNotices, 'file');
    assert.deepEqual(
      drafted.config.skills.packs.map((p) => p.source),
      ['acme/unlicensed-pack', 'astral-sh/agent-plugins'],
    );

    // Now when thirdPartyNotices is "file" without .agents/THIRD_PARTY_NOTICES.md on disk, drift:third-party-notices fires
    const evalDrift = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: drafted.config,
      config: drafted.config,
      inspection,
    });
    const driftItem = evalDrift.vetoItems.find(
      (i) => i.id === 'drift:third-party-notices',
    );
    assert.ok(driftItem, 'Expected drift:third-party-notices veto item');
    assert.equal(driftItem.requiresApply, true);
    assert.equal(driftItem.requiresSkillSync, true);
    assert.equal(driftItem.trackInEvaluated, false);

    // Pack with an unidentified LICENSE file must ask for manual review rather than claiming no detectable license
    const unidentifiedCfg = validateConfig({
      ...config,
      skills: {
        ...config.skills,
        packs: [
          {
            source: 'acme/custom-lic-pack',
            url: 'https://github.com/acme/custom-lic-pack.git',
            kind: 'custom',
            installedDirs: ['custom-lic'],
            commitSha: '1234567',
            installedAt: '2026-12-01T00:00:00.000Z',
            license: {
              spdx: 'unknown',
              licenseFile: 'LICENSE',
              noticeFile: null,
              copyright: null,
            },
          },
        ],
      },
    }).value;
    const evalUnidentified = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: unidentifiedCfg,
      config: unidentifiedCfg,
      inspection,
    });
    const unidentifiedQ = evalUnidentified.questionnaireItems.find(
      (i) => i.id === 'license:unidentified:acme/custom-lic-pack',
    );
    assert.ok(unidentifiedQ, 'Expected questionnaire for unidentified LICENSE file');
    assert.equal(
      unidentifiedQ.question.includes('has no detectable upstream license'),
      false,
    );
    assert.match(unidentifiedQ.question, /LICENSE/);
    assert.equal(
      unidentifiedQ.options.find((o) => o.recommended)?.id,
      'keep-acknowledged',
    );

    // Acknowledging license:unidentified must NOT suppress license:partial or license:missing if the pack degrades later
    const ackedUnidentifiedCfg = validateConfig({
      ...unidentifiedCfg,
      evaluatedUpgrades: ['license:unidentified:acme/custom-lic-pack'],
      skills: {
        ...unidentifiedCfg.skills,
        packs: [
          {
            ...unidentifiedCfg.skills.packs[0],
            license: {
              spdx: 'unknown',
              licenseFile: null,
              noticeFile: null,
              copyright: null,
            },
          },
        ],
      },
    }).value;
    const evalDegradedToMissing = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: ackedUnidentifiedCfg,
      config: ackedUnidentifiedCfg,
      inspection,
    });
    assert.ok(
      evalDegradedToMissing.questionnaireItems.some(
        (i) => i.id === 'license:missing:acme/custom-lic-pack',
      ),
      'Acknowledging license:unidentified must not suppress license:missing',
    );

    // Pack with partial per-skill license coverage uses license:partial:<source>, names uncovered skills, and recommends remove-pack
    const partialCfg = validateConfig({
      ...config,
      evaluatedUpgrades: ['license:unidentified:acme/partial-lic-pack'],
      skills: {
        ...config.skills,
        packs: [
          {
            source: 'acme/partial-lic-pack',
            url: 'https://github.com/acme/partial-lic-pack.git',
            kind: 'custom',
            installedDirs: ['x', 'y'],
            commitSha: '1234567',
            installedAt: '2026-12-01T00:00:00.000Z',
            license: {
              spdx: 'MIT',
              licenseFile: 'skills/x/LICENSE',
              noticeFile: null,
              copyright: null,
              uncoveredSkills: ['skills/y'],
            },
          },
        ],
      },
    }).value;
    const evalPartial = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: partialCfg,
      config: partialCfg,
      inspection,
    });
    const partialQ = evalPartial.questionnaireItems.find(
      (i) => i.id === 'license:partial:acme/partial-lic-pack',
    );
    assert.ok(partialQ, 'Expected questionnaire for partial license coverage');
    assert.match(partialQ.question, /skills\/y/);
    assert.equal(
      partialQ.options.find((o) => o.recommended)?.id,
      'remove-pack',
    );

    // Unlicensed repo at setup does NOT suppress 2026-12-11-third-party-notices when an OSS license is added later
    const unlicensedInspection = {
      ...inspection,
      license: { spdx: 'unlicensed', source: 'none', isOpenSource: false },
    };
    const unlicensedBaseline = collectBaselineEvaluatedIds(
      tmp,
      unlicensedInspection,
    );
    assert.equal(
      unlicensedBaseline.includes('2026-12-11-third-party-notices'),
      false,
    );
    const unlicensedCfg = validateConfig({
      ...config,
      evaluatedUpgrades: unlicensedBaseline,
      skills: {
        thirdPartyNotices: 'none',
        packs: [
          {
            source: 'obra/superpowers',
            url: 'https://github.com/obra/superpowers.git',
            kind: 'spine',
            installedDirs: ['brainstorming'],
            commitSha: 'abcdef1',
            installedAt: '2026-12-01T00:00:00.000Z',
            license: {
              spdx: 'MIT',
              licenseFile: 'LICENSE',
              noticeFile: null,
              copyright: null,
            },
          },
        ],
        spinePrecedence: null,
      },
    }).value;
    const evalWhileUnlicensed = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: unlicensedCfg,
      config: unlicensedCfg,
      inspection: unlicensedInspection,
    });
    assert.equal(
      evalWhileUnlicensed.pendingEvaluatedIds.includes(
        '2026-12-11-third-party-notices',
      ),
      false,
    );
    const evalAfterAddingMit = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: unlicensedCfg,
      config: unlicensedCfg,
      inspection: {
        ...inspection,
        license: { spdx: 'MIT', source: 'LICENSE', isOpenSource: true },
      },
    });
    assert.ok(
      evalAfterAddingMit.questionnaireItems.some(
        (i) => i.id === '2026-12-11-third-party-notices',
      ),
      'Expected 2026-12-11-third-party-notices to surface after adding MIT LICENSE',
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('TJ-2323: testbotpro fires veto signal on JS/TS repos only and availableOptionalPacks surfaces uninstalled optional packs without flipping hasRecommendations', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-upgrades-tj2323-'));
  try {
    const baseCfg = buildConfigFromPreset('spec-driven', {
      project: { name: 'demo', description: 'Demo service', packageManager: 'npm', commands: {} },
      harnesses: [],
      evaluatedUpgrades: [
        '2026-11-13-neutral-no-em-dashes',
        '2026-11-13-universal-harnesses',
        '2026-12-11-third-party-notices',
        'signal:curated-skill:cloudflare/security-audit-skill',
        'signal:curated-skill:blader/humanizer',
        'signal:curated-skill:vercel-labs/agent-skills#writing-guidelines',
      ],
      skills: {
        packs: [
          {
            source: 'obra/superpowers',
            url: 'https://github.com/obra/superpowers.git',
            kind: 'spine',
            installedDirs: [],
            commitSha: null,
            installedAt: null,
          },
        ],
      },
    });
    const config = validateConfig(baseCfg).value;

    // Align managed files so drift:managed-files does not trigger
    const agents = applyAgentsMd({ existingContent: null, config });
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), agents.content, 'utf8');
    fs.writeFileSync(path.join(tmp, 'CLAUDE.md'), '@AGENTS.md\n', 'utf8');
    fs.writeFileSync(path.join(tmp, '.gitignore'), '.env*\n!.env.example\n', 'utf8');

    // 1. JS/TS repo with MIT license gets signal:curated-skill:timothyjordan/testbotpro in vetoItems
    const jsInspection = {
      languages: ['js-ts'],
      hasFrontendUi: true,
      hasWebSurface: false,
      hasPlaywright: false,
      stackSignals: { hasReact: false, hasReactNative: false, hasPostgres: true, hasSwift: false },
      commands: {},
      ciProvider: 'none',
      license: { spdx: 'MIT', source: 'LICENSE', isOpenSource: true },
    };
    const jsEval = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: baseCfg,
      config,
      inspection: jsInspection,
    });
    assert.equal(jsEval.hasRecommendations, true);
    assert.ok(
      jsEval.vetoItems.some((i) => i.id === 'signal:curated-skill:timothyjordan/testbotpro'),
      'Expected testbotpro veto signal on JS/TS repo',
    );
    assert.equal(
      jsEval.availableOptionalPacks.some((p) => p.source === 'timothyjordan/testbotpro'),
      false,
      'Active veto item must not duplicate in availableOptionalPacks',
    );
    assert.ok(
      jsEval.availableOptionalPacks.some((p) => p.source === 'anthropics/skills#frontend-design'),
      'Opt-in frontend pack must appear in availableOptionalPacks when hasFrontendUi is true',
    );
    assert.equal(
      jsEval.availableOptionalPacks.some((p) => p.source.includes('postgres')),
      false,
      'Postgres packs must stay out of availableOptionalPacks while signal:postgres-craft is active',
    );

    // 2. After declining testbotpro and postgres-craft, hasRecommendations is false while both appear in availableOptionalPacks with previouslyDeclined: true
    const declinedConfig = structuredClone(config);
    declinedConfig.evaluatedUpgrades = [
      ...declinedConfig.evaluatedUpgrades,
      'signal:curated-skill:timothyjordan/testbotpro',
      'signal:curated-skill:pbakaus/impeccable',
      'signal:curated-skill:emilkowalski/skills',
      'signal:postgres-craft',
    ];
    const declinedEval = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: declinedConfig,
      config: declinedConfig,
      inspection: jsInspection,
    });
    assert.equal(declinedEval.hasRecommendations, false);
    const tbpOpt = declinedEval.availableOptionalPacks.find(
      (p) => p.source === 'timothyjordan/testbotpro',
    );
    assert.ok(tbpOpt, 'Previously declined testbotpro must remain reachable in availableOptionalPacks');
    assert.equal(tbpOpt.previouslyDeclined, true);
    assert.equal(tbpOpt.licenseCompatibility.status, 'notice');
    assert.equal(tbpOpt.license.spdx, 'Apache-2.0');
    assert.equal(tbpOpt.license.hasNoticeFile, true);
    assert.ok(
      declinedEval.availableOptionalPacks.some(
        (p) =>
          p.source === 'supabase/agent-skills#postgres-best-practices' &&
          p.previouslyDeclined === true,
      ),
    );

    // 3. Non-JS repo (Go) does not fire testbotpro veto or baseline signal, hasRecommendations stays false, and exposes testbotpro in availableOptionalPacks
    const goInspection = {
      languages: ['go'],
      hasFrontendUi: false,
      hasWebSurface: false,
      hasPlaywright: false,
      stackSignals: { hasReact: false, hasReactNative: false, hasPostgres: false, hasSwift: false },
      commands: {},
      ciProvider: 'none',
      license: { spdx: 'MIT', source: 'LICENSE', isOpenSource: true },
    };
    const goBaseline = collectBaselineEvaluatedIds(tmp, goInspection);
    assert.equal(
      goBaseline.includes('signal:curated-skill:timothyjordan/testbotpro'),
      false,
      'Non-JS baseline must not record testbotpro signal',
    );
    const goConfig = structuredClone(config);
    goConfig.evaluatedUpgrades = [
      ...goConfig.evaluatedUpgrades,
      'signal:curated-skill:samber/cc-skills-golang',
    ];
    const goEval = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: goConfig,
      config: goConfig,
      inspection: goInspection,
    });
    assert.equal(goEval.hasRecommendations, false);
    assert.equal(
      goEval.vetoItems.some((i) => i.id === 'signal:curated-skill:timothyjordan/testbotpro'),
      false,
    );
    const goTbpOpt = goEval.availableOptionalPacks.find(
      (p) => p.source === 'timothyjordan/testbotpro',
    );
    assert.ok(goTbpOpt, 'Non-JS repo must still see timothyjordan/testbotpro in availableOptionalPacks');
    assert.equal(goTbpOpt.previouslyDeclined, false);

    // 4. GPL-2.0-only JS/TS repo does not fire testbotpro veto and tags it incompatible in availableOptionalPacks
    const gplInspection = {
      ...jsInspection,
      hasFrontendUi: false,
      stackSignals: { hasReact: false, hasReactNative: false, hasPostgres: false, hasSwift: false },
      license: { spdx: 'GPL-2.0-only', source: 'LICENSE', isOpenSource: true },
    };
    const gplEval = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: baseCfg,
      config,
      inspection: gplInspection,
    });
    assert.equal(
      gplEval.vetoItems.some((i) => i.id === 'signal:curated-skill:timothyjordan/testbotpro'),
      false,
      'GPL-2.0-only repo must not default-recommend Apache-2.0 testbotpro',
    );
    const gplTbpOpt = gplEval.availableOptionalPacks.find(
      (p) => p.source === 'timothyjordan/testbotpro',
    );
    assert.ok(gplTbpOpt);
    assert.equal(gplTbpOpt.licenseCompatibility.status, 'incompatible');

    // 5. Installing testbotpro removes it from availableOptionalPacks
    const installedConfig = structuredClone(goConfig);
    installedConfig.skills.packs.push({
      source: 'timothyjordan/testbotpro',
      url: CURATED_SKILLS['timothyjordan/testbotpro'].url,
      kind: 'verification',
      installedDirs: ['testbotpro'],
      commitSha: '1234567',
      installedAt: '2026-12-13T00:00:00.000Z',
    });
    const installedEval = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: installedConfig,
      config: installedConfig,
      inspection: goInspection,
    });
    assert.equal(
      installedEval.availableOptionalPacks.some((p) => p.source === 'timothyjordan/testbotpro'),
      false,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('TJ-2361: matchesPrGreenThenTestCustomGate and 2026-12-22-pr-green-then-test-custom-migration detect custom fix-until-green PR gates cleanly', () => {
  // Positive matches
  for (const positive of [
    'Push the feature branch and open a PR via GitHub MCP or `gh pr create` with step-by-step verification instructions, wait for roborev review and CI checks, fix any reported issues until both are green, then stop and notify the user for testing before merge',
    'Open PR and fix until green, then let me know to test.',
    'Open a PR; the agent fixes CI failures until green, then pings me to test.',
    'Open PR, resolves review findings until checks pass.',
    'Open a PR; once CI failures are addressed and checks are green, notify the user.',
    'Create a pull request, monitor CI checks, resolve failures until all pass, then notify the user.',
    'Open MR via glab, fix pipeline failures until green, then ping maintainer to test.',
    'Open a PR, wait for automated code review comments and address reported issues before human testing.',
  ]) {
    assert.equal(
      matchesPrGreenThenTestCustomGate(positive),
      true,
      `Expected positive match for: ${positive}`,
    );
  }

  // Negative matches (including non-strings, blanks, and unrelated custom PR policies)
  for (const negative of [
    null,
    undefined,
    '',
    '   ',
    42,
    'Two reviewers from platform team before merge',
    'Open draft PR and request architecture review before marking ready',
    'Always run local smoke tests before opening a pull request',
    'Require signed commits and linear history on all pull requests',
    'Open a PR with screenshots and wait for design sign-off',
    'Auto-merge PRs once CI checks pass',
    'Open a PR only for bug fixes after architecture review',
    'Open a PR only for bug fixes when CI checks pass',
    'Open a PR for hot fixes when CI checks pass',
  ]) {
    assert.equal(
      matchesPrGreenThenTestCustomGate(negative),
      false,
      `Expected negative match for: ${String(negative)}`,
    );
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-tj2361-'));
  try {
    const baseEvaluatedWithoutNew = collectBaselineEvaluatedIds(tmp, {}).filter(
      (id) => id !== '2026-12-22-pr-green-then-test-custom-migration',
    );
    assert.equal(
      collectBaselineEvaluatedIds(tmp, {}).includes(
        '2026-12-22-pr-green-then-test-custom-migration',
      ),
      true,
      'Fresh repos must record 2026-12-22-pr-green-then-test-custom-migration in baseline evaluatedUpgrades',
    );

    // 1. adversarial-zero-trust + matching custom PR gate surfaces 3-option questionnaire
    const azCustomCfg = buildConfigFromPreset('adversarial-zero-trust', {
      project: { name: 'az-custom', packageManager: 'npm', commands: {} },
      sdlc: {
        e2eTool: 'none',
        prGate: 'custom',
        prGateCustom:
          'Open a PR with verification instructions, wait for CI checks, fix issues until green, then notify the user to test',
      },
      evaluatedUpgrades: baseEvaluatedWithoutNew,
    });
    const azEval = evaluateRepoUpgrades({
      cwd: null,
      rawConfigObject: azCustomCfg,
      config: azCustomCfg,
      inspection: {},
    });
    assert.equal(azEval.hasRecommendations, true);
    const azQ = azEval.questionnaireItems.find(
      (q) => q.id === '2026-12-22-pr-green-then-test-custom-migration',
    );
    assert.ok(azQ, 'Expected custom PR gate migration questionnaire for adversarial-zero-trust');
    assert.deepEqual(
      azQ.options.map((o) => o.id),
      ['switch-to-preset-pr', 'switch-to-pr-gate', 'keep-custom'],
    );
    assert.equal(azQ.options[0].recommended, true);

    // Selecting switch-to-preset-pr migrates preset + prGate and clears prGateCustom
    const switchedPreset = draftUpgradedConfig({
      cwd: null,
      rawConfigObject: azCustomCfg,
      config: azCustomCfg,
      inspection: {},
      answers: { '2026-12-22-pr-green-then-test-custom-migration': 'switch-to-preset-pr' },
    });
    assert.equal(switchedPreset.requiresApply, true);
    assert.equal(switchedPreset.requiresSkillSync, false);
    assert.equal(switchedPreset.config.sdlc.preset, 'adversarial-zero-trust-pr');
    assert.equal(switchedPreset.config.sdlc.prGate, 'pr-green-then-test');
    assert.equal(switchedPreset.config.sdlc.prGateCustom, null);
    assert.equal(
      switchedPreset.config.evaluatedUpgrades.includes(
        '2026-12-22-pr-green-then-test-custom-migration',
      ),
      true,
    );

    // Selecting keep-custom preserves custom gate verbatim, sets requiresApply: false, and prevents re-prompting
    const keptCustom = draftUpgradedConfig({
      cwd: null,
      rawConfigObject: azCustomCfg,
      config: azCustomCfg,
      inspection: {},
      answers: { '2026-12-22-pr-green-then-test-custom-migration': 'keep-custom' },
    });
    assert.equal(keptCustom.requiresApply, false);
    assert.equal(keptCustom.requiresSkillSync, false);
    assert.equal(keptCustom.config.sdlc.preset, 'adversarial-zero-trust');
    assert.equal(keptCustom.config.sdlc.prGate, 'custom');
    assert.equal(keptCustom.config.sdlc.prGateCustom, azCustomCfg.sdlc.prGateCustom);
    const reEvalAfterKeep = evaluateRepoUpgrades({
      cwd: null,
      rawConfigObject: keptCustom.config,
      config: keptCustom.config,
      inspection: {},
    });
    assert.equal(reEvalAfterKeep.hasRecommendations, false);

    // 2. spec-driven + matching custom PR gate offers 2 options and preserves spec-driven preset
    const specCustomCfg = buildConfigFromPreset('spec-driven', {
      project: { name: 'spec-custom', packageManager: 'npm', commands: {} },
      sdlc: {
        prGate: 'custom',
        prGateCustom: 'Open PR and fix until green, then let me know to test.',
      },
      evaluatedUpgrades: baseEvaluatedWithoutNew,
    });
    const specEval = evaluateRepoUpgrades({
      cwd: null,
      rawConfigObject: specCustomCfg,
      config: specCustomCfg,
      inspection: {},
    });
    const specQ = specEval.questionnaireItems.find(
      (q) => q.id === '2026-12-22-pr-green-then-test-custom-migration',
    );
    assert.ok(specQ, 'Expected custom PR gate migration questionnaire for spec-driven');
    assert.deepEqual(
      specQ.options.map((o) => o.id),
      ['switch-to-pr-gate', 'keep-custom'],
    );
    assert.equal(specQ.options[0].recommended, true);

    const switchedGateOnly = draftUpgradedConfig({
      cwd: null,
      rawConfigObject: specCustomCfg,
      config: specCustomCfg,
      inspection: {},
      answers: { '2026-12-22-pr-green-then-test-custom-migration': 'switch-to-pr-gate' },
    });
    assert.equal(switchedGateOnly.requiresApply, true);
    assert.equal(switchedGateOnly.requiresSkillSync, false);
    assert.equal(switchedGateOnly.config.sdlc.preset, 'spec-driven');
    assert.equal(switchedGateOnly.config.sdlc.prGate, 'pr-green-then-test');
    assert.equal(switchedGateOnly.config.sdlc.prGateCustom, null);

    // 3. Unrelated custom PR gate does NOT trigger the advisory
    const unrelatedCustomCfg = buildConfigFromPreset('adversarial-zero-trust', {
      project: { name: 'unrelated-custom', packageManager: 'npm', commands: {} },
      sdlc: {
        e2eTool: 'none',
        prGate: 'custom',
        prGateCustom: 'Require two platform team reviewers before merging any pull request.',
      },
      evaluatedUpgrades: baseEvaluatedWithoutNew,
    });
    const unrelatedEval = evaluateRepoUpgrades({
      cwd: null,
      rawConfigObject: unrelatedCustomCfg,
      config: unrelatedCustomCfg,
      inspection: {},
    });
    assert.equal(
      unrelatedEval.questionnaireItems.some(
        (q) => q.id === '2026-12-22-pr-green-then-test-custom-migration',
      ),
      false,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('TJ-2338: astral-sh/agent-plugins fires veto signal on Python repos including GPL-2.0-only and surfaces in availableOptionalPacks when declined', () => {
  const baseEvaluated = [
    ...UPGRADE_ADVISORIES.map((a) => a.id),
    'signal:curated-skill:cloudflare/security-audit-skill',
    'signal:curated-skill:blader/humanizer',
    'signal:curated-skill:vercel-labs/agent-skills#writing-guidelines',
  ];

  const cfg = validateConfig(
    buildConfigFromPreset('lightweight', {
      reporigVersion: REPORIG_VERSION,
      evaluatedUpgrades: baseEvaluated,
      skills: {
        packs: [],
        spinePrecedence: null,
        thirdPartyNotices: 'none',
      },
    }),
  ).value;

  // 1. Python repo (even GPL-2.0-only) triggers signal:curated-skill:astral-sh/agent-plugins
  const pyGplEval = evaluateRepoUpgrades({
    cwd: null,
    rawConfigObject: cfg,
    config: cfg,
    inspection: {
      languages: ['python'],
      license: { spdx: 'GPL-2.0-only', source: 'LICENSE', isOpenSource: true },
      commands: {},
    },
  });
  const pyVeto = pyGplEval.vetoItems.find(
    (i) => i.id === 'signal:curated-skill:astral-sh/agent-plugins',
  );
  assert.ok(pyVeto, 'Expected signal:curated-skill:astral-sh/agent-plugins on GPL-2.0-only Python repo');
  assert.equal(pyVeto.requiresSkillSync, true);

  // 2. Non-Python repo does NOT trigger the signal or list astral-sh/agent-plugins as optional
  const goEval = evaluateRepoUpgrades({
    cwd: null,
    rawConfigObject: cfg,
    config: cfg,
    inspection: {
      languages: ['go'],
      license: { spdx: 'MIT', source: 'LICENSE', isOpenSource: true },
      commands: {},
    },
  });
  assert.equal(
    goEval.vetoItems.some(
      (i) => i.id === 'signal:curated-skill:astral-sh/agent-plugins',
    ),
    false,
  );
  assert.equal(
    goEval.availableOptionalPacks.some(
      (p) => p.source === 'astral-sh/agent-plugins',
    ),
    false,
  );

  // 3. When declined on a Python repo, astral-sh/agent-plugins appears in availableOptionalPacks with previouslyDeclined: true
  const declinedCfg = validateConfig({
    ...cfg,
    evaluatedUpgrades: [
      ...baseEvaluated,
      'signal:curated-skill:astral-sh/agent-plugins',
    ],
  }).value;
  const declinedEval = evaluateRepoUpgrades({
    cwd: null,
    rawConfigObject: declinedCfg,
    config: declinedCfg,
    inspection: {
      languages: ['python'],
      license: { spdx: 'MIT', source: 'LICENSE', isOpenSource: true },
      commands: {},
    },
  });
  assert.equal(declinedEval.hasRecommendations, false);
  const optPack = declinedEval.availableOptionalPacks.find(
    (p) => p.source === 'astral-sh/agent-plugins',
  );
  assert.ok(optPack, 'Expected declined astral-sh/agent-plugins in availableOptionalPacks');
  assert.equal(optPack.previouslyDeclined, true);
  assert.equal(optPack.license?.spdx, 'Apache-2.0 OR MIT');
  assert.equal(optPack.licenseCompatibility.status, 'notice');
  assert.equal(optPack.licenseCompatibility.code, 'permissive-attribution');
});

test('TJ-2380: rubric-update gating, audit-mode filtering, self-license conflict, and ackFindings in upgrades', () => {
  const currentRubricVersion = loadAuditRubricMeta().version;
  assert.equal(currentRubricVersion, '2026-12-29');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-upgrades-audit-mode-'));
  try {
    // 1. Legacy full config with audit: null does NOT emit rubric-update:*
    const legacyFull = validateConfig({
      ...buildConfigFromPreset('lightweight', {
        project: { name: 'legacy-full', packageManager: 'npm', commands: {} },
        evaluatedUpgrades: [
          '2026-11-13-neutral-no-em-dashes',
          '2026-11-13-universal-harnesses',
          '2026-12-11-third-party-notices',
          '2026-12-22-pr-green-then-test-custom-migration',
          'signal:curated-skill:cloudflare/security-audit-skill',
          'signal:curated-skill:blader/humanizer',
          'signal:curated-skill:vercel-labs/agent-skills#writing-guidelines',
        ],
      }),
      audit: null,
    }).value;
    const legacyEval = evaluateRepoUpgrades({
      cwd: null,
      rawConfigObject: legacyFull,
      config: legacyFull,
      inspection: { languages: [], commands: {} },
    });
    assert.equal(
      legacyEval.vetoItems.some((i) => i.id.startsWith('rubric-update:')),
      false,
    );

    // 2. Full config stamped with outdated rubricVersion DOES emit rubric-update:<current>,
    // while full config already at current rubricVersion does NOT.
    const outdatedFull = validateConfig({
      ...legacyFull,
      audit: {
        rubricVersion: '2026-01-01',
        lastAuditedAt: null,
        acknowledgedFindings: [],
      },
    }).value;
    const outdatedFullEval = evaluateRepoUpgrades({
      cwd: null,
      rawConfigObject: outdatedFull,
      config: outdatedFull,
      inspection: { languages: [], commands: {} },
    });
    const fullRubricItem = outdatedFullEval.vetoItems.find(
      (i) => i.id === `rubric-update:${currentRubricVersion}`,
    );
    assert.ok(fullRubricItem, 'Expected rubric-update item on outdated full config');
    assert.equal(fullRubricItem.previousRubricVersion, '2026-01-01');
    assert.equal(fullRubricItem.currentRubricVersion, currentRubricVersion);
    assert.ok(
      Array.isArray(fullRubricItem.changedRuleIds) &&
        fullRubricItem.changedRuleIds.length > 0,
    );
    assert.equal(fullRubricItem.trackInEvaluated, false);

    const currentFull = validateConfig({
      ...legacyFull,
      audit: {
        rubricVersion: currentRubricVersion,
        lastAuditedAt: null,
        acknowledgedFindings: [],
      },
    }).value;
    const currentFullEval = evaluateRepoUpgrades({
      cwd: null,
      rawConfigObject: currentFull,
      config: currentFull,
      inspection: { languages: [], commands: {} },
    });
    assert.equal(
      currentFullEval.vetoItems.some((i) => i.id.startsWith('rubric-update:')),
      false,
    );

    // 3. Audit-mode config on MIT repo with self-vendored reporig, unfenced AGENTS.md,
    // and outdated rubricVersion: emits rubric-update and 2026-12-11-third-party-notices,
    // while filtering out availableOptionalPacks, curated skill signals, SDLC advisories,
    // and fenced AGENTS.md drift.
    fs.writeFileSync(
      path.join(tmp, 'LICENSE'),
      'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, 'AGENTS.md'),
      '# AGENTS.md\n\n## Boundaries\n- Never commit secrets.\n',
      'utf8',
    );
    fs.writeFileSync(path.join(tmp, 'CLAUDE.md'), '@AGENTS.md\n', 'utf8');
    fs.writeFileSync(path.join(tmp, '.gitignore'), '.env*\n!.env.example\n', 'utf8');
    fs.mkdirSync(path.join(tmp, '.agents', 'skills', 'reporig'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, '.agents', 'skills', 'reporig', 'SKILL.md'),
      '---\nname: reporig\ndescription: Rig repos.\nmetadata:\n  internal: true\n---\n# reporig\n',
      'utf8',
    );
    fs.mkdirSync(path.join(tmp, '.claude'), { recursive: true });
    fs.symlinkSync('../.agents/skills', path.join(tmp, '.claude', 'skills'));

    const auditCfg = validateConfig(
      buildAuditConfig({
        project: { name: 'audit-oss', packageManager: 'npm', commands: {} },
        skills: { thirdPartyNotices: 'none' },
        audit: {
          rubricVersion: '2026-01-01',
          lastAuditedAt: null,
          acknowledgedFindings: [],
        },
      }),
    ).value;

    const auditInspection = {
      languages: ['js-ts', 'python'],
      hasFrontendUi: true,
      hasPlaywright: true,
      ciProvider: 'github-actions',
      commands: { testUnit: 'npm test', lint: 'npm run lint' },
      license: { spdx: 'MIT', source: 'LICENSE', isOpenSource: true },
    };

    const auditEval = evaluateRepoUpgrades({
      cwd: tmp,
      rawConfigObject: auditCfg,
      config: auditCfg,
      inspection: auditInspection,
    });
    assert.deepEqual(auditEval.availableOptionalPacks, []);
    assert.equal(
      auditEval.vetoItems.some((i) => i.id === `rubric-update:${currentRubricVersion}`),
      true,
    );
    assert.equal(
      auditEval.vetoItems.some((i) => i.id.startsWith('signal:')),
      false,
    );
    assert.equal(
      auditEval.vetoItems.some((i) => i.id === 'drift:managed-files'),
      false,
      'Unfenced AGENTS.md must not trigger drift:managed-files in audit mode',
    );
    assert.equal(
      auditEval.questionnaireItems.some(
        (q) => q.id === '2026-12-11-third-party-notices',
      ),
      true,
      'Expected 2026-12-11-third-party-notices on OSS audit-mode repo with self-vendored reporig',
    );

    // 4. draftUpgradedConfig with ackFindings persists acknowledgedFindings and stamps rubricVersion + lastAuditedAt
    const draftedAudit = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: auditCfg,
      config: auditCfg,
      inspection: auditInspection,
      accept: 'all',
      answers: { '2026-12-11-third-party-notices': 'file' },
      ackFindings: ['exec-autonomy-tiers', 'tier1-over-target'],
    });
    assert.equal(draftedAudit.config.audit.rubricVersion, currentRubricVersion);
    assert.ok(
      typeof draftedAudit.config.audit.lastAuditedAt === 'string' &&
        draftedAudit.config.audit.lastAuditedAt.length > 0,
    );
    assert.deepEqual(draftedAudit.config.audit.acknowledgedFindings, [
      'exec-autonomy-tiers',
      'tier1-over-target',
    ]);
    assert.equal(draftedAudit.config.skills.thirdPartyNotices, 'file');
    assert.equal(draftedAudit.requiresApply, true);

    // 4b. Adding ackFindings with zero pending upgrade items or with accept: "none" sets requiresApply: true
    const cleanAuditCfg = validateConfig({
      ...draftedAudit.config,
      skills: {
        ...draftedAudit.config.skills,
        thirdPartyNotices: 'none',
      },
      evaluatedUpgrades: [
        '2026-12-11-third-party-notices',
      ],
    }).value;
    const ackOnlyNoPending = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: cleanAuditCfg,
      config: cleanAuditCfg,
      inspection: {
        ...auditInspection,
        license: { spdx: 'unlicensed', source: 'none', isOpenSource: false },
      },
      accept: 'all',
      ackFindings: ['missing-context-map'],
    });
    assert.equal(ackOnlyNoPending.requiresApply, true);
    assert.equal(ackOnlyNoPending.requiresSkillSync, false);
    assert.ok(
      ackOnlyNoPending.config.audit.acknowledgedFindings.includes('missing-context-map'),
    );

    const ackUnderAcceptNone = draftUpgradedConfig({
      cwd: tmp,
      rawConfigObject: auditCfg,
      config: auditCfg,
      inspection: auditInspection,
      accept: 'none',
      ackFindings: ['exec-verification-loop'],
    });
    assert.equal(ackUnderAcceptNone.requiresApply, true);
    assert.equal(ackUnderAcceptNone.requiresSkillSync, false);
    assert.ok(
      ackUnderAcceptNone.config.audit.acknowledgedFindings.includes('exec-verification-loop'),
    );

    // 5. GPL-2.0-only repo in audit mode emits non-mutating license:incompatible:timothyjordan/reporig advisory
    const gplDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-upgrades-audit-gpl-'));
    try {
      fs.writeFileSync(
        path.join(gplDir, 'LICENSE'),
        'GNU GENERAL PUBLIC LICENSE\nVersion 2, June 1991\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(gplDir, 'AGENTS.md'),
        '# AGENTS.md\n\n## Boundaries\n- Never commit secrets.\n',
        'utf8',
      );
      fs.writeFileSync(path.join(gplDir, 'CLAUDE.md'), '@AGENTS.md\n', 'utf8');
      fs.writeFileSync(path.join(gplDir, '.gitignore'), '.env*\n!.env.example\n', 'utf8');
      fs.mkdirSync(path.join(gplDir, '.agents', 'skills', 'reporig'), { recursive: true });
      fs.writeFileSync(
        path.join(gplDir, '.agents', 'skills', 'reporig', 'SKILL.md'),
        '---\nname: reporig\ndescription: Rig repos.\nmetadata:\n  internal: true\n---\n# reporig\n',
        'utf8',
      );
      const gplAuditCfg = validateConfig(
        buildAuditConfig({
          project: { name: 'gpl-audit', packageManager: 'npm', commands: {} },
          skills: { thirdPartyNotices: 'file' },
        }),
      ).value;
      const gplEval = evaluateRepoUpgrades({
        cwd: gplDir,
        rawConfigObject: gplAuditCfg,
        config: gplAuditCfg,
        inspection: {
          languages: [],
          commands: {},
          license: { spdx: 'GPL-2.0-only', source: 'LICENSE', isOpenSource: true },
        },
      });
      const selfConflict = gplEval.vetoItems.find(
        (i) => i.id === 'license:incompatible:timothyjordan/reporig',
      );
      assert.ok(
        selfConflict,
        'Expected license:incompatible:timothyjordan/reporig advisory on GPL-2.0-only audit repo',
      );
      assert.equal(selfConflict.changesConfig, false);
      assert.ok(
        typeof selfConflict.externalAction === 'string' &&
          selfConflict.externalAction.includes('apply-audit'),
      );
    } finally {
      fs.rmSync(gplDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('upgrades.mjs and upgrades.test.mjs obey prose hygiene (no em dashes or spaced hyphens)', () => {
  const files = [
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'upgrades.mjs'),
    path.join(REPO_ROOT, 'tests', 'upgrades.test.mjs'),
  ];
  for (const filePath of files) {
    if (!fs.existsSync(filePath)) {
      continue;
    }
    const text = fs.readFileSync(filePath, 'utf8');
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${filePath}`);
    assert.equal(
      /\x20--?\x20/.test(text),
      false,
      `Found spaced hyphen in ${filePath}`,
    );
  }
});
