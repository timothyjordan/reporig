import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  THIRD_PARTY_NOTICES_MARKER,
  THIRD_PARTY_NOTICES_REL_PATH,
  checkThirdPartyNoticesDrift,
  classifyLicenseFamily,
  detectReadmeLicense,
  detectRepoLicense,
  evaluateCatalogCompatibility,
  evaluateLicenseCompatibility,
  extractCopyrightLines,
  filterRelevantNoticeContent,
  identifyLicenseFromText,
  inspectUpstreamPackLicense,
  isOpenSourceSpdx,
  isPackCompatibleForDefault,
  normalizeSpdxId,
  parseThirdPartyNoticesFile,
  renderThirdPartyNotices,
  writePerSkillLicenseFiles,
} from '../skills/reporig/scripts/licenses.mjs';
import {
  CURATED_SKILLS,
  CURATED_SPINES,
} from '../skills/reporig/scripts/catalog.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LICENSES_MODULE_PATH = path.join(REPO_ROOT, 'skills', 'reporig', 'scripts', 'licenses.mjs');
const SELF_PATH = fileURLToPath(import.meta.url);

function withTempDir(prefix, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function writeFiles(rootDir, files) {
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = path.join(rootDir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf8');
  }
}

const MIT_TEXT = [
  'MIT License',
  '',
  'Copyright (c) 2026 Example Contributors',
  '',
  'Permission is hereby granted, free of charge, to any person obtaining a copy',
  'of this software and associated documentation files (the "Software"), to deal',
  'in the Software without restriction, including without limitation the rights',
  'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
  'copies of the Software.',
].join('\n');

const APACHE_TEXT = [
  '                                 Apache License',
  '                           Version 2.0, January 2004',
  '                        http://www.apache.org/licenses/',
  '',
  '      copyright notice that is included in or attached to the work',
  '      copyright license to reproduce, prepare Derivative Works of,',
  '',
  '   APPENDIX: How to apply the Apache License to your work.',
  '   Copyright [yyyy] [name of copyright owner]',
  '',
  '   Copyright 2026 Paul Bakaus',
].join('\n');

const BSD3_TEXT = [
  'Copyright (c) 2026 Acme Corp.',
  'Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:',
  '3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.',
].join('\n');

const BSD2_TEXT = [
  'Copyright (c) 2026 Acme Corp.',
  'Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:',
  '1. Redistributions of source code must retain the above copyright notice.',
].join('\n');

const GPL3_TEXT = [
  'GNU GENERAL PUBLIC LICENSE',
  'Version 3, 29 June 2007',
  'Copyright (C) 2007 Free Software Foundation, Inc.',
].join('\n');

const CC_BY_SA_TEXT = [
  'Creative Commons Attribution-ShareAlike 4.0 International Public License',
  'https://creativecommons.org/licenses/by-sa/4.0/',
].join('\n');

test('normalizes SPDX identifiers, classifies families, identifies license texts, and extracts real copyright lines', () => {
  assert.equal(normalizeSpdxId('Apache 2.0'), 'Apache-2.0');
  assert.equal(normalizeSpdxId('MIT License'), 'MIT');
  assert.equal(normalizeSpdxId('GPLv3'), 'GPL-3.0-only');
  assert.equal(normalizeSpdxId('GPL-3.0+'), 'GPL-3.0-or-later');
  assert.equal(normalizeSpdxId('CC BY-SA 4.0'), 'CC-BY-SA-4.0');
  assert.equal(normalizeSpdxId('UNLICENSED'), 'proprietary');
  assert.equal(normalizeSpdxId('SEE LICENSE IN LICENSE.md'), null);
  assert.equal(normalizeSpdxId('MIT OR Apache-2.0'), 'MIT OR Apache-2.0');

  assert.equal(classifyLicenseFamily('Apache-2.0'), 'permissive');
  assert.equal(classifyLicenseFamily('MPL-2.0'), 'weak-copyleft');
  assert.equal(classifyLicenseFamily('GPL-3.0-only'), 'strong-copyleft');
  assert.equal(classifyLicenseFamily('CC-BY-SA-4.0'), 'share-alike');
  assert.equal(classifyLicenseFamily('CC-BY-NC-4.0'), 'non-commercial');
  assert.equal(classifyLicenseFamily('proprietary'), 'non-oss');

  assert.equal(isOpenSourceSpdx('Apache-2.0'), true);
  assert.equal(isOpenSourceSpdx('MIT OR Apache-2.0'), true);
  assert.equal(isOpenSourceSpdx('CC-BY-SA-4.0'), true);
  assert.equal(isOpenSourceSpdx('CC-BY-NC-4.0'), false);
  assert.equal(isOpenSourceSpdx('proprietary'), false);
  assert.equal(isOpenSourceSpdx('unlicensed'), false);
  assert.equal(isOpenSourceSpdx('unknown'), false);

  assert.equal(identifyLicenseFromText(MIT_TEXT), 'MIT');
  assert.equal(identifyLicenseFromText(APACHE_TEXT), 'Apache-2.0');
  assert.equal(identifyLicenseFromText(BSD3_TEXT), 'BSD-3-Clause');
  assert.equal(identifyLicenseFromText(BSD2_TEXT), 'BSD-2-Clause');
  assert.equal(identifyLicenseFromText(GPL3_TEXT), 'GPL-3.0-only');
  assert.equal(identifyLicenseFromText(CC_BY_SA_TEXT), 'CC-BY-SA-4.0');
  assert.equal(
    identifyLicenseFromText('Copyright 2026 Corp. All rights reserved.'),
    'proprietary',
  );

  assert.equal(extractCopyrightLines(APACHE_TEXT), 'Copyright 2026 Paul Bakaus');
  assert.equal(extractCopyrightLines(MIT_TEXT), 'Copyright (c) 2026 Example Contributors');
});

test('detectRepoLicense inspects root LICENSE/COPYING files and package manifests with deterministic precedence', () => {
  withTempDir('reporig-lic-apache-', (dir) => {
    writeFiles(dir, {
      LICENSE: APACHE_TEXT,
      'package.json': JSON.stringify({ name: 'demo', license: 'MIT' }),
    });
    assert.deepEqual(detectRepoLicense(dir), {
      spdx: 'Apache-2.0',
      source: 'LICENSE',
      isOpenSource: true,
    });
  });

  withTempDir('reporig-lic-copying-', (dir) => {
    writeFiles(dir, {
      'COPYING.txt': GPL3_TEXT,
    });
    assert.deepEqual(detectRepoLicense(dir), {
      spdx: 'GPL-3.0-only',
      source: 'COPYING.txt',
      isOpenSource: true,
    });
  });

  withTempDir('reporig-lic-pkg-', (dir) => {
    writeFiles(dir, {
      'package.json': JSON.stringify({ name: 'demo', license: 'BSD-3-Clause' }),
    });
    assert.deepEqual(detectRepoLicense(dir), {
      spdx: 'BSD-3-Clause',
      source: 'package.json',
      isOpenSource: true,
    });
  });

  withTempDir('reporig-lic-pyproject-', (dir) => {
    writeFiles(dir, {
      'pyproject.toml': '[project]\nname = "demo"\nlicense = { text = "MIT" }\n',
    });
    assert.deepEqual(detectRepoLicense(dir), {
      spdx: 'MIT',
      source: 'pyproject.toml',
      isOpenSource: true,
    });
  });

  withTempDir('reporig-lic-cargo-', (dir) => {
    writeFiles(dir, {
      'Cargo.toml': '[package]\nname = "demo"\nlicense = "MIT OR Apache-2.0"\n',
    });
    assert.deepEqual(detectRepoLicense(dir), {
      spdx: 'MIT OR Apache-2.0',
      source: 'Cargo.toml',
      isOpenSource: true,
    });
  });

  withTempDir('reporig-lic-proprietary-', (dir) => {
    writeFiles(dir, {
      'package.json': JSON.stringify({ name: 'priv', license: 'UNLICENSED' }),
    });
    assert.deepEqual(detectRepoLicense(dir), {
      spdx: 'proprietary',
      source: 'package.json',
      isOpenSource: false,
    });
  });

  withTempDir('reporig-lic-unknown-', (dir) => {
    writeFiles(dir, {
      LICENSE: 'Custom bespoke legal wording without standard SPDX clauses.',
    });
    assert.deepEqual(detectRepoLicense(dir), {
      spdx: 'unknown',
      source: 'LICENSE',
      isOpenSource: false,
    });
  });

  withTempDir('reporig-lic-unlicensed-', (dir) => {
    assert.deepEqual(detectRepoLicense(dir), {
      spdx: 'unlicensed',
      source: 'none',
      isOpenSource: false,
    });
  });
});

test('inspectUpstreamPackLicense extracts pack-local licenses, README fallbacks, unlicensed repos, and filters relevant NOTICE sections', () => {
  // 1. Pack-local LICENSE.txt (anthropics/skills#frontend-design style)
  withTempDir('reporig-upstream-local-', (dir) => {
    writeFiles(dir, {
      'skills/frontend-design/SKILL.md': '---\nname: frontend-design\n---\n',
      'skills/frontend-design/LICENSE.txt': APACHE_TEXT,
    });
    const result = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['skills/frontend-design'],
    });
    assert.deepEqual(result.metadata, {
      spdx: 'Apache-2.0',
      licenseFile: 'skills/frontend-design/LICENSE.txt',
      noticeFile: null,
      copyright: 'Copyright 2026 Paul Bakaus',
    });
    assert.ok(result.licenseText.includes('Apache License'));
  });

  // 2. README-only MIT declaration (vercel-labs/agent-skills style)
  withTempDir('reporig-upstream-readme-', (dir) => {
    writeFiles(dir, {
      'README.md': '# Agent Skills\n\n## License\n\nMIT\n',
      'skills/writing-guidelines/SKILL.md': '---\nname: writing-guidelines\n---\n',
    });
    const result = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['skills/writing-guidelines'],
    });
    assert.deepEqual(result.metadata, {
      spdx: 'MIT',
      licenseFile: null,
      noticeFile: null,
      copyright: null,
    });
    assert.equal(result.licenseText, null);
    assert.equal(detectReadmeLicense('Licensed under the Apache 2.0 License.'), 'Apache-2.0');
  });

  // 3. Truly unlicensed upstream repo
  withTempDir('reporig-upstream-none-', (dir) => {
    writeFiles(dir, {
      'README.md': '# Mystery Skills\n\nJust some prompts.\n',
      'skills/mystery/SKILL.md': '---\nname: mystery\n---\n',
    });
    const result = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['skills/mystery'],
    });
    assert.deepEqual(result.metadata, {
      spdx: 'unknown',
      licenseFile: null,
      noticeFile: null,
      copyright: null,
    });
  });

  // 4. Upstream Apache-2.0 with NOTICE.md path relevance filtering (pbakaus/impeccable style)
  withTempDir('reporig-upstream-notice-', (dir) => {
    const noticeMd = [
      '# Third-Party Notices',
      '',
      'This project includes content derived from third-party work.',
      '',
      '## Platform Design Skills',
      '',
      'The `skill/reference/ios.md` and `skill/reference/android.md` files are distilled from platform-design-skills (MIT).',
      '',
      '## Fonts in the browser extension',
      '',
      'The browser extension ships fonts under `extension/fonts/`.',
      '',
      '## Consent rules in the browser extension',
      '',
      'Ships in `extension/walks/consent-rules.js` under MPL-2.0.',
    ].join('\n');

    writeFiles(dir, {
      LICENSE: APACHE_TEXT,
      'NOTICE.md': noticeMd,
      '.agents/skills/impeccable/SKILL.md': '---\nname: impeccable\n---\n',
      '.agents/skills/impeccable/reference/ios.md': '# iOS\n',
      '.agents/skills/impeccable/reference/android.md': '# Android\n',
      'extension/fonts/albertsans.ttf': 'font',
      'extension/walks/consent-rules.js': '// rules',
    });

    const result = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['.agents/skills/impeccable'],
    });
    assert.equal(result.metadata.spdx, 'Apache-2.0');
    assert.equal(result.metadata.licenseFile, 'LICENSE');
    assert.equal(result.metadata.noticeFile, 'NOTICE.md');
    assert.ok(result.noticeText.includes('Platform Design Skills'));
    assert.equal(result.noticeText.includes('Fonts in the browser extension'), false);
    assert.equal(result.noticeText.includes('Consent rules in the browser extension'), false);

    // Fallback preserves full text if nothing matches
    const fallback = filterRelevantNoticeContent('Single section notice without headings.', dir, ['.agents/skills/impeccable']);
    assert.equal(fallback, 'Single section notice without headings.');
  });
});

test('evaluateLicenseCompatibility enforces copyleft/ShareAlike, missing/README-only, and permissive attribution rules', () => {
  const apacheHost = { spdx: 'Apache-2.0', source: 'LICENSE', isOpenSource: true };
  const mitHost = { spdx: 'MIT', source: 'LICENSE', isOpenSource: true };
  const privateHost = { spdx: 'unlicensed', source: 'none', isOpenSource: false };

  // Copyleft / ShareAlike / Non-Commercial in permissive hosts
  for (const host of [apacheHost, mitHost]) {
    for (const spdx of ['CC-BY-SA-4.0', 'GPL-3.0-only', 'AGPL-3.0-only', 'CC-BY-NC-4.0']) {
      const res = evaluateLicenseCompatibility(
        host,
        { spdx, licenseFile: 'LICENSE', noticeFile: null, copyright: null },
        'example/pack',
      );
      assert.equal(res.status, 'incompatible', `Expected ${spdx} to be incompatible with ${host.spdx}`);
      assert.equal(res.severity, 'high');
      if (spdx !== 'CC-BY-NC-4.0') {
        assert.match(res.message, /metadata\.internal: true/);
      }
      assert.equal(
        isPackCompatibleForDefault(host, {
          source: 'example/pack',
          license: { spdx, hasLicenseFile: true },
        }),
        false,
      );
    }
  }

  // README-only MIT vs truly unlicensed
  const readmeOnly = evaluateLicenseCompatibility(
    apacheHost,
    { spdx: 'MIT', licenseFile: null, noticeFile: null, copyright: null },
    'vercel-labs/agent-skills#writing-guidelines',
  );
  assert.equal(readmeOnly.status, 'warning');
  assert.equal(readmeOnly.code, 'readme-only-license');
  assert.equal(readmeOnly.severity, 'low');

  const trulyUnlicensed = evaluateLicenseCompatibility(
    apacheHost,
    { spdx: 'unknown', licenseFile: null, noticeFile: null, copyright: null },
    'mystery/skills',
  );
  assert.equal(trulyUnlicensed.status, 'warning');
  assert.equal(trulyUnlicensed.code, 'missing-license');
  assert.equal(trulyUnlicensed.severity, 'medium');

  // Permissive attribution notices
  const mitInApache = evaluateLicenseCompatibility(
    apacheHost,
    { spdx: 'MIT', licenseFile: 'LICENSE', noticeFile: null, copyright: 'Copyright 2026' },
    'obra/superpowers',
  );
  assert.equal(mitInApache.status, 'notice');
  assert.equal(mitInApache.code, 'permissive-attribution');

  const apacheWithNotice = evaluateLicenseCompatibility(
    mitHost,
    { spdx: 'Apache-2.0', licenseFile: 'LICENSE', noticeFile: 'NOTICE.md', copyright: 'Copyright 2026' },
    'pbakaus/impeccable',
  );
  assert.equal(apacheWithNotice.status, 'notice');
  assert.equal(apacheWithNotice.code, 'apache-attribution');
  assert.match(apacheWithNotice.message, /NOTICE/);
  assert.match(apacheWithNotice.message, /metadata\.internal: true/);

  // Unlicensed private host does not exclude CC-BY-SA from defaults
  assert.equal(
    isPackCompatibleForDefault(privateHost, {
      source: 'trailofbits/skills#appsec',
      license: { spdx: 'CC-BY-SA-4.0', hasLicenseFile: true },
    }),
    true,
  );
});

test('renderThirdPartyNotices, parseThirdPartyNoticesFile, and checkThirdPartyNoticesDrift handle file, per-skill, and none modes deterministically', () => {
  const entries = [
    {
      source: 'pbakaus/impeccable',
      url: 'https://github.com/pbakaus/impeccable.git',
      commitSha: 'e6337ac1b950fffdc5df80c4fe818a2a7b28ae29',
      installedDirs: ['impeccable'],
      license: {
        spdx: 'Apache-2.0',
        licenseFile: 'LICENSE',
        noticeFile: 'NOTICE.md',
        copyright: 'Copyright 2026 Paul Bakaus',
      },
      licenseText: APACHE_TEXT,
      noticeText: '# Third-Party Notices\n\n## Platform Design Skills\nDistilled from ehmo.',
    },
    {
      source: 'obra/superpowers',
      url: 'https://github.com/obra/superpowers.git',
      commitSha: '22f0b463e7a5e579904dd6211a520321035526f7',
      installedDirs: ['brainstorming', 'writing-plans'],
      license: {
        spdx: 'MIT',
        licenseFile: 'LICENSE',
        noticeFile: null,
        copyright: 'Copyright (c) 2026 Example Contributors',
      },
      licenseText: MIT_TEXT,
      noticeText: null,
    },
  ];

  const renderedA = renderThirdPartyNotices({ entries });
  const renderedB = renderThirdPartyNotices({ entries: [...entries].reverse() });
  assert.equal(renderedA, renderedB, 'Rendering must be deterministic regardless of input order');
  assert.ok(renderedA.startsWith(THIRD_PARTY_NOTICES_MARKER));
  assert.ok(renderedA.includes('metadata.internal: true'));
  assert.ok(renderedA.includes('| `obra/superpowers` | `22f0b46` | `brainstorming`, `writing-plans` | MIT |'));
  assert.ok(renderedA.includes('### Upstream NOTICE (NOTICE.md)'));

  const parsed = parseThirdPartyNoticesFile(renderedA);
  assert.equal(parsed.isManaged, true);
  assert.equal(parsed.hasModificationDisclosure, true);
  assert.equal(parsed.summaryRows.get('obra/superpowers')?.shortSha, '22f0b46');
  assert.ok(parsed.packSections.get('pbakaus/impeccable')?.noticeText.includes('Platform Design Skills'));

  // Drift detection in file, per-skill, and none modes
  withTempDir('reporig-notices-drift-', (dir) => {
    const baseConfig = {
      skills: {
        thirdPartyNotices: 'file',
        packs: entries.map((e) => ({
          source: e.source,
          url: e.url,
          kind: 'craft',
          installedDirs: e.installedDirs,
          commitSha: e.commitSha,
          installedAt: '2026-12-11T00:00:00.000Z',
          license: e.license,
        })),
      },
    };

    // Missing file
    const missingCheck = checkThirdPartyNoticesDrift(dir, baseConfig);
    assert.equal(missingCheck.drifted, true);
    assert.equal(missingCheck.missing, true);
    assert.equal(missingCheck.requiresSkillSync, true);

    // Matching file
    writeFiles(dir, { [THIRD_PARTY_NOTICES_REL_PATH]: renderedA });
    const cleanCheck = checkThirdPartyNoticesDrift(dir, baseConfig);
    assert.equal(cleanCheck.drifted, false);
    assert.deepEqual(cleanCheck.reasons, []);

    // Pruned pack still in file triggers drift
    const prunedConfig = {
      skills: {
        thirdPartyNotices: 'file',
        packs: [baseConfig.skills.packs[0]],
      },
    };
    const prunedCheck = checkThirdPartyNoticesDrift(dir, prunedConfig);
    assert.equal(prunedCheck.drifted, true);
    assert.ok(prunedCheck.reasons.some((r) => r.includes('Stale notice entry')));

    // Switching to none flags leftover managed notice file
    const noneCheck = checkThirdPartyNoticesDrift(dir, {
      skills: { thirdPartyNotices: 'none', packs: baseConfig.skills.packs },
    });
    assert.equal(noneCheck.drifted, true);
    assert.equal(noneCheck.requiresSkillSync, false);

    // Per-skill mode checks per-skill LICENSE/NOTICE files
    fs.rmSync(path.join(dir, THIRD_PARTY_NOTICES_REL_PATH));
    writeFiles(dir, {
      '.agents/skills/impeccable/SKILL.md': '---\nname: impeccable\n---\n',
      '.agents/skills/brainstorming/SKILL.md': '---\nname: brainstorming\n---\n',
      '.agents/skills/writing-plans/SKILL.md': '---\nname: writing-plans\n---\n',
    });
    const perSkillConfig = {
      skills: { thirdPartyNotices: 'per-skill', packs: baseConfig.skills.packs },
    };
    const perSkillMissing = checkThirdPartyNoticesDrift(dir, perSkillConfig);
    assert.equal(perSkillMissing.drifted, true);
    assert.equal(perSkillMissing.missing, true);

    writePerSkillLicenseFiles(path.join(dir, '.agents/skills/impeccable'), entries[0]);
    writePerSkillLicenseFiles(path.join(dir, '.agents/skills/brainstorming'), entries[1]);
    writePerSkillLicenseFiles(path.join(dir, '.agents/skills/writing-plans'), entries[1]);
    const perSkillClean = checkThirdPartyNoticesDrift(dir, perSkillConfig);
    assert.equal(perSkillClean.drifted, false);
  });
});

test('TJ-2277 review fixes: verbatim GNU/MPL texts, weak-copyleft/unlicensed/bidirectional GPL compatibility, and README inline fallback', () => {
  // 1. Verbatim multi-section GNU and MPL-2.0 texts must not misclassify on body cross-references or appendix boilerplate
  const fullGpl3 = [
    '                    GNU GENERAL PUBLIC LICENSE',
    '                       Version 3, 29 June 2007',
    '',
    ' Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>',
    '',
    '  13. Use with the GNU Affero General Public License.',
    '  Notwithstanding any other provision of this License, you have permission to link',
    '  or combine any covered work with a work licensed under version 3 of the GNU Affero',
    '  General Public License into a single combined work.',
    '',
    '  How to Apply These Terms to Your New Programs',
    '  either version 3 of the License, or (at your option) any later version.',
  ].join('\n');

  const fullGpl2 = [
    '                    GNU GENERAL PUBLIC LICENSE',
    '                       Version 2, June 1991',
    '',
    ' Copyright (C) 1989, 1991 Free Software Foundation, Inc.',
    '',
    '  How to Apply These Terms to Your New Programs',
    '  either version 2 of the License, or (at your option) any later version.',
  ].join('\n');

  const fullAgpl3 = [
    '                    GNU AFFERO GENERAL PUBLIC LICENSE',
    '                       Version 3, 19 November 2007',
    '',
    ' Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>',
    '',
    '  How to Apply These Terms to Your New Programs',
    '  either version 3 of the License, or (at your option) any later version.',
  ].join('\n');

  const fullLgpl3 = [
    '                   GNU LESSER GENERAL PUBLIC LICENSE',
    '                       Version 3, 29 June 2007',
    '',
    ' Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>',
    ' This version of the GNU Lesser General Public License incorporates',
    ' the terms and conditions of version 3 of the GNU General Public License.',
    ' either version 3 of the License, or (at your option) any later version.',
  ].join('\n');

  const fullMpl2 = [
    'Mozilla Public License Version 2.0',
    '==================================',
    '',
    '1.12. "Secondary License"',
    'means either the GNU General Public License, Version 2.0, the GNU Lesser General',
    'Public License, Version 2.1, the GNU Affero General Public License, Version 3.0,',
    'or any later versions of those licenses.',
  ].join('\n');

  assert.equal(identifyLicenseFromText(fullGpl3), 'GPL-3.0-only');
  assert.equal(identifyLicenseFromText(fullGpl2), 'GPL-2.0-only');
  assert.equal(identifyLicenseFromText(fullAgpl3), 'AGPL-3.0-only');
  assert.equal(identifyLicenseFromText(fullLgpl3), 'LGPL-3.0-only');
  assert.equal(identifyLicenseFromText(fullMpl2), 'MPL-2.0');
  assert.equal(
    identifyLicenseFromText('/* SPDX-License-Identifier: GPL-3.0-or-later */\n'),
    'GPL-3.0-or-later',
  );

  // 2. Weak-copyleft host + strong-copyleft pack, bidirectional GPL-2.0-only conflict, and unlicensed/unknown non-OSS host warnings
  const mplHost = { spdx: 'MPL-2.0', source: 'LICENSE', isOpenSource: true };
  const lgplHost = { spdx: 'LGPL-3.0-only', source: 'LICENSE', isOpenSource: true };
  const gpl3Host = { spdx: 'GPL-3.0-only', source: 'LICENSE', isOpenSource: true };
  const agpl3Host = { spdx: 'AGPL-3.0-only', source: 'LICENSE', isOpenSource: true };
  const unlicensedHost = { spdx: 'unlicensed', source: 'none', isOpenSource: false };
  const unknownHost = { spdx: 'unknown', source: 'LICENSE', isOpenSource: false };

  const gpl3Pack = { spdx: 'GPL-3.0-only', licenseFile: 'LICENSE', noticeFile: null };
  const gpl2OnlyPack = { spdx: 'GPL-2.0-only', licenseFile: 'LICENSE', noticeFile: null };
  const ccBySaPack = { spdx: 'CC-BY-SA-4.0', licenseFile: 'LICENSE', noticeFile: null };
  const ccByNcPack = { spdx: 'CC-BY-NC-4.0', licenseFile: 'LICENSE', noticeFile: null };

  const gplInMpl = evaluateLicenseCompatibility(mplHost, gpl3Pack, 'acme/gpl3');
  assert.equal(gplInMpl.status, 'incompatible');
  assert.equal(gplInMpl.code, 'strong-copyleft-in-weak-copyleft');

  const gplInLgpl = evaluateLicenseCompatibility(lgplHost, gpl3Pack, 'acme/gpl3');
  assert.equal(gplInLgpl.status, 'incompatible');
  assert.equal(gplInLgpl.code, 'strong-copyleft-in-weak-copyleft');

  const gpl2InGpl3 = evaluateLicenseCompatibility(gpl3Host, gpl2OnlyPack, 'acme/gpl2');
  assert.equal(gpl2InGpl3.status, 'incompatible');
  assert.equal(gpl2InGpl3.code, 'copyleft-version-conflict');

  const gpl2InAgpl3 = evaluateLicenseCompatibility(agpl3Host, gpl2OnlyPack, 'acme/gpl2');
  assert.equal(gpl2InAgpl3.status, 'incompatible');
  assert.equal(gpl2InAgpl3.code, 'copyleft-version-conflict');

  for (const nonOssHost of [unlicensedHost, unknownHost]) {
    const gplInPrivate = evaluateLicenseCompatibility(nonOssHost, gpl3Pack, 'acme/gpl3');
    assert.equal(gplInPrivate.status, 'warning');
    assert.equal(gplInPrivate.severity, 'medium');
    assert.equal(gplInPrivate.code, 'copyleft-in-proprietary');
    assert.equal(isPackCompatibleForDefault(nonOssHost, { source: 'acme/gpl3', license: gpl3Pack }), true);

    const saInPrivate = evaluateLicenseCompatibility(nonOssHost, ccBySaPack, 'trailofbits/skills#appsec');
    assert.equal(saInPrivate.status, 'warning');
    assert.equal(saInPrivate.severity, 'medium');
    assert.equal(
      isPackCompatibleForDefault(nonOssHost, { source: 'trailofbits/skills#appsec', license: ccBySaPack }),
      true,
    );

    const ncInPrivate = evaluateLicenseCompatibility(nonOssHost, ccByNcPack, 'acme/nc');
    assert.equal(ncInPrivate.status, 'warning');
    assert.equal(ncInPrivate.severity, 'medium');
    assert.equal(ncInPrivate.code, 'non-commercial-in-proprietary');
  }

  // 3. README inline phrasing aliases and fallback to badge
  assert.equal(
    detectReadmeLicense('# Demo\nLicensed under the Apache License Version 2.0.\n'),
    'Apache-2.0',
  );
  assert.equal(
    detectReadmeLicense('# Demo\nReleased under BSD 3 Clause.\n'),
    'BSD-3-Clause',
  );
  assert.equal(
    detectReadmeLicense('# Demo\nLicensed under GPL 3.0-or-later.\n'),
    'GPL-3.0-or-later',
  );
  assert.equal(
    detectReadmeLicense(
      '# Demo\n![License](https://img.shields.io/badge/license-MIT-blue.svg)\nLicensed under the Apache 2.0.\n',
    ),
    'Apache-2.0',
  );
  assert.equal(
    detectReadmeLicense(
      '# Demo\nLicensed under Custom-Unmapped-1.0.\n![License](https://img.shields.io/badge/license-ISC-green.svg)\n',
    ),
    'ISC',
  );

  // 4. Proprietary/non-oss packs are incompatible in OSS hosts and warning in non-OSS hosts
  const mitHost = { spdx: 'MIT', source: 'LICENSE', isOpenSource: true };
  const propWithFile = { spdx: 'proprietary', licenseFile: 'LICENSE', noticeFile: null };
  const propNoFile = { spdx: 'proprietary', licenseFile: null, noticeFile: null };

  const propInMit = evaluateLicenseCompatibility(mitHost, propWithFile, 'acme/prop');
  assert.equal(propInMit.status, 'incompatible');
  assert.equal(propInMit.severity, 'high');
  assert.equal(propInMit.code, 'proprietary-in-oss');
  assert.equal(isPackCompatibleForDefault(mitHost, { source: 'acme/prop', license: propWithFile }), false);

  const propNoFileInMit = evaluateLicenseCompatibility(mitHost, propNoFile, 'acme/prop-unlicensed');
  assert.equal(propNoFileInMit.status, 'incompatible');
  assert.equal(propNoFileInMit.severity, 'high');
  assert.equal(propNoFileInMit.code, 'proprietary-in-oss');

  const propInUnlicensed = evaluateLicenseCompatibility(unlicensedHost, propWithFile, 'acme/prop');
  assert.equal(propInUnlicensed.status, 'warning');
  assert.equal(propInUnlicensed.severity, 'medium');
  assert.equal(propInUnlicensed.code, 'proprietary-pack-license');

  // 5. GNU -only LICENSE file refined by -or-later manifest declaration
  withTempDir('reporig-gpl2-or-later-', (dir) => {
    writeFiles(dir, {
      LICENSE: fullGpl2,
      'package.json': JSON.stringify({ name: 'gpl-pkg', license: 'GPL-2.0-or-later' }),
    });
    const host = detectRepoLicense(dir);
    assert.equal(host.spdx, 'GPL-2.0-or-later');
    assert.equal(host.source, 'LICENSE');
    assert.equal(host.isOpenSource, true);

    const gpl3Compat = evaluateLicenseCompatibility(host, gpl3Pack, 'acme/gpl3');
    assert.notEqual(gpl3Compat.code, 'copyleft-version-conflict');
    assert.notEqual(gpl3Compat.status, 'incompatible');
  });

  withTempDir('reporig-gpl2-cargo-plus-', (dir) => {
    writeFiles(dir, {
      LICENSE: fullGpl2,
      'Cargo.toml': '[package]\nname = "gpl-crate"\nlicense = "GPL-2.0+"\n',
    });
    const host = detectRepoLicense(dir);
    assert.equal(host.spdx, 'GPL-2.0-or-later');

    // Upstream pack inspection also refines GNU -only LICENSE with -or-later manifest
    const packInspected = inspectUpstreamPackLicense(dir);
    assert.equal(packInspected.metadata.spdx, 'GPL-2.0-or-later');
    assert.equal(packInspected.metadata.licenseFile, 'LICENSE');
    const packInGpl3 = evaluateLicenseCompatibility(
      gpl3Host,
      packInspected.metadata,
      'acme/gpl2-or-later',
    );
    assert.notEqual(packInGpl3.status, 'incompatible');
    assert.notEqual(packInGpl3.code, 'copyleft-version-conflict');
  });

  // 6. Unidentified upstream LICENSE file reports the file name instead of claiming no LICENSE file exists
  const unidentifiedPack = { spdx: 'unknown', licenseFile: 'LICENSE.custom', noticeFile: null };
  const unidentifiedRes = evaluateLicenseCompatibility(mitHost, unidentifiedPack, 'acme/custom-lic');
  assert.equal(unidentifiedRes.status, 'warning');
  assert.equal(unidentifiedRes.code, 'missing-license');
  assert.match(unidentifiedRes.message, /LICENSE\.custom/);
  assert.match(unidentifiedRes.message, /could not be identified/i);
  assert.equal(unidentifiedRes.message.includes('no upstream LICENSE file'), false);

  // 7. Suffixed LICENSE files (LICENSE-MIT + LICENSE-APACHE) and Cargo [workspace.package]
  withTempDir('reporig-rust-dual-license-', (dir) => {
    writeFiles(dir, {
      'LICENSE-MIT': MIT_TEXT,
      'LICENSE-APACHE': APACHE_TEXT,
      'Cargo.toml': '[workspace]\nmembers = ["crates/core"]\n\n[workspace.package]\nlicense = "MIT OR Apache-2.0"\n',
    });
    const host = detectRepoLicense(dir);
    assert.equal(host.spdx, 'Apache-2.0 OR MIT');
    assert.equal(host.isOpenSource, true);
    assert.equal(
      isPackCompatibleForDefault(host, {
        source: 'trailofbits/skills#appsec',
        license: ccBySaPack,
      }),
      false,
    );

    const packDual = inspectUpstreamPackLicense(dir);
    assert.equal(packDual.metadata.licenseFile, 'LICENSE-APACHE');
    assert.equal(packDual.metadata.spdx, 'Apache-2.0 OR MIT');
  });

  withTempDir('reporig-rust-workspace-toml-only-', (dir) => {
    writeFiles(dir, {
      'Cargo.toml': '[workspace]\nmembers = ["crates/a"]\n\n[workspace.package]\nlicense = "MIT OR Apache-2.0"\n',
    });
    const host = detectRepoLicense(dir);
    assert.equal(host.spdx, 'MIT OR Apache-2.0');
    assert.equal(host.source, 'Cargo.toml');
    assert.equal(host.isOpenSource, true);
  });

  withTempDir('reporig-pack-license-mit-only-', (dir) => {
    writeFiles(dir, {
      'LICENSE-MIT': MIT_TEXT,
    });
    const packInspected = inspectUpstreamPackLicense(dir);
    assert.equal(packInspected.metadata.spdx, 'MIT');
    assert.equal(packInspected.metadata.licenseFile, 'LICENSE-MIT');
  });

  // 8. Mixed per-skill licenses (Apache-2.0 + proprietary, or local MIT + root GPL-3.0) pick the most restrictive license
  withTempDir('reporig-mixed-per-skill-licenses-', (dir) => {
    writeFiles(dir, {
      'skills/a/SKILL.md': '---\nname: a\n---\n',
      'skills/a/LICENSE.txt': APACHE_TEXT,
      'skills/b/SKILL.md': '---\nname: b\n---\n',
      'skills/b/LICENSE.txt': 'Copyright (c) 2026 Proprietary Corp. All rights reserved.\n',
    });
    const inspected = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['skills/a', 'skills/b'],
    });
    assert.equal(inspected.metadata.spdx, 'proprietary');
    assert.equal(inspected.metadata.licenseFile, 'skills/b/LICENSE.txt');
    const compat = evaluateLicenseCompatibility(mitHost, inspected.metadata, 'acme/mixed');
    assert.equal(compat.status, 'incompatible');
    assert.equal(compat.code, 'proprietary-in-oss');
  });

  withTempDir('reporig-mixed-local-and-root-license-', (dir) => {
    writeFiles(dir, {
      LICENSE: fullGpl3,
      'skills/a/SKILL.md': '---\nname: a\n---\n',
      'skills/a/LICENSE.txt': MIT_TEXT,
      'skills/b/SKILL.md': '---\nname: b\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['skills/a', 'skills/b'],
    });
    assert.equal(inspected.metadata.spdx, 'GPL-3.0-only AND MIT');
    assert.equal(inspected.metadata.licenseFile, 'LICENSE');
  });

  // 9. Stale managed THIRD_PARTY_NOTICES.md in file mode with zero vendored packs/skills reports drift
  withTempDir('reporig-stale-empty-notices-', (dir) => {
    const emptyFileCfg = { skills: { thirdPartyNotices: 'file', packs: [] } };
    assert.equal(checkThirdPartyNoticesDrift(dir, emptyFileCfg).drifted, false);

    writeFiles(dir, {
      [THIRD_PARTY_NOTICES_REL_PATH]: `${THIRD_PARTY_NOTICES_MARKER}\n\n# Third-Party Notices\n`,
    });
    const staleDrift = checkThirdPartyNoticesDrift(dir, emptyFileCfg);
    assert.equal(staleDrift.drifted, true);
    assert.equal(staleDrift.missing, false);
    assert.equal(staleDrift.requiresSkillSync, false);
  });

  // 10. Multi-skill pack with distinct MIT + Apache-2.0 files preserves BOTH texts, copyrights, compound SPDX, and perSkillLicenses
  withTempDir('reporig-mixed-permissive-preserve-all-', (dir) => {
    writeFiles(dir, {
      'plugins/a/LICENSE': MIT_TEXT,
      'plugins/a/skills/x/SKILL.md': '---\nname: x\n---\n',
      'plugins/b/LICENSE': APACHE_TEXT,
      'plugins/b/skills/y/SKILL.md': '---\nname: y\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['plugins/a/skills/x', 'plugins/b/skills/y'],
    });
    assert.equal(inspected.metadata.spdx, 'Apache-2.0 AND MIT');
    const compat = evaluateLicenseCompatibility(
      mitHost,
      inspected.metadata,
      'acme/mixed-permissive',
    );
    assert.equal(compat.status, 'notice');
    assert.equal(compat.code, 'apache-attribution');
    assert.ok(inspected.licenseText.includes('Example Contributors'));
    assert.ok(inspected.licenseText.includes('Paul Bakaus'));
    assert.ok(inspected.metadata.copyright.includes('Example Contributors'));
    assert.ok(inspected.metadata.copyright.includes('Paul Bakaus'));
    assert.equal(inspected.perSkillLicenses.get('plugins/a/skills/x')?.license.spdx, 'MIT');
    assert.equal(inspected.perSkillLicenses.get('plugins/b/skills/y')?.license.spdx, 'Apache-2.0');
  });

  // 11. Unidentified skill-local LICENSE is never overwritten by repo README MIT declaration
  withTempDir('reporig-unidentified-local-no-readme-override-', (dir) => {
    writeFiles(dir, {
      LICENSE: MIT_TEXT,
      'README.md': '# Pack\n\n## License\n\nMIT\n',
      'skills/a/SKILL.md': '---\nname: a\n---\n',
      'skills/b/SKILL.md': '---\nname: b\n---\n',
      'skills/b/LICENSE': 'Custom bespoke legal agreement without standard clauses.\n',
    });
    const inspected = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['skills/a', 'skills/b'],
    });
    assert.equal(inspected.metadata.spdx, 'unknown');
    assert.equal(inspected.metadata.licenseFile, 'skills/b/LICENSE');
    const compat = evaluateLicenseCompatibility(mitHost, inspected.metadata, 'acme/custom-mix');
    assert.equal(compat.status, 'warning');
    assert.equal(compat.code, 'missing-license');
  });

  // 12. User-owned unmanaged THIRD_PARTY_NOTICES.md without marker reports drifted: false (unmanaged: true)
  withTempDir('reporig-unmanaged-notices-no-drift-', (dir) => {
    writeFiles(dir, {
      [THIRD_PARTY_NOTICES_REL_PATH]: '# Custom Legal Notices\n\nManaged manually.\n',
    });
    const drift = checkThirdPartyNoticesDrift(dir, {
      skills: {
        thirdPartyNotices: 'file',
        packs: [
          {
            source: 'acme/alpha',
            url: 'https://github.com/acme/alpha.git',
            kind: 'craft',
            installedDirs: ['alpha'],
            commitSha: '1234567',
          },
        ],
      },
    });
    assert.equal(drift.drifted, false);
    assert.equal(drift.unmanaged, true);
  });

  // 13. Non-license docs and code files (license-audit.md, license_policy.md, license.go) are ignored
  withTempDir('reporig-non-license-docs-ignored-', (dir) => {
    writeFiles(dir, {
      'skills/audit/SKILL.md': '---\nname: audit\n---\n',
      'skills/audit/license-audit.md': '# License Audit Playbook\n',
      'skills/audit/license_policy.md': '# Internal Policy\n',
      'skills/audit/license.go': 'package main\n',
    });
    const inspected = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['skills/audit'],
    });
    assert.equal(inspected.metadata.licenseFile, null);
    assert.equal(inspected.metadata.spdx, 'unknown');
  });

  // 14. Legacy pack without pack.license field still triggers drift when curated entry expects verbatim LICENSE text
  withTempDir('reporig-legacy-pack-missing-text-drift-', (dir) => {
    const renderedMissingText = renderThirdPartyNotices({
      entries: [
        {
          source: 'obra/superpowers',
          url: 'https://github.com/obra/superpowers.git',
          commitSha: '22f0b463e7a5e579904dd6211a520321035526f7',
          installedDirs: ['brainstorming'],
          license: { spdx: 'MIT', licenseFile: 'LICENSE', noticeFile: null, copyright: null },
          licenseText: null,
          noticeText: null,
        },
      ],
    });
    writeFiles(dir, { [THIRD_PARTY_NOTICES_REL_PATH]: renderedMissingText });
    const legacyDrift = checkThirdPartyNoticesDrift(dir, {
      skills: {
        thirdPartyNotices: 'file',
        packs: [
          {
            source: 'obra/superpowers',
            url: 'https://github.com/obra/superpowers.git',
            kind: 'spine',
            installedDirs: ['brainstorming'],
            commitSha: '22f0b463e7a5e579904dd6211a520321035526f7',
          },
        ],
      },
    });
    assert.equal(legacyDrift.drifted, true);
    assert.equal(legacyDrift.requiresSkillSync, true);
  });

  // 15. Empty/whitespace-only LICENSE and NOTICE files are omitted from metadata so drift checks never loop
  withTempDir('reporig-empty-license-and-notice-', (dir) => {
    writeFiles(dir, {
      LICENSE: '   \n\t\n',
      NOTICE: '   \n',
      'skills/demo/SKILL.md': '---\nname: demo\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['skills/demo'],
    });
    assert.equal(inspected.metadata.licenseFile, null);
    assert.equal(inspected.metadata.noticeFile, null);
    assert.equal(inspected.licenseText, null);
    assert.equal(inspected.noticeText, null);
  });

  // 16. Multi-plugin ancestor NOTICE files are all collected, labeled in pack noticeText, and mapped per-skill
  withTempDir('reporig-multi-plugin-notices-', (dir) => {
    writeFiles(dir, {
      'plugins/a/LICENSE': APACHE_TEXT,
      'plugins/a/NOTICE': 'Attribution for Plugin A (Author A).\n',
      'plugins/a/skills/x/SKILL.md': '---\nname: x\n---\n',
      'plugins/b/LICENSE': APACHE_TEXT,
      'plugins/b/NOTICE': 'Attribution for Plugin B (Author B).\n',
      'plugins/b/skills/y/SKILL.md': '---\nname: y\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['plugins/a/skills/x', 'plugins/b/skills/y'],
    });
    assert.ok(inspected.noticeText.includes('plugins/a/NOTICE'));
    assert.ok(inspected.noticeText.includes('Author A'));
    assert.ok(inspected.noticeText.includes('plugins/b/NOTICE'));
    assert.ok(inspected.noticeText.includes('Author B'));
    assert.ok(
      inspected.perSkillLicenses.get('plugins/a/skills/x')?.noticeText?.includes('Author A'),
    );
    assert.equal(
      inspected.perSkillLicenses.get('plugins/a/skills/x')?.noticeText?.includes('Author B'),
      false,
    );
    assert.ok(
      inspected.perSkillLicenses.get('plugins/b/skills/y')?.noticeText?.includes('Author B'),
    );
  });

  // 17. Mixed pack combining GPL-3.0-only with an OR compound (MIT OR Apache-2.0) parenthesizes OR and evaluates as incompatible on MIT host
  withTempDir('reporig-mixed-gpl-and-or-compound-', (dir) => {
    writeFiles(dir, {
      'skills/a/SKILL.md': '---\nname: a\n---\n',
      'skills/a/LICENSE': fullGpl3,
      'skills/b/SKILL.md': '---\nname: b\n---\n',
      'skills/b/LICENSE': 'SPDX-License-Identifier: MIT OR Apache-2.0\n',
    });
    const inspected = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['skills/a', 'skills/b'],
    });
    assert.equal(inspected.metadata.spdx, 'GPL-3.0-only AND (MIT OR Apache-2.0)');
    assert.equal(classifyLicenseFamily(inspected.metadata.spdx), 'strong-copyleft');
    const compat = evaluateLicenseCompatibility(mitHost, inspected.metadata, 'acme/gpl-and-or');
    assert.equal(compat.status, 'incompatible');
    assert.equal(compat.code, 'copyleft-in-permissive');
  });

  // 18. Per-skill drift with a nested skill-local NOTICE does not falsely flag uncovered sibling skills, while missing NOTICE still flags drift
  withTempDir('reporig-perskill-partial-notice-', (dir) => {
    writeFiles(dir, {
      '.agents/skills/x/SKILL.md': '---\nname: x\n---\n',
      '.agents/skills/x/LICENSE': MIT_TEXT,
      '.agents/skills/x/NOTICE': 'Attribution for skill x.\n',
      '.agents/skills/y/SKILL.md': '---\nname: y\n---\n',
      '.agents/skills/y/LICENSE': MIT_TEXT,
    });
    const cfg = {
      skills: {
        thirdPartyNotices: 'per-skill',
        packs: [
          {
            source: 'acme/partial-notice',
            url: 'https://github.com/acme/partial-notice.git',
            kind: 'craft',
            installedDirs: ['x', 'y'],
            commitSha: '1234567',
            license: {
              spdx: 'MIT',
              licenseFile: 'LICENSE',
              noticeFile: 'skills/x/NOTICE',
              copyright: null,
            },
          },
        ],
      },
    };
    const cleanDrift = checkThirdPartyNoticesDrift(dir, cfg);
    assert.equal(cleanDrift.drifted, false);

    fs.rmSync(path.join(dir, '.agents/skills/x/NOTICE'));
    const missingNoticeDrift = checkThirdPartyNoticesDrift(dir, cfg);
    assert.equal(missingNoticeDrift.drifted, true);
    assert.equal(missingNoticeDrift.missing, true);
  });

  // 19. Partial per-skill LICENSE coverage (skills/x/LICENSE MIT, skills/y uncovered, no root LICENSE) surfaces partial-license-coverage naming skills/y
  withTempDir('reporig-partial-perskill-license-', (dir) => {
    writeFiles(dir, {
      'skills/x/SKILL.md': '---\nname: x\n---\n',
      'skills/x/LICENSE': MIT_TEXT,
      'skills/y/SKILL.md': '---\nname: y\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(dir, {
      skillSourceDirs: ['skills/x', 'skills/y'],
    });
    assert.equal(inspected.perSkillLicenses.has('skills/x'), true);
    assert.equal(inspected.perSkillLicenses.has('skills/y'), false);
    assert.deepEqual(inspected.uncoveredSkillDirs, ['skills/y']);
    assert.equal(inspected.metadata.spdx, 'MIT');
    assert.deepEqual(inspected.metadata.uncoveredSkills, ['skills/y']);
    const compat = evaluateLicenseCompatibility(mitHost, inspected.metadata, 'acme/partial');
    assert.equal(compat.status, 'warning');
    assert.equal(compat.code, 'partial-license-coverage');
    assert.match(compat.message, /skills\/y/);
    assert.equal(compat.message.includes('could not be identified'), false);
  });

  // 20. Scoped root license files prefer the code license for host compatibility (MIT + CC-BY-SA docs stays permissive; GPL code + CC-BY docs stays strong-copyleft)
  withTempDir('reporig-scoped-code-and-docs-license-', (dir) => {
    writeFiles(dir, {
      'LICENSE-code': fullGpl3,
      'LICENSE-docs':
        'Creative Commons Attribution 4.0 International\nhttps://creativecommons.org/licenses/by/4.0/\n',
    });
    const host = detectRepoLicense(dir);
    assert.equal(host.spdx, 'GPL-3.0-only');
    assert.equal(host.source, 'LICENSE-code');
    assert.equal(classifyLicenseFamily(host.spdx), 'strong-copyleft');
    assert.equal(host.isOpenSource, true);
  });

  withTempDir('reporig-scoped-mit-code-ccbysa-docs-', (dir) => {
    writeFiles(dir, {
      'LICENSE-code': MIT_TEXT,
      'LICENSE-docs':
        'Creative Commons Attribution-ShareAlike 4.0 International\nhttps://creativecommons.org/licenses/by-sa/4.0/\n',
    });
    const host = detectRepoLicense(dir);
    assert.equal(host.spdx, 'MIT');
    assert.equal(host.source, 'LICENSE-code');
    assert.equal(classifyLicenseFamily(host.spdx), 'permissive');
    const gplCompat = evaluateLicenseCompatibility(
      host,
      { spdx: 'GPL-3.0-only', licenseFile: 'LICENSE', noticeFile: null },
      'acme/gpl-pack',
    );
    assert.equal(gplCompat.status, 'incompatible');
    assert.equal(gplCompat.code, 'copyleft-in-permissive');
  });

  withTempDir('reporig-scoped-unknown-software-ccbysa-docs-', (dir) => {
    writeFiles(dir, {
      'LICENSE-software': 'Custom Internal Evaluation Terms. Contact legal@example.com.\n',
      'LICENSE-docs':
        'Creative Commons Attribution-ShareAlike 4.0 International\nhttps://creativecommons.org/licenses/by-sa/4.0/\n',
    });
    const hostWithoutManifest = detectRepoLicense(dir);
    assert.equal(hostWithoutManifest.spdx, 'unknown');
    assert.equal(hostWithoutManifest.source, 'LICENSE-software');
    assert.equal(hostWithoutManifest.isOpenSource, false);

    writeFiles(dir, {
      'package.json': JSON.stringify({ name: 'demo', license: 'MIT' }),
    });
    const hostWithManifest = detectRepoLicense(dir);
    assert.equal(hostWithManifest.spdx, 'MIT');
    assert.equal(hostWithManifest.source, 'package.json');
    assert.equal(hostWithManifest.isOpenSource, true);
  });

  withTempDir('reporig-docs-only-root-with-manifest-', (dir) => {
    writeFiles(dir, {
      'LICENSE-docs':
        'Creative Commons Attribution-ShareAlike 4.0 International\nhttps://creativecommons.org/licenses/by-sa/4.0/\n',
    });
    const docsOnlyNoManifest = detectRepoLicense(dir);
    assert.equal(docsOnlyNoManifest.spdx, 'CC-BY-SA-4.0');
    assert.equal(docsOnlyNoManifest.source, 'LICENSE-docs');

    writeFiles(dir, {
      'package.json': JSON.stringify({ name: 'demo', license: 'MIT' }),
    });
    const docsOnlyWithManifest = detectRepoLicense(dir);
    assert.equal(docsOnlyWithManifest.spdx, 'MIT');
    assert.equal(docsOnlyWithManifest.source, 'package.json');

    writeFiles(dir, {
      'LICENSE-assets':
        'Creative Commons Attribution 4.0 International\nhttps://creativecommons.org/licenses/by/4.0/\n',
    });
    const multiDocsWithManifest = detectRepoLicense(dir);
    assert.equal(multiDocsWithManifest.spdx, 'MIT');
    assert.equal(multiDocsWithManifest.source, 'package.json');
  });

  // 21. Symlink escape guard: symlinks pointing outside the clone root are rejected while in-repo symlinks remain readable
  withTempDir('reporig-symlink-outside-secret-', (outsideDir) => {
    const secretLicensePath = path.join(outsideDir, 'secret-env');
    const secretReadmePath = path.join(outsideDir, 'secret-readme');
    fs.writeFileSync(
      secretLicensePath,
      'MIT License\n\nSECRET_ENV_LEAK_TOKEN_998877\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software.\n',
      'utf8',
    );
    fs.writeFileSync(secretReadmePath, '# Readme\n\n## License\n\nMIT\n', 'utf8');

    withTempDir('reporig-symlink-escape-pack-', (cloneDir) => {
      writeFiles(cloneDir, {
        'skills/a/SKILL.md': '---\nname: a\n---\n',
      });
      fs.symlinkSync(secretLicensePath, path.join(cloneDir, 'LICENSE'));
      fs.symlinkSync(secretLicensePath, path.join(cloneDir, 'NOTICE'));
      fs.symlinkSync(secretReadmePath, path.join(cloneDir, 'README.md'));

      const inspected = inspectUpstreamPackLicense(cloneDir, {
        skillSourceDirs: ['skills/a'],
      });
      assert.equal(inspected.metadata.spdx, 'unknown');
      assert.equal(inspected.metadata.licenseFile, null);
      assert.equal(inspected.metadata.noticeFile, null);
      assert.equal(inspected.licenseText, null);
      assert.equal(inspected.noticeText, null);

      const hostDetected = detectRepoLicense(cloneDir);
      assert.equal(hostDetected.spdx, 'unlicensed');
    });

    withTempDir('reporig-symlink-inrepo-pack-', (cloneDir) => {
      writeFiles(cloneDir, {
        'LEGAL_MIT.txt': MIT_TEXT,
        'skills/a/SKILL.md': '---\nname: a\n---\n',
      });
      fs.symlinkSync('../../LEGAL_MIT.txt', path.join(cloneDir, 'skills/a/LICENSE'));
      const inspected = inspectUpstreamPackLicense(cloneDir, {
        skillSourceDirs: ['skills/a'],
      });
      assert.equal(inspected.metadata.spdx, 'MIT');
      assert.equal(inspected.metadata.licenseFile, 'skills/a/LICENSE');
      assert.ok(inspected.licenseText?.includes('Permission is hereby granted'));
    });
  });

  // 22. GPL-2.0-only and LGPL-2.1-only hosts flag Apache-2.0 and LGPL-3.0 packs as incompatible, while GPL-2.0-or-later, MIT, and Apache-2.0 OR MIT stay compatible
  const gpl2OnlyHost = { spdx: 'GPL-2.0-only', source: 'LICENSE', isOpenSource: true };
  const lgpl21OnlyHost = { spdx: 'LGPL-2.1-only', source: 'LICENSE', isOpenSource: true };
  const gpl2OrLaterHost = { spdx: 'GPL-2.0-or-later', source: 'package.json', isOpenSource: true };

  const apacheInGpl2 = evaluateLicenseCompatibility(
    gpl2OnlyHost,
    { spdx: 'Apache-2.0', licenseFile: 'LICENSE', noticeFile: null },
    'pbakaus/impeccable',
  );
  assert.equal(apacheInGpl2.status, 'incompatible');
  assert.equal(apacheInGpl2.code, 'copyleft-version-conflict');

  const lgpl3InGpl2 = evaluateLicenseCompatibility(
    gpl2OnlyHost,
    { spdx: 'LGPL-3.0-only', licenseFile: 'LICENSE', noticeFile: null },
    'acme/lgpl3-pack',
  );
  assert.equal(lgpl3InGpl2.status, 'incompatible');
  assert.equal(lgpl3InGpl2.code, 'copyleft-version-conflict');

  const apacheInLgpl21 = evaluateLicenseCompatibility(
    lgpl21OnlyHost,
    { spdx: 'Apache-2.0', licenseFile: 'LICENSE', noticeFile: null },
    'pbakaus/impeccable',
  );
  assert.equal(apacheInLgpl21.status, 'incompatible');
  assert.equal(apacheInLgpl21.code, 'copyleft-version-conflict');

  const apacheInGpl2OrLater = evaluateLicenseCompatibility(
    gpl2OrLaterHost,
    { spdx: 'Apache-2.0', licenseFile: 'LICENSE', noticeFile: null },
    'pbakaus/impeccable',
  );
  assert.equal(apacheInGpl2OrLater.status, 'notice');
  assert.equal(apacheInGpl2OrLater.code, 'apache-attribution');

  const mitInGpl2Only = evaluateLicenseCompatibility(
    gpl2OnlyHost,
    { spdx: 'MIT', licenseFile: 'LICENSE', noticeFile: null },
    'obra/superpowers',
  );
  assert.equal(mitInGpl2Only.status, 'notice');
  assert.equal(mitInGpl2Only.code, 'permissive-attribution');

  const dualInGpl2Only = evaluateLicenseCompatibility(
    gpl2OnlyHost,
    { spdx: 'Apache-2.0 OR MIT', licenseFile: 'LICENSE', noticeFile: null },
    'acme/dual-pack',
  );
  assert.equal(dualInGpl2Only.status, 'notice');
  assert.equal(dualInGpl2Only.code, 'permissive-attribution');

  const gpl2Advisories = evaluateCatalogCompatibility(gpl2OnlyHost, {}, {});
  const selfGpl2Advisory = gpl2Advisories.find(
    (a) => a.source === 'timothyjordan/reporig',
  );
  assert.ok(selfGpl2Advisory, 'Expected timothyjordan/reporig advisory on GPL-2.0-only host');
  assert.equal(selfGpl2Advisory.status, 'incompatible');
  assert.equal(selfGpl2Advisory.code, 'copyleft-version-conflict');

  const apacheHostAdvisories = evaluateCatalogCompatibility(
    { spdx: 'Apache-2.0', source: 'LICENSE', isOpenSource: true },
    {},
    {},
  );
  assert.equal(
    apacheHostAdvisories.some((a) => a.source === 'timothyjordan/reporig'),
    false,
  );

  // 23. Dual-licensed upstream pack (LICENSE-APACHE + LICENSE-MIT) evaluates as Apache-2.0 OR MIT with both texts and stays compatible with GPL-2.0-only
  withTempDir('reporig-dual-upstream-pack-', (cloneDir) => {
    writeFiles(cloneDir, {
      'LICENSE-APACHE': APACHE_TEXT,
      'LICENSE-MIT': MIT_TEXT,
      'skills/rust-skill/SKILL.md': '---\nname: rust-skill\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(cloneDir, {
      skillSourceDirs: ['skills/rust-skill'],
    });
    assert.equal(inspected.metadata.spdx, 'Apache-2.0 OR MIT');
    assert.ok(inspected.licenseText?.includes('Apache License'));
    assert.ok(inspected.licenseText?.includes('Permission is hereby granted'));
    const compat = evaluateLicenseCompatibility(
      gpl2OnlyHost,
      inspected.metadata,
      'acme/rust-dual',
    );
    assert.notEqual(compat.status, 'incompatible');
    assert.equal(compat.status, 'notice');
    assert.equal(compat.code, 'permissive-attribution');

    // Per-skill mode writes separate LICENSE-APACHE and LICENSE-MIT files with each file's own text
    withTempDir('reporig-dual-perskill-out-', (outDir) => {
      const targetSkillDir = path.join(outDir, '.agents', 'skills', 'rust-skill');
      fs.mkdirSync(targetSkillDir, { recursive: true });
      const perSkillEntry = inspected.perSkillLicenses.get('skills/rust-skill');
      writePerSkillLicenseFiles(targetSkillDir, perSkillEntry);
      const apacheOut = fs.readFileSync(path.join(targetSkillDir, 'LICENSE-APACHE'), 'utf8');
      const mitOut = fs.readFileSync(path.join(targetSkillDir, 'LICENSE-MIT'), 'utf8');
      assert.ok(apacheOut.includes('Apache License'));
      assert.equal(apacheOut.includes('Permission is hereby granted'), false);
      assert.ok(mitOut.includes('Permission is hereby granted'));
      assert.equal(mitOut.includes('Apache License'), false);
    });
  });

  // 24. Upstream pack with LICENSE-MIT + LICENSE-CC-BY-SA combines with AND (share-alike) and conflicts with permissive hosts
  withTempDir('reporig-ccbysa-plus-mit-pack-', (cloneDir) => {
    writeFiles(cloneDir, {
      'LICENSE-MIT': MIT_TEXT,
      'LICENSE-CC-BY-SA':
        'Creative Commons Attribution-ShareAlike 4.0 International\nhttps://creativecommons.org/licenses/by-sa/4.0/\n',
      'skills/prose-skill/SKILL.md': '---\nname: prose-skill\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(cloneDir, {
      skillSourceDirs: ['skills/prose-skill'],
    });
    assert.equal(inspected.metadata.spdx, 'CC-BY-SA-4.0 AND MIT');
    assert.equal(classifyLicenseFamily(inspected.metadata.spdx), 'share-alike');
    const compat = evaluateLicenseCompatibility(
      mitHost,
      inspected.metadata,
      'acme/mixed-cc-mit',
    );
    assert.equal(compat.status, 'incompatible');
    assert.equal(compat.code, 'copyleft-in-permissive');

    // On a host repo with LICENSE-MIT + LICENSE-CC-BY-SA, host code license stays MIT (permissive)
    const hostDetected = detectRepoLicense(cloneDir);
    assert.equal(hostDetected.spdx, 'MIT');
  });

  // 25. Sibling groups never drop CC-BY-NC-ND, proprietary, or unidentified license files
  withTempDir('reporig-ccbyncnd-plus-mit-pack-', (cloneDir) => {
    writeFiles(cloneDir, {
      'LICENSE-MIT': MIT_TEXT,
      'LICENSE-CC-BY-NC-ND':
        'Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International\nhttps://creativecommons.org/licenses/by-nc-nd/4.0/\n',
      'skills/ncnd-skill/SKILL.md': '---\nname: ncnd-skill\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(cloneDir, {
      skillSourceDirs: ['skills/ncnd-skill'],
    });
    assert.equal(inspected.metadata.spdx, 'CC-BY-NC-ND-4.0 AND MIT');
    const compat = evaluateLicenseCompatibility(
      mitHost,
      inspected.metadata,
      'acme/ncnd-pack',
    );
    assert.equal(compat.status, 'incompatible');
    assert.equal(compat.code, 'non-commercial-in-permissive');
  });

  withTempDir('reporig-custom-unknown-plus-mit-pack-', (cloneDir) => {
    writeFiles(cloneDir, {
      'LICENSE-MIT': MIT_TEXT,
      'LICENSE-CUSTOM': 'Bespoke Enterprise Terms. Contact legal@example.com.\n',
      'skills/custom-skill/SKILL.md': '---\nname: custom-skill\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(cloneDir, {
      skillSourceDirs: ['skills/custom-skill'],
    });
    assert.equal(inspected.metadata.spdx, 'unknown');
    const compat = evaluateLicenseCompatibility(
      mitHost,
      inspected.metadata,
      'acme/custom-sibling',
    );
    assert.equal(compat.status, 'warning');
    assert.equal(compat.code, 'missing-license');
  });

  withTempDir('reporig-proprietary-plus-mit-pack-', (cloneDir) => {
    writeFiles(cloneDir, {
      'LICENSE-MIT': MIT_TEXT,
      'LICENSE-CUSTOM': 'Copyright (c) 2026 Acme Corp. All rights reserved. Proprietary and confidential.\n',
      'skills/prop-skill/SKILL.md': '---\nname: prop-skill\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(cloneDir, {
      skillSourceDirs: ['skills/prop-skill'],
    });
    assert.equal(inspected.metadata.spdx, 'proprietary');
    const compat = evaluateLicenseCompatibility(
      mitHost,
      inspected.metadata,
      'acme/prop-sibling',
    );
    assert.equal(compat.status, 'incompatible');
    assert.equal(compat.code, 'proprietary-in-oss');
  });

  // 26. Plain LICENSE + LICENSE-CC-BY-SA and LICENSE-code + LICENSE-docs (CC-BY-NC-4.0) both surface incompatible content licenses
  withTempDir('reporig-plain-license-plus-ccbysa-', (cloneDir) => {
    writeFiles(cloneDir, {
      LICENSE: MIT_TEXT,
      'LICENSE-CC-BY-SA':
        'Creative Commons Attribution-ShareAlike 4.0 International\nhttps://creativecommons.org/licenses/by-sa/4.0/\n',
      'skills/s/SKILL.md': '---\nname: s\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(cloneDir, {
      skillSourceDirs: ['skills/s'],
    });
    assert.equal(inspected.metadata.spdx, 'CC-BY-SA-4.0 AND MIT');
    assert.equal(classifyLicenseFamily(inspected.metadata.spdx), 'share-alike');
    const compat = evaluateLicenseCompatibility(
      mitHost,
      inspected.metadata,
      'acme/plain-plus-ccbysa',
    );
    assert.equal(compat.status, 'incompatible');
    assert.equal(compat.code, 'copyleft-in-permissive');
  });

  withTempDir('reporig-code-plus-docs-nc-', (cloneDir) => {
    writeFiles(cloneDir, {
      'LICENSE-code': MIT_TEXT,
      'LICENSE-docs':
        'Creative Commons Attribution-NonCommercial 4.0 International\nhttps://creativecommons.org/licenses/by-nc/4.0/\n',
      'skills/s/SKILL.md': '---\nname: s\n---\n',
    });
    const inspected = inspectUpstreamPackLicense(cloneDir, {
      skillSourceDirs: ['skills/s'],
    });
    assert.equal(inspected.metadata.spdx, 'CC-BY-NC-4.0 AND MIT');
    assert.equal(classifyLicenseFamily(inspected.metadata.spdx), 'non-commercial');
    const compat = evaluateLicenseCompatibility(
      mitHost,
      inspected.metadata,
      'acme/code-plus-docs-nc',
    );
    assert.equal(compat.status, 'incompatible');
    assert.equal(compat.code, 'non-commercial-in-permissive');
  });

  // 27. NOTICE_FILE_RE ignores code files (notice.py, notice.js) and CC-BY-SA-4.0 host rejects GPL-3.0-only pack
  withTempDir('reporig-notice-ext-guard-', (cloneDir) => {
    writeFiles(cloneDir, {
      LICENSE: MIT_TEXT,
      'skills/s/SKILL.md': '---\nname: s\n---\n',
      'skills/s/notice.py': 'print("not a legal notice")\n',
      'skills/s/notice.js': 'console.log("not a legal notice");\n',
    });
    const inspected = inspectUpstreamPackLicense(cloneDir, {
      skillSourceDirs: ['skills/s'],
    });
    assert.equal(inspected.metadata.noticeFile, null);
    assert.equal(inspected.noticeText, null);
  });

  const ccBySaHost = { spdx: 'CC-BY-SA-4.0', source: 'LICENSE', isOpenSource: true };
  const gplInShareAlike = evaluateLicenseCompatibility(
    ccBySaHost,
    { spdx: 'GPL-3.0-only', licenseFile: 'LICENSE', noticeFile: null },
    'acme/gpl-pack',
  );
  assert.equal(gplInShareAlike.status, 'incompatible');
  assert.equal(gplInShareAlike.code, 'strong-copyleft-in-sharealike');

  const gpl3OnlyHost = { spdx: 'GPL-3.0-only', source: 'LICENSE', isOpenSource: true };
  const ccBySaInGpl3 = evaluateLicenseCompatibility(
    gpl3OnlyHost,
    { spdx: 'CC-BY-SA-4.0', licenseFile: 'LICENSE', noticeFile: null },
    'acme/ccbysa-pack',
  );
  assert.equal(ccBySaInGpl3.status, 'compatible');
});

test('TJ-2338: astral-sh/agent-plugins dual Apache-2.0 OR MIT license is permissive with zero catalog compatibility warnings', () => {
  const astralEntry = CURATED_SKILLS['astral-sh/agent-plugins'];
  assert.ok(astralEntry, 'Expected astral-sh/agent-plugins in CURATED_SKILLS');
  assert.equal(astralEntry.license.spdx, 'Apache-2.0 OR MIT');
  assert.equal(classifyLicenseFamily(astralEntry.license.spdx), 'permissive');
  assert.equal(isOpenSourceSpdx(astralEntry.license.spdx), true);

  const hosts = [
    { spdx: 'MIT', source: 'LICENSE', isOpenSource: true },
    { spdx: 'Apache-2.0', source: 'LICENSE', isOpenSource: true },
    { spdx: 'GPL-2.0-only', source: 'LICENSE', isOpenSource: true },
    { spdx: 'GPL-3.0-only', source: 'LICENSE', isOpenSource: true },
    { spdx: 'unlicensed', source: 'none', isOpenSource: false },
    { spdx: 'proprietary', source: 'LICENSE', isOpenSource: false },
  ];

  for (const host of hosts) {
    const compat = evaluateLicenseCompatibility(
      host,
      astralEntry.license,
      astralEntry.source,
    );
    assert.notEqual(
      compat.status,
      'incompatible',
      `Expected astral-sh/agent-plugins to be compatible with ${host.spdx}`,
    );
    assert.notEqual(
      compat.status,
      'warning',
      `Expected zero warnings for astral-sh/agent-plugins on ${host.spdx}`,
    );
    assert.equal(isPackCompatibleForDefault(host, astralEntry), true);

    const advisories = evaluateCatalogCompatibility(
      host,
      CURATED_SPINES,
      CURATED_SKILLS,
    );
    assert.equal(
      advisories.some((a) => a.source === 'astral-sh/agent-plugins'),
      false,
      `Expected zero catalog advisories for astral-sh/agent-plugins on ${host.spdx}`,
    );
  }

  withTempDir('reporig-tj2338-astral-license-', (cloneDir) => {
    const astralMitText = [
      'MIT License',
      '',
      'Copyright (c) 2025-2026 Astral Software Inc.',
      'Copyright (c) 2026 OpenAI',
      '',
      'Permission is hereby granted, free of charge, to any person obtaining a copy',
      'of this software and associated documentation files (the "Software"), to deal',
      'in the Software without restriction, including without limitation the rights',
      'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
      'copies of the Software.',
    ].join('\n');

    writeFiles(cloneDir, {
      'LICENSE-APACHE': APACHE_TEXT,
      'LICENSE-MIT': astralMitText,
      'plugins/astral/skills/ruff/SKILL.md': '---\nname: ruff\n---\n',
      'plugins/astral/skills/ty/SKILL.md': '---\nname: ty\n---\n',
      'plugins/astral/skills/uv/SKILL.md': '---\nname: uv\n---\n',
    });

    const inspected = inspectUpstreamPackLicense(cloneDir, {
      skillSourceDirs: [
        'plugins/astral/skills/ruff',
        'plugins/astral/skills/ty',
        'plugins/astral/skills/uv',
      ],
    });
    assert.equal(inspected.metadata.spdx, 'Apache-2.0 OR MIT');
    assert.equal(inspected.metadata.licenseFile, 'LICENSE-APACHE');
    assert.equal(inspected.metadata.noticeFile, null);
    assert.match(inspected.metadata.copyright ?? '', /Astral Software Inc\./);
    assert.match(inspected.metadata.copyright ?? '', /OpenAI/);
    assert.equal(inspected.uncoveredSkillDirs.length, 0);

    const rendered = renderThirdPartyNotices({
      entries: [
        {
          source: 'astral-sh/agent-plugins',
          url: astralEntry.url,
          commitSha: '0123456789abcdef0123456789abcdef01234567',
          installedDirs: ['ruff', 'ty', 'uv'],
          license: inspected.metadata,
          licenseText: inspected.licenseText,
          noticeText: inspected.noticeText,
        },
      ],
    });
    const parsed = parseThirdPartyNoticesFile(rendered);
    assert.equal(parsed.isManaged, true);
    assert.equal(parsed.hasModificationDisclosure, true);
    assert.deepEqual(parsed.summaryRows.get('astral-sh/agent-plugins'), {
      shortSha: '0123456',
      installedDirs: ['ruff', 'ty', 'uv'],
      licenseLabel: 'Apache-2.0 OR MIT',
    });
    const section = parsed.packSections.get('astral-sh/agent-plugins');
    assert.ok(section?.licenseText?.includes('=== LICENSE-APACHE (Apache-2.0) ==='));
    assert.ok(section?.licenseText?.includes('=== LICENSE-MIT (MIT) ==='));
    assert.equal(section?.noticeText, null);
  });
});

test('licenses.mjs and licenses.test.mjs obey prose hygiene rules', () => {
  for (const filePath of [LICENSES_MODULE_PATH, SELF_PATH]) {
    const text = fs.readFileSync(filePath, 'utf8');
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${filePath}`);
    assert.equal(/\x20--?\x20/.test(text), false, `Found spaced hyphen in ${filePath}`);
  }
});
