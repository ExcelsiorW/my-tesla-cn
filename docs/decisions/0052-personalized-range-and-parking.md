# 0052: Personalized range and parked level changes

Date: 2027-01-01

Status: Accepted.

## Context

Rated range can differ from the distance a driver can cover in current conditions. Parked loss readings also vary. TeslaMate reports whole-percent battery levels, state records can be missing, and the car can report a higher level after a temperature change. Both features need to show their evidence and avoid presenting a diagnostic conclusion.

## Range

Take at most 2,000 recent, completed drives started in the last 90 days. Follow the [TeslaMate 4.6.0 Drives dashboard](https://github.com/teslamate-org/teslamate/blob/v4.6.0/grafana/dashboards/drives.json) by multiplying the range change by car efficiency. Use the installation's existing efficiency range basis, independent of the displayed distance unit. Exclude drives where either endpoint shows reduced usable level, and require at least 5 km, 5 minutes, an average speed of 5–150 km/h and estimated consumption of 50–600 Wh/km. A missing temperature does not exclude a drive from the overall result.

Use the existing charge-based current usable capacity estimate from [0050](0050-battery-health.md) and the current usable battery level. Subtract the driver's chosen reserve in percentage points from this usable level, with a zero floor. A missing capacity or level, a missing timestamp, or a battery reading older than 24 hours cannot support a current estimate. The available energy estimate depends on indirect estimates of both capacity and consumption.

Divide that available energy by the total energy per total distance from qualifying drives. The displayed spread comes from inverting the 90th and 10th percentiles of per-drive consumption, extended if necessary to contain the distance-weighted estimate. The spread describes past drives and carries no statistical confidence level. A current-temperature subset includes drives within 5 °C. The city subset includes average trip speeds below 50 km/h and the highway subset includes average trip speeds of at least 70 km/h. The three subsets are independent. Each estimate requires at least three drives and 30 km. Show the sample count and distance even when that threshold is not met. Trips with intermediate speeds are part of the overall estimate, but neither speed subset.

## Parking

Following the activity boundaries in the [TeslaMate 4.6.0 Vampire Drain dashboard](https://github.com/teslamate-org/teslamate/blob/v4.6.0/grafana/dashboards/vampire-drain.json), compare each activity's end level and odometer with the next activity's start. The newest battery position can close the latest observed parking period when it is after the last activity. Show the actual observation time. Require a 6-hour to 7-day gap, valid recorded levels, and less than 1 km of odometer change. Keep incomplete or overlapping activities as boundaries but do not infer a gap through them. Limit the historical window to 90 days and each activity input to the 2,000 latest records. State lookups start 97 days before the request. A longer state without a later record remains unknown.

Use the median of nonnegative level-loss rates from at least five other parking periods in the 90-day window. Check a session against its own leave-one-out baseline. Flag only sessions of at least 12 hours with a loss of at least two percentage points and a daily rate exceeding both twice the baseline and the baseline plus two percentage points per day. These thresholds limit whole-percent rounding noise. An alert cannot diagnose the cause of a loss. Preserve increases as signed level changes and exclude them from the drain baseline. Report the latest eligible observation even when a baseline is unavailable.

Report recorded `asleep`, `offline`, and `online` time separately, and the rest as unknown. Conflicting overlapping state records make that period's state allocation unknown. Offline does not establish sleep. Correct the existing battery-page standby calculation to count only explicitly asleep time.

When the Overview live-status preference allows it, include only recorded Sentry changes that occur inside an observed parking period. The [local change history](0024-lock-and-sentry-history.md) has neither a continuous coverage record nor guaranteed change times during disconnection. Absence of changes does not mean Sentry was off, and a recorded change does not establish causation or the duration of a mode. Do not read the history when live status is hidden. Demo mode has no real Sentry history.

## Boundaries and verification

The SQL is parameterized, reads through the existing server-only read-only connection, and selects no location data. The newest position lookup uses the partial-index lower bound of [0027](0027-latest-position-through-the-teslamate-indexes.md), with the same observation-time, battery and odometer conditions in both parts. Both calculations are pure and have tests for missing data, quantization, stale readings and state distinctions. PGlite exercises the actual demo schema and a generated 60-day synthetic history. Per-request React caching coalesces identical wrapper calls. The two new queries have fixed time and row bounds so a live refresh does not aggregate the full driving history.
