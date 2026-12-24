import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CURATED_SKILLS,
  CURATED_SPINES,
  SDLC_PRESETS,
} from '../../../skills/reporig/scripts/catalog.mjs';

const SELF_DIR = path.dirname(fileURLToPath(import.meta.url));
const FALLBACK_VERSION = '0.1.5'; // x-release-please-version

function findRootPackageJson(startDir) {
  let dir = path.resolve(startDir);
  while (true) {
    const candidate = path.join(dir, 'package.json');
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (parsed?.name === 'reporig') {
        return candidate;
      }
    } catch {
      // Keep walking upward until the repository root package.json is found.
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return null;
    }
    dir = parent;
  }
}

/**
 * Read the reporig version from the repository root package.json at build time,
 * falling back cleanly if the parent file is absent or malformed.
 * @param {string} [pkgPath]
 * @returns {string}
 */
export function getReporigVersion(pkgPath) {
  const targetPath =
    pkgPath ?? findRootPackageJson(SELF_DIR) ?? findRootPackageJson(process.cwd());
  if (!targetPath) {
    return FALLBACK_VERSION;
  }
  try {
    const raw = fs.readFileSync(targetPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (typeof parsed?.version === 'string' && /^\d+\.\d+\.\d+/.test(parsed.version)) {
      return parsed.version;
    }
  } catch {
    // Fall back safely when building outside the parent checkout.
  }
  return FALLBACK_VERSION;
}

export const SITE_URL = 'https://reporig.dev';
export const REPO_URL = 'https://github.com/timothyjordan/reporig';

export const SITE_META = {
  title: 'reporig: Rig your repo for agents and contributors',
  description:
    'Zero-trust workflow engine, /reporig and /reporig-audit skills, and tiered AGENTS.md rules included directly in your repository across AI coding harnesses.',
  ogImage: `${SITE_URL}/media/og-card.png`,
};

export const HERO_COPY = {
  title: 'Rig your repo for agents and contributors.',
  subtitleLead:
    'Stop spending weekends researching AGENTS.md patterns, context budgets, and harness quirks.',
  subtitleBody:
    'reporig checks zero-trust workflow rules, tiered AGENTS.md context, and curated skills into .agents/ through one /reporig command, so every teammate and coding agent inherits the same rig on clone.',
};

export const INSTALL_COMMANDS = [
  {
    id: 'skills',
    label: 'Skill',
    command: 'npx skills add timothyjordan/reporig',
    hint: 'Install /reporig and /reporig-audit, then run /reporig in your coding agent, answer a few questions, and commit.',
  },
  {
    id: 'cli',
    label: 'CLI',
    command: 'npx reporig inspect',
    hint: 'Inspect any repo read-only as JSON, or script audit, preset, validate, and apply directly.',
  },
];

export const QUICKSTART_COPY = INSTALL_COMMANDS[0].hint;

export const HARNESSES = [
  {
    name: 'Claude Code',
    files: 'CLAUDE.md (@AGENTS.md, optional) + .claude/skills -> ../.agents/skills',
    note: 'Loads rules and included repo skills natively with zero duplicate copies. Opt out of CLAUDE.md via "claudeBridge": false on Claude Code v2.1.277+.',
  },
  {
    name: 'Antigravity',
    files: 'AGENTS.md + .agents/skills/ + optional Linear CLI shim',
    note: 'Reads repo rules and skills directly, with zero-dependency Linear fallback for remote sessions.',
  },
  {
    name: 'Codex',
    files: 'AGENTS.md + .agents/skills/',
    note: 'Picks up root routing maps, subdirectory overrides, and repo skill packs out of the box.',
  },
  {
    name: 'Cursor',
    files: 'AGENTS.md + .agents/skills/',
    note: 'Follows the same canonical rules and replaces fragmented legacy .cursorrules files.',
  },
  {
    name: 'GitHub Copilot',
    files: 'AGENTS.md + .agents/skills/',
    note: 'Shares repository workflow gates without locking your team into a single tool directory.',
  },
];

export const TIERS = [
  {
    id: 'tier1',
    badge: 'TIER 1 · ROOT MAP',
    title: 'Root AGENTS.md routing map',
    budget: '<= 100 target lines (130 ceiling, <= 85 managed)',
    paths: ['AGENTS.md', 'CLAUDE.md'],
    summary:
      'Always-on orientation stays compact and deterministic. Your maintainer notes outside <!-- reporig:start --> stay untouched on every update.',
  },
  {
    id: 'tier2',
    badge: 'TIER 2 · SCOPED RULES',
    title: 'Scoped subdirectory rules and skills',
    budget: 'Loaded only when entering a subtree or invoking a skill',
    paths: ['<subdir>/AGENTS.md', '.agents/skills/*/SKILL.md'],
    summary:
      'Subsystem conventions and specialized workflows activate only when an agent touches that part of the codebase, keeping context lean.',
  },
  {
    id: 'tier3',
    badge: 'TIER 3 · REFERENCES',
    title: 'Deep references and architecture runbooks',
    budget: 'Read on demand via ## Context map pointers',
    paths: ['.agents/references/*', 'docs/superpowers/specs/*', 'docs/superpowers/plans/*'],
    summary:
      'Long playbooks, specs, Playwright guides, and Linear CLI shims stay out of the base prompt until a task actually needs them.',
  },
];

export const AUTONOMY_GATES = [
  {
    level: 'always',
    label: 'Always (autonomous)',
    summary: 'Fast local loops that never mutate shared state.',
    items: [
      'Read-only repository inspection and context audits',
      'Local linters, typechecks, and unit test suites',
    ],
  },
  {
    level: 'ask',
    label: 'Ask first (human gate)',
    summary: 'High-leverage decisions that require explicit sign-off.',
    items: [
      'Installing new third-party dependencies',
      'Editing applied database migrations or public API contracts',
      'Modifying CI/CD workflows or deployment configurations',
      'Modifying any sibling or external repository (plus local test sign-off when local-test-before-pr is active)',
    ],
  },
  {
    level: 'never',
    label: 'Never (hard stops)',
    summary: 'Non-negotiable guardrails enforced across every agent.',
    items: [
      'Commit, print, or expose .env files, tokens, or secrets',
      'Hand-edit lockfiles or generated directories',
      'Delete or weaken failing spec tests to force a green build',
      'Commit directly to main or force-push shared branches',
    ],
  },
];

export const PRESET_IDS = Object.keys(SDLC_PRESETS);

function stripSourceSuffix(label, source) {
  const suffix = ` (${source})`;
  return label.endsWith(suffix) ? label.slice(0, -suffix.length) : label;
}

export const SPINES = Object.values(CURATED_SPINES).map((spine) => ({
  source: spine.source,
  label: stripSourceSuffix(spine.label, spine.source),
  summary: spine.callout ? `${spine.description} ${spine.callout}` : spine.description,
}));

const CORE_GROUP_BUCKETS = [
  {
    category: 'Security and AppSec',
    sources: ['cloudflare/security-audit-skill'],
  },
  {
    category: 'UI, motion, and web quality',
    sources: [
      'pbakaus/impeccable',
      'emilkowalski/skills',
      'anthropics/skills#frontend-design',
      'addyosmani/web-quality-skills',
      'timothyjordan/a14y',
    ],
  },
  {
    category: 'Prose and testing',
    sources: [
      'blader/humanizer',
      'timothyjordan/testbotpro',
      'currents-dev/playwright-best-practices-skill',
    ],
  },
];

function buildCraftPacksFromCatalog() {
  const allSkills = Object.values(CURATED_SKILLS);
  const coreSources = new Set(
    allSkills.filter((skill) => skill.tier === 1).map((skill) => skill.source),
  );
  const assignedCore = new Set();

  const groups = CORE_GROUP_BUCKETS.map((bucket) => {
    const packs = bucket.sources.filter((src) => coreSources.has(src));
    for (const src of packs) {
      assignedCore.add(src);
    }
    return {
      group: 'Core',
      category: bucket.category,
      packs,
    };
  }).filter((entry) => entry.packs.length > 0);

  const extraCore = [...coreSources].filter((src) => !assignedCore.has(src));
  if (extraCore.length > 0) {
    groups.push({
      group: 'Core',
      category: 'Additional core packs',
      packs: extraCore,
    });
  }

  const stackPacks = allSkills
    .filter((skill) => skill.tier !== 1)
    .map((skill) => skill.source);

  if (stackPacks.length > 0) {
    groups.push({
      group: 'Stack',
      category: 'Open-tech stack craft',
      packs: stackPacks,
    });
  }

  return groups;
}

export const CRAFT_PACKS = buildCraftPacksFromCatalog();

export const CLI_SUBCOMMANDS = [
  {
    name: 'inspect',
    usage: 'npx reporig inspect [--cwd <repo>]',
    purpose: 'Scan stack, commands, git remote, CI, and brownfield footprint read-only as JSON.',
  },
  {
    name: 'audit',
    usage: 'npx reporig audit [--cwd <repo>]',
    purpose: 'Evaluate Tier 1, Tier 2, and Tier 3 progressive disclosure budgets and pointers read-only.',
  },
  {
    name: 'preset',
    usage: 'npx reporig preset --id adversarial-zero-trust [--cwd <repo>]',
    purpose: 'Emit a valid starter reporig.json populated from detected repo signals.',
  },
  {
    name: 'validate',
    usage: 'npx reporig validate --config <path>',
    purpose: 'Validate schema rules, multi-spine stage ownership, and secret-token exclusion.',
  },
  {
    name: 'apply',
    usage: 'npx reporig apply [--cwd <repo>] [--config <path>] [--dry-run] [--skip-skills]',
    purpose: 'Install or reconcile skills, fenced AGENTS.md, CLAUDE.md, references, and .agents/reporig.json.',
  },
  {
    name: 'check-upgrades',
    usage: 'npx reporig check-upgrades [--cwd <repo>]',
    purpose: 'Evaluate pending upgrade advisories, line-item vetoes, and questionnaire items.',
  },
  {
    name: 'draft-upgrades',
    usage: 'npx reporig draft-upgrades [--cwd <repo>] --out <draft> [--accept <ids|none>] [--veto <ids>] [--answer <k=v>]',
    purpose: 'Apply accepted upgrades and questionnaire answers to a scratch draft JSON.',
  },
  {
    name: 'ack-upgrades',
    usage: 'npx reporig ack-upgrades [--cwd <repo>]',
    purpose: 'Record evaluated upgrade IDs in .agents/reporig.json without modifying files.',
  },
  {
    name: 'check-updates',
    usage: 'npx reporig check-updates [--cwd <repo>] [--self-url <url|none>]',
    purpose: 'Compare recorded commitSha values against upstream HEAD commits.',
  },
  {
    name: 'update-skills',
    usage: 'npx reporig update-skills [--cwd <repo>] [--packs <a,b>] [--self-url <url|none>]',
    purpose: 'Re-clone outdated skill packs, prune removed folders, and update recorded commitSha values.',
  },
  {
    name: 'profiles',
    usage: 'npx reporig profiles <list|draft|match|save|delete> [...]',
    purpose: 'Manage portable named preference profiles in ~/.config/reporig/profiles.json.',
  },
];
