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

test('built landing page has semantic landmarks, nav anchors, GitHub link, and zero tracking scripts', () => {
  const html = fs.readFileSync(path.join(SITE_DIR, 'dist', 'index.html'), 'utf8');
  assert.match(html, /<header\b/);
  assert.match(html, /<nav\b/);
  assert.match(html, /<main\b/);
  assert.match(html, /skip-link|Skip to content/i);
  for (const anchor of ['#why-vendor', '#how-it-works', '#harnesses', '#packs', '#quickstart']) {
    assert.ok(html.includes(`href="${anchor}"`), `Missing nav anchor ${anchor}`);
  }
  assert.ok(html.includes('https://github.com/timothyjordan/reporig'), 'Missing GitHub repository link');

  for (const tracker of ['gtag', 'plausible', 'posthog', 'segment.com', 'googletagmanager']) {
    assert.equal(html.toLowerCase().includes(tracker), false, `Unexpected tracking script: ${tracker}`);
  }
});

test('global.css enforces reduced motion and keyboard focus-visible styles', () => {
  const css = fs.readFileSync(path.join(SITE_DIR, 'src', 'styles', 'global.css'), 'utf8');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /:focus-visible/);
});

test('hero renders live version, copyable install commands, looping video bezel, and valid SVG poster', () => {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  const html = fs.readFileSync(path.join(SITE_DIR, 'dist', 'index.html'), 'utf8');

  assert.ok(html.includes(`v${rootPkg.version}`), `Expected hero to render v${rootPkg.version}`);
  assert.ok(html.includes('npx skills add timothyjordan/reporig'), 'Missing skill install command');
  assert.ok(html.includes('npx reporig inspect --cwd .'), 'Missing direct CLI command');
  assert.match(html, /aria-label="Copy install command"/);

  assert.match(html, /<video\b[^>]*autoplay[^>]*loop[^>]*muted[^>]*playsinline[^>]*poster="\/media\/demo-poster\.svg"/s);
  assert.ok(html.includes('src="/media/demo.webm"'), 'Missing demo.webm video source');
  assert.ok(html.includes('src="/media/demo.mp4"'), 'Missing demo.mp4 video source');
  assert.match(html, /data-video-toggle/);
  assert.match(html, /data-video-restart/);

  const posterSvg = fs.readFileSync(path.join(SITE_DIR, 'public', 'media', 'demo-poster.svg'), 'utf8');
  assert.match(posterSvg, /^<svg\b/i);
  assert.ok(posterSvg.includes('/reporig'), 'Expected demo-poster.svg to preview /reporig');
});
