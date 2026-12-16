/**
 * Tasks page (Stark fork): live list of scheduled tasks with Pause / Arm /
 * Run now, and a detail view (?id=<series id>) with trigger, gate script,
 * prompt and run log. Data comes from /api/tasks (see src/tasks.ts), which
 * reads the host live instead of the 60 s snapshot.
 */
import { layout } from '../layout.js';

export function tasksPage(): string {
  return layout(
    'Tasks',
    '/dashboard/tasks',
    `
    <h2 class="page-title">Tasks</h2>
    <div id="notice"></div>
    <div id="content"><div class="loading">Loading...</div></div>
    <div id="detail" style="display:none"></div>
    <script>
    (async () => {
      const id = new URLSearchParams(location.search).get('id');
      if (id) await loadDetail(id); else await loadList();
    })();

    // NanoClaw calls a live task "pending"; here it is "armed": switched on, fires at its next trigger.
    function statusBadge(status) {
      if (status === 'pending') return badge('armed', 'green');
      if (status === 'paused') return badge('paused', 'yellow');
      if (status === 'completed') return badge('done', 'gray');
      return badge(status || '?', 'gray');
    }

    // Task times arrive as UTC; show them in the viewer's local time, e.g. "Mon 21 Dec, 09:00".
    function localTime(s) {
      if (!s) return '';
      const d = new Date(s);
      if (isNaN(d.getTime())) return s;
      return d.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    }

    function triggerText(t) {
      return t.recurrence ? t.trigger_text : 'Once, ' + (localTime(t.process_after) || 'time not set');
    }

    function trigger(t) {
      const raw = t.recurrence ? '<div class="muted">' + esc(t.recurrence) + '</div>' : '';
      return esc(triggerText(t)) + raw;
    }

    function actions(t) {
      const id = esc(t.series_id);
      let html = '';
      if (t.status === 'pending') html += '<button class="btn" onclick="act(\\'' + id + '\\', \\'pause\\')">Pause</button>';
      if (t.status === 'paused') html += '<button class="btn" onclick="act(\\'' + id + '\\', \\'arm\\')">Arm</button>';
      if (t.status === 'pending' || t.status === 'paused') {
        html += '<button class="btn btn-warn" onclick="act(\\'' + id + '\\', \\'run\\')">Run now</button>';
        html += '<button class="btn btn-danger" onclick="act(\\'' + id + '\\', \\'delete\\')">Delete</button>';
      }
      return html;
    }

    async function act(id, action) {
      if (action === 'run' && !confirm('Run ' + id + ' now? It wakes the agent, uses tokens and may post messages.')) return;
      if (action === 'delete' && !confirm('Delete ' + id + ' permanently? This removes the task, its session messages and its run log. It cannot be undone. A task that is running right now cannot be deleted.')) return;
      document.querySelectorAll('.btn').forEach((b) => (b.disabled = true));
      try {
        await apiPost('/api/tasks/' + encodeURIComponent(id) + '/' + action);
        const done = { run: 'Queued ' + id + ' to run now.', arm: 'Armed ' + id + '.', pause: 'Paused ' + id + '.', delete: 'Deleted ' + id + '.' };
        notice(done[action], 'green');
        if (action === 'delete' && new URLSearchParams(location.search).get('id')) { location.href = '/dashboard/tasks'; return; }
      } catch (e) {
        notice('Could not ' + action + ' ' + id + ': ' + e.message, 'red');
      }
      const detailId = new URLSearchParams(location.search).get('id');
      if (detailId) await loadDetail(detailId); else await loadList();
    }

    function notice(text, color) {
      document.getElementById('notice').innerHTML = '<p style="margin-bottom:12px">' + badge(text, color) + '</p>';
    }

    async function loadList() {
      try {
        const tasks = await api('/api/tasks');
        if (tasks.length === 0) {
          document.getElementById('content').innerHTML = '<div class="loading">No armed or paused tasks</div>';
          return;
        }
        let html = '<table><tr><th>Task</th><th>Agent</th><th>Status</th><th>Trigger</th><th>Gate</th>' +
          '<th>Next run</th><th>Last run</th><th>Runs</th><th></th></tr>';
        for (const t of tasks) {
          html += '<tr>' +
            '<td><a href="/dashboard/tasks?id=' + encodeURIComponent(t.series_id) + '">' + esc(t.series_id) + '</a></td>' +
            '<td>' + esc(t.agent_group_name || truncId(t.agent_group_id, 16)) + '</td>' +
            '<td>' + statusBadge(t.status) + '</td>' +
            '<td>' + trigger(t) + '</td>' +
            '<td>' + (t.has_script ? badge('script', 'purple') : '<span class="muted">none</span>') + '</td>' +
            '<td>' + esc(localTime(t.next_run) || '-') + '</td>' +
            '<td>' + (t.last_run ? timeAgo(t.last_run) : 'never') + '</td>' +
            '<td>' + (t.runs || 0) + (t.failed_runs ? ' ' + badge(t.failed_runs + ' failed', 'red') : '') + '</td>' +
            '<td style="white-space:nowrap">' + actions(t) + '</td>' +
            '</tr>';
        }
        html += '</table><p class="muted">Finished one-off tasks drop off this list (NanoClaw keeps only armed and paused tasks live).</p>';
        document.getElementById('content').innerHTML = html;
      } catch (e) {
        document.getElementById('content').innerHTML = '<div class="loading">Error: ' + esc(e.message) + '</div>';
      }
    }

    async function loadDetail(id) {
      document.getElementById('content').innerHTML = '<a href="/dashboard/tasks">&larr; Back to list</a>';
      const detail = document.getElementById('detail');
      detail.style.display = 'block';
      try {
        const t = await api('/api/tasks/' + encodeURIComponent(id));
        let html = '<h2 class="page-title">' + esc(t.series_id) + ' ' + statusBadge(t.status) + '</h2>';
        html += '<p style="margin-bottom:16px">' + actions(t) + '</p>';

        html += '<div class="detail-panel">';
        html += row('Agent', (t.agent_group_name || '') + ' (' + t.agent_group_id + ')');
        html += row('Trigger', triggerText(t));
        if (t.recurrence) html += row('Cron', t.recurrence);
        else html += row('Runs once at', localTime(t.process_after) || '-');
        html += row('Next run', localTime(t.next_run) || (t.status === 'completed' ? 'none (finished)' : localTime(t.process_after) || '-'));
        html += row('Last run', localTime(t.last_run) || 'never');
        html += row('Runs', (t.completed_runs ?? t.runs ?? 0) + ' completed, ' + (t.failed_runs || 0) + ' failed');
        html += row('Created', localTime(t.created_at));
        html += '</div>';

        html += '<h3 class="section-title">Gate script</h3>';
        if (t.script) {
          html += '<p class="muted" style="margin-bottom:8px">Runs before each fire. Its last line decides: wakeAgent true wakes the agent with the data, false skips the run with no tokens used.</p>';
          html += '<div class="code-block">' + esc(t.script) + '</div>';
        } else {
          html += '<p class="muted" style="margin-bottom:16px">None: the agent wakes on every fire.</p>';
        }

        html += '<h3 class="section-title">Prompt</h3><div class="code-block">' + esc(t.prompt || '') + '</div>';

        html += '<h3 class="section-title">Run log</h3>';
        const log = t.recent_log || [];
        html += log.length ? '<div class="code-block">' + log.map(esc).join('\\n\\n') + '</div>' : '<p class="muted">No runs yet.</p>';

        if (t.session_id) {
          html += '<p><a href="/dashboard/messages?agentGroupId=' + encodeURIComponent(t.agent_group_id) +
            '&sessionId=' + encodeURIComponent(t.session_id) + '">Messages of this task\\'s session</a></p>';
        }
        detail.innerHTML = html;
      } catch (e) {
        detail.innerHTML = '<div class="loading">Error: ' + esc(e.message) + '</div>';
      }
    }

    function row(label, value) {
      return '<div class="detail-row"><span class="detail-label">' + esc(label) + '</span><span class="detail-value">' + esc(String(value ?? '')) + '</span></div>';
    }
    </script>
  `,
  );
}
