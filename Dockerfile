# syntax=docker/dockerfile:1

FROM node:22-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Public build-time defaults (never pass KID_CLIENT_SECRET or real DB credentials here)
ARG NEXT_PUBLIC_KID_URL="https://api.kid.koompi.org"
ARG NEXT_PUBLIC_KID_CLIENT_ID="pk_a9ff28cf-83a1-4593-b5d4-72f2ea26111a"
ARG NEXT_PUBLIC_KID_REDIRECT_URI="https://inventory.koompi.cloud/auth/callback"
ARG APP_URL="https://inventory.koompi.cloud"

ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_PUBLIC_KID_URL=$NEXT_PUBLIC_KID_URL
ENV NEXT_PUBLIC_KID_CLIENT_ID=$NEXT_PUBLIC_KID_CLIENT_ID
ENV NEXT_PUBLIC_KID_REDIRECT_URI=$NEXT_PUBLIC_KID_REDIRECT_URI
ENV APP_URL=$APP_URL
ENV DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/postgres"
ENV DIRECT_URL="postgresql://postgres:postgres@127.0.0.1:5432/postgres"

RUN npm run db:generate
RUN npm run build

# Optional release/migration stage (docker build --target migrator)
FROM node:22-alpine AS migrator
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY package.json prisma7.config.ts ./
COPY prisma ./prisma
COPY --from=builder /app/src/generated ./src/generated

CMD ["npm", "run", "db:push"]

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME="0.0.0.0"
ENV PORT=3000
ENV DEV_AUTH_BYPASS="false"
ENV APP_URL="https://inventory.koompi.cloud"
ENV NEXT_PUBLIC_KID_URL="https://api.kid.koompi.org"
ENV NEXT_PUBLIC_KID_CLIENT_ID="pk_a9ff28cf-83a1-4593-b5d4-72f2ea26111a"
ENV NEXT_PUBLIC_KID_REDIRECT_URI="https://inventory.koompi.cloud/auth/callback"
ENV KOOMPI_STORAGE_URL="https://api.koompi.cloud"
ENV KOOMPI_STORAGE_VISIBILITY="private"
ENV ALERT_UNCONFIRMED_DAYS="3"
ENV ALERT_OVERDUE_TICKET_DAYS="7"

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/prisma7.config.ts ./prisma7.config.ts
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
