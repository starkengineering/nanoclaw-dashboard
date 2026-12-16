# @qwibitai/nanoclaw-dashboard

Dashboard for [NanoClaw](https://github.com/qwibitai/nanoclaw) — receives JSON snapshots and serves a monitoring UI.

## Stark Engineering fork

This is a fork of [nanocoai/nanoclaw-dashboard](https://github.com/nanocoai/nanoclaw-dashboard), kept on the
`stark` branch and versioned `<upstream version>-stark.<n>`. It adds:

- **Tasks page** (`/dashboard/tasks`): live list of scheduled tasks (status armed or paused, trigger as cron and
  in plain English via [cronstrue](https://github.com/bradymholt/cRonstrue), gate script, next and last run,
  runs and failures) with **Pause**, **Arm** and **Run now**, and a detail view with the prompt, gate script and
  run log.
- **Version label** in the sidebar: this package's version, "Stark fork", and the host version when given.

Tasks are read live, not from the snapshot, through an optional hook the host passes in:

```ts
startDashboard({
  port: 3100,
  secret,
  hostVersion: 'NanoClaw 2026.11.0',
  // name is one of tasks-list, tasks-get, tasks-pause, tasks-resume, tasks-run
  command: async (name, args) => runHostCommand(name, args),
});
```

The dashboard keeps no NanoClaw code: the host decides what each command does. Without `command` the Tasks
page says task commands are unavailable. Installed from a GitHub release tarball, not npm. `npm test` builds and
runs the tests (Node's built-in runner).

## Architecture

The dashboard is a standalone HTTP server with zero NanoClaw dependencies. It receives periodic JSON snapshots via `POST /api/ingest` and serves a dark-themed monitoring UI.

```
NanoClaw (pusher)              Dashboard (this package)
┌──────────┐    POST JSON      ┌──────────────┐
│ collects │ ────────────────→ │ /api/ingest  │
│ DB data  │   every 60s       │ in-memory    │
│          │                   │ data store   │
└──────────┘                   │ serves UI    │
                               └──────────────┘
```

## Install

```bash
npm install @qwibitai/nanoclaw-dashboard
```

## Usage

### As a CLI

```bash
DASHBOARD_SECRET=my-secret npx nanoclaw-dashboard
```

### As a library

```ts
import { startDashboard } from '@qwibitai/nanoclaw-dashboard';

startDashboard({ port: 3100, secret: 'my-secret' });
```

### With NanoClaw

Use the `/add-dashboard` skill in your NanoClaw installation:
- Installs this package
- Adds a pusher module that collects data and sends JSON snapshots
- Starts the dashboard as part of the NanoClaw process

## Pages

- **Overview** — agent groups, sessions, channels, token usage, context windows, activity chart
- **Agent Groups** — detail with sessions, wirings, destinations, members
- **Sessions** — status, container state, context window usage
- **Channels** — live/offline status, messaging groups, sender policies
- **Messages** — per-session inbound/outbound message viewer
- **Users** — privilege hierarchy (owner → admin → member), group memberships
- **Logs** — real-time log viewer (requires log push or SSE source)

## API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/ingest` | POST | Receive JSON snapshot from NanoClaw |
| `/api/overview` | GET | Summary stats |
| `/api/agent-groups` | GET | All agent groups |
| `/api/sessions` | GET | All sessions |
| `/api/channels` | GET | Channel status |
| `/api/users` | GET | Users and roles |
| `/api/tokens/summary` | GET | Token usage |
| `/api/context` | GET | Context window usage |
| `/api/activity` | GET | Message activity (24h) |
| `/api/status` | GET | Health check |

## License

MIT
