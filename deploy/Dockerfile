# LBE CRM: production image for a self-hosted server (built by deploy/docker-compose.yml, context ../app).
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund --legacy-peer-deps

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG APP_COMMIT=""
ENV BUILD_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1 APP_COMMIT=$APP_COMMIT
RUN npm run build

FROM node:22-bookworm-slim AS run
WORKDIR /app
ARG APP_COMMIT=""
ENV NODE_ENV=production APP_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1 APP_COMMIT=$APP_COMMIT TZ=UTC
RUN useradd --system --uid 1001 nextjs
COPY --from=build --chown=nextjs /app/.next/standalone ./
COPY --from=build --chown=nextjs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs /app/public ./public
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
