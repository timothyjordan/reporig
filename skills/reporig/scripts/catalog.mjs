export const REPORIG_VERSION = '0.1.0'; // x-release-please-version

export const REPORIG_REPO_URL = 'https://github.com/timothyjordan/reporig.git';

export const SPINE_STAGES = [
  'discoverySpec',
  'taskBreakdown',
  'implementation',
  'codeReview',
];

export const SPINE_STAGE_LABELS = {
  discoverySpec: 'Discovery and Spec Authoring',
  taskBreakdown: 'Task and Ticket Breakdown',
  implementation: 'Implementation and Testing Loop',
  codeReview: 'Code Review and Pre-Ship Audit',
};

export const CURATED_SPINES = {
  'obra/superpowers': {
    source: 'obra/superpowers',
    url: 'https://github.com/obra/superpowers.git',
    label: 'Superpowers (obra/superpowers)',
    description:
      'Brainstorming, specs, implementation plans, TDD, systematic debugging, and verification before completion.',
    recommended: true,
    includePaths: [],
    excludePaths: [],
    stageSkills: {
      discoverySpec: ['brainstorming'],
      taskBreakdown: ['writing-plans'],
      implementation: [
        'test-driven-development',
        'subagent-driven-development',
        'executing-plans',
        'dispatching-parallel-agents',
        'using-git-worktrees',
      ],
      codeReview: [
        'requesting-code-review',
        'receiving-code-review',
        'verification-before-completion',
        'finishing-a-development-branch',
      ],
      utility: [
        'systematic-debugging',
        'using-superpowers',
        'writing-skills',
        'diagnosing-superpowers',
      ],
    },
  },
  'mattpocock/skills': {
    source: 'mattpocock/skills',
    url: 'https://github.com/mattpocock/skills.git',
    label: 'Matt Pocock Engineering Skills (mattpocock/skills)',
    description:
      'Design grilling with docs, spec synthesis, vertical-slice ticket breakdown, TDD implementation, and code review.',
    recommended: false,
    includePaths: ['skills/engineering/**'],
    excludePaths: [],
    stageSkills: {
      discoverySpec: ['grill-with-docs', 'grill-me', 'to-spec', 'write-a-prd'],
      taskBreakdown: ['to-tickets', 'prd-to-issues', 'prd-to-plan'],
      implementation: ['implement', 'implement-spec', 'tdd'],
      codeReview: ['code-review'],
      utility: [
        'setup-matt-pocock-skills',
        'ask-matt',
        'triage-issue',
        'design-an-interface',
      ],
    },
  },
  'addyosmani/agent-skills': {
    source: 'addyosmani/agent-skills',
    url: 'https://github.com/addyosmani/agent-skills.git',
    label: 'Addy Osmani Agent Skills (addyosmani/agent-skills)',
    description:
      'Define, plan, incremental build, verification, security and performance review, and ship gates.',
    recommended: false,
    includePaths: [],
    excludePaths: [],
    stageSkills: {
      discoverySpec: ['interview-me', 'idea-refine', 'spec-driven-development'],
      taskBreakdown: ['planning-and-task-breakdown'],
      implementation: [
        'incremental-implementation',
        'test-driven-development',
        'source-driven-development',
        'doubt-driven-development',
        'frontend-ui-engineering',
        'api-and-interface-design',
      ],
      codeReview: [
        'code-review-and-quality',
        'security-hardening',
        'performance-optimization',
        'code-simplification',
        'shipping-and-launch',
      ],
      utility: [
        'using-agent-skills',
        'context-engineering',
        'browser-testing-with-devtools',
        'debugging-and-error-recovery',
        'ci-cd-and-automation',
        'observability-and-instrumentation',
      ],
    },
  },
};

export const CURATED_SKILLS = {
  'timothyjordan/testbotpro': {
    source: 'timothyjordan/testbotpro',
    url: 'https://github.com/timothyjordan/testbotpro.git',
    label: 'TestBotPro (timothyjordan/testbotpro)',
    kind: 'verification',
    defaultWhen: 'js-ts',
    description:
      'Spec-derived black-box adversarial, property, and E2E test generation via clean subagents.',
  },
  'pbakaus/impeccable': {
    source: 'pbakaus/impeccable',
    url: 'https://github.com/pbakaus/impeccable.git',
    label: 'Impeccable UI Craft (pbakaus/impeccable)',
    kind: 'craft',
    defaultWhen: 'hasFrontendUi',
    description:
      'UI and UX design craft floor, critique, layout, typography, and accessibility polish.',
  },
  'timothyjordan/a14y': {
    source: 'timothyjordan/a14y',
    url: 'https://github.com/timothyjordan/a14y.git',
    label: 'a14y Agent Readability (timothyjordan/a14y)',
    kind: 'craft',
    defaultWhen: 'hasWebSurface',
    description:
      'Agent-readability checks including llms.txt, semantic HTML, and markdown mirrors.',
  },
};

const FULL_AUTONOMY_BOUNDARIES = {
  askFirst: [
    'new-dependencies',
    'existing-migrations-and-contracts',
    'ci-and-deploy-configs',
    'other-repositories',
  ],
  never: [
    'secrets-and-env-files',
    'hand-edit-lockfiles-or-generated',
    'weaken-spec-tests-without-triage',
    'commit-or-force-push-main',
  ],
  protectedPaths: [],
};

const LIGHTWEIGHT_AUTONOMY_BOUNDARIES = {
  askFirst: ['other-repositories'],
  never: [
    'secrets-and-env-files',
    'hand-edit-lockfiles-or-generated',
    'commit-or-force-push-main',
  ],
  protectedPaths: [],
};

export const PR_GATES = [
  'pr-with-test-plan',
  'local-test-before-pr',
  'direct-or-fast',
  'custom',
];

export const ISSUE_CADENCES = [
  'all-work',
  'features-and-bugs',
  'existing-only',
  'none',
];

export const SKILL_PACK_KINDS = ['spine', 'verification', 'craft', 'custom'];

export const SDLC_PRESETS = {
  'adversarial-zero-trust': {
    id: 'adversarial-zero-trust',
    label: 'Adversarial Zero-Trust',
    description:
      'Written spec and plan before non-trivial code, black-box spec test oracle, strict 3-tier autonomy gates, and full issue lifecycle.',
    intentPlanning: 'spec-and-plan',
    verificationOracle: 'adversarial-spec-oracle',
    e2eTool: 'playwright',
    commitCadence: 'per-task',
    pushCadence: 'when-all-tasks-complete',
    prGate: 'pr-with-test-plan',
    prGateCustom: null,
    mergeGate: 'explicit-user-approval',
    issueCadence: 'all-work',
    autonomy: FULL_AUTONOMY_BOUNDARIES,
    writingStyle: {
      plainEnglish: true,
      noEmDashes: true,
    },
  },
  'spec-driven': {
    id: 'spec-driven',
    label: 'Spec-Driven',
    description:
      'Written spec and plan before non-trivial code, unit and integration tests covering spec criteria, and per-feature issue tracking.',
    intentPlanning: 'spec-and-plan',
    verificationOracle: 'spec-acceptance-tests',
    e2eTool: 'none',
    commitCadence: 'per-task',
    pushCadence: 'when-all-tasks-complete',
    prGate: 'pr-with-test-plan',
    prGateCustom: null,
    mergeGate: 'explicit-user-approval',
    issueCadence: 'features-and-bugs',
    autonomy: FULL_AUTONOMY_BOUNDARIES,
    writingStyle: {
      plainEnglish: true,
      noEmDashes: true,
    },
  },
  'test-driven': {
    id: 'test-driven',
    label: 'Test-Driven',
    description:
      'Failing test defines behavior first, strict Red-Green-Refactor loop, small green commits, and updates on existing tickets.',
    intentPlanning: 'test-first-plan-multi-file',
    verificationOracle: 'strict-tdd',
    e2eTool: 'none',
    commitCadence: 'small-green-commits',
    pushCadence: 'when-all-tasks-complete',
    prGate: 'pr-with-test-plan',
    prGateCustom: null,
    mergeGate: 'explicit-user-approval',
    issueCadence: 'existing-only',
    autonomy: FULL_AUTONOMY_BOUNDARIES,
    writingStyle: {
      plainEnglish: true,
      noEmDashes: true,
    },
  },
  lightweight: {
    id: 'lightweight',
    label: 'Lightweight',
    description:
      'Direct implementation with brief plans on multi-component changes, standard pre-commit checks, and essential safety boundaries.',
    intentPlanning: 'direct-brief-multi-component',
    verificationOracle: 'project-checks-and-core-tests',
    e2eTool: 'none',
    commitCadence: 'logical-units',
    pushCadence: 'ask-before-push',
    prGate: 'direct-or-fast',
    prGateCustom: null,
    mergeGate: 'ask-before-merge-or-push-main',
    issueCadence: 'none',
    autonomy: LIGHTWEIGHT_AUTONOMY_BOUNDARIES,
    writingStyle: {
      plainEnglish: true,
      noEmDashes: true,
    },
  },
};

export const KNOWN_HARNESSES = [
  'claude-code',
  'antigravity',
  'codex',
  'cursor',
  'github-copilot',
];

export const PROVIDER_SLOTS = {
  source: ['github', 'gitlab', 'bitbucket', 'git-only', 'custom'],
  issues: ['linear', 'github-issues', 'jira', 'local-markdown', 'none', 'custom'],
  ci: ['github-actions', 'gitlab-ci', 'circleci', 'local-only', 'none', 'custom'],
  specs: ['in-repo', 'linear-docs', 'notion', 'confluence', 'none', 'custom'],
};
