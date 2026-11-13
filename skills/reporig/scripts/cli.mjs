#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import {
  CURATED_SKILLS,
  CURATED_SPINES,
  REPORIG_REPO_URL,
} from './catalog.mjs';
import { inspectRepo } from './inspect.mjs';
import { applyAgentsMd, applyClaudeMd } from './render-agents-md.mjs';
import {
  LEGACY_MANAGED_REFERENCE_FILES,
  MANAGED_REFERENCE_FILES,
  renderReferenceFiles,
  syncReferences,
} from './render-references.mjs';
import {
  ProfileError,
  deleteNamedProfile,
  draftNamedProfile,
  listSavedProfiles,
  matchSavedProfiles,
  resolveProfilesPath,
  saveNamedProfile,
} from './profiles.mjs';
import {
  buildConfigFromPreset,
  parseConfigFile,
  validateConfig,
} from './schema.mjs';
import {
  checkPackUpdates,
  syncSkillPacks,
  updateInstalledPacks,
} from './skills-manager.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SELF_SKILL_DIR = path.resolve(SCRIPT_DIR, '..');

const SUBCOMMANDS = [
  'inspect',
  'preset',
  'validate',
  'apply',
  'check-updates',
  'update-skills',
  'profiles',
];

const PROFILE_ACTIONS = ['list', 'draft', 'match', 'save', 'delete'];

const FLAT_ESLINT_CONFIG_FILES = [
  'eslint.config.js',
  'eslint.config.mjs',
  'eslint.config.cjs',
  'eslint.config.ts',
  'eslint.config.mts',
  'eslint.config.cts',
];

class CliError extends Error {
  constructor(message, errors = null) {
    super(message);
    this.name = 'CliError';
    this.errors = Array.isArray(errors) ? errors : null;
  }
}

function writeJson(payload, exitCode = 0) {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  process.exitCode = exitCode;
}

function writeError(message, errors = null) {
  const payload = {
    ok: false,
    error: message,
    ...(Array.isArray(errors) ? { errors } : {}),
  };
  writeJson(payload, 1);
}

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isDirectory(dirPath) {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function readTextIfExists(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function resolveExistingCwd(rawCwd) {
  if (rawCwd === undefined) {
    return path.resolve(process.cwd());
  }
  if (typeof rawCwd !== 'string' || rawCwd.trim().length === 0) {
    throw new CliError('Flag --cwd must be a non-empty directory path.');
  }
  const resolved = path.resolve(rawCwd);
  if (!isDirectory(resolved)) {
    throw new CliError(`Repository directory does not exist: ${resolved}`);
  }
  return resolved;
}

function normalizeOptionalSelfUrl(rawSelfUrl) {
  const trimmed = String(rawSelfUrl ?? '').trim();
  if (trimmed.length === 0 || trimmed.toLowerCase() === 'none') {
    return null;
  }
  return trimmed;
}

function computeGitignoreUpdate(existingContent) {
  if (existingContent === null || existingContent === undefined) {
    return {
      shouldUpdate: true,
      content: '.env*\n!.env.example\n',
    };
  }

  const nonCommentLines = existingContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  let lastEnvGlobIndex = -1;
  let lastEnvExampleIndex = -1;

  for (let i = 0; i < nonCommentLines.length; i += 1) {
    const entry = nonCommentLines[i];
    if (entry === '.env*' || entry === '**/.env*') {
      lastEnvGlobIndex = i;
    } else if (entry === '!.env.example' || entry === '!**/.env.example') {
      lastEnvExampleIndex = i;
    }
  }

  if (lastEnvGlobIndex !== -1 && lastEnvExampleIndex > lastEnvGlobIndex) {
    return {
      shouldUpdate: false,
      content: existingContent,
    };
  }

  const linesToAppend =
    lastEnvGlobIndex === -1
      ? ['.env*', '!.env.example']
      : ['!.env.example'];

  let nextContent;
  if (existingContent.length === 0) {
    nextContent = `${linesToAppend.join('\n')}\n`;
  } else if (existingContent.endsWith('\n')) {
    nextContent = `${existingContent}${linesToAppend.join('\n')}\n`;
  } else {
    nextContent = `${existingContent}\n${linesToAppend.join('\n')}\n`;
  }

  return {
    shouldUpdate: true,
    content: nextContent,
  };
}

function checkEslintIgnoreHygiene(cwd) {
  for (const candidate of FLAT_ESLINT_CONFIG_FILES) {
    const fullPath = path.join(cwd, candidate);
    if (!isFile(fullPath)) {
      continue;
    }
    const content = fs.readFileSync(fullPath, 'utf8');
    if (!/\.agents\b/.test(content)) {
      return `Found ${candidate} without ".agents/**" in ignores; ask the user for confirmation to add ".agents/**" to ESLint ignores so vendored skills do not trip project lint rules.`;
    }
    return null;
  }

  const legacyIgnorePath = path.join(cwd, '.eslintignore');
  if (isFile(legacyIgnorePath)) {
    const content = fs.readFileSync(legacyIgnorePath, 'utf8');
    if (!/\.agents\b/.test(content)) {
      return 'Found .eslintignore without ".agents/"; ask the user for confirmation to add ".agents/**" to .eslintignore so vendored skills do not trip project lint rules.';
    }
  }

  return null;
}

function parseSubcommandFlags(restArgs, optionsSpec) {
  try {
    const parsed = parseArgs({
      args: restArgs,
      options: optionsSpec,
      strict: true,
      allowPositionals: false,
    });
    return parsed.values;
  } catch (err) {
    throw new CliError(err.message);
  }
}

function loadRequiredConfig(configPath) {
  const parsed = parseConfigFile(configPath);
  if (!parsed.exists) {
    const msg = `Config file not found: ${configPath}`;
    throw new CliError(msg, [msg]);
  }
  if (!parsed.valid) {
    throw new CliError(`Invalid reporig config in ${configPath}`, parsed.errors);
  }
  return parsed.config;
}

async function handleInspect(restArgs) {
  const values = parseSubcommandFlags(restArgs, {
    cwd: { type: 'string' },
  });
  const cwd = resolveExistingCwd(values.cwd);
  const result = await inspectRepo(cwd);
  writeJson(result, 0);
}

function inferRepoHarnesses(cwd) {
  const detected = [];
  if (isFile(path.join(cwd, 'CLAUDE.md')) || isDirectory(path.join(cwd, '.claude'))) {
    detected.push('claude-code');
  }
  if (isDirectory(path.join(cwd, '.cursor')) || isFile(path.join(cwd, '.cursorrules'))) {
    detected.push('cursor');
  }
  if (isFile(path.join(cwd, '.github', 'copilot-instructions.md'))) {
    detected.push('github-copilot');
  }
  if (isDirectory(path.join(cwd, '.codex'))) {
    detected.push('codex');
  }
  return detected.length > 0 ? detected : ['claude-code'];
}

async function handlePreset(restArgs) {
  const values = parseSubcommandFlags(restArgs, {
    id: { type: 'string' },
    cwd: { type: 'string' },
  });

  if (typeof values.id !== 'string' || values.id.trim().length === 0) {
    throw new CliError('Missing required --id <presetId> flag.');
  }

  const presetId = values.id.trim();
  const cwd = resolveExistingCwd(values.cwd);
  const inspection = await inspectRepo(cwd);

  const packs = [
    {
      source: 'obra/superpowers',
      url: CURATED_SPINES['obra/superpowers'].url,
      kind: 'spine',
      installedDirs: [],
      commitSha: null,
      installedAt: null,
    },
  ];

  if (inspection.hasFrontendUi) {
    packs.push({
      source: 'pbakaus/impeccable',
      url: CURATED_SKILLS['pbakaus/impeccable'].url,
      kind: CURATED_SKILLS['pbakaus/impeccable'].kind,
      installedDirs: [],
      commitSha: null,
      installedAt: null,
    });
  }

  if (inspection.hasWebSurface) {
    packs.push({
      source: 'timothyjordan/a14y',
      url: CURATED_SKILLS['timothyjordan/a14y'].url,
      kind: CURATED_SKILLS['timothyjordan/a14y'].kind,
      installedDirs: [],
      commitSha: null,
      installedAt: null,
    });
  }

  const sourceId = ['github', 'gitlab', 'bitbucket'].includes(
    inspection.gitRemoteHost,
  )
    ? inspection.gitRemoteHost
    : 'git-only';

  const ciId = ['github-actions', 'gitlab-ci', 'circleci'].includes(
    inspection.ciProvider,
  )
    ? inspection.ciProvider
    : 'local-only';

  let sdlcOverrides = {};
  if (inspection.hasPlaywright) {
    sdlcOverrides = { e2eTool: 'playwright' };
  } else if (!inspection.hasFrontendUi) {
    sdlcOverrides = { e2eTool: 'none' };
  }

  const draft = buildConfigFromPreset(presetId, {
    project: {
      name: inspection.projectName,
      packageManager: inspection.packageManager,
      commands: inspection.commands,
    },
    harnesses: inferRepoHarnesses(cwd),
    sdlc: sdlcOverrides,
    providers: {
      source: {
        id: sourceId,
        customName: null,
        notes: null,
      },
      ci: {
        id: ciId,
        customName: null,
        notes: null,
      },
      specs: {
        id: 'in-repo',
        specsDir: 'docs/superpowers/specs',
        plansDir: 'docs/superpowers/plans',
        customName: null,
        notes: null,
      },
    },
    skills: {
      packs,
      spinePrecedence: null,
    },
  });

  const validation = validateConfig(draft);
  if (!validation.valid) {
    throw new CliError(
      'Generated preset draft failed schema validation.',
      validation.errors,
    );
  }

  writeJson(validation.value, 0);
}

async function handleValidate(restArgs) {
  const values = parseSubcommandFlags(restArgs, {
    config: { type: 'string' },
  });

  if (typeof values.config !== 'string' || values.config.trim().length === 0) {
    throw new CliError('Missing required --config <path> flag.');
  }

  const configPath = path.resolve(values.config);
  const parsed = parseConfigFile(configPath);

  if (parsed.valid) {
    writeJson(
      {
        valid: true,
        errors: [],
        config: parsed.config,
      },
      0,
    );
    return;
  }

  const errors = !parsed.exists
    ? [`Config file not found: ${configPath}`]
    : parsed.errors;

  writeJson(
    {
      valid: false,
      errors,
      config: null,
    },
    1,
  );
}

function restoreOptionalTextFile(filePath, previousContent) {
  if (previousContent === null || previousContent === undefined) {
    fs.rmSync(filePath, { force: true });
    return;
  }
  fs.writeFileSync(filePath, previousContent, 'utf8');
}

function capturePreApplySnapshot(
  cwd,
  existingAgentsMd,
  existingClaudeMd,
  existingGitignore,
) {
  const agentsDir = path.join(cwd, '.agents');
  const refsDir = path.join(agentsDir, 'references');
  const hadAgentsDir = isDirectory(agentsDir);
  const hadReferencesDir = isDirectory(refsDir);
  const managedReferences = new Map();

  if (hadReferencesDir) {
    for (const managedName of [
      ...MANAGED_REFERENCE_FILES,
      ...LEGACY_MANAGED_REFERENCE_FILES,
    ]) {
      managedReferences.set(
        managedName,
        readTextIfExists(path.join(refsDir, managedName)),
      );
    }
  }

  return {
    existingAgentsMd,
    existingClaudeMd,
    existingGitignore,
    hadAgentsDir,
    hadReferencesDir,
    managedReferences,
  };
}

function restorePreApplySnapshot(cwd, snapshot, mutationFlags) {
  if (mutationFlags.agentsMdWritten) {
    restoreOptionalTextFile(path.join(cwd, 'AGENTS.md'), snapshot.existingAgentsMd);
  }
  if (mutationFlags.claudeMdWritten) {
    restoreOptionalTextFile(path.join(cwd, 'CLAUDE.md'), snapshot.existingClaudeMd);
  }
  if (mutationFlags.gitignoreWritten) {
    restoreOptionalTextFile(
      path.join(cwd, '.gitignore'),
      snapshot.existingGitignore,
    );
  }
  if (mutationFlags.referencesSynced) {
    const agentsDir = path.join(cwd, '.agents');
    const refsDir = path.join(agentsDir, 'references');

    if (!snapshot.hadReferencesDir) {
      if (isDirectory(refsDir)) {
        for (const managedName of MANAGED_REFERENCE_FILES) {
          fs.rmSync(path.join(refsDir, managedName), { force: true });
        }
        if (fs.readdirSync(refsDir).length === 0) {
          fs.rmdirSync(refsDir);
        }
      }
    } else {
      fs.mkdirSync(refsDir, { recursive: true });
      for (const [managedName, prevContent] of snapshot.managedReferences.entries()) {
        const targetPath = path.join(refsDir, managedName);
        if (prevContent === null) {
          fs.rmSync(targetPath, { force: true });
        } else {
          const isExecutableScript = managedName === 'linear-cli.mjs';
          fs.writeFileSync(targetPath, prevContent, {
            encoding: 'utf8',
            ...(isExecutableScript ? { mode: 0o755 } : {}),
          });
          if (isExecutableScript) {
            try {
              fs.chmodSync(targetPath, 0o755);
            } catch {
              // Ignore chmod errors on filesystems without POSIX mode bits.
            }
          }
        }
      }
    }

    if (
      !snapshot.hadAgentsDir &&
      isDirectory(agentsDir) &&
      fs.readdirSync(agentsDir).length === 0
    ) {
      fs.rmdirSync(agentsDir);
    }
  }
}

async function handleApply(restArgs) {
  const values = parseSubcommandFlags(restArgs, {
    cwd: { type: 'string' },
    config: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    'skip-skills': { type: 'boolean', default: false },
  });

  const cwd = resolveExistingCwd(values.cwd);
  if (
    values.config !== undefined &&
    (typeof values.config !== 'string' || values.config.trim().length === 0)
  ) {
    throw new CliError('Flag --config must be a non-empty file path.');
  }

  const targetReporigJsonPath = path.join(cwd, '.agents', 'reporig.json');
  const configPath =
    values.config !== undefined
      ? path.resolve(values.config)
      : targetReporigJsonPath;

  const config = loadRequiredConfig(configPath);
  const dryRun = Boolean(values['dry-run']);
  const skipSkills = Boolean(values['skip-skills']);

  const priorParsed = parseConfigFile(targetReporigJsonPath);
  const previousPacks = priorParsed.valid ? priorParsed.config.skills.packs : [];

  const existingAgentsMd = readTextIfExists(path.join(cwd, 'AGENTS.md'));
  const existingClaudeMd = readTextIfExists(path.join(cwd, 'CLAUDE.md'));
  const existingGitignore = readTextIfExists(path.join(cwd, '.gitignore'));

  const agentsMdResult = applyAgentsMd({
    existingContent: existingAgentsMd,
    config,
  });
  const claudeMdResult = applyClaudeMd({
    existingContent: existingClaudeMd,
    includeClaudeBridge: config.harnesses.includes('claude-code'),
  });
  const plannedReferenceFiles = [...renderReferenceFiles(config).keys()].sort();
  const gitignoreCheck = computeGitignoreUpdate(existingGitignore);
  const eslintWarning = checkEslintIgnoreHygiene(cwd);
  const warnings = [
    ...agentsMdResult.warnings,
    ...(eslintWarning ? [eslintWarning] : []),
  ];

  if (dryRun) {
    writeJson(
      {
        ok: true,
        dryRun: true,
        agentsMd: {
          changed: existingAgentsMd !== agentsMdResult.content,
          managedLineCount: agentsMdResult.managedLineCount,
          totalLineCount: agentsMdResult.totalLineCount,
          appendedToUnfencedFile: agentsMdResult.appendedToUnfencedFile,
          warnings: agentsMdResult.warnings,
          preview: agentsMdResult.content,
        },
        agentsMdPreview: agentsMdResult.content,
        claudeMd: {
          wouldWrite: claudeMdResult.shouldWrite,
          content: claudeMdResult.content,
        },
        claudeMdWouldWrite: claudeMdResult.shouldWrite,
        references: {
          planned: plannedReferenceFiles,
        },
        skills: {
          skipped: skipSkills,
          plannedPacks: config.skills.packs.map((pack) => ({
            source: pack.source,
            url: pack.url,
            kind: pack.kind,
          })),
        },
        gitignoreUpdated: false,
        gitignoreWouldUpdate: gitignoreCheck.shouldUpdate,
        eslintWarning,
        warnings,
      },
      0,
    );
    return;
  }

  const preApplySnapshot = capturePreApplySnapshot(
    cwd,
    existingAgentsMd,
    existingClaudeMd,
    existingGitignore,
  );
  const mutationFlags = {
    agentsMdWritten: false,
    claudeMdWritten: false,
    referencesSynced: false,
    gitignoreWritten: false,
  };

  let referencesResult;
  let nextPacks = config.skills.packs;
  let skillsSummary;

  try {
    // Write AGENTS.md, CLAUDE.md, references, and .gitignore before syncing skill packs so a local write failure (such as EACCES/EPERM on AGENTS.md) never leaves unrecorded skill directories in .agents/skills/, and roll back if syncSkillPacks throws.
    fs.writeFileSync(path.join(cwd, 'AGENTS.md'), agentsMdResult.content, 'utf8');
    mutationFlags.agentsMdWritten = true;

    if (claudeMdResult.shouldWrite) {
      fs.writeFileSync(path.join(cwd, 'CLAUDE.md'), claudeMdResult.content, 'utf8');
      mutationFlags.claudeMdWritten = true;
    }

    referencesResult = syncReferences(cwd, config);
    mutationFlags.referencesSynced = true;

    if (gitignoreCheck.shouldUpdate) {
      fs.writeFileSync(
        path.join(cwd, '.gitignore'),
        gitignoreCheck.content,
        'utf8',
      );
      mutationFlags.gitignoreWritten = true;
    }

    if (skipSkills) {
      skillsSummary = {
        skipped: true,
        packs: config.skills.packs,
        vendoredSelf: false,
        removedDirs: [],
      };
    } else {
      const syncResult = await syncSkillPacks({
        cwd,
        config,
        previousPacks,
        selfSkillDir: SELF_SKILL_DIR,
      });
      nextPacks = syncResult.packs;
      skillsSummary = {
        skipped: false,
        packs: syncResult.packs,
        vendoredSelf: syncResult.vendoredSelf,
        removedDirs: syncResult.removedDirs,
      };
    }
  } catch (err) {
    restorePreApplySnapshot(cwd, preApplySnapshot, mutationFlags);
    throw err;
  }

  const updatedAt = new Date().toISOString();
  const finalValidation = validateConfig({
    ...config,
    updatedAt,
    skills: {
      ...config.skills,
      packs: nextPacks,
    },
  });
  if (!finalValidation.valid) {
    throw new CliError(
      'Persisted reporig config failed schema validation.',
      finalValidation.errors,
    );
  }

  const persistedConfig = finalValidation.value;

  fs.mkdirSync(path.dirname(targetReporigJsonPath), { recursive: true });
  fs.writeFileSync(
    targetReporigJsonPath,
    `${JSON.stringify(persistedConfig, null, 2)}\n`,
    'utf8',
  );

  writeJson(
    {
      ok: true,
      dryRun: false,
      reporigJsonPath: targetReporigJsonPath,
      agentsMd: {
        written: true,
        changed: existingAgentsMd !== agentsMdResult.content,
        managedLineCount: agentsMdResult.managedLineCount,
        totalLineCount: agentsMdResult.totalLineCount,
        appendedToUnfencedFile: agentsMdResult.appendedToUnfencedFile,
        warnings: agentsMdResult.warnings,
      },
      claudeMd: {
        written: claudeMdResult.shouldWrite,
      },
      references: referencesResult,
      skills: skillsSummary,
      gitignoreUpdated: gitignoreCheck.shouldUpdate,
      eslintWarning,
      warnings,
    },
    0,
  );
}

async function handleCheckUpdates(restArgs) {
  const values = parseSubcommandFlags(restArgs, {
    cwd: { type: 'string' },
    'self-url': { type: 'string' },
  });

  const cwd = resolveExistingCwd(values.cwd);
  const reporigJsonPath = path.join(cwd, '.agents', 'reporig.json');
  const config = loadRequiredConfig(reporigJsonPath);

  const hasSelfUrlFlag =
    Object.prototype.hasOwnProperty.call(values, 'self-url') &&
    values['self-url'] !== undefined;

  const report = await checkPackUpdates({
    cwd,
    config,
    ...(hasSelfUrlFlag
      ? { selfRepoUrl: normalizeOptionalSelfUrl(values['self-url']) }
      : {}),
  });

  writeJson(report, 0);
}

async function handleUpdateSkills(restArgs) {
  const values = parseSubcommandFlags(restArgs, {
    cwd: { type: 'string' },
    packs: { type: 'string' },
    'self-url': { type: 'string' },
  });

  const cwd = resolveExistingCwd(values.cwd);
  const reporigJsonPath = path.join(cwd, '.agents', 'reporig.json');
  const config = loadRequiredConfig(reporigJsonPath);

  let packSourcesToUpdate;
  if (values.packs !== undefined) {
    packSourcesToUpdate = values.packs
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (packSourcesToUpdate.length === 0) {
      throw new CliError(
        'Flag --packs must specify at least one comma-separated pack source.',
      );
    }
  }

  const hasSelfUrlFlag =
    Object.prototype.hasOwnProperty.call(values, 'self-url') &&
    values['self-url'] !== undefined;
  const shouldUseLocalSelfSkillFallback =
    !hasSelfUrlFlag && packSourcesToUpdate === undefined;

  const updateResult = await updateInstalledPacks({
    cwd,
    config,
    ...(packSourcesToUpdate !== undefined ? { packSourcesToUpdate } : {}),
    ...(hasSelfUrlFlag
      ? { selfRepoUrl: normalizeOptionalSelfUrl(values['self-url']) }
      : packSourcesToUpdate === undefined
        ? { selfRepoUrl: REPORIG_REPO_URL }
        : {}),
    ...(shouldUseLocalSelfSkillFallback ? { selfSkillDir: SELF_SKILL_DIR } : {}),
  });

  const updatedAt = new Date().toISOString();
  const nextValidation = validateConfig({
    ...config,
    updatedAt,
    skills: {
      ...config.skills,
      packs: updateResult.packs,
    },
  });
  if (!nextValidation.valid) {
    throw new CliError(
      'Updated reporig config failed schema validation.',
      nextValidation.errors,
    );
  }

  fs.writeFileSync(
    reporigJsonPath,
    `${JSON.stringify(nextValidation.value, null, 2)}\n`,
    'utf8',
  );

  writeJson(
    {
      ok: true,
      updatedAt,
      packs: nextValidation.value.skills.packs,
      updatedSources: updateResult.updatedSources,
      selfUpdated: updateResult.selfUpdated,
    },
    0,
  );
}

function resolveOptionalProfilesFlag(rawProfilesFile) {
  if (rawProfilesFile === undefined) {
    return resolveProfilesPath();
  }
  if (typeof rawProfilesFile !== 'string' || rawProfilesFile.trim().length === 0) {
    throw new CliError('Flag --profiles-file must be a non-empty file path.');
  }
  return resolveProfilesPath(rawProfilesFile);
}

async function handleProfiles(restArgs) {
  let action = null;
  let flagArgs = restArgs;
  let usedActionFlag = false;

  if (restArgs.length > 0 && !restArgs[0].startsWith('-')) {
    action = restArgs[0];
    flagArgs = restArgs.slice(1);
  } else {
    const actionIdx = restArgs.findIndex(
      (arg) => arg === '--action' || arg.startsWith('--action='),
    );
    if (actionIdx !== -1) {
      usedActionFlag = true;
      if (restArgs[actionIdx].startsWith('--action=')) {
        action = restArgs[actionIdx].slice('--action='.length);
      } else if (actionIdx + 1 < restArgs.length) {
        action = restArgs[actionIdx + 1];
      }
    }
  }

  if (typeof action !== 'string' || action.trim().length === 0) {
    throw new CliError(
      `Missing required profiles action. Expected one of: ${PROFILE_ACTIONS.join(', ')}.`,
    );
  }

  const normalizedAction = action.trim();
  if (!PROFILE_ACTIONS.includes(normalizedAction)) {
    throw new CliError(
      `Unknown profiles action "${normalizedAction}". Expected one of: ${PROFILE_ACTIONS.join(', ')}.`,
    );
  }

  const baseSpec = {
    'profiles-file': { type: 'string' },
    ...(usedActionFlag ? { action: { type: 'string' } } : {}),
  };

  if (normalizedAction === 'list') {
    const values = parseSubcommandFlags(flagArgs, baseSpec);
    const profilesPath = resolveOptionalProfilesFlag(values['profiles-file']);
    writeJson(listSavedProfiles({ profilesPath }), 0);
    return;
  }

  if (normalizedAction === 'draft') {
    const values = parseSubcommandFlags(flagArgs, {
      ...baseSpec,
      name: { type: 'string' },
      cwd: { type: 'string' },
    });
    if (typeof values.name !== 'string' || values.name.trim().length === 0) {
      throw new CliError('Missing required --name <profileName> flag.');
    }
    const cwd = resolveExistingCwd(values.cwd);
    const profilesPath = resolveOptionalProfilesFlag(values['profiles-file']);
    const inspection = await inspectRepo(cwd);
    writeJson(
      draftNamedProfile({
        name: values.name,
        inspection,
        profilesPath,
      }),
      0,
    );
    return;
  }

  if (normalizedAction === 'match') {
    const values = parseSubcommandFlags(flagArgs, {
      ...baseSpec,
      config: { type: 'string' },
      cwd: { type: 'string' },
    });
    if (typeof values.config !== 'string' || values.config.trim().length === 0) {
      throw new CliError('Missing required --config <path> flag.');
    }
    const configPath = path.resolve(values.config);
    const config = loadRequiredConfig(configPath);
    const profilesPath = resolveOptionalProfilesFlag(values['profiles-file']);
    const inspection =
      values.cwd !== undefined
        ? await inspectRepo(resolveExistingCwd(values.cwd))
        : null;
    writeJson(
      matchSavedProfiles({
        config,
        inspection,
        profilesPath,
      }),
      0,
    );
    return;
  }

  if (normalizedAction === 'save') {
    const values = parseSubcommandFlags(flagArgs, {
      ...baseSpec,
      name: { type: 'string' },
      config: { type: 'string' },
      overwrite: { type: 'boolean', default: false },
    });
    if (typeof values.name !== 'string' || values.name.trim().length === 0) {
      throw new CliError('Missing required --name <profileName> flag.');
    }
    if (typeof values.config !== 'string' || values.config.trim().length === 0) {
      throw new CliError('Missing required --config <path> flag.');
    }
    const configPath = path.resolve(values.config);
    const config = loadRequiredConfig(configPath);
    const profilesPath = resolveOptionalProfilesFlag(values['profiles-file']);
    writeJson(
      saveNamedProfile({
        name: values.name,
        config,
        overwrite: Boolean(values.overwrite),
        profilesPath,
      }),
      0,
    );
    return;
  }

  if (normalizedAction === 'delete') {
    const values = parseSubcommandFlags(flagArgs, {
      ...baseSpec,
      name: { type: 'string' },
    });
    if (typeof values.name !== 'string' || values.name.trim().length === 0) {
      throw new CliError('Missing required --name <profileName> flag.');
    }
    const profilesPath = resolveOptionalProfilesFlag(values['profiles-file']);
    writeJson(
      deleteNamedProfile({
        name: values.name,
        profilesPath,
      }),
      0,
    );
  }
}

async function main(argv) {
  if (argv.length === 0 || argv[0].startsWith('-')) {
    throw new CliError(
      `Missing subcommand. Expected one of: ${SUBCOMMANDS.join(', ')}.`,
    );
  }

  const subcommand = argv[0];
  const restArgs = argv.slice(1);

  switch (subcommand) {
    case 'inspect':
      await handleInspect(restArgs);
      break;
    case 'preset':
      await handlePreset(restArgs);
      break;
    case 'validate':
      await handleValidate(restArgs);
      break;
    case 'apply':
      await handleApply(restArgs);
      break;
    case 'check-updates':
      await handleCheckUpdates(restArgs);
      break;
    case 'update-skills':
      await handleUpdateSkills(restArgs);
      break;
    case 'profiles':
      await handleProfiles(restArgs);
      break;
    default:
      throw new CliError(
        `Unknown subcommand "${subcommand}". Expected one of: ${SUBCOMMANDS.join(', ')}.`,
      );
  }
}

main(process.argv.slice(2)).catch((err) => {
  const message = err?.message || 'Unexpected CLI failure.';
  const errors =
    err instanceof CliError || err instanceof ProfileError ? err.errors : null;
  writeError(message, errors);
});
