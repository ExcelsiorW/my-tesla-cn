# 0049 Session and location boundaries

## Credentials

Use the browser session for pages and account actions. Use phone and script tokens for API requests. Only an actual phone session may query pairing status. Check the credential’s intended use before extending its lifetime. Recheck the verified password and the web session inside the transaction that changes the password. Invalidate password-reset links, unused pairing codes and other sessions together.

Each new calendar secret is hashed together with a version label, the car ID and the selected events. The address and SQLite schema stay compatible. A subscriber can only present the exact selection. The copy and subscription controls display the generated link only while its car and selection match the form. A pre-update hash contains no car or event metadata. Guessing that scope from the first subsequent request could grant the wrong access. Keep existing subscriptions usable until revoked and [instruct operators to replace them](../upgrading.md#security-update). A rollback rejects new links until the updated server runs again.

Use HTTPS on the public origin. Trust client IP addresses only from a proxy that overwrites forwarding headers and protects the origin from direct access.

## Delivery and state

Use one process per data directory. Serialize push registration changes with ownership checks, write a private temporary file and replace the JSON file atomically. Recheck active sessions per batch and registrations between batches. A failed push ticket only removes the exact registration sent. Neither the server nor a phone can recall work already accepted by Expo. The [Expo push service](https://docs.expo.dev/push-notifications/sending-notifications/) can require a separate server credential.

A live connection checks the session before each notification or heartbeat. Retain the fields used to display and compare vehicle status. Database-only updates such as coordinates can wake a listener without caching the value or processing an alert. Reconnecting starts a new observation period. See [Live status](../live-status.md).

## Privacy and bounded work

Apply the selected address detail even if the requested component is missing. Treat two unknown endpoints as insufficient evidence for a round trip. Explicit geofence labels, GPX exports and opt-in summary locations remain available. Hiding maps is a display preference. Skip the associated route queries and withhold the basemap key and coordinates for hidden map fields.

The trip and report maps request at most 150 points per drive and 50,000 in one query. Share the budget across drives and keep the first and last point of each selected drive. Above 25,000 drives, sample drives across the range. The full export is independent of this budget. Count visited places in PostgreSQL when a screen only displays a count. Rank annual visits in SQL before looking up addresses, request five rows and omit position joins for hidden maps. The next departure ends parking even when that drive is still open. Clamp each overlapping stop to zero before summing. Use the place key to break ties in the ranking.

Check JSON body size in UTF-8 bytes as data arrives. Keep a separate upstream request limit because [Next.js can buffer proxy requests](https://nextjs.org/docs/app/api-reference/config/next-config-js/proxyClientMaxBodySize). Coalesce health pings, allow one recovery attempt after a stalled ping and redact database errors. A least-privileged database role remains essential. [Postgres.js configuration](https://github.com/porsager/postgres/blob/v3.4.9/src/index.js#L430-L498) can merge URL parameters into startup settings, so reject parameters that conflict with the read-only role, timeout or diagnostic policy.
