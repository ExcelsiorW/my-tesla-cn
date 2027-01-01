# Development

## Tools

| Tool | Version | Source of the version |
|---|---|---|
| Bun | 1.4.3 | `packageManager` in `package.json` |
| Node.js | 24 | CI and the container image |
| Python | 3.11 or newer | Runs `tools/quality.py` and the Python comment check |
| uv / uvx | With `uvx` on the path | The hook installer runs pre-commit 4.6.2 through `uvx` |
| Docker | Compose v2 | Only for the demo database and the image |

[The stack research](../research/stack.md) records the versions of every package and their sources.

## First setup

```bash
git clone https://github.com/ExcelsiorW/my-tesla-cn.git
cd my-tesla-cn
bun install --frozen-lockfile
bun install --cwd mobile --frozen-lockfile
python3 tools/quality.py hooks-install
DEMO_MODE=1 DISPLAY_TIME_ZONE=America/Phoenix bun run dev --hostname 127.0.0.1
```

Open the [demo dashboard](http://127.0.0.1:3000/cars/2). No database or account is needed. Keep real credentials out of demo mode.

For a database-backed development server, stop the demo, unset `DEMO_MODE`, copy [the root example](../.env.example) to a private `.env.local` and set `DATABASE_URL`. Choose one of the following.

- The [separate PostgreSQL demo database](demo-data.md) for integration work.
- Your own TeslaMate database through the read-only SSH tunnel below.

## Daily commands

| Command | Effect |
|---|---|
| `bun run dev --hostname 127.0.0.1` | Starts `next dev` on loopback port 3000 |
| `python3 tools/quality.py check` | Runs all gates: format, source comments, lint, types, unused code, tests |
| `bun test` | Runs the tests only |
| `bun run build` | Builds the standalone server |
| `bun run format` | Formats source and configuration with Prettier. Markdown is excluded. |
| `bun run seed:demo` | Fills the demo database. Read [Demo data](demo-data.md). |

The gates also check the mobile app. See the [mobile build commands](mobile.md#run-on-a-simulator-or-a-phone).

## Use your own TeslaMate database

First [create the read-only role](teslamate-database.md). Find the database container IP on the Docker host. Replace the host and container names with yours.

```bash
ssh your-teslamate-host \
  "docker inspect --format '{{range .NetworkSettings.Networks}}{{println .IPAddress}}{{end}}' teslamate-database-1"
```

Use the IP on the TeslaMate network in place of `172.18.0.2`. Keep the tunnel open while you work. Press `Ctrl+C` to stop it.

```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:55432:172.18.0.2:5432 your-teslamate-host
```

In `.env.local`, set the following value with your [URL-encoded password](teslamate-database.md#3-set-database_url).

```dotenv
DATABASE_URL=postgresql://teslamate_ro:YOUR_ENCODED_PASSWORD@127.0.0.1:55432/teslamate
```

## Run on another device in your network

For phone testing on a trusted private network, bind the demo to all interfaces and list the development host name.

```bash
DEMO_MODE=1 ALLOWED_DEV_ORIGINS=my-laptop.local bun run dev --hostname 0.0.0.0
```

Keep the dev server on a private network. It shows the stack traces and the source of every page.

## Two servers on one folder

Each `next dev` process needs its own build folder. Set `NEXT_DIST_DIR`, for example `NEXT_DIST_DIR=.next-demo` for a second server on the demo database. `.gitignore` lists `.next-demo` and `.next-build`.

Build only into an ignored folder while a dev server runs, for example `NEXT_DIST_DIR=.next-build bun run build`. Tailwind CSS scans every file that Git does not ignore. A build folder outside `.gitignore` puts broken class names into the dev CSS, and every page then answers 500. To repair, stop the server, delete its `dev` cache folder, and start it again. The build also adds the folder to `tsconfig.json`, so restore that file after the build.

## Build and run the image

Use the [Docker quick start](../README.en.md#quick-start) for synthetic data or the [installation guide](installation.md#container-image) for TeslaMate. Only record a build commit when it matches the code being built. In a modified working tree, omit `SOURCE_REVISION`.

## Change web text

Use `getT()` and `getWebFormatter()` from [web-locale.ts](../src/lib/web-locale.ts) for server rendering. Use `useT()` from the [language provider](../src/components/language-provider.tsx) for interactive controls. The English text is the key in [zh-CN.json](../src/lib/zh-CN.json). Preserve every numbered placeholder. Leave user data and API identifiers untouched.

Run `bun test src/lib/language.test.ts`. In Settings, check English, 简体中文 and the browser preference in a narrow window. The native app keeps its existing formatter. See [decision 0048](decisions/0048-web-language.md).

## Project rules

Read [CONTRIBUTING.md](../CONTRIBUTING.md) and [AGENTS.md](../AGENTS.md) before the first change. In short:

1. Keep all database access in `src/lib/`, behind the `server-only` import.
2. Put pure logic in small modules with tests next to them.
3. Write no prose comments in source files. [Quality gates](quality.md) explain the rule and its exceptions.
4. Read the matching guide in `node_modules/next/dist/docs/` before you use a Next.js API. This project uses Next.js 16 with Cache Components.
