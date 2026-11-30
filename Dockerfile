# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN npm install -g pnpm@12.9.0
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS builder
COPY . .
RUN DATABASE_URL=postgres://build:build@127.0.0.1:5432/build \
    BETTER_AUTH_SECRET=build-only-secret-that-is-long-enough \
    BETTER_AUTH_URL=http://localhost:3000 \
    DEMO_EMAIL=demo@perito.pt \
    DEMO_PASSWORD=build-only \
    DOCKER_BUILD=1 \
    NEXT_TELEMETRY_DISABLED=1 \
    pnpm build

FROM base AS tools
WORKDIR /tools
RUN npm init -y >/dev/null && \
    npm install --no-save \
      better-auth@1.7.28 \
      drizzle-orm@0.45.4 \
      postgres@4.1.1

# Worker: the same source and dependencies, run by tsx instead of Next. It is a
# separate image because the Next standalone runner has no source, no tsx and no
# pnpm, and the worker must not pay for the Next server.
FROM deps AS worker
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs nextjs
COPY --chown=nextjs:nodejs . .
RUN mkdir -p /data/uploads && chown nextjs:nodejs /data/uploads

USER nextjs
CMD ["node_modules/.bin/tsx", "src/worker/index.ts"]

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/drizzle ./drizzle
COPY --from=builder --chown=nextjs:nodejs /app/assets ./assets
COPY --from=builder --chown=nextjs:nodejs /app/scripts/migrate.mjs /app/scripts/seed.mjs /app/scripts/demo-seed.json /app/scripts/case-event-hash.mjs /app/scripts/demo-claim.sql /app/scripts/demo-handover.sql ./scripts/
COPY --from=tools --chown=nextjs:nodejs /tools/node_modules ./scripts/node_modules
COPY --from=builder --chown=nextjs:nodejs /app/docker/entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh
RUN mkdir -p /data/uploads && chown nextjs:nodejs /data/uploads

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

ENTRYPOINT ["./entrypoint.sh"]
