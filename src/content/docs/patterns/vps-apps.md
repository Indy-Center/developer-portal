---
title: Deploying to the VPS servers
description: How an app gets onto one of the VPS servers behind its Traefik — the repository shape, routing labels, DNS and certificates, secrets, backups — and how to undo a deploy, answer an alert or retire an app.
sidebar:
  order: 6
---

The VPS servers run the apps that can't be Workers: long-running servers and self-hosted software shipped as containers. Each server runs its own Traefik, deployed from [`docker-infrastructure`](https://github.com/Indy-Center/docker-infrastructure), which terminates TLS for `*.flyindycenter.com` and routes to the apps on that server only. Each app lives in its own repository, runs on one server, and deploys itself there with GitHub Actions; DNS decides which server answers each hostname. This page is for someone adding or changing an app, and for whoever steps in when one breaks; [CI shape](/patterns/ci-shape/#deploy-to-the-vps) has the workflow side.

There's one server today, ALEXANDRIA (`alexandria.flyzid.org`). Every app deploys to it with the [`examples/app/`](https://github.com/Indy-Center/docker-infrastructure/tree/main/examples/app) workflows.

## How a deploy reaches the server

Merging to `main` is the deploy; nobody logs in to ship a change. The app's workflow connects as the `deploy` user, which is in the `docker` group, and puts the app in `/home/deploy/apps/<repo name>/`. Traefik only routes containers labelled `traefik.enable=true`, redirects HTTP to HTTPS, and serves the wildcard certificate to every router with `tls=true`; apps never request their own.

You need a login on the server only to look inside it: to read an app's logs, restore its data or change the server itself. Those steps say "as an admin" or "as `deploy`", which an admin becomes with `sudo -iu deploy`. If you don't have a login, ask someone who does. [Looking after a server](/operations/rebuild-the-vps/#looking-after-a-server) says how to get one.

> **Why everything is under `/home/deploy`.** It's the one place `deploy` owns, so a deploy never needs root. It started as a workaround for an earlier server's snap-packaged Docker, which couldn't read most paths outside `/home`; the layout stayed so apps could move without changes.

## Adding an app

Almost all of this happens in the app's own repository, by whoever is adding it. Three parts need someone else: an organization owner gives the repository access to the server's [deploy settings](#secrets), someone with Cloudflare access handles any DNS record done by hand, and an admin checks the first deploy on the server.

### The repository

Copy [`examples/app/`](https://github.com/Indy-Center/docker-infrastructure/tree/main/examples/app) into the new repository's root:

- `deploy/docker-compose.yml` — what lands in `~/apps/<repo name>/`. Anything else the app mounts, such as a config file, goes in `deploy/` too.
- `.github/workflows/ci.yml` — the project's own checks, then the compose file is validated and its images pulled.
- `.github/workflows/build-and-deploy.yml` — runs CI, rsyncs `deploy/` to the box, runs `docker compose up -d`, and fails if anything is restarting 15 seconds later. It reads the app's name from the repository, so it needs no edits.

The repository's name becomes the directory on the box and the Compose project name, which prefixes the app's volumes. Renaming the repository later starts the app with new, empty volumes; the old ones stay behind until someone moves the data.

### Apps that build their own image

The example runs someone else's published image. An app built from its own repository builds the image in CI, pushes it to GitHub's container registry (GHCR), and the box pulls it — the VPS never builds. From `indy-larry`'s `build-and-deploy.yml`, before the SSH setup:

```yaml
permissions:
  contents: read
  packages: write # push the image to ghcr.io

# ...in the build-and-deploy job:
env:
  APP: ${{ github.event.repository.name }}
  IMAGE: ghcr.io/indy-center/vnas-discord-bot # the repository's old name; the image kept it
steps:
  - uses: actions/checkout@v4
  - name: Build and push the image
    env:
      GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
    run: |
      echo "$GITHUB_TOKEN" | docker login ghcr.io -u "${{ github.actor }}" --password-stdin
      # The source label links the package to this repository, so it inherits the repo's access.
      docker build \
        --label org.opencontainers.image.source="https://github.com/${{ github.repository }}" \
        -t "$IMAGE:latest" -t "$IMAGE:${{ github.sha }}" .
      docker push --all-tags "$IMAGE"
```

`deploy/docker-compose.yml` then uses `image: ghcr.io/indy-center/<repo>:latest`.

**Make the package public after the first push.** GHCR creates every new package as private, even for a public repository, and the box pulls without logging in, so the first deploy fails with `unauthorized`. Open **github.com/orgs/Indy-Center/packages → the package → Package settings → Change visibility → Public**, then re-run the deploy. GitHub's API can't change visibility; it's a one-time click. Nothing secret goes in an image — runtime values come from the `ENV_*` secrets at deploy time — so a public image exposes only a build of code that's already public.

Considered, not chosen: keeping packages private and logging the box in. A long-lived token on the box belongs to one person's account and reads every package they can. Logging in per deploy with the workflow's own `GITHUB_TOKEN`, into a per-app Docker config directory, keeps nothing on the box, but the token expires with the run, so a manual `docker compose pull` on the box fails. That per-deploy login is the route for an app whose repository is private.

### Routing

The web-facing service joins `traefik-shared` and carries the router labels. Everything else — databases, caches — stays on the app's own network. An app with a database:

```yaml
services:
  app:
    image: ghcr.io/indy-center/myapp:latest
    restart: unless-stopped
    env_file:
      - path: .env
        required: false # written by the deploy from ENV_* secrets
    networks:
      - traefik-shared
      - internal
    labels:
      - traefik.enable=true
      # Router names are global across every app on the box; prefix them with the app's name.
      - traefik.http.routers.myapp.rule=Host(`myapp.flyindycenter.com`)
      - traefik.http.routers.myapp.entrypoints=websecure
      - traefik.http.routers.myapp.tls=true
      # Required when the image exposes more than one port.
      - traefik.http.services.myapp.loadbalancer.server.port=3000

  db:
    image: postgres:17-alpine
    env_file:
      - path: .env
        required: false
    volumes:
      - db-data:/var/lib/postgresql/data # named volume, never a folder under deploy/
    networks:
      - internal

networks:
  traefik-shared:
    external: true
  internal:

volumes:
  db-data:
```

Don't publish ports on the host; Traefik reaches the container over `traefik-shared`. Keep data in named volumes: the deploy rsyncs with `--delete`, so a bind mount under `deploy/` is wiped by the next deploy.

An app with no web surface — a bot that only makes outbound calls, like `indy-larry` — skips all of this: no labels, no `traefik-shared`, no published ports.

### Hostname, DNS and certificate

Every server's Traefik serves the same wildcard certificate, so any `<name>.flyindycenter.com` is covered on every server with no certificate request. DNS is what decides which server answers.

**Every app needs its own DNS record.** There's no `*.flyindycenter.com` wildcard record, so a hostname without a record of its own doesn't resolve. A workflow copied from the example makes that record for you. Its **DNS record** step, after `docker compose up -d`, runs `~/.local/bin/app-dns --app <app>` on the server. It reads every hostname in the app's Traefik `Host()` rules, and for each one, in Cloudflare:

| The hostname has                                 | The DNS record step                                                                |
| ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| No record of its own                             | Creates a DNS-only CNAME to the server's own name, such as `alexandria.flyzid.org` |
| A CNAME to this server already                   | Does nothing                                                                       |
| Any other record: a CNAME elsewhere, an A record | Warns, naming where it points, and leaves it alone; the step still passes          |

A CNAME to the server's own name rather than an A record to its IP, so an IP change is one record to fix, not one per app. DNS-only, because Traefik serves the certificate itself. The step runs on the server because it uses Traefik's Cloudflare token, which Cloudflare accepts only from the servers' IPs. A Cloudflare error fails only this step, since the app is already up. The details are in [docker-infrastructure's README](https://github.com/Indy-Center/docker-infrastructure#the-apps-dns-record).

The step never changes or deletes a record, so two cases are still done by hand in Cloudflare, **DNS → Records**:

- **Moving an app between servers.** Its record already points at the old server, so the step only warns. Switching it is one step of the move, done on purpose. Once the record points at the new server, the step does nothing.
- **An app whose first sign-up becomes its owner**, like Postiz. Leave the **DNS record** step out until its owner has signed up, through a hosts-file line pointing at the server, as soon as the first deploy finishes. With no record, ordinary visitors can't find it, but anyone who sends its hostname to the server's IP can, so don't leave a gap between the deploy and the sign-up. Then add the step, or make the record by hand.

The apps running today don't have the step; their records were made or switched by hand. Adding it to one is safe, since it leaves a record that already points at the server alone.

> **Why no wildcard record.** A hostname with no record fails to resolve, instead of quietly reaching whichever server a wildcard happens to point at.

A record left over from an old deployment, or proxied through Cloudflare, still decides where its hostname goes, and the DNS record step won't touch it. Check **DNS → Records** in Cloudflare before assuming a hostname is free.

### Serving under a path

An app can live under a path on a hostname instead of on its own subdomain. No app does today. Add a `PathPrefix` to the router rule; nothing in Traefik's own config changes:

```yaml
labels:
  - traefik.enable=true
  - traefik.http.routers.myapp.rule=Host(`<host>.flyindycenter.com`) && PathPrefix(`/myapp`)
  - traefik.http.routers.myapp.entrypoints=websecure
  - traefik.http.routers.myapp.tls=true
```

Only do this for apps that support a base URL, and have the app serve the path itself. Set that URL before the first install: some apps, Moodle among them, write absolute links into their database, and moving one later means rewriting them. Wiki.js 2 doesn't support a base path, so it keeps a subdomain.

> **Why Moodle has its own hostname.** The first plan was `training.flyindycenter.com/moodle`. That hostname belongs to a Worker, so it would have meant changing the training app's Worker, adding Cloudflare routes, and capping uploads at 100 MB, because requests would go through Cloudflare's proxy. A hostname of its own is one DNS record, like every other app's.

Considered, not chosen: Traefik's `StripPrefix` middleware, which hides the path from the app. Most apps still write absolute links and redirects to `/`, so pages break in ways that are hard to trace. Use it only for an app that provably emits relative URLs.

When a path-routed app shares a hostname with another app on the box, the longer rule wins: `Host && PathPrefix` beats a plain `Host`, so the two can coexist without priorities.

### Sharing a hostname with a Worker

If the hostname belongs to a Worker, requests never reach the VPS. How the Worker is attached decides whether a path can be carved out:

- **Custom Domain.** The Worker owns every path on the hostname and there's no origin behind it. A path can't be sent anywhere else; the Worker has to move to a route first.
- **Route** (`pattern: "<host>/*"`). Add a second, more specific route for the path, such as `<host>/myapp*`, with no Worker assigned, and a **proxied** DNS record for the hostname pointing at the VPS. Cloudflare sends that path to the origin and everything else to the Worker.

The no-Worker route and the DNS record live in the Cloudflare dashboard, not in either repository; note them in both apps' READMEs. Switching a Worker from a Custom Domain to a route removes the DNS record the Custom Domain created, so put the proxied record and the routes in place in the same change, or the Worker's site goes down in between.

Considered, not chosen: having the Worker pass the path through itself (`return fetch(request)`). It keeps the configuration in git, but every request to the VPS app then counts against the Worker's request and CPU limits.

### Secrets

Two kinds, kept apart:

- **Deploy credentials.** Four organization settings per server, named with its prefix: variables `<SERVER>_HOST` and `<SERVER>_DEPLOY_USER`, secrets `<SERVER>_DEPLOY_SSH_KEY` and `<SERVER>_KNOWN_HOSTS` (`ALEXANDRIA_HOST` and so on). The workflow names its server once, at the top, and reads the four by that prefix. Its **Set up SSH** step checks all four are there before anything reaches a server, and fails naming each one it can't see. All of them are limited to selected repositories, so an organization owner gives the new repository the four of its server before its first deploy: **Org Settings → Secrets and variables → Actions → (setting) → Repository access**.
- **Runtime values.** Database passwords, API tokens, and any setting the app reads from its environment. Each one is its own repository secret named `ENV_<NAME>`, or a repository variable with the same prefix when it isn't secret. Anyone who administers the app's repository sets them under **Settings → Secrets and variables → Actions**; nobody needs SSH access to the box.

The server, from the top of `build-and-deploy.yml`:

```yaml
env:
  # The server this app runs on, by the prefix of its four organization settings.
  SERVER: ALEXANDRIA
```

Moving the app to another server starts with this line, and the four settings of the new server.

The **Write .env** step in `build-and-deploy.yml` lists each setting by name, mapped from wherever it's stored:

```yaml
- name: Write .env
  env:
    # One line per setting in deploy/.env.example. secrets.* for real secrets, vars.* for the rest.
    ENV_DISCORD_TOKEN: ${{ secrets.ENV_DISCORD_TOKEN }}
    ENV_CHANNEL_ID: ${{ vars.ENV_CHANNEL_ID }}
```

On every deploy it strips the prefix from each setting that's set and writes `~/apps/<repo name>/.env` on the box. `ENV_DISCORD_TOKEN` becomes:

```sh
DISCORD_TOKEN='the value'   # single-quoted, so Compose reads $ and # literally
```

`deploy/.env.example` in the repository lists the names the app expects, without values. Adding a setting means three things: a line in `.env.example`, a repository secret or variable, and a line in the step. The compose file reads the result with `env_file: .env`.

- **Changing a value.** Update the one secret or variable and re-run the deploy. Compose sees the environment changed and recreates the container.
- **Unset settings.** A setting listed in the step but not set in GitHub arrives empty and is left out of `.env`, so the app's own default applies.
- **The file on the box.** The deploy owns it and rewrites it every time. An edit made on the box lasts until the next deploy.
- **Quotes and newlines.** A value can't contain a single quote or a newline. The step fails with the secret's name before anything reaches the box.
- **Where values are kept.** GitHub never shows a secret again after it's saved; keep the source copy in 1Password.
- **Secret or variable.** Only real secrets go in secrets. GitHub replaces every secret's value with `***` anywhere it appears in a log, so a secret like `false` or `5` masks those strings in every step's output and makes failures hard to read. Flags, numbers and log levels are `ENV_*` variables.

Considered, not chosen: a hand-made `.env` on the box that the deploy never touches. It keeps runtime secrets out of GitHub, but every change needs someone with SSH access, and a rebuilt box comes back without them. A repository with a server's deploy credentials can already run anything on that server as `deploy`, so keeping its runtime secrets out of GitHub protects little. One `ENV_FILE` secret holding the whole file was also considered; it means re-pasting every value to change one.

Considered, not chosen: collecting every `ENV_*` secret automatically with `toJSON(secrets)`, so a new setting needs no workflow change. That hands every secret the repository can see — the deploy key included — to a step that sends data to another host, and GitHub's malicious-workflow detection held the first app's deploy for exactly that. Listing settings by name costs one line per setting and means the step sees only what the app needs.

The secrets each server needs for itself arrive the same way, from `docker-infrastructure`'s own repository secrets, written by its deploy to every server on every run. Traefik's Cloudflare DNS token is the repository secret `CF_DNS_API_TOKEN`, one token for every server, written to `/home/deploy/traefik/.env` (mode 600) before Traefik starts; Traefik reads it at every renewal. The backup runner's R2 key, encryption key and webhooks go to `~/backup-runner/secrets/` the same way ([Backups](/operations/backups/#secrets)). The deploy owns those files, so don't edit them on a server, and a new or rebuilt server gets them from its first deploy with no step by hand.

To rotate Traefik's token: roll it in Cloudflare, update the 1Password item "Traefik — Cloudflare DNS token" and the secret, then run **Build and Deploy** in `docker-infrastructure` by hand. Anyone who can change that repository's workflows can read the token, but it can only edit DNS on `flyindycenter.com`, and Cloudflare accepts it only from the servers' IPs, so a copy is no use anywhere else.

### First deploy

Run **Actions → Build and Deploy → Run workflow**, or merge to `main`. Then check the app from outside, which anyone can do, and from the server, which takes an admin:

```sh
curl -sS -o /dev/null -w '%{http_code}\n' https://<name>.flyindycenter.com/
# on the app's server, as deploy (sudo -iu deploy)
cd ~/apps/<repo name> && docker compose ps && docker compose logs --tail 50
```

A `404` from Traefik means it didn't pick up the router. Check the labels and that the service is on `traefik-shared`; the dashboard, below, shows every router Traefik knows about and why any of them are broken.

### Backups

An app is backed up by shipping `deploy/backup.sh` and `deploy/restore.sh`, or an empty `deploy/no-backup` if it keeps nothing; an app with neither raises an alert every night. [Backups](/operations/backups/#what-an-app-ships) has the contract and the schedule, and [Recover one app](/operations/recover-one-app/) the way back.

## Undoing a bad deploy

Written from the workflows; it hasn't been run as a drill. Whoever merged the change can do most of it, without a login on the server.

1. **Revert the pull request** on GitHub and merge the revert. That runs CI and deploys the previous version, so allow as long as a normal deploy. A bad setting needs no revert: fix the secret or variable and re-run **Build and Deploy**.
2. **If it's doing damage meanwhile,** an admin stops it: as `deploy`, `cd ~/apps/<repo name> && docker compose stop`. The revert's deploy starts it again.
3. **If the bad version changed its database,** the revert brings back the old code but not the old data. The CMS runs new migrations on its first request after a deploy; Wiki.js and TeamSpeak upgrade their databases on start and can't go back. Once the revert has deployed, an admin restores the last backup from before the bad deploy, which loses everything changed since ([Recover one app](/operations/recover-one-app/)). Check whether the old version works with the new data first, since many migrations only add to it.

A red **Build and Deploy** isn't proof that the old version is still running. The last check comes 15 seconds after the new containers start, so a deploy that fails there has already replaced the old ones.

Before merging anything that migrates data, ask an admin to run `backups now <app>`, so the restore point is minutes old rather than hours.

## Retiring an app

Also written from the workflows and not yet run. Do it in this order, so nothing redeploys the app halfway.

1. **Stop deploys and the status check.** Disable **Build and Deploy** in the repository's Actions tab, or archive the repository. If the app is in the status page's watch list, take it out with a pull request to `status`, or stopping it raises an alert.
2. **Take a last backup.** An admin, as `deploy`: `backups now <app>`.
3. **Stop the app.** As `deploy`, in `~/apps/<app>`: `docker compose down`, with `--profile bot` too for TeamSpeak. Not `down -v`, which deletes its data. Then `mkdir -p ~/retired-apps && mv ~/apps/<app> ~/retired-apps/`, so the runner stops backing it up.
4. **Take out what points at it.** Someone with Cloudflare access deletes its DNS record. A pull request to `docker-infrastructure` removes its line from `schedule.conf`, if it has one. An organization owner takes the repository off the server's four deploy settings.
5. **Delete its data,** once nobody has missed it for a month: as `deploy`, list its volumes with `docker volume ls --filter label=com.docker.compose.project=<app>`, remove each with `docker volume rm`, then `rm -r ~/retired-apps/<app>`.

_Undo, before step 5:_ move the folder back, `docker compose up -d` there, and put back what steps 1 and 4 took out. After it, restore from a backup. Its backups aren't deleted with it; they expire on their own, the last monthly copy after 12 months, and until then they can be restored with the `restore.sh` in its repository. A copy nobody should need still holds people's data, and the bucket lock means it can't be deleted early.

## Alerts

Almost everything in the Discord channel tech-team-alerts needs a person to look. The runner on the server and the status page both post there. Here's what might show up, and what to do. Steps on the server are an admin's, as `deploy`.

- **`🔴 <name> is down`.** Open the site yourself first. If only that app is down, look at its last **Build and Deploy** run, then `docker compose ps` and `docker compose logs --tail 50` in `~/apps/<app>`. If a deploy broke it, [undo it](#undoing-a-bad-deploy). If every app on the server is down, the server or Traefik is: check whether `ssh` answers, then `docker logs --tail 50 traefik`, then the server in Hostinger's panel. Some of the names are Workers, which the server has nothing to do with.
- **`🟢 <name> is back up`.** Nothing to do. A site that's down is announced once, so no green message means it's still down.
- **`🟠 No backup finished on <server>`.** The runner didn't report in by 09:00 UTC. See whether the day's report reached tech-team-notifications, then read the end of `~/backup-runner/logs/runner.log`. `status page ping failed` there means the backups ran and only the message was lost; no run at all means cron or the server.
- **`Backup of <app> failed`.** The message carries the last lines of output. Try `backups now <app>`; the runner doesn't try again until the app's next scheduled backup. A one-off, such as `database is locked`, usually passes. If it fails again, whoever works on that app fixes its `backup.sh`. `upload failed` for several apps at once points at R2 or the runner's key instead.
- **`<app> has no backup.sh`.** Whoever added the app ships a recipe, or an empty `no-backup` file ([Backups](/operations/backups/#what-an-app-ships)). It repeats until they do.
- **`Media copy of <bucket> failed`.** The next night's copy picks up whatever this one missed, so one is worth a look and two in a row need fixing: check R2 and the runner's key. `Media copy skipped` means `media.conf` in `docker-infrastructure` is empty or missing, which a pull request fixes.
- **`Weekly restore check … failed`.** Treat the newest CMS backup as one that may not restore. Run `backups restore-check` again; if it still fails, it names the step, and whoever works on the CMS looks at what changed in it or its `backup.sh`.
- **`The schedule line … is not valid`.** Fix the app's line in `schedule.conf` with a pull request to `docker-infrastructure`. Until then it's backed up nightly.
- **`Reboot needed since …`.** Security updates have waited 14 days for a reboot. An admin reboots the server at a quiet time, away from the 07:00 UTC backups ([Looking after a server](/operations/rebuild-the-vps/#looking-after-a-server)).

> **Why the status page isn't on the server.** It's a Worker on Cloudflare. A monitor on the server would go silent at the moment it's needed.

## Operating the servers

- **Traefik changes.** A pull request to `docker-infrastructure`, by anyone. Merging deploys it to every server in its list. Changes under `traefik/dynamic/` apply without a restart; changes to `traefik.yml` or its compose file recreate the container, which interrupts every app for a couple of seconds.
- **Dashboard.** One per server, read-only, on that server's loopback address only. Open it through an SSH tunnel with an admin account; the `deploy` key can't forward ports. `ssh -L 8080:localhost:8080 <admin>@<server>`, then `http://localhost:8080/dashboard/`.
- **Logs.** As `deploy`: `docker logs -f traefik` for routing and certificates; `docker compose logs -f` in an app's directory for the app.
- **Docker updates.** Held, so one never lands unplanned. An admin upgrades by hand in a quiet period, as [`host/README.md`](https://github.com/Indy-Center/docker-infrastructure/blob/main/host/README.md) says.
- **Certificate renewal.** Automatic, on each server. Traefik renews 30 days before expiry using the Cloudflare token the deploy writes to `/home/deploy/traefik/.env`. The token is locked to the servers' IPs, so if a server ever changes IP, its renewals fail — loudly in Traefik's logs, with a month to fix it: someone with Cloudflare access adds the new IP to the token's allow-list in Cloudflare.
- **Adding a server.** Ordering it, its base setup, its four settings and its place in `docker-infrastructure`'s server list are [Rebuild the VPS](/operations/rebuild-the-vps/)'s job, rather than this page's.

## Things that bit us

Each of these happened during the setup.

- **Cloudflare SSL mode Flexible.** Flexible sends traffic to the origin over plain HTTP. Traefik redirects HTTP to HTTPS, so every request loops (`ERR_TOO_MANY_REDIRECTS`). The zone is on Full; move it to Full (strict) rather than back.
- **Proxied to DNS-only too early.** A proxied record hides the origin's certificate from browsers. Switching a hostname to DNS-only exposes whatever certificate the origin serves. Only do it once the VPS serves a valid one.
- **Cloudflare error 1014.** A proxied CNAME pointing into another Cloudflare account. It isn't an SSL problem and the SSL mode can't fix it; the record needs re-pointing or deleting.
- **Account-owned Cloudflare tokens.** `/user/tokens/verify` rejects them as invalid. Verify at `/accounts/<account id>/tokens/verify` instead; the token itself works.
- **Duplicate router names.** Two apps defining `routers.web` overwrite each other silently. Prefix every router and service name with the app's name.
- **Private GHCR package.** The first app deploy failed at `docker compose pull` with `unauthorized`: the image was pushed fine, but GHCR had made the new package private. Making it public fixed it; see [Apps that build their own image](#apps-that-build-their-own-image).
- **Short values as secrets.** The same first deploy's logs had `sleep ***` and hashes full of `***`, because a few settings like `false` were stored as secrets. They belong in variables.
- **"This workflow file may be malicious."** A later deploy was held for approval because the Write .env step passed `toJSON(secrets)` to a step that uses SSH. The step now lists settings by name. If a workflow is held anyway, check that secrets leave the runner only through `ssh vps` before clicking **Approve and run**.

## Out of scope

Workers — see [CI shape](/patterns/ci-shape/). The k3s cluster, which is being phased out and takes no new apps.
