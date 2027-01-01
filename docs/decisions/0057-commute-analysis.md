# 0057 Commute analysis

2027-01-01 · Accepted

## Selecting the route

The owner chooses one outbound route for each account and car. The reverse direction is counted separately. A representative drive ID identifies the route even when the fastest drive changes or the selected period no longer includes it. The server resolves both endpoints with the [frequent routes query](0015-frequent-routes.md). No cell identifiers, coordinates or tracks enter the settings, logs or push messages. Changing the TeslaMate geofences or removing the representative drive can change which drives match. Choose the route again if this happens.

The same endpoints can describe several roads. Sparse position samples and varying GPS accuracy make automatic labels unreliable. Owners may assign A or B to the latest 100 matching drives within 60 days after checking each drive. The label editor includes all weekdays so that changing commute days preserves the owner’s labels. Only labeled drives on the selected days appear in the route comparison. Changing the outbound route clears those assignments. The server stores the selection in `commutes.json` next to the preferences file. Demo selections use a separate cookie for each car.

## Reading the report

Use the account's local departure date for the selected weekdays. The period includes today and defaults to 30 calendar days. Choose 30, 60, 90 or 365 days or enter any whole number from 1 to 365. Apply this range before grouping completed drives of at least one kilometre, including the drives used for round-trip energy. The range leaves route choices, the 60-day label editor, the current battery level and the alert watcher independent. A short window must preserve labels on older drives.

Show round trips and departure times first. Keep the other comparisons under one disclosure, or show them directly when there is no summary. When nothing qualifies, suggest a longer range in the existing note. The month breakdown shows the median recorded outdoor temperature. Explain the five-drive minimum at the top of the report. Apply it separately to each direction and group by quarter hour, weekday within a quarter hour, confirmed route, month or season. Hide smaller groups and empty sections. Show seasons only when at least two qualify. For each visible quarter hour, show the count, median and nearest-rank 90th percentile. The departure total counts only visible slots. Other breakdowns use all matching drives independently. Compare adjacent qualified time slots within a direction. A comparison describes observed travel times. It does not predict traffic.

Only energy estimates from 50 through 600 Wh/km count, as on Frequent routes. Show energy and consumption only for groups with at least five valid readings. Divide the sum of energy by the sum of distances of the same drives. For round trips add the two direction medians. Each requires five valid energy readings. Use the latest recorded usable level from a position or charge sample, up to 24 hours old. Subtract the selected reserve, clamp at zero, multiply by the current usable capacity, then divide by the energy per round trip and round down. An absent or stale reading never implies zero trips.

The mobile API and web share the same builder. The alert watcher reads the same selection and drive filters, independently of an HTTP request.
