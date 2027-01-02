FROM node:24-bookworm-slim AS base
COPY --from=oven/bun:1.4.3-slim /usr/local/bin/bun /usr/local/bin/bun
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS deps
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM base AS build
ARG INCLUDE_DEMO_DB=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN INCLUDE_DEMO_DB=${INCLUDE_DEMO_DB} bun run build \
    && bun build src/cli/reset-password.ts --target=node \
       --outfile=.next/standalone/reset-password.mjs \
    && bun build src/cli/battery-health.ts --target=node --conditions=react-server \
       --outfile=.next/standalone/battery-health.mjs

FROM node:24-bookworm-slim AS runtime
ARG SOURCE_REVISION
ARG INCLUDE_DEMO_DB=1
ENV NODE_ENV=production \
    SOURCE_REVISION=${SOURCE_REVISION} \
    DEMO_DB_INCLUDED=${INCLUDE_DEMO_DB} \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    PREFERENCES_FILE=/data/preferences.json
WORKDIR /app
RUN groupadd --system --gid 1001 dashboard \
    && useradd --system --uid 1001 --gid dashboard --no-create-home dashboard \
    && mkdir -p /data \
    && chown dashboard:dashboard /data
COPY --from=build --chown=dashboard:dashboard /app/.next/standalone ./
COPY --from=build --chown=dashboard:dashboard /app/.next/static ./.next/static
COPY --from=build --chown=dashboard:dashboard /app/public ./public
COPY --chown=dashboard:dashboard LICENSE THIRD_PARTY_NOTICES.md NOTICE.TeslaMate.txt ./
USER dashboard
EXPOSE 3000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server.js"]
