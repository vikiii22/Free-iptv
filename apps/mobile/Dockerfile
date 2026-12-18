# ── Build web (Expo export) ────────────────────────────────────────────
FROM node:24-bookworm-slim AS build

WORKDIR /app
ENV npm_config_update_notifier=false
ENV EXPO_NO_TELEMETRY=1
ENV CI=1

COPY package.json package-lock.json .npmrc ./
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/mobile/package.json ./apps/mobile/package.json

RUN npm ci --no-audit --no-fund

COPY tsconfig.base.json theme.json ./
COPY packages/contracts ./packages/contracts
COPY apps/mobile ./apps/mobile

RUN npm run build -w @josetev/contracts

# Mismo origen que la web: Nginx proxya /api y /uploads hacia el servicio api.
ENV EXPO_PUBLIC_API_URL=/api/v1
RUN cd apps/mobile && npx expo export -p web

# ── Runtime (Nginx) ────────────────────────────────────────────────────
FROM nginx:alpine AS runtime

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/mobile/dist /usr/share/nginx/html

EXPOSE 80
