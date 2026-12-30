import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as catalogMod from '../skills/reporig/scripts/catalog.mjs';
import {
  REPORIG_VERSION,
  REPORIG_REPO_URL,
  SPINE_STAGES,
  CURATED_SPINES,
  CURATED_SKILLS,
  PR_GATES,
  SDLC_PRESETS,
  KNOWN_HARNESSES,
  PROVIDER_SLOTS,
} from '../skills/reporig/scripts/catalog.mjs';
import {
  MANAGEMENT_MODES,
  buildAuditConfig,
  buildConfigFromPreset,
  validateConfig,
  parseConfigFile,
} from '../skills/reporig/scripts/schema.mjs';
import { loadAuditRubricMeta } from '../skills/reporig/scripts/rubric.mjs';
import { classifyLicenseFamily } from '../skills/reporig/scripts/licenses.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('catalog exports exact constants, spines, skills, presets, harnesses, and provider slots', () => {
  assert.match(REPORIG_VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(REPORIG_REPO_URL, 'https://github.com/timothyjordan/reporig.git');
  assert.deepEqual(SPINE_STAGES, [
    'discoverySpec',
    'taskBreakdown',
    'implementation',
    'codeReview',
  ]);
  assert.deepEqual(KNOWN_HARNESSES, [
    'claude-code',
    'antigravity',
    'codex',
    'cursor',
    'github-copilot',
  ]);

  assert.deepEqual(Object.keys(CURATED_SPINES), [
    'obra/superpowers',
    'mattpocock/skills',
    'addyosmani/agent-skills',
    'EveryInc/compound-engineering-plugin',
    'garrytan/gstack',
  ]);
  assert.equal(CURATED_SPINES['obra/superpowers'].recommended, true);
  assert.equal(CURATED_SPINES['obra/superpowers'].callout, null);
  assert.deepEqual(CURATED_SPINES['mattpocock/skills'].includePaths, [
    'skills/engineering/**',
    'skills/productivity/grill-me/**',
    'skills/productivity/grilling/**',
    'skills/productivity/handoff/**',
    'skills/productivity/to-questionnaire/**',
    'skills/productivity/writing-for-agents/**',
  ]);
  assert.match(
    CURATED_SPINES['garrytan/gstack'].callout ?? '',
    /portable Markdown-only/i,
  );
  assert.deepEqual(CURATED_SPINES['garrytan/gstack'].stageSkills.implementation, []);
  assert.equal(
    CURATED_SPINES['garrytan/gstack'].includePaths.includes('cso/**'),
    false,
  );
  assert.equal(
    CURATED_SPINES['garrytan/gstack'].stageSkills.codeReview.includes('cso'),
    false,
  );
  assert.equal(
    CURATED_SPINES['addyosmani/agent-skills'].stageSkills.codeReview.includes(
      'security-hardening',
    ),
    false,
  );
  assert.equal(
    CURATED_SPINES['addyosmani/agent-skills'].stageSkills.codeReview.includes(
      'security-and-hardening',
    ),
    true,
  );
  for (const [stage, skill] of [
    ['discoverySpec', 'constraint-driven-development'],
    ['codeReview', 'accessibility-engineering'],
    ['utility', 'git-workflow-and-versioning'],
    ['utility', 'deprecation-and-migration'],
    ['utility', 'documentation-and-adrs'],
  ]) {
    assert.equal(
      CURATED_SPINES['addyosmani/agent-skills'].stageSkills[stage].includes(skill),
      true,
      `Expected addyosmani/agent-skills stageSkills.${stage} to include ${skill}`,
    );
  }
  assert.deepEqual(
    CURATED_SPINES['EveryInc/compound-engineering-plugin'].excludePaths,
    ['skills/afg/**', 'skills/ce-riffrec-feedback-analysis/**'],
  );
  for (const stage of [...SPINE_STAGES, 'utility']) {
    assert.equal(
      CURATED_SPINES['EveryInc/compound-engineering-plugin'].stageSkills[stage].includes('afg'),
      false,
      `Expected EveryInc/compound-engineering-plugin stageSkills.${stage} to exclude afg`,
    );
  }

  for (const [source, spine] of Object.entries(CURATED_SPINES)) {
    assert.equal(spine.source, source);
    assert.match(spine.url, /^https:\/\/github\.com\/.+\.git$/);
    assert.equal(typeof spine.label, 'string');
    assert.ok(spine.callout === null || typeof spine.callout === 'string');
    assert.ok(Array.isArray(spine.includePaths));
    assert.ok(Array.isArray(spine.excludePaths));
    for (const stage of [...SPINE_STAGES, 'utility']) {
      assert.ok(
        Array.isArray(spine.stageSkills[stage]),
        `Expected ${source} stageSkills.${stage} to be an array`,
      );
      if (source !== 'garrytan/gstack' || stage !== 'implementation') {
        assert.ok(
          spine.stageSkills[stage].length > 0,
          `Expected ${source} stageSkills.${stage} to be non-empty`,
        );
      }
    }
  }

  assert.deepEqual(Object.keys(CURATED_SKILLS), [
    'cloudflare/security-audit-skill',
    'blader/humanizer',
    'pbakaus/impeccable',
    'emilkowalski/skills',
    'anthropics/skills#frontend-design',
    'addyosmani/web-quality-skills',
    'timothyjordan/a14y',
    'timothyjordan/testbotpro',
    'currents-dev/playwright-best-practices-skill',
    'vercel-labs/agent-skills#writing-guidelines',
    'vercel-labs/agent-skills#react-web',
    'supabase/agent-skills#postgres-best-practices',
    'microsoft/postgres-skills#postgresql-best-practices',
    'astral-sh/agent-plugins',
    'samber/cc-skills-golang',
    'morganlinton/BeautifulRust',
    'callstackincubator/agent-skills',
    'AvdLee/SwiftUI-Agent-Skill',
  ]);
  assert.equal(CURATED_SKILLS['timothyjordan/testbotpro'].kind, 'verification');
  assert.equal(CURATED_SKILLS['timothyjordan/testbotpro'].tier, 1);
  assert.equal(CURATED_SKILLS['timothyjordan/testbotpro'].suggestWhen, 'always');
  assert.equal(CURATED_SKILLS['timothyjordan/testbotpro'].defaultWhen, 'hasJsTs');
  assert.deepEqual(CURATED_SKILLS['timothyjordan/testbotpro'].includePaths, [
    'skills/testbotpro/**',
    'SKILL.md',
  ]);
  assert.deepEqual(CURATED_SKILLS['timothyjordan/testbotpro'].skillNames, ['testbotpro']);
  assert.equal(CURATED_SKILLS['astral-sh/agent-plugins'].url, 'https://github.com/astral-sh/agent-plugins.git');
  assert.equal(CURATED_SKILLS['astral-sh/agent-plugins'].kind, 'craft');
  assert.equal(CURATED_SKILLS['astral-sh/agent-plugins'].tier, 2);
  assert.equal(CURATED_SKILLS['astral-sh/agent-plugins'].suggestWhen, 'hasPython');
  assert.equal(CURATED_SKILLS['astral-sh/agent-plugins'].defaultWhen, 'hasPython');
  assert.equal(CURATED_SKILLS['astral-sh/agent-plugins'].choiceGroup, null);
  assert.deepEqual(CURATED_SKILLS['astral-sh/agent-plugins'].includePaths, [
    'plugins/astral/skills/**',
  ]);
  assert.deepEqual(CURATED_SKILLS['astral-sh/agent-plugins'].excludePaths, []);
  assert.deepEqual(CURATED_SKILLS['astral-sh/agent-plugins'].skillNames, [
    'ruff',
    'ty',
    'uv',
  ]);
  assert.equal(catalogMod.matchesCatalogCondition('hasJsTs', { languages: ['js-ts'] }), true);
  assert.equal(catalogMod.matchesCatalogCondition('hasJsTs', { languages: ['go'] }), false);
  assert.equal(catalogMod.matchesCatalogCondition('hasJsTs', {}), false);
  assert.equal(catalogMod.matchesCatalogCondition('hasPython', { languages: ['python'] }), true);
  assert.equal(catalogMod.matchesCatalogCondition('hasPython', { languages: ['go'] }), false);
  assert.equal(catalogMod.matchesCatalogCondition('hasPython', {}), false);
  for (const skillName of ['fix-layout-shift', 'interrupt-ui', 'ui-research']) {
    assert.equal(
      CURATED_SKILLS['emilkowalski/skills'].skillNames.includes(skillName),
      true,
      `Expected emilkowalski/skills skillNames to include ${skillName}`,
    );
  }
  assert.deepEqual(
    CURATED_SKILLS['emilkowalski/skills'].skillNames,
    [...CURATED_SKILLS['emilkowalski/skills'].skillNames].sort(),
    'Expected emilkowalski/skills skillNames to remain alphabetically sorted',
  );
  assert.deepEqual(CURATED_SKILLS['timothyjordan/a14y'].includePaths, [
    'skills/a14y/**',
  ]);
  assert.deepEqual(CURATED_SKILLS['blader/humanizer'].includePaths, [
    'skills/humanizer/**',
    'SKILL.md',
  ]);
  assert.deepEqual(CURATED_SKILLS['pbakaus/impeccable'].includePaths, [
    '.agents/skills/impeccable/**',
    '.claude/skills/impeccable/**',
    'skills/impeccable/**',
    'SKILL.md',
  ]);
  assert.equal(CURATED_SKILLS['samber/cc-skills-golang'].skillNames.length, 39);
  assert.equal(
    CURATED_SKILLS['samber/cc-skills-golang'].skillNames.some((n) =>
      n.startsWith('golang-samber-'),
    ),
    false,
  );
  assert.equal(
    CURATED_SKILLS['supabase/agent-skills#postgres-best-practices'].choiceGroup,
    'postgres',
  );
  assert.equal(
    CURATED_SKILLS['microsoft/postgres-skills#postgresql-best-practices'].choiceGroup,
    'postgres',
  );

  const forbiddenVendorTokens = [
    'deploy-to-vercel',
    'vercel-cli-with-tokens',
    'vercel-optimize',
    'docx',
    'pdf',
    'pptx',
    'xlsx',
  ];
  for (const [source, skill] of Object.entries(CURATED_SKILLS)) {
    assert.equal(skill.source, source);
    assert.match(skill.url, /^https:\/\/github\.com\/.+\.git$/);
    assert.ok(skill.label.length > 0);
    assert.ok(skill.tier === 1 || skill.tier === 2);
    assert.ok(typeof skill.suggestWhen === 'string' && skill.suggestWhen.length > 0);
    assert.ok(
      skill.defaultWhen === null ||
        (typeof skill.defaultWhen === 'string' && skill.defaultWhen.length > 0),
    );
    assert.ok(skill.choiceGroup === null || skill.choiceGroup === 'postgres');
    assert.ok(Array.isArray(skill.includePaths));
    assert.ok(Array.isArray(skill.excludePaths));
    assert.ok(
      Array.isArray(skill.skillNames) && skill.skillNames.length > 0,
      `Expected ${source} skillNames to be non-empty`,
    );
    for (const skillName of skill.skillNames) {
      assert.match(skillName, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      assert.equal(
        forbiddenVendorTokens.includes(skillName),
        false,
        `Unexpected non-neutral or non-OSI skill ${skillName} in ${source}`,
      );
    }
    for (const glob of skill.includePaths) {
      for (const forbidden of forbiddenVendorTokens) {
        assert.equal(
          glob.includes(forbidden),
          false,
          `Unexpected forbidden glob token ${forbidden} in ${source}`,
        );
      }
    }
  }

  assert.deepEqual(PR_GATES, [
    'pr-with-test-plan',
    'pr-green-then-test',
    'local-test-before-pr',
    'direct-or-fast',
    'custom',
  ]);
  assert.deepEqual(Object.keys(SDLC_PRESETS), [
    'adversarial-zero-trust',
    'adversarial-zero-trust-pr',
    'spec-driven',
    'test-driven',
    'lightweight',
  ]);
  assert.equal(SDLC_PRESETS['adversarial-zero-trust'].prGate, 'pr-with-test-plan');
  assert.equal(SDLC_PRESETS['adversarial-zero-trust-pr'].prGate, 'pr-green-then-test');
  assert.equal(SDLC_PRESETS['adversarial-zero-trust-pr'].prGateCustom, null);
  assert.equal(
    SDLC_PRESETS['adversarial-zero-trust-pr'].intentPlanning,
    SDLC_PRESETS['adversarial-zero-trust'].intentPlanning,
  );
  assert.equal(
    SDLC_PRESETS['adversarial-zero-trust-pr'].verificationOracle,
    SDLC_PRESETS['adversarial-zero-trust'].verificationOracle,
  );
  assert.deepEqual(
    SDLC_PRESETS['adversarial-zero-trust-pr'].autonomy,
    SDLC_PRESETS['adversarial-zero-trust'].autonomy,
  );
  assert.equal(
    SDLC_PRESETS['adversarial-zero-trust-pr'].issueCadence,
    SDLC_PRESETS['adversarial-zero-trust'].issueCadence,
  );
  for (const [presetId, preset] of Object.entries(SDLC_PRESETS)) {
    assert.deepEqual(
      preset.writingStyle,
      { plainEnglish: true, noEmDashes: false },
      `Expected ${presetId} writingStyle to default noEmDashes to false`,
    );
  }

  for (const slot of ['source', 'issues', 'ci', 'specs']) {
    assert.ok(Array.isArray(PROVIDER_SLOTS[slot]), `Missing PROVIDER_SLOTS.${slot}`);
    assert.ok(
      PROVIDER_SLOTS[slot].includes('custom'),
      `Expected PROVIDER_SLOTS.${slot} to include custom`,
    );
  }
});

test('workspace manifests obey zero-dependency, plugin schema, and prose punctuation rules', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.private, undefined);
  assert.equal(pkg.license, 'Apache-2.0');
  assert.deepEqual(pkg.publishConfig, { access: 'public' });
  assert.deepEqual(pkg.bin, { reporig: 'skills/reporig/scripts/cli.mjs' });
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(REPORIG_VERSION, pkg.version);
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);

  const rootPlugin = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'plugin.json'), 'utf8'));
  const allowedPluginKeys = new Set([
    'name',
    'displayName',
    'version',
    'description',
    'logo',
    'author',
    'homepage',
    'repository',
    'suggestedPrompts',
    'disabled',
  ]);
  for (const key of Object.keys(rootPlugin)) {
    assert.ok(allowedPluginKeys.has(key), `Unsupported plugin.json top-level key: ${key}`);
  }
  assert.equal(rootPlugin.name, 'reporig');
  assert.equal(rootPlugin.displayName, 'Reporig');
  assert.equal(rootPlugin.version, pkg.version);
  assert.ok(Array.isArray(rootPlugin.suggestedPrompts));
  assert.ok(rootPlugin.suggestedPrompts.length <= 3);

  const claudePlugin = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, '.claude-plugin', 'plugin.json'), 'utf8'),
  );
  assert.equal(claudePlugin.name, 'reporig');
  assert.equal(claudePlugin.version, pkg.version);

  const filesToCheck = [
    path.join(REPO_ROOT, 'package.json'),
    path.join(REPO_ROOT, 'plugin.json'),
    path.join(REPO_ROOT, '.claude-plugin', 'plugin.json'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'catalog.mjs'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'schema.mjs'),
  ];
  for (const filePath of filesToCheck) {
    const text = fs.readFileSync(filePath, 'utf8');
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${filePath}`);
    assert.equal(/ --? /.test(text), false, `Found spaced hyphen in ${filePath}`);
  }
});

test('buildConfigFromPreset populates all 6 SDLC dimensions and neutral defaults for each preset', () => {
  for (const presetId of Object.keys(SDLC_PRESETS)) {
    const cfg = buildConfigFromPreset(presetId, {
      project: { name: 'demo', description: 'Demo app', packageManager: 'pnpm', commands: {} },
    });
    const res = validateConfig(cfg);
    assert.equal(res.valid, true, `Expected ${presetId} to validate: ${res.errors.join(', ')}`);
    assert.deepEqual(res.value.harnesses, []);
    assert.deepEqual(res.value.customHarnesses, []);
    assert.equal(res.value.providers.issues.includeCliFallback, false);
    assert.equal(res.value.sdlc.preset, presetId);
    assert.ok(res.value.sdlc.intentPlanning.length > 0);
    assert.ok(res.value.sdlc.verificationOracle.length > 0);
    assert.ok(Array.isArray(res.value.sdlc.autonomy.askFirst));
    assert.ok(Array.isArray(res.value.sdlc.autonomy.never));
    assert.ok(res.value.sdlc.prGate.length > 0);
    assert.ok(res.value.sdlc.issueCadence.length > 0);
    assert.deepEqual(res.value.sdlc.writingStyle, {
      plainEnglish: true,
      noEmDashes: false,
    });
  }
});

test('buildConfigFromPreset throws on unknown preset id including Object.prototype keys', () => {
  assert.throws(() => buildConfigFromPreset('non-existent-preset'), /Unknown SDLC preset/);
  for (const protoKey of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
    assert.throws(() => buildConfigFromPreset(protoKey), /Unknown SDLC preset/);
  }
});

test('validateConfig requires spinePrecedence when 2+ spine packs are selected', () => {
  const cfg = buildConfigFromPreset('spec-driven', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    harnesses: ['antigravity'],
    skills: {
      packs: [
        { source: 'obra/superpowers', url: CURATED_SPINES['obra/superpowers'].url, kind: 'spine', installedDirs: [] },
        { source: 'mattpocock/skills', url: CURATED_SPINES['mattpocock/skills'].url, kind: 'spine', installedDirs: [] },
      ],
      spinePrecedence: null,
    },
  });
  const res = validateConfig(cfg);
  assert.equal(res.valid, false);
  assert.match(res.errors.join(' '), /spinePrecedence/);

  const partialPrecedenceCfg = {
    ...cfg,
    skills: {
      ...cfg.skills,
      spinePrecedence: {
        discoverySpec: 'obra/superpowers',
        taskBreakdown: 'mattpocock/skills',
      },
    },
  };
  const partialRes = validateConfig(partialPrecedenceCfg);
  assert.equal(partialRes.valid, false);
  assert.match(partialRes.errors.join(' '), /implementation/);
  assert.match(partialRes.errors.join(' '), /codeReview/);

  const unselectedOwnerCfg = {
    ...cfg,
    skills: {
      ...cfg.skills,
      spinePrecedence: {
        discoverySpec: 'obra/superpowers',
        taskBreakdown: 'mattpocock/skills',
        implementation: 'addyosmani/agent-skills',
        codeReview: 'obra/superpowers',
      },
    },
  };
  const unselectedRes = validateConfig(unselectedOwnerCfg);
  assert.equal(unselectedRes.valid, false);
  assert.match(unselectedRes.errors.join(' '), /spinePrecedence/);

  const validMultiSpineCfg = {
    ...cfg,
    skills: {
      ...cfg.skills,
      spinePrecedence: {
        discoverySpec: 'obra/superpowers',
        taskBreakdown: 'mattpocock/skills',
        implementation: 'obra/superpowers',
        codeReview: 'mattpocock/skills',
      },
    },
  };
  const validRes = validateConfig(validMultiSpineCfg);
  assert.equal(validRes.valid, true, validRes.errors.join(', '));

  const stalePrecedenceSingleSpineCfg = {
    ...cfg,
    skills: {
      packs: [
        { source: 'obra/superpowers', url: CURATED_SPINES['obra/superpowers'].url, kind: 'spine', installedDirs: [] },
      ],
      spinePrecedence: {
        discoverySpec: 'obra/superpowers',
        taskBreakdown: 'mattpocock/skills',
        implementation: 'obra/superpowers',
        codeReview: 'obra/superpowers',
      },
    },
  };
  const staleRes = validateConfig(stalePrecedenceSingleSpineCfg);
  assert.equal(staleRes.valid, false);
  assert.match(staleRes.errors.join(' '), /spinePrecedence/);
});

test('validateConfig accepts Spec Section 8 canonical payload and superpowers default spec paths', () => {
  const canonicalSpecPayload = {
    schemaVersion: 1,
    reporigVersion: '0.1.0',
    updatedAt: '2026-11-12T12:00:00.000Z',
    project: {
      name: 'my-app',
      description: 'Short 1-2 sentence repo summary',
      packageManager: 'pnpm',
      commands: {
        install: 'pnpm install',
        dev: 'pnpm dev',
        build: 'pnpm build',
        lint: 'pnpm lint',
        typecheck: 'pnpm typecheck',
        testUnit: 'pnpm test:unit',
        testE2e: 'pnpm test:e2e',
      },
    },
    harnesses: ['claude-code', 'antigravity'],
    customHarnesses: [],
    sdlc: {
      preset: 'adversarial-zero-trust',
      intentPlanning: 'spec-and-plan',
      verificationOracle: 'adversarial-spec-oracle',
      e2eTool: 'playwright',
      commitCadence: 'per-task',
      pushCadence: 'when-all-tasks-complete',
      prGate: 'local-test-before-pr',
      mergeGate: 'explicit-user-approval',
      issueCadence: 'all-work',
      autonomy: {
        askFirst: [
          'new-dependencies',
          'existing-migrations-and-contracts',
          'ci-and-deploy-configs',
          'other-repositories',
        ],
        never: [
          'secrets-and-env-files',
          'hand-edit-lockfiles-or-generated',
          'weaken-spec-tests-without-triage',
          'commit-or-force-push-main',
        ],
        protectedPaths: [],
      },
      writingStyle: {
        plainEnglish: true,
        noEmDashes: true,
      },
    },
    providers: {
      source: { id: 'github', customName: null, notes: null },
      issues: { id: 'linear', projectHint: null, customName: null, notes: null },
      ci: { id: 'github-actions', customName: null, notes: null },
      specs: {
        id: 'in-repo',
        specsDir: 'docs/superpowers/specs',
        plansDir: 'docs/superpowers/plans',
        customName: null,
      },
    },
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: 'https://github.com/obra/superpowers.git',
          kind: 'spine',
          installedDirs: ['brainstorming', 'writing-plans', 'test-driven-development'],
          commitSha: 'abc1234',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
        {
          source: 'acme/spec-oracle',
          url: 'https://github.com/acme/spec-oracle.git',
          kind: 'verification',
          installedDirs: ['spec-oracle'],
          commitSha: 'def5678',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
      ],
      spinePrecedence: null,
    },
  };

  const res = validateConfig(canonicalSpecPayload);
  assert.equal(res.valid, true, res.errors.join(', '));

  const superpowersDraft = buildConfigFromPreset('spec-driven', {
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: CURATED_SPINES['obra/superpowers'].url,
          kind: 'spine',
          installedDirs: [],
        },
      ],
    },
  });
  assert.equal(superpowersDraft.providers.specs.specsDir, 'docs/superpowers/specs');
  assert.equal(superpowersDraft.providers.specs.plansDir, 'docs/superpowers/plans');

  for (const invalidRoot of [null, [], 'not-an-object', 42]) {
    const badRes = validateConfig(invalidRoot);
    assert.equal(badRes.valid, false);
    assert.equal(badRes.value, null);
  }
});

test('validateConfig accepts custom write-in providers and custom harnesses', () => {
  const cfg = buildConfigFromPreset('test-driven', {
    project: { name: 'demo', description: 'Demo', packageManager: 'go', commands: { testUnit: 'go test ./...' } },
    harnesses: ['codex'],
    customHarnesses: [{ name: 'Aider', notes: 'Reads CONVENTIONS.md' }],
    providers: {
      source: { id: 'custom', customName: 'Gitea' },
      issues: { id: 'custom', customName: 'Shortcut' },
      ci: { id: 'custom', customName: 'Buildkite' },
      specs: { id: 'in-repo', specsDir: 'docs/specs', plansDir: 'docs/plans' },
    },
  });
  const res = validateConfig(cfg);
  assert.equal(res.valid, true);
  assert.equal(res.value.providers.issues.customName, 'Shortcut');
});

test('validateConfig enforces harness, custom provider, custom prGate, and includeCliFallback constraints', () => {
  const noHarness = buildConfigFromPreset('lightweight', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    harnesses: [],
    customHarnesses: [],
  });
  const noHarnessRes = validateConfig(noHarness);
  assert.equal(noHarnessRes.valid, true, noHarnessRes.errors.join(', '));
  assert.deepEqual(noHarnessRes.value.harnesses, []);
  assert.deepEqual(noHarnessRes.value.customHarnesses, []);

  const unknownHarness = buildConfigFromPreset('lightweight', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    harnesses: ['not-a-real-harness'],
  });
  const unknownHarnessRes = validateConfig(unknownHarness);
  assert.equal(unknownHarnessRes.valid, false);
  assert.match(unknownHarnessRes.errors.join(' '), /Unknown harness/i);

  // Legacy upgrade: omitted includeCliFallback defaults to true when linear + antigravity, else false
  const legacyLinearAntigravity = {
    ...buildConfigFromPreset('spec-driven', {
      project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
      harnesses: ['claude-code', 'antigravity'],
    }),
    providers: {
      source: { id: 'github', customName: null, notes: null },
      issues: { id: 'linear', projectHint: 'Core', customName: null, notes: null },
      ci: { id: 'github-actions', customName: null, notes: null },
      specs: { id: 'in-repo', specsDir: 'docs/specs', plansDir: 'docs/plans', customName: null, notes: null },
    },
  };
  const legacyUpgradeRes = validateConfig(legacyLinearAntigravity);
  assert.equal(legacyUpgradeRes.valid, true, legacyUpgradeRes.errors.join(', '));
  assert.equal(legacyUpgradeRes.value.providers.issues.includeCliFallback, true);

  const freshLinearNoFlag = {
    ...legacyLinearAntigravity,
    harnesses: [],
  };
  assert.equal(
    validateConfig(freshLinearNoFlag).value.providers.issues.includeCliFallback,
    false,
  );

  const explicitCliFallback = buildConfigFromPreset('spec-driven', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    providers: {
      issues: { id: 'linear', projectHint: 'Core', includeCliFallback: true },
    },
  });
  assert.equal(
    validateConfig(explicitCliFallback).value.providers.issues.includeCliFallback,
    true,
  );

  const badCliFallbackType = buildConfigFromPreset('spec-driven', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    providers: {
      issues: { id: 'linear', includeCliFallback: 'yes' },
    },
  });
  const badCliFallbackRes = validateConfig(badCliFallbackType);
  assert.equal(badCliFallbackRes.valid, false);
  assert.match(
    badCliFallbackRes.errors.join(' '),
    /providers\.issues\.includeCliFallback must be a boolean\./,
  );

  const customHarnessOnly = buildConfigFromPreset('lightweight', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    customHarnesses: [{ name: 'Windsurf' }],
  });
  assert.equal(validateConfig(customHarnessOnly).valid, true);

  const missingCustomProviderName = buildConfigFromPreset('lightweight', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    harnesses: ['cursor'],
    providers: {
      source: { id: 'custom', customName: '' },
      issues: { id: 'none' },
      ci: { id: 'local-only' },
      specs: { id: 'in-repo', specsDir: 'docs/specs', plansDir: 'docs/plans' },
    },
  });
  const missingProviderRes = validateConfig(missingCustomProviderName);
  assert.equal(missingProviderRes.valid, false);
  assert.match(missingProviderRes.errors.join(' '), /providers\.source\.customName/);

  const missingPrGateCustom = buildConfigFromPreset('spec-driven', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    harnesses: ['claude-code'],
    sdlc: { prGate: 'custom', prGateCustom: '' },
  });
  const missingPrGateRes = validateConfig(missingPrGateCustom);
  assert.equal(missingPrGateRes.valid, false);
  assert.match(missingPrGateRes.errors.join(' '), /prGateCustom/);

  const validPrGateCustom = buildConfigFromPreset('spec-driven', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    harnesses: ['claude-code'],
    sdlc: { prGate: 'custom', prGateCustom: 'Two reviewers from platform team before merge' },
  });
  assert.equal(validateConfig(validPrGateCustom).valid, true);
});

test('validateConfig validates optional pack includePaths and excludePaths without clobbering omitted keys', () => {
  const withFilters = buildConfigFromPreset('lightweight', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    harnesses: ['claude-code'],
    skills: {
      packs: [
        {
          source: 'acme/filtered-pack',
          url: 'https://github.com/acme/filtered-pack.git',
          kind: 'verification',
          installedDirs: [],
          includePaths: ['  SKILL.md  '],
          excludePaths: [' .agents/** '],
        },
        {
          source: 'mattpocock/skills',
          url: CURATED_SPINES['mattpocock/skills'].url,
          kind: 'spine',
          installedDirs: [],
        },
      ],
      spinePrecedence: null,
    },
  });
  const validRes = validateConfig(withFilters);
  assert.equal(validRes.valid, true, validRes.errors.join(', '));
  assert.deepEqual(validRes.value.skills.packs[0].includePaths, ['SKILL.md']);
  assert.deepEqual(validRes.value.skills.packs[0].excludePaths, ['.agents/**']);
  assert.equal(
    Object.prototype.hasOwnProperty.call(validRes.value.skills.packs[1], 'includePaths'),
    false,
    'Expected omitted includePaths key to stay absent so catalog ?? defaults remain active',
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(validRes.value.skills.packs[1], 'excludePaths'),
    false,
    'Expected omitted excludePaths key to stay absent so catalog ?? defaults remain active',
  );

  for (const badInclude of ['SKILL.md', [''], [123]]) {
    const badCfg = buildConfigFromPreset('lightweight', {
      project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
      harnesses: ['claude-code'],
      skills: {
        packs: [
          {
            source: 'acme/bad-pack',
            url: 'https://github.com/acme/bad-pack.git',
            kind: 'custom',
            installedDirs: [],
            includePaths: badInclude,
          },
        ],
        spinePrecedence: null,
      },
    });
    const badRes = validateConfig(badCfg);
    assert.equal(badRes.valid, false);
    assert.match(
      badRes.errors.join(' '),
      /skills\.packs\[0\]\.includePaths must be an array of non-empty strings\./,
    );
  }

  const badExcludeCfg = buildConfigFromPreset('lightweight', {
    project: { name: 'demo', description: 'Demo', packageManager: 'npm', commands: {} },
    harnesses: ['claude-code'],
    skills: {
      packs: [
        {
          source: 'acme/bad-pack',
          url: 'https://github.com/acme/bad-pack.git',
          kind: 'custom',
          installedDirs: [],
          excludePaths: ['   '],
        },
      ],
      spinePrecedence: null,
    },
  });
  const badExcludeRes = validateConfig(badExcludeCfg);
  assert.equal(badExcludeRes.valid, false);
  assert.match(
    badExcludeRes.errors.join(' '),
    /skills\.packs\[0\]\.excludePaths must be an array of non-empty strings\./,
  );
});

test('validateConfig rejects leaked API keys and secret tokens anywhere in config strings', () => {
  const tokenSamples = [
    'lin_api_AbCdEf1234567890',
    'ghp_1234567890abcdefghijklmnopqrstuv',
    'sk-proj1234567890abcdefghijklmnop',
    'sk-proj-1234567890abcdefghijklmnop',
  ];

  for (const token of tokenSamples) {
    const cfg = buildConfigFromPreset('adversarial-zero-trust', {
      project: { name: 'demo', description: 'Demo', packageManager: 'pnpm', commands: {} },
      harnesses: ['antigravity'],
      providers: {
        source: { id: 'github' },
        issues: { id: 'linear', notes: `Token ${token}` },
        ci: { id: 'github-actions' },
        specs: { id: 'in-repo', specsDir: 'docs/specs', plansDir: 'docs/plans' },
      },
    });
    const res = validateConfig(cfg);
    assert.equal(res.valid, false, `Expected token ${token} to be rejected`);
    assert.match(res.errors.join(' '), /secret|token/i);
  }
});

test('parseConfigFile distinguishes missing file from corrupted JSON or unsupported schemaVersion', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-schema-'));
  try {
    const missing = parseConfigFile(path.join(tmp, 'reporig.json'));
    assert.deepEqual(missing, { exists: false, valid: false, errors: [], config: null });

    const badJsonPath = path.join(tmp, 'bad.json');
    fs.writeFileSync(badJsonPath, '{not json');
    const badJson = parseConfigFile(badJsonPath);
    assert.equal(badJson.exists, true);
    assert.equal(badJson.valid, false);
    assert.match(badJson.errors[0], /Invalid JSON/);

    const futureVerPath = path.join(tmp, 'future.json');
    fs.writeFileSync(futureVerPath, JSON.stringify({ schemaVersion: 99 }));
    const futureVer = parseConfigFile(futureVerPath);
    assert.equal(futureVer.exists, true);
    assert.equal(futureVer.valid, false);
    assert.match(futureVer.errors[0], /schemaVersion/);

    const validPath = path.join(tmp, 'valid.json');
    const validCfg = buildConfigFromPreset('adversarial-zero-trust', {
      project: { name: 'demo', description: 'Demo', packageManager: 'pnpm', commands: {} },
      harnesses: ['claude-code', 'antigravity'],
    });
    fs.writeFileSync(validPath, JSON.stringify(validCfg, null, 2));
    const parsedValid = parseConfigFile(validPath);
    assert.equal(parsedValid.exists, true);
    assert.equal(parsedValid.valid, true);
    assert.deepEqual(parsedValid.errors, []);
    assert.equal(parsedValid.config.project.name, 'demo');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('validateConfig and buildConfigFromPreset handle evaluatedUpgrades normalization and validation', () => {
  const base = buildConfigFromPreset('spec-driven');
  assert.deepEqual(base.evaluatedUpgrades, []);

  const resOmitted = validateConfig(base);
  assert.equal(resOmitted.valid, true);
  assert.deepEqual(resOmitted.value.evaluatedUpgrades, []);

  const validWithDuplicates = {
    ...base,
    evaluatedUpgrades: [' signal:b ', 'advisory:a', 'signal:b'],
  };
  const resValid = validateConfig(validWithDuplicates);
  assert.equal(resValid.valid, true);
  assert.deepEqual(resValid.value.evaluatedUpgrades, ['advisory:a', 'signal:b']);

  const withOverrides = buildConfigFromPreset('spec-driven', {
    evaluatedUpgrades: [' signal:b ', 'advisory:a', 'signal:b'],
  });
  assert.deepEqual(withOverrides.evaluatedUpgrades, ['advisory:a', 'signal:b']);

  const badNonArray = { ...base, evaluatedUpgrades: 'bad' };
  const resBadNonArray = validateConfig(badNonArray);
  assert.equal(resBadNonArray.valid, false);
  assert.ok(
    resBadNonArray.errors.includes(
      'evaluatedUpgrades must be an array of non-empty strings.',
    ),
  );

  const badBlankEntry = { ...base, evaluatedUpgrades: [''] };
  const resBadBlankEntry = validateConfig(badBlankEntry);
  assert.equal(resBadBlankEntry.valid, false);
  assert.ok(
    resBadBlankEntry.errors.includes(
      'evaluatedUpgrades must be an array of non-empty strings.',
    ),
  );

  const badWhitespaceEntry = { ...base, evaluatedUpgrades: ['   '] };
  const resBadWhitespace = validateConfig(badWhitespaceEntry);
  assert.equal(resBadWhitespace.valid, false);
  assert.ok(
    resBadWhitespace.errors.includes(
      'evaluatedUpgrades must be an array of non-empty strings.',
    ),
  );

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-evaluated-'));
  try {
    const filePath = path.join(tmp, 'reporig.json');
    fs.writeFileSync(filePath, JSON.stringify(validWithDuplicates, null, 2));
    const parsed = parseConfigFile(filePath);
    assert.deepEqual(Object.keys(parsed).sort(), ['config', 'errors', 'exists', 'valid']);
    assert.equal(parsed.exists, true);
    assert.equal(parsed.valid, true);
    assert.deepEqual(parsed.errors, []);
    assert.deepEqual(parsed.config.evaluatedUpgrades, ['advisory:a', 'signal:b']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('validateConfig normalizes and validates optional pack.selectedSkills', () => {
  const base = buildConfigFromPreset('spec-driven', {
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: CURATED_SPINES['obra/superpowers'].url,
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
      ],
      spinePrecedence: null,
    },
  });

  const resOmitted = validateConfig(base);
  assert.equal(resOmitted.valid, true);
  assert.equal(
    Object.prototype.hasOwnProperty.call(resOmitted.value.skills.packs[0], 'selectedSkills'),
    false,
  );

  const withSelected = structuredClone(base);
  withSelected.skills.packs[0].selectedSkills = ['tdd', ' grill-me ', 'tdd'];
  const resValid = validateConfig(withSelected);
  assert.equal(resValid.valid, true);
  assert.deepEqual(resValid.value.skills.packs[0].selectedSkills, ['grill-me', 'tdd']);

  for (const invalidSelected of [[], 'grill-me', ['../bad'], ['UpperCase'], ['']]) {
    const invalidCfg = structuredClone(base);
    invalidCfg.skills.packs[0].selectedSkills = invalidSelected;
    const resInvalid = validateConfig(invalidCfg);
    assert.equal(resInvalid.valid, false);
    assert.ok(
      resInvalid.errors.includes(
        'skills.packs[0].selectedSkills must be a non-empty array of lowercase kebab-case skill names.',
      ),
      `Expected selectedSkills error for ${JSON.stringify(invalidSelected)}, got ${JSON.stringify(resInvalid.errors)}`,
    );
  }
});

test('getSpineSelectableSkills, computeSpineStageConflicts, and matchesCatalogCondition work deterministically', () => {
  assert.equal(typeof catalogMod.getSpineSelectableSkills, 'function');
  assert.equal(typeof catalogMod.computeSpineStageConflicts, 'function');
  assert.equal(typeof catalogMod.matchesCatalogCondition, 'function');

  const superpowersSelectable = catalogMod.getSpineSelectableSkills('obra/superpowers');
  assert.ok(superpowersSelectable.some((s) => s.name === 'brainstorming' && s.stage === 'discoverySpec'));
  assert.ok(superpowersSelectable.some((s) => s.name === 'systematic-debugging' && s.stage === 'utility'));
  assert.deepEqual(catalogMod.getSpineSelectableSkills('unknown/spine'), []);

  const singleSpine = catalogMod.computeSpineStageConflicts([
    { source: 'obra/superpowers', kind: 'spine' },
  ]);
  assert.deepEqual(singleSpine, {
    conflictingStages: [],
    autoAssignedStages: {},
    suggestedPrecedence: null,
  });

  const cherryPickedConflict = catalogMod.computeSpineStageConflicts([
    { source: 'obra/superpowers', kind: 'spine' },
    { source: 'mattpocock/skills', kind: 'spine', selectedSkills: ['grill-me'] },
  ]);
  assert.deepEqual(cherryPickedConflict.conflictingStages, ['discoverySpec']);
  assert.deepEqual(cherryPickedConflict.autoAssignedStages, {
    taskBreakdown: 'obra/superpowers',
    implementation: 'obra/superpowers',
    codeReview: 'obra/superpowers',
  });
  assert.deepEqual(cherryPickedConflict.suggestedPrecedence, {
    discoverySpec: 'obra/superpowers',
    taskBreakdown: 'obra/superpowers',
    implementation: 'obra/superpowers',
    codeReview: 'obra/superpowers',
  });

  const customWriteInConflict = catalogMod.computeSpineStageConflicts([
    { source: 'mattpocock/skills', kind: 'spine', selectedSkills: ['grill-me'] },
    { source: 'acme/custom-spine', kind: 'spine' },
  ]);
  assert.deepEqual(customWriteInConflict.conflictingStages, ['discoverySpec']);
  assert.deepEqual(customWriteInConflict.autoAssignedStages, {
    taskBreakdown: 'acme/custom-spine',
    implementation: 'acme/custom-spine',
    codeReview: 'acme/custom-spine',
  });

  const sampleInspection = {
    languages: ['python', 'rust'],
    hasFrontendUi: true,
    hasWebSurface: false,
    hasPlaywright: false,
    stackSignals: {
      hasReact: true,
      hasReactNative: false,
      hasPostgres: true,
      hasSwift: false,
    },
  };
  assert.equal(catalogMod.matchesCatalogCondition('always', sampleInspection), true);
  assert.equal(catalogMod.matchesCatalogCondition(null, sampleInspection), false);
  assert.equal(catalogMod.matchesCatalogCondition('hasFrontendUi', sampleInspection), true);
  assert.equal(catalogMod.matchesCatalogCondition('hasWebSurface', sampleInspection), false);
  assert.equal(catalogMod.matchesCatalogCondition('hasPlaywright', sampleInspection), false);
  assert.equal(catalogMod.matchesCatalogCondition('hasPlaywrightOrWeb', { hasWebSurface: true }), true);
  assert.equal(catalogMod.matchesCatalogCondition('hasReact', sampleInspection), true);
  assert.equal(catalogMod.matchesCatalogCondition('hasPostgres', sampleInspection), true);
  assert.equal(catalogMod.matchesCatalogCondition('hasReactNative', sampleInspection), false);
  assert.equal(catalogMod.matchesCatalogCondition('hasSwift', sampleInspection), false);
  assert.equal(catalogMod.matchesCatalogCondition('hasPython', sampleInspection), true);
  assert.equal(catalogMod.matchesCatalogCondition('hasGo', sampleInspection), false);
  assert.equal(catalogMod.matchesCatalogCondition('hasRust', sampleInspection), true);
});

test('schema supports top-level claudeBridge boolean defaulting to true', () => {
  const defaultConfig = buildConfigFromPreset('lightweight');
  assert.equal(defaultConfig.claudeBridge, true);

  const optedOut = buildConfigFromPreset('lightweight', { claudeBridge: false });
  assert.equal(optedOut.claudeBridge, false);

  const omittedRaw = structuredClone(defaultConfig);
  delete omittedRaw.claudeBridge;
  const omittedResult = validateConfig(omittedRaw);
  assert.equal(omittedResult.valid, true);
  assert.equal(omittedResult.value.claudeBridge, true);

  const falseResult = validateConfig(optedOut);
  assert.equal(falseResult.valid, true);
  assert.equal(falseResult.value.claudeBridge, false);

  const invalidResult = validateConfig({
    ...defaultConfig,
    claudeBridge: 'false',
  });
  assert.equal(invalidResult.valid, false);
  assert.ok(
    invalidResult.errors.some((err) => /claudeBridge/i.test(err)),
    `Expected claudeBridge validation error, got: ${JSON.stringify(invalidResult.errors)}`,
  );
});

test('TJ-2277: catalog includes license metadata and schema validates thirdPartyNotices, pack.license, and selfLicense', () => {
  assert.deepEqual(catalogMod.THIRD_PARTY_NOTICE_MODES, ['file', 'per-skill', 'none']);
  assert.equal(catalogMod.REPORIG_SELF_LICENSE.spdx, 'Apache-2.0');

  for (const [source, spine] of Object.entries(catalogMod.CURATED_SPINES)) {
    assert.ok(spine.license && typeof spine.license.spdx === 'string', `Missing license on spine ${source}`);
    assert.equal(
      classifyLicenseFamily(spine.license.spdx),
      'permissive',
      `Curated spine ${source} must use a permissive license (got ${spine.license.spdx})`,
    );
  }
  for (const [source, skill] of Object.entries(catalogMod.CURATED_SKILLS)) {
    assert.ok(skill.license && typeof skill.license.spdx === 'string', `Missing license on skill ${source}`);
    assert.equal(
      classifyLicenseFamily(skill.license.spdx),
      'permissive',
      `Curated skill ${source} must use a permissive license (got ${skill.license.spdx})`,
    );
  }
  assert.equal(catalogMod.CURATED_SKILLS['trailofbits/skills#appsec'], undefined);
  assert.equal(catalogMod.CURATED_SKILLS['trailofbits/skills#modern-python'], undefined);
  assert.equal(catalogMod.lookupKnownPackLicense('trailofbits/skills#appsec')?.spdx, 'CC-BY-SA-4.0');
  assert.equal(catalogMod.lookupKnownPackLicense('trailofbits/skills#modern-python')?.spdx, 'CC-BY-SA-4.0');
  assert.equal(catalogMod.CURATED_SKILLS['vercel-labs/agent-skills#writing-guidelines'].license.spdx, 'MIT');
  assert.equal(catalogMod.CURATED_SKILLS['vercel-labs/agent-skills#writing-guidelines'].license.hasLicenseFile, false);
  assert.equal(catalogMod.CURATED_SKILLS['pbakaus/impeccable'].license.hasNoticeFile, true);
  assert.equal(catalogMod.CURATED_SKILLS['timothyjordan/testbotpro'].license.spdx, 'Apache-2.0');
  assert.equal(catalogMod.CURATED_SKILLS['timothyjordan/testbotpro'].license.hasLicenseFile, true);
  assert.equal(catalogMod.CURATED_SKILLS['timothyjordan/testbotpro'].license.hasNoticeFile, true);
  assert.equal(catalogMod.CURATED_SKILLS['astral-sh/agent-plugins'].license.spdx, 'Apache-2.0 OR MIT');
  assert.equal(catalogMod.CURATED_SKILLS['astral-sh/agent-plugins'].license.hasLicenseFile, true);
  assert.equal(catalogMod.CURATED_SKILLS['astral-sh/agent-plugins'].license.hasNoticeFile, false);

  const defaultCfg = buildConfigFromPreset('lightweight');
  assert.equal(defaultCfg.skills.thirdPartyNotices, 'none');

  const withNotices = buildConfigFromPreset('lightweight', {
    skills: {
      thirdPartyNotices: 'file',
      selfLicense: {
        spdx: 'Apache-2.0',
        licenseFile: 'LICENSE',
        noticeFile: null,
        copyright: 'Copyright 2026 Timothy Jordan',
      },
      packs: [
        {
          source: 'obra/superpowers',
          url: 'https://github.com/obra/superpowers.git',
          kind: 'spine',
          installedDirs: ['brainstorming'],
          commitSha: '22f0b46',
          installedAt: '2026-12-11T00:00:00.000Z',
          license: {
            spdx: 'MIT',
            licenseFile: 'LICENSE',
            noticeFile: null,
            copyright: 'Copyright (c) 2025 Jesse Vincent',
          },
        },
      ],
      spinePrecedence: null,
    },
  });
  const validated = validateConfig(withNotices);
  assert.equal(validated.valid, true, validated.errors.join('; '));
  assert.equal(validated.value.skills.thirdPartyNotices, 'file');
  assert.equal(validated.value.skills.selfLicense.spdx, 'Apache-2.0');
  assert.equal(validated.value.skills.packs[0].license.spdx, 'MIT');

  const invalidMode = validateConfig({
    ...defaultCfg,
    skills: { ...defaultCfg.skills, thirdPartyNotices: 'inline' },
  });
  assert.equal(invalidMode.valid, false);
  assert.ok(invalidMode.errors.some((e) => /thirdPartyNotices/.test(e)));

  const invalidPackLic = validateConfig({
    ...withNotices,
    skills: {
      ...withNotices.skills,
      packs: [{ ...withNotices.skills.packs[0], license: { spdx: '' } }],
    },
  });
  assert.equal(invalidPackLic.valid, false);
  assert.ok(invalidPackLic.errors.some((e) => /packs\[0\]\.license\.spdx/.test(e)));
});

test('supports managementMode full and audit, backward-compatible legacy configs, and audit metadata validation', () => {
  assert.deepEqual(MANAGEMENT_MODES, ['full', 'audit']);
  const currentRubricVersion = loadAuditRubricMeta().version;
  assert.ok(typeof currentRubricVersion === 'string' && currentRubricVersion.length > 0);

  // Legacy config without managementMode or audit normalizes cleanly
  const legacyRaw = buildConfigFromPreset('lightweight');
  delete legacyRaw.managementMode;
  delete legacyRaw.audit;
  const legacyRes = validateConfig(legacyRaw);
  assert.equal(legacyRes.valid, true, legacyRes.errors.join('; '));
  assert.equal(legacyRes.value.managementMode, 'full');
  assert.equal(legacyRes.value.audit, null);

  // buildConfigFromPreset stamps managementMode full and current rubricVersion
  const presetCfg = buildConfigFromPreset('adversarial-zero-trust');
  assert.equal(presetCfg.managementMode, 'full');
  assert.deepEqual(presetCfg.audit, {
    rubricVersion: currentRubricVersion,
    lastAuditedAt: null,
    acknowledgedFindings: [],
  });
  const presetRes = validateConfig(presetCfg);
  assert.equal(presetRes.valid, true, presetRes.errors.join('; '));
  assert.equal(presetRes.value.audit.rubricVersion, currentRubricVersion);

  // buildAuditConfig produces a valid managementMode audit config with nullable description
  const auditCfg = buildAuditConfig({
    project: { name: 'demo', description: null },
    skills: { thirdPartyNotices: 'file' },
    audit: {
      acknowledgedFindings: ['exec-autonomy-tiers', 'tier1-over-target', 'exec-autonomy-tiers'],
    },
  });
  const auditRes = validateConfig(auditCfg);
  assert.equal(auditRes.valid, true, auditRes.errors.join('; '));
  assert.equal(auditRes.value.managementMode, 'audit');
  assert.equal(auditRes.value.sdlc, null);
  assert.equal(auditRes.value.providers, null);
  assert.deepEqual(auditRes.value.skills.packs, []);
  assert.equal(auditRes.value.skills.spinePrecedence, null);
  assert.equal(auditRes.value.skills.thirdPartyNotices, 'file');
  assert.equal(auditRes.value.project.description, '');
  assert.equal(auditRes.value.audit.rubricVersion, currentRubricVersion);
  assert.deepEqual(auditRes.value.audit.acknowledgedFindings, [
    'exec-autonomy-tiers',
    'tier1-over-target',
  ]);

  // Reject non-empty packs in audit mode
  const badPacks = validateConfig({
    ...auditCfg,
    skills: {
      ...auditCfg.skills,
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
  assert.equal(badPacks.valid, false);
  assert.ok(badPacks.errors.some((e) => /skills\.packs/.test(e)));

  // Reject non-null sdlc in audit mode
  const badSdlc = validateConfig({
    ...auditCfg,
    sdlc: presetCfg.sdlc,
  });
  assert.equal(badSdlc.valid, false);
  assert.ok(badSdlc.errors.some((e) => /sdlc/.test(e)));

  // Reject non-null providers in audit mode
  const badProviders = validateConfig({
    ...auditCfg,
    providers: presetCfg.providers,
  });
  assert.equal(badProviders.valid, false);
  assert.ok(badProviders.errors.some((e) => /providers/.test(e)));

  // Reject invalid managementMode
  const badMode = validateConfig({ ...auditCfg, managementMode: 'slim' });
  assert.equal(badMode.valid, false);
  assert.ok(badMode.errors.some((e) => /managementMode/.test(e)));

  // Reject non-kebab-case acknowledgedFindings
  const badAck = validateConfig({
    ...auditCfg,
    audit: {
      rubricVersion: currentRubricVersion,
      lastAuditedAt: null,
      acknowledgedFindings: ['Bad_Finding_ID'],
    },
  });
  assert.equal(badAck.valid, false);
  assert.ok(badAck.errors.some((e) => /acknowledgedFindings/.test(e)));
});
