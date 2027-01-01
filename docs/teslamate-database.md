# Connect to the TeslaMate database

The dashboard reads the PostgreSQL database that TeslaMate writes. Give it a separate role with only the read privileges it needs. The database enforces grants independently of the application's session settings.

## 1. Create the read-only role

The dashboard refuses the default administrator names `teslamate` and `postgres`. The example below assumes the owner is `teslamate`. If your deployment uses different names, adjust the owner, service and database names before running the commands. If the role already exists, review its grants first.

1. Open a shell in the TeslaMate folder, next to `docker-compose.yml`.
2. Create the role, grant read access, then use the [psql password prompt](https://www.postgresql.org/docs/current/app-psql.html) to set a long random password. Keep the password out of shell history.

   ```bash
   docker compose exec -T database psql -X -v ON_ERROR_STOP=1 -U teslamate -d teslamate <<'SQL'
   CREATE ROLE teslamate_ro WITH LOGIN;
   GRANT CONNECT ON DATABASE teslamate TO teslamate_ro;
   GRANT USAGE ON SCHEMA public TO teslamate_ro;
   GRANT SELECT ON ALL TABLES IN SCHEMA public TO teslamate_ro;
   ALTER DEFAULT PRIVILEGES FOR ROLE teslamate IN SCHEMA public
     GRANT SELECT ON TABLES TO teslamate_ro;
   ALTER ROLE teslamate_ro SET default_transaction_read_only = on;
   SQL
   ```

   Continue only if role creation and all grants succeeded.

   ```bash
   docker compose exec database psql -X -U teslamate -d teslamate -c '\password teslamate_ro'
   ```

3. Verify the role without writing to the database. The commands should show `on`, a drive count (possibly zero), and `f` for both privilege checks.

   ```bash
   docker compose exec -T database psql -X -v ON_ERROR_STOP=1 -U teslamate_ro -d teslamate \
     -c "SHOW transaction_read_only" \
     -c "SELECT count(*) FROM public.drives" \
     -c "SELECT has_table_privilege('public.drives', 'INSERT, UPDATE, DELETE, TRUNCATE') AS can_write_drives,
                has_schema_privilege('public', 'CREATE') AS can_create_in_public"
   ```

These [privilege checks](https://www.postgresql.org/docs/current/functions-info.html) cover one table and the public schema. Review other grants and inherited roles as well. If either check is true, resolve the extra privileges before connecting. Databases upgraded from PostgreSQL 14 or earlier can grant [schema creation to everyone](https://www.postgresql.org/docs/current/ddl-schemas.html).

### How the grants work

| Statement | Effect |
|---|---|
| `GRANT SELECT ON ALL TABLES IN SCHEMA public` | Reads the car data tables that exist now |
| `ALTER DEFAULT PRIVILEGES FOR ROLE teslamate` | Reads the tables that a later TeslaMate migration adds |
| `ALTER ROLE ... default_transaction_read_only` | Starts transactions in [read-only mode by default](https://www.postgresql.org/docs/current/runtime-config-client.html). A client can change this setting. |

These statements grant no access to the schema `private`. TeslaMate keeps the encrypted Tesla API tokens there.

## 2. Reach the database

The TeslaMate Compose file does not publish the database port. Pick one path:

| Path | `DATABASE_URL` host | When to use it |
|---|---|---|
| Same Compose project or the same Docker network | `database` | The dashboard runs as a container next to TeslaMate. This is the recommended path. |
| A published port on the host | `127.0.0.1` | The dashboard runs from source on the same host. Publish the port only on `127.0.0.1`. |
| An SSH tunnel | `127.0.0.1` | You develop on another computer. Read [Development](development.md). |

Never publish the database port on a public address.

## 3. Set `DATABASE_URL`

```text
postgresql://teslamate_ro:<password>@<host>:5432/teslamate
```

If the password has special characters, encode them for a URL. For example, write `@` as `%40`.

Keep the user in the URL authority and set the statement timeout with `STATEMENT_TIMEOUT_MS`. Connection parameters such as `sslmode=verify-full` and `connect_timeout` still work. The server rejects `user`, `role`, `session_authorization`, `options`, `transaction_read_only`, `default_transaction_read_only`, `statement_timeout`, `jit` and `debug` in the query. These settings can change the role or session policy or enable diagnostic output. Grant the role only the required SELECT privileges even with read-only sessions.

The first request checks the connection string.

| Problem | Message |
|---|---|
| No value | `Set DATABASE_URL to the read-only TeslaMate role.` |
| Wrong scheme | `Use the postgres or postgresql scheme in DATABASE_URL.` |
| The user `teslamate` or `postgres` | `Use the read-only role in DATABASE_URL, not the privileged user "teslamate".` |

## 4. Check the connection

```bash
curl -s http://127.0.0.1:3000/api/health
```

| Answer | Meaning |
|---|---|
| `200` and `{"status":"ok","database":"ok"}` | The app reads the database. |
| `503` and a generic message | The app cannot read the database. Read [Troubleshooting](troubleshooting.md). |

## What the dashboard reads

| Table | Use |
|---|---|
| `cars`, `car_settings`, `settings` | Car names, models, efficiency, and the default units |
| `positions` | Last position, battery, range, temperatures, tire pressure, drive routes |
| `drives`, `addresses`, `geofences` | Drives, place names, and charging costs by place |
| `charging_processes`, `charges` | Charging sessions and charging curves |
| `states` | Online, asleep, and offline time |
| `updates` | Software versions |

Every session sets `default_transaction_read_only`, a statement timeout, and `jit = off`. [Configuration](configuration.md) sets the timeout and the pool size. [Decision 0026](decisions/0026-no-jit-compilation.md) explains the JIT setting.
