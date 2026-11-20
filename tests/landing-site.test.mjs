import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SELF_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SELF_PATH), '..');
const SITE_DIR = path.join(REPO_ROOT, 'site');

test('site/ package, lockfile, Astro config, and Cloudflare _headers are configured', () => {
  const pkgPath = path.join(SITE_DIR, 'package.json');
  assert.equal(fs.existsSync(pkgPath), true, 'Missing site/package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  assert.ok(pkg.dependencies?.astro || pkg.devDependencies?.astro, 'Expected astro dependency in site/package.json');
  assert.equal(typeof pkg.scripts?.dev, 'string');
  assert.equal(typeof pkg.scripts?.build, 'string');
  assert.equal(typeof pkg.scripts?.preview, 'string');

  assert.equal(
    fs.existsSync(path.join(SITE_DIR, 'package-lock.json')),
    true,
    'Missing committed site/package-lock.json for deterministic npm ci',
  );

  const astroConfig = fs.readFileSync(path.join(SITE_DIR, 'astro.config.mjs'), 'utf8');
  assert.match(astroConfig, /https:\/\/reporig\.dev/);
  assert.match(astroConfig, /output:\s*['"]static['"]/);

  const headers = fs.readFileSync(path.join(SITE_DIR, 'public', '_headers'), 'utf8');
  assert.match(headers, /X-Content-Type-Options:\s*nosniff/);
  assert.match(headers, /Referrer-Policy:/);
});

test('getReporigVersion reads root package.json and falls back safely when missing', async () => {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  const mod = await import('../site/src/data/reporig-meta.mjs');
  assert.equal(mod.getReporigVersion(), rootPkg.version);

  const fallback = mod.getReporigVersion('/nonexistent/reporig-package.json');
  assert.match(fallback, /^\d+\.\d+\.\d+/);
});

test('npm pack excludes all site/ files from the published npm tarball', () => {
  const raw = execFileSync('npm', ['pack', '--dry-run', '--json'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  const parsed = JSON.parse(raw);
  const files = parsed[0]?.files ?? [];
  const leaked = files.filter((entry) => entry.path.startsWith('site/'));
  assert.deepEqual(leaked, [], `Unexpected site/ files in npm tarball: ${JSON.stringify(leaked)}`);
});
