/**
 * Tasks API (Stark fork).
 *
 * Unlike the other pages, tasks are read live through the host command hook
 * (DashboardConfig.command), not from the 60 s snapshot: a page with Pause,
 * Arm and Run now buttons has to show the state those buttons just changed.
 *
 *   GET  /api/tasks                 live tasks (armed or paused)
 *   GET  /api/tasks/:id             one task in full, history included
 *   POST /api/tasks/:id/pause       pause an armed task
 *   POST /api/tasks/:id/arm         arm a paused task (host verb: tasks-resume)
 *   POST /api/tasks/:id/run         fire once now, schedule unchanged
 *   POST /api/tasks/:id/delete      delete the task, its session and run log (host refuses while running)
 */
import type http from 'http';
import cronstrue from 'cronstrue';

import { getHostCommand } from './server.js';
import { getSnapshot } from './store.js';
import type { TaskCommandName } from './types.js';

/** Dashboard action name → host command. */
export const TASK_ACTIONS: Record<string, TaskCommandName> = {
  pause: 'tasks-pause',
  arm: 'tasks-resume',
  run: 'tasks-run',
  delete: 'tasks-delete',
};

type TaskRow = Record<string, unknown> & {
  agent_group_id?: string;
  series_id?: string;
  recurrence?: string | null;
  process_after?: string | null;
};

function json(res: http.ServerResponse, data: unknown, status = 200): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

/**
 * Plain-English trigger: the cron expression through cronstrue, or the time
 * of a one-off. Never throws: an expression cronstrue cannot read comes back
 * as the raw expression.
 */
export function describeTrigger(recurrence: string | null | undefined, processAfter: string | null | undefined): string {
  if (recurrence) {
    try {
      return cronstrue.toString(recurrence, { use24HourTimeFormat: true, verbose: false });
    } catch {
      return recurrence;
    }
  }
  return processAfter ? `Once, at ${processAfter}` : 'Once';
}

function agentName(agentGroupId: string | undefined): string | null {
  if (!agentGroupId) return null;
  const group = getSnapshot()?.agent_groups?.find((g) => g.id === agentGroupId);
  return group?.name ?? null;
}

function decorate(row: TaskRow): TaskRow {
  return {
    ...row,
    agent_group_name: agentName(row.agent_group_id),
    trigger_text: describeTrigger(row.recurrence, row.process_after),
  };
}

/** Handles /api/tasks routes. Returns false when the path is not a tasks route. */
export async function handleTasksApi(method: string, path: string, res: http.ServerResponse): Promise<boolean> {
  if (path !== '/api/tasks' && !path.startsWith('/api/tasks/')) return false;

  const command = getHostCommand();
  if (!command) {
    json(res, { error: 'Task commands are not available: the host did not provide a command hook.' }, 501);
    return true;
  }

  const parts = path.split('/').slice(3).map(decodeURIComponent); // ['', 'api', 'tasks', ...]
  try {
    if (method === 'GET' && parts.length === 0) {
      const rows = (await command('tasks-list', {})) as TaskRow[];
      json(res, rows.map(decorate));
      return true;
    }

    if (method === 'GET' && parts.length === 1 && parts[0]) {
      const id = parts[0];
      const task = (await command('tasks-get', { id })) as TaskRow;
      // The list row carries the run summary (last run, next run) that get does not.
      const rows = (await command('tasks-list', {})) as TaskRow[];
      const live = rows.find((r) => r.series_id === (task.series_id ?? id));
      json(res, decorate({ ...task, ...(live ? { last_run: live.last_run, next_run: live.next_run } : {}) }));
      return true;
    }

    if (method === 'POST' && parts.length === 2 && parts[0] && TASK_ACTIONS[parts[1]]) {
      const [id, action] = parts;
      console.log(`[dashboard] task ${action}: ${id}`);
      const result = await command(TASK_ACTIONS[action], { id });
      json(res, { ok: true, action, id, result });
      return true;
    }
  } catch (err) {
    json(res, { error: err instanceof Error ? err.message : String(err) }, 502);
    return true;
  }

  json(res, { error: 'Not found' }, 404);
  return true;
}
