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

function readBuiltHtml(t) {
  const distIndex = path.join(SITE_DIR, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    if (process.env.REQUIRE_SITE_DIST === '1') {
      assert.fail(`Missing built landing page at ${distIndex}`);
    }
    t.skip('site/dist/index.html not built (run cd site && npm ci && npm run build)');
    return null;
  }
  return fs.readFileSync(distIndex, 'utf8');
}

test('built landing page has semantic landmarks, nav anchors, GitHub link, and zero tracking scripts', (t) => {
  const html = readBuiltHtml(t);
  if (!html) return;
  assert.match(html, /<header\b/);
  assert.match(html, /<nav\b/);
  assert.match(html, /<main\b/);
  assert.match(html, /skip-link|Skip to content/i);
  for (const anchor of ['#in-the-repo', '#how-it-works', '#harnesses', '#packs', '#quickstart']) {
    assert.ok(html.includes(`href="${anchor}"`), `Missing nav/header anchor ${anchor}`);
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

test('hero renders updated headline, top quickstart window, looping video bezel, and valid SVG poster', (t) => {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  const html = readBuiltHtml(t);
  if (!html) return;

  assert.ok(
    html.includes('Rig your repo once and every contributor gets the same setup.'),
    'Missing updated hero headline',
  );
  assert.equal(
    html.includes('0 runtime deps'),
    false,
    'Expected hero release-spec line (v0.1.2 · Node 20+ · 0 runtime deps · Apache-2.0) to be removed',
  );
  assert.ok(html.includes(`v${rootPkg.version}`), `Expected footer to still render v${rootPkg.version}`);

  assert.ok(html.includes('id="quickstart"'), 'Expected top quickstart box to carry id="quickstart"');
  assert.match(html, />\s*Skill\s*<\/button>/);
  assert.match(html, />\s*CLI\s*<\/button>/);
  assert.equal(html.includes('Skill Install'), false, 'Expected Skill Install label to be shortened to Skill');
  assert.equal(html.includes('Direct CLI'), false, 'Expected Direct CLI label to be shortened to CLI');
  assert.match(
    html,
    /Run the skill or the CLI, answer a few questions, commit the changes, and you(?:'|&#39;)re done\./,
    'Missing updated quickstart copy in hero window',
  );
  assert.ok(html.includes('npx skills add timothyjordan/reporig'), 'Missing skill install command');
  assert.ok(html.includes('npx reporig inspect --cwd .'), 'Missing CLI command');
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

test('landing page renders updated section headings, progressive disclosure layout, and plain-English prose', (t) => {
  const html = readBuiltHtml(t);
  if (!html) return;

  for (const id of ['in-the-repo', 'how-it-works', 'harnesses', 'packs', 'quickstart']) {
    assert.ok(html.includes(`id="${id}"`), `Missing id="${id}"`);
  }
  assert.equal(
    html.includes('Ready to cast off in three steps'),
    false,
    'Expected duplicate bottom quickstart section to be removed',
  );
  assert.match(html, /<footer\b/);

  assert.ok(html.includes('Three-Tier Progressive Disclosure'), 'Missing Three-Tier Progressive Disclosure heading');
  assert.ok(
    html.includes('structures your repository with tiered progressive disclosure and verifies it with'),
    'Missing updated progressive disclosure lead sentence',
  );
  assert.ok(html.includes('Zero-trust patterns'), 'Missing Zero-trust patterns heading');
  assert.ok(html.includes('One rig, any agent'), 'Missing One rig, any agent heading');
  assert.equal(html.includes('byte-for-byte'), false, 'Expected extraneous byte-for-byte phrasing to be removed');
  assert.equal(html.includes('Onboard in the repo, not left at the dock'), false, 'Expected metaphor-heavy heading to be replaced');

  // Budget gauge should appear before the interactive tier buttons/panels
  const gaugeIdx = html.indexOf('budget-gauge');
  const workspaceIdx = html.indexOf('data-tier-explorer');
  assert.ok(gaugeIdx > 0 && workspaceIdx > gaugeIdx, 'Expected budget-gauge to appear above the tier buttons and changing panel');

  for (const harness of ['Claude Code', 'Antigravity', 'Codex', 'Cursor', 'GitHub Copilot']) {
    assert.ok(html.includes(harness), `Missing harness: ${harness}`);
  }
  for (const artifact of ['.agents/reporig.json', '.agents/skills/', 'AGENTS.md', 'CLAUDE.md', '.claude/skills']) {
    assert.ok(html.includes(artifact), `Missing repo artifact: ${artifact}`);
  }

  assert.match(html, /100/);
  assert.match(html, /130/);
  assert.ok(html.includes('/reporig-audit'), 'Missing /reporig-audit callout');
  for (const tier of ['Always', 'Ask First', 'Never']) {
    assert.ok(html.toLowerCase().includes(tier.toLowerCase()), `Missing autonomy tier: ${tier}`);
  }
  for (const spine of [
    'obra/superpowers',
    'mattpocock/skills',
    'addyosmani/agent-skills',
    'EveryInc/compound-engineering-plugin',
    'garrytan/gstack',
  ]) {
    assert.ok(html.includes(spine), `Missing curated spine: ${spine}`);
  }

  const visibleText = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  assert.equal(visibleText.includes('\u2014'), false, 'Found forbidden em dash in visible landing copy');
  assert.equal(/\x20-\x20/.test(visibleText), false, 'Found forbidden spaced hyphen in visible landing copy');
});

test('record-demo.sh passes bash syntax check, documents flags, fails fast on missing tools, and pairs with demo.tape', () => {
  const scriptPath = path.join(SITE_DIR, 'scripts', 'record-demo.sh');
  const tapePath = path.join(SITE_DIR, 'scripts', 'demo.tape');

  assert.equal(fs.existsSync(scriptPath), true, 'Missing site/scripts/record-demo.sh');
  const mode = fs.statSync(scriptPath).mode;
  assert.ok((mode & 0o111) !== 0, 'Expected site/scripts/record-demo.sh to be executable');

  execFileSync('bash', ['-n', scriptPath], { cwd: REPO_ROOT });

  const helpOut = execFileSync(scriptPath, ['--help'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.match(helpOut, /--mode live/);
  assert.match(helpOut, /--mode cli/);
  assert.match(helpOut, /--local-source/);

  let failed = false;
  let stderr = '';
  try {
    execFileSync(scriptPath, ['--mode', 'cli'], {
      cwd: REPO_ROOT,
      env: { PATH: '/usr/bin:/bin', HOME: process.env.HOME || '/tmp' },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    failed = true;
    stderr = String(err.stderr || '') + String(err.stdout || '');
  }
  assert.equal(failed, true, 'Expected --mode cli to exit non-zero when vhs is unavailable');
  assert.match(stderr, /brew install vhs/i);

  const tape = fs.readFileSync(tapePath, 'utf8');
  assert.ok(tape.includes('#0E1D2F'), 'Expected demo.tape to use hull-navy #0E1D2F background');
  assert.ok(tape.includes('demo.webm') || tape.includes('demo.mp4'), 'Expected demo.tape to output demo media');
});

test('Tier 3 landing-page-demo runbook, AGENTS.md pointer, and CI site job are wired cleanly', () => {
  const runbookPath = path.join(REPO_ROOT, '.agents', 'references', 'landing-page-demo.md');
  assert.equal(fs.existsSync(runbookPath), true, 'Missing .agents/references/landing-page-demo.md');
  const runbook = fs.readFileSync(runbookPath, 'utf8');
  assert.ok(runbook.includes('site/scripts/record-demo.sh'), 'Runbook must reference record-demo.sh');
  assert.ok(runbook.includes('site/public/media/'), 'Runbook must reference site/public/media/');
  assert.match(runbook, /re-record|regenerate/i);
  assert.equal(runbook.includes('\u2014'), false, 'Found em dash in landing-page-demo.md');
  assert.equal(/\x20-\x20/.test(runbook), false, 'Found spaced hyphen in landing-page-demo.md');

  const agentsMd = fs.readFileSync(path.join(REPO_ROOT, 'AGENTS.md'), 'utf8');
  const fenceStart = agentsMd.indexOf('\n<!-- reporig:start -->');
  assert.ok(fenceStart > 0);
  const topSection = agentsMd.slice(0, fenceStart);
  assert.ok(
    topSection.includes('.agents/references/landing-page-demo.md'),
    'Expected AGENTS.md Context map above fence to point to .agents/references/landing-page-demo.md',
  );

  const ciYaml = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(ciYaml, /working-directory:\s*site/);
  assert.match(ciYaml, /npm ci/);
  assert.match(ciYaml, /npm run build/);
  assert.match(ciYaml, /REQUIRE_SITE_DIST=1/);
});

test('Hero.astro guards against pre-hydration video 404 race and removes autoplay under prefers-reduced-motion', () => {
  const heroSource = fs.readFileSync(path.join(SITE_DIR, 'src', 'components', 'Hero.astro'), 'utf8');
  assert.match(heroSource, /NETWORK_NO_SOURCE/);
  assert.match(heroSource, /video\.error/);
  assert.match(heroSource, /video\.autoplay\s*=\s*false/);
  assert.match(heroSource, /removeAttribute\(['"]autoplay['"]\)/);
});
