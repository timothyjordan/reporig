import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditRepo } from '../skills/reporig/scripts/audit.mjs';

const SELF_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF_PATH), '..');

const COMMUNITY_DOCS = [
  'CONTRIBUTING.md',
  'GOVERNANCE.md',
  'SECURITY.md',
  'CODE_OF_CONDUCT.md',
  'SUPPORT.md',
];

const SPEC_AND_PLAN_DOCS = [
  'docs/superpowers/specs/2026-12-12-open-source-readiness-design.md',
  'docs/superpowers/plans/2026-12-12-open-source-readiness.md',
];

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function assertProseHygiene(relPath, content) {
  assert.equal(content.includes('\u2014'), false, `Found em dash in ${relPath}`);
  for (const [idx, line] of content.split('\n').entries()) {
    const stripped = line.replace(/^\s*-\s+/, '');
    assert.equal(
      /\x20--?\x20/.test(stripped),
      false,
      `Found spaced hyphen in ${relPath}:${idx + 1}: ${line}`,
    );
  }
}

test('core open-source governance and community docs exist with required sections and no emails', () => {
  for (const relPath of COMMUNITY_DOCS) {
    const absPath = path.join(REPO_ROOT, relPath);
    assert.equal(fs.existsSync(absPath), true, `Missing required community file: ${relPath}`);
    const content = fs.readFileSync(absPath, 'utf8');
    assert.ok(content.trim().length > 100, `Expected substantive content in ${relPath}`);
    assertProseHygiene(relPath, content);
  }

  const contributing = readRepoFile('CONTRIBUTING.md');
  assert.match(contributing, /GitHub Issues/i);
  assert.match(contributing, /Linear/);
  assert.match(contributing, /Conventional Commits/);
  assert.match(contributing, /Apache License 2\.0/);
  assert.match(contributing, /npm test/);

  const governance = readRepoFile('GOVERNANCE.md');
  assert.match(governance, /@timothyjordan/);
  assert.match(governance, /CODEOWNERS/);
  assert.match(governance, /Apache License 2\.0/);

  const security = readRepoFile('SECURITY.md');
  assert.match(security, /https:\/\/github\.com\/timothyjordan\/reporig\/security\/advisories\/new/);
  assert.match(security, /Do not open a public GitHub issue/i);

  const coc = readRepoFile('CODE_OF_CONDUCT.md');
  assert.match(coc, /Contributor Covenant/);
  assert.match(coc, /https:\/\/github\.com\/timothyjordan\/reporig\/security\/advisories\/new/);
  assert.match(coc, /\[Code of Conduct\]/);

  const support = readRepoFile('SUPPORT.md');
  assert.match(support, /bug_report\.yml/);
  assert.match(support, /feature_request\.yml/);
  assert.match(support, /skill_pack_request\.yml/);
  assert.match(support, /security\/advisories\/new/);

  const emailPattern = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
  for (const relPath of ['CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md']) {
    assert.equal(
      emailPattern.test(readRepoFile(relPath)),
      false,
      `Expected no email address in ${relPath}`,
    );
  }
});

test('README.md and AGENTS.md link open-source docs and keep reporig self-audit green', async () => {
  const readme = readRepoFile('README.md');
  for (const relPath of [...COMMUNITY_DOCS, 'LICENSE', '.agents/THIRD_PARTY_NOTICES.md']) {
    assert.equal(readme.includes(relPath), true, `Expected README.md to link ${relPath}`);
  }

  const agentsMd = readRepoFile('AGENTS.md');
  assert.equal(agentsMd.includes('CONTRIBUTING.md'), true, 'Expected AGENTS.md to reference CONTRIBUTING.md');

  for (const relPath of [...SPEC_AND_PLAN_DOCS, 'tests/oss-community.test.mjs']) {
    assertProseHygiene(relPath, readRepoFile(relPath));
  }

  const audit = await auditRepo(REPO_ROOT);
  assert.deepEqual(audit.tier1.pointers.brokenPointers, []);
  assert.deepEqual(audit.tier1.pointers.unindexedDocs, []);
  assert.ok(audit.tier1.agentsMd.totalLines <= 100, `Expected AGENTS.md <= 100 lines, got ${audit.tier1.agentsMd.totalLines}`);
  assert.ok(audit.tier1.agentsMd.managedLines <= 85, `Expected managed block <= 85 lines, got ${audit.tier1.agentsMd.managedLines}`);
});

test('GitHub issue forms, PR template, CODEOWNERS, and dependabot.yml exist and obey repo conventions', () => {
  const githubFiles = [
    '.github/ISSUE_TEMPLATE/bug_report.yml',
    '.github/ISSUE_TEMPLATE/feature_request.yml',
    '.github/ISSUE_TEMPLATE/skill_pack_request.yml',
    '.github/ISSUE_TEMPLATE/config.yml',
    '.github/PULL_REQUEST_TEMPLATE.md',
    '.github/CODEOWNERS',
    '.github/dependabot.yml',
  ];

  for (const relPath of githubFiles) {
    const absPath = path.join(REPO_ROOT, relPath);
    assert.equal(fs.existsSync(absPath), true, `Missing required GitHub file: ${relPath}`);
    assertProseHygiene(relPath, fs.readFileSync(absPath, 'utf8'));
  }

  const bugForm = readRepoFile('.github/ISSUE_TEMPLATE/bug_report.yml');
  assert.match(bugForm, /^name:\s+Bug report/m);
  assert.match(bugForm, /security\/advisories\/new/);
  assert.equal(bugForm.includes('reporig --version'), false, 'bug_report.yml must not reference unsupported --version flag');
  assert.match(bugForm, /currentConfig\.reporigVersion/);

  const featureForm = readRepoFile('.github/ISSUE_TEMPLATE/feature_request.yml');
  assert.match(featureForm, /^name:\s+Feature request/m);

  const packForm = readRepoFile('.github/ISSUE_TEMPLATE/skill_pack_request.yml');
  assert.match(packForm, /^name:\s+Curated skill pack request/m);
  assert.match(packForm, /MIT, Apache-2\.0, BSD, or ISC/);

  const configYml = readRepoFile('.github/ISSUE_TEMPLATE/config.yml');
  assert.match(configYml, /blank_issues_enabled:\s*false/);
  assert.match(configYml, /security\/advisories\/new/);

  const prTemplate = readRepoFile('.github/PULL_REQUEST_TEMPLATE.md');
  assert.match(prTemplate, /Conventional Commits/);
  assert.match(prTemplate, /npm test/);

  const codeowners = readRepoFile('.github/CODEOWNERS');
  assert.match(codeowners, /^\*\s+@timothyjordan\s*$/m);

  const dependabot = readRepoFile('.github/dependabot.yml');
  assert.match(dependabot, /package-ecosystem:\s*"github-actions"/);
  assert.match(dependabot, /package-ecosystem:\s*"npm"/);
  assert.match(dependabot, /directory:\s*"\/site"/);
});

