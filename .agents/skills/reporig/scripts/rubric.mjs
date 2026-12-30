import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_AUDIT_RUBRIC_PATH = fileURLToPath(
  new URL('../references/audit-rubric.md', import.meta.url),
);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const KEBAB_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VALID_CATEGORIES = new Set(['core', 'advisory']);
const VALID_DETECTIONS = new Set(['deterministic', 'hybrid', 'semantic']);

function lexCompare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function unquoteScalar(raw) {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function emptyRubricResult(error) {
  return {
    ok: false,
    version: null,
    lastReviewed: null,
    harnesses: [],
    rules: [],
    coreRuleIds: [],
    advisoryRuleIds: [],
    error,
  };
}

function parseFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return {
      ok: false,
      error: 'Audit rubric is missing YAML frontmatter delimited by --- lines.',
    };
  }

  const lines = match[1].replace(/\r\n/g, '\n').split('\n');
  let version = null;
  let lastReviewed = null;
  const harnesses = [];
  let collectingHarnesses = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      continue;
    }

    if (collectingHarnesses) {
      const itemMatch = rawLine.match(/^\s*-\s+(.+)$/);
      if (itemMatch) {
        const val = unquoteScalar(itemMatch[1]);
        if (val.length > 0) {
          harnesses.push(val);
        }
        continue;
      }
      collectingHarnesses = false;
    }

    const kvMatch = rawLine.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      continue;
    }
    const key = kvMatch[1];
    const valueRaw = kvMatch[2].trim();

    if (key === 'rubricVersion') {
      version = unquoteScalar(valueRaw);
    } else if (key === 'lastReviewed') {
      lastReviewed = unquoteScalar(valueRaw);
    } else if (key === 'harnesses') {
      if (valueRaw.length === 0) {
        collectingHarnesses = true;
      } else if (valueRaw.startsWith('[') && valueRaw.endsWith(']')) {
        const inner = valueRaw.slice(1, -1).trim();
        if (inner.length > 0) {
          for (const part of inner.split(',')) {
            const val = unquoteScalar(part);
            if (val.length > 0) {
              harnesses.push(val);
            }
          }
        }
      } else {
        const val = unquoteScalar(valueRaw);
        if (val.length > 0) {
          harnesses.push(val);
        }
      }
    }
  }

  if (!version || !ISO_DATE_RE.test(version)) {
    return {
      ok: false,
      error: `Audit rubric frontmatter must specify rubricVersion in YYYY-MM-DD format (got "${String(version)}").`,
    };
  }
  if (!lastReviewed || !ISO_DATE_RE.test(lastReviewed)) {
    return {
      ok: false,
      error: `Audit rubric frontmatter must specify lastReviewed in YYYY-MM-DD format (got "${String(lastReviewed)}").`,
    };
  }

  const dedupedHarnesses = [...new Set(harnesses)].sort(lexCompare);
  return {
    ok: true,
    version,
    lastReviewed,
    harnesses: dedupedHarnesses,
    body: markdown.slice(match[0].length),
  };
}

function parseRuleMetaLine(line, ruleId) {
  const metaMatch = line.match(/^Meta:\s*(.+)$/);
  if (!metaMatch) {
    return {
      ok: false,
      error: `Rule "${ruleId}" is missing a valid "Meta:" metadata line.`,
    };
  }

  const fields = {};
  for (const segment of metaMatch[1].split('|')) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex === -1) {
      continue;
    }
    const key = segment.slice(0, eqIndex).trim();
    const val = segment.slice(eqIndex + 1).trim();
    if (key.length > 0) {
      fields[key] = val;
    }
  }

  if (!VALID_CATEGORIES.has(fields.category)) {
    return {
      ok: false,
      error: `Rule "${ruleId}" has invalid category "${String(fields.category)}" (expected core or advisory).`,
    };
  }
  if (!fields.scope || !KEBAB_ID_RE.test(fields.scope)) {
    return {
      ok: false,
      error: `Rule "${ruleId}" has invalid scope "${String(fields.scope)}".`,
    };
  }
  if (!VALID_DETECTIONS.has(fields.detection)) {
    return {
      ok: false,
      error: `Rule "${ruleId}" has invalid detection "${String(fields.detection)}".`,
    };
  }
  if (!fields.updated || !ISO_DATE_RE.test(fields.updated)) {
    return {
      ok: false,
      error: `Rule "${ruleId}" has invalid updated date "${String(fields.updated)}" (expected YYYY-MM-DD).`,
    };
  }

  return {
    ok: true,
    rule: {
      id: ruleId,
      category: fields.category,
      scope: fields.scope,
      detection: fields.detection,
      updated: fields.updated,
    },
  };
}

export function parseAuditRubricMarkdown(markdown) {
  if (typeof markdown !== 'string' || markdown.trim().length === 0) {
    return emptyRubricResult('Audit rubric content must be a non-empty string.');
  }

  const fm = parseFrontmatter(markdown);
  if (!fm.ok) {
    return emptyRubricResult(fm.error);
  }

  const lines = fm.body.replace(/\r\n/g, '\n').split('\n');
  const rules = [];
  const seenIds = new Set();

  for (let i = 0; i < lines.length; i += 1) {
    const headingMatch = lines[i].match(/^###\s+\[([^\]]+)\]\s*$/);
    if (!headingMatch) {
      continue;
    }
    const ruleId = headingMatch[1].trim();
    if (!KEBAB_ID_RE.test(ruleId)) {
      return emptyRubricResult(
        `Audit rubric rule ID "${ruleId}" must be non-empty kebab-case.`,
      );
    }
    if (seenIds.has(ruleId)) {
      return emptyRubricResult(
        `Audit rubric contains duplicate rule ID "${ruleId}".`,
      );
    }

    let metaLine = null;
    for (let j = i + 1; j < lines.length; j += 1) {
      const candidate = lines[j].trim();
      if (candidate.length === 0) {
        continue;
      }
      if (/^#{1,6}\s+/.test(candidate)) {
        break;
      }
      metaLine = candidate;
      break;
    }

    if (!metaLine) {
      return emptyRubricResult(
        `Audit rubric rule "${ruleId}" is missing a Meta: line.`,
      );
    }

    const parsedMeta = parseRuleMetaLine(metaLine, ruleId);
    if (!parsedMeta.ok) {
      return emptyRubricResult(parsedMeta.error);
    }

    seenIds.add(ruleId);
    rules.push(parsedMeta.rule);
  }

  if (rules.length === 0) {
    return emptyRubricResult(
      'Audit rubric contains no rule definitions (expected ### [rule-id] headings with Meta: lines).',
    );
  }

  const coreRuleIds = rules
    .filter((r) => r.category === 'core')
    .map((r) => r.id)
    .sort(lexCompare);
  const advisoryRuleIds = rules
    .filter((r) => r.category === 'advisory')
    .map((r) => r.id)
    .sort(lexCompare);

  return {
    ok: true,
    version: fm.version,
    lastReviewed: fm.lastReviewed,
    harnesses: fm.harnesses,
    rules,
    coreRuleIds,
    advisoryRuleIds,
    error: null,
  };
}

export function loadAuditRubricMeta(rubricPath = DEFAULT_AUDIT_RUBRIC_PATH) {
  const targetPath =
    typeof rubricPath === 'string' && rubricPath.trim().length > 0
      ? rubricPath
      : DEFAULT_AUDIT_RUBRIC_PATH;

  let text;
  try {
    text = fs.readFileSync(targetPath, 'utf8');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ...emptyRubricResult(`Failed to read audit rubric at ${targetPath}: ${message}`),
      path: targetPath,
    };
  }

  const parsed = parseAuditRubricMarkdown(text);
  return {
    ...parsed,
    path: targetPath,
  };
}

export function getRubricChangedRuleIds(rubricMeta, previousVersion = null) {
  if (!rubricMeta || !Array.isArray(rubricMeta.rules)) {
    return [];
  }
  const prev =
    typeof previousVersion === 'string' && previousVersion.trim().length > 0
      ? previousVersion.trim()
      : null;

  const ids = new Set();
  for (const rule of rubricMeta.rules) {
    if (!rule || typeof rule.id !== 'string' || rule.id.length === 0) {
      continue;
    }
    if (prev === null) {
      ids.add(rule.id);
    } else if (typeof rule.updated === 'string' && rule.updated > prev) {
      ids.add(rule.id);
    }
  }
  return [...ids].sort(lexCompare);
}
