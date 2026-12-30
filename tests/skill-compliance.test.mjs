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
  SPINE_STAGES,
  REPORIG_VERSION,
} from '../skills/reporig/scripts/catalog.mjs';
import { parseConfigFile, validateConfig } from '../skills/reporig/scripts/schema.mjs';
import {
  FENCE_START,
  FENCE_END,
  scanFenceMarkers,
  hasValidReporigFence,
  applyAgentsMd,
} from '../skills/reporig/scripts/render-agents-md.mjs';
import {
  MANAGED_REFERENCE_FILES,
  renderReferenceFiles,
} from '../skills/reporig/scripts/render-references.mjs';
import {
  UPGRADE_ADVISORIES,
  evaluateRepoUpgrades,
} from '../skills/reporig/scripts/upgrades.mjs';
import { inspectRepo } from '../skills/reporig/scripts/inspect.mjs';
import { hasMetadataInternal } from '../skills/reporig/scripts/skills-manager.mjs';
import {
  THIRD_PARTY_NOTICES_REL_PATH,
  checkThirdPartyNoticesDrift,
} from '../skills/reporig/scripts/licenses.mjs';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

const SKILL_MD_PATH = path.join(REPO_ROOT, 'skills', 'reporig', 'SKILL.md');
const AUDIT_SKILL_MD_PATH = path.join(
  REPO_ROOT,
  'skills',
  'reporig-audit',
  'SKILL.md',
);
const AGENTS_MD_PATH = path.join(REPO_ROOT, 'AGENTS.md');
const CLAUDE_MD_PATH = path.join(REPO_ROOT, 'CLAUDE.md');
const REPORIG_JSON_PATH = path.join(REPO_ROOT, '.agents', 'reporig.json');
const README_MD_PATH = path.join(REPO_ROOT, 'README.md');
const SELF_TEST_PATH = path.join(REPO_ROOT, 'tests', 'skill-compliance.test.mjs');

function parseYamlFrontmatter(markdown) {
  const match = markdown.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) {
    return null;
  }
  const rawBlock = match[0].trimEnd();
  const body = match[1];
  const fields = {};
  for (const line of body.split('\n')) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
    if (kv) {
      let value = kv[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      fields[kv[1]] = value;
    }
  }
  return { rawBlock, body, fields };
}

test('skills/reporig/SKILL.md has valid frontmatter obeying CSO discovery rules', () => {
  assert.equal(
    fs.existsSync(SKILL_MD_PATH),
    true,
    'Expected skills/reporig/SKILL.md to exist',
  );
  const content = fs.readFileSync(SKILL_MD_PATH, 'utf8');
  const fm = parseYamlFrontmatter(content);
  assert.ok(fm, 'Expected valid YAML frontmatter delimited by ---');
  assert.ok(
    fm.rawBlock.length <= 1024,
    `Expected frontmatter <= 1024 chars, got ${fm.rawBlock.length}`,
  );
  assert.equal(fm.fields.name, 'reporig');
  assert.match(fm.fields.name, /^[a-z0-9-]+$/);

  const description = fm.fields.description ?? '';
  assert.match(
    description,
    /^Use when\s+/,
    'Expected description to start with "Use when "',
  );
  assert.ok(
    description.length <= 500,
    `Expected concise description <= 500 chars, got ${description.length}`,
  );

  // CSO check: description must state triggers/symptoms only, never internal workflow steps
  for (const leakedProcessTerm of [
    'cli.mjs',
    '3-stage',
    'Stage 1',
    'Stage 2',
    'Stage 3',
    '--dry-run',
    'reporig:start',
  ]) {
    assert.equal(
      description.includes(leakedProcessTerm),
      false,
      `Description must not leak internal workflow term "${leakedProcessTerm}"`,
    );
  }
});

test('skills/reporig-audit/SKILL.md obeys CSO discovery rules, resolves cli.mjs and audit-rubric.md without duplicating scripts or references, and enforces gated mutation', () => {
  assert.equal(
    fs.existsSync(AUDIT_SKILL_MD_PATH),
    true,
    'Expected skills/reporig-audit/SKILL.md to exist',
  );
  assert.equal(
    fs.existsSync(path.join(REPO_ROOT, 'skills', 'reporig-audit', 'scripts')),
    false,
    'Expected zero duplicated scripts directory under skills/reporig-audit/',
  );
  assert.equal(
    fs.existsSync(path.join(REPO_ROOT, 'skills', 'reporig-audit', 'references')),
    false,
    'Expected zero duplicated references directory under skills/reporig-audit/',
  );

  const content = fs.readFileSync(AUDIT_SKILL_MD_PATH, 'utf8');
  const lineCount = content.trimEnd().split('\n').length;
  assert.ok(
    lineCount <= 140,
    `Expected skills/reporig-audit/SKILL.md to stay concise (<= 140 lines), got ${lineCount}`,
  );
  const fm = parseYamlFrontmatter(content);
  assert.ok(fm, 'Expected valid YAML frontmatter delimited by ---');
  assert.ok(fm.rawBlock.length <= 1024);
  assert.equal(fm.fields.name, 'reporig-audit');
  assert.match(fm.fields.name, /^[a-z0-9-]+$/);

  const description = fm.fields.description ?? '';
  assert.match(description, /^Use when\s+/);
  assert.ok(description.length <= 500);
  for (const leakedTerm of ['cli.mjs', '--dry-run', 'reporig:start']) {
    assert.equal(
      description.includes(leakedTerm),
      false,
      `Audit skill description must not leak "${leakedTerm}"`,
    );
  }

  assert.match(content, /\.\.\/reporig\/scripts\/cli\.mjs/);
  assert.match(content, /\.agents\/skills\/reporig\/scripts\/cli\.mjs/);
  assert.match(content, /npx --yes reporig/);
  assert.match(content, /\baudit\s+--cwd\b/);
  assert.match(content, /\bapply-audit\b/);
  assert.match(content, /\bpreset\s+--mode\s+audit\b/);
  assert.match(content, /references\/audit-rubric\.md/);
  assert.match(content, /Neutral Core/);
  assert.match(content, /Agentic Execution Advisories/);
  assert.match(content, /Option 1[\s\S]*Option 2[\s\S]*Option 3[\s\S]*Option 4/);
  assert.match(content, /self-vendor[\s\S]{0,120}reporig[\s\S]{0,60}reporig-audit/i);
  assert.match(content, /--dry-run/);
  assert.match(content, /read-only/i);
  assert.match(content, /selectedSkills/);
  assert.match(content, /\/reporig\b/);
});

test('skills/reporig/SKILL.md enforces <skill-dir>/scripts/cli.mjs invocation and fence integrity', () => {
  const content = fs.readFileSync(SKILL_MD_PATH, 'utf8');

  assert.match(content, /<skill-dir>/);
  assert.match(content, /\.agents\/skills\/reporig/);

  for (const subcommand of [
    'inspect',
    'audit',
    'apply-audit',
    'preset',
    'validate',
    'apply',
    'check-upgrades',
    'draft-upgrades',
    'ack-upgrades',
    'check-updates',
    'update-skills',
    'profiles',
  ]) {
    const cmdPattern = new RegExp(
      `node\\s+"?<skill-dir>/scripts/cli\\.mjs"?\\s+${subcommand}\\b`,
    );
    assert.match(
      content,
      cmdPattern,
      `Expected SKILL.md to invoke node <skill-dir>/scripts/cli.mjs ${subcommand}`,
    );
  }

  // Every occurrence of scripts/cli.mjs in SKILL.md must be anchored to <skill-dir>/
  const bareScriptMatches = content.match(/(?<!<skill-dir>\/)scripts\/cli\.mjs/g);
  assert.equal(
    bareScriptMatches,
    null,
    `Expected zero bare scripts/cli.mjs paths in SKILL.md, found: ${JSON.stringify(bareScriptMatches)}`,
  );

  // Must explicitly forbid hand-editing inside reporig fences
  assert.ok(content.includes(FENCE_START), 'Expected start fence reference');
  assert.ok(content.includes(FENCE_END), 'Expected end fence reference');
  assert.match(
    content,
    /never[\s\S]{0,120}<!-- reporig:start -->[\s\S]{0,80}<!-- reporig:end -->/i,
    'Expected explicit prohibition against hand-editing inside reporig fence markers',
  );
});

test('skills/reporig/SKILL.md covers Step 0 routing, Setup 3-stage funnel, Update Mode, non-interactive runs, and anti-rationalization table', () => {
  const content = fs.readFileSync(SKILL_MD_PATH, 'utf8');

  // Step 0 modes and reset confirmation
  for (const modeToken of [
    '"setup"',
    '"update"',
    '"invalid-config"',
    '/reporig reset',
    '/reporig audit',
  ]) {
    assert.ok(
      content.includes(modeToken),
      `Expected Step 0 to cover ${modeToken}`,
    );
  }

  // Stage 1 curated spines, 4-stage precedence, and curated verification/craft skills
  for (const spine of Object.keys(CURATED_SPINES)) {
    assert.ok(content.includes(spine), `Expected Stage 1 spine ${spine}`);
  }
  for (const stageKey of SPINE_STAGES) {
    assert.ok(
      content.includes(stageKey),
      `Expected spinePrecedence stage ${stageKey}`,
    );
  }
  assert.ok(content.includes('spinePrecedence'));
  assert.ok(
    content.includes('selectedSkills'),
    'Expected SKILL.md to document per-pack selectedSkills line-item filtering',
  );
  assert.match(
    content,
    /garrytan\/gstack[\s\S]{0,160}Markdown-only/i,
    'Expected SKILL.md to call out garrytan/gstack as a portable Markdown-only subset',
  );
  assert.doesNotMatch(
    content,
    /garrytan\/gstack[^\n]*`cso`/i,
    'Expected SKILL.md not to list removed cso skill under garrytan/gstack',
  );
  for (const skill of Object.keys(CURATED_SKILLS)) {
    assert.ok(content.includes(skill), `Expected Stage 1 skill ${skill}`);
  }

  // Stage 2 presets and mandatory PR gate confirmation
  for (const presetId of Object.keys(SDLC_PRESETS)) {
    assert.ok(content.includes(presetId), `Expected Stage 2 preset ${presetId}`);
  }
  for (const prGate of PR_GATES) {
    assert.ok(content.includes(prGate), `Expected Stage 2 PR gate ${prGate}`);
  }
  assert.match(
    content,
    /adversarial-zero-trust-pr[\s\S]{0,240}pr-green-then-test/i,
    'Expected Stage 2 to tie adversarial-zero-trust-pr to pr-green-then-test',
  );
  assert.match(
    content,
    /When the user selects `adversarial-zero-trust-pr`[\s\S]{0,160}do not re-ask the PR gate question/i,
    'Expected Stage 2 to skip redundant PR gate prompt when adversarial-zero-trust-pr is selected',
  );

  // Stage 3 SDLC providers, Linear CLI fallback prompt, custom write-ins, and issueCadence reconciliation
  assert.ok(
    content.includes('### Stage 3: SDLC Providers'),
    'Expected Stage 3 header to be ### Stage 3: SDLC Providers',
  );
  assert.equal(
    content.includes('Coding Harnesses and SDLC Providers'),
    false,
    'Stage 3 must not ask the user to select coding harnesses',
  );
  assert.ok(
    content.includes(
      'Include bundled zero-dependency Linear CLI fallback for remote agents without MCP?',
    ),
    'Expected Stage 3 to prompt for Linear CLI fallback when linear is selected',
  );
  assert.ok(content.includes('includeCliFallback'));
  assert.ok(content.includes('linear-cli-shim.md'));
  assert.ok(content.includes('.claude/skills'));
  assert.equal(
    content.includes('linear-antigravity-shim.md'),
    false,
    'SKILL.md must not reference legacy linear-antigravity-shim.md',
  );
  assert.ok(content.includes('issueCadence'));
  assert.ok(content.includes('--dry-run'));
  assert.ok(content.includes('appendedToUnfencedFile'));
  assert.ok(content.includes('eslintWarning'));

  // Non-interactive / autonomous handling
  assert.match(
    content,
    /non-interactive|autonomous|headless/i,
    'Expected guidance for non-interactive or autonomous invocations',
  );
  assert.match(
    content,
    /check-upgrades/i,
    'Expected non-interactive guidance to mention check-upgrades',
  );

  // Update Mode section checks
  const updateModeMatch = content.match(
    /## Update Mode[\s\S]*?(?=\n## |\s*$)/,
  );
  assert.ok(updateModeMatch, 'Expected ## Update Mode section in SKILL.md');
  const updateModeSection = updateModeMatch[0];

  // Update Mode must run check-updates before check-upgrades and refresh timothyjordan/reporig first when outdated
  const checkUpdatesIdx = updateModeSection.indexOf('check-updates');
  const checkUpgradesIdx = updateModeSection.indexOf('check-upgrades');
  assert.ok(
    checkUpdatesIdx !== -1 && checkUpgradesIdx !== -1 && checkUpdatesIdx < checkUpgradesIdx,
    'Expected Update Mode to run check-updates before check-upgrades',
  );
  assert.match(
    updateModeSection,
    /timothyjordan\/reporig[\s\S]{0,160}first|first[\s\S]{0,160}timothyjordan\/reporig/i,
    'Expected Update Mode Step 1 to refresh timothyjordan/reporig first when outdated',
  );
  const step1Match = updateModeSection.match(
    /1\.\s+\*\*Step 1[\s\S]*?(?=\n2\.\s+\*\*Step 2)/,
  );
  assert.ok(step1Match, 'Expected Update Mode Step 1 section in SKILL.md');
  const step1Section = step1Match[0];
  assert.equal(
    /ask\s+to\s+refresh\s+`?\.agents\/skills\/reporig/i.test(step1Section),
    false,
    'Update Mode Step 1 must refresh outdated vendored reporig automatically instead of pausing to ask first',
  );
  assert.match(
    step1Section,
    /read-only/i,
    'Expected Update Mode Step 1 to avoid mutating vendored reporig during read-only update checks',
  );
  assert.match(
    step1Section,
    /re-read\s+`<repo>\/\.agents\/skills\/reporig\/SKILL\.md`/i,
    'Expected Update Mode Step 1 to instruct re-reading <repo>/.agents/skills/reporig/SKILL.md after self-updating',
  );
  assert.match(
    step1Section,
    /Step 2/i,
    'Expected Update Mode Step 1 to instruct continuing from Step 2 with the newly loaded SKILL.md',
  );
  assert.equal(
    (updateModeSection.match(/cli\.mjs ack-upgrades --cwd <repo>/g) ?? []).length,
    1,
    'Expected Update Mode Step 3 to include the ack-upgrades command once without duplication',
  );

  // Update Mode Step 2 must present vetoItems as a line-item veto list and questionnaireItems in questionnaire format
  assert.match(
    updateModeSection,
    /line-item veto/i,
    'Expected Update Mode Step 2 to instruct presenting vetoItems as a line-item veto list',
  );
  assert.match(
    updateModeSection,
    /questionnaire/i,
    'Expected Update Mode Step 2 to instruct presenting questionnaireItems in questionnaire format',
  );
  assert.ok(
    updateModeSection.includes('2026-12-22-pr-green-then-test-custom-migration'),
    'Expected Update Mode Step 2 to document 2026-12-22-pr-green-then-test-custom-migration',
  );

  // Update Mode Step 3 must use draft-upgrades with --out <draft-json> outside <repo>/.agents/reporig.json
  assert.match(
    updateModeSection,
    /draft-upgrades[\s\S]{0,120}--out/,
    'Expected Update Mode Step 3 to use draft-upgrades with --out',
  );

  // Update Mode Step 3 must pass --skip-skills when skills.packs and skills.spinePrecedence are unchanged
  assert.match(
    updateModeSection,
    /apply[\s\S]{0,120}--skip-skills/,
    'Expected Update Mode Step 3 to pass --skip-skills on workflow-only edits',
  );
  assert.match(
    updateModeSection,
    /skills\.packs[\s\S]{0,80}skills\.spinePrecedence/,
    'Expected Update Mode Step 3 to key --skip-skills on unchanged skills.packs and skills.spinePrecedence',
  );

  // Update Mode Step 3 must run ack-upgrades when all requiresApply recommendations are vetoed with zero manual edits
  assert.match(
    updateModeSection,
    /ack-upgrades[\s\S]{0,160}veto|veto[\s\S]{0,160}ack-upgrades/i,
    'Expected Update Mode Step 3 to run ack-upgrades when all recommendations are vetoed',
  );

  // Core Rules, Setup Mode Stage 4, and Update Mode Step 3 must all require writing <draft-json> outside <repo>/.agents/reporig.json and forbid editing .agents/reporig.json directly before apply
  const coreRulesMatch = content.match(
    /## Core Rules[\s\S]*?(?=\n## |\s*$)/,
  );
  assert.ok(coreRulesMatch, 'Expected ## Core Rules section in SKILL.md');
  const coreRulesSection = coreRulesMatch[0];
  assert.match(
    coreRulesSection,
    /check-upgrades/,
    'Expected ## Core Rules to mention check-upgrades',
  );
  assert.match(
    coreRulesSection,
    /outside\s+`<repo>\/\.agents\/reporig\.json`/,
    'Expected ## Core Rules to require temporary scratch <draft-json> outside <repo>/.agents/reporig.json',
  );
  assert.match(
    coreRulesSection,
    /--config\s+<draft-json>/,
    'Expected ## Core Rules to require passing --config <draft-json>',
  );
  assert.match(
    coreRulesSection,
    /never\s+edit\s+`<repo>\/\.agents\/reporig\.json`/i,
    'Expected ## Core Rules to forbid editing <repo>/.agents/reporig.json directly before apply',
  );
  assert.equal(
    /Write\s+`\.agents\/reporig\.json`/i.test(coreRulesSection),
    false,
    '## Core Rules must not instruct writing .agents/reporig.json directly before apply',
  );

  assert.match(
    updateModeSection,
    /timothyjordan\/reporig[\s\S]{0,160}--packs|--packs[\s\S]{0,160}timothyjordan\/reporig/,
    'Expected Update Mode Step 5 to note including timothyjordan/reporig in selective --packs',
  );

  const stage4Match = content.match(
    /### Stage 4:[\s\S]*?(?=\n## |\s*$)/,
  );
  assert.ok(stage4Match, 'Expected ### Stage 4 section in SKILL.md');
  const stage4Section = stage4Match[0];
  assert.match(
    stage4Section,
    /outside\s+`<repo>\/\.agents\/reporig\.json`/,
    'Expected Setup Mode Stage 4 to require scratch <draft-json> outside <repo>/.agents/reporig.json',
  );
  assert.equal(
    /or\s+`<repo>\/\.agents\/reporig\.json`/i.test(stage4Section),
    false,
    'Setup Mode Stage 4 must not allow writing directly to <repo>/.agents/reporig.json before apply',
  );
  assert.match(
    updateModeSection,
    /outside\s+`<repo>\/\.agents\/reporig\.json`/,
    'Expected Update Mode Step 3 to require scratch <draft-json> outside <repo>/.agents/reporig.json',
  );
  assert.match(
    updateModeSection,
    /never[\s\S]{0,80}in place/i,
    'Expected Update Mode Step 3 to forbid editing .agents/reporig.json in place before apply',
  );
  assert.equal(
    /update\s+`\.agents\/reporig\.json`\s*\(or a scratch draft\)/i.test(updateModeSection),
    false,
    'Update Mode Step 3 must not allow updating .agents/reporig.json in place before apply',
  );

  // Anti-rationalization table
  assert.match(content, /\|[\s\S]*Excuse|Rationalization[\s\S]*\|/i);
  const antiRationalizationMatch = content.match(
    /## Anti-Rationalization Table[\s\S]*?(?=\n## |\s*$)/,
  );
  assert.ok(antiRationalizationMatch, 'Expected ## Anti-Rationalization Table section in SKILL.md');
  assert.match(
    antiRationalizationMatch[0],
    /re-read\s+`<repo>\/\.agents\/skills\/reporig\/SKILL\.md`/i,
    'Expected Anti-Rationalization Table to cover re-reading <repo>/.agents/skills/reporig/SKILL.md after self-updating',
  );
});

test('skills/reporig/SKILL.md and README.md cover brownfield inventory, reconciliation options, CLI flags, and non-interactive defaults', () => {
  const skillMd = fs.readFileSync(SKILL_MD_PATH, 'utf8');
  const readme = fs.readFileSync(README_MD_PATH, 'utf8');

  const coreRulesSection =
    skillMd.match(/## Core Rules[\s\S]*?(?=\n## |\s*$)/)?.[0] ?? '';
  const nonInteractiveSection =
    skillMd.match(/### Non-Interactive and Autonomous Invocations[\s\S]*?(?=\n## |\s*$)/)?.[0] ?? '';
  const setupModeSection =
    skillMd.match(/## Setup Mode[\s\S]*?(?=\n## |\s*$)/)?.[0] ?? '';
  const stage4Section =
    setupModeSection.match(/### Stage 4:[\s\S]*?(?=\n### |\s*$)/)?.[0] ?? '';

  // 1. Setup Mode brownfield inventory fields and detected repo-local instruction files
  for (const token of [
    'brownfield.hasFootprint',
    'recognizedPacks',
    'customSkills',
    '.cursorrules',
    '.cursor/rules/',
    '.github/copilot-instructions.md',
  ]) {
    assert.ok(
      setupModeSection.includes(token),
      `Expected Setup Mode in SKILL.md to reference ${token}`,
    );
  }

  // 2. All 6 brownfield cli.mjs apply flags documented in both SKILL.md and README.md
  for (const flag of [
    '--non-managed-header',
    '--write-reference',
    '--write-scoped-agents',
    '--replace-claude-md',
    '--adopt-skills',
    '--migrate-claude-skills',
    '--prune-skills',
    '--remove-legacy-files',
  ]) {
    assert.ok(
      skillMd.includes(flag),
      `Expected SKILL.md to document brownfield flag ${flag}`,
    );
    assert.ok(
      readme.includes(flag),
      `Expected README.md to document brownfield flag ${flag}`,
    );
  }

  // 3. Scratch <header-md> outside <repo>/AGENTS.md and reconciliation customization options
  assert.match(
    coreRulesSection,
    /--non-managed-header\s+<header-md>`\s+to\s+`apply\s+--dry-run`\s+and\s+`apply`/,
    'Expected Core Rules to scope --non-managed-header <header-md> strictly to apply --dry-run and apply',
  );
  assert.equal(
    /--non-managed-header[\s\S]{0,80}to\s+`validate`|`validate\s+[^`]*--non-managed-header/.test(
      coreRulesSection,
    ),
    false,
    'Core Rules must not instruct passing --non-managed-header to validate',
  );
  assert.match(
    coreRulesSection,
    /outside\s+`<repo>\/AGENTS\.md`/,
    'Expected Core Rules to require writing <header-md> to a scratch file outside <repo>/AGENTS.md',
  );
  assert.match(
    coreRulesSection,
    /never\s+hand-edit\s+`<repo>\/AGENTS\.md`/i,
    'Expected Core Rules to forbid hand-editing <repo>/AGENTS.md directly prior to cli.mjs apply',
  );
  assert.match(
    stage4Section,
    /outside\s+`<repo>\/AGENTS\.md`/,
    'Expected Setup Mode Stage 4 to require scratch <header-md> outside <repo>/AGENTS.md',
  );
  assert.match(
    stage4Section,
    /never\s+hand-edit\s+`<repo>\/AGENTS\.md`/i,
    'Expected Setup Mode Stage 4 to forbid hand-editing <repo>/AGENTS.md directly before cli.mjs apply',
  );
  assert.match(
    stage4Section,
    /deduplicate[\s\S]{0,160}superset/i,
    'Expected Stage 4 to offer deduplicating overlaps and consolidating the superset into non-managed header',
  );
  assert.match(
    stage4Section,
    /verbatim/i,
    'Expected Stage 4 to offer preserving existing prose verbatim',
  );
  assert.match(
    stage4Section,
    /customize/i,
    'Expected Stage 4 to offer customizing brownfield instruction and skill reconciliation',
  );
  assert.match(
    stage4Section,
    /--adopt-skills\s+all/,
    'Expected Stage 4 to recommend --adopt-skills all for adopting overlapping pack skills in place',
  );
  assert.match(
    stage4Section,
    /prefix/i,
    'Expected Stage 4 to explain the prefix alternative when omitting --adopt-skills',
  );
  assert.match(
    stage4Section,
    /confirm[\s\S]{0,140}--remove-legacy-files|--remove-legacy-files[\s\S]{0,140}confirm/i,
    'Expected Stage 4 to require explicit confirmation before --remove-legacy-files',
  );

  // Anti-rationalization / Red Flags against rm -rf on .agents/skills
  assert.match(
    skillMd,
    /rm\s+-rf[\s\S]{0,80}\.agents\/skills/,
    'Expected SKILL.md anti-rationalization or red flags to forbid rm -rf on .agents/skills',
  );

  // 4. Non-interactive brownfield fallback behavior and README brownfield overview
  assert.ok(
    nonInteractiveSection.includes('brownfield.hasFootprint'),
    'Expected Non-Interactive section to cover brownfield.hasFootprint',
  );
  assert.match(
    nonInteractiveSection,
    /verbatim/i,
    'Expected Non-Interactive section to preserve AGENTS.md verbatim by default',
  );
  assert.match(
    nonInteractiveSection,
    /--adopt-skills[\s\S]{0,140}recognizedPacks|recognizedPacks[\s\S]{0,140}--adopt-skills/,
    'Expected Non-Interactive section to pass --adopt-skills for overlapping recognizedPacks',
  );
  assert.match(
    readme,
    /brownfield/i,
    'Expected README.md to describe brownfield repository setup and reconciliation',
  );
  assert.match(
    skillMd,
    /hygiene:progressive-disclosure/,
    'Expected SKILL.md Update Mode to document hygiene:progressive-disclosure handling',
  );
  assert.match(
    readme,
    /reporig-audit/,
    'Expected README.md to document /reporig-audit',
  );
});

test('Repository self-dogfooding artifacts and README.md are valid, fenced, and byte-for-byte consistent', async () => {
  for (const requiredPath of [
    AGENTS_MD_PATH,
    CLAUDE_MD_PATH,
    REPORIG_JSON_PATH,
    README_MD_PATH,
    path.join(REPO_ROOT, '.agents', 'references', 'architecture.md'),
    path.join(REPO_ROOT, '.agents', 'references', 'linear-cli-shim.md'),
    path.join(REPO_ROOT, '.agents', 'references', 'linear-cli.mjs'),
  ]) {
    assert.equal(
      fs.existsSync(requiredPath),
      true,
      `Expected dogfooded file to exist: ${requiredPath}`,
    );
  }

  const parsed = parseConfigFile(REPORIG_JSON_PATH);
  assert.equal(parsed.exists, true);
  assert.equal(
    parsed.valid,
    true,
    `Invalid .agents/reporig.json: ${parsed.errors.join('; ')}`,
  );

  const cfg = parsed.config;
  assert.equal(cfg.reporigVersion, REPORIG_VERSION);
  assert.ok(Array.isArray(cfg.evaluatedUpgrades));
  assert.ok(cfg.evaluatedUpgrades.length > 0);
  for (const advisory of UPGRADE_ADVISORIES) {
    assert.ok(
      cfg.evaluatedUpgrades.includes(advisory.id),
      `Expected dogfooded .agents/reporig.json to record evaluated advisory ${advisory.id}`,
    );
  }

  const dogfoodRaw = JSON.parse(fs.readFileSync(REPORIG_JSON_PATH, 'utf8'));
  const inspection = await inspectRepo(REPO_ROOT);
  const dogfoodEval = evaluateRepoUpgrades({
    cwd: REPO_ROOT,
    rawConfigObject: dogfoodRaw,
    config: cfg,
    inspection,
  });
  assert.equal(
    dogfoodEval.hasRecommendations,
    false,
    `Expected dogfooded repo to have zero pending recommendations, got: ${JSON.stringify(dogfoodEval.vetoItems)}`,
  );

  // Published skills stay public; all reporig-managed vendored skills carry metadata.internal: true
  assert.equal(
    hasMetadataInternal(fs.readFileSync(SKILL_MD_PATH, 'utf8')),
    false,
    'Published skills/reporig/SKILL.md must not set metadata.internal: true',
  );
  assert.equal(
    hasMetadataInternal(fs.readFileSync(AUDIT_SKILL_MD_PATH, 'utf8')),
    false,
    'Published skills/reporig-audit/SKILL.md must not set metadata.internal: true',
  );
  const dogfoodManagedDirs = [
    ...new Set([
      ...cfg.skills.packs.flatMap((p) => p.installedDirs ?? []),
      'reporig',
      'reporig-audit',
    ]),
  ].sort();
  for (const dirName of dogfoodManagedDirs) {
    const vendoredMdPath = path.join(REPO_ROOT, '.agents', 'skills', dirName, 'SKILL.md');
    assert.equal(
      fs.existsSync(vendoredMdPath),
      true,
      `Expected vendored SKILL.md to exist: ${vendoredMdPath}`,
    );
    assert.equal(
      hasMetadataInternal(fs.readFileSync(vendoredMdPath, 'utf8')),
      true,
      `Expected vendored .agents/skills/${dirName}/SKILL.md to set metadata.internal: true`,
    );
  }
  const vendoredReporigMd = fs.readFileSync(
    path.join(REPO_ROOT, '.agents', 'skills', 'reporig', 'SKILL.md'),
    'utf8',
  );
  assert.match(vendoredReporigMd, /<!-- x-release-please-start-version -->/);
  assert.match(vendoredReporigMd, /<!-- x-release-please-end -->/);

  assert.equal(cfg.project.name, 'reporig');
  assert.equal(cfg.project.packageManager, 'npm');
  assert.equal(cfg.project.commands.install, 'npm install');
  assert.equal(cfg.project.commands.testUnit, 'npm test');
  assert.deepEqual(cfg.harnesses, []);
  assert.equal(cfg.sdlc.preset, 'adversarial-zero-trust');
  assert.equal(cfg.sdlc.prGate, 'custom');
  assert.match(cfg.sdlc.prGateCustom ?? '', /roborev/i);
  assert.equal(cfg.sdlc.mergeGate, 'explicit-user-approval');
  assert.equal(cfg.sdlc.issueCadence, 'all-work');
  assert.ok(
    cfg.sdlc.autonomy.protectedPaths.includes('skills/reporig/scripts/templates/'),
  );
  assert.equal(cfg.sdlc.writingStyle.plainEnglish, true);
  assert.equal(cfg.sdlc.writingStyle.noEmDashes, true);
  assert.equal(cfg.providers.source.id, 'github');
  assert.equal(cfg.providers.issues.id, 'linear');
  assert.equal(cfg.providers.issues.projectHint, 'reporig');
  assert.equal(cfg.providers.issues.includeCliFallback, true);
  assert.equal(cfg.providers.ci.id, 'github-actions');
  assert.equal(cfg.providers.specs.id, 'in-repo');
  assert.equal(cfg.providers.specs.specsDir, 'docs/superpowers/specs');
  assert.equal(cfg.providers.specs.plansDir, 'docs/superpowers/plans');
  assert.deepEqual(
    cfg.skills.packs.map((p) => p.source),
    [
      'obra/superpowers',
      'cloudflare/security-audit-skill',
      'blader/humanizer',
      'vercel-labs/agent-skills#writing-guidelines',
      'pbakaus/impeccable',
      'timothyjordan/testbotpro',
    ],
  );
  assert.equal(cfg.skills.thirdPartyNotices, 'file');
  assert.equal(cfg.skills.selfLicense?.spdx, 'Apache-2.0');
  for (const pack of cfg.skills.packs) {
    assert.ok(
      pack.license && typeof pack.license.spdx === 'string',
      `Expected dogfood pack ${pack.source} to record license.spdx`,
    );
  }
  const noticesPath = path.join(REPO_ROOT, THIRD_PARTY_NOTICES_REL_PATH);
  assert.equal(
    fs.existsSync(noticesPath),
    true,
    `Expected dogfooded ${THIRD_PARTY_NOTICES_REL_PATH} to exist`,
  );
  const noticesDrift = checkThirdPartyNoticesDrift(REPO_ROOT, cfg);
  assert.equal(
    noticesDrift.drifted,
    false,
    `Expected dogfooded ${THIRD_PARTY_NOTICES_REL_PATH} to be drift-free, got: ${noticesDrift.reasons.join('; ')}`,
  );
  const rootLicense = fs.readFileSync(path.join(REPO_ROOT, 'LICENSE'), 'utf8');
  for (const bundledSkillName of ['reporig', 'reporig-audit']) {
    const skillLicensePath = path.join(REPO_ROOT, 'skills', bundledSkillName, 'LICENSE');
    assert.equal(
      fs.existsSync(skillLicensePath),
      true,
      `Expected bundled LICENSE to exist at skills/${bundledSkillName}/LICENSE`,
    );
    assert.equal(
      fs.readFileSync(skillLicensePath, 'utf8'),
      rootLicense,
      `Expected skills/${bundledSkillName}/LICENSE to match root LICENSE byte-for-byte`,
    );
  }

  const agentsMd = fs.readFileSync(AGENTS_MD_PATH, 'utf8');
  assert.equal(hasValidReporigFence(agentsMd), true);

  const { startMatches } = scanFenceMarkers(agentsMd);
  assert.equal(startMatches.length, 1);
  const humanSection = agentsMd.slice(0, startMatches[0].markerOffset);
  assert.match(humanSection, /skills\/reporig\//);
  assert.match(humanSection, /tests\//);

  const reRendered = applyAgentsMd({
    existingContent: agentsMd,
    config: cfg,
  });
  assert.equal(
    reRendered.content,
    agentsMd,
    'Expected AGENTS.md managed fence to match cli.mjs apply output byte-for-byte',
  );
  assert.deepEqual(
    reRendered.warnings,
    [],
    `Expected zero line/byte budget warnings on dogfooded AGENTS.md, got: ${reRendered.warnings.join('; ')}`,
  );

  assert.equal(fs.readFileSync(CLAUDE_MD_PATH, 'utf8'), '@AGENTS.md\n');

  const expectedRefs = renderReferenceFiles(cfg);
  const refsDir = path.join(REPO_ROOT, '.agents', 'references');
  for (const managedRefName of MANAGED_REFERENCE_FILES) {
    const refPath = path.join(refsDir, managedRefName);
    if (expectedRefs.has(managedRefName)) {
      assert.equal(
        fs.existsSync(refPath),
        true,
        `Expected active dogfooded reference file to exist: ${refPath}`,
      );
      assert.equal(
        fs.readFileSync(refPath, 'utf8'),
        expectedRefs.get(managedRefName),
        `Expected dogfooded .agents/references/${managedRefName} to match renderReferenceFiles(cfg) byte-for-byte`,
      );
    } else {
      assert.equal(
        fs.existsSync(refPath),
        false,
        `Expected inactive managed reference file not to exist: ${refPath}`,
      );
    }
  }

  const readme = fs.readFileSync(README_MD_PATH, 'utf8');
  assert.match(readme, /npx skills add timothyjordan\/reporig/);
  assert.match(readme, /\.claude-plugin\/plugin\.json/);
  assert.match(readme, /plugin\.json/);
  assert.ok(
    readme.includes('.claude/skills'),
    'Expected README.md to document the universal .claude/skills link',
  );
  assert.equal(
    readme.includes('linear-antigravity-shim.md'),
    false,
    'README.md must not reference legacy linear-antigravity-shim.md',
  );
  assert.equal(
    readme.includes('Select active harnesses'),
    false,
    'README.md must not instruct selecting active harnesses during setup',
  );
  for (const subcommand of [
    'inspect',
    'audit',
    'apply-audit',
    'preset',
    'validate',
    'apply',
    'check-upgrades',
    'draft-upgrades',
    'ack-upgrades',
    'check-updates',
    'update-skills',
    'profiles',
  ]) {
    assert.ok(
      readme.includes(subcommand),
      `Expected README.md to document ${subcommand}`,
    );
  }
  const readmeUpdateMode =
    readme.match(/### Update Mode[\s\S]*?(?=\n## |\s*$)/)?.[0] ?? '';
  for (const upgradeCmd of ['check-upgrades', 'draft-upgrades', 'ack-upgrades']) {
    assert.ok(
      readmeUpdateMode.includes(upgradeCmd),
      `Expected README.md Update Mode to document ${upgradeCmd}`,
    );
  }
  assert.match(
    readme,
    /~\/\.config\/reporig\/profiles\.json/,
    'Expected README.md to document ~/.config/reporig/profiles.json',
  );
});

test('skills/reporig/SKILL.md and README.md stay neutral, omit em-dash setup callouts, document curated testbotpro and availableOptionalPacks, and gate local file scanning on opt-in', () => {
  const skillMd = fs.readFileSync(SKILL_MD_PATH, 'utf8');
  const readme = fs.readFileSync(README_MD_PATH, 'utf8');

  assert.equal(
    skillMd.includes('timothyjordan/testbotpro'),
    true,
    'Expected skills/reporig/SKILL.md to document curated timothyjordan/testbotpro pack',
  );
  assert.equal(
    skillMd.includes('availableOptionalPacks'),
    true,
    'Expected skills/reporig/SKILL.md Update Mode to document availableOptionalPacks',
  );
  assert.equal(
    readme.includes('timothyjordan/testbotpro'),
    true,
    'Expected README.md to list curated timothyjordan/testbotpro pack',
  );
  assert.equal(
    readme.includes('astral-sh/agent-plugins'),
    true,
    'Expected README.md to list curated astral-sh/agent-plugins pack',
  );
  assert.equal(
    /no em dashes/i.test(skillMd),
    false,
    'Expected skills/reporig/SKILL.md not to include "no em dashes" setup callouts',
  );
  assert.equal(
    skillMd.includes('writingStyle.noEmDashes'),
    false,
    'Expected skills/reporig/SKILL.md not to call out writingStyle.noEmDashes during setup',
  );
  assert.equal(
    /no em dashes/i.test(readme),
    false,
    'Expected README.md not to include "no em dashes" setup callouts',
  );
  assert.equal(
    readme.includes('writingStyle.noEmDashes'),
    false,
    'Expected README.md not to call out writingStyle.noEmDashes',
  );

  // Core Rules must enforce neutral preset presentation from catalog.mjs
  const coreRulesSection =
    skillMd.match(/## Core Rules[\s\S]*?(?=\n## |\s*$)/)?.[0] ?? '';
  assert.match(
    coreRulesSection,
    /catalog\.mjs/,
    'Expected Core Rules to anchor preset descriptions to neutral catalog.mjs definitions',
  );

  // Setup Mode must include an opt-in local scan offer and forbid reading outside <repo> without consent
  const setupModeSection =
    skillMd.match(/## Setup Mode[\s\S]*?(?=\n## |\s*$)/)?.[0] ?? '';
  for (const localPathHint of [
    '~/.claude',
    '~/.gemini',
    '~/.agents',
    '~/.codex',
    '~/.cursor',
  ]) {
    assert.ok(
      setupModeSection.includes(localPathHint),
      `Expected Setup Mode opt-in local scan to mention ${localPathHint}`,
    );
  }
  assert.match(
    setupModeSection,
    /outside\s+`<repo>`/i,
    'Expected Setup Mode to state the outside <repo> consent boundary explicitly',
  );
  assert.match(
    setupModeSection,
    /node\s+<skill-dir>\/scripts\/cli\.mjs\s+profiles\s+list\b/,
    'Expected Setup Mode to list saved profiles upfront',
  );
  assert.match(
    setupModeSection,
    /node\s+<skill-dir>\/scripts\/cli\.mjs\s+profiles\s+draft\b/,
    'Expected Setup Mode to build starter draft from a selected profile',
  );
  assert.match(
    setupModeSection,
    /providers\.issues\.projectHint/,
    'Expected Setup Mode profile fast path to confirm providers.issues.projectHint',
  );
  assert.match(
    setupModeSection,
    /node\s+<skill-dir>\/scripts\/cli\.mjs\s+profiles\s+match\b/,
    'Expected Setup Mode Stage 4 to check profiles match after apply',
  );
  assert.match(
    setupModeSection,
    /node\s+<skill-dir>\/scripts\/cli\.mjs\s+profiles\s+save\b/,
    'Expected Setup Mode Stage 4 to save new named profiles via cli.mjs profiles save',
  );

  // Reference JSON example in SKILL.md must validate and use neutral defaults
  const refJsonMatch = skillMd.match(
    /## `\.agents\/reporig\.json` Reference Example[\s\S]*?```json\n([\s\S]*?)\n```/,
  );
  assert.ok(refJsonMatch, 'Expected .agents/reporig.json Reference Example JSON block');
  const parsedExample = JSON.parse(refJsonMatch[1]);
  const validatedExample = validateConfig(parsedExample);
  assert.equal(
    validatedExample.valid,
    true,
    `Expected SKILL.md reference JSON to validate: ${validatedExample.errors.join('; ')}`,
  );
  assert.equal(parsedExample.reporigVersion, REPORIG_VERSION);
  assert.deepEqual(parsedExample.evaluatedUpgrades, []);
  assert.deepEqual(validatedExample.value.harnesses, []);
  assert.equal(validatedExample.value.sdlc.prGate, 'pr-with-test-plan');
  assert.equal(validatedExample.value.sdlc.writingStyle.noEmDashes, false);
  assert.equal(validatedExample.value.providers.issues.id, 'github-issues');
  assert.equal(validatedExample.value.providers.issues.includeCliFallback, false);
  assert.deepEqual(
    validatedExample.value.skills.packs.map((p) => p.source),
    ['obra/superpowers'],
  );

  // License compliance documentation across SKILL.md and reporig-audit/SKILL.md
  for (const token of [
    'catalogLicenseAdvisories',
    'thirdPartyNotices',
    'THIRD_PARTY_NOTICES.md',
    'drift:third-party-notices',
  ]) {
    assert.ok(
      skillMd.includes(token),
      `Expected skills/reporig/SKILL.md to document ${token}`,
    );
  }
  const auditSkillMd = fs.readFileSync(AUDIT_SKILL_MD_PATH, 'utf8');
  for (const token of ['licensing', 'missing-third-party-notices']) {
    assert.ok(
      auditSkillMd.includes(token),
      `Expected skills/reporig-audit/SKILL.md to document ${token}`,
    );
  }
});

test('Audit modes, 4-way post-audit menu, rubric separation, brownfield front door, and Audit-Managed Update Mode compliance', () => {
  const skillMd = fs.readFileSync(SKILL_MD_PATH, 'utf8');
  const auditSkillMd = fs.readFileSync(AUDIT_SKILL_MD_PATH, 'utf8');
  const readme = fs.readFileSync(README_MD_PATH, 'utf8');
  const archPath = path.join(REPO_ROOT, '.agents', 'references', 'architecture.md');
  const architecture = fs.readFileSync(archPath, 'utf8');

  // Shared audit contract in both SKILL.md and reporig-audit/SKILL.md
  for (const [label, doc] of [
    ['skills/reporig/SKILL.md', skillMd],
    ['skills/reporig-audit/SKILL.md', auditSkillMd],
  ]) {
    for (const token of [
      'apply-audit',
      'preset --mode audit',
      'references/audit-rubric.md',
      'Neutral Core',
      'Agentic Execution Advisories',
      '--dry-run',
      '--agents-md',
    ]) {
      assert.ok(
        doc.includes(token),
        `Expected ${label} to reference ${token}`,
      );
    }
    assert.match(
      doc,
      /Option 1[\s\S]*Option 2[\s\S]*Option 3[\s\S]*Option 4/,
      `Expected ${label} to present the 4-way post-audit menu`,
    );
    assert.match(
      doc,
      /self-vendor[\s\S]{0,140}reporig[\s\S]{0,80}reporig-audit/i,
      `Expected ${label} to disclose Option 2 self-vendoring of reporig and reporig-audit upfront`,
    );
    assert.match(
      doc,
      /read-only[\s\S]{0,160}inspection|inspection[\s\S]{0,160}read-only/i,
      `Expected ${label} to remain strictly read-only during inspection`,
    );
  }

  // Brownfield front-door pause in interactive Setup Mode
  const setupModeSection =
    skillMd.match(/## Setup Mode[\s\S]*?(?=\n## |\s*$)/)?.[0] ?? '';
  assert.match(
    setupModeSection,
    /brownfield\.hasFootprint[\s\S]{0,300}4-way/i,
    'Expected Setup Mode in SKILL.md to document brownfield front-door audit pause at the 4-way menu',
  );
  assert.match(
    setupModeSection,
    /greenfield/i,
    'Expected Setup Mode in SKILL.md to skip the audit pause on greenfield repos',
  );

  // Audit-Managed Update Mode and --ack-findings in SKILL.md
  const updateModeSection =
    skillMd.match(/## Update Mode[\s\S]*?(?=\n## |\s*$)/)?.[0] ?? '';
  assert.match(
    updateModeSection,
    /managementMode\s*===\s*"audit"/,
    'Expected Update Mode in SKILL.md to branch on managementMode === "audit"',
  );
  assert.match(
    updateModeSection,
    /rubric-update/,
    'Expected Update Mode in SKILL.md to document rubric-update handling',
  );
  assert.ok(
    updateModeSection.includes('--ack-findings'),
    'Expected Update Mode in SKILL.md to document --ack-findings',
  );
  assert.ok(
    updateModeSection.includes('--agents-md'),
    'Expected Update Mode in SKILL.md to document --agents-md for unfenced audit-mode edits',
  );
  assert.match(
    updateModeSection,
    /upgrade to full `reporig` setup/i,
    'Expected Audit-Managed Update Mode to offer upgrading to full reporig setup',
  );

  // README.md and architecture.md sync
  for (const token of [
    'audit-rubric.md',
    'rubric.mjs',
    'apply-audit',
    'preset --mode audit',
    'managementMode',
  ]) {
    assert.ok(
      architecture.includes(token),
      `Expected .agents/references/architecture.md to document ${token}`,
    );
  }
  for (const token of [
    'audit-rubric.md',
    'apply-audit',
    'preset --mode audit',
    '--agents-md',
    '--ack-findings',
    'managementMode',
    'Neutral Core',
    'Agentic Execution Advisories',
  ]) {
    assert.ok(
      readme.includes(token),
      `Expected README.md to document ${token}`,
    );
  }
});

test('Prose and secret hygiene: zero em dashes, zero spaced hyphens, and zero secret tokens across skill, docs, dogfooded files, and test suite', () => {
  const linearKeyPrefix = `lin_${'api_'}`;
  const ghTokenPrefix = `gh${'p_'}`;
  const ghPatPrefix = `github_${'pat_'}`;
  const glPatPrefix = `glpat${'-'}`;
  const skSecretRegex = new RegExp(`\\bsk-${'(?:proj-|ant-[A-Za-z0-9]+-)?[A-Za-z0-9]{20,}'}`);

  const checkedFiles = [
    SKILL_MD_PATH,
    AUDIT_SKILL_MD_PATH,
    README_MD_PATH,
    path.join(REPO_ROOT, 'RELEASING.md'),
    AGENTS_MD_PATH,
    CLAUDE_MD_PATH,
    REPORIG_JSON_PATH,
    path.join(REPO_ROOT, '.agents', 'references', 'architecture.md'),
    path.join(REPO_ROOT, '.agents', 'references', 'linear-cli-shim.md'),
    path.join(REPO_ROOT, '.agents', 'references', 'linear-cli.mjs'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'references', 'audit-rubric.md'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'rubric.mjs'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'audit.mjs'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'licenses.mjs'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'upgrades.mjs'),
    path.join(REPO_ROOT, 'tests', 'audit.test.mjs'),
    path.join(REPO_ROOT, 'tests', 'licenses.test.mjs'),
    path.join(REPO_ROOT, 'tests', 'upgrades.test.mjs'),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'specs',
      '2026-11-13-reporig-update-improvements-design.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'plans',
      '2026-11-13-reporig-update-improvements.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'specs',
      '2026-11-16-comprehensive-spine-and-craft-skills-design.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'plans',
      '2026-11-16-comprehensive-spine-and-craft-skills.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'specs',
      '2026-11-16-three-tier-progressive-disclosure-design.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'plans',
      '2026-11-17-three-tier-progressive-disclosure.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'specs',
      '2026-12-13-testbotpro-and-update-optional-packs-design.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'plans',
      '2026-12-13-testbotpro-and-update-optional-packs.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'specs',
      '2026-12-21-adversarial-zero-trust-pr-preset-design.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'plans',
      '2026-12-21-adversarial-zero-trust-pr-preset.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'specs',
      '2026-12-22-pr-green-then-test-upgrade-advisory-design.md',
    ),
    path.join(
      REPO_ROOT,
      'docs',
      'superpowers',
      'plans',
      '2026-12-22-pr-green-then-test-upgrade-advisory.md',
    ),
    SELF_TEST_PATH,
  ];

  for (const filePath of checkedFiles) {
    assert.equal(
      fs.existsSync(filePath),
      true,
      `Expected file to exist for hygiene check: ${filePath}`,
    );
    const text = fs.readFileSync(filePath, 'utf8');
    const relName = path.relative(REPO_ROOT, filePath);

    assert.equal(
      text.includes('\u2014'),
      false,
      `Found forbidden em dash in ${relName}`,
    );
    assert.equal(
      /\x20--?\x20/.test(text),
      false,
      `Found forbidden spaced hyphen in ${relName}`,
    );
    assert.equal(
      text.includes(linearKeyPrefix),
      false,
      `Found forbidden Linear token prefix in ${relName}`,
    );
    assert.equal(
      text.includes(ghTokenPrefix),
      false,
      `Found forbidden GitHub token prefix in ${relName}`,
    );
    assert.equal(
      text.includes(ghPatPrefix),
      false,
      `Found forbidden GitHub PAT prefix in ${relName}`,
    );
    assert.equal(
      text.includes(glPatPrefix),
      false,
      `Found forbidden GitLab token prefix in ${relName}`,
    );
    assert.equal(
      skSecretRegex.test(text),
      false,
      `Found forbidden secret key pattern in ${relName}`,
    );
  }
});
