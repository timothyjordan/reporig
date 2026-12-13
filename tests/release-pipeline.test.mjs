import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectRepo } from '../skills/reporig/scripts/inspect.mjs';

import { validateConfig } from '../skills/reporig/scripts/schema.mjs';

const SELF_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF_PATH), '..');

function applyReleasePleaseGenericUpdate(content, nextVersion) {
  const semverPattern = /\b\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\b/g;
  const lines = content.split('\n');
  let inBlock = false;
  let updatedCount = 0;

  const nextLines = lines.map((line) => {
    if (line.includes('x-release-please-start-version')) {
      inBlock = true;
      return line;
    }
    if (line.includes('x-release-please-end')) {
      inBlock = false;
      return line;
    }
    if (inBlock || line.includes('x-release-please-version')) {
      return line.replace(semverPattern, () => {
        updatedCount += 1;
        return nextVersion;
      });
    }
    return line;
  });

  assert.equal(inBlock, false, 'Unclosed x-release-please-start-version block');
  return { content: nextLines.join('\n'), updatedCount };
}

test('release-please-config.json and .release-please-manifest.json keep all version surfaces aligned without draft releases', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  const manifest = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, '.release-please-manifest.json'), 'utf8'),
  );
  const config = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'release-please-config.json'), 'utf8'),
  );

  assert.equal(manifest['.'], pkg.version);
  assert.equal(config['release-type'], 'node');
  assert.equal(config['bootstrap-sha'], '11ff347c16319b756c42e559522f89f0920cda61');
  assert.equal(config['bump-minor-pre-major'], true);
  assert.equal(config['bump-patch-for-minor-pre-major'], true);
  assert.equal(config['include-component-in-tag'], false);
  assert.equal(config['include-v-in-tag'], true);
  assert.notEqual(config.draft, true);
  assert.ok(config.packages && config.packages['.']);
  assert.notEqual(config.packages['.'].draft, true);
  assert.equal(config.packages['.']['package-name'], 'reporig');

  const extraFiles = config.packages['.']['extra-files'];
  assert.ok(Array.isArray(extraFiles));
  assert.deepEqual(extraFiles, [
    { type: 'json', path: 'plugin.json', jsonpath: '$.version' },
    { type: 'json', path: '.claude-plugin/plugin.json', jsonpath: '$.version' },
    { type: 'json', path: '.agents/reporig.json', jsonpath: '$.reporigVersion' },
    { type: 'generic', path: 'skills/reporig/scripts/catalog.mjs' },
    { type: 'generic', path: 'skills/reporig/SKILL.md' },
    { type: 'generic', path: '.agents/skills/reporig/scripts/catalog.mjs' },
    { type: 'generic', path: '.agents/skills/reporig/SKILL.md' },
    { type: 'generic', path: 'site/src/data/reporig-meta.mjs' },
  ]);

  const nextVersion = '9.9.9';
  for (const entry of extraFiles) {
    const absTarget = path.join(REPO_ROOT, entry.path);
    assert.equal(fs.existsSync(absTarget), true, `Missing extra-file target: ${entry.path}`);
    const raw = fs.readFileSync(absTarget, 'utf8');

    if (entry.type === 'json') {
      assert.match(entry.jsonpath, /^\$\.[A-Za-z0-9_]+$/);
      const key = entry.jsonpath.slice(2);
      const parsed = JSON.parse(raw);
      assert.equal(
        parsed[key],
        pkg.version,
        `Expected ${entry.path} (${entry.jsonpath}) to match package.json version`,
      );
    } else if (entry.type === 'generic') {
      const simulated = applyReleasePleaseGenericUpdate(raw, nextVersion);
      assert.equal(
        simulated.updatedCount,
        1,
        `Expected exactly 1 release-please version replacement in ${entry.path}, got ${simulated.updatedCount}`,
      );
      assert.equal(
        raw.includes(pkg.version),
        true,
        `Expected ${entry.path} to contain current version ${pkg.version}`,
      );

      if (entry.path.endsWith('/SKILL.md')) {
        const refJsonMatch = simulated.content.match(
          /## `\.agents\/reporig\.json` Reference Example[\s\S]*?```json\n([\s\S]*?)\n```/,
        );
        assert.ok(refJsonMatch, `Expected Reference Example JSON block in ${entry.path}`);
        const parsedExample = JSON.parse(refJsonMatch[1]);
        const validated = validateConfig(parsedExample);
        assert.equal(validated.valid, true, `Expected bumped ${entry.path} JSON block to validate`);
        assert.equal(parsedExample.reporigVersion, nextVersion);
      }
    }
  }
});

test('ci.yml and release.yml enforce Node 20 CI floor, Node 24 OIDC Trusted Publishing, workflow_dispatch escape hatch, and public-repo provenance attestations', async () => {
  const ciYaml = fs.readFileSync(
    path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'),
    'utf8',
  );
  assert.match(ciYaml, /\bpush:\s*\n\s*branches:\s*\[main\]/);
  assert.match(ciYaml, /\bpull_request:/);
  assert.match(ciYaml, /node-version:\s*['"]?20['"]?/);
  assert.match(ciYaml, /\brun:\s*npm test\b/);

  const releaseYaml = fs.readFileSync(
    path.join(REPO_ROOT, '.github', 'workflows', 'release.yml'),
    'utf8',
  );
  assert.match(releaseYaml, /\bpush:\s*\n\s*branches:\s*\[main\]/);
  assert.match(releaseYaml, /\bworkflow_dispatch:/);
  assert.match(releaseYaml, /googleapis\/release-please-action@v5/);
  assert.match(releaseYaml, /id-token:\s*write/);
  assert.match(releaseYaml, /registry-url:\s*['"]https:\/\/registry\.npmjs\.org['"]/);
  assert.match(releaseYaml, /node-version:\s*['"]?24['"]?/);
  assert.match(releaseYaml, /\brun:\s*npm test\b/);
  assert.match(releaseYaml, /\brun:\s*npm publish --provenance --access public\b/);

  assert.equal(releaseYaml.includes('NPM_TOKEN'), false, 'release.yml must not use NPM_TOKEN');
  assert.equal(
    /npm install -g npm/.test(releaseYaml),
    false,
    'release.yml must rely on Node 24 bundled npm rather than npm install -g npm',
  );
  assert.equal(
    /currently a private/i.test(releaseYaml),
    false,
    'release.yml must not retain stale private-repo comments after enabling --provenance',
  );

  const inspection = await inspectRepo(REPO_ROOT);
  assert.equal(inspection.ciProvider, 'github-actions');
  assert.equal(inspection.currentConfig.providers.ci.id, 'github-actions');
});

test('RELEASING.md, workflows, and release configs obey prose and secret hygiene', () => {
  const releasingPath = path.join(REPO_ROOT, 'RELEASING.md');
  const releasingText = fs.readFileSync(releasingPath, 'utf8');

  assert.match(releasingText, /npmjs\.com/);
  assert.match(releasingText, /timothyjordan\/reporig/);
  assert.match(releasingText, /release\.yml/);
  assert.match(releasingText, /workflow_dispatch/);
  assert.match(releasingText, /--provenance/);
  assert.match(releasingText, /bump-patch-for-minor-pre-major/);
  assert.match(releasingText, /Allow GitHub Actions to create and approve pull requests/);
  assert.match(releasingText, /git tag v0\.1\.0/);
  assert.match(releasingText, /\.agents\/reporig\.json/);
  assert.match(releasingText, /skills\/reporig\/SKILL\.md/);
  assert.match(releasingText, /site\/src\/data\/reporig-meta\.mjs/);

  const strictFiles = [
    releasingPath,
    path.join(REPO_ROOT, 'release-please-config.json'),
    path.join(REPO_ROOT, '.release-please-manifest.json'),
    SELF_PATH,
  ];
  for (const filePath of strictFiles) {
    const text = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(REPO_ROOT, filePath);
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${rel}`);
    assert.equal(/\x20--?\x20/.test(text), false, `Found spaced hyphen in ${rel}`);
  }

  const yamlFiles = [
    path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'),
    path.join(REPO_ROOT, '.github', 'workflows', 'release.yml'),
  ];
  for (const filePath of yamlFiles) {
    const text = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(REPO_ROOT, filePath);
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${rel}`);
    for (const [idx, line] of text.split('\n').entries()) {
      const stripped = line.replace(/^\s*-\s+/, '');
      assert.equal(
        /\x20-\x20/.test(stripped),
        false,
        `Found spaced hyphen in ${rel}:${idx + 1}: ${line}`,
      );
    }
  }
});
