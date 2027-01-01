# Upgrading

## Upgrade the dashboard

1. Review the [changes in this repository](../CHANGELOG.md#unreleased) and the [security update](#security-update). Back up the private data volume before replacing a running service. Keep the same Compose project name and volume.
2. Update a clean checkout of `ExcelsiorW/my-tesla-cn` on the Docker host. For the default `main` branch, run these commands from the repository root.

   ```sh
   git pull --ff-only
   docker build --build-arg SOURCE_REVISION="$(git rev-parse HEAD)" -t my-tesla:zh-cn .
   ```

3. In the directory containing the active Compose file, check that the dashboard uses `image: my-tesla:zh-cn` and `pull_policy: never`. Keep your private `.env`. Apply any new variables from the [example](../deploy/.env.example) manually.

   ```sh
   docker compose config --quiet
   docker compose up -d --wait dashboard
   curl -fsS http://127.0.0.1:3000/api/health
   ```

4. Confirm the revision in **Settings → Source code** and check the account, language, map and calendar settings. A build without a recorded revision shows the branch instead. Pulling the upstream image would replace the changes in this repository.

## Security update

These changes apply to a build from this checkout. Pulling a previously published image will not install local source changes. This revision preserves the account database format. Follow these steps when upgrading from a version with account-wide calendar links.

1. Use a dedicated read-only TeslaMate role. Move [reserved parameters](teslamate-database.md#3-set-database_url) out of the `DATABASE_URL` query. Configure the public HTTPS origin in `SITE_URL`.
2. **Before upgrading**, revoke each legacy calendar link under **Account**. Legacy links keep their original account-wide scope until revoked or expired. Calendar refreshes renew their lifetime. A server rolled back to the previous code cannot validate the new links. Data already copied by a calendar provider can outlive a subscription.
3. Keep one dashboard process per data directory. Back up the private data volume before an upgrade, including the account database and its SQLite journal files. Protect the backups as credentials.
4. **After upgrading**, verify the new version. For each car, choose the event types under **Settings → Calendar**, create a new link and subscribe to it.

## Upgrade to 2.5

Update the server to get the December recap on the web. For the recap on a phone, also build the mobile app from the same release. An older app can still use the server. The recap needs no new settings or database changes.

From December 1 through 31, select **Play my {year} recap** on Overview. The dates follow the time zone in Settings. The Year page stays available all year.

## Upgrade to 2.0

Version 2.0 signs people in itself. Read [Accounts and sign-in](authentication.md) first.

1. Rebuild and start the dashboard as above. Add `TRUSTED_IP_HEADER` when a proxy sits in front, for example `cf-connecting-ip` behind Cloudflare, so that the sign-in limits count each network.
2. Use the [private setup link](authentication.md#the-first-start) to create the admin account. Use the email that your proxy sent before, so that your Settings stay yours. Settings saved under `owner` stay the fallback for every account.
3. Remove the authenticating proxy, or keep it as a second layer. `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` still work; `IDENTITY_HEADER`, `MOBILE_ACCESS_CLIENT_ID`, and `MOBILE_ACCESS_CLIENT_SECRET` are gone.
4. Make a token under **Account** for each script that used a service token, and pair each phone again from the QR code in Settings.

## Upgrade TeslaMate

The dashboard reads the TeslaMate tables directly. A TeslaMate migration can rename or change a column. The dashboard then shows an error on the pages that read that column.

1. Read the TeslaMate release notes for database changes.
2. Upgrade TeslaMate.
3. Open each tab of the dashboard once: Overview, Drives, a drive, Charging, a charge, Timeline, Battery, Stats, Places, and Settings.
4. If a page fails, include the TeslaMate version, dashboard revision and only the relevant [redacted log lines](../CONTRIBUTING.md#report-a-bug) in an issue.

The read-only role keeps its access to new tables, because of the `ALTER DEFAULT PRIVILEGES` statement in [Connect to the TeslaMate database](teslamate-database.md).

## Tested versions

The table lists tests against a TeslaMate database. The [2.5.0 screenshots](screenshots.md) use the built-in demo data.

| Dashboard | TeslaMate |
|---|---|
| 2.4.0 | 4.4.0 |
| 2.3.0 | 4.3.0 |
| 2.2.2 | 4.3.0 |
| 2.2.1 | 4.3.0 |
| 2.2.0 | 4.3.0 |
| 2.1.0 | 4.3.0 |
| 2.0.2 | 4.3.0 |
| 2.0.1 | 4.3.0 |
| 2.0.0 | 4.3.0 |
| 1.9.0 | 4.3.0 |
| 1.8.0 | 4.3.0 |
| 1.7.0 | 4.3.0 |
| 1.6.1 | 4.3.0 |
| 1.6.0 | 4.3.0 |
| 1.5.3 | 4.3.0 |
| 1.5.2 | 4.3.0 |
| 1.5.1 | 4.3.0 |
| 1.5.0 | 4.3.0 |
| 1.4.0 | 4.3.0 |
| 1.3.0 | 4.3.0 |
| 1.2.0 | 4.3.0 |
| 1.1.0 | 4.3.0 |
| 1.0.0 | 4.3.0 |
