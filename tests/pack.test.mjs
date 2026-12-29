import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF_PATH), '..');

function getPackedPaths() {
  const stdout = execFileSync('npm', ['pack', '--dry-run', '--json'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  const parsed = JSON.parse(stdout);
  const packEntry = Array.isArray(parsed) ? parsed[0] : Object.values(parsed ?? {})[0];
  assert.ok(packEntry && Array.isArray(packEntry.files), 'Expected npm pack JSON files array');
  return packEntry.files.map((file) => file.path);
}

const PACKED_PATHS = getPackedPaths();

test('npm pack --dry-run includes exact public files and excludes repo-internal directories', () => {
  const requiredPaths = [
    'package.json',
    'LICENSE',
    'README.md',
    'plugin.json',
    '.claude-plugin/plugin.json',
    'skills/reporig/SKILL.md',
    'skills/reporig-audit/SKILL.md',
    'skills/reporig/references/audit-rubric.md',
    'skills/reporig/scripts/audit.mjs',
    'skills/reporig/scripts/rubric.mjs',
    'skills/reporig/scripts/cli.mjs',
    'skills/reporig/scripts/profiles.mjs',
    'skills/reporig/scripts/upgrades.mjs',
    'skills/reporig/scripts/templates/linear-cli.mjs',
  ];
  for (const requiredPath of requiredPaths) {
    assert.ok(
      PACKED_PATHS.includes(requiredPath),
      `Expected packed tarball to include ${requiredPath}`,
    );
  }

  const forbiddenPrefixes = [
    'tests/',
    'docs/',
    '.agents/',
    '.github/',
    '.superpowers/',
  ];
  for (const packedPath of PACKED_PATHS) {
    for (const prefix of forbiddenPrefixes) {
      assert.equal(
        packedPath.startsWith(prefix),
        false,
        `Unexpected repo-internal file in npm tarball: ${packedPath}`,
      );
    }
  }
});

test('bin.reporig points to an executable Node ESM entrypoint documented in README.md', () => {
  const pkgRaw = fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8');
  const pkg = JSON.parse(pkgRaw);
  assert.ok(pkg.bin && typeof pkg.bin.reporig === 'string', 'Expected package.json bin.reporig');
  assert.equal(
    pkg.bin.reporig.startsWith('./'),
    false,
    'bin.reporig must omit leading ./ so npm publish does not emit normalization warnings',
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reporig-pkg-fix-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'package.json'), pkgRaw, 'utf8');
    const stubBin = path.join(tmpDir, pkg.bin.reporig);
    fs.mkdirSync(path.dirname(stubBin), { recursive: true });
    fs.writeFileSync(stubBin, '#!/usr/bin/env node\n', { mode: 0o755 });
    execFileSync('npm', ['pkg', 'fix'], { cwd: tmpDir, encoding: 'utf8', timeout: 15000 });
    assert.equal(
      fs.readFileSync(path.join(tmpDir, 'package.json'), 'utf8'),
      pkgRaw,
      'Expected npm pkg fix to make zero modifications to package.json',
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const normalizedBinRel = pkg.bin.reporig.replace(/^\.\//, '');
  assert.ok(
    PACKED_PATHS.includes(normalizedBinRel),
    `Expected bin.reporig (${normalizedBinRel}) to be included in packed tarball`,
  );

  const binAbsPath = path.join(REPO_ROOT, normalizedBinRel);
  const binContent = fs.readFileSync(binAbsPath, 'utf8');
  assert.ok(
    binContent.startsWith('#!/usr/bin/env node\n'),
    'Expected bin.reporig to start with #!/usr/bin/env node shebang',
  );
  const stat = fs.statSync(binAbsPath);
  assert.notEqual(stat.mode & 0o100, 0, 'Expected bin.reporig to have owner execute permission');

  const inspectOut = execFileSync(process.execPath, [binAbsPath, 'inspect', '--cwd', REPO_ROOT], {
    encoding: 'utf8',
    timeout: 15000,
  });
  const parsedInspect = JSON.parse(inspectOut);
  assert.equal(parsedInspect.mode, 'update');

  const catalogContent = fs.readFileSync(
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'catalog.mjs'),
    'utf8',
  );
  assert.match(
    catalogContent,
    /^export const REPORIG_VERSION = '\d+\.\d+\.\d+'; \/\/ x-release-please-version$/m,
    'Expected REPORIG_VERSION line in catalog.mjs to carry // x-release-please-version marker',
  );

  const readmeContent = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
  assert.match(readmeContent, /npx reporig\b/, 'Expected README.md to document npx reporig');

  for (const checkPath of [
    path.join(REPO_ROOT, 'LICENSE'),
    SELF_PATH,
    path.join(REPO_ROOT, 'tests', 'upgrades.test.mjs'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'upgrades.mjs'),
    path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'audit.mjs'),
  ]) {
    assert.equal(fs.existsSync(checkPath), true, `Expected file to exist: ${checkPath}`);
    const text = fs.readFileSync(checkPath, 'utf8');
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${checkPath}`);
    assert.equal(/\x20--?\x20/.test(text), false, `Found spaced hyphen in ${checkPath}`);
  }
});
