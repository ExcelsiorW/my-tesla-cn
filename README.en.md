<h1 align="center">My Tesla</h1>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

<p align="center">A self-hosted dashboard for <a href="https://github.com/teslamate-org/teslamate">TeslaMate</a>, the open-source Tesla data logger — trips, charging costs and battery health, in English and Simplified Chinese.</p>

<p align="center">
  <a href="#quick-start">Demo</a> ·
  <a href="docs/installation.md">Install</a> ·
  <a href="docs/screenshots.md#bilingual-dashboard">Gallery</a> ·
  <a href="#documentation">Docs</a>
</p>

<p align="center">
  <a href="docs/screenshots.md#bilingual-dashboard"><picture>
    <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/images/screenshots/mobile-en-dark.png">
    <source media="(max-width: 600px)" srcset="docs/images/screenshots/mobile-en-light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/overview-en-dark.png">
    <img src="docs/images/screenshots/overview-en-light.png" width="100%" alt="Overview of a grey Model 3 showing the battery level, estimated range and charging progress">
  </picture></a>
</p>

<p align="center"><sub>Overview · Sample vehicle name and simulated data</sub></p>

## What you can explore

- **Detailed insights** — Inspect the charges behind a battery estimate, compare similar records across software updates and [analyze your commute](docs/decisions/0057-commute-analysis.md). [Custom alerts](docs/mobile.md#push-alerts) start disabled.
- **Driving reports** — Open Overview or Stats to [compare days, weeks and months](docs/decisions/0053-calendar-briefings.md). Select a day to see its figures. Save an image on the web or share a summary from the phone.
- **Personalized range and parked drain** — Estimate remaining distance from the last 90 days of driving. Compare parked losses with earlier stops and see sleep and offline time separately.
- **Drives** — Review each day’s routes and stops, or pick a date range for a report. Export a drive as a GPX track or download drives and charges as CSV files.
- **Maps** — View the car’s location, frequently visited places and routes. In Simplified Chinese, both light and dark maps prefer Chinese place and street names.
- **Charging** — Check how much energy each session added and what it cost. Compare AC and DC costs or see how power changed during a fast charge.
- **Battery** — After three qualifying charges (each adding at least 100 km of rated range), the dashboard shows a [battery health estimate](docs/decisions/0050-battery-health.md). If you haven’t set the usable capacity when new, the estimate compares the battery with your earliest records.
- **Live status** — Optionally connect the [MQTT feed](docs/live-status.md) to watch lock, openings, charging, climate, software and driving state on Overview as it happens.
- **Mobile apps** — Native [iOS and Android apps](docs/mobile.md) pair with a QR code and send push alerts, with the same drives, charging and battery data. Choose English or Simplified Chinese on each phone.

The dashboard follows your browser language by default. Choose Simplified Chinese, English or browser default under **Settings → Language → Web language**. In Simplified Chinese, the dashboard uses local paint names and short model names on phones.

## Quick start

You’ll need Git and Docker. The demo has two cars and 60 days of simulated data — no Tesla account, database or MQTT required. It skips sign-in, so keep real databases, credentials and production volumes separate.

```sh
git clone https://github.com/ExcelsiorW/my-tesla-cn.git
cd my-tesla-cn
docker build --build-arg SOURCE_REVISION="$(git rev-parse HEAD)" -t my-tesla:zh-cn .
docker run --rm -p 127.0.0.1:3000:3000 -e DEMO_MODE=1 my-tesla:zh-cn
```

[Open Overview](http://127.0.0.1:3000/cars/2) and select the car name to switch cars. Press `Ctrl+C` to stop the demo. You can also [run it with Bun](docs/demo-site.md#run-it-locally).

The default image includes the demo PGlite database and supports `DEMO_MODE=1`. For a production image that only connects to TeslaMate, add `--build-arg INCLUDE_DEMO_DB=0`; it omits the demo database. If such an image is started with `DEMO_MODE=1`, it keeps running, logs the reason, and answers `/api/health` with 503 instead of falling back to `DATABASE_URL`.

## Connect your TeslaMate instance

Already running My Tesla? [Back up your data and revoke legacy calendar links](docs/upgrading.md#security-update) before upgrading.

1. Create a [dedicated read-only role](docs/teslamate-database.md) for the [TeslaMate](https://github.com/teslamate-org/teslamate) PostgreSQL database. The browser and mobile apps read data through the dashboard server.
2. Follow the [installation guide](docs/installation.md) to configure Docker networking, HTTPS and a persistent `/data` volume. Remove `DEMO_MODE`.
3. Use the private link in the server log to [create the administrator account](docs/authentication.md#the-first-start). Before inviting others, remember that **every account can see every car**.

## Documentation

- **Setup and maintenance** — [Installation](docs/installation.md) · [Configuration](docs/configuration.md) · [Live status](docs/live-status.md) · [Mobile app](docs/mobile.md) · [Troubleshooting](docs/troubleshooting.md)
- **Accounts and privacy** — [Sign-in and accounts](docs/authentication.md) · [Data privacy](docs/privacy.md) · [Report a security issue](SECURITY.md) · [Pre-publication checklist in Chinese](docs/publishing.zh-CN.md)
- **Development and integrations** — [API and exports](docs/api.md) · [Python example](docs/examples/mobile-dash/README.md) · [Architecture](docs/architecture.md) · [Development](docs/development.md) · [Quality checks](docs/quality.md) · [Contributing](CONTRIBUTING.md)

## Origin and license

[This fork](https://github.com/ExcelsiorW/my-tesla-cn) builds on [woosal1337/my-tesla at `5fcdbcd`](https://github.com/woosal1337/my-tesla/commit/5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66). It adds Simplified Chinese to the dashboard and updates battery health estimates and access controls. Build from this repository to include these changes. Upstream images omit them.

Check the build revision under **Settings → Source code**, read the [changelog](CHANGELOG.md#unreleased) or [compare this branch with upstream](https://github.com/ExcelsiorW/my-tesla-cn/compare/5fcdbcd94606ed3c50602cd48bb664ac8aa2bd66...main).

Thanks to the original My Tesla authors and contributors. This project is distributed under the [GNU AGPL v3 or later](LICENSE), without warranty. Tesla and related marks belong to Tesla, Inc., which is unaffiliated with this project.

> This project is an unofficial community tool and is not affiliated with, endorsed by, or supported by the official TeslaMate project.

[Third-party notices](THIRD_PARTY_NOTICES.md) · [TeslaMate NOTICE](NOTICE.TeslaMate.txt) · [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [CARTO](https://carto.com/attributions)
