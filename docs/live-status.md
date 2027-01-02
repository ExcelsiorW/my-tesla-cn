# Live status

TeslaMate can send the current state of each car to an MQTT broker. The web dashboard shows the Live card on Overview. In the mobile app, open **Overview → Status**. See [both screens](screenshots.md). The feed is optional. Without it, the Live card does not show, and the rest of the app works the same.

## What the Live card shows

| Tile | Values |
|---|---|
| Lock | Locked or unlocked, Sentry Mode, someone inside |
| Openings | All closed, or each open door, window, trunk, frunk, and the sunroof |
| Charging | Plugged in, charging state, power, the limit, the time left, a scheduled start |
| Climate | Climate on or off, preconditioning, Dog Mode, Camp Mode, cabin temperature |
| Software | Up to date, download progress, update ready, install progress |
| Driving | Gear, speed, and power, while the car is in D, R, or N |
| Navigation | Destination, time and distance to arrival, battery at arrival, traffic delay |

The card also shows a notice for a tire pressure warning, for Service Mode, and for a TeslaMate logger problem. While the feed is connected, the header status and the tire pressure card on the Overview use the live values. MQTT gives the tire pressure to 0.025 bar. The database keeps only 0.1 bar.

TeslaMate keeps most of these values only in MQTT. They are not in the database.

### Activity island

Each web page for a car shows a black pill at the top center, under the tab navigation, while the car drives, charges, or has a software update. It shows one activity at a time, in this order. A download or an install shows its progress as a ring. A tap on the pill opens the Overview. The pill follows the Live status setting. While the page is open and a refresh interval is set, the pill refreshes from `/api/cars/<id>/activity`, which reads the in-memory feed and the local preferences without a database query and returns only the fields of the pill, never coordinates or the full live view. [Decision 0045](decisions/0045-an-activity-island-for-live-activities.md) explains the design.

![The web activity island shows Charging and 2 h 30 min left under the tabs](images/screenshots/activity-island-dark.png)

<p>
  <img src="images/screenshots/phone-activity-island.png" alt="Charging time in the activity island under the car name in a mobile browser" width="390">
  <img src="images/screenshots/activity-island-update.png" alt="The activity island with &quot;Downloading update&quot;, 42%, and a progress ring around the icon" width="280">
</p>

### End of a charge

While the car charges, the app shows the time left until the charge limit, such as "2 h 10 min left", in three places:

1. On the Overview, in green next to the battery level. The caption under the bar names the limit.
2. In large green text on the page of the charge in progress. This page updates by itself while the charge runs.
3. In the Charging tile of the Live card.

The value comes from `time_to_full_charge`, the estimate that the car calculates. The Tesla app shows the same estimate. The server records the time at which each value arrives, so the end does not move when another value changes. The browser counts the time left down every 15 seconds. `summary.json` gives the end time as `live.charging.fullAt`.

## How it works

1. TeslaMate publishes each change to a topic such as `teslamate/cars/1/locked`. The broker keeps the last value of each topic.
2. The server subscribes with a read-only broker user. It caches only fields needed by the Live card, lock history and alerts. Coordinates, battery levels and other database-backed fields request a page refresh without putting another copy of the payload in the feed cache. The MQTT client never publishes.
3. When a value changes, the server sends a signal to the open pages through `/api/cars/<id>/live`, a server-sent event stream. The stream also sends a `status` event with `{"connected":true|false}` when the broker connection changes. The page then renders again on the server, at most one time in 2 seconds. Only the pages with changing live data schedule the server refresh: the Overview, a charge in progress, and today's timeline. The automatic refresh pauses when the tab is hidden, and when the MQTT feed is live it only polls as a fallback every two minutes or four refresh intervals, whichever is longer. When the stream or the MQTT connection drops, the configured interval applies again immediately.
4. A restart clears the in-memory feed. Only changes to the lock and Sentry Mode enter the [local history](privacy.md#what-stays-on-your-server). The server checks a subscriber’s session before each change and every 25 seconds. It closes revoked or stalled streams and releases the subscription.

The subscriber accepts decimal car IDs from 1 to 32767. After MQTT.js receives a message, the application skips unknown topics and messages larger than 16 KiB before decoding the value. The limit for `active_route` is 256 KiB. The cache keeps the destination and four summary fields, discarding nested coordinates. Configure broker access controls and payload limits as well. See [TeslaMate MQTT topics](https://docs.teslamate.org/docs/integrations/mqtt/) and [decision 0008](decisions/0008-mqtt-live-status.md).

The same feed drives the push alerts of the [mobile app](mobile.md#push-alerts). During a disconnect, the card can show the last values with the feed offline. Alerts stop. Reconnection starts a fresh observation period with values from that connection. The unlocked timer starts again only when the relevant state arrives. A broker can resend retained values.

## Set up the broker

These steps add Mosquitto to the Docker Compose file of TeslaMate. Use two broker users: `teslamate` can write, and `mytesla` can only read.

1. Make a folder `mosquitto` next to the Compose file.
2. Write `mosquitto/mosquitto.conf`:

   ```text
   listener 1883
   allow_anonymous false
   password_file /mosquitto/config/passwd
   acl_file /mosquitto/config/acl
   persistence true
   persistence_location /mosquitto/data/
   ```

3. Write `mosquitto/acl`:

   ```text
   user teslamate
   topic readwrite teslamate/#

   user mytesla
   topic read teslamate/#
   ```

4. Make the two users. Each command asks for a password.

   ```bash
   docker run --rm -it -v "$PWD/mosquitto:/mosquitto/config" eclipse-mosquitto:2.0.22 mosquitto_passwd -c /mosquitto/config/passwd teslamate
   docker run --rm -it -v "$PWD/mosquitto:/mosquitto/config" eclipse-mosquitto:2.0.22 mosquitto_passwd /mosquitto/config/passwd mytesla
   ```

5. Add the broker to the Compose file. Do not publish its port.

   ```yaml
   services:
     mosquitto:
       image: eclipse-mosquitto:2.0.22
       restart: always
       volumes:
         - ./mosquitto:/mosquitto/config
         - mosquitto-data:/mosquitto/data

   volumes:
     mosquitto-data:
   ```

6. Turn on MQTT in the TeslaMate service:

   ```yaml
   environment:
     DISABLE_MQTT: "false"
     MQTT_HOST: mosquitto
     MQTT_USERNAME: teslamate
     MQTT_PASSWORD: <the teslamate password>
   ```

7. Start the stack with `docker compose up -d`. The TeslaMate log shows "MQTT connection has been established".

## Connect My Tesla

Set these variables on the My Tesla service:

```yaml
environment:
  MQTT_URL: mqtt://mosquitto:1883
  MQTT_USERNAME: mytesla
  MQTT_PASSWORD: <the mytesla password>
```

If you set `MQTT_NAMESPACE` in TeslaMate, set the same value in My Tesla. Restart My Tesla. The Live card shows "Feed connected" in its header.

## Security

- Keep the broker on the internal Docker network. The messages hold the car position, the lock state, and the navigation destination.
- Give My Tesla only the read-only user. The broker then drops any message that the user tries to send.
- The stream route sends only a change signal with a time and a status event with a connection boolean. It sends no car values. The values reach the browser only in the rendered page, behind your authenticating proxy.

## Troubleshooting

| What you see | Cause and fix |
|---|---|
| No Live card | `MQTT_URL` is empty, or Settings, Overview, Live status is off. |
| "Feed offline" in the card header | My Tesla cannot reach or log in to the broker. The server log shows a line that starts with `MQTT:`. Check the host, the user, and the password. |
| "No live values yet" | The broker has no values for this car. TeslaMate sends them when the car is online. Check that TeslaMate has `DISABLE_MQTT=false`. |
| The page does not update by itself | A proxy holds back the event stream. Turn off response buffering for `/api/cars/*/live`. |
