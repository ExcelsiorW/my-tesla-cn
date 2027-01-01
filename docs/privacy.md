# Privacy

The dashboard shows a location history. This page lists every place that data goes.

## What stays on your server

- The server reads the database and renders the pages. The browser gets HTML and chart data for the pages that you open.
- The saved Settings stay in `PREFERENCES_FILE` on your server.
- The accounts stay in `auth.sqlite` next to it: name, email, and an Argon2id hash of the password. For each session, phone, and script token it keeps a hash of the token, the phone name and system, the network address of the sign-in, and the time of the last use. Signed-out sessions are deleted.
- With [Live status](live-status.md), the server keeps the latest displayed MQTT fields in memory, excluding the raw coordinate topics and route geometry, and never publishes to the broker. It saves one history in `history.sqlite`, next to the Settings file: each change of the lock state and of Sentry Mode, with its time, for 366 days. Delete the file to clear it.
- Commute selections in `commutes.json` include drive IDs, day choices, reserve and optional route labels. `custom-alerts.json` holds per-account, per-car rules, recipient session IDs and alert history. Treat event times and vehicle readings as private. Neither file stores coordinates or tracks.
- With push alerts, the server keeps the push token and the chosen events of each phone in `push-devices.json`, next to the Settings file. Revoking a session stops future sends when the server checks that session. An alert already handed to Expo can still arrive.
- The demo and the main app send no visitor events. The container sets `NEXT_TELEMETRY_DISABLED=1` to stop Next.js from sending build data.

Treat the data directory and its backups as private. The initial setup URL in the startup log can create the first administrator. Keep it out of shared logs. Routine account events use opaque account IDs. Access logs at a reverse proxy can still contain private URL parameters.

## What the server sends to outside services

| Service | When | What the service can see | How to stop it |
|---|---|---|---|
| GitHub API | The dynamic demo landing page requests the public star count, cached for reuse | The server IP address and repository name | Leave demo mode off |
| Expo push service (`exp.host`), then Apple Push Notification service or Firebase Cloud Messaging | Only after a phone turns on an alert in the [mobile app](mobile.md), and only with the MQTT feed | The push token of the phone, the alert title, and a sentence with the car name and a value, such as "Rika reached 80%." or a software version. Custom notifications can include vehicle and drive IDs, the relevant day, readings and event times. They omit route names, coordinates and grid identifiers. | Turn off the alerts in the app, or press Disconnect |

## What the browser and mobile app request from outside services

| Service | Request | What the service can see | How to stop it |
|---|---|---|---|
| GitHub | Opening a source, comparison or license link in Settings | Your IP address and the destination URL, including the commit or branch. The links omit the referrer. | Leave the links unopened. Loading Settings does not contact GitHub. |
| CARTO basemaps | Map tiles for the map views of the web and the mobile app, with the `CARTO_BASEMAPS_KEY` when it is set | Your IP address, the map area around the car, its routes, and your places, and the key, which ties the requests to the CARTO account of the key | Settings, Location, Maps: Hide |
| Tesla image server (`static-assets.tesla.com`) | Pictures of your car on Overview and in the December recap | Your IP address and the model, color, wheels, and trim of the car | Settings, Overview: turn off Car image |
| Apple Maps | Only when you press "Open in Maps" | The car position | Do not press the button |

The map library itself loads from your server, not from a CDN.

## Before you share your screen

1. Open Settings.
2. Set Maps to Hide.
3. Set Address detail to City, or Place names to Geofence first with geofences for your private places.

City mode falls back to “Unknown place” when the city is missing. Street mode can fall back to the city. Neither mode substitutes a named destination from navigation. **Geofence first** still shows your own geofence names. Review names such as “Home” and switch to address-first display if necessary.

Hiding maps removes map panels and coordinates from the app’s map fields. It does not restrict what a signed-in account can request. GPX files contain the full route. A script with the account token can explicitly request the position and navigation destination with `summary.json?location=1`. CSV files and calendar entries may include place names. Protect exported files and subscription URLs accordingly.
