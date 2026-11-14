# Smashy Control

A private owner dashboard for all resources in this Coolify team, with a dedicated Table Tennis Bot administration page. Kotlin 2.4.21, Ktor 3.6.1, Java 21 and SQLite. The frontend is a React app (Vite, TypeScript, Tailwind CSS v4, shadcn/ui on Radix, TanStack Query) built into the server's resources and served by Ktor; no external CDN or browser credentials.

## Features

- Automatic Coolify project discovery, resource status, search across names/domains/notes, clearable group/status filters, sorting, list/grid views and pinned projects. Filtered views can be bookmarked or shared within the owner workspace; `/` or Ctrl/Cmd+K focuses project search.
- Start, stop, restart, application redeploy and retained-image rollback, with explicit confirmation, duplicate request protection, persisted progress and history. Application deployments reconcile against Coolify job results; service restarts report observed health when Coolify provides no job result.
- One-click container logs with text filtering, copying, Coolify redaction and an additional panel credential filter; metadata and logs are never returned directly from the raw Coolify API. Late log responses cannot overwrite a different project’s viewer.
- Display names and private project notes persisted in SQLite, with save feedback and protection against closing unsaved drafts. Refreshing status keeps the project drawer and draft in place.
- Project-specific modules: website, generic service and Table Tennis Bot, selected in the project drawer. Modules expose runtime health, error observations and operation history; the bot module opens its dedicated business administration page. The registry supports adding further project adapters without mounting their data.
- Apps: a dashboard of every mobile and desktop app and its full log, separated by platform (iOS, Mac, Android, ...). Everything is imported automatically: each day shows every change (GitHub commits, typed as feature, fix, ASO, design, ... and tagged by platform, with author and AI co-author), grouped by app, with minor changes collapsed per type; any change can be marked, and changes show the screenshots agents attach to their commits. Production releases (App Store live, Play production) stand out, with how many people use the version, their share of the platform's users this week, each failure's rate next to the version before it (from PostHog), and its crash-free users and new issues (from Sentry); other App Store, TestFlight and Google Play events are merged per version and status. Days when a failure suddenly hit many more people than usual head their day with where it happened, and new crashes and errors that hit at least five people appear when Sentry first saw them. App pages show live, next and TestFlight builds per platform.
- App pages lead with headline figures (recurring revenue and subscriptions when the purchases import carries them, the last seven days' revenue and new subscribers against the seven before, store rating, crash-free users of each live version) and have Log, Versions, Testing and Reviews tabs for everyone (the Reviews tab counts one- and two-star reviews of the last 30 days). Versions lists each platform's versions newest first with where each stands in every store, its store history, release health and the commits made between the previous version's first build and its own (matched by commit time). Testing lists the changes with a "How to test" guide nobody has marked yet, grouped by the first build made after each commit, with the guide and a Mark checked button.
- Reviews: the latest App Store rating per platform (storefronts combined, with the current version's rating) and every App Store and Google Play review of the last six months, filterable by stars, with the country or language, the version when Google Play gives it and whether a reply was posted. Release health adds paywall-to-purchase conversion per version (people who started a trial or bought, of those who saw the paywall) next to the version before it, better or worse by the same test as failures. The Customers tab shows Apple Ads spend per campaign and keyword next to the trials, payers and revenue of the customers those ads brought, with cost per trial and per payer, once Apple Ads credentials are configured.
- Customers (owner only): each app page has a Customers tab with everyone who started a trial, subscribed or bought, linked across RevenueCat, PostHog and Sentry by RevenueCat ID. The tab leads with paying customers, revenue, active subscribers, who used the app this week, who came from ads and who hit an error, with where customers came from, their countries and plans; the list filters by paying, at risk (renewal turned off while access runs, a failing payment or a cancelled trial, soonest end first, with what each plan is worth a month), trials and lapsed, sorts by spend, activity, age or errors, and finds an ID. Each customer's portrait shows their status and next renewal, what they paid, attribution (Apple Search Ads campaign, ad group and keyword), device, location and versions, a 30/90/180-day activity chart with payments and crashes marked, a journey of payments, app sessions (screens and actions in order, failures marked) and errors, what they do most, the Sentry issues they hit, and every app setting, RevenueCat attribute and PostHog property, with links to the customer in RevenueCat, PostHog and Sentry. Customer rows in the log open the portrait.
- Bot statistics, seven-day usage, pending profile claims with approve/reject, feedback replies with review before sending, verified player links with unlink confirmation, popular players, readiness and downloadable bot SQLite backups.
- Monitoring: minute-by-minute Coolify runtime health, website uptime of every public resource URL checked every two minutes (status, response time, TLS certificate expiry), seven days of host CPU/memory/disk history, deduplicated error-line observations, incidents and Telegram operator alerts, plus Telegram alerts for app events (new crashes, unusual failure days, store releases, stopped imports, refunds) and a weekly digest of every app.
- Encrypted admin database snapshots, scheduled retention, isolated restore rehearsals, downloads and private GitHub off-server copies.
- Automatic deployments of tested main-branch GitHub releases, source/checksum verification, local and HTTPS health checks, and automatic fallback to the previous image.
- Navigation keeps the app log (home page, with each app and its store icon in the sidebar) separate from Coolify infrastructure (overview, projects, operations, monitoring, backups) and bot administration.
- Claude connector: a remote MCP server at `/mcp` lets Claude (claude.ai, Desktop, mobile and Claude Code) read the app log, customers and server through 23 tools (and, only with the separate Actions permission, restart projects and answer bot users), after the owner or a member approves the connection in the panel. See [Claude (MCP)](#claude-mcp).
- Light and dark themes: every color is a theme token in `app.css`; the page follows the system setting until the topbar switch picks System, Light or Dark. `theme.js` applies a saved choice before first paint (an external script, so the strict CSP stays intact).
- Responsive mobile project cards, larger touch controls, keyboard-accessible navigation and dialogs, visible connection errors, and retained last-known data when a service cannot refresh. Stale claims cannot be decided until the bot reconnects.
- Single owner account, PBKDF2 password hashing, hashed session tokens, 12-hour sessions, global verification throttling, strict origin checks, CSRF protection and an audit trail. Optional TOTP two-factor sign-in with replay protection, one-use recovery codes and password recovery.

Domains, environment variables, new resource configuration and management of the panel itself remain available through each resource's Coolify link. The panel's runtime token has `read`, `read:sensitive` and `deploy` permissions, without `write`, `delete` or `root`. No Docker socket or bot database is mounted.

## Development and checks

```sh
npm --prefix web ci
npm --prefix web test          # Vitest + Testing Library
npm --prefix web run build     # typecheck, then bundle into src/main/resources/web
python3 -m unittest discover -s tests -p 'test_*.py'
./gradlew test installDist
```

The UI lives in `web/`: shadcn/ui components in `web/src/components/ui`, pages in `web/src/pages`, the app-log logic as pure functions in `web/src/lib/applog.ts`. Navigation uses hash routes (`#apps?app=…`, `#projects?open=…`), so single-use `#setup=` and `#invite=` links keep working and are removed from the address bar on load. The build writes fixed asset names under `/assets`, which Ktor serves with the strict CSP (`script-src 'self'; style-src 'self'`): libraries that inject `<style>` tags are avoided (toasts use Radix Toast rather than Sonner), and the scroll lock Radix dialogs would inject is applied from `body[data-scroll-locked]` in `index.css`. `src/main/resources/web/` is generated and ignored by Git; the Docker build produces it before the Kotlin tests.

The UI tests (Vitest, jsdom, Testing Library) cover sign-in with two-factor, owner setup and member invite links, the app log (platform and view filters, the day timeline with merged release steps and milestones, customer events with RevenueCat links and history, the Customers tab (overview, filters, a portrait with activity chart, journey, plans, attribution, errors and links), release health and unusual days from PostHog, crash-free releases and new issues from Sentry, testing guides, commit screenshots and their viewer, marks with CSRF and request IDs, collapsed minor changes, stale-import warnings), members seeing only the app log, connecting Claude (consent with chosen scopes, sign-in first, loopback warning, expired requests, connections in Settings), the separate incident, app alert and weekly digest switches on Monitoring, project filters from the URL, confirmed project actions with idempotency keys, unsaved-notes protection, escaped bot feedback, confirmed claim decisions, authenticator setup, the command menu and the theme switch.

Run the server with `PUBLIC_URL=http://localhost:8080`, `COOLIFY_API_URL`, `COOLIFY_API_TOKEN`, `COOLIFY_DASHBOARD_URL`, `BOT_ADMIN_URL`, `BOT_ADMIN_TOKEN`, `SELF_RESOURCE_UUID` and `BOT_RESOURCE_UUID` set privately in the environment. `DATABASE_PATH` defaults to `data/admin.db`. Use `./gradlew run` after setting these variables. For local development only, HTTP URLs produce non-Secure cookies; production requires HTTPS.

## App log imports

The panel never holds GitHub or store credentials. The host maintenance timer collects both and hands them to the container CLI:

- **Commits** (every 10 minutes): default-branch commits of every repository linked to an app, via the operator `gh` login. The first import reaches back three days; later runs overlap three days so late pushes are caught, and known commits are ignored. Each commit's changed paths are reduced to platform hints (`androidApp`, `iosApp`, `commonMain`, Swift, `Mac` paths, ...) that the panel combines with the title and repository name to tag iOS, Mac and Android. Each commit is typed from its title (feature, fix, ASO, design, performance, localization, monetization, marketing, tooling, tests, docs, version, refactor, revert); types are derived when read, so classifier changes apply to past commits too.
- **Releases** (every 15 minutes): App Store versions and the latest 50 TestFlight builds through the App Store Connect API, the current release on every Google Play track through a read-only edit that is always discarded, and direct-download Mac releases from an app's Sparkle appcast (publish date, version, build and release notes; Screenshot Bro's is seeded). A release seen for the first time and every later status change become log events. App Store and TestFlight events keep Apple's dates (App Store Connect has no release date, so a live version's release is dated from the public App Store lookup per platform, and later releases from when the timer sees them go live); Play gives no dates, so Play releases are dated when first seen.

Store access is configured on the host in `~/.config/smashy-control/stores.json` (mode `0600`), which only points at the existing key files:

```json
{"asc":{"key_path":"~/.secrets/app-stores/AuthKey_XXXXXXXXXX.p8","key_id":"XXXXXXXXXX","issuer_id":"…"},
 "play":{"service_account_path":"~/.secrets/app-stores/google-play-service-account.json"}}
```

- **Purchases** (hourly): daily revenue, paid transactions, new paid subscriptions, trials, refunds and expired subscriptions (`churn`) from the RevenueCat Charts API, plus one daily snapshot of subscriptions set to cancel. Subscription metrics come from the same import: MRR (`mrr`), active paid subscriptions (`actives`) and active trials (`trials`) are each day's snapshot, so a week or month takes its last day's value, never a sum; trial conversions and completed trials (`trial_conversion_rate`) count the trials that started that day, so recent days fill in as their trials end; new customers (`customers_new`) are people first seen that day. `/api/purchases` returns them per day as `mrr`, `actives`, `activeTrials`, `trialConversions`, `completedTrials` and `newCustomers`, null for days imported before they existed. RevenueCat has no daily cancellation chart, so cancellations (auto-renew turned off) are estimated per day as the change in that snapshot plus that day's expirations, from the second snapshot day on. Figures come for every app with a key at `~/.secrets/project-admin/revenuecat-<app slug>.secret` (a v2 secret key scoped to that app's project). The first import reaches back 60 days; later runs refresh the last 14 so incomplete days settle. RevenueCat figures are cross-platform, so purchase rows appear under All platforms.
- **Customers** (every 30 minutes): what happened to each RevenueCat customer. Audience previews list the customers who are active, trialing, in a billing retry or grace period, or expired (at most 50 per query, so a larger group is also read in other sort orders; new buyers are always among the most recently seen or first seen). For each, the customer's App Store and Play subscriptions and their transactions become events: trial started, new subscriber or converted trial, renewals, the subscription or trial ending (all dated by RevenueCat), and one-time purchases and refunds. Turning auto-renew off or back on and billing problems carry no date in RevenueCat, so the import dates them when it first notices them (shown as approximate); a project's first import records history without inventing those dates. The host remembers each subscription's last state in its state file, so only changed subscriptions are read again. Sandbox and promotional subscriptions are skipped. Each event links to the customer in the RevenueCat dashboard and opens that customer's known history.
- **Analytics** (hourly): PostHog usage for every app with a PostHog project of the same name (Captions Bro is project "Captions Bro"), read with the personal API key at `~/.secrets/project-admin/posthog-personal-api-key.secret` through HogQL queries. For the last 90 days, per platform (`$os`) and app version (`$app_version`): the people using it, the people this week, and per failure event its count and the people it happened to. Failure events are the apps' `*_failed` and `*_timed_out` events (and `$exception`); `X_started` counts attempts of `X_failed`. Per day, each failure's events and people by platform and version, and the active people per platform. The first import reaches back 90 days; later runs refresh the last 3. Conversions use the same format: the paywall and purchase events the apps send are counted per version and per day like failures, and two derived events count people once however the app names its events: `$paywall`, the people who saw a paywall, and `$purchase`, the people who started a trial or bought (per version, and per day and platform under an empty version, next to `$active`). The event set, read from each project's PostHog events in November 2026:

  | App | Saw the paywall (`$paywall`) | Started a trial or bought (`$purchase`) |
  | --- | --- | --- |
  | Captions Bro | `paywall_viewed` | `purchase_completed` (its `is_trial` property marks trial starts) |
  | Screenshot Bro | `paywall_shown` | `purchase_completed` |
  | Checklist Routines | `paywall_shown` | `paywall_purchased` |
  | Tennis Tracker | `paywall_shown` | `pro_purchased` |

  Table Tennis Tracker has no PostHog project of its name. A new app that sends one of these names is counted without changes; other names go in `PAYWALL_EVENTS` and `PURCHASE_EVENTS` in `scripts/maintenance.py`. Release health and unusual days only read failure events, so conversions never show as failures.
- **Customer portraits** (hourly, after the customer import): for every RevenueCat customer, their RevenueCat details (last seen, platform and version, active entitlements, attributes such as Apple Search Ads attribution, other IDs, every production subscription and one-time purchase), read again every 6 hours or as soon as their status or spend changes and cached on the host in `~/.local/state/smashy-control/portraits.json`; their PostHog activity over 180 days (people are found by their RevenueCat ID as `distinct_id`, as Captions Bro identifies them, or by the `rc_user_id` person property, as Screenshot Bro records it; a customer on several devices is one person): first and last seen, events, active days, sessions, versions, device, person properties, events per day, their 40 most frequent events and their latest 400 events with each event's own properties; and the Sentry errors they hit in 90 days (events whose user ID or `rc_user_id` tag is the RevenueCat ID), per issue and day. Contact details, advertising and device IDs, push tokens, IP addresses and precise location (coordinates, postal codes) are dropped on the host; properties that every kind of event carries and opaque IDs are left out of the event trail. Apps that identify people by their own IDs (Tennis Tracker, Table Tennis Tracker, Checklist Routines) show RevenueCat details only, with a note on how to link them.
- **Crashes** (hourly): Sentry figures for every app linked to Sentry projects in its Edit dialog (the seeded apps are linked to their projects once), read with a read-only internal integration token at `~/.secrets/project-admin/sentry-read.secret` (Read on Project, Issue & Event, Organization and Release in the `nineva-studios` organization). Per release over 90 days: sessions, people, crash-free users and sessions, and the issues it introduced; releases are named `package@version+build`, and several projects reporting the same version add up. Errors and crashes first seen in the last 90 days that hit at least two people, with the release they first appeared in (read once per issue). Issues found in a project's first three days predate Sentry rather than a release and are left out. A project's platform decides the log platform, so a project that receives both iPhone and Mac reports counts as its own platform.
- **Reviews and ratings** (every 6 hours): App Store customer reviews through the App Store Connect API (the newest 1000: stars, title, text, territory and whether a developer response exists; App Store reviews carry no app version) and Google Play reviews through the Play Developer API (stars, text, app version, reviewer language and whether a developer reply exists). Play lists only reviews with text written or edited in the last week, so the panel keeps every review as it was last seen; reviews upsert by store and review ID. Reviewer names are never imported. Ratings come from the public App Store lookup, which gives an average and count overall and for the current version per storefront: the import keeps one snapshot a day per app, platform (iPhone and iPad, Mac) and storefront (US, Ukraine, UK, Germany). Google Play offers no rating summary through its API. `GET /api/reviews?app=<id>` (members too) returns the last 180 days of reviews newest first, the rating snapshots of those days, and per app and platform a `summary` of the latest day with the storefronts' counts added up and averages weighted by them.
- **Apple Ads** (every 6 hours, off until configured): spend from the Apple Ads Campaign Management API v5. The import runs once `~/.config/smashy-control/apple-ads.json` exists (mode `0600`; the import refuses a file others can read):

  ```json
  {"client_id":"SEARCHADS.…","team_id":"SEARCHADS.…","key_id":"…","private_key_path":"~/.secrets/apple-ads/private-key.pem","org_id":"…"}
  ```

  The host signs an ES256 client secret with the API user's private key (issuer the team ID, subject the client ID, audience `https://appleid.apple.com`), exchanges it at `https://appleid.apple.com/auth/oauth2/token` for a one-hour token (client credentials, scope `searchadsorg`) and reads, with `X-AP-Context: orgId=…`, the daily campaign report and, per campaign of a known app, its ad group and keyword reports (UTC days, 1000 rows a page): the last 30 days on the first import, then the last 7. A campaign belongs to the app whose App Store ID is its `adamId`. Per app and day the panel stores each campaign, ad group and keyword with its spend and currency, impressions, taps, tap-through installs (`installs`) and all installs (`totalInstalls`); each import replaces its window, so a keyword that stopped spending disappears rather than keeping old figures. `GET /api/ads?app=<id>` (owner only) returns the campaign days of the last 180 days and, per campaign, ad group and keyword, totals joined with the app's customers: RevenueCat's Apple Search Ads attributes (`$campaign`, `$adGroup`, `$keyword`, names) or the PostHog person properties `asa_campaign_id`, `asa_ad_group_id`, `asa_keyword_id` (IDs) attribute a customer, counted only when first seen since the first imported ad day. Trials are customers who started one, paying customers spent money, revenue adds up their RevenueCat spend (USD), and cost per trial and per paying customer divide the spend by them. There are no Apple Ads credentials yet: the token and report calls are tested against Apple's documented shapes with mocked HTTP, not against Apple.
- **Icons** (daily): each app's icon from its public App Store listing (iTunes lookup), or its Google Play listing when there is no App Store ID, stored as a small data URI because the CSP allows only `data:` images.

Each import records when it last reached the panel; the Apps page warns when commits (30 minutes), store releases (45 minutes), purchases, analytics, Sentry issues or customer portraits (3 hours) stop arriving.

### App health from PostHog

Rates count people, not events, so one person retrying a failing export twenty times counts once. A failure's rate on a version is the share of the people who started that action (`X_started`) who also hit `X_failed`, or the share of everyone on the version when the app records no attempts. Rates appear once 20 people are behind them, and a release is called better or worse than the version before it only when the change is large (three points and half again, or down by 40%) and a two-proportion z-test reaches 2 with at least three people affected. An unusual day needs at least five people hit by a failure, two and a half times the median of the 14 days before, and twice that period's share of active people, after a week of history. Days are UTC, like PostHog's. Both link to the matching query in PostHog.

Sentry adds crash-free users to the release card next to the version before it (once 20 people are behind the rate, with the same better or worse rule on the people who crashed) and the number of new issues, linked to them in Sentry. Errors and crashes (unhandled, fatal or error level) that hit at least five people get a row at the time Sentry first saw them, with the release they appeared in, the people and events so far, and whether they are resolved or escalating.

Without that file, release import is skipped. Signing uses the host's `python3-jwt` and `python3-cryptography`. Each app stores its App Store app ID (the number in its App Store link) and Google Play package; edit them in the app's Edit dialog. Container commands: `--app-repos`, `--changes-import` (JSON stdin), `--app-stores`, `--releases-import` (JSON stdin), `--app-icon` (JSON stdin), `--purchases-import` (JSON stdin), `--customers-import` (JSON stdin), `--analytics-import` (JSON stdin), `--sentry-import` (JSON stdin), `--portraits-import` (JSON stdin), `--reviews-import` (JSON stdin), `--ads-import` (JSON stdin).

## Testing guides in commits

Commits in the app repositories end with a `How to test:` section (`Where:` lines with the path to the screen per platform, an optional `Setup:`, numbered steps and `Expect:` lines, or `How to test: nothing to test — reason`). The app log shows it under the change as a testing guide, with the description above it. The convention is written into each app repository's `CLAUDE.md` so every machine and agent that commits there follows it.

### Screenshots on commits

After committing a change someone can see, an agent attaches what it looks like from the app repository on this host:

```sh
smashy-screenshots -c "Paywall after tapping Upgrade" paywall.png settings.png
```

The repository comes from the checkout's GitHub `origin` and the commit from `HEAD` (`--repo owner/name` and `--commit SHA` override them); each `-c` caption belongs to the file after it. Attaching again replaces the commit's earlier screenshots unless `--append` is given; `--remove` deletes them. They may be attached before the commit is pushed and appear once the commit is imported. The log shows them as thumbnails under the change; each opens full size, with the arrow keys or buttons moving between them. Owners and members both see them.

The script (`scripts/attach-screenshots.py`, linked as `~/.local/bin/smashy-screenshots` by `scripts/install-maintenance.sh`) checks each file is a PNG or JPEG of at most 16 MB and passes it to the container CLI on standard input (`--change-screen '{"repo","sha","caption","replace"}'`, `--change-screens-remove '{"repo","sha"}'`), like every other host import. The panel accepts only repositories linked to an app and at most eight images per commit, decodes each image (at most 50 megapixels) and re-encodes it as a JPEG of at most 1600 px plus a 360 px thumbnail, which drops metadata and anything that is not a plain image. Files live in `/data/screens` under random names, served only to signed-in accounts with private caching. They are **not** in the encrypted backups, and are deleted after 30 days (the server prunes hourly and never shows older ones; a restored database drops rows whose files are gone and files no row names).

## Coolify on this host

```sh
docker build --build-arg GIT_COMMIT="$(git rev-parse HEAD)" -t project-admin:local .
python3 scripts/deploy.py --start
```

The Docker build runs the UI and backend tests before producing the nonroot Java 21 image. `scripts/deploy.py` reads the operator's existing Coolify token from `~/.secrets/app-stores/coolify-api-token.txt` and the two dedicated runtime credentials from `~/.secrets/project-admin/`. It never prints them. The service UUID and domain are recorded in `deployment.json` immediately after registration; subsequent runs update that exact service. The local image uses `pull_policy: never`.

The service joins the existing `coolify` and table tennis bot networks. Coolify manages HTTPS routing to port 8080. A named volume holds `/data/admin.db`, its WAL files, `/data/vault.key`, encrypted snapshots and the owner setup link. Keep it across redeployments. SQLite uses WAL and a busy timeout. The built-in backup manager takes a consistent `VACUUM INTO` snapshot; do not copy just the live `.db` file while the server is writing.

## Members (app log only)

Besides the single owner, invited members can sign in with the `apps` role: they see the Apps pages (log, releases, purchases, reviews) and can mark changes. The server enforces this per request; every other API (Coolify, bot, backups, monitoring, settings, editing apps, customer portraits, Apple Ads) answers 403 for a member session, and members' customer rows link to RevenueCat instead of a portrait. Owner password, two-factor and recovery events sign out every session, members included.

```sh
docker exec project-admin-<service-uuid> /app/bin/project-admin --invite-member partner@example.com
docker cp project-admin-<service-uuid>:/data/member-invite.url ~/.secrets/project-admin/member-invite.url
```

The link is single-use and expires in 24 hours; the member chooses a password of at least 14 characters and signs in with their email. Inviting the same address again resets their password and signs them out. `--members` lists members and `--remove-member EMAIL` removes one and ends their sessions.

## Claude (MCP)

`https://admin.smashyapps.com/mcp` is a remote MCP server (Streamable HTTP, stateless JSON responses, protocol 2025-03-26 to 2025-11-25). Add it in Claude under Settings › Connectors › Add custom connector (no client ID or secret needed), or in Claude Code with:

```sh
claude mcp add --transport http smashy-control https://admin.smashyapps.com/mcp
```

Claude opens the panel to sign in (with two-factor when on) and shows who is asking, where access goes and what it may read: **App log** (changes, store releases, revenue, customer events, release health, daily usage and unusual days, Sentry issues, the testing queue and versions), **Customers** (lists, portraits and who is at risk) and **Server and bot** (Coolify resources and logs, operations, monitoring, the bot overview). **Actions** (start, stop, restart and redeploy projects, reply to bot feedback, decide profile claims) is offered unchecked and must be ticked on purpose. Members can only share the app log. Settings › Claude shows the URL, the Claude Code command and every connection, each of which can be ended at once.

Tools: `list_apps`, `get_changes`, `get_releases`, `get_revenue`, `get_customer_events`, `get_release_health`, `get_usage`, `list_issues`, `get_testing_queue`, `get_version`, `get_reviews`, `mark_change` (apps); `list_customers` (with an `at_risk` filter), `get_customer`, `get_ad_performance` (customers); `list_projects`, `get_project_logs`, `get_operations`, `get_monitoring`, `get_bot_overview` (infra); `project_action`, `reply_to_bot_feedback`, `decide_bot_claim` (actions). Prompts: `weekly_review`, `release_check`, `customer_story`, `server_check`. Without Actions the only write is marking a change checked. Action tools are marked destructive so Claude asks before each call, and each one is recorded in the audit trail as `<account> via Claude` with the same idempotency record as the panel's own buttons; the panel itself cannot be controlled, and rollback stays a panel action. Release health applies the app log's rules (people not events, 20 people per rate, the same better/worse test). Log reads are audited as `<account> via Claude` and redacted like the project drawer.

The panel is its own OAuth 2.1 authorization server (`/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server`). Clients register themselves (RFC 7591, at most 30 an hour and 200 kept; unused ones go after a day), but codes only go to `https://claude.ai/api/mcp/auth_callback` (or claude.com) and loopback addresses on any port, so approving a stranger's request sends nothing anywhere else; the consent screen warns when access goes to this computer. PKCE S256 is required, tokens are issued only for the `/mcp` resource, and codes (5 minutes), access tokens (1 hour) and refresh tokens (30 days, rotated) are random and stored as SHA-256 hashes. Reusing a code or a rotated refresh token ends that connection. Password changes, two-factor changes, account recovery and restores end every connection; re-inviting or removing a member ends theirs. `/mcp` and the token, registration and revocation endpoints accept no cookies and skip the panel's origin check; the consent APIs use the normal session and CSRF checks.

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

The bot exposes its optional `/internal/admin` API only when its separate `ADMIN_API_TOKEN` is configured. The panel forwards that token server-side. Profile decisions use the bot's existing transaction and user notification, and resolved claims cannot be decided twice. Feedback replies and verified-profile unlinks use the bot's protected API and existing notification logic. Replies require a preview confirmation. No real users are contacted by automated integration tests.

The overview refreshes every 30 seconds while visible; project discovery is cached for up to ten seconds. Refresh forces discovery. An accepted project action means Coolify accepted the request. Operations and the project History tab reconcile its eventual result. Application rollback selects a retained Coolify image; current runtime configuration still applies. Compose services have no application deployment/rollback history, so their lifecycle actions use observed runtime status. Requests with an uncertain outcome are recorded as such and should be checked before retrying. Only the panel's explicitly configured GitHub release deployment runs automatically; lifecycle actions on other projects require an owner request.


## Automatic deployment and host maintenance

`.github/workflows/deploy.yml` runs for pushes to `main` and manual dispatch. Its Docker build runs UI and Ktor tests, then packages a tagged image and SHA-256 checksum. It uploads both to a draft `build-<full commit SHA>` prerelease and publishes only when the assets are complete. CI uses the built-in `GITHUB_TOKEN` with repository contents permission; it contains no host or Coolify credentials.

After bootstrapping the new panel image using the manual deployment above, install the operator timer:

```sh
scripts/install-maintenance.sh
systemctl --user start smashy-control-maintenance.service
systemctl --user status smashy-control-maintenance.timer
journalctl --user -u smashy-control-maintenance.service -n 20
```

The installer copies the scripts and service metadata to `~/.local/lib/smashy-control`, independent of a checkout. Re-run it when host scripts change. The user timer runs every two minutes; user lingering must be enabled for operation after logout. It requires the existing authenticated `gh`, Docker access and the private operator Coolify token. None of these are exposed to the panel container.

The host deployer checks trusted `main` for a matching published build, validates the image checksum, archive tag and source-revision label, retains `project-admin:previous`, restarts the existing Coolify service and verifies both container and public HTTPS health. Failed health checks restore the prior image; the failed revision is blocked from repeated deployment. Results, including the source revision, appear in Operations. To retry a blocked build after resolving its cause, remove only the matching `blocked` entry from `~/.local/state/smashy-control/maintenance.json` while the service is idle, or push a corrected commit. The deployer and restore command share an exclusive lock.

The same timer records host `/proc` CPU and memory plus root-filesystem disk usage, checks every public resource URL (see Monitoring), uploads encrypted snapshots, and enforces off-server retention. `systemctl --user status` and the journal report timer or upload failures; the in-app upload timestamp confirms delivery. GitHub release assets keep ciphertext off this server but depend on continued access to the private repository.

## Monitoring and alert limits

The panel samples Coolify resource state every minute and retains seven days of samples. The displayed 24-hour runtime percentage is the fraction of observed samples that were running and not unhealthy. It is not website uptime: requests, DNS and public routes can fail while a container is running.

Website uptime comes from the host timer. Every run (every two minutes) it lists Coolify resources with the operator token and checks the first public `https://` URL of each one that Coolify does not report stopped (an fqdn may list several; a compose service's are on its applications): a GET with a 10-second timeout, eight at a time, recording whether it answered below HTTP 400 (redirects count as up), the status, the response time (headers and up to 1 MB of body), the days until its TLS certificate expires (read without trusting it when verification fails, so an expired certificate shows how long ago) and why a check failed. `--uptime-import` keeps the checks for seven days. Three failed checks in a row open an incident `url:<resource uuid>`, resolved by the next success; a certificate with fewer than 14 days left opens one incident `cert:<resource uuid>`, resolved once it is renewed. Both alert like other incidents. `/api/monitoring` adds `uptime`: per resource its URL, last check, whether it answered, last status and error, certificate days left, and over 24 hours the checks, the share that succeeded (`successPct`) and the median response time of those (`medianMs`). The checks run on the same server as the sites, so a host or network outage silences them rather than raising an incident; an independent external uptime service still covers that.

Three consecutive unhealthy/stopped samples open a resource incident. Three recent host samples at CPU >=95%, memory >=90% or disk >=90% open a capacity incident; recovery uses a five-percentage-point margin. The host collector normally runs every two minutes. Operator alerts go only to the table tennis bot's configured administrators, once per incident with a 30-minute per-resource cooldown; toggle them in Monitoring. No Telegram token enters the browser. Alerts depend on the panel, bot and Telegram being available.

Besides incidents, the panel checks for **app alerts** every 10 minutes and sends each one once to the same Telegram administrators:

- **Crashes**: a Sentry issue first seen in the last 48 hours that hit at least five people and is unhandled or at fatal or error level (the app log's bar), or an issue that turns escalating or regressed (again after it calmed down), with the app, title, platform and first release, people, events and the Sentry link.
- **Unusual days**: a failure having an unusual day today or yesterday (UTC) by the app log's rule, with the people against the usual and where it mostly happened.
- **Store releases**: an App Store version going live (`READY_FOR_SALE`, `READY_FOR_DISTRIBUTION`), approved and waiting for you to release it (`PENDING_DEVELOPER_RELEASE`) or rejected (`REJECTED`, `METADATA_REJECTED`, `INVALID_BINARY`); a TestFlight build ready to test (`VALID`) or failing processing (`FAILED`, `INVALID`); a Google Play production release that is `completed` or `halted`; a direct-download release `published`. Releases recorded by a store's first import (baseline, including those dated from their version bump) are history and never alert.
- **Imports**: a host import that stops arriving (commits after 30 minutes, store releases after 45, purchases, analytics, Sentry and portraits after 3 hours), once per stop, and once when it is back.
- **Refunds**: each RevenueCat refund, with its product, amount and country.

Each alert has a stable key kept in `app_alerts`. The first run records everything already there without sending anything, and runs while app alerts are off do the same, so switching them on never replays the past. At most ten alerts go out per run; the rest, and any the bot could not take, follow ten minutes later.

The **weekly digest** goes out on Mondays after 08:00 UTC (or at the first run after that), once per ISO week: one message per app with anything to report, split below Telegram's 4096 characters, comparing the last week (Monday to Sunday, UTC) with the week before: revenue, new paid subscriptions, trials and refunds, changes shipped by type, store releases with TestFlight builds and rejections, new crashes and errors that hit at least five people, and unusual days, with a link to the app's page (`PUBLIC_URL/#apps?app=<slug>`). A week whose Monday passed while the digest was off, or before the first run, is skipped.

App alerts also include one- and two-star store reviews of the last week, each once. Monitoring has three independent switches, all on by default: **Incident alerts** (setting `monitor_alerts`), **App alerts** (`app_alerts`) and **Weekly digest** (`weekly_digest`). `POST /api/monitoring/settings` takes any of `alerts`, `appAlerts` and `weeklyDigest` as `on` or `off`.

Every 15 minutes, the panel scans the latest 150 log lines from running resources for error/exception/fatal words. It stores only a resource-specific hash of each new line and counts observations; identical lines are deduplicated for seven days. These are indicators, not a complete exception tracker or request-error rate. Use project logs and an application error service for full diagnostics.

## Encrypted admin backups and offline restore

Backups default to one snapshot every 24 hours and retention of 30 copies, locally and in the private `encrypted-backups` GitHub release. Settings allow 1–168 hours and 3–90 copies. The panel encrypts each consistent SQLite snapshot and decrypts it into an isolated temporary database for `PRAGMA integrity_check` and schema validation before retaining it. Backups exposes creation, upload status, encrypted download and repeatable restore checks. Rehearsals never replace the live database.

`SCF1` files contain a 20-byte header (format magic and random file identifier), followed by ordered frames of up to 1 MiB plaintext. Each frame records a big-endian ciphertext length, a 12-byte random nonce and AES-256-GCM ciphertext/tag. The header and frame index are authenticated. A mandatory authenticated empty end frame rejects truncation; reordering, altered data and trailing bytes are rejected. Small secrets such as TOTP enrollment use the separate `SCV1` AES-GCM envelope. Neither format includes the key.

A random 32-byte `/data/vault.key` is created with mode `0600` and persists on the named volume. It encrypts backups **and** authenticator secrets. Download the backup recovery key from Settings (current password and, when enabled, a fresh second factor are required). The JSON export's `key` is base64 of those 32 bytes. Keep an independent private copy in a password manager or offline storage, separately from the encrypted backups. The operator's raw private copy is `~/.secrets/project-admin/vault.key`; a same-host copy alone does not protect against host loss. **Losing every copy of the key makes the encrypted backups and stored authenticator secrets unrecoverable.** Never upload the key with backup assets or commit it.

For an existing host, use the installed operator command with a filename from Backups or the release assets:

```sh
python3 ~/.local/lib/smashy-control/scripts/restore.py --name admin-TIMESTAMP-UUID.sqlite.aes
```

It downloads the encrypted asset, verifies decryption/integrity before stopping, stops the Coolify panel service, verifies no container still mounts the database volume, restores using the running image in an isolated container, preserves `admin-before-restore-TIMESTAMP.db`, starts the service, and checks local/public health. A remaining WAL causes restore to refuse the write. It revokes old sessions and pending enrollments. Rotate account recovery codes after sign-in: the restored database contains the codes and settings from its snapshot. Restoring production is intentionally an operator action, not a web button.

For host-loss recovery, provision Java/image, a new volume and service configuration, restore the original raw 32-byte key as `/data/vault.key` (UID/GID 10002, mode `0600`), stage the ciphertext, then run the image offline with `--restore /data/restore-input.aes` and `DATABASE_PATH=/data/admin.db` **before** starting the service. Decode the Settings JSON's base64 `key` if that is your recovery copy. Recreate integration credentials privately. Do not generate a replacement key for an old encrypted snapshot.

Operator CLI commands inside the container are `--backup`, `--backup-list`, `--backup-uploaded NAME`, `--verify-file PATH`, `--restore PATH`, `--metric` (JSON stdin), `--uptime-import` (JSON stdin) and `--release-result` (JSON stdin). `--restore` is offline only. The timer handles the latter bookkeeping commands.

## Two-factor sign-in and owner recovery

In Settings, enter your current password and choose **Set up authenticator**. Add the displayed key as TOTP (Smashy Control, six digits, 30 seconds), then enter a code and choose **Confirm enrollment** within ten minutes. **Two-factor sign-in activates only after this confirmation.** Confirmation revokes other sessions, issues a renewed current session and displays ten one-use recovery codes. Save them immediately; only hashes are retained. Enrollment secrets are encrypted, old TOTP steps cannot be replayed, and security verification shares the global login throttle (ten attempts per fifteen minutes). When the limit is reached, Settings shows a countdown and verification routes return HTTP 429 with `Retry-After`; attempts are not reset by refreshing or restarting the app. Setup buttons are locked while a request is in progress. Use **Start over** to replace a pending key, then update the saved One-Time Password field in 1Password before confirming.

Sign-in asks for the second factor after a correct password. Password changes, disabling two-factor, replacing recovery codes and exporting the backup key require the current password and a fresh authenticator or unused recovery code when enabled. Existing owners can generate recovery codes in Settings even before enabling two-factor. First-time owner setup also issues codes.

**Forgot your password?** on the sign-in page accepts the username, one unused recovery code and a new password. Recovery revokes all sessions, disables TOTP and invalidates the entire remaining recovery-code set. Sign in, generate a new set and re-enroll your authenticator as needed. Account recovery codes reset the account; the backup recovery key decrypts database files. Keep both safely and separately. No owner or authenticator is created automatically during deployment.
