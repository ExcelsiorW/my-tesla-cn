# Security policy

## Report a vulnerability

请勿在公开 Issue 或 PR 中披露漏洞、位置、车辆识别码、登录凭据或带令牌的链接。请在本仓库的 **Security → Report a vulnerability** 私下报告。如果看不到入口，请先联系维护者约定私密渠道，可通过[联系请求](https://github.com/ExcelsiorW/my-tesla-cn/issues/new?template=private_contact.yml)约定渠道。该请求及你的用户名公开可见，请勿添加细节。

Use **Security → Report a vulnerability** in [this repository](https://github.com/ExcelsiorW/my-tesla-cn/security) when available. If the button is missing, [request a private channel](https://github.com/ExcelsiorW/my-tesla-cn/issues/new?template=private_contact.yml) without disclosing details. The request and your username are visible to others. Keep vulnerability reports out of public issues and pull requests.

Include the affected commit, impact and steps using synthetic records. Omit personal data, secrets and URLs containing tokens. If the same issue affects [upstream](https://github.com/woosal1337/my-tesla/security), coordinate private disclosure with its maintainers.

## Supported versions

Include the Git revision of this build. The package version alone does not distinguish it from upstream 2.5.0. See the [changes and upgrade steps](CHANGELOG.md#unreleased).

## Security model

- Private pages require a browser session. Private APIs accept a session cookie or the appropriate device credential. Setup, sign-in, invite, reset and pairing entry points verify the applicable proof. The health endpoint and public assets are available without an account. Demo mode uses synthetic data. See [Accounts and sign-in](docs/authentication.md) and [decision 0023](docs/decisions/0023-native-accounts.md).
- Passwords use Argon2id. A session token contains a random ID and a random secret. The server stores the ID and a hash of the secret in `auth.sqlite`. A new calendar link binds the hash to one car and one event selection. [Replace older links](docs/upgrading.md#security-update) to obtain that protection.
- Sign-in applies per-account backoff. Network limits for sign-in, setup and pairing depend on a correctly configured `TRUSTED_IP_HEADER`. Set limits at the reverse proxy as well. A phone requires web approval before it can read data.
- Behind Cloudflare Access, `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` add a check of the signed Access token before the app's own sign-in.
- The app connects to the database with a read-only role. It refuses the TeslaMate superuser. Every session is read-only and has a statement timeout.
- A signed-in user can access all cars, use the API and request exports. Hiding maps or shortening addresses is a display preference. See [Privacy](docs/privacy.md).
- The container runs as an unprivileged user. The example Compose deployment also drops Linux capabilities and disables privilege escalation.

These reports are in scope:

- a way to write to the TeslaMate database through the app,
- a way to read data from the app without passing the proxy, when the deployment follows the docs,
- cross-site scripting or request forgery in the app,
- a leak of secrets or database values into logs, HTML, or client bundles.
