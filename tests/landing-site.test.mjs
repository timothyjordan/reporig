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
  assert.match(headers, /\/llms\.txt[\s\S]*Content-Type:\s*text\/plain;\s*charset=utf-8/);
  assert.match(headers, /\/index\.md[\s\S]*Content-Type:\s*text\/markdown;\s*charset=utf-8/);

  const ogPngPath = path.join(SITE_DIR, 'public', 'media', 'og-card.png');
  assert.equal(fs.existsSync(ogPngPath), true, 'Missing site/public/media/og-card.png');
  const ogBytes = fs.readFileSync(ogPngPath);
  assert.deepEqual(
    [...ogBytes.subarray(0, 8)],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    'Expected site/public/media/og-card.png to be a valid PNG file',
  );

  assert.equal(fs.existsSync(path.join(SITE_DIR, 'worker.js')), false, 'Expected pre-launch site/worker.js to be removed');
  assert.equal(
    fs.existsSync(path.join(SITE_DIR, 'functions', '_middleware.js')),
    false,
    'Expected pre-launch site/functions/_middleware.js to be removed',
  );

  for (const [cfgPath, expectedDir] of [
    [path.join(REPO_ROOT, 'wrangler.jsonc'), './site/dist'],
    [path.join(SITE_DIR, 'wrangler.jsonc'), './dist'],
  ]) {
    assert.equal(fs.existsSync(cfgPath), true, `Missing ${path.relative(REPO_ROOT, cfgPath)}`);
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.equal(cfg.name, 'reporig');
    assert.equal(cfg.main, undefined, `Expected static-assets-only config without main in ${path.relative(REPO_ROOT, cfgPath)}`);
    assert.equal(cfg.assets?.directory, expectedDir);
    assert.equal(cfg.assets?.binding, undefined);
    assert.equal(cfg.assets?.run_worker_first, undefined);
    assert.deepEqual(cfg.previews, {});
  }

  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(rootPkg.scripts?.build, 'npm --prefix site ci && npm --prefix site run build');
});

test('getReporigVersion reads root package.json and falls back safely when missing', async () => {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  const mod = await import('../site/src/data/reporig-meta.mjs');
  assert.equal(mod.getReporigVersion(), rootPkg.version);

  const fallback = mod.getReporigVersion('/nonexistent/reporig-package.json');
  assert.equal(fallback, rootPkg.version);
});

test('reporig-meta.mjs stays synced with catalog.mjs spines and all curated packs under Core/Stack labels', async () => {
  const catalog = await import('../skills/reporig/scripts/catalog.mjs');
  const meta = await import('../site/src/data/reporig-meta.mjs');

  assert.deepEqual(
    meta.SPINES.map((s) => s.source),
    Object.keys(catalog.CURATED_SPINES),
  );

  const metaPackSources = meta.CRAFT_PACKS.flatMap((group) => group.packs).sort();
  const catalogSkillSources = Object.keys(catalog.CURATED_SKILLS).sort();
  assert.deepEqual(metaPackSources, catalogSkillSources);

  for (const group of meta.CRAFT_PACKS) {
    assert.ok(
      group.group === 'Core' || group.group === 'Stack',
      `Expected Core or Stack group label, got ${group.group}`,
    );
  }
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

test('cli.mjs inspect defaults to current working directory when --cwd is omitted', () => {
  const cliPath = path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'cli.mjs');
  const out = execFileSync(process.execPath, [cliPath, 'inspect'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.currentConfig?.project?.name, 'reporig');
});

test('built landing page has semantic landmarks, 3-item top menu, GitHub link, and zero tracking scripts', (t) => {
  const html = readBuiltHtml(t);
  if (!html) return;
  assert.match(html, /<header\b/);
  assert.match(html, /<nav\b/);
  assert.match(html, /<main\b/);
  assert.match(html, /skip-link|Skip to content/i);

  const navMatch = html.match(/<nav\b[\s\S]*?<\/nav>/);
  assert.ok(navMatch, 'Expected <nav> element');
  const navHtml = navMatch[0];
  assert.match(navHtml, /href="#how-it-works"[^>]*>\s*How it works\s*<\/a>/);
  assert.match(navHtml, /href="#compatibility"[^>]*>\s*Compatibility\s*<\/a>/);
  assert.match(navHtml, /href="#curated-skills"[^>]*>\s*Curated skills\s*<\/a>/);
  const navLinks = navHtml.match(/<a\b/g) || [];
  assert.equal(navLinks.length, 3, `Expected exactly 3 top menu links, got ${navLinks.length}`);

  assert.ok(html.includes('href="#quickstart"'), 'Missing #quickstart header CTA anchor');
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

test('hero renders updated headline, top quickstart window with npx reporig inspect, static screenshot bezel, and valid SVG poster', async (t) => {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  const meta = await import('../site/src/data/reporig-meta.mjs');
  const html = readBuiltHtml(t);
  if (!html) return;

  assert.ok(
    html.includes(meta.HERO_COPY.title),
    'Missing updated hero headline from HERO_COPY',
  );
  const heroSubtitlePlain = html
    .match(/<p class="hero-subtitle"[\s\S]*?<\/p>/)?.[0]
    ?.replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  assert.equal(
    heroSubtitlePlain,
    `${meta.HERO_COPY.subtitleLead} ${meta.HERO_COPY.subtitleBody}`,
    'Expected Hero.astro subtitle to match HERO_COPY in reporig-meta.mjs',
  );
  assert.equal(
    html.includes('0 runtime deps'),
    false,
    'Expected hero release-spec line to be removed',
  );
  assert.ok(html.includes(`v${rootPkg.version}`), `Expected footer to still render v${rootPkg.version}`);

  assert.ok(html.includes('id="quickstart"'), 'Expected top quickstart box to carry id="quickstart"');
  assert.match(html, />\s*Skill\s*<\/button>/);
  assert.match(html, />\s*CLI\s*<\/button>/);
  assert.ok(
    html.includes(
      'Install /reporig and /reporig-audit, then run /reporig in your coding agent, answer a few questions, and commit.',
    ),
    'Missing per-tab Skill quickstart hint in hero window',
  );
  assert.ok(
    html.includes(
      'Inspect any repo read-only as JSON, or script audit, preset, validate, and apply directly.',
    ),
    'Missing per-tab CLI quickstart hint in hero window',
  );
  assert.equal(
    html.includes('sr-only" aria-hidden="true"'),
    false,
    'Expected Hero.astro not to use sr-only combined with aria-hidden="true"',
  );
  assert.ok(html.includes('npx skills add timothyjordan/reporig'), 'Missing skill install command');
  assert.ok(html.includes('npx reporig inspect'), 'Missing CLI command');
  assert.equal(html.includes('npx reporig inspect --cwd .'), false, 'Expected --cwd . to be omitted from CLI command');
  assert.match(html, /aria-label="Copy install command"/);
  assert.ok(
    html.includes('property="og:image" content="https://reporig.dev/media/og-card.png"'),
    'Missing og:image meta tag',
  );
  assert.ok(
    html.includes('rel="alternate" type="text/markdown" href="https://reporig.dev/index.md"'),
    'Missing Markdown alternate link in head',
  );
  assert.ok(
    html.includes('rel="alternate" type="text/plain" href="https://reporig.dev/llms.txt"'),
    'Missing llms.txt alternate link in head',
  );

  assert.match(html, /<img\b[^>]*src="\/media\/demo-poster\.svg"/);
  assert.equal(/<video\b/i.test(html), false, 'Expected hero to use static screenshot instead of <video>');
  assert.equal(html.includes('data-video-toggle'), false, 'Expected video pause toggle to be removed');
  assert.equal(html.includes('data-video-restart'), false, 'Expected video restart button to be removed');

  const posterSvg = fs.readFileSync(path.join(SITE_DIR, 'public', 'media', 'demo-poster.svg'), 'utf8');
  assert.match(posterSvg, /^<svg\b/i);
  assert.ok(posterSvg.includes('/reporig'), 'Expected demo-poster.svg to preview /reporig');
  assert.ok(posterSvg.includes('Stage 3  SDLC Providers'), 'Expected demo-poster.svg to label Stage 3 as SDLC Providers');
  assert.ok(posterSvg.includes('Stage 4  Apply'), 'Expected demo-poster.svg to label Stage 4 as Apply');
  assert.ok(posterSvg.includes('/reporig-audit'), 'Expected demo-poster.svg to include /reporig-audit');
});

test('built site includes ALG /llms.txt and /index.md mirrors with full catalog parity and zero em dashes', async (t) => {
  const html = readBuiltHtml(t);
  if (!html) return;

  const catalog = await import('../skills/reporig/scripts/catalog.mjs');
  const llmsPath = path.join(SITE_DIR, 'dist', 'llms.txt');
  const indexMdPath = path.join(SITE_DIR, 'dist', 'index.md');
  assert.equal(fs.existsSync(llmsPath), true, 'Missing built site/dist/llms.txt');
  assert.equal(fs.existsSync(indexMdPath), true, 'Missing built site/dist/index.md');

  const llmsTxt = fs.readFileSync(llmsPath, 'utf8');
  const indexMd = fs.readFileSync(indexMdPath, 'utf8');

  for (const [label, body] of [
    ['llms.txt', llmsTxt],
    ['index.md', indexMd],
  ]) {
    assert.ok(body.includes('npx skills add timothyjordan/reporig'), `Missing Skill command in ${label}`);
    assert.ok(body.includes('npx reporig inspect'), `Missing CLI command in ${label}`);
    assert.ok(body.includes('/reporig-audit'), `Missing /reporig-audit in ${label}`);
    assert.equal(body.includes('\u2014'), false, `Found forbidden em dash in ${label}`);
    assert.equal(/\x20-\x20/.test(body), false, `Found forbidden spaced hyphen in ${label}`);
  }

  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.ok(llmsTxt.includes(`Version: v${rootPkg.version}`), `Expected llms.txt to include Version: v${rootPkg.version}`);
  assert.ok(indexMd.includes(`version: "${rootPkg.version}"`), `Expected index.md frontmatter to include version "${rootPkg.version}"`);
  assert.ok(llmsTxt.includes('https://reporig.dev/index.md'), 'Expected llms.txt to link to /index.md');
  assert.ok(indexMd.includes('canonical: "https://reporig.dev/"'), 'Expected canonical frontmatter in index.md');
  assert.match(indexMd, /last_updated:\s*"\d{4}-\d{2}-\d{2}"/, 'Expected last_updated frontmatter in index.md');
  for (const spine of Object.keys(catalog.CURATED_SPINES)) {
    assert.ok(indexMd.includes(spine), `Expected index.md to list spine ${spine}`);
  }
  for (const skill of Object.keys(catalog.CURATED_SKILLS)) {
    assert.ok(indexMd.includes(skill), `Expected index.md to list curated pack ${skill}`);
  }
  for (const presetId of Object.keys(catalog.SDLC_PRESETS)) {
    assert.ok(indexMd.includes(presetId), `Expected index.md to list SDLC preset ${presetId}`);
    assert.ok(html.includes(presetId), `Expected index.html to list SDLC preset ${presetId}`);
  }

  // Verify GFM CLI table rows escape literal pipes so every row has exactly 3 cells.
  const cliSection = indexMd.split('## Deterministic CLI subcommands')[1] ?? '';
  const cliTableRows = cliSection
    .split('\n')
    .filter((line) => line.startsWith('| `'));
  assert.equal(cliTableRows.length, 11, 'Expected 11 CLI subcommand rows in index.md');
  for (const row of cliTableRows) {
    const unescapedPipes = row.match(/(?<!\\)\|/g) ?? [];
    assert.equal(
      unescapedPipes.length,
      4,
      `Expected exactly 4 unescaped pipes (3 GFM cells) in row: ${row}`,
    );
  }
});

test('landing page unifies How it works and renders Compatibility and Curated skills with plain-English prose', (t) => {
  const html = readBuiltHtml(t);
  if (!html) return;

  for (const id of ['how-it-works', 'compatibility', 'curated-skills', 'quickstart']) {
    assert.ok(html.includes(`id="${id}"`), `Missing id="${id}"`);
  }
  assert.match(html, /<footer\b/);

  // Verify all three pillars live inside the unified #how-it-works section before #compatibility
  const howIdx = html.indexOf('id="how-it-works"');
  const compatIdx = html.indexOf('id="compatibility"');
  assert.ok(howIdx > 0 && compatIdx > howIdx, 'Expected #how-it-works before #compatibility');
  const howSectionHtml = html.slice(howIdx, compatIdx);
  assert.ok(
    howSectionHtml.includes('Included in the repo, shared by the whole team'),
    'Expected in-the-repo subsection inside #how-it-works',
  );
  assert.ok(
    howSectionHtml.includes('Three-Tier Progressive Disclosure'),
    'Expected Three-Tier Progressive Disclosure subsection inside #how-it-works',
  );
  assert.ok(
    howSectionHtml.includes('Zero-trust patterns'),
    'Expected Zero-trust patterns subsection inside #how-it-works',
  );

  assert.ok(
    html.includes('structures your repository with tiered progressive disclosure and verifies it with'),
    'Missing updated progressive disclosure lead sentence',
  );
  assert.ok(html.includes('One rig, any agent'), 'Missing One rig, any agent heading');
  assert.ok(
    html.includes('Curated skills, wired without collisions'),
    'Missing Curated skills, wired without collisions heading',
  );
  assert.equal(html.includes('byte-for-byte'), false, 'Expected extraneous byte-for-byte phrasing to be removed');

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
  assert.equal(html.includes('Recommended default'), false, 'Expected superpowers spine tile not to be highlighted as Recommended default');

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
  assert.match(tape, /#0B2239|#0E1D2F/i, 'Expected demo.tape to use Admiralty hull-navy background');
  assert.ok(tape.includes('demo.webm') || tape.includes('demo.mp4'), 'Expected demo.tape to output demo media');

  const recordScript = fs.readFileSync(scriptPath, 'utf8');
  assert.equal(
    recordScript.includes('Cloudflare Pages'),
    false,
    'Expected record-demo.sh to reference Cloudflare Workers Static Assets rather than Cloudflare Pages',
  );
  assert.ok(
    recordScript.includes('Cloudflare Workers Static Assets'),
    'Expected record-demo.sh to mention Cloudflare Workers Static Assets',
  );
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

test('Hero.astro renders static screenshot without video player or playback controls', () => {
  const heroSource = fs.readFileSync(path.join(SITE_DIR, 'src', 'components', 'Hero.astro'), 'utf8');
  assert.match(heroSource, /src="\/media\/demo-poster\.svg"/);
  assert.equal(/<video\b/i.test(heroSource), false, 'Expected Hero.astro not to include <video>');
  assert.equal(heroSource.includes('data-video-toggle'), false, 'Expected Hero.astro not to include pause toggle');
  assert.equal(heroSource.includes('data-video-restart'), false, 'Expected Hero.astro not to include restart button');
});

test('L1 Clean Rig logo and C1 NOAA/Admiralty INT-1 chart design system are applied', (t) => {
  const mark = fs.readFileSync(path.join(SITE_DIR, 'src', 'components', 'NauticalMark.astro'), 'utf8');
  assert.equal(mark.includes('<circle'), false, 'Expected L1 Clean Rig mark to omit outer circles');
  assert.ok(mark.includes('M15 4L27 25H15V4Z'), 'Expected L1 Clean Rig mainsail path');
  assert.ok(mark.includes('M12.5 10L5 25H12.5V10Z'), 'Expected L1 Clean Rig forward jib path');

  const tokens = fs.readFileSync(path.join(SITE_DIR, 'src', 'styles', 'tokens.css'), 'utf8');
  assert.match(tokens, /--bg-shoal:/);
  assert.match(tokens, /--bg-buff:/);
  assert.match(tokens, /--accent-magenta:\s*#b62684/i);

  const html = readBuiltHtml(t);
  if (!html) return;
  assert.ok(html.includes('neatline-rail'), 'Expected alternating minute-bar neatline chart border');
  assert.ok(html.includes('chart-bathymetry'), 'Expected bathymetric shoal contours and soundings');

  const disclosureSource = fs.readFileSync(
    path.join(SITE_DIR, 'src', 'components', 'ProgressiveDisclosure.astro'),
    'utf8',
  );
  assert.equal(
    disclosureSource.includes('background-color: var(--bg-hull)'),
    false,
    'Expected Three-Tier Progressive Disclosure panel to use light INT-1 chart surfaces instead of dark --bg-hull',
  );
});

test('dark mode ECDIS palette, FOUC-free head initializer, and theme toggle button are wired', (t) => {
  const tokens = fs.readFileSync(path.join(SITE_DIR, 'src', 'styles', 'tokens.css'), 'utf8');
  assert.match(tokens, /\[data-theme=['"]dark['"]\]/);

  const html = readBuiltHtml(t);
  if (!html) return;

  const headMatch = html.match(/<head>[\s\S]*?<\/head>/i);
  assert.ok(headMatch, 'Expected <head> block');
  assert.match(headMatch[0], /reporig-theme/);
  assert.match(headMatch[0], /prefers-color-scheme:\s*dark/);

  assert.match(html, /data-theme-toggle/);
  assert.match(html, /aria-label="Toggle color theme"|aria-label="Switch to dark mode"/);

  const footerMatch = html.match(/<footer\b[\s\S]*?<\/footer>/i);
  assert.ok(footerMatch, 'Expected <footer> block');
  const footerHtml = footerMatch[0];
  assert.ok(footerHtml.includes('https://github.com/timothyjordan/reporig'), 'Expected GitHub link in footer');
  assert.equal(footerHtml.includes('blob/main/README.md'), false, 'Expected README link removed from footer');
  assert.equal(footerHtml.includes('blob/main/LICENSE'), false, 'Expected License link removed from footer');
  assert.equal(footerHtml.includes('>reporig.dev<'), false, 'Expected reporig.dev link removed from footer');

  const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes('npx reporig inspect\n'), 'Expected README.md to document npx reporig inspect without --cwd .');
  assert.equal(readme.includes('npx reporig inspect --cwd .'), false, 'Expected README.md to omit --cwd . from npx reporig inspect');
  assert.equal(readme.includes('`obra/superpowers` (recommended default)'), false, 'Expected README.md not to highlight obra/superpowers as recommended default');
});
