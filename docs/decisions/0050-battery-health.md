# 0050 Estimate battery health from comparable charges

## Reference

One unusually high reading can depress every later percentage when the reference is an all-time maximum. Use the positive, finite `car_settings.usable_kwh_new` for the selected car when available. Older schemas and unset values use the median of the first ten qualifying readings. Label a shorter history provisional. Imports or corrections to early records can change this reference. When recording starts late, it measures change since the first records and cannot support a distance-based comparison with new cars.

## Readings

Use one query for the energy threshold, reference and samples. Follow the [TeslaMate battery dashboard](https://github.com/teslamate-org/teslamate/blob/v4.6.0/grafana/dashboards/battery-health.json) for the rated energy conversion. Take the mode of positive kWh per rated km rounded to three decimals from completed charges over ten minutes ending at 95% or below. Fall back to a positive car efficiency. Keep charges adding the energy for at least 100 rated km. Apply the usual [recovery of old open charges](0012-charges-left-open.md).

For each session take its latest in-session reading with a positive rated range and usable level from 1 through 100. Break time ties by reading ID. Multiply rated km by kWh per km and divide by the usable fraction. The preferred range setting affects the range chart only.

## Current estimate

Use the last five qualifying readings, or all available if fewer. Weight each by its position from oldest to newest starting at one, multiplied by usable battery percentage. A higher usable percentage reduces the relative effect of rounding that percentage. Halve the weight once for battery heating or a gap between reported and usable charge. These signals are quality hints. They do not give a temperature correction in kWh.

Take the weighted median by capacity. At exactly half the weight, average the two adjacent values. If any single reading has at least half the weight, use the ordinary median. Show current capacity from one reading and health from three. Divide by the reference and cap the percentage at 100. The caption uses the latest qualifying session date and the span of the individual recent percentages. This span is descriptive. A vehicle battery test is still needed to assess physical capacity independently.

Charge cycles retain their historical peak denominator. The [annual recap](0046-december-recap.md) keeps its within-year comparison with that year's peak. Neither the selected period nor the displayed distance unit changes the health calculation.

## Local consumers

An operator with access to the running dashboard can query a single car. For car 1, run the following command in the Compose project.

```sh
docker compose exec -T dashboard node /app/battery-health.mjs 1
```

The command opens a short-lived connection with the server's read-only database configuration. It returns a single JSON field, `healthPercent`, rounded to one decimal place or `null` for insufficient data. Demo mode, invalid IDs and connection failures exit with an error. Consumers should show a dash on an error or a missing value. Keep this command on the trusted host. It adds no HTTP route, token or extra database credential.

The [mobile dashboard example](../examples/mobile-dash/README.md) reads this value in a Python page builder and renders it with one decimal place. Its tests run without Docker or a database.
