import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';

import {
  REPORIG_SELF_LICENSE,
  SELF_SKILL_NAMES,
  lookupKnownPackLicense,
} from './catalog.mjs';
import { findCaseInsensitiveRootFile } from './inspect.mjs';
import {
  THIRD_PARTY_NOTICES_REL_PATH,
  checkThirdPartyNoticesDrift,
  detectRepoLicense,
  evaluateLicenseCompatibility,
} from './licenses.mjs';
import {
  FENCE_END,
  FENCE_START,
  MANAGED_LINE_BUDGET,
  TARGET_TOTAL_LINE_BUDGET,
  TOTAL_BYTE_BUDGET,
  TOTAL_LINE_BUDGET,
  hasValidReporigFence,
  scanFenceMarkers,
} from './render-agents-md.mjs';
import {
  LEGACY_MANAGED_REFERENCE_FILES,
  MANAGED_REFERENCE_FILES,
} from './render-references.mjs';
import { parseConfigFile } from './schema.mjs';
import {
  DEFAULT_AUDIT_RUBRIC_PATH,
  getRubricChangedRuleIds,
  loadAuditRubricMeta,
  parseAuditRubricMarkdown,
} from './rubric.mjs';

export {
  DEFAULT_AUDIT_RUBRIC_PATH,
  getRubricChangedRuleIds,
  loadAuditRubricMeta,
  parseAuditRubricMarkdown,
};

export const NON_MANAGED_SECTION_LINE_LIMIT = 25;
export const NON_MANAGED_CODE_BLOCK_LIMIT = 12;
export const NESTED_AGENTS_LINE_LIMIT = 100;
export const SKILL_BODY_LINE_LIMIT = 500;
export const SKILL_COUNT_ADVISORY_LIMIT = 40;
export const SKILL_COUNT_MEDIUM_LIMIT = 60;
export const SKILL_METADATA_TOKEN_LIMIT = 3000;
export const SKILL_METADATA_TOKEN_MEDIUM_LIMIT = 4500;

const IGNORED_WALK_DIRS = new Set([
  '.git',
  '.agents',
  '.claude',
  '.cursor',
  '.github',
  '.superpowers',
  '.worktrees',
  'node_modules',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.astro',
  'coverage',
  '.venv',
  'venv',
  '__pycache__',
  'target',
  'vendor',
  '.turbo',
  '.cache',
]);

const DEFAULT_LAZY_DIRS = [
  '.agents/skills',
  '.claude/skills',
  'docs/issues',
  'docs/solutions',
  'docs/specs',
  'docs/plans',
  'docs/superpowers/specs',
  'docs/superpowers/plans',
];

const EXACT_LAZY_CONTAINER_DIRS = new Set(['.agents/references', 'docs']);

const NON_COVERING_CONTAINER_DIRS = new Set([
  '.agents/references',
  'docs',
  'packages',
  'apps',
  'services',
  'crates',
]);

const BARE_PROTOCOL_FILENAMES = new Set([
  'agents.md',
  'claude.md',
  'gemini.md',
  'skill.md',
  'todo.md',
  'readme.md',
  'changelog.md',
  'license',
  'package.json',
  'tsconfig.json',
  'pyproject.toml',
  'cargo.toml',
  'go.mod',
]);

const KNOWN_PATH_PREFIXES = [
  'docs/',
  '.agents/references/',
  '.agents/skills/',
  '.claude/skills/',
  '.cursor/rules/',
  '.github/',
  'skills/',
  'tests/',
  'test/',
  'packages/',
  'apps/',
  'services/',
  'crates/',
  'src/',
];

const MANAGED_REF_SET = new Set([
  ...MANAGED_REFERENCE_FILES,
  ...LEGACY_MANAGED_REFERENCE_FILES,
]);

function lexCompare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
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
  } catch {
    return null;
  }
}

function countLines(text) {
  if (typeof text !== 'string' || text.length === 0) {
    return 0;
  }
  const normalized = text.replace(/\r\n/g, '\n').replace(/\n$/, '');
  return normalized.length === 0 ? 1 : normalized.split('\n').length;
}

function normalizeRelPath(raw) {
  return raw
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+$/, '');
}

function isSafeRepoRelPath(relPath) {
  if (!relPath || relPath.startsWith('/') || relPath.startsWith('~')) {
    return false;
  }
  const segments = relPath.split('/');
  return !segments.some(
    (seg) => seg.length === 0 || seg === '.' || seg === '..',
  );
}

function looksLikeBacktickPointer(rawSpan) {
  const trimmed = rawSpan.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 160 ||
    /\s/.test(trimmed) ||
    /[*?<>|$=;:~()[\]]/.test(trimmed) ||
    trimmed.startsWith('-') ||
    trimmed.startsWith('@') ||
    trimmed.includes('://')
  ) {
    return false;
  }

  const withoutAnchor = trimmed.split('#')[0].split('?')[0];
  const normalized = normalizeRelPath(withoutAnchor);
  if (!isSafeRepoRelPath(normalized)) {
    return false;
  }

  if (
    normalized === '.agents/reporig.json' ||
    normalized === '.agents/references'
  ) {
    return false;
  }

  if (!normalized.includes('/')) {
    if (BARE_PROTOCOL_FILENAMES.has(normalized.toLowerCase())) {
      return false;
    }
    return /^[A-Za-z0-9_.-]+\.(?:md|mdx)$/i.test(normalized);
  }

  if (KNOWN_PATH_PREFIXES.some((prefix) => withoutAnchor.replace(/^\.\//, '').startsWith(prefix))) {
    return true;
  }

  return /(?:\/AGENTS\.md|\/CLAUDE\.md|\/SKILL\.md|\.(?:md|mdx|mdc|mjs|cjs|js|ts|json|ya?ml|toml))$/i.test(
    normalized,
  );
}

export function extractPointersFromMarkdown(markdown) {
  if (typeof markdown !== 'string' || markdown.length === 0) {
    return [];
  }

  const results = [];
  const seen = new Set();
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let openFence = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNumber = i + 1;

    if (openFence !== null) {
      const closeMatch = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (
        closeMatch &&
        closeMatch[1][0] === openFence.char &&
        closeMatch[1].length >= openFence.length
      ) {
        openFence = null;
      }
      continue;
    }

    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const rest = fenceMatch[2];
      if (marker[0] === '~' || !rest.includes('`')) {
        openFence = { char: marker[0], length: marker.length };
        continue;
      }
    }

    if (/^\s*<!--[\s\S]*-->\s*$/.test(line)) {
      continue;
    }

    const tokenRe = /(`+[^`]*`+)|\[[^\]]*\]\(([^)\s]+)\)/g;
    let tokenMatch;
    while ((tokenMatch = tokenRe.exec(line)) !== null) {
      if (tokenMatch[1] !== undefined) {
        const rawSpan = tokenMatch[1].replace(/^`+|`+$/g, '');
        if (!looksLikeBacktickPointer(rawSpan)) {
          continue;
        }
        const cleanSpan = normalizeRelPath(rawSpan.split('#')[0].split('?')[0]);
        if (isSafeRepoRelPath(cleanSpan) && !seen.has(cleanSpan)) {
          seen.add(cleanSpan);
          results.push({ path: cleanSpan, line: lineNumber });
        }
      } else if (tokenMatch[2] !== undefined) {
        const rawTarget = tokenMatch[2].trim();
        if (
          rawTarget.startsWith('#') ||
          /^(?:https?|mailto|file|tel|conversation):/i.test(rawTarget) ||
          /[*?<>|$]/.test(rawTarget)
        ) {
          continue;
        }
        const cleanTarget = normalizeRelPath(
          rawTarget.split('#')[0].split('?')[0],
        );
        if (isSafeRepoRelPath(cleanTarget) && !seen.has(cleanTarget)) {
          seen.add(cleanTarget);
          results.push({ path: cleanTarget, line: lineNumber });
        }
      }
    }
  }

  return results;
}

export function validateAgentsMdPointers(markdown, cwd, options = {}) {
  const rootDir = path.resolve(cwd);
  const additionalSet = new Set(
    Array.from(options.additionalValidPaths ?? [], (p) => normalizeRelPath(p)),
  );
  const removedSet = new Set(
    Array.from(options.removedPaths ?? [], (p) => normalizeRelPath(p)),
  );
  const lazyDirList = Array.from(
    new Set([
      ...DEFAULT_LAZY_DIRS,
      ...Array.from(options.lazyDirs ?? [], (p) => normalizeRelPath(p)),
    ]),
  ).filter(Boolean);

  const extracted = extractPointersFromMarkdown(markdown);
  const referencedPaths = [];
  const brokenPointers = [];

  for (const item of extracted) {
    const relPath = item.path;
    const isRemoved = removedSet.has(relPath) && !additionalSet.has(relPath);
    const isStagedValid =
      additionalSet.has(relPath) ||
      Array.from(additionalSet).some((staged) => staged.startsWith(`${relPath}/`));
    const fullPath = path.join(rootDir, relPath);
    const existsOnDisk =
      !isRemoved && (isFile(fullPath) || isDirectory(fullPath));
    const isLazyAllowed =
      !isRemoved &&
      (EXACT_LAZY_CONTAINER_DIRS.has(relPath) ||
        lazyDirList.some(
          (lazyDir) => relPath === lazyDir || relPath.startsWith(`${lazyDir}/`),
        ));

    const exists = Boolean(isStagedValid || existsOnDisk);
    referencedPaths.push({
      path: relPath,
      exists,
      line: item.line,
    });

    if (!exists && !isLazyAllowed) {
      brokenPointers.push({
        path: relPath,
        line: item.line,
      });
    }
  }

  return { referencedPaths, brokenPointers };
}

function parseNonManagedRegionSections(regionText, baseLineNumber) {
  if (typeof regionText !== 'string' || regionText.length === 0) {
    return [];
  }

  const lines = regionText.replace(/\r\n/g, '\n').split('\n');
  const rawSections = [];
  let current = null;
  let openFence = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const absLine = baseLineNumber + i;

    if (openFence !== null) {
      if (current) {
        current.lines.push(line);
        current.codeBlockLines += 1;
        if (/(?:├──|└──|│\s{2,})/.test(line)) {
          current.hasAsciiTree = true;
        }
      }
      const closeMatch = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (
        closeMatch &&
        closeMatch[1][0] === openFence.char &&
        closeMatch[1].length >= openFence.length
      ) {
        openFence = null;
      }
      continue;
    }

    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const rest = fenceMatch[2];
      if (marker[0] === '~' || !rest.includes('`')) {
        openFence = { char: marker[0], length: marker.length };
        if (current) {
          current.lines.push(line);
          current.codeBlockLines += 1;
        }
        continue;
      }
    }

    const headingMatch = line.match(/^\s{0,3}(#{2,3})\s+(.+?)\s*$/);
    if (headingMatch) {
      if (current) {
        rawSections.push(current);
      }
      current = {
        heading: `${headingMatch[1]} ${headingMatch[2].trim()}`,
        level: headingMatch[1].length,
        startLine: absLine,
        lines: [line],
        codeBlockLines: 0,
        hasAsciiTree: false,
      };
      continue;
    }

    if (current) {
      current.lines.push(line);
      if (/(?:├──|└──|│\s{2,})/.test(line)) {
        current.hasAsciiTree = true;
      }
    }
  }

  if (current) {
    rawSections.push(current);
  }

  return rawSections.map((sec) => {
    let trimmedLen = sec.lines.length;
    while (trimmedLen > 1 && sec.lines[trimmedLen-1].trim().length === 0) {
      trimmedLen -= 1;
    }
    const endLine = sec.startLine+trimmedLen-1;
    const exceedsSectionLimit =
      trimmedLen > NON_MANAGED_SECTION_LINE_LIMIT ||
      sec.codeBlockLines > NON_MANAGED_CODE_BLOCK_LIMIT ||
      sec.hasAsciiTree;

    return {
      heading: sec.heading,
      level: sec.level,
      startLine: sec.startLine,
      endLine,
      lineCount: trimmedLen,
      codeBlockLines: sec.codeBlockLines,
      hasAsciiTree: sec.hasAsciiTree,
      exceedsSectionLimit,
    };
  });
}

function classifyCursorRules(rootDir) {
  const rulesDir = path.join(rootDir, '.cursor', 'rules');
  if (!isDirectory(rulesDir)) {
    return { alwaysOn: [], scoped: [] };
  }

  const alwaysOn = [];
  const scoped = [];

  function walk(currentDir, relPrefix) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) {
        continue;
      }
      const fullPath = path.join(currentDir, entry.name);
      const relPath = `${relPrefix}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      } else if (entry.isFile()) {
        const text = readTextIfExists(fullPath) ?? '';
        const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
        let isScoped = false;
        if (fmMatch) {
          const fmBody = fmMatch[1];
          const alwaysTrue =
            /^[ \t]*alwaysApply[ \t]*:[ \t]*true[ \t]*$/im.test(fmBody);
          const globsLine = fmBody.match(/^[ \t]*globs[ \t]*:[ \t]*(.*)$/im);
          let hasNonEmptyGlobs = false;
          if (globsLine) {
            const inlineVal = globsLine[1].trim();
            if (inlineVal.length > 0) {
              hasNonEmptyGlobs =
                inlineVal !== '[]' &&
                inlineVal !== '""' &&
                inlineVal !== "''" &&
                inlineVal !== 'null';
            } else {
              hasNonEmptyGlobs =
                /^[ \t]*globs[ \t]*:[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*-[ \t]*\S+/im.test(
                  fmBody,
                );
            }
          }
          isScoped = !alwaysTrue && hasNonEmptyGlobs;
        }
        if (isScoped) {
          scoped.push(relPath);
        } else {
          alwaysOn.push({
            path: relPath,
            kind: 'cursor-always-on',
            lineCount: countLines(text),
            bytes: Buffer.byteLength(text, 'utf8'),
          });
        }
      }
    }
  }

  walk(rulesDir, '.cursor/rules');
  alwaysOn.sort((a, b) => lexCompare(a.path, b.path));
  scoped.sort(lexCompare);
  return { alwaysOn, scoped };
}

function scanNestedAgentsAndWorkspaces(rootDir) {
  const nestedAgentsMd = [];
  const workspacePackages = [];
  const workspaceContainerNames = new Set([
    'packages',
    'apps',
    'services',
    'crates',
  ]);

  function walk(currentDir, relPrefix, depth) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        continue;
      }
      const name = entry.name;
      if (IGNORED_WALK_DIRS.has(name)) {
        continue;
      }

      const relPath = relPrefix ? `${relPrefix}/${name}` : name;
      const fullPath = path.join(currentDir, name);

      if (entry.isDirectory()) {
        if (name.startsWith('.')) {
          continue;
        }
        if (depth === 1 && workspaceContainerNames.has(relPrefix)) {
          workspacePackages.push(relPath);
        }
        if (depth < 4) {
          walk(fullPath, relPath, depth + 1);
        }
      } else if (entry.isFile() && depth >= 1 && name.toLowerCase() === 'agents.md') {
        const content = readTextIfExists(fullPath) ?? '';
        const lineCount = countLines(content);
        nestedAgentsMd.push({
          path: relPath,
          lineCount,
          exceedsLimit: lineCount > NESTED_AGENTS_LINE_LIMIT,
        });
      }
    }
  }

  walk(rootDir, '', 0);
  nestedAgentsMd.sort((a, b) => lexCompare(a.path, b.path));
  workspacePackages.sort(lexCompare);
  return { nestedAgentsMd, workspacePackages };
}

function scanRepoDocs(rootDir) {
  const docsDir = path.join(rootDir, 'docs');
  if (!isDirectory(docsDir)) {
    return [];
  }

  const docs = [];
  function walkDocs(currentDir, relPrefix, depth) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) {
        continue;
      }
      const fullPath = path.join(currentDir, entry.name);
      const relPath = `${relPrefix}/${entry.name}`;
      if (entry.isDirectory() && depth < 2) {
        walkDocs(fullPath, relPath, depth + 1);
      } else if (entry.isFile() && /\.(?:md|mdx)$/i.test(entry.name)) {
        docs.push(relPath);
      }
    }
  }

  walkDocs(docsDir, 'docs', 0);
  return docs.sort(lexCompare);
}

function scanReferencesTier3(rootDir) {
  const refsDir = path.join(rootDir, '.agents', 'references');
  if (!isDirectory(refsDir)) {
    return { managedReferences: [], customReferences: [] };
  }

  const managedReferences = [];
  const customReferences = [];
  let entries;
  try {
    entries = fs.readdirSync(refsDir, { withFileTypes: true });
  } catch {
    return { managedReferences, customReferences };
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.isSymbolicLink() || !entry.isFile()) {
      continue;
    }
    const relPath = `.agents/references/${entry.name}`;
    const fullPath = path.join(refsDir, entry.name);
    const text = readTextIfExists(fullPath) ?? '';
    const lineCount = countLines(text);

    if (MANAGED_REF_SET.has(entry.name)) {
      managedReferences.push({ path: relPath, lineCount });
    } else if (/\.md$/i.test(entry.name)) {
      customReferences.push({ path: relPath, lineCount });
    }
  }

  managedReferences.sort((a, b) => lexCompare(a.path, b.path));
  customReferences.sort((a, b) => lexCompare(a.path, b.path));
  return { managedReferences, customReferences };
}

function extractFrontmatterBytes(skillContent) {
  const match = skillContent.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return Math.min(Buffer.byteLength(skillContent, 'utf8'), 400);
  }
  return Buffer.byteLength(match[1], 'utf8');
}

function auditSkills(rootDir, parsedConfig) {
  const agentsSkillsDir = path.join(rootDir, '.agents', 'skills');
  const claudeSkillsDir = path.join(rootDir, '.claude', 'skills');

  let claudeIsSameAsAgents = false;
  if (isDirectory(agentsSkillsDir) && isDirectory(claudeSkillsDir)) {
    try {
      claudeIsSameAsAgents =
        fs.realpathSync(agentsSkillsDir) === fs.realpathSync(claudeSkillsDir);
    } catch {
      claudeIsSameAsAgents = false;
    }
  }
  const isWholeClaudeMirror = isFile(
    path.join(claudeSkillsDir, '.reporig-mirror'),
  );

  const seenNames = new Set();
  const vendoredPackDirs = new Set();
  if (parsedConfig?.valid && Array.isArray(parsedConfig.config?.skills?.packs)) {
    for (const pack of parsedConfig.config.skills.packs) {
      if (Array.isArray(pack.installedDirs)) {
        for (const dirName of pack.installedDirs) {
          if (typeof dirName === 'string' && dirName.length > 0) {
            vendoredPackDirs.add(dirName);
          }
        }
      }
    }
  }
  let totalFrontmatterBytes = 0;
  const oversizedSkills = [];
  const separateClaudeSkills = [];

  function inspectSkillFolder(baseDir, relPrefix, isSeparateClaude) {
    if (!isDirectory(baseDir)) {
      return;
    }
    let entries;
    try {
      entries = fs.readdirSync(baseDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.')) {
        continue;
      }
      const skillDir = path.join(baseDir, entry.name);
      if (!isDirectory(skillDir)) {
        continue;
      }
      if (isSeparateClaude) {
        if (isFile(path.join(skillDir, '.reporig-mirror'))) {
          continue;
        }
        const agentCounterpart = path.join(agentsSkillsDir, entry.name);
        if (isDirectory(agentCounterpart)) {
          try {
            if (fs.realpathSync(skillDir) === fs.realpathSync(agentCounterpart)) {
              continue;
            }
          } catch {
            // Keep scanning separate entry if realpath fails.
          }
        }
      }

      const skillMdPath = path.join(skillDir, 'SKILL.md');
      if (!isFile(skillMdPath)) {
        continue;
      }

      if (isSeparateClaude) {
        separateClaudeSkills.push(entry.name);
      }

      if (!seenNames.has(entry.name)) {
        seenNames.add(entry.name);
        const content = readTextIfExists(skillMdPath) ?? '';
        totalFrontmatterBytes += extractFrontmatterBytes(content);
        const lineCount = countLines(content);
        const isVendoredPackSkill =
          !isSeparateClaude && vendoredPackDirs.has(entry.name);
        if (lineCount > SKILL_BODY_LINE_LIMIT && !isVendoredPackSkill) {
          oversizedSkills.push({
            name: entry.name,
            path: `${relPrefix}/${entry.name}/SKILL.md`,
            lineCount,
          });
        }
      }
    }
  }

  inspectSkillFolder(agentsSkillsDir, '.agents/skills', false);
  if (!claudeIsSameAsAgents && !isWholeClaudeMirror) {
    inspectSkillFolder(claudeSkillsDir, '.claude/skills', true);
  }

  const unfilteredMultiSkillPacks = [];
  if (parsedConfig?.valid && Array.isArray(parsedConfig.config?.skills?.packs)) {
    for (const pack of parsedConfig.config.skills.packs) {
      if (
        Array.isArray(pack.installedDirs) &&
        pack.installedDirs.length >= 6 &&
        !Array.isArray(pack.selectedSkills)
      ) {
        unfilteredMultiSkillPacks.push(pack.source);
      }
    }
  }

  unfilteredMultiSkillPacks.sort(lexCompare);
  oversizedSkills.sort((a, b) => lexCompare(a.name, b.name));
  separateClaudeSkills.sort(lexCompare);

  return {
    installedCount: seenNames.size,
    estimatedMetadataTokens: Math.ceil(totalFrontmatterBytes / 4),
    unfilteredMultiSkillPacks,
    oversizedSkills,
    separateClaudeSkills,
  };
}

function titleFromDocPath(relPath) {
  if (relPath.endsWith('/AGENTS.md')) {
    const dirName = relPath.slice(0, -'/AGENTS.md'.length);
    return `Scoped rules (${dirName})`;
  }
  const base = path.basename(relPath, path.extname(relPath));
  const words = base
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w, idx) =>
      idx === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w,
    );
  return words.join(' ') || 'Reference';
}

export function discoverScaffoldContextPointers(cwd, options = {}) {
  const rootDir = path.resolve(cwd);
  const { nestedAgentsMd } = scanNestedAgentsAndWorkspaces(rootDir);
  const { customReferences } = scanReferencesTier3(rootDir);
  const repoDocs = scanRepoDocs(rootDir);

  const datedDocDirPrefixes = [
    'docs/issues/',
    'docs/specs/',
    'docs/plans/',
    'docs/solutions/',
    'docs/superpowers/',
  ];

  const candidatePaths = new Set();

  for (const docPath of repoDocs) {
    if (!datedDocDirPrefixes.some((prefix) => docPath.startsWith(prefix))) {
      candidatePaths.add(docPath);
    }
  }
  for (const customRef of customReferences) {
    candidatePaths.add(customRef.path);
  }
  for (const stagedRef of options.stagedCustomReferences ?? []) {
    const cleanName = String(stagedRef).trim();
    if (cleanName.length > 0) {
      candidatePaths.add(
        cleanName.startsWith('.agents/references/')
          ? cleanName
          : `.agents/references/${cleanName}`,
      );
    }
  }
  for (const nested of nestedAgentsMd) {
    candidatePaths.add(nested.path);
  }
  for (const stagedScoped of options.stagedScopedAgents ?? []) {
    const cleanScoped = normalizeRelPath(String(stagedScoped));
    if (cleanScoped.length > 0) {
      candidatePaths.add(
        cleanScoped.endsWith('/AGENTS.md')
          ? cleanScoped
          : `${cleanScoped}/AGENTS.md`,
      );
    }
  }

  return [...candidatePaths]
    .sort(lexCompare)
    .slice(0, 10)
    .map((relPath) => ({
      label: titleFromDocPath(relPath),
      path: relPath,
    }));
}

const PROJECT_MANIFEST_FILES = [
  'package.json',
  'pyproject.toml',
  'requirements.txt',
  'setup.py',
  'Cargo.toml',
  'go.mod',
  'Gemfile',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'composer.json',
  'mix.exs',
  'Package.swift',
  'pubspec.yaml',
  'Makefile',
  'GNUmakefile',
  'CMakeLists.txt',
];

const NON_SHELL_OR_TEMPLATE_FENCE_RE =
  /\b(?:example|template|sample|placeholder|json|yaml|yml|toml|markdown|md|text|txt|html|xml|css)\b/i;

const PLACEHOLDER_SCRIPT_NAMES = new Set([
  'script',
  'script-name',
  'your-script',
  'my-script',
  'command',
  'cmd',
  'task',
  'target',
  'name',
]);

const PNPM_BUILTIN_SUBCOMMANDS = new Set([
  'access',
  'add',
  'approve-builds',
  'audit',
  'bin',
  'bugs',
  'cat-file',
  'cat-index',
  'ci',
  'config',
  'create',
  'dedupe',
  'delete',
  'deploy',
  'deprecate',
  'dist-tag',
  'dlx',
  'doctor',
  'docs',
  'env',
  'exec',
  'fetch',
  'find-hash',
  'get',
  'help',
  'i',
  'ignored-builds',
  'import',
  'info',
  'init',
  'install',
  'licenses',
  'link',
  'list',
  'login',
  'logout',
  'ls',
  'outdated',
  'owner',
  'pack',
  'patch',
  'patch-commit',
  'patch-remove',
  'ping',
  'prune',
  'publish',
  'rebuild',
  'recursive',
  'remove',
  'repo',
  'rm',
  'root',
  'run',
  'search',
  'self-update',
  'server',
  'set',
  'setup',
  'show',
  'star',
  'store',
  'team',
  'token',
  'un',
  'uninstall',
  'unlink',
  'unpublish',
  'unstar',
  'up',
  'update',
  'upgrade',
  'version',
  'view',
  'whoami',
  'why',
  'workspace',
]);

const YARN_BUILTIN_SUBCOMMANDS = new Set([
  'add',
  'audit',
  'autoclean',
  'bin',
  'cache',
  'check',
  'ci',
  'config',
  'constraints',
  'create',
  'dedupe',
  'dlx',
  'exec',
  'explain',
  'global',
  'help',
  'import',
  'info',
  'init',
  'install',
  'licenses',
  'link',
  'list',
  'login',
  'logout',
  'node',
  'npm',
  'outdated',
  'pack',
  'patch',
  'patch-commit',
  'plugin',
  'pnpify',
  'policies',
  'publish',
  'rebuild',
  'remove',
  'run',
  'sdks',
  'search',
  'set',
  'stage',
  'tag',
  'team',
  'unlink',
  'unplug',
  'up',
  'upgrade',
  'upgrade-interactive',
  'version',
  'versions',
  'whoami',
  'why',
  'workspace',
  'workspaces',
]);

export function hasSecretsGitignoreHygiene(gitignoreContent) {
  if (gitignoreContent === null || gitignoreContent === undefined) {
    return false;
  }
  const nonCommentLines = String(gitignoreContent)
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
  return lastEnvGlobIndex !== -1 && lastEnvExampleIndex > lastEnvGlobIndex;
}

function stripHtmlComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, '');
}

function readJsonObjectIfExists(filePath) {
  const raw = readTextIfExists(filePath);
  if (raw === null) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function isPlaceholderOrNonScriptToken(token) {
  if (typeof token !== 'string') {
    return true;
  }
  const cleaned = token.replace(/[`'",.;:!?)]+$/g, '');
  if (cleaned.length === 0) {
    return true;
  }
  if (
    /[<>{}$*[\]/\\]/.test(cleaned) ||
    cleaned.includes('...') ||
    /\.(?:[cm]?[jt]sx?|sh|py|rb|go|rs)$/i.test(cleaned)
  ) {
    return true;
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9:._-]*$/.test(cleaned)) {
    return true;
  }
  return PLACEHOLDER_SCRIPT_NAMES.has(cleaned.toLowerCase());
}

const WORKSPACE_OR_DIR_TARGET_FLAG_RE =
  /(?:^|\s)(?:-w|--workspace(?:s)?|-ws|--prefix|--filter|-F|-r|--recursive|-C|--dir|--cwd)(?:=|\s|$)/;

function stripShellLineComment(line) {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && !inSingle) {
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (ch === '#' && !inSingle && !inDouble) {
      if (i === 0 || /\s/.test(line[i-1])) {
        return line.slice(0, i);
      }
    }
  }
  return line;
}

function hasWorkspaceOrDirTargetingFlag(remainder) {
  if (typeof remainder !== 'string' || remainder.length === 0) {
    return false;
  }
  const commandSegment = remainder.split(/(?:&&|\|\||[;|])/)[0];
  const beforePassThrough = commandSegment.split(/\s-{2}(?:\s|$)/)[0];
  return WORKSPACE_OR_DIR_TARGET_FLAG_RE.test(beforePassThrough);
}

function extractActiveMarkdownSegments(markdown) {
  const cleaned = stripHtmlComments(markdown);
  const lines = cleaned.replace(/\r\n/g, '\n').split('\n');
  const activeLines = [];
  const shellCommandSpans = [];
  let openFence = null;

  for (const line of lines) {
    if (openFence !== null) {
      const closeMatch = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
      if (
        closeMatch &&
        closeMatch[1][0] === openFence.char &&
        closeMatch[1].length >= openFence.length
      ) {
        openFence = null;
        continue;
      }
      if (!openFence.skip) {
        const uncommented = stripShellLineComment(line);
        if (uncommented.trim().length > 0) {
          activeLines.push(uncommented);
          shellCommandSpans.push(uncommented);
        }
      }
      continue;
    }

    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const info = fenceMatch[2].trim();
      if (marker[0] === '~' || !info.includes('`')) {
        openFence = {
          char: marker[0],
          length: marker.length,
          skip: NON_SHELL_OR_TEMPLATE_FENCE_RE.test(info),
        };
        continue;
      }
    }

    activeLines.push(line);
    const backtickRe = /`([^`]+)`/g;
    let m;
    while ((m = backtickRe.exec(line)) !== null) {
      shellCommandSpans.push(m[1]);
    }
  }

  return { activeLines, shellCommandSpans };
}

function detectRootLockfileManagers(rootDir) {
  const managers = [];
  if (isFile(path.join(rootDir, 'pnpm-lock.yaml'))) {
    managers.push({ pm: 'pnpm', file: 'pnpm-lock.yaml' });
  }
  if (isFile(path.join(rootDir, 'yarn.lock'))) {
    managers.push({ pm: 'yarn', file: 'yarn.lock' });
  }
  if (isFile(path.join(rootDir, 'bun.lock'))) {
    managers.push({ pm: 'bun', file: 'bun.lock' });
  } else if (isFile(path.join(rootDir, 'bun.lockb'))) {
    managers.push({ pm: 'bun', file: 'bun.lockb' });
  }
  if (isFile(path.join(rootDir, 'package-lock.json'))) {
    managers.push({ pm: 'npm', file: 'package-lock.json' });
  } else if (isFile(path.join(rootDir, 'npm-shrinkwrap.json'))) {
    managers.push({ pm: 'npm', file: 'npm-shrinkwrap.json' });
  }
  return managers;
}

function detectStaleDocumentedCommands(agentsContent, rootDir) {
  if (typeof agentsContent !== 'string' || agentsContent.trim().length === 0) {
    return { missingScripts: [], lockfileMismatch: null };
  }

  const pkgJson = readJsonObjectIfExists(path.join(rootDir, 'package.json'));
  if (!pkgJson) {
    return { missingScripts: [], lockfileMismatch: null };
  }

  const scripts =
    typeof pkgJson.scripts === 'object' &&
    pkgJson.scripts !== null &&
    !Array.isArray(pkgJson.scripts)
      ? pkgJson.scripts
      : {};

  const { activeLines, shellCommandSpans } =
    extractActiveMarkdownSegments(agentsContent);
  const missingScripts = new Set();

  // Explicit `<pm> run <script>` invocations inside backticks or non-comment shell code blocks
  const explicitRunRe =
    /(?:^|[\s`"'|;&(])(npm|pnpm|yarn|bun)\s+run\s+([^\s`"'|;&()]+)/g;
  for (const span of shellCommandSpans) {
    explicitRunRe.lastIndex = 0;
    let match;
    while ((match = explicitRunRe.exec(span)) !== null) {
      const pm = match[1];
      const rawToken = match[2];
      if (rawToken.startsWith('-')) {
        continue;
      }
      const scriptName = rawToken.replace(/[`'",.;:!?)]+$/g, '');
      if (isPlaceholderOrNonScriptToken(rawToken)) {
        continue;
      }
      const remainder = span.slice(match.index + match[0].length);
      if (hasWorkspaceOrDirTargetingFlag(remainder)) {
        continue;
      }
      if (!Object.hasOwn(scripts, scriptName)) {
        missingScripts.add(`${pm} run ${scriptName}`);
      }
    }
  }

  // Shorthand `pnpm <script>` or `yarn <script>` only inside backticks or non-comment shell code blocks
  const shorthandRe =
    /(?:^|[\s|;&(])(pnpm|yarn)\s+([^\s`"'|;&()]+)/g;
  for (const span of shellCommandSpans) {
    shorthandRe.lastIndex = 0;
    let match;
    while ((match = shorthandRe.exec(span)) !== null) {
      const pm = match[1];
      const rawToken = match[2];
      if (rawToken.startsWith('-')) {
        continue;
      }
      const scriptName = rawToken.replace(/[`'",.;:!?)]+$/g, '');
      if (isPlaceholderOrNonScriptToken(rawToken)) {
        continue;
      }
      if (
        (pm === 'pnpm' && PNPM_BUILTIN_SUBCOMMANDS.has(scriptName)) ||
        (pm === 'yarn' && YARN_BUILTIN_SUBCOMMANDS.has(scriptName))
      ) {
        continue;
      }
      const remainder = span.slice(match.index + match[0].length);
      if (hasWorkspaceOrDirTargetingFlag(remainder)) {
        continue;
      }
      if (!Object.hasOwn(scripts, scriptName)) {
        missingScripts.add(`${pm} ${scriptName}`);
      }
    }
  }

  let lockfileMismatch = null;
  const lockManagers = detectRootLockfileManagers(rootDir);
  if (lockManagers.length === 1) {
    const { pm: expectedPm, file: lockfileName } = lockManagers[0];
    const activeText = activeLines.join('\n');
    const mentionsExpected = new RegExp(`\\b${expectedPm}\\b`, 'i').test(activeText);
    if (!mentionsExpected) {
      const otherPmRe =
        /(?:^|[\s`"'|;&(])(npm|pnpm|yarn|bun)\s+(?:install|ci|add|run|test|exec|dlx)\b/gi;
      const otherPms = new Set();
      let pmMatch;
      while ((pmMatch = otherPmRe.exec(activeText)) !== null) {
        const foundPm = pmMatch[1].toLowerCase();
        if (foundPm !== expectedPm) {
          otherPms.add(foundPm);
        }
      }
      if (otherPms.size > 0) {
        lockfileMismatch = {
          expectedPm,
          lockfileName,
          documentedPms: [...otherPms].sort(lexCompare),
        };
      }
    }
  }

  return {
    missingScripts: [...missingScripts].sort(lexCompare),
    lockfileMismatch,
  };
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function detectManifestCheckCommands(rootDir) {
  const displayCommands = [];
  const matchPatterns = [];

  const pkgJson = readJsonObjectIfExists(path.join(rootDir, 'package.json'));
  if (pkgJson && typeof pkgJson.scripts === 'object' && pkgJson.scripts !== null) {
    const lockManagers = detectRootLockfileManagers(rootDir);
    const pm = lockManagers.length === 1 ? lockManagers[0].pm : 'npm';
    const checkScriptCandidates = [
      'test',
      'test:unit',
      'unit',
      'lint',
      'check:lint',
      'eslint',
      'typecheck',
      'type-check',
      'check-types',
      'types',
      'build',
      'compile',
    ];
    for (const name of checkScriptCandidates) {
      const scriptVal = pkgJson.scripts[name];
      if (typeof scriptVal !== 'string' || scriptVal.trim().length === 0) {
        continue;
      }
      if (name === 'test' && scriptVal.includes('Error: no test specified')) {
        continue;
      }
      const display =
        pm === 'npm' && name !== 'test' ? `npm run ${name}` : `${pm} ${name}`;
      displayCommands.push(display);
      const escaped = escapeRegExp(name);
      matchPatterns.push(
        new RegExp(`\\b(?:npm|pnpm|yarn|bun)\\s+(?:run\\s+)?${escaped}\\b`, 'i'),
      );
    }
  }

  const pyprojectText = readTextIfExists(path.join(rootDir, 'pyproject.toml'));
  if (pyprojectText !== null) {
    if (/\bpytest\b/i.test(pyprojectText)) {
      displayCommands.push('pytest');
      matchPatterns.push(/\bpytest\b/i);
    }
    if (/\bruff\b/i.test(pyprojectText)) {
      displayCommands.push('ruff check');
      matchPatterns.push(/\bruff\b/i);
    }
    if (/\bmypy\b/i.test(pyprojectText)) {
      displayCommands.push('mypy');
      matchPatterns.push(/\bmypy\b/i);
    }
    if (/\bpyright\b/i.test(pyprojectText)) {
      displayCommands.push('pyright');
      matchPatterns.push(/\bpyright\b/i);
    }
  }

  if (isFile(path.join(rootDir, 'Cargo.toml'))) {
    displayCommands.push('cargo test');
    matchPatterns.push(/\bcargo\s+(?:test|check|clippy|build)\b/i);
  }

  if (isFile(path.join(rootDir, 'go.mod'))) {
    displayCommands.push('go test');
    matchPatterns.push(/\bgo\s+(?:test|vet|build)\b/i);
  }

  const makefileText =
    readTextIfExists(path.join(rootDir, 'Makefile')) ??
    readTextIfExists(path.join(rootDir, 'GNUmakefile'));
  if (makefileText !== null) {
    for (const target of ['test', 'lint', 'check', 'build']) {
      if (new RegExp(`^${target}\\s*:(?!=)`, 'm').test(makefileText)) {
        displayCommands.push(`make ${target}`);
        matchPatterns.push(new RegExp(`\\bmake\\s+${target}\\b`, 'i'));
      }
    }
  }

  return { displayCommands, matchPatterns };
}

function hasAutonomyOrSafetyCues(agentsContent) {
  if (typeof agentsContent !== 'string' || agentsContent.trim().length === 0) {
    return false;
  }
  const cleaned = stripHtmlComments(agentsContent);
  if (
    /^#{1,3}\s+.*(?:autonomy|boundar|guardrail|safety|constraint|prohibit|forbidden|permission|approval|security\s+rules)/im.test(
      cleaned,
    )
  ) {
    return true;
  }
  return /\b(?:never|do\s+not|don't|must\s+not|ask\s+first|ask\s+before|require(?:s|d)?\s+(?:explicit\s+)?approval|human\s+(?:gate|approval)|hard\s+stop|forbidden|prohibited)\b/i.test(
    cleaned,
  );
}

export function auditRepo(cwd) {
  if (typeof cwd !== 'string' || cwd.trim().length === 0) {
    throw new Error('auditRepo requires a non-empty cwd directory path.');
  }
  const rootDir = path.resolve(cwd);
  if (!isDirectory(rootDir)) {
    throw new Error(`Repository directory does not exist: ${rootDir}`);
  }

  const parsedConfig = parseConfigFile(
    path.join(rootDir, '.agents', 'reporig.json'),
  );
  const extraLazyDirs = [];
  if (
    parsedConfig.valid &&
    parsedConfig.config?.providers?.specs?.id === 'in-repo'
  ) {
    if (parsedConfig.config.providers.specs.specsDir) {
      extraLazyDirs.push(parsedConfig.config.providers.specs.specsDir);
    }
    if (parsedConfig.config.providers.specs.plansDir) {
      extraLazyDirs.push(parsedConfig.config.providers.specs.plansDir);
    }
  }

  const foundAgents = findCaseInsensitiveRootFile(rootDir, 'AGENTS.md');
  const agentsContent =
    foundAgents.exists && foundAgents.fullPath
      ? readTextIfExists(foundAgents.fullPath)
      : null;

  let hasReporigFence = false;
  let hasMalformedFence = false;
  let totalAgentsLines = 0;
  let managedLines = 0;
  let nonManagedLines = 0;
  let agentsBytes = 0;
  let sections = [];
  let nonManagedCombinedText = '';

  if (agentsContent !== null) {
    totalAgentsLines = countLines(agentsContent);
    agentsBytes = Buffer.byteLength(agentsContent, 'utf8');
    const { startMatches, endMatches } = scanFenceMarkers(agentsContent);
    hasReporigFence = hasValidReporigFence(agentsContent);
    hasMalformedFence =
      !hasReporigFence && (startMatches.length > 0 || endMatches.length > 0);

    if (hasReporigFence) {
      const prefix = agentsContent.slice(0, startMatches[0].markerOffset);
      const managedSlice = agentsContent.slice(
        startMatches[0].markerOffset,
        endMatches[0].markerEndOffset,
      );
      const suffix = agentsContent.slice(endMatches[0].markerEndOffset);
      managedLines = countLines(managedSlice);
      nonManagedLines = Math.max(0, totalAgentsLines-managedLines);
      nonManagedCombinedText = `${prefix}\n${suffix}`;
      sections = [
        ...parseNonManagedRegionSections(prefix, 1),
        ...parseNonManagedRegionSections(suffix, endMatches[0].lineNumber),
      ];
    } else {
      nonManagedLines = totalAgentsLines;
      nonManagedCombinedText = agentsContent;
      sections = parseNonManagedRegionSections(agentsContent, 1);
    }
  }

  const otherAlwaysOnFiles = [];
  const foundClaude = findCaseInsensitiveRootFile(rootDir, 'CLAUDE.md');
  if (foundClaude.exists && foundClaude.fullPath) {
    const claudeContent = readTextIfExists(foundClaude.fullPath) ?? '';
    const trimmedClaude = claudeContent.trim();
    const isBridgeOnly =
      trimmedClaude === '@AGENTS.md' || trimmedClaude === '@./AGENTS.md';
    if (!isBridgeOnly) {
      otherAlwaysOnFiles.push({
        path: foundClaude.filename,
        kind: 'claude-non-bridge',
        lineCount: countLines(claudeContent),
        bytes: Buffer.byteLength(claudeContent, 'utf8'),
      });
    }
  }

  const cursorRulesLegacyPath = path.join(rootDir, '.cursorrules');
  if (isFile(cursorRulesLegacyPath)) {
    const text = readTextIfExists(cursorRulesLegacyPath) ?? '';
    otherAlwaysOnFiles.push({
      path: '.cursorrules',
      kind: 'cursorrules-legacy',
      lineCount: countLines(text),
      bytes: Buffer.byteLength(text, 'utf8'),
    });
  }

  const copilotPath = path.join(rootDir, '.github', 'copilot-instructions.md');
  if (isFile(copilotPath)) {
    const text = readTextIfExists(copilotPath) ?? '';
    otherAlwaysOnFiles.push({
      path: '.github/copilot-instructions.md',
      kind: 'copilot-instructions',
      lineCount: countLines(text),
      bytes: Buffer.byteLength(text, 'utf8'),
    });
  }

  const cursorRuleSplit = classifyCursorRules(rootDir);
  otherAlwaysOnFiles.push(...cursorRuleSplit.alwaysOn);

  const otherLines = otherAlwaysOnFiles.reduce((acc, f) => acc + f.lineCount, 0);
  const otherBytes = otherAlwaysOnFiles.reduce((acc, f) => acc + f.bytes, 0);
  const alwaysOnTotalLines = totalAgentsLines + otherLines;
  const alwaysOnTotalBytes = agentsBytes + otherBytes;
  const estimatedAlwaysOnTokens = Math.ceil(alwaysOnTotalBytes / 4);

  const { referencedPaths, brokenPointers } =
    agentsContent !== null
      ? validateAgentsMdPointers(agentsContent, rootDir, {
          lazyDirs: extraLazyDirs,
        })
      : { referencedPaths: [], brokenPointers: [] };

  const { nestedAgentsMd, workspacePackages } =
    scanNestedAgentsAndWorkspaces(rootDir);
  const { managedReferences, customReferences } = scanReferencesTier3(rootDir);
  const repoDocs = scanRepoDocs(rootDir);
  const skillsReport = auditSkills(rootDir, parsedConfig);

  const referencedSet = new Set(referencedPaths.map((r) => r.path));
  function isCoveredByPointer(candidatePath) {
    if (referencedSet.has(candidatePath)) {
      return true;
    }
    for (const refPath of referencedSet) {
      if (
        !NON_COVERING_CONTAINER_DIRS.has(refPath) &&
        candidatePath.startsWith(`${refPath}/`)
      ) {
        return true;
      }
    }
    return false;
  }

  const artifactDirs = new Set([
    'docs/issues',
    'docs/specs',
    'docs/plans',
    'docs/solutions',
    'docs/superpowers/specs',
    'docs/superpowers/plans',
    ...extraLazyDirs.map(normalizeRelPath),
  ]);

  const unindexedCandidates = [
    ...customReferences.map((r) => r.path),
    ...nestedAgentsMd.map((n) => n.path),
    ...repoDocs.filter((docPath) => {
      for (const artDir of artifactDirs) {
        if (artDir && docPath.startsWith(`${artDir}/`) && isCoveredByPointer(artDir)) {
          return false;
        }
      }
      return true;
    }),
  ];

  const unindexedDocs =
    agentsContent !== null
      ? [...new Set(unindexedCandidates)]
          .filter((cand) => !isCoveredByPointer(cand))
          .sort(lexCompare)
      : [...new Set(unindexedCandidates)].sort(lexCompare);

  const nonManagedPointers = extractPointersFromMarkdown(nonManagedCombinedText);
  const hasResolvedDocPointer = nonManagedPointers.some((ptr) => {
    const p = ptr.path;
    if (NON_COVERING_CONTAINER_DIRS.has(p)) {
      return false;
    }
    if (
      p.startsWith('docs/') ||
      p.startsWith('.agents/references/') ||
      p.endsWith('/AGENTS.md')
    ) {
      const full = path.join(rootDir, p);
      return (
        isFile(full) ||
        isDirectory(full) ||
        DEFAULT_LAZY_DIRS.includes(p) ||
        extraLazyDirs.map(normalizeRelPath).includes(p)
      );
    }
    return false;
  });

  const hasContextMapHeading = sections.some((sec) =>
    /^#{2,3}\s+(?:context\s+map|documentation(?:\s+map|\s+index)?|references|where\s+to\s+look)\b/i.test(
      sec.heading,
    ),
  );
  const hasContextMap = Boolean(hasContextMapHeading || hasResolvedDocPointer);

  const combinedAlwaysOnTokens =
    estimatedAlwaysOnTokens + skillsReport.estimatedMetadataTokens;

  const findings = [];

  if (!foundAgents.exists || agentsContent === null) {
    findings.push({
      id: 'missing-agents-md',
      severity: 'high',
      tier: 1,
      title: 'Root AGENTS.md is missing',
      detail: 'No root AGENTS.md index file was found in this repository.',
      recommendation:
        'Run /reporig to scaffold a concise Tier 1 AGENTS.md index with a Context map and deterministic workflow rules.',
    });
  }

  if (hasMalformedFence) {
    findings.push({
      id: 'malformed-reporig-fence',
      severity: 'high',
      tier: 1,
      title: 'Malformed reporig fence markers in AGENTS.md',
      detail: `Found unmatched or out-of-order ${FENCE_START} / ${FENCE_END} markers.`,
      recommendation:
        'Repair or reconcile AGENTS.md via /reporig so exactly one start marker precedes one end marker.',
    });
  }

  if (
    alwaysOnTotalLines > TOTAL_LINE_BUDGET ||
    alwaysOnTotalBytes > TOTAL_BYTE_BUDGET
  ) {
    findings.push({
      id: 'tier1-over-ceiling',
      severity: 'high',
      tier: 1,
      title: 'Always-on Tier 1 instructions exceed ceiling budget',
      detail: `Always-on instruction files total ${alwaysOnTotalLines} lines and ${alwaysOnTotalBytes} bytes (ceiling: ${TOTAL_LINE_BUDGET} lines / ${TOTAL_BYTE_BUDGET} bytes).`,
      recommendation:
        'Extract detailed architecture essays, runbooks, and style guides into .agents/references/<topic>.md and link them from a concise Tier 1 Context map.',
    });
  } else if (alwaysOnTotalLines > TARGET_TOTAL_LINE_BUDGET) {
    findings.push({
      id: 'tier1-over-target',
      severity: 'low',
      tier: 1,
      title: 'Always-on Tier 1 instructions exceed 100-line target',
      detail: `Always-on instruction files total ${alwaysOnTotalLines} lines (target: <= ${TARGET_TOTAL_LINE_BUDGET} lines, ceiling: ${TOTAL_LINE_BUDGET} lines).`,
      recommendation:
        'Consider moving secondary notes into .agents/references/ pointers to keep root AGENTS.md near 100 lines.',
    });
  }

  const bloatedSections = sections.filter((s) => s.exceedsSectionLimit);
  if (bloatedSections.length > 0) {
    const formattedList = bloatedSections
      .map((s) => `${s.heading} (${s.lineCount} lines)`)
      .join(', ');
    findings.push({
      id: 'monolithic-wiki-sections',
      severity: alwaysOnTotalLines > TARGET_TOTAL_LINE_BUDGET ? 'high' : 'medium',
      tier: 1,
      title: 'Inline wiki or runbook sections in root AGENTS.md',
      detail: `Non-managed sections exceed the ${NON_MANAGED_SECTION_LINE_LIMIT}-line Tier 1 section budget or inline directory trees/code blocks: ${formattedList}.`,
      recommendation:
        'Extract deep domain sections into Tier 3 .agents/references/<slug>.md files (or Tier 2 <subdir>/AGENTS.md for package-specific rules) and replace them with 1-line Context map pointers.',
    });
  }

  if (brokenPointers.length > 0) {
    const formattedBroken = brokenPointers
      .map((b) => `${b.path} (line ${b.line})`)
      .join(', ');
    findings.push({
      id: 'broken-context-pointers',
      severity: 'high',
      tier: 1,
      title: 'Broken file or directory pointers in AGENTS.md',
      detail: `Referenced paths do not exist on disk: ${formattedBroken}.`,
      recommendation:
        'Update or remove stale paths in AGENTS.md so every Tier 1 pointer resolves cleanly.',
    });
  }

  if (otherAlwaysOnFiles.length > 0) {
    const fileSummary = otherAlwaysOnFiles
      .map((f) => `${f.path} (${f.lineCount} lines)`)
      .join(', ');
    findings.push({
      id: 'fragmented-always-on-files',
      severity: 'medium',
      tier: 1,
      title: 'Fragmented always-on instruction files outside AGENTS.md',
      detail: `Additional root rules load alongside or instead of AGENTS.md: ${fileSummary}.`,
      recommendation:
        'Consolidate universal rules into AGENTS.md, bridge CLAUDE.md via @AGENTS.md (or remove CLAUDE.md and set claudeBridge: false in .agents/reporig.json for Claude Code v2.1.277+), and move path-specific rules into Tier 2 scoped files or .agents/references/.',
    });
  }

  if (foundAgents.exists && agentsContent !== null) {
    const staleCmds = detectStaleDocumentedCommands(agentsContent, rootDir);
    if (
      staleCmds.missingScripts.length > 0 ||
      staleCmds.lockfileMismatch !== null
    ) {
      const detailParts = [];
      if (staleCmds.missingScripts.length > 0) {
        detailParts.push(
          `Scripts not found in root package.json: ${staleCmds.missingScripts.join(', ')}.`,
        );
      }
      if (staleCmds.lockfileMismatch !== null) {
        const mismatch = staleCmds.lockfileMismatch;
        detailParts.push(
          `Root ${mismatch.lockfileName} establishes ${mismatch.expectedPm}, but ${foundAgents.filename} invokes ${mismatch.documentedPms.join(', ')} without mentioning ${mismatch.expectedPm}.`,
        );
      }
      findings.push({
        id: 'stale-documented-commands',
        severity: 'medium',
        tier: 1,
        title: 'Documented commands in AGENTS.md do not match repository manifests',
        detail: detailParts.join(' '),
        recommendation:
          'Update AGENTS.md commands so every named script exists in package.json and matches the repository lockfile package manager.',
      });
    }
  }

  const gitignorePath = path.join(rootDir, '.gitignore');
  const hasGitignore = isFile(gitignorePath);
  const hasProjectManifest = PROJECT_MANIFEST_FILES.some((name) =>
    isFile(path.join(rootDir, name)),
  );
  if (hasGitignore || hasProjectManifest) {
    const gitignoreContent = hasGitignore ? readTextIfExists(gitignorePath) : null;
    if (!hasSecretsGitignoreHygiene(gitignoreContent)) {
      findings.push({
        id: 'missing-secrets-gitignore',
        severity: 'medium',
        tier: 1,
        title: 'Repository .gitignore is missing .env* secrets hygiene',
        detail: hasGitignore
          ? 'Root .gitignore does not ignore .env* files (with !.env.example exception).'
          : 'Repository has project manifests without a root .gitignore ignoring .env* files (and !.env.example).',
        recommendation:
          'Add .env* and !.env.example to root .gitignore so local environment secrets are never committed.',
      });
    }
  }

  if (foundAgents.exists && unindexedDocs.length > 0) {
    findings.push({
      id: 'missing-context-map',
      severity: hasContextMap ? 'low' : 'medium',
      tier: 1,
      title: 'Existing repository docs or scoped AGENTS.md files are unindexed in root AGENTS.md',
      detail: `Unindexed Tier 2/3 files: ${unindexedDocs.join(', ')}.`,
      recommendation:
        'Add concise pointers under ## Context map in root AGENTS.md so agents can discover these files on demand.',
    });
  }

  const bloatedNested = nestedAgentsMd.filter((n) => n.exceedsLimit);
  if (bloatedNested.length > 0) {
    findings.push({
      id: 'nested-agents-md-bloated',
      severity: 'medium',
      tier: 2,
      title: 'Oversized subdirectory AGENTS.md files',
      detail: `Scoped AGENTS.md files exceed ${NESTED_AGENTS_LINE_LIMIT} lines: ${bloatedNested.map((n) => `${n.path} (${n.lineCount} lines)`).join(', ')}.`,
      recommendation:
        'Keep subdirectory AGENTS.md files focused on local package overrides and move deep runbooks into .agents/references/.',
    });
  }

  if (
    skillsReport.installedCount > SKILL_COUNT_ADVISORY_LIMIT ||
    skillsReport.estimatedMetadataTokens > SKILL_METADATA_TOKEN_LIMIT
  ) {
    const isMedium =
      skillsReport.installedCount > SKILL_COUNT_MEDIUM_LIMIT ||
      skillsReport.estimatedMetadataTokens > SKILL_METADATA_TOKEN_MEDIUM_LIMIT;
    const packHint =
      skillsReport.unfilteredMultiSkillPacks.length > 0
        ? ` Unfiltered multi-skill packs: ${skillsReport.unfilteredMultiSkillPacks.join(', ')}.`
        : '';
    findings.push({
      id: 'skill-metadata-bloat',
      severity: isMedium ? 'medium' : 'low',
      tier: 1,
      title: 'High always-on skill frontmatter count in Tier 1 discovery',
      detail: `${skillsReport.installedCount} installed skills inject ~${skillsReport.estimatedMetadataTokens} frontmatter tokens on every turn.${packHint}`,
      recommendation:
        'Use per-pack selectedSkills filtering in .agents/reporig.json via /reporig to keep only skills relevant to this repository stack.',
    });
  }

  if (skillsReport.oversizedSkills.length > 0) {
    findings.push({
      id: 'oversized-skill-bodies',
      severity: 'low',
      tier: 2,
      title: 'Installed SKILL.md bodies exceed 500-line progressive disclosure limit',
      detail: `Oversized skills: ${skillsReport.oversizedSkills.map((s) => `${s.name} (${s.lineCount} lines)`).join(', ')}.`,
      recommendation:
        'Keep SKILL.md playbooks concise (<= 500 lines) and split deep reference tables or templates into skill references/ subdirectories.',
    });
  }

  if (skillsReport.separateClaudeSkills.length > 0) {
    findings.push({
      id: 'separate-claude-skills',
      severity: 'low',
      tier: 2,
      title: 'Unconsolidated skills in .claude/skills/',
      detail: `Separate .claude/skills directories not unified under .agents/skills/: ${skillsReport.separateClaudeSkills.join(', ')}.`,
      recommendation:
        'Consolidate skills into .agents/skills/ with /reporig (--migrate-claude-skills) so every coding harness loads the same Tier 2 skills.',
    });
  }

  // Licensing and third-party notices evaluation
  const hostLicense = detectRepoLicense(rootDir);
  const configuredPacks =
    parsedConfig.valid && Array.isArray(parsedConfig.config?.skills?.packs)
      ? parsedConfig.config.skills.packs
      : [];
  const thirdPartyNoticesMode = parsedConfig.valid
    ? (parsedConfig.config?.skills?.thirdPartyNotices ?? 'none')
    : 'none';
  const licensingPacks = [];

  for (const pack of configuredPacks) {
    const effectivePackLicense = pack.license ??
      lookupKnownPackLicense(pack.source) ?? {
        spdx: 'unknown',
        licenseFile: null,
        noticeFile: null,
        copyright: null,
      };
    const compat = evaluateLicenseCompatibility(
      hostLicense,
      effectivePackLicense,
      pack.source,
    );
    licensingPacks.push({
      source: pack.source,
      spdx: effectivePackLicense.spdx ?? 'unknown',
      licenseFile:
        effectivePackLicense.licenseFile ??
        (effectivePackLicense.hasLicenseFile ? 'LICENSE' : null),
      noticeFile:
        effectivePackLicense.noticeFile ??
        (effectivePackLicense.hasNoticeFile ? 'NOTICE' : null),
      compatibility: compat.status,
      severity: compat.severity,
      code: compat.code,
      message: compat.message,
    });
  }

  const hasSelfSkills =
    SELF_SKILL_NAMES.some((name) =>
      isFile(path.join(rootDir, '.agents', 'skills', name, 'SKILL.md')),
    ) || Boolean(parsedConfig.valid && parsedConfig.config?.skills?.selfLicense);
  if (
    hasSelfSkills &&
    !licensingPacks.some((entry) => entry.source === 'timothyjordan/reporig')
  ) {
    const selfLicense =
      (parsedConfig.valid ? parsedConfig.config?.skills?.selfLicense : null) ??
      REPORIG_SELF_LICENSE;
    const selfCompat = evaluateLicenseCompatibility(
      hostLicense,
      selfLicense,
      'timothyjordan/reporig',
    );
    licensingPacks.push({
      source: 'timothyjordan/reporig',
      spdx: selfLicense.spdx ?? REPORIG_SELF_LICENSE.spdx,
      licenseFile:
        selfLicense.licenseFile ??
        (selfLicense.hasLicenseFile ? 'LICENSE' : null),
      noticeFile:
        selfLicense.noticeFile ??
        (selfLicense.hasNoticeFile ? 'NOTICE' : null),
      compatibility: selfCompat.status,
      severity: selfCompat.severity,
      code: selfCompat.code,
      message: selfCompat.message,
    });
  }

  const noticesDrift = parsedConfig.valid
    ? checkThirdPartyNoticesDrift(rootDir, parsedConfig.config)
    : { drifted: false, missing: false, reasons: [], requiresSkillSync: false };
  const noticesPresent =
    thirdPartyNoticesMode === 'file'
      ? isFile(path.join(rootDir, THIRD_PARTY_NOTICES_REL_PATH))
      : thirdPartyNoticesMode === 'per-skill'
        ? !noticesDrift.missing && (configuredPacks.length > 0 || hasSelfSkills)
        : false;

  const incompatiblePacks = licensingPacks.filter(
    (p) => p.compatibility === 'incompatible',
  );
  if (incompatiblePacks.length > 0) {
    const hasIncompatibleSelf = incompatiblePacks.some(
      (p) => p.source === 'timothyjordan/reporig',
    );
    const hasIncompatibleConfigured = incompatiblePacks.some(
      (p) => p.source !== 'timothyjordan/reporig',
    );
    const title =
      hasIncompatibleSelf && !hasIncompatibleConfigured
        ? 'Self-vendored reporig skills conflict with host repository license'
        : 'Vendored skill packs conflict with host repository license';
    const recommendation =
      hasIncompatibleSelf && !hasIncompatibleConfigured
        ? 'Self-vendored timothyjordan/reporig skills are licensed under Apache-2.0 and are not managed through skills.packs; confirm whether the host repository allows GPL-2.0-or-later or LGPL-2.1-or-later terms, or add a license exception or NOTICE.'
        : hasIncompatibleSelf
          ? 'Remove incompatible configured packs via /reporig. For self-vendored timothyjordan/reporig skills (Apache-2.0, not managed through skills.packs), confirm whether the host repository allows GPL-2.0-or-later or LGPL-2.1-or-later terms or add a license exception.'
          : 'Remove incompatible copyleft, ShareAlike, or non-commercial packs via /reporig or review redistribution terms before shipping.';
    findings.push({
      id: 'incompatible-pack-license',
      severity: 'high',
      tier: 2,
      title,
      detail: incompatiblePacks.map((p) => p.message).join(' '),
      recommendation,
    });
  }

  const unlicensedPacks = licensingPacks.filter(
    (p) => p.code === 'missing-license' || p.code === 'partial-license-coverage',
  );
  if (unlicensedPacks.length > 0) {
    findings.push({
      id: 'missing-pack-license',
      severity: hostLicense.isOpenSource ? 'medium' : 'low',
      tier: 2,
      title: 'Vendored skill packs lack complete upstream license coverage',
      detail: unlicensedPacks
        .map((p) =>
          p.code === 'partial-license-coverage'
            ? p.message
            : `${p.source} (${p.spdx})`,
        )
        .join(', '),
      recommendation:
        'Verify upstream license terms or remove unlicensed packs before redistributing this repository.',
    });
  }

  const readmeOnlyPacks = licensingPacks.filter(
    (p) => p.code === 'readme-only-license',
  );
  if (hostLicense.isOpenSource && readmeOnlyPacks.length > 0) {
    findings.push({
      id: 'readme-only-pack-license',
      severity: 'low',
      tier: 2,
      title: 'Vendored skill packs declare license in README only without a root LICENSE file',
      detail: readmeOnlyPacks.map((p) => `${p.source} (${p.spdx} in README only)`).join(', '),
      recommendation:
        'Review upstream redistribution terms or note the README-only license declaration in .agents/THIRD_PARTY_NOTICES.md.',
    });
  }

  const isAuditModeWithSelfSkills =
    parsedConfig.valid &&
    parsedConfig.config?.managementMode === 'audit' &&
    hasSelfSkills;

  if (
    hostLicense.isOpenSource &&
    (configuredPacks.length > 0 || isAuditModeWithSelfSkills)
  ) {
    if (thirdPartyNoticesMode === 'none') {
      const vendoredSummary =
        configuredPacks.length > 0
          ? `vendors ${configuredPacks.length} skill pack(s)`
          : 'self-vendors reporig skills';
      findings.push({
        id: 'missing-third-party-notices',
        severity: 'medium',
        tier: 2,
        title: 'Third-party license notices are not configured for open-source repository',
        detail: `Repository is licensed under ${hostLicense.spdx} and ${vendoredSummary} with skills.thirdPartyNotices set to "none".`,
        recommendation:
          'Run /reporig and set skills.thirdPartyNotices to "file" (.agents/THIRD_PARTY_NOTICES.md) or "per-skill" to preserve upstream copyright, NOTICE, and modification disclosures.',
      });
    } else if (noticesDrift.drifted) {
      findings.push({
        id: 'missing-third-party-notices',
        severity: 'medium',
        tier: 2,
        title: 'Third-party license notices are missing or out of sync',
        detail: noticesDrift.reasons.join(' '),
        recommendation:
          'Run /reporig apply (or update-skills) to regenerate third-party license notices.',
      });
    }
  }

  // Deterministic opt-in Agentic Execution Advisories (never drive status)
  const advisories = [];
  if (foundAgents.exists && agentsContent !== null) {
    const strippedAgents = stripHtmlComments(agentsContent);
    const manifestChecks = detectManifestCheckCommands(rootDir);
    if (
      manifestChecks.displayCommands.length > 0 &&
      !manifestChecks.matchPatterns.some((re) => re.test(strippedAgents))
    ) {
      advisories.push({
        id: 'exec-verification-loop',
        tier: 1,
        title: 'AGENTS.md does not document detected verification commands',
        detail: `Repository manifests define runnable check commands (${manifestChecks.displayCommands.join(', ')}), but none appear in root ${foundAgents.filename}.`,
        recommendation:
          'Document canonical build, lint, typecheck, and test commands in AGENTS.md and require agents to verify green output before claiming completion.',
      });
    }

    if (!hasAutonomyOrSafetyCues(agentsContent)) {
      advisories.push({
        id: 'exec-autonomy-tiers',
        tier: 1,
        title: 'AGENTS.md does not define explicit safety or autonomy boundaries',
        detail: `Root ${foundAgents.filename} has no detectable safety/boundary heading or explicit guardrail cues (such as ask-first gates or never/do-not hard stops).`,
        recommendation:
          'Consider adding a concise Always / Ask-first / Never boundary list for high-blast-radius actions (dependencies, migrations, CI/deploy edits, shared branches, secrets).',
      });
    }
  }

  const ackSet = new Set(
    parsedConfig.valid &&
      Array.isArray(parsedConfig.config?.audit?.acknowledgedFindings)
      ? parsedConfig.config.audit.acknowledgedFindings
      : [],
  );

  const annotatedFindings = findings.map((item) => ({
    ...item,
    acknowledged: ackSet.has(item.id),
  }));
  const annotatedAdvisories = advisories.map((item) => ({
    ...item,
    acknowledged: ackSet.has(item.id),
  }));

  const rubricMeta = loadAuditRubricMeta();
  const rubric = {
    version: rubricMeta.version,
    lastReviewed: rubricMeta.lastReviewed,
    harnesses: rubricMeta.harnesses,
    rules: rubricMeta.rules,
    coreRuleIds: rubricMeta.coreRuleIds,
    advisoryRuleIds: rubricMeta.advisoryRuleIds,
  };

  const migrationTriggerIds = new Set([
    'malformed-reporig-fence',
    'tier1-over-ceiling',
    'monolithic-wiki-sections',
    'broken-context-pointers',
    'fragmented-always-on-files',
  ]);

  const hasExistingInstructionFootprint =
    foundAgents.exists || otherAlwaysOnFiles.length > 0;
  const needsProgressiveDisclosureMigration = Boolean(
    hasExistingInstructionFootprint &&
      annotatedFindings.some((f) => migrationTriggerIds.has(f.id)),
  );

  let status = 'healthy';
  if (
    needsProgressiveDisclosureMigration ||
    annotatedFindings.some((f) => f.id === 'missing-agents-md')
  ) {
    status = 'needs-migration';
  } else if (
    annotatedFindings.some((f) => f.severity !== 'low' || !f.acknowledged)
  ) {
    status = 'needs-recommendations';
  }

  return {
    ok: true,
    status,
    needsProgressiveDisclosureMigration,
    rubric,
    budgets: {
      targetLines: TARGET_TOTAL_LINE_BUDGET,
      ceilingLines: TOTAL_LINE_BUDGET,
      managedCeilingLines: MANAGED_LINE_BUDGET,
      ceilingBytes: TOTAL_BYTE_BUDGET,
      nonManagedSectionLineLimit: NON_MANAGED_SECTION_LINE_LIMIT,
      nestedAgentsLineLimit: NESTED_AGENTS_LINE_LIMIT,
      skillBodyLineLimit: SKILL_BODY_LINE_LIMIT,
      skillCountAdvisoryLimit: SKILL_COUNT_ADVISORY_LIMIT,
      skillMetadataTokenLimit: SKILL_METADATA_TOKEN_LIMIT,
    },
    tier1: {
      agentsMd: {
        exists: foundAgents.exists,
        filename: foundAgents.filename,
        hasReporigFence,
        totalLines: totalAgentsLines,
        nonManagedLines,
        managedLines,
        bytes: agentsBytes,
        hasContextMap,
        sections,
      },
      otherAlwaysOnFiles,
      alwaysOnTotalLines,
      alwaysOnTotalBytes,
      estimatedAlwaysOnTokens,
      combinedAlwaysOnTokens,
      pointers: {
        referencedPaths,
        brokenPointers,
        unindexedDocs,
      },
    },
    tier2: {
      nestedAgentsMd,
      scopedRuleFiles: cursorRuleSplit.scoped,
      workspacePackages,
      skills: skillsReport,
    },
    tier3: {
      managedReferences,
      customReferences,
      repoDocs,
    },
    licensing: {
      hostLicense,
      thirdPartyNoticesMode,
      noticesPresent,
      noticesDrifted: noticesDrift.drifted,
      noticesDriftReasons: noticesDrift.reasons,
      packs: licensingPacks,
    },
    findings: annotatedFindings,
    advisories: annotatedAdvisories,
  };
}
