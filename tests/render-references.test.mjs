import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CURATED_SPINES,
} from '../skills/reporig/scripts/catalog.mjs';
import { buildConfigFromPreset } from '../skills/reporig/scripts/schema.mjs';
import { renderManagedBlock } from '../skills/reporig/scripts/render-agents-md.mjs';
import {
  MANAGED_REFERENCE_FILES,
  LEGACY_MANAGED_REFERENCE_FILES,
  renderReferenceFiles,
  syncReferences,
} from '../skills/reporig/scripts/render-references.mjs';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

const TEMPLATE_LINEAR_CLI_PATH = path.join(
  REPO_ROOT,
  'skills',
  'reporig',
  'scripts',
  'templates',
  'linear-cli.mjs',
);

function createTempRepo(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function assertCleanReferenceText(text, label) {
  const forbiddenPrefix = `lin_${'api_'}`;
  assert.equal(
    text.includes('\u2014'),
    false,
    `${label} must not contain em dashes`,
  );
  assert.equal(
    /\x20--?\x20/.test(text),
    false,
    `${label} must not contain spaced hyphen punctuation`,
  );
  assert.equal(
    text.includes(forbiddenPrefix),
    false,
    `${label} must not contain hardcoded Linear key prefixes`,
  );
}

function buildAllActiveConfig() {
  return buildConfigFromPreset('adversarial-zero-trust', {
    project: {
      name: 'orbital-console',
      description: 'Mission telemetry web application.',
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
    harnesses: [],
    sdlc: {
      e2eTool: 'playwright',
      issueCadence: 'all-work',
    },
    providers: {
      issues: {
        id: 'linear',
        projectHint: 'Orbital Console',
        includeCliFallback: true,
        customName: null,
        notes: null,
      },
    },
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: CURATED_SPINES['obra/superpowers'].url,
          kind: 'spine',
          installedDirs: ['brainstorming', 'test-driven-development'],
          commitSha: '1111111',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
        {
          source: 'mattpocock/skills',
          url: CURATED_SPINES['mattpocock/skills'].url,
          kind: 'spine',
          installedDirs: ['to-tickets', 'code-review'],
          commitSha: '2222222',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
        {
          source: 'acme/spec-oracle',
          url: 'https://github.com/acme/spec-oracle.git',
          kind: 'verification',
          installedDirs: ['spec-oracle'],
          commitSha: '3333333',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
      ],
      spinePrecedence: {
        discoverySpec: 'obra/superpowers',
        taskBreakdown: 'mattpocock/skills',
        implementation: 'obra/superpowers',
        codeReview: 'mattpocock/skills',
      },
    },
  });
}

test('exports exact MANAGED_REFERENCE_FILES constant', () => {
  assert.deepEqual(MANAGED_REFERENCE_FILES, [
    'spine-precedence.md',
    'playwright-e2e.md',
    'linear-cli-shim.md',
    'linear-cli.mjs',
  ]);
  assert.deepEqual(LEGACY_MANAGED_REFERENCE_FILES, [
    'testbotpro-workflow.md',
    'linear-antigravity-shim.md',
  ]);
});

test('writes all 4 reference files for full config with clean prose, zero key leaks, and exact spec guidance', (t) => {
  const repoDir = createTempRepo('reporig-refs-all-');
  t.after(() => {
    fs.rmSync(repoDir, { recursive: true, force: true });
  });

  const config = buildAllActiveConfig();
  const result = syncReferences(repoDir, config);

  assert.deepEqual(result.removed, []);
  assert.deepEqual(
    [...result.written].sort(),
    [...MANAGED_REFERENCE_FILES].sort(),
  );

  const refsDir = path.join(repoDir, '.agents', 'references');
  for (const fileName of MANAGED_REFERENCE_FILES) {
    const fullPath = path.join(refsDir, fileName);
    assert.equal(fs.existsSync(fullPath), true, `Expected ${fileName} on disk`);
    const content = fs.readFileSync(fullPath, 'utf8');
    assertCleanReferenceText(content, fileName);
  }

  // Verify linear-cli.mjs matches template verbatim and is executable on POSIX
  const copiedCli = fs.readFileSync(path.join(refsDir, 'linear-cli.mjs'), 'utf8');
  const templateCli = fs.readFileSync(TEMPLATE_LINEAR_CLI_PATH, 'utf8');
  assert.equal(copiedCli, templateCli);
  if (process.platform !== 'win32') {
    const mode = fs.statSync(path.join(refsDir, 'linear-cli.mjs')).mode;
    assert.notEqual(mode & 0o111, 0, 'Expected linear-cli.mjs to have +x bit');
  }

  // Verify linear-cli-shim.md instructions
  const shimMd = fs.readFileSync(
    path.join(refsDir, 'linear-cli-shim.md'),
    'utf8',
  );
  assert.match(shimMd, /ANTIGRAVITY_APP_DATA_DIR:-\$HOME\/\.gemini\/jetski/);
  assert.match(shimMd, /~\/\.bashrc/);
  assert.match(shimMd, /linear-token/);
  assert.match(shimMd, /LINEAR_CLI_API_KEY/);
  assert.match(shimMd, /LINEAR_CLI_API_KEY_FILE/);
  assert.match(shimMd, /LINEAR_CLI_API_URL/);
  assert.match(shimMd, /LINEAR_API_KEY/);
  assert.match(shimMd, /LINEAR_API_KEY_FILE/);
  assert.match(shimMd, /linear-key\.txt/);
  assert.match(shimMd, /\.linear-key/);
  assert.match(shimMd, /<project_resources>/);
  assert.match(shimMd, /~\/upload\//);
  assert.match(shimMd, /linear auth-key --from-file <path>/);
  assert.match(shimMd, /linear auth-key --stdin/);
  assert.match(shimMd, /`linear auth-key -`/);
  assert.match(shimMd, /own terminal/i);
  assert.match(shimMd, /<YOUR_LINEAR_API_KEY>/);
  assert.doesNotMatch(shimMd, /supply their personal API key/i);
  assert.match(shimMd, /private project file resource/i);
  assert.match(shimMd, /Never print key contents, copy key files into tracked repository paths, or commit them/);
  assert.match(shimMd, /save_skill/);
  assert.match(shimMd, /overwrite:\s*true/);
  assert.match(shimMd, /~\/\.gemini\/config\/skills\/linear\/SKILL\.md/);
  assert.match(shimMd, /auto-discovery rules/);
  assert.match(shimMd, /Todo.*In Progress.*In Review.*Done/);
  assert.match(shimMd, /linear me/);
  assert.match(shimMd, /linear projects/);
  assert.match(shimMd, /linear labels/);
  assert.match(shimMd, /--label/);
  assert.match(shimMd, /--add-label/);
  assert.match(
    shimMd,
    /Accepted `--assignee` values: `me`, `none`, email address, display name, or user UUID\./,
  );
  assert.match(shimMd, /Orbital Console/);

  assert.equal(
    fs.existsSync(path.join(refsDir, 'testbotpro-workflow.md')),
    false,
  );

  // Verify playwright-e2e.md instructions
  const pwMd = fs.readFileSync(
    path.join(refsDir, 'playwright-e2e.md'),
    'utf8',
  );
  assert.match(pwMd, /pnpm test:e2e/);
  assert.match(pwMd, /getByRole/);

  // Verify spine-precedence.md instructions per Spec Section 6.2
  const spineMd = fs.readFileSync(
    path.join(refsDir, 'spine-precedence.md'),
    'utf8',
  );
  assert.match(spineMd, /Discovery and Spec Authoring/);
  assert.match(spineMd, /Task and Ticket Breakdown/);
  assert.match(spineMd, /Implementation and Testing Loop/);
  assert.match(spineMd, /Code Review and Pre-Ship Audit/);
  assert.match(spineMd, /obra\/superpowers/);
  assert.match(spineMd, /mattpocock\/skills/);
});

test('prunes deactivated and legacy managed files while keeping active files and unmanaged custom files intact', (t) => {
  const repoDir = createTempRepo('reporig-refs-prune-');
  t.after(() => {
    fs.rmSync(repoDir, { recursive: true, force: true });
  });

  const initialConfig = buildAllActiveConfig();
  syncReferences(repoDir, initialConfig);

  const refsDir = path.join(repoDir, '.agents', 'references');
  const customNotePath = path.join(refsDir, 'custom-team-note.md');
  const customNoteContent = '# Team Custom Runbook\n\nKeep this file untouched.\n';
  fs.writeFileSync(customNotePath, customNoteContent, 'utf8');
  const legacyTbpPath = path.join(refsDir, 'testbotpro-workflow.md');
  fs.writeFileSync(legacyTbpPath, '# Legacy 0.1.0 TestBotPro Reference\n', 'utf8');
  const legacyLinearShimPath = path.join(refsDir, 'linear-antigravity-shim.md');
  fs.writeFileSync(
    legacyLinearShimPath,
    '# Legacy 0.1.0 Linear Antigravity Reference\n',
    'utf8',
  );

  const updatedConfig = {
    ...structuredClone(initialConfig),
    providers: {
      ...structuredClone(initialConfig.providers),
      issues: {
        id: 'github-issues',
        projectHint: null,
        includeCliFallback: false,
        customName: null,
        notes: null,
      },
    },
    skills: {
      packs: initialConfig.skills.packs.filter(
        (pack) => pack.source !== 'mattpocock/skills',
      ),
      spinePrecedence: null,
    },
  };

  const pruneResult = syncReferences(repoDir, updatedConfig);

  assert.deepEqual(
    [...pruneResult.written].sort(),
    ['playwright-e2e.md'],
  );
  assert.deepEqual(
    [...pruneResult.removed].sort(),
    [
      'linear-antigravity-shim.md',
      'linear-cli-shim.md',
      'linear-cli.mjs',
      'spine-precedence.md',
      'testbotpro-workflow.md',
    ],
  );

  assert.equal(fs.existsSync(legacyTbpPath), false);
  assert.equal(fs.existsSync(legacyLinearShimPath), false);
  assert.equal(fs.existsSync(path.join(refsDir, 'playwright-e2e.md')), true);
  assert.equal(
    fs.existsSync(path.join(refsDir, 'linear-cli-shim.md')),
    false,
  );
  assert.equal(fs.existsSync(path.join(refsDir, 'linear-cli.mjs')), false);
  assert.equal(fs.existsSync(path.join(refsDir, 'spine-precedence.md')), false);

  assert.equal(fs.existsSync(customNotePath), true);
  assert.equal(fs.readFileSync(customNotePath, 'utf8'), customNoteContent);
});

test('does not create .agents/references when zero files are active and removes directory when emptied after pruning', (t) => {
  const repoDir = createTempRepo('reporig-refs-empty-');
  t.after(() => {
    fs.rmSync(repoDir, { recursive: true, force: true });
  });

  const minimalConfig = buildConfigFromPreset('lightweight', {
    harnesses: ['claude-code'],
  });

  const freshSync = syncReferences(repoDir, minimalConfig);
  assert.deepEqual(freshSync, { written: [], removed: [] });
  assert.equal(
    fs.existsSync(path.join(repoDir, '.agents', 'references')),
    false,
  );

  // Activate all 4, then deactivate all 4 with no unmanaged files
  syncReferences(repoDir, buildAllActiveConfig());
  assert.equal(
    fs.existsSync(path.join(repoDir, '.agents', 'references')),
    true,
  );

  const emptiedSync = syncReferences(repoDir, minimalConfig);
  assert.deepEqual(emptiedSync.written, []);
  assert.deepEqual(
    [...emptiedSync.removed].sort(),
    [...MANAGED_REFERENCE_FILES].sort(),
  );
  assert.equal(
    fs.existsSync(path.join(repoDir, '.agents', 'references')),
    false,
  );
  // Parent .agents directory remains intact
  assert.equal(fs.existsSync(path.join(repoDir, '.agents')), true);
});

test('maintains 100% parity between AGENTS.md reference links and syncReferences written files across configurations', (t) => {
  const configs = [
    buildAllActiveConfig(),
    buildConfigFromPreset('lightweight', { harnesses: ['claude-code'] }),
    buildConfigFromPreset('spec-driven', {
      harnesses: ['claude-code'],
      providers: {
        issues: { id: 'linear', projectHint: null, customName: null, notes: null },
      },
    }),
    buildConfigFromPreset('spec-driven', {
      harnesses: ['antigravity'],
      project: {
        commands: {
          testE2e: 'npx playwright test',
        },
      },
      sdlc: {
        e2eTool: 'none',
      },
    }),
  ];

  for (const config of configs) {
    const repoDir = createTempRepo('reporig-refs-parity-');
    t.after(() => {
      fs.rmSync(repoDir, { recursive: true, force: true });
    });

    const { markdown } = renderManagedBlock(config);
    const { written } = syncReferences(repoDir, config);

    const linkedRefFiles = [
      ...markdown.matchAll(/\.agents\/references\/([a-z0-9.-]+\.(?:md|mjs))/g),
    ].map((m) => m[1]);
    const uniqueLinkedRefs = [...new Set(linkedRefFiles)].sort();
    const writtenRefs = [...written].sort();

    assert.deepEqual(writtenRefs, uniqueLinkedRefs);
  }

  assert.throws(
    () => syncReferences('/tmp/unused', { schemaVersion: 999 }),
    /Invalid reporig config/,
  );
});

test('renders custom write-in spine precedence, null projectHint, and fallback Playwright command cleanly', (t) => {
  const repoDir = createTempRepo('reporig-refs-fallbacks-');
  t.after(() => {
    fs.rmSync(repoDir, { recursive: true, force: true });
  });

  const config = buildConfigFromPreset('spec-driven', {
    harnesses: ['antigravity'],
    sdlc: {
      e2eTool: 'playwright',
    },
    providers: {
      issues: {
        id: 'linear',
        projectHint: null,
        customName: null,
        notes: null,
      },
    },
    skills: {
      packs: [
        {
          source: 'acme/spine-one',
          url: 'https://github.com/acme/spine-one.git',
          kind: 'spine',
          installedDirs: ['define'],
          commitSha: 'aaaaaaa',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
        {
          source: 'acme/spine-two',
          url: 'https://github.com/acme/spine-two.git',
          kind: 'spine',
          installedDirs: ['audit'],
          commitSha: 'bbbbbbb',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
      ],
      spinePrecedence: {
        discoverySpec: 'acme/spine-one',
        taskBreakdown: 'acme/spine-one',
        implementation: 'acme/spine-two',
        codeReview: 'acme/spine-two',
      },
    },
  });

  const { written, removed } = syncReferences(repoDir, config);
  assert.deepEqual(removed, []);
  assert.deepEqual(written, [
    'linear-cli-shim.md',
    'linear-cli.mjs',
    'playwright-e2e.md',
    'spine-precedence.md',
  ]);

  const refsDir = path.join(repoDir, '.agents', 'references');
  for (const name of written) {
    const content = fs.readFileSync(path.join(refsDir, name), 'utf8');
    assertCleanReferenceText(content, `fallback ${name}`);
  }

  const spineMd = fs.readFileSync(
    path.join(refsDir, 'spine-precedence.md'),
    'utf8',
  );
  assert.match(spineMd, /`acme\/spine-one`/);
  assert.match(spineMd, /`acme\/spine-two`/);

  const pwMd = fs.readFileSync(path.join(refsDir, 'playwright-e2e.md'), 'utf8');
  assert.match(pwMd, /`npx playwright test`/);
});

test('filters spine-precedence.md primary stage skills by winningPack.selectedSkills when set', () => {
  const config = buildConfigFromPreset('spec-driven', {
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
        {
          source: 'mattpocock/skills',
          url: CURATED_SPINES['mattpocock/skills'].url,
          kind: 'spine',
          selectedSkills: ['grill-me'],
          installedDirs: [],
          commitSha: null,
          installedAt: null,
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

  const refs = renderReferenceFiles(config);
  const spineMd = refs.get('spine-precedence.md');
  assert.ok(spineMd);
  assert.match(
    spineMd,
    /\| Discovery and Spec Authoring \| `mattpocock\/skills` \| `grill-me` \|/,
  );
  assert.equal(spineMd.includes('grill-with-docs'), false);
  assert.equal(spineMd.includes('to-spec'), false);
});

test('render-references.mjs and render-references.test.mjs contain zero em dashes and zero spaced hyphens', () => {
  const forbiddenPrefix = `lin_${'api_'}`;
  const files = [
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'render-references.mjs'),
    path.join(REPO_ROOT, 'tests', 'render-references.test.mjs'),
  ];

  for (const filePath of files) {
    const text = fs.readFileSync(filePath, 'utf8');
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${filePath}`);
    assert.equal(
      /\x20--?\x20/.test(text),
      false,
      `Found spaced hyphen in ${filePath}`,
    );
    assert.equal(
      text.includes(forbiddenPrefix),
      false,
      `Found forbidden token prefix in ${filePath}`,
    );
  }
});
