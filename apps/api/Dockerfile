# ── Build ──────────────────────────────────────────────────────────────
FROM node:24-bookworm-slim AS build

WORKDIR /app
ENV npm_config_update_notifier=false

COPY package.json package-lock.json .npmrc ./
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/mobile/package.json ./apps/mobile/package.json

RUN npm ci --no-audit --no-fund

COPY tsconfig.base.json theme.json ./
COPY packages/contracts ./packages/contracts
COPY apps/api ./apps/api

RUN npm run build -w @josetev/contracts && npm run build -w @josetev/api

# ── Runtime ────────────────────────────────────────────────────────────
FROM node:24-bookworm-slim AS runtime

WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/theme.json ./theme.json
COPY --from=build /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/assets ./apps/api/assets

RUN useradd --system --uid 1001 --create-home josetev \
  && mkdir -p /app/uploads \
  && chown -R josetev:josetev /app

USER josetev
EXPOSE 3000

CMD ["node", "apps/api/dist/main.js"]
