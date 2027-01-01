# 0053 Calendar reports on the web and phone

2027-01-01 · Accepted

A trip report groups drives into journeys and is useful for exporting a log. Drivers also need a quick comparison between consecutive calendar periods. Overview and Stats therefore link to a separate Driving reports screen. The phone opens it inside Overview and keeps the five existing tabs.

## Dates and totals

The account display time zone determines the day. A week starts on the configured weekday and a month on its first calendar day. The default is today. Previous and next links select complete calendar periods or the current period to date. For ongoing periods the comparison uses the same local day offset and clock time, capped at the end of a shorter month. Completed periods compare with the entire previous period. Monthly reports can also compare distance with the same month one year earlier.

Use local start dates with inclusive lower and exclusive upper bounds as in Stats. Count finished drives and charge sessions above 0.01 kWh. A trip crossing midnight counts once. A current-period comparison omits records still in progress at the cutoff on either side. Historical totals can change when a cross-midnight session ends. The Timeline continues to show activity overlapping each day.

Follow the [TeslaMate Drives dashboard](https://github.com/teslamate-org/teslamate/blob/v4.6.0/grafana/dashboards/drives.json) range difference and vehicle efficiency convention used by Stats. For energy and average efficiency, use the kilometers with both range readings and valid vehicle efficiency. Show coverage if some miles or kilometers are missing. The [existing pricing rules](0011-charging-cost-from-a-price.md) keep recorded costs, including zero, and distinguish priced, estimated and unpriced sessions. Do not compare bills with incomplete prices. A missing or zero denominator yields no percentage. Compare the user's selected efficiency unit so that distance per kWh has the right direction.

## Presentation and data flow

The same server-side formatter and pure report functions produce the calendar figures for both clients. The day view for today adds [personalized range and parked loss](0052-personalized-range-and-parking.md). The default reserve is 10%. The selector models 0%, 10% and 20% locally to the view. It never changes the car or a saved charge limit. Week and month lists include days with at least one record, the distance relative to the busiest day by mileage, and a link to that day's report.

The web saves a PNG in the browser. The native app opens the system share sheet with text. These exports use only the period, cutoff time and labeled totals with coverage. They exclude addresses, vehicle identity, coordinates, driving routes, Sentry observations and the server URL. Reports are generated on demand. They require neither a scheduler nor extra storage, vehicle commands or external AI services.

## Highlights

The week and month name the day with the highest measured driving energy. For the most efficient drive, compare recorded consumption from 50 to 600 Wh/km over drives of at least 5 km. This excludes extremely short and implausible readings. Up to five unusual parked losses ending in the period can appear, evaluated using the 90-day history at that period's cutoff. Only the current day reads Sentry events, and only with live status enabled.

Show monthly health changes when both estimates meet the sample threshold, the starting reference is no longer provisional, the two references match and there is at least one new qualifying reading during the month. Both estimates use [the existing weighted estimator](0050-battery-health.md) with samples taken before their respective cutoffs.

## Overview refresh

Reuse today's timeline records on Overview after applying the report's date and completion checks. The phone already has the capacity series in its Overview handler. For the web overview, the server caches only the derived capacity number per car and range basis with the existing minute cache profile. The detailed report reads the capacity history again. The two estimates can differ briefly after a qualifying charge. Battery level, temperature, user choices, parking events and calendar totals stay outside that cache.
