# ==============================================================================
# ALGO V1 - Frontend (Next.js) Production Dockerfile
# Multi-stage build with standalone output
# ==============================================================================

# Stage 1: Dependencies
FROM node:20-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json* yarn.lock* pnpm-lock.yaml* ./
RUN \
  if [ -f yarn.lock ]; then yarn install --frozen-lockfile; \
  elif [ -f package-lock.json ]; then npm ci; \
  elif [ -f pnpm-lock.yaml ]; then corepack enable pnpm && pnpm install --frozen-lockfile; \
  else npm install; \
  fi

# Stage 2: Build
FROM node:20-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Build-time env: NEXT_PUBLIC_ vars are baked into the bundle at build time.
# Empty = the origin of the page in a browser (K3 P1); on the Next server the old localhost defaults stay.
# Prod/stage pass nothing: the three API addresses stay empty. The address of the landing is a RUNTIME variable of the
# container (SITE_URL, read by the middleware), so one image serves every domain (K3 P1/P2).
ARG NEXT_PUBLIC_AUTH_API_URL=""
ENV NEXT_PUBLIC_AUTH_API_URL=$NEXT_PUBLIC_AUTH_API_URL

ARG NEXT_PUBLIC_EXAM_API_URL=""
ENV NEXT_PUBLIC_EXAM_API_URL=$NEXT_PUBLIC_EXAM_API_URL

ARG NEXT_PUBLIC_DIAG_API_URL=""
ENV NEXT_PUBLIC_DIAG_API_URL=$NEXT_PUBLIC_DIAG_API_URL

# K2-2 (B): the PUBLIC site key of the Turnstile widget of «Забыли пароль» (empty = no widget). The same widget serves app. and stage.
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=""
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY

ARG CONTENT_API_URL="http://algo-content:8004"
ENV CONTENT_API_URL=$CONTENT_API_URL

# UZ P1: the language of THIS image, `ru` (default) or `uz`.  With `uz` the build translates the screens' texts from i18n/uz/*.json
# (next.config.js adds the loader).  Two images of one source: `frontend` (ru) and `frontend-uz`.
ARG ALGO_LANG="ru"
ENV ALGO_LANG=$ALGO_LANG
ENV NEXT_PUBLIC_ALGO_LANG=$ALGO_LANG

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

RUN npm run build

# Stage 3: Production runner
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copy static assets
COPY --from=builder /app/public ./public

# Set correct permissions for prerender cache
RUN mkdir .next
RUN chown nextjs:nodejs .next

# Copy standalone output
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
