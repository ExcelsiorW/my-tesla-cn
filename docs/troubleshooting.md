# Troubleshooting

Start with the health route and the server log:

```bash
curl -s http://127.0.0.1:3000/api/health
docker compose logs --tail 100 dashboard
```

## The health route answers 503

The public `detail` field gives a generic message. Check the private server log for a `Health check:` entry. The server records a configuration hint, timeout or error code without the driver’s full connection error. Concurrent requests share a ping. After 30 seconds one more probe can run while a stalled query is still pending.

| Server log | Likely cause | What to check |
|---|---|---|
| `Set DATABASE_URL to the read-only TeslaMate role.` | The variable is empty. | Set `DATABASE_URL`. |
| `Use the read-only role in DATABASE_URL, not the privileged user "teslamate".` | The URL uses the TeslaMate superuser. | Create `teslamate_ro` and use it. Read [Connect to the TeslaMate database](teslamate-database.md). |
| `Database error 28P01` | The password is incorrect. | Check the read-only role’s password and URL encoding. |
| `Database error ENOTFOUND` | The database name does not resolve. | Join the TeslaMate Compose network or check the hostname. |
| `Remove user, role, debug and protected session options…` | The URL query conflicts with the database policy. | See the [reserved parameters](teslamate-database.md#3-set-database_url). |
| `The database did not answer in 3000 ms.` | The database is down or overloaded. | Check the TeslaMate database container. |

## A page shows "No record yet."

The Drives and Charging pages say "No drives yet" and "No charges yet" in this case. TeslaMate records only from the moment you sign in. Drives, charges, and statistics appear after the car drives and charges. TeslaMate can import older data from TeslaFi exports. Read the TeslaMate documentation for the import.

## Battery health shows a dash

The estimate needs 3 completed charges that each add enough energy for 100 km of rated range. Each session must have a positive rated range and a usable level from 1% to 100% in the same reading. Under Health, the page gives the number of charges still needed and the energy threshold when known. Capacity now and Charge cycles show from the first qualifying charge.

## Battery health differs from Grafana

Check the baseline under Capacity now and the date below the bar. My Tesla uses the car's original usable capacity when set in TeslaMate. Otherwise it uses the median of the earliest 10 qualifying charges. That reference is provisional with fewer than 10 records. If logging began late, the estimate measures change since then. Only enter a known original **usable** capacity for this car. A pack's gross capacity includes energy that is unavailable for driving.

The displayed range describes the recent individual estimates. It does not measure uncertainty about the pack's physical condition. The [calculation](decisions/0050-battery-health.md) uses a weighted median, so it can differ from dashboards using an average or a historical maximum.

## A charge shows "TeslaMate did not close this charge"

TeslaMate restarted during the charge, so it started a new charge and left the old one open. The app ends the old charge at its last record, and it counts its energy in the totals. Nothing needs a fix. [Decision 0012](decisions/0012-charges-left-open.md) explains the rule.

## A drive shows "TeslaMate did not close this drive"

TeslaMate restarted during the drive, so it started a new drive and left the old one open. The app ends the old drive at its last position, and it takes the distance and the other values from the positions. A place that TeslaMate did not look up shows as "Unknown place". Nothing needs a fix. [Decision 0018](decisions/0018-drives-left-open.md) explains the rule.

## A page shows an error after a TeslaMate upgrade

The new TeslaMate version can change a table. Read [Upgrading](upgrading.md).

## Settings show "Not saved"

| Cause | Fix |
|---|---|
| The server cannot write `PREFERENCES_FILE`. | Mount a writable volume at `/data`. The image runs as uid 1001. |
| The proxy changes the host name. | Forward the original `Host` or `X-Forwarded-Host` header. Read [Accounts and sign-in](authentication.md#server-actions-and-the-host-name). |

## Settings reset after each deploy

`PREFERENCES_FILE` is not on a persistent volume. Mount a volume at `/data`.

## No setup link, or a lost password

Look for the [latest setup link](authentication.md#the-first-start) in the private server log. Each restart before setup prints a new one. For a lost password, follow the [reset instructions](authentication.md#a-lost-password). Run both commands from the directory containing the active Compose file and keep the links private.

## Sign-in does not stay

Over plain HTTP, a browser drops a `Secure` cookie, so the app uses a plain cookie there. Behind a proxy, forward `X-Forwarded-Proto: https`, so the app sets the secure cookie. Read [Accounts and sign-in](authentication.md).

## The map stays empty

The browser cannot reach the CARTO tile server. Check an ad blocker or a firewall. Settings, Location, Maps: Hide removes the maps.

## The car picture is missing

The app maps the TeslaMate model, color, wheels, and trim to Tesla image codes. An unknown combination shows no picture. Open an issue with the values from the TeslaMate car page.

## The tire pressure differs from the Tesla app

TeslaMate stores the tire pressure in bar with one decimal. One step of 0.1 bar is about 1.5 psi. The Tesla app reads the car with more precision, so it can show 40 psi where the dashboard shows 41 psi.

## Times are off by some hours

Set `DISPLAY_TIME_ZONE` to your time zone, or choose one in Settings, Date and time. The default is UTC.

## The Live card is missing or shows "Feed offline"

Read the troubleshooting table in [Live status](live-status.md#troubleshooting).
