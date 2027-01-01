# Install My Tesla

[简体中文部署说明](../README.zh-CN.md#连接自己的-teslamate) · [Local demo](../README.en.md#quick-start) · [Upgrades](upgrading.md)

This guide installs [ExcelsiorW/my-tesla-cn](https://github.com/ExcelsiorW/my-tesla-cn). Build from this checkout to get the bilingual dashboard, updated access controls and battery estimates. The upstream `ghcr.io/woosal1337/my-tesla:2.5.0` image predates these changes.

## Before you start

1. Stop any local demo with `Ctrl+C` to free port 3000. Run TeslaMate and identify its PostgreSQL service and Docker network. The examples assume a database service named `database` and a database named `teslamate`.
2. [Create a read-only role](teslamate-database.md) named `teslamate_ro`. [URL-encode reserved characters](teslamate-database.md#3-set-database_url) in its password when filling in the examples.
3. Choose an HTTPS origin, such as `https://tesla.example.com`. Keep port 3000 on loopback or a private network. Configure the [reverse proxy](authentication.md#behind-cloudflare-tailscale-or-another-proxy) to preserve the public host and replace forwarding headers.
4. Leave `DEMO_MODE` unset. The demo skips sign-in. Protect the persistent `/data` volume and run only one dashboard process against it. See [configuration and storage](configuration.md#proxy-and-storage-boundaries).

## Container image

For either Compose method, build on the Docker host that will run the dashboard. Start from a clean checkout. If you already have one, run only the last command at its root.

```sh
git clone https://github.com/ExcelsiorW/my-tesla-cn.git
cd my-tesla-cn
docker build --build-arg SOURCE_REVISION="$(git rev-parse HEAD)" -t my-tesla:zh-cn .
```

The image runs as uid 1001 on port 3000. The bundled Compose example uses this local tag with `pull_policy: never`. It will stop if the image is missing. The [image workflow](../.github/workflows/image.yml) also records the commit when it builds a release or a manual test image.

In **Settings → Source code**, **View source** opens the recorded commit. **Compare with upstream** shows changes since the [upstream base](https://github.com/woosal1337/my-tesla/commit/5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66). Omit the build argument for a modified working tree. Without a valid revision, the links show the branch and may differ from the running code. When serving remote users, make the exact corresponding source available to them. See [source links](decisions/0051-source-links.md).

## Method 1: Add it to the TeslaMate Compose file

This keeps the dashboard on the same network as the database. Set `TESLAMATE_RO_PASSWORD` in the private `.env` next to the TeslaMate Compose file. Add the following service under `services` and adjust the time zone and HTTPS address.

```yaml
dashboard:
  image: my-tesla:zh-cn
  pull_policy: never
  restart: unless-stopped
  depends_on:
    - database
  cap_drop: [ALL]
  security_opt: [no-new-privileges:true]
  environment:
    DATABASE_URL: postgresql://teslamate_ro:${TESLAMATE_RO_PASSWORD:?Set TESLAMATE_RO_PASSWORD}@database:5432/teslamate
    DISPLAY_TIME_ZONE: Europe/Berlin
    SITE_URL: https://tesla.example.com
  volumes:
    - dashboard-data:/data
  ports:
    - "127.0.0.1:3000:3000"
```

Add `dashboard-data:` under the existing top-level `volumes` key. Keep the other volumes. In the TeslaMate project directory, run these commands and continue to [first sign-in](#after-the-installation).

```sh
docker compose config --quiet
docker compose up -d --wait dashboard
```

## Method 2: A separate Compose project

Use the bundled [Compose file](../deploy/compose.yaml) to leave the TeslaMate project unchanged. Find its network, then prepare a private file in `deploy/`. Keep an existing `.env` when upgrading.

```sh
docker network ls --filter name=teslamate
cd deploy
test -e .env || cp .env.example .env
chmod 600 .env
```

Edit `deploy/.env`. Keep credentials out of both example files. Set `TESLAMATE_NETWORK` to the existing network, `TESLAMATE_RO_PASSWORD` to the URL-encoded password, `DISPLAY_TIME_ZONE` to your time zone and `SITE_URL` to your HTTPS origin. If the database service has another name, adjust `DATABASE_URL` in the Compose file. The repository root [environment example](../.env.example) is for running Node.js directly.

From `deploy/`, validate without printing credentials and start the service.

```sh
docker compose config --quiet
docker compose up -d --wait dashboard
```

## Method 3: Coolify

1. Configure a Git resource that can read this repository and build its [Dockerfile](../Dockerfile) from `main`. Use the exact Git commit as the `SOURCE_REVISION` build argument if available.
2. Connect it to the existing TeslaMate network. Set `DATABASE_URL` using the read-only role and the database hostname on that network.
3. Set `SITE_URL` to the HTTPS origin. Mount a private, writable volume at `/data`. Set the service port to 3000 and the health check path to `/api/health`.
4. Deploy one instance. Use its private log for [first sign-in](authentication.md#the-first-start).

## Method 4: From source

Use Node.js 24 and Bun 1.4.3. In the repository root, build the standalone server and copy both sets of static files.

```sh
bun install --frozen-lockfile
bun run build
cp -R public .next/standalone/
cp -R .next/static .next/standalone/.next/
```

For the optional operator commands, build the same entry points as the Dockerfile.

```sh
bun build src/cli/reset-password.ts --target=node --outfile=.next/standalone/reset-password.mjs
bun build src/cli/battery-health.ts --target=node --conditions=react-server --outfile=.next/standalone/battery-health.mjs
```

Use a process manager to supply [environment variables](configuration.md), including `DATABASE_URL`, `SITE_URL` and an absolute `PREFERENCES_FILE` in a private, writable directory outside the build. Use the commit that produced the build for `SOURCE_REVISION`. Start the server from the repository root.

```sh
PORT=3000 HOSTNAME=127.0.0.1 node .next/standalone/server.js
```

## After the installation

1. For Coolify, check `/api/health` in the platform health monitor. For Compose and local Node.js installs, run this on the host when the server is ready.

   ```sh
   curl -fsS http://127.0.0.1:3000/api/health
   ```

   Expect HTTP 200 and `{"status":"ok","database":"ok"}`. A 503 calls for the [troubleshooting guide](troubleshooting.md#the-health-route-answers-503).
2. Use the private server log to [create the administrator account](authentication.md#the-first-start). Run Compose commands in the directory containing the active Compose file. The setup URL contains a secret.
3. Choose **Settings → Language → Web language**. Check **Settings → Source code** against the revision you built. Each account can see every car. Review [privacy](privacy.md) before inviting anyone.
4. Optionally [connect MQTT](live-status.md) or [pair a phone](mobile.md#sign-in-to-a-real-server). Read the [upgrade checklist](upgrading.md#security-update) before replacing an older installation.
