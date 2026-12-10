import {
  CLI_SUBCOMMANDS,
  CRAFT_PACKS,
  getReporigVersion,
  HARNESSES,
  HERO_COPY,
  INSTALL_COMMANDS,
  REPO_URL,
  SITE_META,
  SITE_URL,
  SPINES,
} from '../data/reporig-meta.mjs';

export function GET() {
  const version = getReporigVersion();
  const rawBase = 'https://raw.githubusercontent.com/timothyjordan/reporig/main';
  const totalCraftPacks = CRAFT_PACKS.reduce((sum, group) => sum + group.packs.length, 0);

  const lines = [
    '# reporig',
    '',
    `> ${SITE_META.description}`,
    '',
    `- Version: v${version}`,
    `- Canonical: ${SITE_URL}/`,
    `- Full Markdown mirror: ${SITE_URL}/index.md`,
    `- Repository: ${REPO_URL}`,
    '- Runtime: Node.js 20+ and git CLI (zero external runtime dependencies)',
    '',
    '## Quickstart',
    '',
    ...INSTALL_COMMANDS.map(
      (item) => `- **${item.label}:** \`${item.command}\` (${item.hint})`,
    ),
    '',
    '## Pages and primary docs',
    '',
    `- [Landing page (Markdown mirror)](${SITE_URL}/index.md): ${HERO_COPY.title} Complete overview including Three-Tier Progressive Disclosure, autonomy gates, harness matrix, and all ${SPINES.length} spines and ${totalCraftPacks} curated packs.`,
    `- [Landing page (HTML)](${SITE_URL}/): Interactive overview at reporig.dev.`,
    `- [Repository README](${rawBase}/README.md): Full installation, setup mode, update mode, and CLI reference.`,
    `- [/reporig skill playbook](${rawBase}/skills/reporig/SKILL.md): Operational instructions executed when running /reporig.`,
    `- [/reporig-audit skill playbook](${rawBase}/skills/reporig-audit/SKILL.md): Read-only Three-Tier Progressive Disclosure audit workflow.`,
    `- [Release pipeline guide](${rawBase}/RELEASING.md): Conventional Commits versioning and npm OIDC Trusted Publishing.`,
    '',
    '## Supported coding harnesses',
    '',
    ...HARNESSES.map((h) => `- **${h.name}:** \`${h.files}\` (${h.note})`),
    '',
    '## Deterministic CLI subcommands',
    '',
    ...CLI_SUBCOMMANDS.map((cmd) => `- \`${cmd.usage}\`: ${cmd.purpose}`),
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}
