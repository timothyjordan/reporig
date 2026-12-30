import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CURATED_SPINES,
  CURATED_SKILLS,
  SDLC_PRESETS,
  PR_GATES,
} from '../skills/reporig/scripts/catalog.mjs';
import {
  buildAuditConfig,
  buildConfigFromPreset,
} from '../skills/reporig/scripts/schema.mjs';
import { renderReferenceFiles } from '../skills/reporig/scripts/render-references.mjs';
import {
  FENCE_START,
  FENCE_END,
  TARGET_TOTAL_LINE_BUDGET,
  MANAGED_LINE_BUDGET,
  TOTAL_LINE_BUDGET,
  TOTAL_BYTE_BUDGET,
  scanFenceMarkers,
  hasValidReporigFence,
  computeReferenceFlags,
  renderManagedBlock,
  applyAgentsMd,
  applyClaudeMd,
} from '../skills/reporig/scripts/render-agents-md.mjs';

function buildMaximalConfig() {
  return buildConfigFromPreset('adversarial-zero-trust', {
    project: {
      name: 'maximal-platform',
      description: 'Full-stack TypeScript web application with strict agent gates.',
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
    customHarnesses: [
      {
        id: 'custom',
        name: 'aider',
        notes: 'Loads conventions via AGENTS.md read flag',
      },
    ],
    sdlc: {
      preset: 'adversarial-zero-trust',
      e2eTool: 'playwright',
      prGate: 'local-test-before-pr',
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
        protectedPaths: ['drizzle/migrations/**', 'src/generated/**'],
      },
      writingStyle: {
        plainEnglish: true,
        noEmDashes: true,
      },
    },
    providers: {
      source: { id: 'github', customName: null, notes: null },
      issues: {
        id: 'linear',
        projectHint: 'Platform Core',
        includeCliFallback: true,
        customName: null,
        notes: null,
      },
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
          installedDirs: ['to-tickets'],
          commitSha: '2222222',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
        {
          source: 'addyosmani/agent-skills',
          url: CURATED_SPINES['addyosmani/agent-skills'].url,
          kind: 'spine',
          installedDirs: ['code-review-and-quality', 'security-and-hardening'],
          commitSha: '3333333',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
        {
          source: 'acme/spec-oracle',
          url: 'https://github.com/acme/spec-oracle.git',
          kind: 'verification',
          installedDirs: ['spec-oracle'],
          commitSha: '4444444',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
        {
          source: 'pbakaus/impeccable',
          url: CURATED_SKILLS['pbakaus/impeccable'].url,
          kind: 'craft',
          installedDirs: ['impeccable'],
          commitSha: '5555555',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
        {
          source: 'timothyjordan/a14y',
          url: CURATED_SKILLS['timothyjordan/a14y'].url,
          kind: 'craft',
          installedDirs: ['a14y'],
          commitSha: '6666666',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
      ],
      spinePrecedence: {
        discoverySpec: 'obra/superpowers',
        taskBreakdown: 'mattpocock/skills',
        implementation: 'obra/superpowers',
        codeReview: 'addyosmani/agent-skills',
      },
    },
  });
}

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

function assertCleanStyle(text, label) {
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
}

test('exports exact fence and tier-1 budget constants', () => {
  assert.equal(FENCE_START, '<!-- reporig:start -->');
  assert.equal(FENCE_END, '<!-- reporig:end -->');
  assert.equal(TARGET_TOTAL_LINE_BUDGET, 100);
  assert.equal(MANAGED_LINE_BUDGET, 85);
  assert.equal(TOTAL_LINE_BUDGET, 130);
  assert.equal(TOTAL_BYTE_BUDGET, 16_000);
});

test('scaffolds fresh AGENTS.md with Context map when existingContent is null and stays idempotent', () => {
  const config = buildConfigFromPreset('spec-driven', {
    project: {
      name: 'billing-service',
      description: 'Stripe webhook and invoice worker.',
      packageManager: 'pnpm',
      commands: {
        install: 'pnpm install',
        build: 'pnpm build',
        lint: 'pnpm lint',
        typecheck: 'pnpm typecheck',
        testUnit: 'pnpm test',
      },
    },
    sdlc: {
      autonomy: {
        protectedPaths: ['db/migrations/**'],
      },
    },
  });

  const first = applyAgentsMd({ existingContent: null, config });

  assert.equal(first.appendedToUnfencedFile, false);
  assert.equal(first.reconciledNonManagedHeader, false);
  assert.deepEqual(first.warnings, []);
  assert.match(first.content, /^# AGENTS\.md/m);
  assert.match(first.content, /^## This project$/m);
  assert.match(first.content, /\| Action \| Command \|/);
  assert.match(first.content, /`pnpm test`/);
  assert.match(first.content, /^## Context map$/m);
  assert.match(
    first.content,
    /^- \*\*Specs and plans:\*\* .*`docs\/specs\/`.*`docs\/plans\/`/m,
  );
  assert.match(first.content, /^- \*\*Deep references:\*\*/m);
  assert.match(first.content, /^## Repo boundaries$/m);
  assert.match(first.content, /`db\/migrations\/\*\*`/);
  assert.match(first.content, /^<!-- reporig:start -->$/m);
  assert.match(first.content, /^<!-- reporig:end -->$/m);
  assert.ok(first.managedLineCount <= 85);
  assert.ok(first.totalLineCount <= 100);
  assertCleanStyle(first.content, 'fresh scaffolded AGENTS.md');

  const second = applyAgentsMd({ existingContent: first.content, config });
  assert.equal(second.content, first.content);
  assert.equal(second.appendedToUnfencedFile, false);

  const withPointers = applyAgentsMd({
    existingContent: null,
    config,
    contextPointers: [
      { label: 'Architecture', path: '.agents/references/architecture.md' },
      { label: 'API subtree rules', path: 'packages/api/AGENTS.md' },
    ],
  });
  assert.match(
    withPointers.content,
    /^- \*\*Architecture:\*\* `\.agents\/references\/architecture\.md`$/m,
  );
  assert.match(
    withPointers.content,
    /^- \*\*API subtree rules:\*\* `packages\/api\/AGENTS\.md`$/m,
  );
  assert.doesNotMatch(withPointers.content, /^- \*\*Deep references:\*\*/m);
  assertCleanStyle(withPointers.content, 'scaffolded AGENTS.md with contextPointers');
});

test('renders worst-case maximal config within <= 85 managed lines with 1-line pointers and clean style', () => {
  const config = buildMaximalConfig();
  const managed = renderManagedBlock(config);

  assert.ok(
    managed.lineCount <= 85,
    `Expected managed lineCount <= 85, received ${managed.lineCount}`,
  );
  assert.ok(
    managed.lineCount >= 45 && managed.lineCount <= 85,
    `Expected maximal managed lineCount in target 45..85 range, received ${managed.lineCount}`,
  );
  assert.deepEqual(managed.warnings, []);
  assert.ok(managed.markdown.startsWith(`${FENCE_START}\n`));
  assert.ok(managed.markdown.endsWith(`\n${FENCE_END}`));

  // Required section headings
  assert.match(managed.markdown, /^## Workflow rules$/m);
  assert.match(managed.markdown, /^## Autonomy boundaries$/m);
  assert.match(managed.markdown, /^## Tooling & references$/m);
  assert.match(managed.markdown, /^## Writing style$/m);
  assert.match(managed.markdown, /Never use em dashes/);

  // Required reference pointers and custom verification pack rendering
  assert.equal(
    managed.markdown.includes('- **Harnesses:**'),
    false,
    'Expected universal AGENTS.md to omit Harnesses bullet',
  );
  assert.ok(
    managed.markdown.includes('(linked at `.claude/skills/`'),
    'Expected Vendored skills bullet to note .claude/skills/ link',
  );
  assert.ok(
    managed.markdown.includes('.agents/references/linear-cli-shim.md'),
  );
  assert.ok(
    managed.markdown.includes('.agents/references/linear-cli.mjs'),
  );
  assert.ok(
    managed.markdown.includes('`acme/spec-oracle`'),
  );
  assert.equal(
    managed.markdown.includes('testbotpro-workflow.md'),
    false,
  );
  assert.ok(
    managed.markdown.includes('.agents/references/spine-precedence.md'),
  );
  assert.ok(managed.markdown.includes('.agents/references/playwright-e2e.md'));
  assert.ok(managed.markdown.includes('.agents/skills/'));

  // Local-test-before-PR gate semantics
  assert.match(managed.markdown, /local test/i);
  assert.match(managed.markdown, /sign-off|approval/i);

  // Zero em dashes and zero spaced hyphen prose punctuation
  assertCleanStyle(managed.markdown, 'maximal managed block');

  const full = applyAgentsMd({ existingContent: null, config });
  assert.equal(full.managedLineCount, managed.lineCount);
  assert.ok(full.totalLineCount <= 130);
  assert.deepEqual(full.warnings, []);
  assertCleanStyle(full.content, 'maximal full AGENTS.md');
});

test('preserves every byte before start fence and after end fence including CRLF and inline backtick mentions', () => {
  const config = buildConfigFromPreset('test-driven');
  const beforeFence =
    '# Custom Header\r\n\r\n' +
    'Maintainer note: never delete `<!-- reporig:start -->` or `<!-- reporig:end -->` markers manually.\r\n' +
    'Keep trailing spaces on next line:   \r\n\r\n';
  const oldManaged =
    '<!-- reporig:start -->\r\n' +
    '## Workflow rules\r\n' +
    'Old stale content\r\n' +
    '<!-- reporig:end -->';
  const afterFence =
    '\r\n\r\n## Team Runbook\r\n\r\n' +
    'Custom footer with CRLF and inline `<!-- reporig:end -->` text.\r\n' +
    'Final line without trailing newline';

  const existingContent = `${beforeFence}${oldManaged}${afterFence}`;
  const result = applyAgentsMd({ existingContent, config });

  assert.equal(result.appendedToUnfencedFile, false);

  const expectedManaged = renderManagedBlock(config).markdown;
  assert.equal(result.content, `${beforeFence}${expectedManaged}${afterFence}`);
  assert.equal(result.content.slice(0, beforeFence.length), beforeFence);
  assert.equal(
    result.content.slice(beforeFence.length + expectedManaged.length),
    afterFence,
  );
});

test('appends fenced block to existing unfenced AGENTS.md while preserving 100% of original text at top', () => {
  const config = buildConfigFromPreset('lightweight');
  const existingContent =
    '# Legacy Project Rules\n\n' +
    'Run `make check` before opening PRs.\n' +
    'Note: `/reporig` uses `<!-- reporig:start -->` fences when configured.\n';

  const result = applyAgentsMd({ existingContent, config });

  assert.equal(result.appendedToUnfencedFile, true);
  assert.equal(result.reconciledNonManagedHeader, false);
  assert.equal(
    result.content.slice(0, existingContent.length),
    existingContent,
  );
  assert.ok(result.content.includes(`\n\n${FENCE_START}\n`));
  assert.ok(result.content.endsWith(`${FENCE_END}\n`));
});

test('reconciles nonManagedHeader cleanly across unfenced and fenced inputs, normalizes whitespace, and stays idempotent', () => {
  const config = buildConfigFromPreset('spec-driven');
  const managed = renderManagedBlock(config);
  const rawHeader =
    '\r\n\r\n# AGENTS.md\r\n\r\n' +
    'Maintainer notes outside `<!-- reporig:start -->` and `<!-- reporig:end -->` stay custom.\r\n' +
    'Run `pnpm verify` before release.\r\n\r\n';
  const expectedTrimmed =
    '# AGENTS.md\n\n' +
    'Maintainer notes outside `<!-- reporig:start -->` and `<!-- reporig:end -->` stay custom.\n' +
    'Run `pnpm verify` before release.';

  const fromUnfenced = applyAgentsMd({
    existingContent: '# Old Unfenced Prose\n\nDuplicate rules.\n',
    nonManagedHeader: rawHeader,
    config,
  });

  assert.equal(fromUnfenced.reconciledNonManagedHeader, true);
  assert.equal(fromUnfenced.appendedToUnfencedFile, false);
  assert.equal(
    fromUnfenced.content,
    `${expectedTrimmed}\n\n${managed.markdown}\n`,
  );

  const fromFenced = applyAgentsMd({
    existingContent:
      '# Stale Header\n\n<!-- reporig:start -->\nOld block\n<!-- reporig:end -->\n\nTrailing footer\n',
    nonManagedHeader: rawHeader,
    config,
  });

  assert.equal(fromFenced.reconciledNonManagedHeader, true);
  assert.equal(fromFenced.appendedToUnfencedFile, false);
  assert.equal(fromFenced.content, fromUnfenced.content);

  const secondPass = applyAgentsMd({
    existingContent: fromUnfenced.content,
    config,
  });
  assert.equal(secondPass.content, fromUnfenced.content);
  assert.equal(secondPass.reconciledNonManagedHeader, false);
  assert.equal(secondPass.appendedToUnfencedFile, false);

  const emptyHeaderResult = applyAgentsMd({
    existingContent: '# Legacy Rules\n',
    nonManagedHeader: '  \n ',
    config,
  });
  assert.equal(emptyHeaderResult.reconciledNonManagedHeader, true);
  assert.equal(emptyHeaderResult.appendedToUnfencedFile, false);
  assert.equal(emptyHeaderResult.content, `${managed.markdown}\n`);
});

test('validates nonManagedHeader type, rejects fence markers, and preserves budget warnings', () => {
  const config = buildConfigFromPreset('spec-driven');

  assert.throws(
    () => applyAgentsMd({ existingContent: null, nonManagedHeader: 123, config }),
    /nonManagedHeader must be a string or null/,
  );

  assert.throws(
    () =>
      applyAgentsMd({
        existingContent: null,
        nonManagedHeader: '# Header\n<!-- reporig:start -->\n',
        config,
      }),
    /Non-managed header must not contain reporig fence markers/,
  );

  assert.throws(
    () =>
      applyAgentsMd({
        existingContent: null,
        nonManagedHeader: '# Header\n  <!-- reporig:end -->  \n',
        config,
      }),
    /Non-managed header must not contain reporig fence markers/,
  );

  const oversizedHeader = Array.from(
    { length: 100 },
    (_, idx) => `Reconciled project note line ${idx + 1}`,
  ).join('\n');
  const budgetResult = applyAgentsMd({
    existingContent: '# Old\n',
    nonManagedHeader: `# Reconciled AGENTS.md\n\n${oversizedHeader}\n`,
    config,
  });
  assert.equal(budgetResult.reconciledNonManagedHeader, true);
  assert.ok(budgetResult.totalLineCount > 130);
  assert.ok(
    budgetResult.warnings.some((w) => /130 lines/.test(w)),
    `Expected > 130 lines warning for nonManagedHeader, got: ${JSON.stringify(budgetResult.warnings)}`,
  );

  const byteOversizedResult = applyAgentsMd({
    existingContent: null,
    nonManagedHeader: `# Huge Reconciled Header\n\n${'x'.repeat(17_000)}\n`,
    config,
  });
  assert.equal(byteOversizedResult.reconciledNonManagedHeader, true);
  assert.ok(
    byteOversizedResult.warnings.some((w) => /16000 bytes/.test(w)),
    `Expected > 16000 bytes warning for nonManagedHeader, got: ${JSON.stringify(byteOversizedResult.warnings)}`,
  );
});

test('rejects malformed fences with descriptive Malformed reporig fence error', () => {
  const config = buildConfigFromPreset('spec-driven');

  const malformedCases = [
    {
      name: 'only start marker',
      text: '# Header\n\n<!-- reporig:start -->\nBody without end\n',
    },
    {
      name: 'only end marker',
      text: '# Header\n\n<!-- reporig:end -->\nFooter\n',
    },
    {
      name: 'end marker before start marker',
      text: '# Header\n<!-- reporig:end -->\nMiddle\n<!-- reporig:start -->\n',
    },
    {
      name: 'two start markers',
      text:
        '<!-- reporig:start -->\nFirst\n<!-- reporig:start -->\nSecond\n<!-- reporig:end -->\n',
    },
    {
      name: 'two end markers',
      text:
        '<!-- reporig:start -->\nFirst\n<!-- reporig:end -->\nSecond\n<!-- reporig:end -->\n',
    },
  ];

  for (const { name, text } of malformedCases) {
    assert.throws(
      () => applyAgentsMd({ existingContent: text, config }),
      /Malformed reporig fence/,
      `Expected Malformed reporig fence error for case: ${name}`,
    );
  }
});

test('emits budget warnings when total length > 130 lines, > 16000 bytes, or managed block > 85 lines', () => {
  const config = buildConfigFromPreset('spec-driven');
  const longHumanSection = Array.from(
    { length: 100 },
    (_, idx) => `Human project note line ${idx + 1}`,
  ).join('\n');

  const lineBudgetResult = applyAgentsMd({
    existingContent: `# Large AGENTS.md\n\n${longHumanSection}\n`,
    config,
  });

  assert.ok(lineBudgetResult.totalLineCount > 130);
  assert.ok(
    lineBudgetResult.warnings.some((w) => /130 lines/.test(w)),
    `Expected > 130 lines warning, got: ${JSON.stringify(lineBudgetResult.warnings)}`,
  );

  const hugeSingleLineSection = `# Huge Byte File\n\n${'x'.repeat(17_000)}\n`;
  const byteBudgetResult = applyAgentsMd({
    existingContent: hugeSingleLineSection,
    config,
  });
  assert.ok(
    byteBudgetResult.warnings.some((w) => /16000 bytes/.test(w)),
    `Expected > 16000 bytes warning, got: ${JSON.stringify(byteBudgetResult.warnings)}`,
  );

  const oversizedManagedConfig = buildConfigFromPreset('adversarial-zero-trust', {
    sdlc: {
      autonomy: {
        askFirst: Array.from(
          { length: 60 },
          (_, idx) => `custom human approval gate number ${idx + 1}`,
        ),
      },
    },
  });
  const oversizedManaged = renderManagedBlock(oversizedManagedConfig);
  assert.ok(oversizedManaged.lineCount > 85);
  assert.ok(
    oversizedManaged.warnings.some((w) => /85 lines/.test(w)),
    `Expected > 85 managed lines warning, got: ${JSON.stringify(oversizedManaged.warnings)}`,
  );
});

test('renders all 5 SDLC presets, all PR gates, and optional writingStyle toggle cleanly', () => {
  for (const presetId of Object.keys(SDLC_PRESETS)) {
    for (const prGate of PR_GATES) {
      const config = buildConfigFromPreset(presetId, {
        sdlc: {
          prGate,
          prGateCustom:
            prGate === 'custom'
              ? 'Open draft PR and request architecture review before marking ready'
              : null,
        },
      });
      const managed = renderManagedBlock(config);
      assert.ok(
        managed.lineCount <= 85,
        `${presetId} + ${prGate} exceeded 85 lines (${managed.lineCount})`,
      );
      assert.doesNotMatch(
        managed.markdown,
        /Never use em dashes/,
        `Fresh ${presetId} preset must not emit em-dash rule by default`,
      );
      if (prGate === 'custom') {
        assert.match(
          managed.markdown,
          /before marking ready\. (?:Never merge without explicit user approval|Always ask before merging or pushing to `main`)\./,
        );
      }
      assertCleanStyle(managed.markdown, `${presetId} + ${prGate}`);
    }
  }

  const noWritingStyleConfig = buildConfigFromPreset('lightweight', {
    sdlc: {
      writingStyle: {
        plainEnglish: false,
        noEmDashes: false,
      },
    },
  });
  const noWritingManaged = renderManagedBlock(noWritingStyleConfig);
  assert.doesNotMatch(noWritingManaged.markdown, /^## Writing style$/m);
});

test('applyClaudeMd handles disabled bridge, missing file, existing without @AGENTS.md, and existing with @AGENTS.md', () => {
  assert.deepEqual(
    applyClaudeMd({ existingContent: null, includeClaudeBridge: false }),
    { shouldWrite: false, content: null },
  );
  assert.deepEqual(
    applyClaudeMd({
      existingContent: '# Existing Claude notes\n',
      includeClaudeBridge: false,
    }),
    { shouldWrite: false, content: null },
  );

  assert.deepEqual(
    applyClaudeMd({ existingContent: null }),
    { shouldWrite: true, content: '@AGENTS.md\n' },
  );
  assert.deepEqual(
    applyClaudeMd({ existingContent: null, includeClaudeBridge: true }),
    { shouldWrite: true, content: '@AGENTS.md\n' },
  );

  const existingWithoutBridge = '# Claude Code Local Tips\n\nPrefer concise diffs.\n';
  assert.deepEqual(
    applyClaudeMd({
      existingContent: existingWithoutBridge,
      includeClaudeBridge: true,
    }),
    {
      shouldWrite: true,
      content: `@AGENTS.md\n\n${existingWithoutBridge}`,
    },
  );

  const existingWithBridge = '@AGENTS.md\n\n# Extra Claude Notes\n';
  assert.deepEqual(
    applyClaudeMd({
      existingContent: existingWithBridge,
      includeClaudeBridge: true,
    }),
    {
      shouldWrite: false,
      content: existingWithBridge,
    },
  );

  const existingWithDotSlashBridge = 'See @./AGENTS.md for core rules.\n';
  assert.deepEqual(
    applyClaudeMd({
      existingContent: existingWithDotSlashBridge,
      includeClaudeBridge: true,
    }),
    {
      shouldWrite: false,
      content: existingWithDotSlashBridge,
    },
  );
});

test('applyClaudeMd with replaceExisting replaces legacy prose regardless of includeClaudeBridge and skips write when already @AGENTS.md', () => {
  assert.deepEqual(
    applyClaudeMd({
      existingContent: '# Legacy Claude Rules\n\nAlways run pytest.\n',
      includeClaudeBridge: true,
      replaceExisting: true,
    }),
    {
      shouldWrite: true,
      content: '@AGENTS.md\n',
    },
  );

  assert.deepEqual(
    applyClaudeMd({
      existingContent: '# Legacy Claude Rules\n\nAlways run pytest.\n',
      includeClaudeBridge: false,
      replaceExisting: true,
    }),
    {
      shouldWrite: true,
      content: '@AGENTS.md\n',
    },
  );

  assert.deepEqual(
    applyClaudeMd({
      existingContent: '@AGENTS.md\n\n# Extra Stale Claude Notes\n',
      includeClaudeBridge: true,
      replaceExisting: true,
    }),
    {
      shouldWrite: true,
      content: '@AGENTS.md\n',
    },
  );

  assert.deepEqual(
    applyClaudeMd({
      existingContent: '@AGENTS.md\n',
      includeClaudeBridge: true,
      replaceExisting: true,
    }),
    {
      shouldWrite: false,
      content: '@AGENTS.md\n',
    },
  );

  assert.deepEqual(
    applyClaudeMd({
      existingContent: '@AGENTS.md\n',
      includeClaudeBridge: false,
      replaceExisting: true,
    }),
    {
      shouldWrite: false,
      content: '@AGENTS.md\n',
    },
  );

  assert.throws(
    () =>
      applyClaudeMd({
        existingContent: 123,
        includeClaudeBridge: false,
        replaceExisting: true,
      }),
    /existingContent must be a string or null/,
  );

  assert.throws(
    () =>
      applyClaudeMd({
        existingContent: 123,
        includeClaudeBridge: false,
      }),
    /existingContent must be a string or null/,
  );
});

test('omits inactive reference pointers so dead reference links are never rendered', () => {
  const linearWithoutAntigravity = buildConfigFromPreset('spec-driven', {
    harnesses: ['claude-code'],
    sdlc: {
      e2eTool: 'none',
    },
    providers: {
      issues: { id: 'linear', projectHint: null, customName: null, notes: null },
    },
    skills: {
      packs: [
        {
          source: 'obra/superpowers',
          url: CURATED_SPINES['obra/superpowers'].url,
          kind: 'spine',
          installedDirs: ['brainstorming'],
          commitSha: '1111111',
          installedAt: '2026-11-12T12:00:00.000Z',
        },
      ],
      spinePrecedence: null,
    },
  });

  const managed = renderManagedBlock(linearWithoutAntigravity);
  assert.equal(
    managed.markdown.includes('.agents/references/linear-cli-shim.md'),
    false,
  );
  assert.equal(
    managed.markdown.includes('.agents/references/linear-antigravity-shim.md'),
    false,
  );
  assert.equal(
    managed.markdown.includes('.agents/references/linear-cli.mjs'),
    false,
  );
  assert.equal(
    managed.markdown.includes('.agents/references/testbotpro-workflow.md'),
    false,
  );
  assert.equal(
    managed.markdown.includes('.agents/references/spine-precedence.md'),
    false,
  );
  assert.equal(
    managed.markdown.includes('.agents/references/playwright-e2e.md'),
    false,
  );
});

test('handles greenfield null commands, unfenced files without trailing newline, indented fences, and invalid configs', () => {
  const greenfieldConfig = buildConfigFromPreset('lightweight');
  const greenfield = applyAgentsMd({
    existingContent: null,
    config: greenfieldConfig,
  });
  assert.match(greenfield.content, /_not configured_/);
  assertCleanStyle(greenfield.content, 'greenfield AGENTS.md');

  const noTrailingNewline = '# Existing Rules\nDo not break tests';
  const appended = applyAgentsMd({
    existingContent: noTrailingNewline,
    config: greenfieldConfig,
  });
  assert.equal(appended.appendedToUnfencedFile, true);
  assert.equal(
    appended.content.slice(0, noTrailingNewline.length),
    noTrailingNewline,
  );
  assert.ok(appended.content.startsWith(`${noTrailingNewline}\n\n${FENCE_START}\n`));

  const indentedExisting =
    'Top\n  <!-- reporig:start -->  \nold\n\t<!-- reporig:end -->\t\nBottom';
  const indentedUpdated = applyAgentsMd({
    existingContent: indentedExisting,
    config: greenfieldConfig,
  });
  assert.ok(indentedUpdated.content.startsWith(`Top\n  ${FENCE_START}\n`));
  assert.ok(indentedUpdated.content.endsWith(`${FENCE_END}\t\nBottom`));

  assert.throws(
    () => renderManagedBlock({ schemaVersion: 999 }),
    /Invalid reporig config/,
  );
});

test('computeReferenceFlags and renderManagedBlock detect Playwright via commands.testE2e even when e2eTool is none', () => {
  assert.deepEqual(computeReferenceFlags(buildMaximalConfig()), {
    hasMultipleSpines: true,
    hasImpeccable: true,
    hasA14y: true,
    hasTestbotpro: false,
    hasPlaywright: true,
    hasLinearCliFallback: true,
  });

  const cmdDetectedPlaywright = buildConfigFromPreset('spec-driven', {
    harnesses: ['claude-code'],
    project: {
      commands: {
        lint: 'npm run lint',
        testUnit: 'npm test',
        testE2e: 'npx playwright test',
      },
    },
    sdlc: {
      e2eTool: 'none',
    },
  });

  const flags = computeReferenceFlags(cmdDetectedPlaywright);
  assert.equal(flags.hasPlaywright, true);
  assert.equal(flags.hasLinearCliFallback, false);

  const managed = renderManagedBlock(cmdDetectedPlaywright);
  assert.match(
    managed.markdown,
    /4\. \*\*Verification oracle:\*\* .*\.agents\/references\/playwright-e2e\.md/,
  );
  assert.match(managed.markdown, /`npx playwright test`/);
  assert.match(
    managed.markdown,
    /^- \*\*Playwright E2E:\*\* Follow `\.agents\/references\/playwright-e2e\.md`/m,
  );

  const scaffolded = applyAgentsMd({
    existingContent: null,
    config: cmdDetectedPlaywright,
  });
  assert.equal(hasValidReporigFence(scaffolded.content), true);
  assert.equal(scanFenceMarkers(scaffolded.content).startMatches.length, 1);
  assert.equal(
    hasValidReporigFence(
      'Inline only: `<!-- reporig:start -->` and `<!-- reporig:end -->`\n',
    ),
    false,
  );
});

test('trims trailing periods on custom commitCadence and mergeGate prose across all PR gates', () => {
  for (const prGate of PR_GATES) {
    const config = buildConfigFromPreset('spec-driven', {
      sdlc: {
        prGate,
        prGateCustom:
          prGate === 'custom'
            ? 'Open a draft PR with architecture notes.'
            : null,
        commitCadence: 'Commit after every verified vertical slice.',
        pushCadence: 'push once integration checks pass.',
        mergeGate: 'require two maintainer approvals before merge.',
      },
    });
    const { markdown } = renderManagedBlock(config);
    assert.equal(
      markdown.includes('.;'),
      false,
      `Expected no ".;" in custom commitCadence for prGate=${prGate}`,
    );
    assert.equal(
      markdown.includes('..'),
      false,
      `Expected no ".." in custom mergeGate for prGate=${prGate}`,
    );
    assert.match(
      markdown,
      /6\. \*\*Commit and push cadence:\*\* Commit after every verified vertical slice; push once integration checks pass\./,
    );
    if (prGate === 'custom') {
      assert.match(
        markdown,
        /Open a draft PR with architecture notes\. Require two maintainer approvals before merge\./,
      );
    } else {
      assert.match(markdown, /require two maintainer approvals before merge\./);
    }
  }
});

test('filters spine stage sample skills in AGENTS.md by winningPack.selectedSkills when set', () => {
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

  const { markdown } = renderManagedBlock(config);
  assert.match(
    markdown,
    /^- \*\*Spine precedence:\*\* Follow `\.agents\/references\/spine-precedence\.md` for multi-spine stage routing \(.*Discovery and Spec Authoring: `mattpocock\/skills` \(`grill-me`\).*\)\.$/m,
  );
  assert.equal(markdown.includes('grill-with-docs'), false);
});

test('caps inline craft and verification pack listing at 5 sources and summarizes overflow in .agents/reporig.json', () => {
  const craftSources = Object.keys(CURATED_SKILLS).slice(0, 8);
  const config = buildConfigFromPreset('spec-driven', {
    providers: {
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
        {
          source: 'obra/superpowers',
          url: CURATED_SPINES['obra/superpowers'].url,
          kind: 'spine',
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        },
        ...craftSources.map((source) => ({
          source,
          url: CURATED_SKILLS[source].url,
          kind: CURATED_SKILLS[source].kind,
          installedDirs: [],
          commitSha: null,
          installedAt: null,
        })),
      ],
      spinePrecedence: null,
    },
  });

  const managed = renderManagedBlock(config);
  assert.ok(managed.lineCount <= 85);
  assert.match(
    managed.markdown,
    /^- \*\*Craft and domain packs:\*\* Apply `[^`]+`, `[^`]+`, `[^`]+`, `[^`]+`, `[^`]+` \(and 3 more in `\.agents\/reporig\.json`\) from `\.agents\/skills\/`\.$/m,
  );
  for (const firstFive of craftSources.slice(0, 5)) {
    assert.ok(managed.markdown.includes(`\`${firstFive}\``));
  }
  for (const overflow of craftSources.slice(5)) {
    assert.equal(managed.markdown.includes(`\`${overflow}\``), false);
  }
  assert.match(
    managed.markdown,
    /^- \*\*Linear CLI fallback:\*\* .*`\.agents\/references\/linear-cli-shim\.md`.*`\.agents\/references\/linear-cli\.mjs`/m,
  );
  assert.equal(
    managed.markdown
      .split('\n')
      .filter((line) => line.includes('linear-cli')).length,
    1,
    'Expected Linear CLI fallback to render as a single Tier 1 pointer line',
  );
  assertCleanStyle(managed.markdown, '8-pack craft cap managed block');
});

test('TJ-2323: Rule 4 includes vendored testbotpro directive when timothyjordan/testbotpro is installed and omits it when absent', () => {
  const withoutTbp = buildConfigFromPreset('adversarial-zero-trust', {
    sdlc: { e2eTool: 'none' },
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
  const flagsWithout = computeReferenceFlags(withoutTbp);
  assert.equal(flagsWithout.hasTestbotpro, false);
  const renderedWithout = renderManagedBlock(withoutTbp);
  assert.doesNotMatch(renderedWithout.markdown, /Use the vendored `testbotpro` skill/);
  assert.equal(renderedWithout.markdown.includes('testbotpro-workflow.md'), false);

  const testbotPack = {
    source: 'timothyjordan/testbotpro',
    url: CURATED_SKILLS['timothyjordan/testbotpro'].url,
    kind: 'verification',
    installedDirs: ['testbotpro'],
    commitSha: null,
    installedAt: null,
  };

  for (const presetId of ['adversarial-zero-trust', 'spec-driven', 'test-driven', 'lightweight']) {
    const withTbp = buildConfigFromPreset(presetId, {
      sdlc: { e2eTool: presetId === 'adversarial-zero-trust' ? 'playwright' : 'none' },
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
          testbotPack,
        ],
        spinePrecedence: null,
      },
    });
    const flagsWith = computeReferenceFlags(withTbp);
    assert.equal(flagsWith.hasTestbotpro, true);
    const rendered = renderManagedBlock(withTbp);
    assert.ok(
      rendered.lineCount <= 85,
      `Expected ${presetId} managed block with testbotpro <= 85 lines, got ${rendered.lineCount}`,
    );
    assert.match(
      rendered.markdown,
      /^4\. \*\*Verification oracle:\*\* .*Use the vendored `testbotpro` skill to author and update unit, property, and E2E tests from specs \(rather than hand-writing against the implementation\), triage failures as candidate bugs, and commit generated tests\./m,
    );
    if (presetId === 'adversarial-zero-trust' || presetId === 'adversarial-zero-trust-pr') {
      assert.match(
        rendered.markdown,
        /^4\. \*\*Verification oracle:\*\* .*`testbotpro` skill.*Playwright E2E tests \(see `\.agents\/references\/playwright-e2e\.md`\)\.$/m,
      );
    }
    assert.equal(
      rendered.markdown.includes('testbotpro-workflow.md'),
      false,
      'Must never reference legacy testbotpro-workflow.md',
    );
    assertCleanStyle(rendered.markdown, `testbotpro ${presetId} managed block`);
  }
});

test('TJ-2354: renders pr-green-then-test and adversarial-zero-trust-pr across providers without local-test askFirst gate', () => {
  const defaultPrCfg = buildConfigFromPreset('adversarial-zero-trust-pr', {
    providers: {
      source: { id: 'github', customName: null, notes: null },
      ci: { id: 'github-actions', customName: null, notes: null },
    },
  });
  const rendered = renderManagedBlock(defaultPrCfg);
  assert.ok(rendered.lineCount <= 85);
  assert.match(
    rendered.markdown,
    /^2\. \*\*Branching:\*\* Create a focused feature branch from the default branch before editing code; never commit directly to `main`\.$/m,
  );
  assert.match(
    rendered.markdown,
    /^7\. \*\*PR and merge gate:\*\* Push the feature branch and open a PR via GitHub MCP or `gh pr create` with step-by-step verification instructions in the description, wait for CI and automated PR review checks, fix any reported issues until all checks are green, then stop and notify the user for testing before merge; never merge without explicit user approval\. Confirm GitHub Actions checks pass\.$/m,
  );
  assert.doesNotMatch(
    rendered.markdown,
    /Open a pull request only after explicit human sign-off/,
    'pr-green-then-test must not add local-test-before-pr sign-off bullet to Autonomy boundaries',
  );
  assert.doesNotMatch(
    rendered.markdown,
    /roborev/i,
    'Built-in pr-green-then-test wording must stay tool-agnostic',
  );
  assertCleanStyle(rendered.markdown, 'adversarial-zero-trust-pr GitHub + GitHub Actions');

  // Non-GitHub source and non-CI providers adapt PR channel and omit redundant CI clause
  const providerCases = [
    {
      source: { id: 'gitlab', customName: null, notes: null },
      ci: { id: 'gitlab-ci', customName: null, notes: null },
      expectedChannel: 'via GitLab MCP or `glab mr create`',
      expectedCi: 'Confirm GitLab CI checks pass.',
    },
    {
      source: { id: 'bitbucket', customName: null, notes: null },
      ci: { id: 'local-only', customName: null, notes: null },
      expectedChannel: 'in Bitbucket',
      expectedCi: null,
    },
    {
      source: { id: 'git-only', customName: null, notes: null },
      ci: { id: 'none', customName: null, notes: null },
      expectedChannel: 'for review',
      expectedCi: null,
    },
    {
      source: { id: 'custom', customName: 'Gitea', notes: null },
      ci: { id: 'custom', customName: 'Buildkite', notes: null },
      expectedChannel: 'in Gitea',
      expectedCi: 'Confirm Buildkite checks pass.',
    },
  ];

  for (const tc of providerCases) {
    const cfg = buildConfigFromPreset('spec-driven', {
      sdlc: {
        prGate: 'pr-green-then-test',
        mergeGate: 'require two approvals before merge.',
      },
      providers: {
        source: tc.source,
        ci: tc.ci,
      },
    });
    const out = renderManagedBlock(cfg);
    assert.ok(out.markdown.includes(`open a PR ${tc.expectedChannel} with step-by-step verification instructions`));
    assert.ok(out.markdown.includes('then stop and notify the user for testing before merge; require two approvals before merge.'));
    assert.equal(out.markdown.includes('..'), false, `Unexpected double period for source=${tc.source.id}`);
    if (tc.expectedCi) {
      assert.ok(out.markdown.includes('wait for CI and automated PR review checks, fix any reported issues until all checks are green'));
      assert.ok(out.markdown.includes(tc.expectedCi));
    } else {
      assert.doesNotMatch(out.markdown, /wait for CI/i);
      assert.ok(out.markdown.includes('wait for any automated PR review checks, fix any reported issues until checks are green'));
      assert.doesNotMatch(out.markdown, /Confirm .* checks pass\./);
    }
    assertCleanStyle(out.markdown, `pr-green-then-test ${tc.source.id}/${tc.ci.id}`);
  }
});

test('TJ-2380: computeReferenceFlags, renderReferenceFiles, renderManagedBlock, and applyAgentsMd handle managementMode audit cleanly', () => {
  const auditCfg = buildAuditConfig({
    project: { name: 'audit-only-svc', packageManager: 'npm', commands: {} },
  });

  assert.deepEqual(computeReferenceFlags(auditCfg), {
    hasMultipleSpines: false,
    hasImpeccable: false,
    hasA14y: false,
    hasTestbotpro: false,
    hasPlaywright: false,
    hasLinearCliFallback: false,
  });

  const refs = renderReferenceFiles(auditCfg);
  assert.equal(refs.size, 0);

  assert.throws(
    () => renderManagedBlock(auditCfg),
    /managementMode "full"/,
  );
  assert.throws(
    () => applyAgentsMd({ existingContent: null, config: auditCfg }),
    /managementMode "full"/,
  );
});

test('render-agents-md.mjs and render-agents-md.test.mjs contain zero em dashes and zero spaced hyphens', () => {
  const files = [
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'render-agents-md.mjs'),
    path.join(REPO_ROOT, 'tests', 'render-agents-md.test.mjs'),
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


