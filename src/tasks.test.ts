/**
 * Tasks page and API (Stark fork). Run with `npm test` (tsc, then node --test).
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { startDashboard, stopDashboard } from './server.js';
import { setSnapshot } from './store.js';
import { describeTrigger } from './tasks.js';
import type { DashboardSnapshot, TaskCommandName } from './types.js';

const PORT = 39117;
const SECRET = 'test-secret';
const BASE = `http://127.0.0.1:${PORT}`;
const AUTH = { Authorization: `Bearer ${SECRET}` };

const calls: Array<{ name: TaskCommandName; args: Record<string, unknown> }> = [];
const LIVE = [
  {
    series_id: 'weather-watch-1a2b',
    agent_group_id: 'ag-1',
    status: 'pending',
    recurrence: '*/5 * * * *',
    process_after: '2026-12-16 13:05',
    has_script: 1,
    runs: 3,
    failed_runs: 0,
    last_run: '2026-12-16 13:00',
    next_run: '2026-12-16 13:05',
  },
];

async function fakeCommand(name: TaskCommandName, args: Record<string, unknown>): Promise<unknown> {
  calls.push({ name, args });
  if (name === 'tasks-list') return LIVE;
  if (name === 'tasks-get') {
    if (args.id === 'missing') throw new Error('task not found: missing');
    return { ...LIVE[0], prompt: 'Check the weather', script: 'echo {}', recent_log: ['ran ok'] };
  }
  return { series_id: args.id, status: name === 'tasks-pause' ? 'paused' : 'pending' };
}

function post(path: string) {
  return fetch(BASE + path, { method: 'POST', headers: AUTH });
}

describe('describeTrigger', () => {
  it('turns cron into plain English', () => {
    assert.equal(describeTrigger('*/5 * * * *', null), 'Every 5 minutes');
  });
  it('falls back to the raw expression when cronstrue cannot read it', () => {
    assert.equal(describeTrigger('not a cron', null), 'not a cron');
  });
  it('describes a one-off by its time', () => {
    assert.equal(describeTrigger(null, '2026-12-16 13:05'), 'Once, at 2026-12-16 13:05');
  });
});

describe('tasks API with a host command hook', () => {
  before(async () => {
    startDashboard({ port: PORT, secret: SECRET, command: fakeCommand, hostVersion: 'NanoClaw 9.9.9' });
    setSnapshot({ agent_groups: [{ id: 'ag-1', name: 'Weather bot' }] } as unknown as DashboardSnapshot);
    await new Promise((r) => setTimeout(r, 100));
  });
  after(() => stopDashboard());

  it('refuses without the dashboard secret', async () => {
    const res = await fetch(BASE + '/api/tasks');
    assert.equal(res.status, 401);
  });

  it('lists live tasks with the agent name and a plain-English trigger', async () => {
    const res = await fetch(BASE + '/api/tasks', { headers: AUTH });
    assert.equal(res.status, 200);
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    assert.equal(rows[0].agent_group_name, 'Weather bot');
    assert.equal(rows[0].trigger_text, 'Every 5 minutes');
  });

  it('shows one task in full, with the run summary from the list', async () => {
    const res = await fetch(BASE + '/api/tasks/weather-watch-1a2b', { headers: AUTH });
    const task = (await res.json()) as Record<string, unknown>;
    assert.equal(task.prompt, 'Check the weather');
    assert.equal(task.last_run, '2026-12-16 13:00');
  });

  it('maps Arm to the host resume command, and Pause and Run now to theirs', async () => {
    calls.length = 0;
    for (const action of ['arm', 'pause', 'run']) {
      const res = await post('/api/tasks/weather-watch-1a2b/' + action);
      assert.equal(res.status, 200);
    }
    assert.deepEqual(
      calls.map((c) => c.name),
      ['tasks-resume', 'tasks-pause', 'tasks-run'],
    );
    assert.deepEqual(calls[0].args, { id: 'weather-watch-1a2b' });
  });

  it('maps Delete to the host delete command', async () => {
    calls.length = 0;
    const res = await post('/api/tasks/weather-watch-1a2b/delete');
    assert.equal(res.status, 200);
    assert.deepEqual(calls.map((c) => c.name), ['tasks-delete']);
  });

  it('refuses an unknown action without calling the host', async () => {
    calls.length = 0;
    const res = await post('/api/tasks/weather-watch-1a2b/cancel');
    assert.equal(res.status, 404);
    assert.equal(calls.length, 0);
  });

  it('passes a host error back to the page', async () => {
    const res = await fetch(BASE + '/api/tasks/missing', { headers: AUTH });
    assert.equal(res.status, 502);
    assert.match(((await res.json()) as { error: string }).error, /task not found/);
  });

  it('serves the Tasks page with the fork version and the host version in the sidebar', async () => {
    const html = await (await fetch(BASE + '/dashboard/tasks')).text();
    assert.match(html, /Dashboard 0\.3\.0-stark\.\d+ &middot; Stark fork/);
    assert.match(html, /NanoClaw 9\.9\.9/);
    assert.match(html, /href="\/dashboard\/tasks"/);
  });
});

describe('tasks API without a host command hook', () => {
  before(async () => {
    startDashboard({ port: PORT + 1, secret: SECRET });
    await new Promise((r) => setTimeout(r, 100));
  });
  after(() => stopDashboard());

  it('says task commands are unavailable', async () => {
    const res = await fetch(`http://127.0.0.1:${PORT + 1}/api/tasks`, { headers: AUTH });
    assert.equal(res.status, 501);
  });
});
