# Smashy Control

A private owner dashboard for all resources in this Coolify team, with a dedicated Table Tennis Bot administration page. Kotlin 2.4.21, Ktor 3.6.1, Java 21 and SQLite. The frontend is self-hosted HTML, CSS and JavaScript; no external CDN or browser credentials.

## Features

- Automatic Coolify project discovery, resource status, search across names/domains/notes, clearable group/status filters, sorting, list/grid views and pinned projects. Filtered views can be bookmarked or shared within the owner workspace; `/` or Ctrl/Cmd+K focuses project search.
- Start, stop, restart and application redeploy, with explicit confirmation and duplicate request protection.
- One-click container logs with text filtering, copying, Coolify redaction and an additional panel credential filter; metadata and logs are never returned directly from the raw Coolify API. Late log responses cannot overwrite a different project’s viewer.
- Display names and private project notes persisted in SQLite, with save feedback and protection against closing unsaved drafts. Refreshing status keeps the project drawer and draft in place.
- Bot statistics, seven-day usage, pending profile claims with approve/reject, feedback, popular players, readiness and downloadable SQLite backups.
- Responsive mobile project cards, larger touch controls, keyboard-accessible navigation and dialogs, visible connection errors, and retained last-known data when a service cannot refresh. Stale claims cannot be decided until the bot reconnects.
- Single owner account, PBKDF2 password hashing, hashed session tokens, 12-hour sessions, global login throttling, strict origin checks, CSRF protection and an audit trail.

Domains, environment variables, new resource configuration and management of the panel itself remain available through each resource's Coolify link. The panel's runtime token has `read`, `read:sensitive` and `deploy` permissions, without `write`, `delete` or `root`. No Docker socket or bot database is mounted.

## Development and checks

```sh
npm ci
npm test
./gradlew test installDist
```

The UI tests exercise URL filters and sorting, search and keyboard shortcuts, action confirmation and uncertain results, unsaved drafts and failed saves, slow log responses, stale connections, mobile navigation, session expiry, escaped feedback and setup links in a DOM harness. Ktor tests cover authentication, CSRF, session revocation, database persistence, throttling, deduplication, credential redaction and the Coolify adapter. The bot's own suite tests the protected integration using fake Telegram calls. `./gradlew liveIntegrationCheck` additionally tests the complete HTTP pipeline against live integrations using a temporary SQLite owner account, without creating an owner on the deployed panel or sending workload actions.

Run the server with `PUBLIC_URL=http://localhost:8080`, `COOLIFY_API_URL`, `COOLIFY_API_TOKEN`, `COOLIFY_DASHBOARD_URL`, `BOT_ADMIN_URL`, `BOT_ADMIN_TOKEN` and `SELF_RESOURCE_UUID` set privately in the environment. `DATABASE_PATH` defaults to `data/admin.db`. Use `./gradlew run` after setting these variables. For local development only, HTTP URLs produce non-Secure cookies; production requires HTTPS.

## Coolify on this host

```sh
docker build --build-arg GIT_COMMIT="$(git rev-parse HEAD)" -t project-admin:local .
python3 scripts/deploy.py --start
```

The Docker build runs the UI and backend tests before producing the nonroot Java 21 image. `scripts/deploy.py` reads the operator's existing Coolify token from `~/.secrets/app-stores/coolify-api-token.txt` and the two dedicated runtime credentials from `~/.secrets/project-admin/`. It never prints them. The service UUID and domain are recorded in `deployment.json` immediately after registration; subsequent runs update that exact service. The local image uses `pull_policy: never`.

The service joins the existing `coolify` and table tennis bot networks. Coolify manages HTTPS routing to port 8080. A named volume holds `/data/admin.db`, its WAL files and the owner setup link. Keep it across redeployments. SQLite uses WAL and a busy timeout. Take a consistent SQLite online backup of this volume when adding it to your infrastructure backup policy; do not copy just the `.db` file while the server is writing.

## First owner login

On the first start, the server writes `/data/owner-setup.url` with permissions `0600`. It contains a single-use setup link that expires in 24 hours. Retrieve it without placing it in logs:

```sh
docker cp project-admin-<service-uuid>:/data/owner-setup.url ~/.secrets/project-admin/owner-setup.url
chmod 600 ~/.secrets/project-admin/owner-setup.url
```

Open that file locally and follow the URL. Choose a username and a password of at least 14 characters. The token is removed from the address bar, sent only in the setup request, stored hashed and invalidated once the owner is created. Public visitors cannot claim the account without the token.

If the setup link expires before an owner exists, issue a fresh one:

```sh
docker exec project-admin-<service-uuid> /app/bin/project-admin --renew-setup
```

Then retrieve the file again. This command refuses to reopen setup after an owner exists. Change an existing password in Settings; this revokes all prior sessions. Credentials and the setup URL must stay outside Git.

## Integration and limits

The bot exposes its optional `/internal/admin` API only when its separate `ADMIN_API_TOKEN` is configured. The panel forwards that token server-side. Profile decisions use the bot's existing transaction and user notification, and resolved claims cannot be decided twice. Feedback is viewable here; replies use the bot's existing `/feedbacks` command.

The overview refreshes every 30 seconds while visible; project discovery is cached for up to ten seconds. Refresh forces discovery. An accepted project action means Coolify accepted the request; resource status confirms its eventual result. Requests with an uncertain outcome are recorded as such and should be checked before retrying. No project control operations are performed automatically.
