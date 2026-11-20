import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT_PKG = path.resolve(SELF_DIR, '..', '..', '..', 'package.json');
const FALLBACK_VERSION = '0.1.2';

/**
 * Read the reporig version from the repository root package.json at build time,
 * falling back cleanly if the parent file is absent or malformed.
 * @param {string} [pkgPath]
 * @returns {string}
 */
export function getReporigVersion(pkgPath = DEFAULT_ROOT_PKG) {
  try {
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (typeof parsed?.version === 'string' && /^\d+\.\d+\.\d+/.test(parsed.version)) {
      return parsed.version;
    }
  } catch {
    // Fall back safely when building outside the parent checkout.
  }
  return FALLBACK_VERSION;
}

export const REPO_URL = 'https://github.com/timothyjordan/reporig';

export const INSTALL_COMMANDS = [
  {
    id: 'skills',
    label: 'Skill Install',
    command: 'npx skills add timothyjordan/reporig',
    hint: 'Installs /reporig and /reporig-audit into your coding harness, then run /reporig inside any repo.',
  },
  {
    id: 'cli',
    label: 'Direct CLI',
    command: 'npx reporig inspect --cwd .',
    hint: 'Runs the zero-dependency deterministic Node.js engine directly without installing a skill first.',
  },
];

export const HARNESSES = [
  {
    name: 'Claude Code',
    files: 'CLAUDE.md (@AGENTS.md) + .claude/skills -> ../.agents/skills',
    note: 'Loads rules and vendored skills natively with zero duplicate copies.',
  },
  {
    name: 'Antigravity',
    files: 'AGENTS.md + .agents/skills/ + optional Linear CLI shim',
    note: 'Reads repo rules and skills directly, with zero-dependency Linear fallback for remote sessions.',
  },
  {
    name: 'Codex',
    files: 'AGENTS.md + .agents/skills/',
    note: 'Picks up root routing maps, subdirectory overrides, and vendored skill packs out of the box.',
  },
  {
    name: 'Cursor',
    files: 'AGENTS.md + .agents/skills/',
    note: 'Follows the same canonical rules and replaces fragmented legacy .cursorrules files.',
  },
  {
    name: 'GitHub Copilot',
    files: 'AGENTS.md + .agents/skills/',
    note: 'Shares repository workflow gates without locking your team into a single vendor directory.',
  },
];

export const TIERS = [
  {
    id: 'tier1',
    badge: 'TIER 1 · BRIDGE MAP',
    title: 'Root AGENTS.md Routing Map',
    budget: '<= 100 target lines (130 ceiling, <= 85 managed)',
    paths: ['AGENTS.md', 'CLAUDE.md'],
    summary:
      'Always-on orientation stays compact and deterministic. Your maintainer notes outside <!-- reporig:start --> stay untouched byte-for-byte.',
  },
  {
    id: 'tier2',
    badge: 'TIER 2 · LOCAL CHARTS',
    title: 'Scoped Subdirectory Rules and Skills',
    budget: 'Loaded only when entering a subtree or invoking a skill',
    paths: ['<subdir>/AGENTS.md', '.agents/skills/*/SKILL.md'],
    summary:
      'Subsystem conventions and specialized workflows activate only when an agent touches that part of the codebase, keeping context lean.',
  },
  {
    id: 'tier3',
    badge: 'TIER 3 · ALMANAC',
    title: 'Deep References and Architecture Runbooks',
    budget: 'Read on demand via ## Context map pointers',
    paths: ['.agents/references/*', 'docs/superpowers/specs/*', 'docs/superpowers/plans/*'],
    summary:
      'Long playbooks, specs, Playwright guides, and Linear CLI shims stay out of the base prompt until a task actually needs them.',
  },
];

export const AUTONOMY_GATES = [
  {
    level: 'always',
    label: 'Always (Autonomous)',
    summary: 'Fast local loops that never mutate shared state.',
    items: [
      'Read-only repository inspection and context audits',
      'Local linters, typechecks, and unit test suites',
      'Spec and implementation plan drafts before coding',
    ],
  },
  {
    level: 'ask',
    label: 'Ask First (Human Gate)',
    summary: 'High-leverage decisions that require explicit sign-off.',
    items: [
      'Installing new third-party dependencies or skill packs',
      'Editing applied database migrations or public API contracts',
      'Modifying CI/CD workflows or deployment configurations',
      'Opening a PR only after human verification on local tests',
    ],
  },
  {
    level: 'never',
    label: 'Never (Hard Stops)',
    summary: 'Non-negotiable bulkheads enforced across every agent.',
    items: [
      'Commit, print, or expose .env files, tokens, or secrets',
      'Hand-edit lockfiles or generated directories',
      'Delete or weaken failing spec tests to force a green build',
      'Commit directly to main or force-push shared branches',
    ],
  },
];

export const SPINES = [
  {
    source: 'obra/superpowers',
    label: 'Superpowers',
    summary: 'Brainstorming, specs, implementation plans, TDD, systematic debugging, and verification before completion.',
    recommended: true,
  },
  {
    source: 'mattpocock/skills',
    label: 'Matt Pocock Engineering',
    summary: 'Design grilling with docs, spec synthesis, vertical-slice ticket breakdown, TDD, and code review.',
  },
  {
    source: 'addyosmani/agent-skills',
    label: 'Addy Osmani Agent Skills',
    summary: 'Define, plan, incremental build, verification, security and performance review, and ship gates.',
  },
  {
    source: 'EveryInc/compound-engineering-plugin',
    label: 'Compound Engineering',
    summary: 'Brainstorm, plan, work, review, and capture institutional learnings in docs/solutions/.',
  },
  {
    source: 'garrytan/gstack',
    label: 'gstack (Portable Subset)',
    summary: 'Portable Markdown-only workflow subset filtered cleanly for cross-harness compatibility.',
  },
];

export const CRAFT_PACKS = [
  {
    tier: 'Tier 1',
    category: 'Security and AppSec',
    packs: ['cloudflare/security-audit-skill', 'trailofbits/skills#appsec'],
  },
  {
    tier: 'Tier 1',
    category: 'UI, Motion, and Accessibility',
    packs: [
      'pbakaus/impeccable',
      'emilkowalski/skills',
      'anthropics/skills#frontend-design',
      'addyosmani/web-quality-skills',
      'timothyjordan/a14y',
    ],
  },
  {
    tier: 'Tier 1',
    category: 'Prose and E2E Testing',
    packs: ['blader/humanizer', 'currents-dev/playwright-best-practices-skill'],
  },
  {
    tier: 'Tier 2',
    category: 'Open-Tech Stack Craft',
    packs: [
      'vercel-labs/agent-skills#writing-guidelines',
      'vercel-labs/agent-skills#react-web',
      'supabase/agent-skills#postgres-best-practices',
      'trailofbits/skills#modern-python',
      'samber/cc-skills-golang',
      'morganlinton/BeautifulRust',
    ],
  },
];
