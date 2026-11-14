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

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

const SKILL_MD_PATH = path.join(REPO_ROOT, 'skills', 'reporig', 'SKILL.md');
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

test('skills/reporig/SKILL.md enforces <skill-dir>/scripts/cli.mjs invocation and fence integrity', () => {
  const content = fs.readFileSync(SKILL_MD_PATH, 'utf8');

  assert.match(content, /<skill-dir>/);
  assert.match(content, /\.agents\/skills\/reporig/);

  for (const subcommand of [
    'inspect',
    'preset',
    'validate',
    'apply',
    'check-upgrades',
    'draft-upgrades',
    'ack-upgrades',
    'check-updates',
    'update-skills',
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
  for (const modeToken of ['"setup"', '"update"', '"invalid-config"', '/reporig reset']) {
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

  // Stage 3 harnesses, providers, custom write-ins, and issueCadence reconciliation
  for (const harness of [
    'claude-code',
    'antigravity',
    'codex',
    'cursor',
    'github-copilot',
  ]) {
    assert.ok(content.includes(harness), `Expected harness ${harness}`);
  }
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
});

test('Repository self-dogfooding artifacts and README.md are valid, fenced, and byte-for-byte consistent', async () => {
  for (const requiredPath of [
    AGENTS_MD_PATH,
    CLAUDE_MD_PATH,
    REPORIG_JSON_PATH,
    README_MD_PATH,
    path.join(REPO_ROOT, '.agents', 'references', 'linear-antigravity-shim.md'),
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

  assert.equal(cfg.project.name, 'reporig');
  assert.equal(cfg.project.packageManager, 'npm');
  assert.equal(cfg.project.commands.install, 'npm install');
  assert.equal(cfg.project.commands.testUnit, 'npm test');
  assert.deepEqual(cfg.harnesses, [
    'claude-code',
    'antigravity',
    'codex',
    'cursor',
  ]);
  assert.equal(cfg.sdlc.preset, 'adversarial-zero-trust');
  assert.equal(cfg.sdlc.prGate, 'local-test-before-pr');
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
  assert.equal(cfg.providers.ci.id, 'github-actions');
  assert.equal(cfg.providers.specs.id, 'in-repo');
  assert.equal(cfg.providers.specs.specsDir, 'docs/superpowers/specs');
  assert.equal(cfg.providers.specs.plansDir, 'docs/superpowers/plans');
  assert.deepEqual(
    cfg.skills.packs.map((p) => p.source),
    ['obra/superpowers'],
  );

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
  for (const subcommand of [
    'inspect',
    'preset',
    'validate',
    'apply',
    'check-upgrades',
    'draft-upgrades',
    'ack-upgrades',
    'check-updates',
    'update-skills',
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
});

test('skills/reporig/SKILL.md and README.md stay neutral, omit testbotpro and em-dash setup callouts, and gate local file scanning on opt-in', () => {
  const skillMd = fs.readFileSync(SKILL_MD_PATH, 'utf8');
  const readme = fs.readFileSync(README_MD_PATH, 'utf8');

  assert.equal(
    /testbotpro/i.test(skillMd),
    false,
    'Expected skills/reporig/SKILL.md not to hardcode testbotpro',
  );
  assert.equal(
    /testbotpro/i.test(readme),
    false,
    'Expected README.md not to hardcode testbotpro',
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
  assert.deepEqual(validatedExample.value.harnesses, ['claude-code']);
  assert.equal(validatedExample.value.sdlc.prGate, 'pr-with-test-plan');
  assert.equal(validatedExample.value.sdlc.writingStyle.noEmDashes, false);
  assert.equal(validatedExample.value.providers.issues.id, 'github-issues');
  assert.deepEqual(
    validatedExample.value.skills.packs.map((p) => p.source),
    ['obra/superpowers'],
  );
});

test('Prose and secret hygiene: zero em dashes, zero spaced hyphens, and zero secret tokens across skill, docs, dogfooded files, and test suite', () => {
  const linearKeyPrefix = `lin_${'api_'}`;
  const ghTokenPrefix = `gh${'p_'}`;
  const ghPatPrefix = `github_${'pat_'}`;
  const glPatPrefix = `glpat${'-'}`;
  const skSecretRegex = new RegExp(`\\bsk-${'(?:proj-|ant-[A-Za-z0-9]+-)?[A-Za-z0-9]{20,}'}`);

  const checkedFiles = [
    SKILL_MD_PATH,
    README_MD_PATH,
    path.join(REPO_ROOT, 'RELEASING.md'),
    AGENTS_MD_PATH,
    CLAUDE_MD_PATH,
    REPORIG_JSON_PATH,
    path.join(REPO_ROOT, '.agents', 'references', 'linear-antigravity-shim.md'),
    path.join(REPO_ROOT, '.agents', 'references', 'linear-cli.mjs'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'upgrades.mjs'),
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
