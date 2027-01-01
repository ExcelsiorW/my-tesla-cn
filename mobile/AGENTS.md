# Working on the Expo app

Follow the [root instructions](../AGENTS.md) as well. Paths starting with `src/` here refer to `mobile/src/`. Run commands from the repository root unless a step says otherwise.

Read the [setup and folder map](../docs/mobile.md#code-layout), [mobile architecture](../docs/decisions/0020-mobile-app-and-push-alerts.md) and the relevant sections of the [UI reference](../docs/mobile-ui.md) before editing. The native app supports English and Simplified Chinese through its phone-local language choice. Web language preferences must leave its responses compatible.

## Data and account boundaries

- Read data only through the My Tesla API. Never connect to PostgreSQL or MQTT. The server formats values and charts. The device updates the charge countdown in `src/format.ts`.
- Import server types with `import type { … } from "@contract"`. Check untrusted JSON, cached values, links and notification payloads before use. Keep server URLs in query keys. See [queries, polling and offline storage](../docs/mobile-ui.md#data).
- Keep phone tokens in SecureStore, register keys in `src/connection/install.ts` and preserve existing key names. Use `useForgetPhone()` for sign-out and 401 cleanup. Check [pairing and reinstall behavior](../docs/mobile.md#sign-in-to-a-real-server).
- Use typed routes. Only open allowlisted alert destinations via `alertRoute()`. Read [push alerts](../docs/mobile-ui.md#push-alerts) before changing channels or routing.

## Add or change a screen

1. Start with the [server contract](../src/lib/app/contract.ts), shared calculations, a tested builder and the [API docs](../docs/api.md#app-api). Follow the app API steps in the root guide.
2. Add a tested response check in `src/api/responses.ts` and a hook in `src/api/queries.ts`. Reuse `QueryView`, `useRefresh()` and the existing [list patterns](../docs/mobile-ui.md#lists-charts-and-maps).
3. Keep Expo Router files in `src/app/` thin. Put screens used by multiple routes in `src/screens/`. Follow the five-tab [navigation rules](../docs/mobile-ui.md#navigation) and keep shared story logic in the root `shared/`. After adding a route, start Metro once in `mobile/` with `APP_VARIANT=development bun run start` to refresh route types.
4. Reuse the [components](../docs/mobile-ui.md#components), [design tokens](../docs/mobile-ui.md#style), [accessibility rules](../docs/mobile-ui.md#accessibility) and [motion settings](../docs/mobile-ui.md#motion). Keep screen-reader labels, large text, contrast and reduced motion working. Change shared components once instead of patching each screen.

Use strict TypeScript with `noUncheckedIndexedAccess`, the `@/` alias and adjacent `bun:test` files for pure logic. The React Compiler handles memoization. Avoid manual `useMemo`, `useCallback` and `memo`.

## Shared UI and packages

- Before shared UI, navigation, control, list, chart or native dependency changes, check Apple HIG, Material Design 3, WCAG 2.2, React Native, the installed Expo SDK and package docs. Record the decision, rationale and sources in [mobile research](../research/mobile-ui.md). Match the [web tokens](../research/ui-stack.md#tesla-tokens).
- In `mobile/`, install with `bun x expo install <package>` using the pinned Bun version. Check `node_modules/expo/bundledNativeModules.json` and run `bun x expo-doctor`. Rebuild the development client after native changes.
- Keep ESLint 9 with Expo SDK 58. Record a decision before adding a tab, NativeWind, Unistyles, a chart or map library, or `@expo/ui`.

## Verify

Run `bun test mobile`, `bun run --cwd mobile lint` and `bun run --cwd mobile typecheck` for focused feedback. The [root checks](../docs/quality.md#gates) cover these too. Follow [Expo build and export checks](../docs/mobile.md#checks) for bundle changes.

Exercise changed screens in a development build on a simulator or phone, in light and dark, with reduced motion and large text (XXXL and AX5). Report the platforms and checks actually run. Use your own Expo project and signing credentials for distribution. See [store builds](../docs/mobile.md#store-builds).
