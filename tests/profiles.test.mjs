import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildAuditConfig,
  buildConfigFromPreset,
} from '../skills/reporig/scripts/schema.mjs';
import {
  ProfileError,
  resolveProfilesPath,
  validateProfileName,
  extractPortablePreferences,
  summarizePreferences,
  adaptPreferencesForInspection,
  draftConfigFromProfile,
  arePreferencesIdentical,
  loadProfilesStore,
  listSavedProfiles,
  draftNamedProfile,
  matchSavedProfiles,
  saveNamedProfile,
  deleteNamedProfile,
} from '../skills/reporig/scripts/profiles.mjs';

const SELF_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF_PATH), '..');
const PROFILES_MJS_PATH = path.join(
  REPO_ROOT,
  'skills',
  'reporig',
  'scripts',
  'profiles.mjs',
);

function createTempDir(t, prefix = 'reporig-profiles-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

function buildSampleConfig(overrides = {}) {
  return buildConfigFromPreset('adversarial-zero-trust', {
    project: {
      name: 'web-portal',
      description: 'Customer portal frontend.',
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
      ...(overrides.project ?? {}),
    },
    harnesses: overrides.harnesses ?? ['claude-code', 'antigravity'],
    customHarnesses: overrides.customHarnesses ?? [],
    sdlc: {
      prGate: 'local-test-before-pr',
      e2eTool: 'playwright',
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
        protectedPaths: ['src/generated/**', 'db/migrations/**'],
      },
      writingStyle: {
        plainEnglish: true,
        noEmDashes: true,
      },
      ...(overrides.sdlc ?? {}),
    },
    providers: {
      source: { id: 'github', customName: null, notes: null },
      issues: {
        id: 'linear',
        projectHint: 'web-portal',
        customName: null,
        notes: null,
      },
      ci: { id: 'github-actions', customName: null, notes: null },
      specs: {
        id: 'in-repo',
        specsDir: 'docs/superpowers/specs',
        plansDir: 'docs/superpowers/plans',
        customName: null,
        notes: null,
      },
      ...(overrides.providers ?? {}),
    },
    skills: overrides.skills ?? {
      packs: [
        {
          source: 'obra/superpowers',
          url: 'https://github.com/obra/superpowers.git',
          kind: 'spine',
          installedDirs: ['brainstorming', 'writing-plans'],
          commitSha: 'abcdef1234567890abcdef1234567890abcdef12',
          installedAt: '2026-11-13T20:00:00.000Z',
        },
        {
          source: 'pbakaus/impeccable',
          url: 'https://github.com/pbakaus/impeccable.git',
          kind: 'craft',
          installedDirs: ['impeccable'],
          commitSha: '1111111111111111111111111111111111111111',
          installedAt: '2026-11-13T20:00:00.000Z',
        },
      ],
      spinePrecedence: null,
    },
  });
}

test('resolveProfilesPath follows explicit path -> REPORIG_PROFILES_PATH -> XDG_CONFIG_HOME -> platform defaults', () => {
  const explicit = resolveProfilesPath(
    '/tmp/custom-profiles.json',
    {
      REPORIG_PROFILES_PATH: '/tmp/env-profiles.json',
      XDG_CONFIG_HOME: '/tmp/xdg',
    },
    'darwin',
    '/Users/alice',
  );
  assert.equal(explicit, path.resolve('/tmp/custom-profiles.json'));

  const fromEnv = resolveProfilesPath(
    undefined,
    {
      REPORIG_PROFILES_PATH: '/tmp/env-profiles.json',
      XDG_CONFIG_HOME: '/tmp/xdg',
    },
    'darwin',
    '/Users/alice',
  );
  assert.equal(fromEnv, path.resolve('/tmp/env-profiles.json'));

  const fromXdg = resolveProfilesPath(
    undefined,
    { XDG_CONFIG_HOME: '/tmp/xdg-home' },
    'linux',
    '/home/alice',
  );
  assert.equal(
    fromXdg,
    path.join(path.resolve('/tmp/xdg-home'), 'reporig', 'profiles.json'),
  );

  const macDefault = resolveProfilesPath(undefined, {}, 'darwin', '/Users/alice');
  assert.equal(
    macDefault,
    path.join('/Users/alice', '.config', 'reporig', 'profiles.json'),
  );

  const linuxDefault = resolveProfilesPath(undefined, {}, 'linux', '/home/alice');
  assert.equal(
    linuxDefault,
    path.join('/home/alice', '.config', 'reporig', 'profiles.json'),
  );

  const winAppData = resolveProfilesPath(
    undefined,
    { APPDATA: 'C:\\Users\\Alice\\AppData\\Roaming' },
    'win32',
    'C:\\Users\\Alice',
  );
  assert.equal(
    winAppData,
    path.join('C:\\Users\\Alice\\AppData\\Roaming', 'reporig', 'profiles.json'),
  );

  const winFallback = resolveProfilesPath(undefined, {}, 'win32', '/Users/Alice');
  assert.equal(
    winFallback,
    path.join('/Users/Alice', 'AppData', 'Roaming', 'reporig', 'profiles.json'),
  );
});

test('validateProfileName trims valid names and rejects blank, oversized, control-char, and prototype-pollution names', () => {
  assert.equal(validateProfileName('  Work Web  '), 'Work Web');
  assert.equal(validateProfileName('oss-mit_2026'), 'oss-mit_2026');
  assert.equal(validateProfileName('a'.repeat(64)), 'a'.repeat(64));

  for (const invalid of [
    '',
    '   ',
    null,
    undefined,
    42,
    'a'.repeat(65),
    'bad\nname',
    'bad\x00name',
    'bad\x7fname',
    '__proto__',
    '  __proto__  ',
    'constructor',
    'prototype',
  ]) {
    assert.throws(
      () => validateProfileName(invalid),
      (err) => err instanceof ProfileError,
      `Expected validateProfileName(${JSON.stringify(invalid)}) to throw ProfileError`,
    );
  }
});

test('extractPortablePreferences strips repo-specific fields, preserves multi-spine precedence, and rejects secrets', () => {
  const config = buildSampleConfig({
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: 'https://github.com/obra/superpowers.git',
          kind: 'spine',
          installedDirs: ['brainstorming'],
          commitSha: 'aaaa1111',
          installedAt: '2026-11-13T20:00:00.000Z',
        },
        {
          source: 'mattpocock/skills',
          url: 'https://github.com/mattpocock/skills.git',
          kind: 'spine',
          installedDirs: ['to-tickets'],
          commitSha: 'bbbb2222',
          installedAt: '2026-11-13T20:00:00.000Z',
        },
      ],
      spinePrecedence: {
        discoverySpec: 'obra/superpowers',
        taskBreakdown: 'mattpocock/skills',
        implementation: 'obra/superpowers',
        codeReview: 'obra/superpowers',
      },
    },
  });

  const prefs = extractPortablePreferences(config);
  assert.equal(Object.hasOwn(prefs, 'project'), false);
  assert.equal(Object.hasOwn(prefs, 'updatedAt'), false);
  assert.equal(Object.hasOwn(prefs.sdlc.autonomy, 'protectedPaths'), false);
  assert.equal(prefs.providers.issues.projectHint, 'web-portal');
  assert.deepEqual(prefs.skills.spinePrecedence, {
    discoverySpec: 'obra/superpowers',
    taskBreakdown: 'mattpocock/skills',
    implementation: 'obra/superpowers',
    codeReview: 'obra/superpowers',
  });
  for (const pack of prefs.skills.packs) {
    assert.equal(Object.hasOwn(pack, 'installedDirs'), false);
    assert.equal(Object.hasOwn(pack, 'commitSha'), false);
    assert.equal(Object.hasOwn(pack, 'installedAt'), false);
  }

  const summary = summarizePreferences(prefs);
  assert.deepEqual(summary, {
    preset: 'adversarial-zero-trust',
    prGate: 'local-test-before-pr',
    claudeBridge: true,
    harnesses: ['claude-code', 'antigravity'],
    providers: {
      source: 'github',
      issues: 'linear',
      ci: 'github-actions',
      specs: 'in-repo',
    },
    skillPacks: ['obra/superpowers', 'mattpocock/skills'],
  });

  const leakedToken = `lin_${'api_'}SecretToken123456`;
  const tainted = buildSampleConfig({
    providers: {
      source: { id: 'github', customName: null, notes: null },
      issues: {
        id: 'linear',
        projectHint: leakedToken,
        customName: null,
        notes: null,
      },
      ci: { id: 'github-actions', customName: null, notes: null },
      specs: {
        id: 'in-repo',
        specsDir: 'docs/superpowers/specs',
        plansDir: 'docs/superpowers/plans',
        customName: null,
        notes: null,
      },
    },
  });
  assert.throws(
    () => extractPortablePreferences(tainted),
    (err) => err instanceof ProfileError && /secret|token/i.test(err.message + (err.errors ?? []).join(' ')),
  );
});

test('adaptPreferencesForInspection and draftConfigFromProfile adapt e2eTool, populate project, and surface projectHint confirmation', () => {
  const webPrefs = extractPortablePreferences(buildSampleConfig());

  const cliInspection = {
    projectName: 'rust-worker',
    packageManager: 'cargo',
    commands: {
      install: null,
      dev: null,
      build: 'cargo build',
      lint: 'cargo clippy',
      typecheck: 'cargo check',
      testUnit: 'cargo test',
      testE2e: null,
    },
    hasFrontendUi: false,
    hasPlaywright: false,
  };

  const draftedCli = draftConfigFromProfile({
    profile: { name: 'personal', savedAt: '2026-11-13T20:00:00.000Z', preferences: webPrefs },
    inspection: cliInspection,
  });

  assert.equal(draftedCli.config.project.name, 'rust-worker');
  assert.equal(draftedCli.config.project.packageManager, 'cargo');
  assert.equal(draftedCli.config.project.commands.testUnit, 'cargo test');
  assert.equal(draftedCli.config.project.description, '');
  assert.equal(draftedCli.config.sdlc.e2eTool, 'none');
  assert.deepEqual(draftedCli.config.sdlc.autonomy.protectedPaths, []);
  assert.equal(draftedCli.adaptations.length, 1);
  assert.equal(draftedCli.adaptations[0].field, 'sdlc.e2eTool');
  assert.equal(draftedCli.adaptations[0].from, 'playwright');
  assert.equal(draftedCli.adaptations[0].to, 'none');
  assert.deepEqual(draftedCli.confirmationsNeeded, ['providers.issues.projectHint']);

  for (const pack of draftedCli.config.skills.packs) {
    assert.deepEqual(pack.installedDirs, []);
    assert.equal(pack.commitSha, null);
    assert.equal(pack.installedAt, null);
  }

  // Reverse direction: profile saved with e2eTool 'none' drafted onto Playwright repo
  const cliPrefs = extractPortablePreferences(
    buildSampleConfig({ sdlc: { prGate: 'pr-with-test-plan', e2eTool: 'none' } }),
  );
  const playwrightInspection = {
    projectName: 'next-dashboard',
    packageManager: 'pnpm',
    commands: {
      install: 'pnpm install',
      dev: 'pnpm dev',
      build: 'pnpm build',
      lint: 'pnpm lint',
      typecheck: 'pnpm typecheck',
      testUnit: 'pnpm test',
      testE2e: 'pnpm test:e2e',
    },
    hasFrontendUi: true,
    hasPlaywright: true,
  };
  const draftedWeb = draftConfigFromProfile({
    profile: { name: 'cli', savedAt: '2026-11-13T20:00:00.000Z', preferences: cliPrefs },
    inspection: playwrightInspection,
  });
  assert.equal(draftedWeb.config.sdlc.e2eTool, 'playwright');
  assert.equal(draftedWeb.adaptations.length, 1);
  assert.equal(draftedWeb.adaptations[0].from, 'none');
  assert.equal(draftedWeb.adaptations[0].to, 'playwright');

  // Custom e2eTool (cypress) stays untouched across both CLI and Playwright repos
  const cypressPrefs = extractPortablePreferences(
    buildSampleConfig({
      sdlc: { prGate: 'pr-with-test-plan', e2eTool: 'cypress' },
      providers: {
        source: { id: 'github', customName: null, notes: null },
        issues: { id: 'github-issues', projectHint: null, customName: null, notes: null },
        ci: { id: 'github-actions', customName: null, notes: null },
        specs: {
          id: 'in-repo',
          specsDir: 'docs/superpowers/specs',
          plansDir: 'docs/superpowers/plans',
          customName: null,
          notes: null,
        },
      },
    }),
  );
  const cypressOnCli = adaptPreferencesForInspection(cypressPrefs, cliInspection);
  assert.equal(cypressOnCli.preferences.sdlc.e2eTool, 'cypress');
  assert.deepEqual(cypressOnCli.adaptations, []);

  const cypressDraft = draftConfigFromProfile({
    profile: { name: 'cypress', savedAt: '2026-11-13T20:00:00.000Z', preferences: cypressPrefs },
    inspection: playwrightInspection,
  });
  assert.equal(cypressDraft.config.sdlc.e2eTool, 'cypress');
  assert.deepEqual(cypressDraft.confirmationsNeeded, []);
});

test('arePreferencesIdentical ignores projectHint and array order, and accounts for repo-adapted e2eTool', () => {
  const basePrefs = extractPortablePreferences(buildSampleConfig());

  const reorderedSameWorkflow = extractPortablePreferences(
    buildSampleConfig({
      project: { name: 'different-repo', packageManager: 'uv', commands: { testUnit: 'uv run pytest' } },
      harnesses: ['antigravity', 'claude-code'],
      sdlc: {
        prGate: 'local-test-before-pr',
        e2eTool: 'playwright',
        autonomy: {
          askFirst: [
            'other-repositories',
            'ci-and-deploy-configs',
            'existing-migrations-and-contracts',
            'new-dependencies',
          ],
          never: [
            'commit-or-force-push-main',
            'weaken-spec-tests-without-triage',
            'hand-edit-lockfiles-or-generated',
            'secrets-and-env-files',
          ],
          protectedPaths: ['totally/different/**'],
        },
        writingStyle: { plainEnglish: true, noEmDashes: true },
      },
      providers: {
        source: { id: 'github', customName: null, notes: null },
        issues: { id: 'linear', projectHint: 'different-linear-project', customName: null, notes: null },
        ci: { id: 'github-actions', customName: null, notes: null },
        specs: {
          id: 'in-repo',
          specsDir: 'docs/superpowers/specs',
          plansDir: 'docs/superpowers/plans',
          customName: null,
          notes: null,
        },
      },
      skills: {
        packs: [
          {
            source: 'pbakaus/impeccable',
            url: 'https://github.com/pbakaus/impeccable.git',
            kind: 'craft',
            installedDirs: ['impeccable'],
            commitSha: '9999999',
            installedAt: '2026-11-14T00:00:00.000Z',
          },
          {
            source: 'obra/superpowers',
            url: 'https://github.com/obra/superpowers.git',
            kind: 'spine',
            installedDirs: ['brainstorming'],
            commitSha: '8888888',
            installedAt: '2026-11-14T00:00:00.000Z',
          },
        ],
        spinePrecedence: null,
      },
    }),
  );

  assert.equal(arePreferencesIdentical(reorderedSameWorkflow, basePrefs), true);

  // Candidate on CLI repo where e2eTool adapted to 'none'
  const cliCandidatePrefs = extractPortablePreferences(
    buildSampleConfig({
      sdlc: {
        prGate: 'local-test-before-pr',
        e2eTool: 'none',
        writingStyle: { plainEnglish: true, noEmDashes: true },
      },
      providers: {
        source: { id: 'github', customName: null, notes: null },
        issues: { id: 'linear', projectHint: 'cli-repo', customName: null, notes: null },
        ci: { id: 'github-actions', customName: null, notes: null },
        specs: {
          id: 'in-repo',
          specsDir: 'docs/superpowers/specs',
          plansDir: 'docs/superpowers/plans',
          customName: null,
          notes: null,
        },
      },
    }),
  );

  assert.equal(arePreferencesIdentical(cliCandidatePrefs, basePrefs, null), false);
  assert.equal(
    arePreferencesIdentical(cliCandidatePrefs, basePrefs, {
      hasFrontendUi: false,
      hasPlaywright: false,
    }),
    true,
  );

  // Different preset or issue tracker does not match
  const differentPreset = extractPortablePreferences(
    buildSampleConfig({
      sdlc: {
        preset: 'spec-driven',
        prGate: 'local-test-before-pr',
        e2eTool: 'playwright',
        writingStyle: { plainEnglish: true, noEmDashes: true },
      },
    }),
  );
  assert.equal(arePreferencesIdentical(differentPreset, basePrefs), false);
});

test('store lifecycle: list, save, overwrite, match, delete, permissions, and corruption handling', (t) => {
  const dir = createTempDir(t);
  const profilesPath = path.join(dir, 'nested', 'reporig', 'profiles.json');

  // 1. Missing store returns empty without creating file
  const initialList = listSavedProfiles({ profilesPath });
  assert.deepEqual(initialList, {
    ok: true,
    profilesPath,
    exists: false,
    profiles: [],
  });
  assert.equal(fs.existsSync(profilesPath), false);

  const webConfig = buildSampleConfig();
  const initialMatch = matchSavedProfiles({ config: webConfig, profilesPath });
  assert.deepEqual(initialMatch, {
    ok: true,
    profilesPath,
    matched: false,
    matchedProfile: null,
    matchedProfiles: [],
    profileCount: 0,
  });

  // 2. Save first profile and verify file permissions on POSIX
  const savedPersonal = saveNamedProfile({
    name: 'personal',
    config: webConfig,
    profilesPath,
  });
  assert.equal(savedPersonal.ok, true);
  assert.equal(savedPersonal.overwritten, false);
  assert.equal(savedPersonal.profile.name, 'personal');
  assert.equal(fs.existsSync(profilesPath), true);

  if (process.platform !== 'win32') {
    const mode = fs.statSync(profilesPath).mode & 0o777;
    assert.equal(mode, 0o600, `Expected 0600 file permissions, got ${mode.toString(8)}`);
  }

  // 3. Duplicate save without overwrite throws ProfileError; with overwrite succeeds
  assert.throws(
    () => saveNamedProfile({ name: 'personal', config: webConfig, profilesPath }),
    (err) => err instanceof ProfileError && /already exists/i.test(err.message),
  );

  const overwritten = saveNamedProfile({
    name: 'personal',
    config: webConfig,
    overwrite: true,
    profilesPath,
  });
  assert.equal(overwritten.overwritten, true);

  // 4. Save second distinct profile ("alpha-oss") and verify sorted listing and match
  const ossConfig = buildConfigFromPreset('lightweight', {
    project: { name: 'oss-lib', packageManager: 'npm', commands: { testUnit: 'npm test' } },
    harnesses: ['claude-code'],
  });
  saveNamedProfile({ name: 'alpha-oss', config: ossConfig, profilesPath });

  const listed = listSavedProfiles({ profilesPath });
  assert.equal(listed.exists, true);
  assert.deepEqual(
    listed.profiles.map((p) => p.name),
    ['alpha-oss', 'personal'],
  );

  const matchedWeb = matchSavedProfiles({
    config: buildSampleConfig({
      project: { name: 'another-app', packageManager: 'npm' },
      providers: {
        source: { id: 'github', customName: null, notes: null },
        issues: { id: 'linear', projectHint: 'another-app', customName: null, notes: null },
        ci: { id: 'github-actions', customName: null, notes: null },
        specs: {
          id: 'in-repo',
          specsDir: 'docs/superpowers/specs',
          plansDir: 'docs/superpowers/plans',
          customName: null,
          notes: null,
        },
      },
    }),
    profilesPath,
  });
  assert.equal(matchedWeb.matched, true);
  assert.equal(matchedWeb.matchedProfile, 'personal');
  assert.equal(matchedWeb.profileCount, 2);

  // 5. Draft by name works; unknown name throws
  const drafted = draftNamedProfile({
    name: 'alpha-oss',
    inspection: {
      projectName: 'tiny-cli',
      packageManager: 'npm',
      commands: {
        install: 'npm install',
        dev: null,
        build: null,
        lint: null,
        typecheck: null,
        testUnit: 'npm test',
        testE2e: null,
      },
      hasFrontendUi: false,
      hasPlaywright: false,
    },
    profilesPath,
  });
  assert.equal(drafted.ok, true);
  assert.equal(drafted.profileName, 'alpha-oss');
  assert.equal(drafted.config.sdlc.preset, 'lightweight');

  assert.throws(
    () =>
      draftNamedProfile({
        name: 'nonexistent',
        inspection: { projectName: 'x', packageManager: 'npm', commands: {}, hasFrontendUi: false, hasPlaywright: false },
        profilesPath,
      }),
    (err) => err instanceof ProfileError && /not found/i.test(err.message),
  );

  // 6. Delete profile and verify missing delete throws
  const deleted = deleteNamedProfile({ name: 'alpha-oss', profilesPath });
  assert.deepEqual(deleted, {
    ok: true,
    profilesPath,
    deleted: 'alpha-oss',
    remainingProfiles: ['personal'],
  });
  assert.throws(
    () => deleteNamedProfile({ name: 'alpha-oss', profilesPath }),
    (err) => err instanceof ProfileError,
  );

  // 7. Corrupted JSON, unsupported schemaVersion, or secret-tainted store throws ProfileError
  fs.writeFileSync(profilesPath, '{corrupted-json', 'utf8');
  assert.throws(() => loadProfilesStore(profilesPath), (err) => err instanceof ProfileError);
  assert.throws(() => listSavedProfiles({ profilesPath }), (err) => err instanceof ProfileError);
  assert.throws(
    () => saveNamedProfile({ name: 'new', config: ossConfig, profilesPath }),
    (err) => err instanceof ProfileError,
  );

  fs.writeFileSync(
    profilesPath,
    JSON.stringify({ schemaVersion: 99, profiles: {} }),
    'utf8',
  );
  assert.throws(() => loadProfilesStore(profilesPath), (err) => err instanceof ProfileError);
});

test('profiles preserve pack.selectedSkills across save, match, and draft', (t) => {
  const dir = createTempDir(t);
  const profilesPath = path.join(dir, 'profiles.json');
  const cherryConfig = buildConfigFromPreset('spec-driven', {
    project: { name: 'app-one', packageManager: 'pnpm' },
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: 'https://github.com/obra/superpowers.git',
          kind: 'spine',
          installedDirs: ['brainstorming'],
          commitSha: '1234567',
          installedAt: '2026-11-16T00:00:00.000Z',
        },
        {
          source: 'mattpocock/skills',
          url: 'https://github.com/mattpocock/skills.git',
          kind: 'spine',
          selectedSkills: ['grill-me'],
          installedDirs: ['grill-me'],
          commitSha: '7654321',
          installedAt: '2026-11-16T00:00:00.000Z',
        },
      ],
      spinePrecedence: {
        discoverySpec: 'mattpocock/skills',
        taskBreakdown: 'obra/superpowers',
        implementation: 'obra/superpowers',
        codeReview: 'obra/superpowers',
      },
    },
  });

  saveNamedProfile({ name: 'grill-combo', config: cherryConfig, profilesPath });

  const sameMatch = matchSavedProfiles({ config: cherryConfig, profilesPath });
  assert.equal(sameMatch.matched, true);
  assert.equal(sameMatch.matchedProfile, 'grill-combo');

  const diffSelectedConfig = structuredClone(cherryConfig);
  diffSelectedConfig.skills.packs[1].selectedSkills = ['grill-me', 'tdd'];
  const diffMatch = matchSavedProfiles({ config: diffSelectedConfig, profilesPath });
  assert.equal(diffMatch.matched, false);

  const drafted = draftNamedProfile({
    name: 'grill-combo',
    inspection: {
      projectName: 'app-two',
      packageManager: 'pnpm',
      commands: {},
      hasFrontendUi: false,
      hasPlaywright: false,
    },
    profilesPath,
  });
  assert.deepEqual(drafted.config.skills.packs[1].selectedSkills, ['grill-me']);
});

test('profiles preserve claudeBridge, default legacy profiles to true, and distinguish true vs false', (t) => {
  const dir = createTempDir(t);
  const profilesPath = path.join(dir, 'profiles.json');
  const optedOutConfig = buildConfigFromPreset('lightweight', {
    project: { name: 'app-one', packageManager: 'npm' },
    claudeBridge: false,
  });

  const extracted = extractPortablePreferences(optedOutConfig);
  assert.equal(extracted.claudeBridge, false);

  saveNamedProfile({ name: 'native-agents', config: optedOutConfig, profilesPath });

  const sameMatch = matchSavedProfiles({ config: optedOutConfig, profilesPath });
  assert.equal(sameMatch.matched, true);
  assert.equal(sameMatch.matchedProfile, 'native-agents');

  const bridgedConfig = buildConfigFromPreset('lightweight', {
    project: { name: 'app-one', packageManager: 'npm' },
    claudeBridge: true,
  });
  const diffMatch = matchSavedProfiles({ config: bridgedConfig, profilesPath });
  assert.equal(diffMatch.matched, false);

  const drafted = draftNamedProfile({
    name: 'native-agents',
    inspection: {
      projectName: 'app-two',
      packageManager: 'npm',
      commands: {},
      hasFrontendUi: false,
      hasPlaywright: false,
    },
    profilesPath,
  });
  assert.equal(drafted.config.claudeBridge, false);

  const legacyProfile = {
    preferences: structuredClone(extracted),
  };
  delete legacyProfile.preferences.claudeBridge;
  const draftedLegacy = draftConfigFromProfile({
    profile: legacyProfile,
    inspection: {
      projectName: 'app-legacy',
      packageManager: 'npm',
      commands: {},
      hasFrontendUi: false,
      hasPlaywright: false,
    },
  });
  assert.equal(draftedLegacy.config.claudeBridge, true);

  assert.throws(
    () =>
      draftConfigFromProfile({
        profile: {
          preferences: {
            ...structuredClone(extracted),
            claudeBridge: 'no',
          },
        },
        inspection: {
          projectName: 'app-bad',
          packageManager: 'npm',
          commands: {},
          hasFrontendUi: false,
          hasPlaywright: false,
        },
      }),
    (err) => err instanceof ProfileError,
  );
});

test('TJ-2277: profiles preserve skills.thirdPartyNotices while stripping runtime pack.license and selfLicense', (t) => {
  const dir = createTempDir(t);
  const profilesPath = path.join(dir, 'profiles.json');
  const cfg = buildConfigFromPreset('lightweight', {
    project: { name: 'oss-one', packageManager: 'npm' },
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

  const extracted = extractPortablePreferences(cfg);
  assert.equal(extracted.skills.thirdPartyNotices, 'file');
  assert.equal(Object.prototype.hasOwnProperty.call(extracted.skills, 'selfLicense'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(extracted.skills.packs[0], 'license'), false);

  saveNamedProfile({ name: 'oss-notices', config: cfg, profilesPath });
  const matched = matchSavedProfiles({ config: cfg, profilesPath });
  assert.equal(matched.matched, true);

  const drafted = draftNamedProfile({
    name: 'oss-notices',
    inspection: {
      projectName: 'oss-two',
      packageManager: 'npm',
      commands: {},
      hasFrontendUi: false,
      hasPlaywright: false,
    },
    profilesPath,
  });
  assert.equal(drafted.config.skills.thirdPartyNotices, 'file');

  // Drafting a proprietary profile (thirdPartyNotices: none, includes CC-BY-SA pack) on an OSS repo adapts notices to file and drops incompatible packs
  const privateCfg = buildConfigFromPreset('lightweight', {
    skills: {
      thirdPartyNotices: 'none',
      packs: [
        {
          source: 'obra/superpowers',
          url: 'https://github.com/obra/superpowers.git',
          kind: 'spine',
          installedDirs: ['brainstorming'],
          commitSha: '22f0b46',
          installedAt: '2026-12-11T00:00:00.000Z',
        },
        {
          source: 'trailofbits/skills#appsec',
          url: 'https://github.com/trailofbits/skills.git',
          kind: 'verification',
          installedDirs: ['differential-review'],
          commitSha: '149d7b2',
          installedAt: '2026-12-11T00:00:00.000Z',
        },
      ],
      spinePrecedence: null,
    },
  });
  saveNamedProfile({ name: 'private-default', config: privateCfg, profilesPath });

  const draftedOnMit = draftNamedProfile({
    name: 'private-default',
    inspection: {
      projectName: 'mit-app',
      packageManager: 'npm',
      commands: {},
      hasFrontendUi: false,
      hasPlaywright: false,
      license: { spdx: 'MIT', source: 'LICENSE', isOpenSource: true },
    },
    profilesPath,
  });
  assert.equal(draftedOnMit.config.skills.thirdPartyNotices, 'file');
  assert.deepEqual(
    draftedOnMit.config.skills.packs.map((p) => p.source),
    ['obra/superpowers'],
  );
  assert.ok(
    draftedOnMit.adaptations.some(
      (a) => a.field === 'skills.thirdPartyNotices' && a.from === 'none' && a.to === 'file',
    ),
  );
  assert.ok(
    draftedOnMit.adaptations.some(
      (a) => a.field === 'skills.packs' && a.from === 'trailofbits/skills#appsec' && a.to === null,
    ),
  );
});

test('profiles preserve adversarial-zero-trust-pr and pr-green-then-test without matching adversarial-zero-trust', (t) => {
  const tmpDir = createTempDir(t);
  const profilesPath = path.join(tmpDir, 'profiles.json');

  const prGreenCfg = buildConfigFromPreset('adversarial-zero-trust-pr', {
    project: { name: 'pr-green-app', packageManager: 'npm', commands: {} },
    sdlc: { e2eTool: 'none' },
  });
  const baseZeroTrustCfg = buildConfigFromPreset('adversarial-zero-trust', {
    project: { name: 'base-app', packageManager: 'npm', commands: {} },
    sdlc: { e2eTool: 'none' },
  });

  const saved = saveNamedProfile({
    name: 'zero-trust-pr',
    config: prGreenCfg,
    profilesPath,
  });
  assert.equal(saved.profile.summary.preset, 'adversarial-zero-trust-pr');
  assert.equal(saved.profile.summary.prGate, 'pr-green-then-test');

  const listed = listSavedProfiles({ profilesPath });
  assert.equal(listed.profiles.length, 1);
  assert.equal(listed.profiles[0].summary.preset, 'adversarial-zero-trust-pr');
  assert.equal(listed.profiles[0].summary.prGate, 'pr-green-then-test');

  const drafted = draftNamedProfile({
    name: 'zero-trust-pr',
    inspection: {
      projectName: 'new-cli',
      packageManager: 'npm',
      commands: {},
      hasFrontendUi: false,
      hasPlaywright: false,
    },
    profilesPath,
  });
  assert.equal(drafted.config.sdlc.preset, 'adversarial-zero-trust-pr');
  assert.equal(drafted.config.sdlc.prGate, 'pr-green-then-test');
  assert.deepEqual(drafted.config.audit, {
    rubricVersion: '2026-12-29',
    lastAuditedAt: null,
    acknowledgedFindings: [],
  });

  const selfMatch = matchSavedProfiles({ config: prGreenCfg, profilesPath });
  assert.equal(selfMatch.matched, true);
  assert.equal(selfMatch.matchedProfile, 'zero-trust-pr');

  const baseMatch = matchSavedProfiles({ config: baseZeroTrustCfg, profilesPath });
  assert.equal(baseMatch.matched, false);
});

test('saveNamedProfile rejects managementMode audit configs and matchSavedProfiles skips them cleanly', (t) => {
  const tmpDir = createTempDir(t);
  const profilesPath = path.join(tmpDir, 'profiles.json');
  const auditCfg = buildAuditConfig({
    project: { name: 'audit-only-app', packageManager: 'npm', commands: {} },
  });

  assert.throws(
    () =>
      saveNamedProfile({
        name: 'audit-profile',
        config: auditCfg,
        profilesPath,
      }),
    (err) => err instanceof ProfileError && /managementMode|audit|full/i.test(err.message),
  );

  const matchRes = matchSavedProfiles({ config: auditCfg, profilesPath });
  assert.equal(matchRes.ok, true);
  assert.equal(matchRes.matched, false);
  assert.equal(matchRes.matchedProfile, null);
  assert.deepEqual(matchRes.matchedProfiles, []);
});

test('profiles.mjs and profiles.test.mjs contain zero em dashes and zero spaced hyphens', () => {
  for (const filePath of [PROFILES_MJS_PATH, SELF_PATH]) {
    const text = fs.readFileSync(filePath, 'utf8');
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${filePath}`);
    assert.equal(
      /\x20--?\x20/.test(text),
      false,
      `Found spaced hyphen in ${filePath}`,
    );
  }
});
