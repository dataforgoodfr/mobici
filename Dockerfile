# syntax=docker/dockerfile:1

# Base: track the Node 22 LTS line (not a pinned patch) so rebuilds pick up
# security fixes automatically. corepack pins the exact pnpm version from
# package.json's "packageManager" field, so the package manager stays
# reproducible even though Node itself floats.
FROM node:22-alpine AS base
RUN corepack enable

# Install dependencies only when needed
FROM base AS deps
# https://github.com/nodejs/docker-node/tree/main/docs/BestPractices.md#nodealpine
RUN apk add --no-cache libc6-compat
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
  pnpm install --frozen-lockfile

# data/out/circos.geojson is not versioned. Debian: geopandas has no Alpine wheels.
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS circos
WORKDIR /data
COPY data/build_circos.py ./
RUN uv run build_circos.py

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
COPY --from=circos /data/out/circos.geojson ./data/out/circos.geojson

# Next.js collects completely anonymous telemetry data about general usage.
ENV NEXT_TELEMETRY_DISABLED=1

RUN pnpm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public

# Set the correct permission for prerender cache
RUN mkdir .next
RUN chown nextjs:nodejs .next

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/app/api-reference/config/next-config-js/output
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Numeric, not `nextjs`: Kubernetes' runAsNonRoot can only check a UID.
USER 1001

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Migrations run automatically at payload.init() via `prodMigrations` in
# payload.config.ts

# server.js is created by next build from the standalone output
# https://nextjs.org/docs/app/api-reference/config/next-config-js/output
CMD ["node", "server.js"]
