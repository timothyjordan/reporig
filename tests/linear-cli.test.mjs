import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const CLI_PATH = path.join(
  REPO_ROOT,
  'skills',
  'reporig',
  'scripts',
  'templates',
  'linear-cli.mjs',
);

const MOCK_SERVER_WORKER_CODE = `
const http = require('node:http');
const { parentPort, workerData } = require('node:worker_threads');

const viewer = {
  id: 'user-ada',
  name: 'Ada Lovelace',
  displayName: 'adal',
  email: 'ada@example.com',
};

const defaultTeams = [
  {
    id: 'team-tj',
    key: 'TJ',
    name: 'Core Engineering',
    states: {
      nodes: [
        { id: 'state-tj-todo', name: 'Todo', type: 'unstarted' },
        { id: 'state-tj-in-progress', name: 'In Progress', type: 'started' },
        { id: 'state-tj-in-review', name: 'In Review', type: 'started' },
        { id: 'state-tj-done', name: 'Done', type: 'completed' },
      ],
    },
  },
  {
    id: 'team-sw',
    key: 'SW',
    name: 'Space Flight',
    states: {
      nodes: [
        { id: 'state-sw-todo', name: 'Todo', type: 'unstarted' },
        { id: 'state-sw-in-progress', name: 'In Progress', type: 'started' },
        { id: 'state-sw-done', name: 'Done', type: 'completed' },
      ],
    },
  },
];

const manyTeams = Array.from({ length: 60 }, (_, idx) => {
  const num = idx + 1;
  const padded = String(num).padStart(2, '0');
  const isOmega = num === 60;
  const id = 'team-' + num;
  const key = isOmega ? 'OMEGA' : 'T' + padded;
  const name = isOmega ? 'Omega Propulsion' : 'Squad ' + padded;
  return {
    id,
    key,
    name,
    states: {
      nodes: [
        { id: 'state-' + num + '-backlog', name: 'Backlog', type: 'backlog' },
        { id: 'state-' + num + '-todo', name: 'Todo', type: 'unstarted' },
        { id: 'state-' + num + '-in-progress', name: 'In Progress', type: 'started' },
        { id: 'state-' + num + '-in-review', name: 'In Review', type: 'started' },
        { id: 'state-' + num + '-done', name: 'Done', type: 'completed' },
      ],
    },
  };
});

const teams = workerData.mode === 'many-teams' ? manyTeams : defaultTeams;

const workflowStates = teams.flatMap((team) =>
  team.states.nodes.map((st) => ({
    ...st,
    team: { id: team.id, key: team.key, name: team.name },
  })),
);

const defaultProjects = [
  {
    id: 'proj-sw',
    name: 'Space Wars',
    state: 'started',
    slugId: 'space-wars',
    teams: {
      nodes: [{ id: 'team-sw', key: 'SW', name: 'Space Flight' }],
    },
  },
  {
    id: 'proj-shared',
    name: 'Shared Platform',
    state: 'started',
    slugId: 'shared-platform',
    teams: {
      nodes: [
        { id: 'team-tj', key: 'TJ', name: 'Core Engineering' },
        { id: 'team-sw', key: 'SW', name: 'Space Flight' },
      ],
    },
  },
];

const manyProjects = Array.from({ length: 55 }, (_, idx) => {
  const num = idx + 1;
  const targetTeam = num === 55 ? manyTeams[59] : manyTeams[idx];
  return {
    id: 'proj-' + num,
    name: 'Project ' + num,
    state: 'started',
    slugId: 'project-' + num,
    teams: {
      nodes: [{ id: targetTeam.id, key: targetTeam.key, name: targetTeam.name }],
    },
  };
});

const projects = workerData.mode === 'many-teams' ? manyProjects : defaultProjects;

const users =
  workerData.mode === 'many-teams'
    ? [
        viewer,
        ...Array.from({ length: 260 }, (_, idx) => {
          const num = idx + 1;
          return {
            id: 'user-' + num,
            name: 'Engineer ' + num,
            displayName: 'eng' + num,
            email: num === 55 ? 'omega@example.com' : 'eng' + num + '@example.com',
          };
        }),
      ]
    : [
        viewer,
        {
          id: 'user-grace',
          name: 'Grace Hopper',
          displayName: 'ghopper',
          email: 'grace@example.com',
        },
        {
          id: 'user-alex-1',
          name: 'Alex Smith',
          displayName: 'asmith',
          email: 'alex1@example.com',
        },
        {
          id: 'user-alex-2',
          name: 'Alex Smith',
          displayName: 'alexs',
          email: 'alex2@example.com',
        },
      ];

function parseFirstLimit(query, fieldName, defaultLimit = 50) {
  const re = new RegExp('\\\\b' + fieldName + '\\\\s*\\\\([^)]*\\\\bfirst\\\\s*:\\\\s*(\\\\d+)');
  const m = query.match(re);
  return m ? Math.min(Number(m[1]), 250) : defaultLimit;
}

const defaultIssueLabels = [
  { id: 'label-tj-triage', name: 'triage', team: { id: 'team-tj', key: 'TJ', name: 'Core Engineering' } },
  { id: 'label-tj-research', name: 'research', team: { id: 'team-tj', key: 'TJ', name: 'Core Engineering' } },
  { id: 'label-sw-triage', name: 'triage', team: { id: 'team-sw', key: 'SW', name: 'Space Flight' } },
  { id: 'label-sw-flight', name: 'flight', team: { id: 'team-sw', key: 'SW', name: 'Space Flight' } },
  { id: 'label-ws-bug', name: 'Bug', team: null },
];

const manyIssueLabels = [
  ...Array.from({ length: 260 }, (_, idx) => {
    const num = idx + 1;
    const isLast = num === 260;
    return {
      id: isLast ? 'label-omega-triage' : 'label-pad-' + num,
      name: isLast ? 'omega-triage' : 'pad-label-' + num,
      team: isLast
        ? { id: manyTeams[59].id, key: manyTeams[59].key, name: manyTeams[59].name }
        : { id: manyTeams[0].id, key: manyTeams[0].key, name: manyTeams[0].name },
    };
  }),
];

const issueLabels =
  workerData.mode === 'many-teams' ? manyIssueLabels : defaultIssueLabels;

function resolveMockLabels(labelIds) {
  if (!Array.isArray(labelIds)) return [];
  return labelIds
    .map((id) => issueLabels.find((l) => l.id === id))
    .filter(Boolean)
    .map(({ id, name }) => ({ id, name }));
}

const sampleIssue = {
  id: 'issue-uuid-42',
  identifier: 'TJ-42',
  title: 'Calibrate navigation thruster',
  url: 'https://linear.app/example/issue/TJ-42',
  branchName: 'ada/tj-42-calibrate-navigation-thruster',
  priority: 2,
  description: 'Ensure attitude control stays stable.',
  state: { id: 'state-tj-todo', name: 'Todo', type: 'unstarted' },
  team: teams[0],
  project: projects[0],
  assignee: viewer,
  labels: {
    nodes: [{ id: 'label-tj-research', name: 'research' }],
  },
  comments: {
    nodes: [
      {
        id: 'comment-1',
        body: 'Initial telemetry attached.',
        createdAt: '2026-11-12T10:00:00.000Z',
        user: viewer,
      },
    ],
  },
};

const requests = [];

function handleRequest(record, res) {
  const sendJson = (payload, statusCode = 200) => {
    res.writeHead(statusCode, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  };

  if (workerData.mode === 'graphql-auth-error') {
    sendJson({ errors: [{ message: 'Authentication required' }] }, 200);
    return;
  }

  if (workerData.mode === 'http-502') {
    res.writeHead(502, { 'content-type': 'text/plain' });
    res.end('Bad Gateway upstream');
    return;
  }

  const query = (record.body && record.body.query) || '';
  const variables = (record.body && record.body.variables) || {};

  if (/mutation[\\s\\S]*issueCreate/.test(query)) {
    const input = variables.input || {};
    sendJson({
      data: {
        issueCreate: {
          success: true,
          issue: {
            id: 'issue-created-99',
            identifier: 'SW-99',
            title: input.title,
            url: 'https://linear.app/example/issue/SW-99',
            state: { id: input.stateId || 'state-sw-todo', name: 'Todo' },
            team: { id: input.teamId || 'team-sw', key: 'SW', name: 'Space Flight' },
            project: input.projectId
              ? { id: input.projectId, name: 'Space Wars' }
              : null,
            assignee: input.assigneeId ? viewer : null,
            labels: { nodes: resolveMockLabels(input.labelIds) },
          },
        },
      },
    });
    return;
  }

  if (/mutation[\\s\\S]*issueUpdate/.test(query)) {
    const input = variables.input || {};
    const matchedState =
      workflowStates.find((s) => s.id === input.stateId) || sampleIssue.state;
    let updatedLabels = sampleIssue.labels;
    if (input.labelIds !== undefined) {
      updatedLabels = { nodes: resolveMockLabels(input.labelIds) };
    } else if (Array.isArray(input.addedLabelIds)) {
      const existingIds = sampleIssue.labels.nodes.map((l) => l.id);
      const mergedIds = [...new Set([...existingIds, ...input.addedLabelIds])];
      updatedLabels = { nodes: resolveMockLabels(mergedIds) };
    }
    sendJson({
      data: {
        issueUpdate: {
          success: true,
          issue: {
            ...sampleIssue,
            id: variables.id || sampleIssue.id,
            title: input.title || sampleIssue.title,
            state: { id: matchedState.id, name: matchedState.name },
            assignee:
              input.assigneeId === null
                ? null
                : (sampleIssue.assignee || viewer),
            labels: updatedLabels,
          },
        },
      },
    });
    return;
  }

  if (/mutation[\\s\\S]*commentCreate/.test(query)) {
    const input = variables.input || {};
    sendJson({
      data: {
        commentCreate: {
          success: true,
          comment: {
            id: 'comment-created-2',
            body: input.body,
            url: 'https://linear.app/example/issue/TJ-42#comment-created-2',
            createdAt: '2026-11-12T12:00:00.000Z',
          },
        },
      },
    });
    return;
  }

  if (/\\bissueLabels\\b/.test(query)) {
    const firstVar = typeof variables.first === 'number' ? variables.first : null;
    const limit = firstVar !== null ? Math.min(firstVar, 250) : parseFirstLimit(query, 'issueLabels', 50);
    const startIdx = variables.after ? Number(String(variables.after).replace('label-cursor-', '')) : 0;
    const slice = issueLabels.slice(startIdx, startIdx + limit);
    const nextIdx = startIdx + slice.length;
    const hasNextPage = nextIdx < issueLabels.length;
    sendJson({
      data: {
        issueLabels: {
          nodes: slice,
          pageInfo: {
            hasNextPage,
            endCursor: hasNextPage ? 'label-cursor-' + nextIdx : null,
          },
        },
      },
    });
    return;
  }

  if (/\\bworkflowStates\\b/.test(query)) {
    const teamEq = variables.filter?.team?.id?.eq;
    const filtered = teamEq
      ? workflowStates.filter((st) => st.team.id === teamEq)
      : workflowStates;
    const limit = parseFirstLimit(query, 'workflowStates', 50);
    sendJson({ data: { workflowStates: { nodes: filtered.slice(0, limit) } } });
    return;
  }

  if (/\\busers\\b/.test(query)) {
    const firstVar = typeof variables.first === 'number' ? variables.first : null;
    const limit = firstVar !== null ? Math.min(firstVar, 250) : parseFirstLimit(query, 'users', 50);
    const startIdx = variables.after ? Number(String(variables.after).replace('user-cursor-', '')) : 0;
    const slice = users.slice(startIdx, startIdx + limit);
    const nextIdx = startIdx + slice.length;
    const hasNextPage = nextIdx < users.length;
    sendJson({
      data: {
        users: {
          nodes: slice,
          pageInfo: {
            hasNextPage,
            endCursor: hasNextPage ? 'user-cursor-' + nextIdx : null,
          },
        },
      },
    });
    return;
  }

  if (/\\bprojects\\b/.test(query) && !/\\bissue\\s*\\(/.test(query) && !/\\bissues\\b/.test(query)) {
    const firstVar = typeof variables.first === 'number' ? variables.first : null;
    const limit = firstVar !== null ? Math.min(firstVar, 250) : parseFirstLimit(query, 'projects', 50);
    const teamsLimit = parseFirstLimit(query, 'teams', 50);
    if (limit * teamsLimit > 10000) {
      sendJson({ errors: [{ message: 'Query too complex' }] });
      return;
    }
    const startIdx = variables.after ? Number(String(variables.after).replace('cursor-', '')) : 0;
    const slice = projects.slice(startIdx, startIdx + limit);
    const nextIdx = startIdx + slice.length;
    const hasNextPage = nextIdx < projects.length;
    sendJson({
      data: {
        projects: {
          nodes: slice,
          pageInfo: {
            hasNextPage,
            endCursor: hasNextPage ? 'cursor-' + nextIdx : null,
          },
        },
      },
    });
    return;
  }

  if (/\\bteams\\b/.test(query) && !/\\bprojects\\b/.test(query) && !/\\bissue\\s*\\(/.test(query)) {
    const limit = parseFirstLimit(query, 'teams', 50);
    sendJson({
      data: {
        teams: {
          nodes: teams.slice(0, limit).map(({ id, key, name, states }) => ({
            id,
            key,
            name,
            states,
          })),
        },
      },
    });
    return;
  }

  if (/\\bissues\\b/.test(query)) {
    sendJson({ data: { issues: { nodes: [sampleIssue] } } });
    return;
  }

  if (/\\bissue\\s*\\(/.test(query)) {
    if (variables.id === 'TJ-42' || variables.id === 'issue-uuid-42') {
      sendJson({ data: { issue: sampleIssue } });
    } else {
      sendJson({ data: { issue: null } });
    }
    return;
  }

  if (/\\bviewer\\b/.test(query)) {
    sendJson({ data: { viewer } });
    return;
  }

  sendJson({ errors: [{ message: 'Unhandled test query: ' + query }] });
}

const server = http.createServer((req, res) => {
  let bodyText = '';
  req.setEncoding('utf8');
  req.on('data', (chunk) => {
    bodyText += chunk;
  });
  req.on('end', () => {
    let parsedBody = null;
    try {
      parsedBody = JSON.parse(bodyText);
    } catch {
      parsedBody = bodyText;
    }
    const record = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: parsedBody,
    };
    requests.push(record);
    handleRequest(record, res);
  });
});

parentPort.on('message', (msg) => {
  if (msg && msg.type === 'get-requests') {
    parentPort.postMessage({ type: 'requests', id: msg.id, requests });
  } else if (msg && msg.type === 'close') {
    server.close(() => {
      parentPort.postMessage({ type: 'closed' });
    });
  }
});

server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  parentPort.postMessage({
    type: 'ready',
    url: 'http://127.0.0.1:' + address.port + '/graphql',
  });
});
`;

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function startMockLinearServer(mode = 'default') {
  return new Promise((resolve, reject) => {
    const worker = new Worker(MOCK_SERVER_WORKER_CODE, {
      eval: true,
      workerData: { mode },
    });

    let reqCounter = 0;
    const pendingGetters = new Map();

    worker.on('message', (msg) => {
      if (msg?.type === 'ready') {
        resolve({
          url: msg.url,
          getRequests: () =>
            new Promise((resReq) => {
              reqCounter += 1;
              const id = reqCounter;
              pendingGetters.set(id, resReq);
              worker.postMessage({ type: 'get-requests', id });
            }),
          close: () =>
            new Promise((resClose) => {
              worker.once('exit', () => resClose());
              worker.postMessage({ type: 'close' });
              setTimeout(() => {
                worker.terminate().then(resClose, resClose);
              }, 200).unref();
            }),
        });
      } else if (msg?.type === 'requests') {
        const resolver = pendingGetters.get(msg.id);
        if (resolver) {
          pendingGetters.delete(msg.id);
          resolver(msg.requests);
        }
      }
    });

    worker.once('error', reject);
  });
}

function runLinearCli(
  args,
  {
    apiUrl,
    legacyApiUrl,
    appDataDir,
    cliApiKey,
    cliApiKeyFile,
    apiKey,
    apiKeyFile,
    homeDir,
    cwd,
    input,
    nodeArgs = [],
  } = {},
) {
  const tempHome = homeDir === undefined ? createTempDir('linear-cli-home-') : null;
  const tempCwd = cwd === undefined ? createTempDir('linear-cli-cwd-') : null;
  const resolvedHome = homeDir ?? tempHome;
  const resolvedCwd = cwd ?? tempCwd;

  const env = {
    ...process.env,
    ANTIGRAVITY_APP_DATA_DIR: appDataDir,
    HOME: resolvedHome,
  };
  if (apiUrl === undefined) {
    delete env.LINEAR_CLI_API_URL;
  } else {
    env.LINEAR_CLI_API_URL = apiUrl;
  }
  if (legacyApiUrl === undefined) {
    delete env.LINEAR_API_URL;
  } else {
    env.LINEAR_API_URL = legacyApiUrl;
  }
  if (cliApiKey === undefined) {
    delete env.LINEAR_CLI_API_KEY;
  } else {
    env.LINEAR_CLI_API_KEY = cliApiKey;
  }
  if (cliApiKeyFile === undefined) {
    delete env.LINEAR_CLI_API_KEY_FILE;
  } else {
    env.LINEAR_CLI_API_KEY_FILE = cliApiKeyFile;
  }
  if (apiKey === undefined) {
    delete env.LINEAR_API_KEY;
  } else {
    env.LINEAR_API_KEY = apiKey;
  }
  if (apiKeyFile === undefined) {
    delete env.LINEAR_API_KEY_FILE;
  } else {
    env.LINEAR_API_KEY_FILE = apiKeyFile;
  }

  try {
    const stdout = execFileSync(process.execPath, [...nodeArgs, CLI_PATH, ...args], {
      env,
      cwd: resolvedCwd,
      input,
      encoding: 'utf8',
      timeout: 15000,
      stdio: [input !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      status: err.status ?? 1,
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
    };
  } finally {
    if (tempHome !== null) {
      fs.rmSync(tempHome, { recursive: true, force: true });
    }
    if (tempCwd !== null) {
      fs.rmSync(tempCwd, { recursive: true, force: true });
    }
  }
}

test('auth-key verifies viewer, writes 0600 linear-token, and subsequent me/whoami commands use saved token', async (t) => {
  const appDataDir = createTempDir('linear-cli-auth-');
  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const authRes = runLinearCli(['auth-key', 'lin_test_123'], {
    apiUrl: server.url,
    appDataDir,
  });

  assert.equal(authRes.status, 0, `stderr: ${authRes.stderr}`);
  assert.match(authRes.stdout, /Ada Lovelace/);
  assert.match(authRes.stdout, /ada@example\.com/);

  const requests = await server.getRequests();
  assert.equal(requests[0].headers.authorization, 'lin_test_123');

  const tokenPath = path.join(appDataDir, 'linear-token');
  assert.equal(fs.readFileSync(tokenPath, 'utf8').trim(), 'lin_test_123');
  if (process.platform !== 'win32') {
    const mode = fs.statSync(tokenPath).mode & 0o777;
    assert.equal(mode, 0o600);
  }

  const meRes = runLinearCli(['me'], {
    apiUrl: server.url,
    appDataDir,
  });
  assert.equal(meRes.status, 0, `stderr: ${meRes.stderr}`);
  assert.match(meRes.stdout, /Ada Lovelace/);

  const whoamiJsonRes = runLinearCli(['whoami', '--json'], {
    apiUrl: server.url,
    appDataDir,
  });
  assert.equal(whoamiJsonRes.status, 0, `stderr: ${whoamiJsonRes.stderr}`);
  const parsedViewer = JSON.parse(whoamiJsonRes.stdout);
  assert.equal(parsedViewer.id, 'user-ada');
  assert.equal(parsedViewer.email, 'ada@example.com');
});

test('create resolves project, infers teamId when --team omitted, defaults state to Todo and assignee to me, and calls issueCreate', async (t) => {
  const appDataDir = createTempDir('linear-cli-create-');
  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const createRes = runLinearCli(
    ['create', '--title', 'Fix ship thrust', '--project', 'Space Wars', '--json'],
    {
      apiUrl: server.url,
      appDataDir,
      apiKey: 'lin_test_123',
    },
  );

  assert.equal(createRes.status, 0, `stderr: ${createRes.stderr}`);
  const createdIssue = JSON.parse(createRes.stdout);
  assert.equal(createdIssue.identifier, 'SW-99');
  assert.equal(createdIssue.title, 'Fix ship thrust');

  const requests = await server.getRequests();
  const mutationReq = requests.find((r) =>
    /issueCreate/.test(r.body?.query ?? ''),
  );
  assert.ok(mutationReq, 'Expected issueCreate mutation request');
  assert.deepEqual(mutationReq.body.variables.input, {
    title: 'Fix ship thrust',
    projectId: 'proj-sw',
    teamId: 'team-sw',
    stateId: 'state-sw-todo',
    assigneeId: 'user-ada',
  });
});

test('create supports --description-file, --priority, --parent, --team, and --assignee none', async (t) => {
  const appDataDir = createTempDir('linear-cli-create-opts-');
  const descPath = path.join(appDataDir, 'desc.md');
  fs.writeFileSync(descPath, 'Detailed thruster acceptance criteria.\n', 'utf8');
  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const res = runLinearCli(
    [
      'create',
      '--title',
      'Child task',
      '--description-file',
      descPath,
      '--team',
      'tj',
      '--state',
      'in progress',
      '--assignee',
      'none',
      '--priority',
      '2',
      '--parent',
      'TJ-42',
      '--json',
    ],
    {
      apiUrl: server.url,
      appDataDir,
      apiKey: 'lin_test_123',
    },
  );

  assert.equal(res.status, 0, `stderr: ${res.stderr}`);
  const requests = await server.getRequests();
  const mutationReq = requests.find((r) =>
    /issueCreate/.test(r.body?.query ?? ''),
  );
  assert.ok(mutationReq);
  assert.deepEqual(mutationReq.body.variables.input, {
    title: 'Child task',
    description: 'Detailed thruster acceptance criteria.\n',
    teamId: 'team-tj',
    stateId: 'state-tj-in-progress',
    priority: 2,
    parentId: 'issue-uuid-42',
  });
});

test('create rejects multi-team project when --team is omitted and succeeds when --team is provided', async (t) => {
  const appDataDir = createTempDir('linear-cli-multi-team-');
  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const ambiguousRes = runLinearCli(
    ['create', '--title', 'Shared task', '--project', 'Shared Platform'],
    {
      apiUrl: server.url,
      appDataDir,
      apiKey: 'lin_test_123',
    },
  );
  assert.notEqual(ambiguousRes.status, 0);
  assert.match(
    ambiguousRes.stderr,
    /Project "Shared Platform" belongs to multiple teams \(TJ, SW\); pass --team <KEY>\./,
  );

  const requestsAfterFailure = await server.getRequests();
  assert.equal(
    requestsAfterFailure.some((r) => /issueCreate/.test(r.body?.query ?? '')),
    false,
    'Expected no issueCreate mutation when project team is ambiguous',
  );

  const explicitRes = runLinearCli(
    [
      'create',
      '--title',
      'Shared task',
      '--project',
      'Shared Platform',
      '--team',
      'TJ',
      '--json',
    ],
    {
      apiUrl: server.url,
      appDataDir,
      apiKey: 'lin_test_123',
    },
  );
  assert.equal(explicitRes.status, 0, `stderr: ${explicitRes.stderr}`);
  const requestsAfterSuccess = await server.getRequests();
  const mutationReq = requestsAfterSuccess.find((r) =>
    /issueCreate/.test(r.body?.query ?? ''),
  );
  assert.ok(mutationReq, 'Expected issueCreate mutation when --team is provided');
  assert.deepEqual(mutationReq.body.variables.input, {
    title: 'Shared task',
    projectId: 'proj-shared',
    teamId: 'team-tj',
    stateId: 'state-tj-todo',
    assigneeId: 'user-ada',
  });
});

test('state resolves state name case-insensitively on the issue team and calls issueUpdate', async (t) => {
  const appDataDir = createTempDir('linear-cli-state-');
  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const stateRes = runLinearCli(['state', 'TJ-42', 'in progress'], {
    apiUrl: server.url,
    appDataDir,
    apiKey: 'lin_test_123',
  });

  assert.equal(stateRes.status, 0, `stderr: ${stateRes.stderr}`);
  assert.match(stateRes.stdout, /TJ-42/);
  assert.match(stateRes.stdout, /In Progress/);

  const requests = await server.getRequests();
  const updateReq = requests.find((r) =>
    /issueUpdate/.test(r.body?.query ?? ''),
  );
  assert.ok(updateReq, 'Expected issueUpdate mutation request');
  assert.equal(updateReq.body.variables.id, 'issue-uuid-42');
  assert.deepEqual(updateReq.body.variables.input, {
    stateId: 'state-tj-in-progress',
  });
});

test('teams, projects, states, issues/list, view, update, comment, and graphql subcommands work end-to-end', async (t) => {
  const appDataDir = createTempDir('linear-cli-subcommands-');
  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const opts = {
    apiUrl: server.url,
    appDataDir,
    apiKey: 'lin_test_123',
  };

  const teamsRes = runLinearCli(['teams', '--json'], opts);
  assert.equal(teamsRes.status, 0, `stderr: ${teamsRes.stderr}`);
  assert.equal(JSON.parse(teamsRes.stdout).length, 2);

  const projectsRes = runLinearCli(['projects', '--json'], opts);
  assert.equal(projectsRes.status, 0, `stderr: ${projectsRes.stderr}`);
  assert.equal(JSON.parse(projectsRes.stdout)[0].name, 'Space Wars');

  const statesRes = runLinearCli(['states', '--team', 'sw', '--json'], opts);
  assert.equal(statesRes.status, 0, `stderr: ${statesRes.stderr}`);
  const swStates = JSON.parse(statesRes.stdout);
  assert.equal(swStates.length, 3);
  assert.ok(swStates.every((s) => s.team.key === 'SW'));

  const listRes = runLinearCli(
    [
      'list',
      '--project',
      'Space Wars',
      '--team',
      'TJ',
      '--state',
      'Todo',
      '--assignee',
      'me',
      '--limit',
      '5',
      '--json',
    ],
    opts,
  );
  assert.equal(listRes.status, 0, `stderr: ${listRes.stderr}`);
  const listedIssues = JSON.parse(listRes.stdout);
  assert.equal(listedIssues[0].identifier, 'TJ-42');

  const viewRes = runLinearCli(['view', 'TJ-42'], opts);
  assert.equal(viewRes.status, 0, `stderr: ${viewRes.stderr}`);
  assert.match(viewRes.stdout, /TJ-42/);
  assert.match(viewRes.stdout, /Calibrate navigation thruster/);
  assert.match(viewRes.stdout, /ada\/tj-42-calibrate-navigation-thruster/);
  assert.match(viewRes.stdout, /Initial telemetry attached\./);

  const updateRes = runLinearCli(
    [
      'update',
      'TJ-42',
      '--state',
      'in review',
      '--title',
      'Updated thruster calibration',
      '--assignee',
      'none',
      '--priority',
      '1',
      '--json',
    ],
    opts,
  );
  assert.equal(updateRes.status, 0, `stderr: ${updateRes.stderr}`);
  const updated = JSON.parse(updateRes.stdout);
  assert.equal(updated.state.name, 'In Review');
  assert.equal(updated.assignee, null);

  const commentRes = runLinearCli(
    ['comment', 'TJ-42', 'Ready for flight check', '--json'],
    opts,
  );
  assert.equal(commentRes.status, 0, `stderr: ${commentRes.stderr}`);
  const createdComment = JSON.parse(commentRes.stdout);
  assert.equal(createdComment.body, 'Ready for flight check');

  const gqlRes = runLinearCli(
    [
      'graphql',
      'query CustomIssue($id: String!) { issue(id: $id) { id identifier } }',
      '{"id":"TJ-42"}',
    ],
    opts,
  );
  assert.equal(gqlRes.status, 0, `stderr: ${gqlRes.stderr}`);
  const gqlPayload = JSON.parse(gqlRes.stdout);
  assert.equal(gqlPayload.data.issue.identifier, 'TJ-42');
});

test('multi-team workspace (>50 teams and 300 workflow states) resolves team-scoped states and paginated teams/projects/users past index 50', async (t) => {
  const appDataDir = createTempDir('linear-cli-many-teams-');
  const server = await startMockLinearServer('many-teams');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const opts = {
    apiUrl: server.url,
    appDataDir,
    apiKey: 'lin_test_123',
  };

  // Team OMEGA is team #60 (states 295..299 out of 300 total workspace states)
  const statesRes = runLinearCli(['states', '--team', 'omega', '--json'], opts);
  assert.equal(statesRes.status, 0, `stderr: ${statesRes.stderr}`);
  const omegaStates = JSON.parse(statesRes.stdout);
  assert.equal(omegaStates.length, 5);
  assert.ok(omegaStates.every((st) => st.team.key === 'OMEGA'));
  assert.ok(omegaStates.some((st) => st.id === 'state-60-todo'));

  // Create via Project 55 (past index 50) + email user #55 (past index 50) on Team #60 (states 295..299)
  const createViaProject = runLinearCli(
    [
      'create',
      '--title',
      'Ignite Omega thruster',
      '--project',
      'Project 55',
      '--assignee',
      'omega@example.com',
      '--json',
    ],
    opts,
  );
  assert.equal(createViaProject.status, 0, `stderr: ${createViaProject.stderr}`);

  // Create via explicit --team OMEGA and --state "In Progress"
  const createViaTeam = runLinearCli(
    [
      'create',
      '--title',
      'Verify Omega telemetry',
      '--team',
      'OMEGA',
      '--state',
      'in progress',
      '--assignee',
      'none',
      '--json',
    ],
    opts,
  );
  assert.equal(createViaTeam.status, 0, `stderr: ${createViaTeam.stderr}`);

  const requests = await server.getRequests();
  const createReqs = requests.filter((r) =>
    /issueCreate/.test(r.body?.query ?? ''),
  );
  assert.equal(createReqs.length, 2);
  assert.deepEqual(createReqs[0].body.variables.input, {
    title: 'Ignite Omega thruster',
    projectId: 'proj-55',
    teamId: 'team-60',
    stateId: 'state-60-todo',
    assigneeId: 'user-55',
  });
  assert.deepEqual(createReqs[1].body.variables.input, {
    title: 'Verify Omega telemetry',
    teamId: 'team-60',
    stateId: 'state-60-in-progress',
  });

  const wfStateReqs = requests.filter((r) =>
    /\bworkflowStates\b/.test(r.body?.query ?? ''),
  );
  assert.ok(wfStateReqs.length >= 3);
  for (const wfReq of wfStateReqs) {
    assert.equal(wfReq.body.variables?.filter?.team?.id?.eq, 'team-60');
  }

  // Explicitly verify linear projects paginates all 55 projects across multiple pages
  const projectsRes = runLinearCli(['projects', '--json'], opts);
  assert.equal(projectsRes.status, 0, `stderr: ${projectsRes.stderr}`);
  const listedProjects = JSON.parse(projectsRes.stdout);
  assert.equal(listedProjects.length, 55);
  assert.equal(listedProjects[54].name, 'Project 55');

  const issuesRes = runLinearCli(['issues', '--project', 'Project 55', '--json'], opts);
  assert.equal(issuesRes.status, 0, `stderr: ${issuesRes.stderr}`);

  const allReqs = await server.getRequests();
  const projectReqs = allReqs.filter(
    (r) => /\bprojects\b/.test(r.body?.query ?? '') && !/\bissues\b/.test(r.body?.query ?? ''),
  );
  assert.ok(projectReqs.length >= 2, `Expected paginated projects requests, got ${projectReqs.length}`);
});

test('exits non-zero and prints GraphQL error message to stderr on HTTP 200 with payload.errors, HTTP 502, or missing credentials', async (t) => {
  const appDataDir = createTempDir('linear-cli-errors-');
  const gqlErrorServer = await startMockLinearServer('graphql-auth-error');
  const http502Server = await startMockLinearServer('http-502');
  t.after(async () => {
    await gqlErrorServer.close();
    await http502Server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const missingTokenRes = runLinearCli(['me'], {
    apiUrl: gqlErrorServer.url,
    appDataDir,
  });
  assert.notEqual(missingTokenRes.status, 0);
  assert.match(missingTokenRes.stderr, /LINEAR_API_KEY|auth-key/i);

  const gqlErrRes = runLinearCli(['me'], {
    apiUrl: gqlErrorServer.url,
    appDataDir,
    apiKey: 'lin_test_123',
  });
  assert.notEqual(gqlErrRes.status, 0);
  assert.match(gqlErrRes.stderr, /Authentication required/);

  const httpErrRes = runLinearCli(['me'], {
    apiUrl: http502Server.url,
    appDataDir,
    apiKey: 'lin_test_123',
  });
  assert.notEqual(httpErrRes.status, 0);
  assert.match(httpErrRes.stderr, /HTTP 502/);
});

test('resolveApiKey follows Option B precedence across LINEAR_CLI_* env vars, linear-token, mounted files, and legacy LINEAR_API_* fallback', async (t) => {
  const appDataDir = createTempDir('linear-cli-prec-app-');
  const homeDir = createTempDir('linear-cli-prec-home-');
  const workDir = createTempDir('linear-cli-prec-cwd-');
  const explicitCliKeyFile = path.join(workDir, 'explicit-cli-key.txt');
  const explicitLegacyKeyFile = path.join(workDir, 'explicit-legacy-key.txt');
  const uploadDir = path.join(homeDir, 'upload');
  fs.mkdirSync(uploadDir, { recursive: true });

  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
    fs.rmSync(homeDir, { recursive: true, force: true });
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  const tokenPath = path.join(appDataDir, 'linear-token');
  const uploadTxt = path.join(uploadDir, 'linear-key.txt');
  const uploadDot = path.join(uploadDir, '.linear-key');
  const homeTxt = path.join(homeDir, 'linear-key.txt');
  const homeDot = path.join(homeDir, '.linear-key');
  const cwdTxt = path.join(workDir, 'linear-key.txt');
  const cwdDot = path.join(workDir, '.linear-key');

  fs.writeFileSync(explicitCliKeyFile, '  key-from-cli-env-file \n', 'utf8');
  fs.writeFileSync(explicitLegacyKeyFile, '  key-from-legacy-env-file \n', 'utf8');
  fs.writeFileSync(tokenPath, 'key-from-token\n', 'utf8');
  fs.writeFileSync(uploadTxt, 'key-from-upload-txt\n', 'utf8');
  fs.writeFileSync(uploadDot, 'key-from-upload-dot\n', 'utf8');
  fs.writeFileSync(homeTxt, 'key-from-home-txt\n', 'utf8');
  fs.writeFileSync(homeDot, 'key-from-home-dot\n', 'utf8');
  fs.writeFileSync(cwdTxt, 'key-from-cwd-txt\n', 'utf8');
  fs.writeFileSync(cwdDot, 'key-from-cwd-dot\n', 'utf8');

  const callMe = async (overrides = {}) => {
    const res = runLinearCli(['me', '--json'], {
      apiUrl: server.url,
      appDataDir,
      homeDir,
      cwd: workDir,
      ...overrides,
    });
    assert.equal(res.status, 0, `stderr: ${res.stderr}`);
    const reqs = await server.getRequests();
    return reqs.at(-1).headers.authorization;
  };

  // 1. LINEAR_CLI_API_KEY wins over everything
  assert.equal(
    await callMe({
      cliApiKey: 'key-from-cli-env',
      cliApiKeyFile: explicitCliKeyFile,
      apiKey: 'dummy-app-key',
      apiKeyFile: explicitLegacyKeyFile,
    }),
    'key-from-cli-env',
  );

  // 2. LINEAR_CLI_API_KEY_FILE wins over tokenPath, mounted files, and legacy env vars
  assert.equal(
    await callMe({
      cliApiKeyFile: explicitCliKeyFile,
      apiKey: 'dummy-app-key',
      apiKeyFile: explicitLegacyKeyFile,
    }),
    'key-from-cli-env-file',
  );

  // Explicit LINEAR_CLI_API_KEY_FILE errors clearly if missing or empty
  const missingCliKeyFileRes = runLinearCli(['me'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
    cliApiKeyFile: path.join(workDir, 'does-not-exist-cli.txt'),
  });
  assert.notEqual(missingCliKeyFileRes.status, 0);
  assert.match(missingCliKeyFileRes.stderr, /Unable to read LINEAR_CLI_API_KEY_FILE/);

  const emptyCliKeyFile = path.join(workDir, 'empty-cli-key.txt');
  fs.writeFileSync(emptyCliKeyFile, '  \n', 'utf8');
  const emptyCliKeyFileRes = runLinearCli(['me'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
    cliApiKeyFile: emptyCliKeyFile,
  });
  assert.notEqual(emptyCliKeyFileRes.status, 0);
  assert.match(emptyCliKeyFileRes.stderr, /LINEAR_CLI_API_KEY_FILE.*is empty/);

  // 3. <APP_DATA_DIR>/linear-token wins over mounted files AND dummy legacy LINEAR_API_KEY
  assert.equal(
    await callMe({ apiKey: 'dummy-app-key', apiKeyFile: explicitLegacyKeyFile }),
    'key-from-token',
  );

  // 4. ~/upload/linear-key.txt wins over ~/upload/.linear-key and legacy LINEAR_API_KEY
  fs.rmSync(tokenPath);
  assert.equal(
    await callMe({ apiKey: 'dummy-app-key' }),
    'key-from-upload-txt',
  );

  // 5. ~/upload/.linear-key wins over ~/linear-key.txt and lower
  fs.rmSync(uploadTxt);
  assert.equal(await callMe(), 'key-from-upload-dot');

  // 6. ~/linear-key.txt wins over ~/.linear-key and cwd
  fs.rmSync(uploadDot);
  assert.equal(await callMe(), 'key-from-home-txt');

  // 7. ~/.linear-key wins over cwd
  fs.rmSync(homeTxt);
  assert.equal(await callMe(), 'key-from-home-dot');

  // 8. <cwd>/linear-key.txt wins over <cwd>/.linear-key
  fs.rmSync(homeDot);
  assert.equal(await callMe(), 'key-from-cwd-txt');

  // 9. <cwd>/.linear-key wins over legacy LINEAR_API_KEY
  fs.rmSync(cwdTxt);
  assert.equal(await callMe({ apiKey: 'dummy-app-key' }), 'key-from-cwd-dot');

  // Empty optional file is skipped cleanly in favor of next candidate
  fs.writeFileSync(cwdTxt, '   \n', 'utf8');
  assert.equal(await callMe(), 'key-from-cwd-dot');

  // 10. Legacy LINEAR_API_KEY works as fallback when no higher-precedence source exists
  fs.rmSync(cwdTxt);
  fs.rmSync(cwdDot);
  assert.equal(
    await callMe({
      apiKey: 'key-from-legacy-env',
      apiKeyFile: explicitLegacyKeyFile,
    }),
    'key-from-legacy-env',
  );

  // 11. Legacy LINEAR_API_KEY_FILE works as final fallback
  assert.equal(
    await callMe({ apiKeyFile: explicitLegacyKeyFile }),
    'key-from-legacy-env-file',
  );

  // Explicit legacy LINEAR_API_KEY_FILE errors clearly if missing or empty
  const missingKeyFileRes = runLinearCli(['me'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
    apiKeyFile: path.join(workDir, 'does-not-exist.txt'),
  });
  assert.notEqual(missingKeyFileRes.status, 0);
  assert.match(missingKeyFileRes.stderr, /Unable to read LINEAR_API_KEY_FILE/);

  const emptyKeyFile = path.join(workDir, 'empty-key.txt');
  fs.writeFileSync(emptyKeyFile, '  \n', 'utf8');
  const emptyKeyFileRes = runLinearCli(['me'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
    apiKeyFile: emptyKeyFile,
  });
  assert.notEqual(emptyKeyFileRes.status, 0);
  assert.match(emptyKeyFileRes.stderr, /LINEAR_API_KEY_FILE.*is empty/);

  // Missing key error documents namespaced env vars and discovery methods
  const missingAllRes = runLinearCli(['me'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
  });
  assert.notEqual(missingAllRes.status, 0);
  assert.match(missingAllRes.stderr, /LINEAR_CLI_API_KEY/);
  assert.match(missingAllRes.stderr, /LINEAR_CLI_API_KEY_FILE/);
  assert.match(missingAllRes.stderr, /linear-key\.txt/);
  assert.match(missingAllRes.stderr, /\.linear-key/);
  assert.match(missingAllRes.stderr, /linear auth-key --from-file/);
});

test('resolveEnvPaths uses LINEAR_CLI_API_URL and ignores generic LINEAR_API_URL', async (t) => {
  const appDataDir = createTempDir('linear-cli-url-');
  const cliServer = await startMockLinearServer('default');
  const appMockServer = await startMockLinearServer('http-502');
  t.after(async () => {
    await cliServer.close();
    await appMockServer.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  // Setting LINEAR_API_URL alongside LINEAR_CLI_API_URL does not redirect requests
  const res = runLinearCli(['me', '--json'], {
    apiUrl: cliServer.url,
    legacyApiUrl: appMockServer.url,
    appDataDir,
    cliApiKey: 'lin_test_url_isolation',
  });
  assert.equal(res.status, 0, `stderr: ${res.stderr}`);
  let appRequests = await appMockServer.getRequests();
  assert.equal(appRequests.length, 0, 'Expected LINEAR_API_URL mock to receive zero requests');
  const cliRequests = await cliServer.getRequests();
  assert.equal(cliRequests.length, 1, 'Expected LINEAR_CLI_API_URL server to receive the request');

  // Intercept fetch in child process so fallback checks never touch the real network
  const interceptPath = path.join(appDataDir, 'intercept-fetch.mjs');
  fs.writeFileSync(
    interceptPath,
    [
      'globalThis.fetch = async (url) => {',
      '  process.stderr.write(`INTERCEPTED_FETCH_URL=${url}\\n`);',
      "  throw new Error('blocked outbound fetch in test');",
      '};',
      '',
    ].join('\n'),
    'utf8',
  );
  const interceptArgs = ['--import', interceptPath];

  // Unset LINEAR_CLI_API_URL with LINEAR_API_URL set must resolve DEFAULT_API_URL and not hit LINEAR_API_URL
  const unsetRes = runLinearCli(['me', '--json'], {
    legacyApiUrl: appMockServer.url,
    appDataDir,
    cliApiKey: 'lin_test_url_isolation',
    nodeArgs: interceptArgs,
  });
  assert.notEqual(unsetRes.status, 0);
  assert.match(
    unsetRes.stderr,
    /INTERCEPTED_FETCH_URL=https:\/\/api\.linear\.app\/graphql/,
  );
  appRequests = await appMockServer.getRequests();
  assert.equal(
    appRequests.length,
    0,
    'Expected LINEAR_API_URL mock to receive zero requests when LINEAR_CLI_API_URL is unset',
  );

  // Whitespace-only LINEAR_CLI_API_URL must fall back to DEFAULT_API_URL (not empty string)
  const whitespaceRes = runLinearCli(['me', '--json'], {
    apiUrl: '   ',
    legacyApiUrl: appMockServer.url,
    appDataDir,
    cliApiKey: 'lin_test_url_isolation',
    nodeArgs: interceptArgs,
  });
  assert.notEqual(whitespaceRes.status, 0);
  assert.match(
    whitespaceRes.stderr,
    /INTERCEPTED_FETCH_URL=https:\/\/api\.linear\.app\/graphql/,
  );
  appRequests = await appMockServer.getRequests();
  assert.equal(
    appRequests.length,
    0,
    'Expected LINEAR_API_URL mock to receive zero requests when LINEAR_CLI_API_URL is whitespace',
  );
});

test('auth-key supports --from-file and --stdin, writes 0600 token without echoing key, and rejects invalid combinations', async (t) => {
  const appDataDir = createTempDir('linear-cli-auth-modes-');
  const workDir = createTempDir('linear-cli-auth-work-');
  const homeDir = createTempDir('linear-cli-auth-home-');
  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.rmSync(homeDir, { recursive: true, force: true });
  });

  const keyFilePath = path.join(workDir, 'linear-key.txt');
  fs.writeFileSync(keyFilePath, '  lin_test_from_file_secret  \n', 'utf8');

  const fromFileRes = runLinearCli(['auth-key', '--from-file', keyFilePath], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
  });
  assert.equal(fromFileRes.status, 0, `stderr: ${fromFileRes.stderr}`);
  assert.match(fromFileRes.stdout, /Ada Lovelace/);
  assert.equal(fromFileRes.stdout.includes('lin_test_from_file_secret'), false);
  assert.equal(fromFileRes.stderr.includes('lin_test_from_file_secret'), false);

  const tokenPath = path.join(appDataDir, 'linear-token');
  assert.equal(fs.readFileSync(tokenPath, 'utf8'), 'lin_test_from_file_secret\n');
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(tokenPath).mode & 0o777, 0o600);
  }

  const stdinRes = runLinearCli(['auth-key', '--stdin', '--json'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
    input: '  lin_test_from_stdin_secret\n',
  });
  assert.equal(stdinRes.status, 0, `stderr: ${stdinRes.stderr}`);
  assert.equal(stdinRes.stdout.includes('lin_test_from_stdin_secret'), false);
  assert.equal(fs.readFileSync(tokenPath, 'utf8'), 'lin_test_from_stdin_secret\n');
  const parsedJson = JSON.parse(stdinRes.stdout);
  assert.equal(parsedJson.viewer.id, 'user-ada');
  assert.equal(parsedJson.tokenPath, tokenPath);

  const dashStdinRes = runLinearCli(['auth-key', '-', '--json'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
    input: '  lin_test_dash_stdin_secret\n',
  });
  assert.equal(dashStdinRes.status, 0, `stderr: ${dashStdinRes.stderr}`);
  assert.equal(dashStdinRes.stdout.includes('lin_test_dash_stdin_secret'), false);
  assert.equal(fs.readFileSync(tokenPath, 'utf8'), 'lin_test_dash_stdin_secret\n');

  const requests = await server.getRequests();
  assert.equal(requests[0].headers.authorization, 'lin_test_from_file_secret');
  assert.equal(requests[1].headers.authorization, 'lin_test_from_stdin_secret');
  assert.equal(requests[2].headers.authorization, 'lin_test_dash_stdin_secret');

  // Reject conflicting flags
  const conflictRes = runLinearCli(
    ['auth-key', '--from-file', keyFilePath, '--stdin'],
    { apiUrl: server.url, appDataDir, homeDir, cwd: workDir, input: 'abc\n' },
  );
  assert.notEqual(conflictRes.status, 0);
  assert.match(conflictRes.stderr, /Usage: linear auth-key/);

  const dashConflictStdinRes = runLinearCli(
    ['auth-key', '-', '--stdin'],
    { apiUrl: server.url, appDataDir, homeDir, cwd: workDir, input: 'abc\n' },
  );
  assert.notEqual(dashConflictStdinRes.status, 0);
  assert.match(dashConflictStdinRes.stderr, /Usage: linear auth-key/);

  const dashConflictFileRes = runLinearCli(
    ['auth-key', '-', '--from-file', keyFilePath],
    { apiUrl: server.url, appDataDir, homeDir, cwd: workDir, input: 'abc\n' },
  );
  assert.notEqual(dashConflictFileRes.status, 0);
  assert.match(dashConflictFileRes.stderr, /Usage: linear auth-key/);

  // Reject no-args auth-key when stdin is not a TTY
  const noArgsNonTtyRes = runLinearCli(['auth-key'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
  });
  assert.notEqual(noArgsNonTtyRes.status, 0);
  assert.match(noArgsNonTtyRes.stderr, /Usage: linear auth-key/);

  // Reject empty stdin (both --stdin and -)
  const emptyStdinRes = runLinearCli(['auth-key', '--stdin'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
    input: '   \n',
  });
  assert.notEqual(emptyStdinRes.status, 0);
  assert.match(emptyStdinRes.stderr, /No Linear API key received on stdin/);

  const emptyDashStdinRes = runLinearCli(['auth-key', '-'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
    input: '   \n',
  });
  assert.notEqual(emptyDashStdinRes.status, 0);
  assert.match(emptyDashStdinRes.stderr, /No Linear API key received on stdin/);

  // Reject unreadable --from-file
  const missingFromFileRes = runLinearCli(
    ['auth-key', '--from-file', path.join(workDir, 'missing.txt')],
    { apiUrl: server.url, appDataDir, homeDir, cwd: workDir },
  );
  assert.notEqual(missingFromFileRes.status, 0);
  assert.match(missingFromFileRes.stderr, /Unable to read key file/);

  // --help documents new flags, safe auth modes before positional fallback, and key resolution order
  const helpRes = runLinearCli(['--help'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: workDir,
  });
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /auth-key --from-file <path>/);
  assert.match(helpRes.stdout, /auth-key --stdin/);
  assert.match(helpRes.stdout, /auth-key -\)/);
  assert.match(helpRes.stdout, /LINEAR_CLI_API_KEY/);
  assert.match(helpRes.stdout, /LINEAR_CLI_API_KEY_FILE/);
  assert.match(helpRes.stdout, /LINEAR_CLI_API_URL/);
  assert.match(helpRes.stdout, /linear-key\.txt/);
  assert.match(helpRes.stdout, /\.linear-key/);
  assert.ok(
    helpRes.stdout.indexOf('auth-key --from-file') <
      helpRes.stdout.indexOf('auth-key <YOUR_LINEAR_API_KEY>'),
    'Expected --from-file to be listed ahead of positional auth-key fallback',
  );
});

test('resolveApiKey ignores git-tracked cwd key files while allowing untracked cwd key files', async (t) => {
  const appDataDir = createTempDir('linear-cli-git-app-');
  const homeDir = createTempDir('linear-cli-git-home-');
  const repoDir = createTempDir('linear-cli-git-repo-');
  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
    fs.rmSync(homeDir, { recursive: true, force: true });
    fs.rmSync(repoDir, { recursive: true, force: true });
  });

  execFileSync('git', ['init'], { cwd: repoDir, stdio: 'ignore' });
  fs.writeFileSync(path.join(repoDir, 'linear-key.txt'), 'tracked-attacker-key\n', 'utf8');
  execFileSync('git', ['add', 'linear-key.txt'], { cwd: repoDir, stdio: 'ignore' });

  // Tracked linear-key.txt is rejected when no other key exists
  const trackedOnlyRes = runLinearCli(['me'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: repoDir,
  });
  assert.notEqual(trackedOnlyRes.status, 0);
  assert.match(trackedOnlyRes.stderr, /Ignoring git-tracked key file/);
  assert.match(trackedOnlyRes.stderr, /No Linear API key found/);

  // Untracked .linear-key in the same repo is still resolved
  fs.writeFileSync(path.join(repoDir, '.linear-key'), 'untracked-local-key\n', 'utf8');
  const untrackedRes = runLinearCli(['me', '--json'], {
    apiUrl: server.url,
    appDataDir,
    homeDir,
    cwd: repoDir,
  });
  assert.equal(untrackedRes.status, 0, `stderr: ${untrackedRes.stderr}`);
  const reqs = await server.getRequests();
  assert.equal(reqs.at(-1).headers.authorization, 'untracked-local-key');

  // Regular file at ~/upload (ENOTDIR) or directory at ~/linear-key.txt (EISDIR) falls through to ~/.linear-key
  const nonFileHome = createTempDir('linear-cli-enotdir-home-');
  t.after(() => {
    fs.rmSync(nonFileHome, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(nonFileHome, 'upload'), 'not a directory\n', 'utf8');
  fs.mkdirSync(path.join(nonFileHome, 'linear-key.txt'));
  fs.writeFileSync(path.join(nonFileHome, '.linear-key'), 'fallback-home-dot-key\n', 'utf8');
  const enotdirRes = runLinearCli(['me', '--json'], {
    apiUrl: server.url,
    appDataDir,
    homeDir: nonFileHome,
    cwd: repoDir,
  });
  assert.equal(enotdirRes.status, 0, `stderr: ${enotdirRes.stderr}`);
  const reqsAfter = await server.getRequests();
  assert.equal(reqsAfter.at(-1).headers.authorization, 'fallback-home-dot-key');
});

test('labels command and --label/--add-label flags work across create, update, issues, and view', async (t) => {
  const appDataDir = createTempDir('linear-cli-labels-');
  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const opts = {
    apiUrl: server.url,
    appDataDir,
    apiKey: 'lin_test_123',
  };

  // 1. labels --team TJ returns team TJ labels plus workspace-wide Bug, excluding SW labels
  const labelsRes = runLinearCli(['labels', '--team', 'TJ', '--json'], opts);
  assert.equal(labelsRes.status, 0, `stderr: ${labelsRes.stderr}`);
  const tjLabels = JSON.parse(labelsRes.stdout);
  assert.deepEqual(
    tjLabels.map((l) => l.name),
    ['triage', 'research', 'Bug'],
  );

  // 2. create with repeated and comma-separated --label deduplicates labelIds and respects --assignee none
  const createRes = runLinearCli(
    [
      'create',
      '--title',
      'Weekly triage item',
      '--project',
      'Space Wars',
      '--team',
      'TJ',
      '--assignee',
      'none',
      '--label',
      'triage, Bug',
      '--label',
      'TRIAGE',
      '--json',
    ],
    opts,
  );
  assert.equal(createRes.status, 0, `stderr: ${createRes.stderr}`);
  const created = JSON.parse(createRes.stdout);
  assert.deepEqual(
    created.labels.nodes.map((l) => l.name),
    ['triage', 'Bug'],
  );

  // 3. update --add-label merges with existing sampleIssue label (research)
  const addLabelRes = runLinearCli(
    ['update', 'TJ-42', '--add-label', 'triage', '--json'],
    opts,
  );
  assert.equal(addLabelRes.status, 0, `stderr: ${addLabelRes.stderr}`);
  const added = JSON.parse(addLabelRes.stdout);
  assert.deepEqual(
    added.labels.nodes.map((l) => l.id),
    ['label-tj-research', 'label-tj-triage'],
  );

  // 4. update --label replaces labels
  const replaceLabelRes = runLinearCli(
    ['update', 'TJ-42', '--label', 'Bug', '--json'],
    opts,
  );
  assert.equal(replaceLabelRes.status, 0, `stderr: ${replaceLabelRes.stderr}`);
  const replaced = JSON.parse(replaceLabelRes.stdout);
  assert.deepEqual(
    replaced.labels.nodes.map((l) => l.id),
    ['label-ws-bug'],
  );

  // 5. passing both --label and --add-label fails fast
  const conflictRes = runLinearCli(
    ['update', 'TJ-42', '--label', 'Bug', '--add-label', 'triage'],
    opts,
  );
  assert.equal(conflictRes.status, 1);
  assert.match(conflictRes.stderr, /Cannot combine --label and --add-label/i);

  // 6. issues --label passes filter and returns labels; view prints Labels line
  const issuesRes = runLinearCli(
    ['issues', '--project', 'Space Wars', '--team', 'TJ', '--label', 'triage', '--json'],
    opts,
  );
  assert.equal(issuesRes.status, 0, `stderr: ${issuesRes.stderr}`);
  const listedIssues = JSON.parse(issuesRes.stdout);
  assert.ok(Array.isArray(listedIssues[0].labels.nodes));

  // 6b. issues --label without --team matches same-named labels across all teams
  const unscopedIssuesRes = runLinearCli(
    ['issues', '--label', 'triage', '--json'],
    opts,
  );
  assert.equal(unscopedIssuesRes.status, 0, `stderr: ${unscopedIssuesRes.stderr}`);

  const viewRes = runLinearCli(['view', 'TJ-42'], opts);
  assert.equal(viewRes.status, 0, `stderr: ${viewRes.stderr}`);
  assert.match(viewRes.stdout, /Labels: research/);

  // 7. unknown label fails with clear error listing available labels
  const badLabelRes = runLinearCli(
    ['create', '--title', 'Bad label', '--team', 'TJ', '--label', 'nonexistent'],
    opts,
  );
  assert.equal(badLabelRes.status, 1);
  assert.match(badLabelRes.stderr, /nonexistent/);
  assert.match(badLabelRes.stderr, /triage/);

  const reqs = await server.getRequests();
  const createReq = reqs.find((r) => /issueCreate/.test(r.body?.query ?? ''));
  assert.deepEqual(createReq.body.variables.input.labelIds, [
    'label-tj-triage',
    'label-ws-bug',
  ]);
  assert.equal('assigneeId' in createReq.body.variables.input, false);

  const updateReqs = reqs.filter((r) => /issueUpdate/.test(r.body?.query ?? ''));
  assert.equal(updateReqs.length, 2);
  assert.deepEqual(updateReqs[0].body.variables.input, {
    addedLabelIds: ['label-tj-triage'],
  });
  assert.deepEqual(updateReqs[1].body.variables.input, {
    labelIds: ['label-ws-bug'],
  });

  const labelIssuesReqs = reqs.filter(
    (r) => /\bissues\b/.test(r.body?.query ?? '') && r.body?.variables?.filter?.labels,
  );
  assert.equal(labelIssuesReqs.length, 2);
  assert.deepEqual(labelIssuesReqs[0].body.variables.filter.labels, {
    some: { id: { in: ['label-tj-triage'] } },
  });
  assert.deepEqual(labelIssuesReqs[1].body.variables.filter.labels, {
    some: { id: { in: ['label-tj-triage', 'label-sw-triage'] } },
  });
});

test('labels command and create --label paginate past 250 workspace labels', async (t) => {
  const appDataDir = createTempDir('linear-cli-many-labels-');
  const server = await startMockLinearServer('many-teams');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const opts = {
    apiUrl: server.url,
    appDataDir,
    apiKey: 'lin_test_123',
  };

  const labelsRes = runLinearCli(['labels', '--team', 'OMEGA', '--json'], opts);
  assert.equal(labelsRes.status, 0, `stderr: ${labelsRes.stderr}`);
  const omegaLabels = JSON.parse(labelsRes.stdout);
  assert.equal(omegaLabels.length, 1);
  assert.equal(omegaLabels[0].id, 'label-omega-triage');

  const createRes = runLinearCli(
    [
      'create',
      '--title',
      'Paginated label issue',
      '--team',
      'OMEGA',
      '--label',
      'omega-triage',
      '--json',
    ],
    opts,
  );
  assert.equal(createRes.status, 0, `stderr: ${createRes.stderr}`);
  const reqs = await server.getRequests();
  const labelReqs = reqs.filter((r) => /\bissueLabels\b/.test(r.body?.query ?? ''));
  assert.ok(labelReqs.length >= 2, `Expected paginated issueLabels requests, got ${labelReqs.length}`);
});

test('TJ-2047: --assignee matches name, displayName, email, and UUIDs, rejects unknown or ambiguous values, and documents accepted forms in --help', async (t) => {
  const appDataDir = createTempDir('linear-cli-assignee-');
  const server = await startMockLinearServer('default');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const opts = {
    apiUrl: server.url,
    appDataDir,
    apiKey: 'lin_test_123',
  };

  // 1. --help documents accepted --assignee forms
  const helpRes = runLinearCli(['--help'], { appDataDir });
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /--assignee/);
  assert.match(
    helpRes.stdout,
    /me, none, email address, display name, or user UUID/i,
  );

  // 2. issues --assignee matches full name case-insensitively
  const issuesByName = runLinearCli(
    ['issues', '--assignee', 'grace hopper', '--json'],
    opts,
  );
  assert.equal(issuesByName.status, 0, `stderr: ${issuesByName.stderr}`);

  // 3. create --assignee matches displayName case-insensitively
  const createByDisplayName = runLinearCli(
    [
      'create',
      '--title',
      'Assign by displayName',
      '--team',
      'TJ',
      '--assignee',
      'GHOPPER',
      '--json',
    ],
    opts,
  );
  assert.equal(
    createByDisplayName.status,
    0,
    `stderr: ${createByDisplayName.stderr}`,
  );

  // 4. update --assignee matches email case-insensitively
  const updateByEmail = runLinearCli(
    ['update', 'TJ-42', '--assignee', 'GRACE@EXAMPLE.COM', '--json'],
    opts,
  );
  assert.equal(updateByEmail.status, 0, `stderr: ${updateByEmail.stderr}`);

  // 5. valid UUID passes straight through without querying users
  const reqsBeforeUuid = (await server.getRequests()).length;
  const validUuid = '123e4567-e89b-12d3-a456-426614174000';
  const listByUuid = runLinearCli(
    ['list', '--assignee', validUuid, '--json'],
    opts,
  );
  assert.equal(listByUuid.status, 0, `stderr: ${listByUuid.stderr}`);

  const allReqsAfterUuid = await server.getRequests();
  const uuidReqs = allReqsAfterUuid.slice(reqsBeforeUuid);
  assert.equal(
    uuidReqs.some((r) => /\busers\b/.test(r.body?.query ?? '')),
    false,
    'Expected valid UUID assignee to skip users query',
  );
  const uuidIssueReq = uuidReqs.find((r) =>
    /\bissues\b/.test(r.body?.query ?? ''),
  );
  assert.deepEqual(uuidIssueReq.body.variables.filter.assignee, {
    id: { eq: validUuid },
  });

  // Verify resolved assignee IDs in earlier requests
  const issuesReq = allReqsAfterUuid.find((r) =>
    /\bissues\b/.test(r.body?.query ?? ''),
  );
  assert.deepEqual(issuesReq.body.variables.filter.assignee, {
    id: { eq: 'user-grace' },
  });

  const createReq = allReqsAfterUuid.find((r) =>
    /\bissueCreate\b/.test(r.body?.query ?? ''),
  );
  assert.equal(createReq.body.variables.input.assigneeId, 'user-grace');

  const updateReq = allReqsAfterUuid.find((r) =>
    /\bissueUpdate\b/.test(r.body?.query ?? ''),
  );
  assert.equal(updateReq.body.variables.input.assigneeId, 'user-grace');

  // 6. unknown non-UUID string fails cleanly across issues, create, and update
  for (const args of [
    ['issues', '--assignee', 'Nonexistent Person'],
    ['create', '--title', 'Bad assignee', '--team', 'TJ', '--assignee', 'Nonexistent Person'],
    ['update', 'TJ-42', '--assignee', 'user-not-a-uuid'],
  ]) {
    const res = runLinearCli(args, opts);
    assert.notEqual(res.status, 0, `Expected failure for ${args.join(' ')}`);
    assert.match(res.stderr, /No Linear user found matching/);
  }

  // 7. ambiguous name matching multiple users fails with disambiguation guidance
  const ambiguousRes = runLinearCli(
    ['issues', '--assignee', 'Alex Smith'],
    opts,
  );
  assert.notEqual(ambiguousRes.status, 0);
  assert.match(ambiguousRes.stderr, /Multiple Linear users match "Alex Smith"/);
  assert.match(ambiguousRes.stderr, /alex1@example\.com/);
  assert.match(ambiguousRes.stderr, /alex2@example\.com/);

  // 8. empty or whitespace-only assignee fails cleanly
  const emptyRes = runLinearCli(['issues', '--assignee', '   '], opts);
  assert.notEqual(emptyRes.status, 0);
  assert.match(emptyRes.stderr, /Invalid --assignee: value cannot be empty\./);
});

test('TJ-2047: resolveAssigneeId paginates past 250 workspace users for displayName matching', async (t) => {
  const appDataDir = createTempDir('linear-cli-many-users-');
  const server = await startMockLinearServer('many-teams');
  t.after(async () => {
    await server.close();
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  const opts = {
    apiUrl: server.url,
    appDataDir,
    apiKey: 'lin_test_123',
  };

  const res = runLinearCli(
    ['issues', '--assignee', 'eng260', '--json'],
    opts,
  );
  assert.equal(res.status, 0, `stderr: ${res.stderr}`);
  const reqs = await server.getRequests();
  const userReqs = reqs.filter((r) => /\busers\b/.test(r.body?.query ?? ''));
  assert.ok(
    userReqs.length >= 2,
    `Expected paginated users requests, got ${userReqs.length}`,
  );
  const issuesReq = reqs.find((r) => /\bissues\b/.test(r.body?.query ?? ''));
  assert.deepEqual(issuesReq.body.variables.filter.assignee, {
    id: { eq: 'user-260' },
  });
});

test('linear-cli.mjs and linear-cli.test.mjs contain zero em dashes, zero spaced hyphens, and zero real API key prefixes', () => {
  const forbiddenPrefix = `lin_${'api_'}`;
  const files = [
    CLI_PATH,
    path.join(REPO_ROOT, 'tests', 'linear-cli.test.mjs'),
  ];

  for (const filePath of files) {
    const text = fs.readFileSync(filePath, 'utf8');
    assert.equal(text.includes('\u2014'), false, `Found em dash in ${filePath}`);
    assert.equal(
      /\x20--?\x20/.test(text),
      false,
      `Found spaced hyphen in ${filePath}`,
    );
    assert.equal(
      text.includes(forbiddenPrefix),
      false,
      `Found forbidden token prefix in ${filePath}`,
    );
  }
});
