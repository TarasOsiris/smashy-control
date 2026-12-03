# Smashy Control

Smashy Control is a self-hosted dashboard for people who ship apps and run services. See commits, releases, and testing notes across your apps, then connect the services you use for reviews, crash reports, revenue, and infrastructure monitoring. Your team signs in to your own instance.

| Use it to | What you can do |
| --- | --- |
| Track what shipped | Read a timeline of GitHub commits and store releases, review testing notes, and mark changes as tested. |
| Follow app health | Bring in reviews, usage, crash reports, purchases, and subscription activity from your connected services. |
| Run infrastructure | Monitor Coolify resources, read logs, restart services, and review operations. Use the dedicated bot page if you run a compatible Table Tennis Bot. |
| Manage access and backups | Invite teammates, enable authenticator-based sign-in, and download encrypted SQLite snapshots. |

## Quick start

You need Git, Docker, and the Docker Compose plugin. Clone the repository and start the dashboard:

```sh
git clone https://github.com/TarasOsiris/smashy-control.git
cd smashy-control
docker compose up -d --build --wait
```

The first build downloads dependencies and runs the frontend and backend tests. The dashboard listens at [http://localhost:8080](http://localhost:8080). Coolify, store accounts, and API keys are optional.

### Owner setup

From the checkout, retrieve the one-time setup link. Run this from a private terminal:

```sh
docker compose exec -T app cat /data/owner-setup.url
```

Open the full URL, create an owner account with a password of at least 14 characters, and save the recovery codes shown in Settings. The link works once and expires after 24 hours. You can issue a fresh link before creating the account:

```sh
docker compose exec -T app /app/bin/project-admin --renew-setup
docker compose exec -T app cat /data/owner-setup.url
```

### Add an app

Open **Apps → Add app**. Enter a name, choose at least one platform, and optionally link its GitHub repository. Expand **Stores, analytics and links** to add store IDs, a Sparkle appcast, or analytics settings. You can change these details later from the app page.

### Import app data

For Docker Compose, run the on-demand import from the checkout with Python 3 on Linux, macOS, or WSL. To import commits, install the GitHub CLI and sign in with an account that can read the linked repositories:

```sh
gh auth login
python3 scripts/maintenance.py sync-apps
```

Refresh **Apps** when the command finishes. The first GitHub import fetches the last three days of default-branch commits. The same command reads configured HTTPS appcasts, imports store releases when the host has store credentials, and fetches store icons. You can run it again whenever you want to refresh the data. For store credential setup, analytics, and scheduled imports, see the [operator guide](docs/operations.md#app-log-imports).

## Run on a server

### Docker Compose

The default port is bound to host loopback. For remote access, use an HTTPS reverse proxy on the same host with `127.0.0.1:8080` as its upstream. Copy [`.env.example`](.env.example) to `.env` and set `PUBLIC_URL` to the browser-facing origin, such as `https://control.example.com`. The app uses this origin for setup and invite links and secure cookies.

If port 8080 is taken, set `SMASHY_PORT` in `.env` and update the proxy upstream. For local HTTP, set `PUBLIC_URL` to match the new port as well, such as `http://localhost:8090`.

### Coolify

Create a Dockerfile application using this repository. Set the internal port to `8080`, route your HTTPS domain to it, and set `PUBLIC_URL` to the same origin. Mount persistent storage at `/data`, writable by UID and GID `10002`. The health endpoint is `/healthz`. Retrieve `/data/owner-setup.url` through the container terminal.

### Optional connections

| Settings | What they enable |
| --- | --- |
| `COOLIFY_API_URL`, `COOLIFY_API_TOKEN` | Connect your Coolify resources. Include `/api/v1` in the API URL and use a dedicated token with `read`, `read:sensitive` and `deploy` permissions. |
| `COOLIFY_DASHBOARD_URL`, `SELF_RESOURCE_UUID` | Link to your Coolify dashboard and protect the dashboard's own resource from stop and restart actions. Set the resource UUID when connecting Coolify. |
| `BOT_ADMIN_URL`, `BOT_ADMIN_TOKEN`, `BOT_RESOURCE_UUID` | Connect the Table Tennis Bot's protected admin API and link it to its Coolify resource for logs. |
| `ALERT_TELEGRAM_BOT_TOKEN`, `ALERT_TELEGRAM_CHAT_ID` | Send app and operations alerts to your Telegram chat. |
| `~/.secrets/project-admin/pumf-api-token.secret` (host file) | Bring Pumf.it weekly ASO reports into each app's ASO tab. The host import reads the token; it never enters the container. See the [operator guide](docs/operations.md#app-log-imports). |
| `APP_IMPORT_MODE` | Compose defaults to `manual`. Set `scheduled` only when the [operator timer](docs/operations.md#automatic-deployment-and-host-maintenance) is configured, so missing imports can be flagged. |

Keep credentials in the host environment, in your deployment platform, or in an ignored local `.env` file.

## Update and back up

From the same Compose checkout, pull the current code and rebuild:

```sh
git pull --ff-only
docker compose up -d --build --wait
```

The `admin-data` volume holds apps, accounts, screenshots, the encryption key, and snapshots. Keep this volume across updates. Use `docker compose down` to stop the deployment while keeping its data. Adding `--volumes` deletes the data volume.

Before an update, you can create and download an encrypted snapshot from **Backups**. Keep a separate copy of the recovery key from **Settings → Security**. See [backup and restore](docs/operations.md#encrypted-admin-backups-and-offline-restore) for retention, offline recovery, and private off-server copies.

The [releases page](https://github.com/TarasOsiris/smashy-control/releases) lists tested container builds and their checksums for the operator deployment workflow.

## Develop and contribute

The server uses Kotlin, Ktor, Java 21 and SQLite. The React and TypeScript frontend is bundled into the server. With Node.js 24, Java 21, and Python 3 installed, run:

```sh
npm --prefix web ci
npm --prefix web test
npm --prefix web run build
./gradlew test
python3 -m unittest discover -s tests -p 'test_*.py'
```

To run the server directly after building the UI, use `./gradlew run`. It uses `http://localhost:8080` and stores its database in `data/admin.db` by default.

See [Contributing](CONTRIBUTING.md) for changes and bug reports, and [Security](SECURITY.md) for private vulnerability reporting. Smashy Control is licensed under the [MIT License](LICENSE).
