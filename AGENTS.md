# Working on My Tesla

This checkout is [ExcelsiorW/my-tesla-cn](https://github.com/ExcelsiorW/my-tesla-cn). Its default branch is `main`. [woosal1337/my-tesla](https://github.com/woosal1337/my-tesla) is upstream. Check `git status --short --branch` and `git remote -v` before working. Preserve existing changes. Keep both `CLAUDE.md` files as imports of their local `AGENTS.md`.

Start with the [Chinese README](README.md) or [English README](README.en.md), [architecture](docs/architecture.md) and [quality checks](docs/quality.md). Read [mobile/AGENTS.md](mobile/AGENTS.md) before working in `mobile/`. Paths and commands here start at the repository root.

## Protect the car data

- Only server modules in `src/lib/` may connect to TeslaMate. Keep database access behind `server-only`. Use a dedicated read-only role, reject `teslamate` and `postgres`, and retain the read-only session settings and statement timeout. Keep SQL parameterized and check it against the matching TeslaMate Grafana queries.
- Subscribe to MQTT with a read-only user. Never publish. Keep live values in memory. Send only change signals over SSE and recheck the session on notifications and heartbeats.
- Private pages require a browser session. Preserve the separate scopes for device tokens, pairing, calendar links and public routes. Before editing auth or `src/proxy.ts`, read [0023](docs/decisions/0023-native-accounts.md) and [0049](docs/decisions/0049-session-and-location-boundaries.md). Respect address detail and map visibility in both queries and responses.
- Use synthetic data for previews, tests and screenshots. Never put credentials, setup links, locations, database dumps or personal paths in Git, logs or reports. Keep demo mode separate from real data.

## Choose the relevant change

| Area | Work to keep together |
|---|---|
| Web language | Follow [0048](docs/decisions/0048-web-language.md). Use `getT()` and `getWebFormatter()` on the server, `useT()` on the client. Add English keys to [zh-CN.json](src/lib/zh-CN.json) with matching numbered placeholders. Keep names, addresses, identifiers and native API formats intact. Run `bun test src/lib/language.test.ts` and check both languages. |
| Battery estimates | The web, app summaries and local CLI share `capacityHistoryQuery()` and `batteryCapacity()`. Read [0050](docs/decisions/0050-battery-health.md). For the Python example run `python3 -B -m unittest discover -s docs/examples/mobile-dash`. |
| App API | Define types in the import-free [contract](src/lib/app/contract.ts). Build responses with tested pure functions and the existing formatter. Share calculations with the web and compare displayed values. Include `spokenLabel()` for list rows and day sections. Car routes call `appContext()`, queries, the builder and `appJson()`. Update [API docs](docs/api.md) and mobile response checks together. |
| UI or dependencies | Read [0002](docs/decisions/0002-ui-stack-and-motion.md), [UI research](research/ui-stack.md) and, for dependency or framework changes, [stack research](research/stack.md). Before changing shared components, navigation, controls, lists, charts or dependencies, check current platform guidance, WCAG 2.2 and versioned framework docs. Record the decision, reason and sources in the relevant web or [mobile research](research/mobile-ui.md). |
| Docs and releases | Keep both READMEs, [Chinese guide](README.zh-CN.md), installation instructions and Compose example consistent. Identify upstream assets and record dated local changes in [CHANGELOG.md](CHANGELOG.md). Check relative links, anchors, images and documented commands. |

Keep pure logic independent of I/O with adjacent `.test.ts` files. Use types, names, small functions and docs to explain code. No prose comments in authored source, tests or configuration. Keep only the narrow [documented exceptions](docs/quality.md#source-comment-policy). Record lasting design decisions in [docs/decisions/](docs/decisions/).

## Verify and deliver

Use Node.js 24 and Bun 1.4.3. A fresh checkout needs both lockfiles installed. The hook installer needs `uvx`.

```sh
bun install --frozen-lockfile
bun install --cwd mobile --frozen-lockfile
python3 tools/quality.py hooks-install
```

Run `python3 tools/quality.py check` before finishing. [PROJECT.json](PROJECT.json) defines the ordered checks for hooks and CI. CI also runs `bun run build`. Run the relevant [layout](docs/quality.md#layout-check), integration and [device checks](docs/mobile.md#checks). Report any failed or unrun checks explicitly.

Only commit, push, publish or deploy when the current request authorizes that action. Report local results, CI, commits, pushes and deployments separately.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
