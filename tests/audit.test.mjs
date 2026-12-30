import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildAuditConfig,
  buildConfigFromPreset,
} from '../skills/reporig/scripts/schema.mjs';
import { applyAgentsMd } from '../skills/reporig/scripts/render-agents-md.mjs';
import { syncReferences } from '../skills/reporig/scripts/render-references.mjs';
import {
  DEFAULT_AUDIT_RUBRIC_PATH,
  auditRepo,
  discoverScaffoldContextPointers,
  getRubricChangedRuleIds,
  loadAuditRubricMeta,
  parseAuditRubricMarkdown,
  validateAgentsMdPointers,
} from '../skills/reporig/scripts/audit.mjs';

const SELF_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF_PATH), '..');
const CLI_PATH = path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'cli.mjs');

function withTempDir(prefix, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function writeFiles(rootDir, files) {
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(rootDir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
  }
}

test('reports healthy status and zero broken pointers on freshly scaffolded repo with lazy specs/skills dirs', () => {
  withTempDir('reporig-audit-healthy-', (dir) => {
    const config = buildConfigFromPreset('adversarial-zero-trust', {
      project: {
        name: 'clean-api',
        description: 'Telemetry ingest service.',
        packageManager: 'pnpm',
        commands: {
          install: 'pnpm install',
          lint: 'pnpm lint',
          typecheck: 'pnpm typecheck',
          testUnit: 'pnpm test',
        },
      },
      providers: {
        specs: {
          id: 'in-repo',
          specsDir: 'docs/superpowers/specs',
          plansDir: 'docs/superpowers/plans',
          customName: null,
          notes: null,
        },
      },
    });
    const scaffolded = applyAgentsMd({
      existingContent: null,
      config,
      contextPointers: [
        { label: 'Solutions log', path: 'docs/solutions/' },
      ],
    });

    writeFiles(dir, {
      '.agents/reporig.json': JSON.stringify(config, null, 2),
      'AGENTS.md': scaffolded.content,
      'CLAUDE.md': '@AGENTS.md\n',
    });
    syncReferences(dir, config);

    const report = auditRepo(dir);
    assert.equal(report.ok, true);
    assert.equal(report.status, 'healthy');
    assert.equal(report.needsProgressiveDisclosureMigration, false);
    assert.deepEqual(report.tier1.pointers.brokenPointers, []);
    assert.deepEqual(report.tier1.pointers.unindexedDocs, []);
    assert.deepEqual(report.findings, []);
    assert.equal(report.tier1.agentsMd.hasContextMap, true);
  });
});

test('handles missing AGENTS.md and malformed reporig fences accurately', () => {
  withTempDir('reporig-audit-missing-', (dir) => {
    const emptyReport = auditRepo(dir);
    assert.equal(emptyReport.status, 'needs-migration');
    assert.equal(emptyReport.needsProgressiveDisclosureMigration, false);
    assert.ok(emptyReport.findings.some((f) => f.id === 'missing-agents-md'));

    writeFiles(dir, {
      'CLAUDE.md': '# Standalone Claude instructions\n\nAlways run tests.\n',
    });
    const fragmentedMissingReport = auditRepo(dir);
    assert.equal(fragmentedMissingReport.status, 'needs-migration');
    assert.equal(
      fragmentedMissingReport.needsProgressiveDisclosureMigration,
      true,
    );
    const fragmentedFinding = fragmentedMissingReport.findings.find(
      (f) => f.id === 'fragmented-always-on-files',
    );
    assert.ok(fragmentedFinding);
    assert.match(fragmentedFinding.recommendation, /claudeBridge:\s*false/);

    writeFiles(dir, {
      'AGENTS.md': '# Broken Fence\n<!-- reporig:start -->\nNo end marker\n',
    });
    const malformedReport = auditRepo(dir);
    assert.equal(malformedReport.status, 'needs-migration');
    assert.equal(malformedReport.needsProgressiveDisclosureMigration, true);
    assert.ok(
      malformedReport.findings.some((f) => f.id === 'malformed-reporig-fence'),
    );
  });
});

test('detects tier-1 ceiling bloat, monolithic wiki sections, ASCII trees, broken pointers, fragmented files, and unindexed docs', () => {
  withTempDir('reporig-audit-bloated-', (dir) => {
    const runbookLines = Array.from(
      { length: 40 },
      (_, idx) => `Step ${idx + 1}: Execute migration verification query.`,
    ).join('\n');

    const bloatedAgentsMd = [
      '# AGENTS.md',
      '',
      '## This project',
      '',
      'Monolithic company wiki anti-pattern fixture.',
      'See `.agents/references/missing-guide.md` and [Missing API](docs/missing-api.md#auth).',
      '',
      '## Database Migration Runbook',
      '',
      runbookLines,
      '',
      '## Directory Tree',
      '',
      '├── src/',
      '│   └── index.ts',
      '└── package.json',
      '',
      ...Array.from({ length: 95 }, (_, idx) => `Extra rule line ${idx + 1}.`),
      '',
    ].join('\n');

    writeFiles(dir, {
      'AGENTS.md': bloatedAgentsMd,
      'CLAUDE.md': '# Separate Claude Guide\n\nDuplicate instructions.\n',
      '.cursorrules': 'Always prefer functional components.\n',
      '.github/copilot-instructions.md': 'Use TypeScript strict mode.\n',
      '.cursor/rules/global.mdc':
        '---\ndescription: Global rule\nalwaysApply: true\n---\nGlobal prose.\n',
      '.cursor/rules/ui.mdc':
        '---\ndescription: Scoped UI rule\nglobs: ["src/**/*.tsx"]\n---\nScoped UI prose.\n',
      'docs/architecture.md': '# Architecture\n\nModular boundaries.\n',
      '.agents/references/custom-ops.md': '# Ops\n\nDeploy checklist.\n',
    });

    const report = auditRepo(dir);
    assert.equal(report.status, 'needs-migration');
    assert.equal(report.needsProgressiveDisclosureMigration, true);
    assert.ok(report.tier1.alwaysOnTotalLines > 130);
    assert.deepEqual(report.tier2.scopedRuleFiles, ['.cursor/rules/ui.mdc']);
    assert.equal(report.tier1.otherAlwaysOnFiles.length, 4);

    const findingIds = new Set(report.findings.map((f) => f.id));
    assert.ok(findingIds.has('tier1-over-ceiling'));
    assert.ok(findingIds.has('monolithic-wiki-sections'));
    assert.ok(findingIds.has('broken-context-pointers'));
    assert.ok(findingIds.has('fragmented-always-on-files'));
    assert.equal(findingIds.has('agents-md-unfenced'), false);
    assert.equal(report.tier1.agentsMd.hasReporigFence, false);
    assert.ok(findingIds.has('missing-context-map'));

    const wikiFinding = report.findings.find(
      (f) => f.id === 'monolithic-wiki-sections',
    );
    assert.match(wikiFinding.detail, /Database Migration Runbook/);
    assert.match(wikiFinding.detail, /Directory Tree/);

    const brokenPaths = report.tier1.pointers.brokenPointers.map((p) => p.path);
    assert.ok(brokenPaths.includes('.agents/references/missing-guide.md'));
    assert.ok(brokenPaths.includes('docs/missing-api.md'));

    assert.ok(
      report.tier1.pointers.unindexedDocs.includes('docs/architecture.md'),
    );
    assert.ok(
      report.tier1.pointers.unindexedDocs.includes(
        '.agents/references/custom-ops.md',
      ),
    );
  });
});

test('ignores fenced code blocks, commands, globs, and placeholders during pointer extraction and covers dated spec/solution dirs', () => {
  withTempDir('reporig-audit-pointers-', (dir) => {
    const config = buildConfigFromPreset('spec-driven', {
      sdlc: {
        autonomy: {
          protectedPaths: ['src/generated/**'],
        },
      },
    });
    const base = applyAgentsMd({
      existingContent: null,
      config,
      contextPointers: [
        { label: 'Architecture', path: 'docs/architecture.md' },
        { label: 'Compound learnings', path: 'docs/solutions/' },
      ],
    });
    const extraCodeBlock = [
      '',
      '```bash',
      'node scripts/nonexistent-example.mjs --config fake/path.json',
      '```',
      'Bootstrap `<APP_DATA_DIR>/bin/linear` or `.agents/references/<topic>.md` or `.agents/references/*.md`.',
      '',
    ].join('\n');

    const withCodeFence = base.content.replace(
      '## Repo boundaries',
      `${extraCodeBlock}\n## Repo boundaries`,
    );

    writeFiles(dir, {
      '.agents/reporig.json': JSON.stringify(config, null, 2),
      'AGENTS.md': withCodeFence,
      'CLAUDE.md': '@AGENTS.md\n',
      'docs/architecture.md': '# Architecture\n',
      'docs/specs/2026-11-17-feature-design.md': '# Spec\n',
      'docs/plans/2026-11-17-feature-plan.md': '# Plan\n',
      'docs/solutions/2026-11-17-fix.md': '# Solution\n',
    });

    const report = auditRepo(dir);
    assert.deepEqual(report.tier1.pointers.brokenPointers, []);
    assert.deepEqual(report.tier1.pointers.unindexedDocs, []);
    assert.equal(report.status, 'healthy');
  });
});

test('detects skill-metadata-bloat, unfilteredMultiSkillPacks, oversized SKILL.md bodies, separate Claude skills, and bloated nested AGENTS.md', () => {
  withTempDir('reporig-audit-tier2-', (dir) => {
    const installedGoDirs = Array.from(
      { length: 22 },
      (_, idx) => `golang-skill-${idx + 1}`,
    );
    const installedUiDirs = Array.from(
      { length: 20 },
      (_, idx) => `ui-skill-${idx + 1}`,
    );
    const config = buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'samber/cc-skills-golang',
            url: 'https://github.com/samber/cc-skills-golang.git',
            kind: 'craft',
            installedDirs: installedGoDirs,
            commitSha: '1111111',
            installedAt: '2026-11-17T00:00:00.000Z',
          },
          {
            source: 'emilkowalski/skills',
            url: 'https://github.com/emilkowalski/skills.git',
            kind: 'craft',
            selectedSkills: installedUiDirs,
            installedDirs: installedUiDirs,
            commitSha: '2222222',
            installedAt: '2026-11-17T00:00:00.000Z',
          },
        ],
        spinePrecedence: null,
      },
    });
    const scaffolded = applyAgentsMd({
      existingContent: null,
      config,
      contextPointers: [
        { label: 'API package rules', path: 'packages/api/AGENTS.md' },
      ],
    });

    const files = {
      '.agents/reporig.json': JSON.stringify(config, null, 2),
      'AGENTS.md': scaffolded.content,
      'CLAUDE.md': '@AGENTS.md\n',
      'packages/api/AGENTS.md': Array.from(
        { length: 120 },
        (_, idx) => `Package rule ${idx + 1}`,
      ).join('\n'),
      '.claude/skills/legacy-isolated/SKILL.md':
        '---\nname: legacy-isolated\ndescription: Use when legacy isolated.\n---\nBody\n',
    };

    for (const name of [...installedGoDirs, ...installedUiDirs]) {
      files[`.agents/skills/${name}/SKILL.md`] =
        `---\nname: ${name}\ndescription: Use when working on ${name} patterns and verification.\n---\n# ${name}\n`;
    }
    files['.agents/skills/oversized-pack/SKILL.md'] = [
      '---',
      'name: oversized-pack',
      'description: Use when testing oversized skill detection.',
      '---',
      ...Array.from({ length: 520 }, (_, idx) => `Instruction line ${idx + 1}`),
    ].join('\n');

    writeFiles(dir, files);

    const report = auditRepo(dir);
    assert.equal(report.status, 'needs-recommendations');
    assert.equal(report.needsProgressiveDisclosureMigration, false);
    assert.ok(report.tier2.skills.installedCount >= 43);
    assert.ok(
      report.tier1.combinedAlwaysOnTokens > report.tier1.estimatedAlwaysOnTokens,
    );
    assert.deepEqual(report.tier2.skills.unfilteredMultiSkillPacks, [
      'samber/cc-skills-golang',
    ]);
    assert.deepEqual(report.tier2.skills.oversizedSkills, [
      { name: 'oversized-pack', path: '.agents/skills/oversized-pack/SKILL.md', lineCount: 524 },
    ]);
    assert.deepEqual(report.tier2.skills.separateClaudeSkills, [
      'legacy-isolated',
    ]);

    const findingIds = new Set(report.findings.map((f) => f.id));
    assert.ok(findingIds.has('skill-metadata-bloat'));
    assert.ok(findingIds.has('oversized-skill-bodies'));
    assert.ok(findingIds.has('separate-claude-skills'));
    assert.ok(findingIds.has('nested-agents-md-bloated'));
  });
});

test('exports validateAgentsMdPointers and discoverScaffoldContextPointers for dry-run and greenfield scaffolding', () => {
  withTempDir('reporig-audit-helpers-', (dir) => {
    writeFiles(dir, {
      'docs/architecture.md': '# Architecture Guide\n',
      '.agents/references/db-runbook.md': '# DB Runbook\n',
      'packages/web/AGENTS.md': '# Web Rules\n',
      'legacy-doc.md': '# Legacy\n',
    });

    const discovered = discoverScaffoldContextPointers(dir, {
      stagedCustomReferences: ['api-conventions.md'],
      stagedScopedAgents: ['packages/worker/AGENTS.md'],
    });
    const paths = discovered.map((entry) => entry.path);
    assert.ok(paths.includes('docs/architecture.md'));
    assert.ok(paths.includes('.agents/references/db-runbook.md'));
    assert.ok(paths.includes('.agents/references/api-conventions.md'));
    assert.ok(paths.includes('packages/web/AGENTS.md'));
    assert.ok(paths.includes('packages/worker/AGENTS.md'));

    const md = [
      '# AGENTS.md',
      '',
      '## Context map',
      '- **Staged ref:** `.agents/references/staged-new.md`',
      '- **Removed legacy:** `legacy-doc.md`',
    ].join('\n');

    const pointerCheck = validateAgentsMdPointers(md, dir, {
      additionalValidPaths: ['.agents/references/staged-new.md'],
      removedPaths: ['legacy-doc.md'],
    });
    assert.deepEqual(pointerCheck.brokenPointers, [
      { path: 'legacy-doc.md', line: 5 },
    ]);
  });
});

test('regression: scaffolded unindexed refs, local-markdown lazy docs/issues, fenced ASCII trees, blank-glob Cursor rules, and inline-code Markdown links', () => {
  withTempDir('reporig-audit-regressions-', (dir) => {
    const config = buildConfigFromPreset('spec-driven', {
      providers: {
        issues: {
          id: 'local-markdown',
          projectKey: null,
          teamKey: null,
          includeCliFallback: false,
          customName: null,
          notes: null,
        },
      },
    });
    const scaffolded = applyAgentsMd({
      existingContent: null,
      config,
    });
    const withInlineCodeLink = scaffolded.content.replace(
      '## Repo boundaries',
      'Write pointers using `[Guide](docs/example-only.md)` syntax.\n\n## Repo boundaries',
    );

    writeFiles(dir, {
      '.agents/reporig.json': JSON.stringify(config, null, 2),
      'AGENTS.md': withInlineCodeLink,
      'CLAUDE.md': '@AGENTS.md\n',
    });
    syncReferences(dir, config);

    // 1. Fresh local-markdown repo without docs/issues/ and with inline-code link syntax is healthy
    const cleanLocalMdReport = auditRepo(dir);
    assert.deepEqual(cleanLocalMdReport.tier1.pointers.brokenPointers, []);
    assert.equal(cleanLocalMdReport.status, 'healthy');

    // 2. Adding an unlinked .agents/references/*.md file on a scaffolded AGENTS.md surfaces unindexedDocs
    writeFiles(dir, {
      '.agents/references/unindexed-runbook.md': '# Unindexed Runbook\n\nSteps.\n',
    });
    const unindexedReport = auditRepo(dir);
    assert.deepEqual(unindexedReport.tier1.pointers.unindexedDocs, [
      '.agents/references/unindexed-runbook.md',
    ]);
    assert.ok(
      unindexedReport.findings.some((f) => f.id === 'missing-context-map'),
    );

    // 3. Fenced ASCII tree (<= 12 lines) and blank-glob vs multiline-glob Cursor rules
    const fencedTreeSection = [
      '## Module Tree',
      '',
      '```text',
      'reporig/',
      '├── skills/',
      '└── tests/',
      '```',
      '',
      '## Repo boundaries',
    ].join('\n');
    writeFiles(dir, {
      'AGENTS.md': withInlineCodeLink.replace('## Repo boundaries', fencedTreeSection),
      '.cursor/rules/blank-glob.mdc': [
        '---',
        'description: Unscoped rule with empty globs key',
        'globs:',
        'alwaysApply: false',
        '---',
        'Global Cursor instruction.',
      ].join('\n'),
      '.cursor/rules/multiline-glob.mdc': [
        '---',
        'description: Scoped rule with YAML list globs',
        'globs:',
        `${'  '}-${' "src/**/*.tsx"'}`,
        'alwaysApply: false',
        '---',
        'Scoped Cursor instruction.',
      ].join('\n'),
    });

    const treeAndCursorReport = auditRepo(dir);
    const treeSection = treeAndCursorReport.tier1.agentsMd.sections.find(
      (sec) => sec.heading === '## Module Tree',
    );
    assert.ok(treeSection, 'Expected ## Module Tree section');
    assert.equal(treeSection.hasAsciiTree, true);
    assert.equal(treeSection.exceedsSectionLimit, true);
    assert.ok(
      treeAndCursorReport.findings.some(
        (f) => f.id === 'monolithic-wiki-sections',
      ),
    );
    assert.deepEqual(treeAndCursorReport.tier2.scopedRuleFiles, [
      '.cursor/rules/multiline-glob.mdc',
    ]);
    assert.deepEqual(
      treeAndCursorReport.tier1.otherAlwaysOnFiles.map((f) => f.path),
      ['.cursor/rules/blank-glob.mdc'],
    );
  });
});

test('ignores oversized SKILL.md bodies for upstream vendored pack skills while still flagging custom skills', () => {
  withTempDir('reporig-audit-vendored-oversized-', (dir) => {
    const config = buildConfigFromPreset('lightweight', {
      skills: {
        packs: [
          {
            source: 'blader/humanizer',
            url: 'https://github.com/blader/humanizer.git',
            kind: 'craft',
            installedDirs: ['humanizer'],
            commitSha: 'a32f244',
            installedAt: '2026-11-19T00:00:00.000Z',
          },
        ],
        spinePrecedence: null,
      },
    });
    const scaffolded = applyAgentsMd({
      existingContent: null,
      config,
    });
    const longBody = [
      '---',
      'name: humanizer',
      'description: Strip AI phrasing from prose.',
      '---',
      ...Array.from({ length: 505 }, (_, idx) => `Rule line ${idx + 1}`),
    ].join('\n');

    writeFiles(dir, {
      '.agents/reporig.json': JSON.stringify(config, null, 2),
      'AGENTS.md': scaffolded.content,
      'CLAUDE.md': '@AGENTS.md\n',
      '.agents/skills/humanizer/SKILL.md': longBody,
    });

    const vendoredOnlyReport = auditRepo(dir);
    assert.equal(vendoredOnlyReport.status, 'healthy');
    assert.deepEqual(vendoredOnlyReport.tier2.skills.oversizedSkills, []);
    assert.deepEqual(vendoredOnlyReport.findings, []);

    writeFiles(dir, {
      '.agents/skills/custom-local-skill/SKILL.md': longBody.replace(
        'name: humanizer',
        'name: custom-local-skill',
      ),
    });

    const withCustomReport = auditRepo(dir);
    assert.equal(withCustomReport.status, 'needs-recommendations');
    assert.deepEqual(withCustomReport.tier2.skills.oversizedSkills, [
      {
        name: 'custom-local-skill',
        path: '.agents/skills/custom-local-skill/SKILL.md',
        lineCount: 509,
      },
    ]);
    assert.ok(
      withCustomReport.findings.some((f) => f.id === 'oversized-skill-bodies'),
    );
  });
});

test('TJ-2277: auditRepo reports license compatibility status and missing third-party notices in read-only scorecard', () => {
  withTempDir('reporig-audit-license-', (dir) => {
    const config = buildConfigFromPreset('lightweight', {
      skills: {
        thirdPartyNotices: 'none',
        packs: [
          {
            source: 'trailofbits/skills#appsec',
            url: 'https://github.com/trailofbits/skills.git',
            kind: 'verification',
            installedDirs: ['differential-review'],
            commitSha: '149d7b2',
            installedAt: '2026-12-01T00:00:00.000Z',
          },
          {
            source: 'vercel-labs/agent-skills#writing-guidelines',
            url: 'https://github.com/vercel-labs/agent-skills.git',
            kind: 'craft',
            installedDirs: ['writing-guidelines'],
            commitSha: '5a37a63',
            installedAt: '2026-12-01T00:00:00.000Z',
          },
          {
            source: 'acme/mystery',
            url: 'https://github.com/acme/mystery.git',
            kind: 'custom',
            installedDirs: ['mystery'],
            commitSha: 'abcdef1',
            installedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        spinePrecedence: null,
      },
    });
    const scaffolded = applyAgentsMd({ existingContent: null, config });
    writeFiles(dir, {
      LICENSE: 'Apache License\nVersion 2.0, January 2004\nhttp://www.apache.org/licenses/\n',
      '.agents/reporig.json': JSON.stringify(config, null, 2),
      'AGENTS.md': scaffolded.content,
      'CLAUDE.md': '@AGENTS.md\n',
    });

    const report = auditRepo(dir);
    assert.equal(report.status, 'needs-recommendations');
    assert.equal(report.needsProgressiveDisclosureMigration, false);
    assert.equal(report.licensing.hostLicense.spdx, 'Apache-2.0');
    assert.equal(report.licensing.hostLicense.isOpenSource, true);
    assert.equal(report.licensing.thirdPartyNoticesMode, 'none');
    assert.equal(report.licensing.noticesPresent, false);

    const findingIds = report.findings.map((f) => f.id);
    assert.ok(findingIds.includes('incompatible-pack-license'));
    assert.ok(findingIds.includes('readme-only-pack-license'));
    assert.ok(findingIds.includes('missing-pack-license'));
    assert.ok(findingIds.includes('missing-third-party-notices'));
  });

  withTempDir('reporig-audit-gpl2-self-conflict-', (dir) => {
    const config = buildConfigFromPreset('lightweight', {
      skills: {
        thirdPartyNotices: 'file',
        packs: [],
        spinePrecedence: null,
      },
    });
    const scaffolded = applyAgentsMd({ existingContent: null, config });
    writeFiles(dir, {
      LICENSE:
        'GNU GENERAL PUBLIC LICENSE\nVersion 2, June 1991\n\nCopyright (C) 1989, 1991 Free Software Foundation, Inc.\n',
      '.agents/reporig.json': JSON.stringify(config, null, 2),
      '.agents/skills/reporig/SKILL.md':
        '---\nname: reporig\ndescription: Rig repos.\nmetadata:\n  internal: true\n---\n# reporig\n',
      'AGENTS.md': scaffolded.content,
      'CLAUDE.md': '@AGENTS.md\n',
    });

    const report = auditRepo(dir);
    assert.equal(report.licensing.hostLicense.spdx, 'GPL-2.0-only');
    const selfEntry = report.licensing.packs.find(
      (p) => p.source === 'timothyjordan/reporig',
    );
    assert.ok(selfEntry, 'Expected timothyjordan/reporig in licensing.packs');
    assert.equal(selfEntry.compatibility, 'incompatible');
    assert.equal(selfEntry.code, 'copyleft-version-conflict');
    const incompatibleFinding = report.findings.find(
      (f) => f.id === 'incompatible-pack-license',
    );
    assert.ok(incompatibleFinding, 'Expected incompatible-pack-license finding');
    assert.match(incompatibleFinding.detail, /timothyjordan\/reporig/);
    assert.match(incompatibleFinding.recommendation, /Apache-2\.0/);
    assert.match(incompatibleFinding.recommendation, /GPL-2\.0-or-later/);
    assert.equal(
      incompatibleFinding.recommendation.includes('Remove incompatible'),
      false,
    );
    assert.equal(
      incompatibleFinding.recommendation.includes('--skip-skills'),
      false,
    );

    const dryRunOut = execFileSync(
      process.execPath,
      [
        CLI_PATH,
        'apply',
        '--cwd',
        dir,
        '--config',
        path.join(dir, '.agents', 'reporig.json'),
        '--dry-run',
      ],
      { encoding: 'utf8', timeout: 15000 },
    );
    const dryRunParsed = JSON.parse(dryRunOut);
    assert.equal(dryRunParsed.ok, true);
    assert.ok(
      dryRunParsed.licenseWarnings.some((w) => w.includes('timothyjordan/reporig')),
      'Expected apply --dry-run licenseWarnings to flag timothyjordan/reporig on GPL-2.0-only host',
    );
  });
});

test('cli.mjs audit succeeds on reporig repository itself with clean licensing status and obeys prose style rules', () => {
  const stdout = execFileSync(
    process.execPath,
    [CLI_PATH, 'audit', '--cwd', REPO_ROOT],
    { encoding: 'utf8', timeout: 15000 },
  );
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.needsProgressiveDisclosureMigration, false);
  assert.equal(parsed.licensing.hostLicense.spdx, 'Apache-2.0');
  assert.equal(parsed.licensing.hostLicense.isOpenSource, true);
  assert.equal(parsed.licensing.thirdPartyNoticesMode, 'file');
  assert.equal(parsed.licensing.noticesPresent, true);
  assert.equal(parsed.licensing.noticesDrifted, false);
  assert.deepEqual(parsed.licensing.noticesDriftReasons, []);

  const nonLowFindings = parsed.findings.filter((f) => f.severity !== 'low');
  assert.deepEqual(
    nonLowFindings,
    [],
    `Expected zero high or medium findings on reporig repo, got: ${JSON.stringify(nonLowFindings)}`,
  );
  assert.deepEqual(
    parsed.findings.map((f) => f.id),
    ['readme-only-pack-license'],
    `Expected only the low README-only license advisory on reporig repo, got: ${JSON.stringify(parsed.findings)}`,
  );
  assert.match(parsed.findings[0].detail, /vercel-labs\/agent-skills#writing-guidelines/);

  for (const checkFile of [
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'audit.mjs'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'rubric.mjs'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'references', 'audit-rubric.md'),
    SELF_PATH,
  ]) {
    const text = fs.readFileSync(checkFile, 'utf8');
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${checkFile}`);
    assert.equal(
      /\x20--?\x20/.test(text),
      false,
      `Found spaced hyphen in ${checkFile}`,
    );
  }
});

test('loads bundled audit-rubric.md metadata, diffs changed rule IDs, and fails gracefully on missing or malformed rubrics', () => {
  assert.equal(
    DEFAULT_AUDIT_RUBRIC_PATH,
    path.join(REPO_ROOT, 'skills', 'reporig', 'references', 'audit-rubric.md'),
  );

  const meta = loadAuditRubricMeta();
  assert.equal(meta.ok, true);
  assert.equal(meta.error, null);
  assert.equal(meta.version, '2026-12-29');
  assert.equal(meta.lastReviewed, '2026-12-29');
  assert.deepEqual(meta.harnesses, [
    'antigravity',
    'claude-code',
    'codex',
    'cursor',
    'gemini-cli',
    'github-copilot',
  ]);

  const expectedCoreIds = [
    'harness-universal-agents-md',
    'harness-claude-bridge',
    'harness-legacy-cursor-copilot',
    'harness-unified-skills-dir',
    'harness-context-limits',
    'structure-tier1-budget',
    'structure-monolithic-sections',
    'structure-context-map-pointers',
    'structure-tier2-limits',
    'core-stale-commands',
    'core-contradictions-and-duplication',
    'core-linter-prose-bloat',
    'core-vague-filler',
    'core-secrets-and-safety',
  ];
  for (const id of expectedCoreIds) {
    assert.ok(
      meta.coreRuleIds.includes(id),
      `Expected coreRuleIds to include ${id}`,
    );
  }

  assert.deepEqual(meta.advisoryRuleIds, [
    'exec-autonomy-tiers',
    'exec-context-and-review-isolation',
    'exec-spec-before-code',
    'exec-spec-verification-oracle',
    'exec-verification-loop',
  ]);

  const allRuleIds = [...meta.coreRuleIds, ...meta.advisoryRuleIds].sort();
  assert.deepEqual(getRubricChangedRuleIds(meta, null), allRuleIds);
  assert.deepEqual(getRubricChangedRuleIds(meta, '2026-12-01'), allRuleIds);
  assert.deepEqual(getRubricChangedRuleIds(meta, '2026-12-29'), []);

  const mixedRubric = parseAuditRubricMarkdown([
    '---',
    'rubricVersion: "2026-12-29"',
    'lastReviewed: "2026-12-29"',
    'harnesses:',
    `${'  '}-${' antigravity'}`,
    `${'  '}-${' codex'}`,
    '---',
    '',
    '### [rule-old]',
    'Meta: category=core | scope=harness | detection=deterministic | updated=2026-11-01',
    '',
    '### [rule-new]',
    'Meta: category=advisory | scope=execution | detection=semantic | updated=2026-12-29',
    '',
  ].join('\n'));
  assert.equal(mixedRubric.ok, true);
  assert.deepEqual(mixedRubric.harnesses, ['antigravity', 'codex']);
  assert.deepEqual(getRubricChangedRuleIds(mixedRubric, '2026-12-01'), ['rule-new']);

  const missingResult = loadAuditRubricMeta('/nonexistent/path/audit-rubric.md');
  assert.equal(missingResult.ok, false);
  assert.equal(missingResult.version, null);
  assert.deepEqual(missingResult.rules, []);
  assert.deepEqual(missingResult.coreRuleIds, []);
  assert.deepEqual(missingResult.advisoryRuleIds, []);
  assert.ok(typeof missingResult.error === 'string' && missingResult.error.length > 0);

  const malformedResult = parseAuditRubricMarkdown('no frontmatter at all');
  assert.equal(malformedResult.ok, false);
  assert.equal(malformedResult.version, null);
  assert.deepEqual(malformedResult.rules, []);
  assert.deepEqual(malformedResult.coreRuleIds, []);
  assert.deepEqual(malformedResult.advisoryRuleIds, []);
  assert.ok(typeof malformedResult.error === 'string' && malformedResult.error.length > 0);
});

test('auditRepo exposes rubric metadata and flags stale-documented-commands without false positives on placeholders or non-Node repos', () => {
  // 1. Missing package.json script and lockfile package-manager mismatch
  withTempDir('reporig-audit-stale-cmds-', (dir) => {
    writeFiles(dir, {
      'package.json': JSON.stringify({
        name: 'demo-pkg',
        scripts: {
          test: 'node --test',
          build: 'node build.mjs',
        },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
      '.gitignore': '.env*\n!.env.example\n',
      'AGENTS.md': [
        '# AGENTS.md',
        '',
        '## Commands',
        '',
        '- Install: `npm install`',
        '- Lint: `npm run nonexistent-lint`',
        '- Test: `npm test`',
        '',
        '## Boundaries',
        '',
        '- Never commit secrets.',
        '',
      ].join('\n'),
    });

    const report = auditRepo(dir);
    assert.equal(report.rubric.version, '2026-12-29');
    assert.equal(report.rubric.lastReviewed, '2026-12-29');
    assert.ok(Array.isArray(report.rubric.rules) && report.rubric.rules.length > 0);
    assert.ok(Array.isArray(report.advisories));
    assert.equal(report.status, 'needs-recommendations');

    const staleFinding = report.findings.find(
      (f) => f.id === 'stale-documented-commands',
    );
    assert.ok(staleFinding, 'Expected stale-documented-commands finding');
    assert.equal(staleFinding.severity, 'medium');
    assert.equal(staleFinding.acknowledged, false);
    assert.match(staleFinding.detail, /nonexistent-lint/);
    assert.match(staleFinding.detail, /pnpm-lock\.yaml/);
  });

  // 2. Placeholders, template code blocks, and valid scripts produce zero false positives
  withTempDir('reporig-audit-valid-cmds-', (dir) => {
    writeFiles(dir, {
      'package.json': JSON.stringify({
        name: 'clean-pkg',
        scripts: {
          test: 'node --test',
          lint: 'eslint .',
        },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
      '.gitignore': '.env*\n!.env.example\n',
      'AGENTS.md': [
        '# AGENTS.md',
        '',
        '## Commands',
        '',
        '- Install: `pnpm install`',
        '- Lint: `pnpm lint`',
        '- Test: `pnpm test`',
        '- Example syntax: `npm run <script>` or `pnpm run <task>`',
        '',
        '```bash example',
        'npm run totally-fake-template-script',
        '```',
        '',
        'Use pnpm instead of npm install when updating dependencies.',
        '',
        '## Boundaries',
        '',
        '- Never commit `.env` files.',
        '',
      ].join('\n'),
    });

    const report = auditRepo(dir);
    assert.equal(
      report.findings.some((f) => f.id === 'stale-documented-commands'),
      false,
      `Unexpected stale-documented-commands: ${JSON.stringify(report.findings)}`,
    );
    assert.equal(report.status, 'healthy');
  });

  // 3. Non-Node repo without package.json must never emit stale-documented-commands
  withTempDir('reporig-audit-python-cmds-', (dir) => {
    writeFiles(dir, {
      'pyproject.toml': '[project]\nname = "py-svc"\n[tool.pytest.ini_options]\n',
      '.gitignore': '.env*\n!.env.example\n',
      'AGENTS.md': [
        '# AGENTS.md',
        '',
        '## Commands',
        '',
        '- Test: `pytest`',
        '- Example docs mention `npm run nonexistent` in a snippet.',
        '',
        '## Safety',
        '',
        '- Do not push directly to main.',
        '',
      ].join('\n'),
    });

    const report = auditRepo(dir);
    assert.equal(
      report.findings.some((f) => f.id === 'stale-documented-commands'),
      false,
    );
    assert.equal(report.status, 'healthy');
  });

  // 4. Trailing workspace/directory flags, shell comments in code blocks, and unquoted npm run prose
  // must not trigger false positives, while genuinely missing root scripts in the same repo still trigger.
  withTempDir('reporig-audit-workspace-and-comments-', (dir) => {
    writeFiles(dir, {
      'package.json': JSON.stringify({
        name: 'monorepo-root',
        scripts: {
          test: 'node --test',
        },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
      '.gitignore': '.env*\n!.env.example\n',
      'AGENTS.md': [
        '# AGENTS.md',
        '',
        'Use npm run to execute scripts defined in package manifests.',
        '',
        '## Commands',
        '',
        '- Root test: `pnpm test`',
        '- Web build: `npm run build --workspace=packages/web`',
        '- API test: `npm run test -w packages/api`',
        '- All lint: `npm run lint --workspaces`',
        '- Site build: `npm run build --prefix site`',
        '- Filtered build: `pnpm run build --filter web`',
        '- Recursive test: `pnpm test -r`',
        '- Yarn subdir build: `yarn build --cwd packages/web`',
        '',
        '```bash',
        '# Use pnpm for workspace installs',
        '# Run yarn before committing',
        'pnpm test # Run yarn before committing',
        '```',
        '',
        '## Boundaries',
        '',
        '- Never commit secrets.',
        '',
      ].join('\n'),
    });

    const cleanReport = auditRepo(dir);
    assert.equal(
      cleanReport.findings.some((f) => f.id === 'stale-documented-commands'),
      false,
      `Unexpected stale-documented-commands: ${JSON.stringify(cleanReport.findings)}`,
    );
    assert.equal(cleanReport.status, 'healthy');

    // Now add a genuinely missing root script inside the same shell code block and chained command
    writeFiles(dir, {
      'AGENTS.md': [
        '# AGENTS.md',
        '',
        'Use npm run to execute scripts defined in package manifests.',
        '',
        '```bash',
        '# Use pnpm for workspace installs',
        'pnpm test',
        'pnpm nonexistent-script',
        'npm run build -w packages/web && npm run missing-root-task',
        '```',
        '',
        '## Boundaries',
        '',
        '- Never commit secrets.',
        '',
      ].join('\n'),
    });

    const staleReport = auditRepo(dir);
    const staleFinding = staleReport.findings.find(
      (f) => f.id === 'stale-documented-commands',
    );
    assert.ok(staleFinding, 'Expected stale-documented-commands for missing root scripts');
    assert.match(staleFinding.detail, /pnpm nonexistent-script/);
    assert.match(staleFinding.detail, /npm run missing-root-task/);
    assert.equal(staleFinding.detail.includes('pnpm for'), false);
    assert.equal(staleFinding.detail.includes('npm run to'), false);
    assert.equal(staleFinding.detail.includes('npm run build'), false);
  });
});

test('auditRepo detects missing-secrets-gitignore and separates opt-in advisories from status', () => {
  withTempDir('reporig-audit-gitignore-advisories-', (dir) => {
    writeFiles(dir, {
      'package.json': JSON.stringify({
        name: 'no-gitignore-app',
        scripts: {
          test: 'node --test',
          lint: 'eslint .',
        },
      }),
      '.gitignore': 'node_modules/\n',
      'AGENTS.md': [
        '# AGENTS.md',
        '',
        '## Project',
        '',
        'Small Node service for testing advisories.',
        '',
      ].join('\n'),
    });

    const report = auditRepo(dir);
    const gitignoreFinding = report.findings.find(
      (f) => f.id === 'missing-secrets-gitignore',
    );
    assert.ok(gitignoreFinding, 'Expected missing-secrets-gitignore finding');
    assert.equal(gitignoreFinding.severity, 'medium');
    assert.equal(report.status, 'needs-recommendations');

    const advisoryIds = new Set(report.advisories.map((a) => a.id));
    assert.ok(advisoryIds.has('exec-verification-loop'));
    assert.ok(advisoryIds.has('exec-autonomy-tiers'));
    assert.equal(report.advisories.every((a) => a.acknowledged === false), true);

    // Fix .gitignore: advisories remain, but status becomes healthy
    writeFiles(dir, {
      '.gitignore': 'node_modules/\n.env*\n!.env.example\n',
    });
    const fixedReport = auditRepo(dir);
    assert.equal(
      fixedReport.findings.some((f) => f.id === 'missing-secrets-gitignore'),
      false,
    );
    assert.equal(fixedReport.findings.length, 0);
    assert.equal(fixedReport.advisories.length, 2);
    assert.equal(fixedReport.status, 'healthy');
    assert.equal(fixedReport.needsProgressiveDisclosureMigration, false);
  });
});

test('auditRepo applies acknowledgedFindings semantics and checks OSS notices in audit mode', () => {
  // 1. Acknowledging a low finding (tier1-over-target) yields healthy status without omitting it;
  // acknowledging a medium or high finding keeps status elevated.
  withTempDir('reporig-audit-ack-', (dir) => {
    const makeSection = (title, count) => [
      `## ${title}`,
      ...Array.from({ length: count }, (_, idx) => `${title} item ${idx + 1}.`),
      '',
    ];
    const targetExceededLines = [
      '# AGENTS.md',
      '',
      '## Boundaries',
      '- Never commit secrets.',
      '',
      ...makeSection('Architecture', 18),
      ...makeSection('Modules', 18),
      ...makeSection('Testing', 18),
      ...makeSection('Observability', 18),
      ...makeSection('Operations', 18),
    ].join('\n');

    const auditCfgLowAck = buildAuditConfig({
      project: { name: 'ack-demo', packageManager: 'npm', commands: {} },
      audit: {
        acknowledgedFindings: ['tier1-over-target', 'exec-verification-loop'],
      },
    });

    writeFiles(dir, {
      '.agents/reporig.json': JSON.stringify(auditCfgLowAck, null, 2),
      'package.json': JSON.stringify({
        name: 'ack-demo',
        scripts: { test: 'node --test' },
      }),
      '.gitignore': '.env*\n!.env.example\n',
      'AGENTS.md': targetExceededLines,
    });

    const lowAckReport = auditRepo(dir);
    const lowFinding = lowAckReport.findings.find(
      (f) => f.id === 'tier1-over-target',
    );
    assert.ok(lowFinding, 'Acknowledged low finding must remain in findings[]');
    assert.equal(lowFinding.severity, 'low');
    assert.equal(lowFinding.acknowledged, true);
    assert.equal(lowAckReport.status, 'healthy');

    const verifyAdvisory = lowAckReport.advisories.find(
      (a) => a.id === 'exec-verification-loop',
    );
    assert.ok(verifyAdvisory, 'Acknowledged advisory must remain in advisories[]');
    assert.equal(verifyAdvisory.acknowledged, true);

    // Now introduce a medium finding (stale-documented-commands) AND acknowledge it:
    // medium findings must STILL drive status to needs-recommendations.
    const auditCfgMedAck = buildAuditConfig({
      project: { name: 'ack-demo', packageManager: 'npm', commands: {} },
      audit: {
        acknowledgedFindings: [
          'tier1-over-target',
          'stale-documented-commands',
          'broken-context-pointers',
        ],
      },
    });
    writeFiles(dir, {
      '.agents/reporig.json': JSON.stringify(auditCfgMedAck, null, 2),
      'AGENTS.md': [
        '# AGENTS.md',
        '',
        '## Commands',
        '- Check: `npm run missing-check`',
        '',
        '## Boundaries',
        '- Never commit secrets.',
        '',
      ].join('\n'),
    });

    const medAckReport = auditRepo(dir);
    const staleFinding = medAckReport.findings.find(
      (f) => f.id === 'stale-documented-commands',
    );
    assert.ok(staleFinding);
    assert.equal(staleFinding.acknowledged, true);
    assert.equal(medAckReport.status, 'needs-recommendations');

    // Now introduce a high finding (broken-context-pointers) even though acknowledged:
    // high findings must STILL drive needs-migration.
    writeFiles(dir, {
      'AGENTS.md': [
        '# AGENTS.md',
        '',
        'See `.agents/references/does-not-exist.md`.',
        '',
        '## Boundaries',
        '- Never commit secrets.',
        '',
      ].join('\n'),
    });
    const highAckReport = auditRepo(dir);
    const brokenFinding = highAckReport.findings.find(
      (f) => f.id === 'broken-context-pointers',
    );
    assert.ok(brokenFinding);
    assert.equal(brokenFinding.acknowledged, true);
    assert.equal(highAckReport.status, 'needs-migration');
    assert.equal(highAckReport.needsProgressiveDisclosureMigration, true);
  });

  // 2. OSS audit-mode repo with self-vendored reporig skill and thirdPartyNotices none emits missing-third-party-notices
  withTempDir('reporig-audit-mode-notices-', (dir) => {
    const auditCfg = buildAuditConfig({
      project: { name: 'oss-audit-demo', packageManager: 'npm', commands: {} },
      skills: { thirdPartyNotices: 'none' },
    });
    writeFiles(dir, {
      LICENSE:
        'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\n',
      '.agents/reporig.json': JSON.stringify(auditCfg, null, 2),
      '.agents/skills/reporig/SKILL.md':
        '---\nname: reporig\ndescription: Rig repos.\nmetadata:\n  internal: true\n---\n# reporig\n',
      'AGENTS.md': '# AGENTS.md\n\n## Boundaries\n- Never commit secrets.\n',
    });

    const report = auditRepo(dir);
    const noticeFinding = report.findings.find(
      (f) => f.id === 'missing-third-party-notices',
    );
    assert.ok(
      noticeFinding,
      'Expected missing-third-party-notices in OSS audit-mode repo with self-vendored reporig skill',
    );
    assert.equal(noticeFinding.severity, 'medium');
    assert.equal(report.status, 'needs-recommendations');
  });
});
