# JoseteV

Plataforma propia de **TV en directo + guía de programación (EPG) + contenido bajo demanda (VOD)**, con panel de administración, identidad visual configurable en runtime y una capa de addons inspirada en Stremio.

- **Cliente:** Expo SDK 58 + Expo Router + React Native Web, con `react-native-tvos` para Android TV. Una sola base para **Android, iOS, Web/PWA y Android TV**.
- **Backend:** NestJS 12 (adaptador Fastify, ESM) + MongoDB/Mongoose + Redis opcional, API REST versionada en `/api/v1` y documentada con OpenAPI.
- **Repositorio:** monorepo npm workspaces con `apps/api`, `apps/mobile` y `packages/contracts`.

> **Estado:** Fase 1 completada (esqueleto, autenticación, theming runtime, cliente Expo base). Fases 2–6 (M3U + TV en directo, EPG, VOD, panel admin completo y addons) se implementan a continuación; este README se amplía al cerrar cada fase.
>
> Diseño: [`docs/superpowers/specs/2026-12-18-josetev-design.md`](docs/superpowers/specs/2026-12-18-josetev-design.md)
> Plan Fase 1: [`docs/superpowers/plans/2026-12-18-josetev-phase-1.md`](docs/superpowers/plans/2026-12-18-josetev-phase-1.md)

---

## 1. Arranque rápido

### Opción A — Docker Compose (recomendada)

Requisitos: Docker Desktop / Docker Engine con Compose v2.

```bash
docker compose up --build
```

- Web (Expo exportada + Nginx): <http://localhost:8080>
- API: <http://localhost:3000/api/v1>
- Swagger UI: <http://localhost:3000/api/docs> · OpenAPI JSON: <http://localhost:3000/api/docs-json>
- MongoDB y Redis quedan dentro de la red de Compose (`mongo`, `redis`); solo se publica la API y la web.

`docker compose up --build` funciona sin crear `.env`: el compose usa secretos **solo de desarrollo** (`COMPOSE_JWT_ACCESS_SECRET`, `COMPOSE_ENCRYPTION_KEY`) y activa el seed al arrancar. No uses esos valores en producción. Para cambiar el seed puedes definir `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_DEMO_EMAIL`, `SEED_DEMO_PASSWORD` o `COMPOSE_*` en el entorno o en un `.env`.

### Opción B — desarrollo local sin Docker

Requisitos: Node.js ≥ 22 (probado con 24.18) y npm 12.

```bash
npm install
```

> `.npmrc` fija `legacy-peer-deps=true`: `react-native-tvos` publica versiones prerelease (`0.88.2-0`) que npm no considera compatibles con los rangos peer de `react-native-reanimated`/`worklets`, aunque correspondan a la misma versión de React Native que usa Expo SDK 58.

**B.1. API con MongoDB en memoria + seed (no necesita Mongo ni Docker, no lee `.env`):**

```bash
npm run dev:api:memory     # compila y arranca API en http://localhost:3000 con Mongo efímero y seed
```

**B.2. App Expo en otra terminal:**

```bash
npm run web -w @josetev/mobile      # web de desarrollo en http://localhost:8081
# o
npm run dev:mobile                   # Metro: pulsa w para web, a para Android, i para iOS
```

**B.3. Alternativa con Mongo real y `.env`:**

```bash
cp .env.example .env       # ajusta MONGODB_URI, secretos, SMTP/TMDB...
npm run dev:api            # NestJS en modo watch (lee .env de la raíz o de apps/api)
```

Si ya existe un `.env`, revísalo antes de copiar encima: debe tener `MONGODB_URI` (no `MONGO_URI`) y una `ENCRYPTION_KEY` de 64 caracteres hex o base64 de 32 bytes.

**B.4. Probar la build web estática en local:**

```bash
npm run build && npm run export:web
npm run web:serve          # http://localhost:8081 (sirve apps/mobile/dist con fallback SPA)
```

### Credenciales de demo (seed)

| Rol | Email | Usuario | Contraseña |
|---|---|---|---|
| Admin | `admin@josetev.local` | `admin` | `Admin1234!` |
| Usuario | `demo@josetev.local` | `demo` | `Demo1234!` |

Invitación de demo: `JOSETE-DEMO` (100 usos). Cambia estas credenciales fuera de desarrollo.

---

## 2. Qué funciona en la Fase 1

- **Autenticación completa:** registro (modos `open`, `invite`, `approval`), verificación de email, login con usuario o email, “Recuérdame”, refresh token rotativo con detección de reutilización, logout, logout global, recuperación y cambio de contraseña, bloqueo temporal tras 5 intentos fallidos, límite de dispositivos por slots atómicos.
- **Sesiones por dispositivo:** listado y cierre remoto desde Ajustes; web con cookie `httpOnly` + CSRF; nativo con tokens en `expo-secure-store` y cabecera `X-Client-Platform: native`.
- **RBAC real en backend:** `user`, `support`, `admin`; endpoints admin protegidos y auditados (`AuditLog`).
- **Theming runtime:** `theme.json` raíz + override en MongoDB; `GET /api/v1/public/bootstrap`; validación de contraste AA, fuentes empaquetadas y URLs seguras; `GET/PUT/DELETE /api/v1/admin/appearance`.
- **Ajustes globales:** modo de registro, verificación de email, límites de dispositivos, TTL de tokens, bloqueo por fuerza bruta, mantenimiento (el bloqueo efectivo por mantenimiento se conecta en Fase 5), invitaciones.
- **Cliente Expo:** login partido con fondo animado configurable, registro, recuperación, verificación, shell responsive (sidebar en escritorio/TV, barra inferior en móvil), Home provisional, Ajustes (perfil, tema, idioma, contraseña, dispositivos, logout), PWA (manifest + service worker), i18n es/en y logo/iconos propios.
- **Calidad:** 18 tests unitarios + 17 e2e de API (Mongo en memoria), 7 tests de móvil, typecheck, export web y OpenAPI 3.0 con tipos TypeScript generados.

Todavía **no** están implementados en esta fase: canales M3U/TV en directo, EPG, VOD/TMDB, pantallas completas del panel admin (solo existen las APIs de ajustes/apariencia/invitaciones) y addons. Las rutas `/live`, `/guide`, `/vod`, `/my-list` y `/admin` muestran placeholders cuidados.

---

## 3. Variables de entorno

Copia `.env.example` como base. Las principales:

| Variable | Descripción | Ejemplo / defecto |
|---|---|---|
| `NODE_ENV` | `development`, `test` o `production` | `development` |
| `PORT`, `HOST` | Escucha de la API | `3000`, `0.0.0.0` |
| `MONGODB_URI` | Conexión MongoDB (obligatoria) | `mongodb://localhost:27017/josetev` |
| `REDIS_URL` | Caché opcional; si falla o no está, se usa memoria | `redis://localhost:6379` |
| `JWT_ACCESS_SECRET` | Firma del access token (≥ 32 caracteres) | dev solo |
| `ENCRYPTION_KEY` | AES-256-GCM para secretos en BD: 64 hex o base64 de 32 bytes | dev solo |
| `CORS_ORIGINS` | Orígenes permitidos, separados por comas | `http://localhost:8081,http://localhost:8080` |
| `WEB_PUBLIC_URL` | URL pública usada en enlaces de correo | `http://localhost:8081` |
| `THEME_FILE` | Ruta a `theme.json` (por defecto `./theme.json` o `../../theme.json`) | `/app/theme.json` en Docker |
| `UPLOAD_DIR` | Directorio de subidas | `./uploads` |
| `DEV_EXPOSE_AUTH_TOKENS` | **Solo desarrollo:** devuelve enlaces de verificación/reset en la respuesta | `true` |
| `SEED_ON_START` | Ejecuta el seed idempotente al arrancar | `false` (`true` en Compose) |
| `SEED_ADMIN_EMAIL/PASSWORD`, `SEED_DEMO_EMAIL/PASSWORD` | Credenciales del seed | ver tabla anterior |
| `FEATURE_LIVE`, `FEATURE_EPG`, `FEATURE_VOD`, `FEATURE_TMDB`, `FEATURE_ADDONS` | Flags públicos de features (se activan con las fases) | `false` en Fase 1 |
| `EXPO_PUBLIC_API_URL` | URL de la API para Expo | `http://localhost:3000/api/v1` (web local), `/api/v1` (Docker) |
| `COMPOSE_JWT_ACCESS_SECRET`, `COMPOSE_ENCRYPTION_KEY` | Overrides opcionales de los secretos de desarrollo de Compose | solo dev |

En **producción** (`NODE_ENV=production`): usa secretos propios, `DEV_EXPOSE_AUTH_TOKENS=false`, cookies `Secure`, TLS en el proxy y configura SMTP en el panel admin (sin SMTP, registro/recuperación fallan explícitamente con `MAIL_NOT_CONFIGURED`). Las URLs de fuentes, `streamUrl`, claves TMDB y contraseñas SMTP se guardan cifradas y nunca se devuelven al cliente.

---

## 4. Theming: cambiar la identidad sin tocar código

Todo el tema por defecto está en **`theme.json`** (raíz): marca, logo, favicon, textos del login, fondo (gradiente/imagen/vídeo), tipografías empaquetadas (`Sora`/`Inter`) y escala, radios y paletas clara/oscura. El cliente aplica el tema efectivo que devuelve `GET /api/v1/public/bootstrap` (variables CSS `--jv-*` en web + contexto React Native).

**Runtime (sin reiniciar):** con un access token de admin:

```bash
curl -X PUT http://localhost:3000/api/v1/admin/appearance \
  -H "Authorization: Bearer <ACCESS_TOKEN>" -H "Content-Type: application/json" \
  -d '{"override":{"brand":{"name":"Mi Tele"},"colorSchemes":{"dark":{"primary":"#5A3FF0"}}}}'
```

- El override se fusiona con `theme.json`, se valida (hex, contraste AA, fuentes permitidas, URLs `https://`, `/uploads/...`, `/brand/...`, escala 0.9–1.15) y se guarda en MongoDB.
- `DELETE /api/v1/admin/appearance` restaura los valores por defecto.
- `GET /api/v1/admin/appearance` devuelve tema efectivo, override y defaults (admin/soporte).
- La UI completa de apariencia llega en la Fase 5; estos endpoints ya están operativos y auditados.

**Logo e iconos:** sustituye `apps/mobile/assets/brand/josetev-logo.svg` (y `apps/mobile/public/brand/josetev-logo.svg`) y ejecuta `npm run assets:generate` para regenerar iconos de app, splash, favicon e iconos PWA. En runtime, `brand.logo` puede apuntar a `/uploads/...` (archivos subidos en Fase 5) o a una URL `https`.

**Tipografía:** en v0.1 el admin puede elegir entre Sora e Inter (empaquetadas) y la escala base; no se suben fuentes personalizadas.

---

## 5. API y contratos

- **Swagger UI:** `/api/docs` · **OpenAPI JSON:** `/api/docs-json` · instantánea versionada: [`docs/openapi.json`](docs/openapi.json)
- **Tipos compartidos:** `packages/contracts` genera `src/generated.ts` con `openapi-typescript`; el cliente importa alias tipados (`PublicUserDto`, `BootstrapResponseDto`, etc.).
- Regenerar tras cambiar la API:

```bash
npm run openapi        # compila API, exporta docs/openapi.json, regenera y compila contratos
```

- Errores uniformes: `{ statusCode, code, message, details? }`. Los `code` son estables y el cliente los traduce (`auth.errors.<CODE>`).
- Endpoints Fase 1: `/api/v1/health`, `/api/v1/public/bootstrap`, `/api/v1/auth/*`, `/api/v1/admin/settings`, `/api/v1/admin/appearance`, `/api/v1/admin/invites`.

### Seguridad implementada

- Argon2id para contraseñas; tokens de verificación/reset aleatorios y hasheados (SHA-256) de un solo uso.
- Access JWT corto (`jose`, HS256) + refresh opaco rotativo con historial acotado y revocación por reutilización.
- Límite de dispositivos con slots e índice único parcial; cierre remoto de sesiones.
- CSRF double-submit en refresh/logout web; CORS restrictivo con credenciales; Helmet; validación estricta (`whitelist`, `forbidNonWhitelisted`).
- Rate limiting global y por endpoint (`@nestjs/throttler`; desactivado en tests mediante `THROTTLE_DISABLED=true`) + lockout en BD.
- Auditoría de mutaciones admin; DTOs de salida explícitos sin campos sensibles.
- Cifrado AES-256-GCM listo para URLs/cabeceras/claves (se usa desde Fase 2).

---

## 6. Tests y verificación

```bash
npm run build                         # contratos + API
npm run test -w @josetev/api          # unitarios (Vitest)
npm run test -w @josetev/mobile       # tema e i18n (node:test + tsx)
npm run test:e2e -w @josetev/api      # e2e API con mongodb-memory-server
npm run typecheck                     # tsc API + móvil
docker compose config                 # valida compose sin daemon
npm run export:web                    # export estático Expo web
```

- Los e2e de API cubren: health/bootstrap; registro abierto, invitación y aprobación; verificación; login; refresh web con CSRF; refresh nativo rotativo y reutilización; límite de dispositivos y liberación de slots; sesiones y aislamiento entre usuarios; cambio de contraseña; recuperación; RBAC; ajustes; apariencia y auditoría.
- Verificación manual web realizada con Chrome + Playwright: login admin/demo, registro → verificación → login, “olvidé mi contraseña”, tema claro/oscuro, cambio de idioma, ajustes, logout, vista móvil; 0 errores de consola.
- En este entorno no hay emulador Android TV/iOS ni daemon de Docker arrancado: los Dockerfiles y Compose se validan con `docker compose config`, y las builds nativas quedan para una máquina con Android Studio/Xcode.

---

## 7. Expo: web/PWA, móvil y Android TV

- **Web/PWA:** `web.output: "single"`, manifest, service worker (no cachea `/api`, `/uploads` ni vídeo), iconos 192/512/maskable.
- **Móvil:** `npx expo start` o development build (`npx expo run:android` / `run:ios`). `expo-video` queda configurado con PiP y reproducción en segundo plano para builds nativas.
- **Android TV:** dependencia `react-native` → `npm:react-native-tvos@0.88-stable`, plugin `@react-native-tvos/config-tv` y perfiles EAS `development_tv`, `preview_tv`, `production_tv` (`EXPO_TV=1`). Para prebuild local: `EXPO_TV=1 npx expo prebuild --clean` (no ejecutado en este entorno).
- **API en dispositivos físicos:** define `EXPO_PUBLIC_API_URL` con la IP de tu máquina (p. ej. `http://192.168.1.50:3000/api/v1`); en emulador Android sin variable se usa `http://10.0.2.2:3000/api/v1`.

---

## 8. Estructura del repositorio

```
apps/
  api/        NestJS 12 + Fastify + Mongoose (ESM, Vitest, OpenAPI)
  mobile/     Expo Router: Android, iOS, Web/PWA, Android TV (react-native-tvos)
packages/
  contracts/  tipos de tema/bootstrap + tipos generados de OpenAPI
docs/
  openapi.json
  superpowers/specs/   diseño
  superpowers/plans/   planes por fase
docker/nginx.conf
scripts/      generación de assets de marca, servidor estático de verificación
theme.json    tema por defecto
docker-compose.yml
.env.example
```

---

## 9. Roadmap por fases

| Fase | Estado | Contenido |
|---|---|---|
| 1 | ✅ Completada | Esqueleto, auth/sesiones, theming runtime, Expo base, seed, OpenAPI, Docker, tests |
| 2 | ⏳ Siguiente | Fuentes M3U/M3U8, canales, proxy HLS con tokens, addon interno, TV en directo y reproductor |
| 3 | Pendiente | XMLTV/EPG, cuadrícula, búsqueda, ficha y catch-up |
| 4 | Pendiente | VOD, TMDB, Home completa, reproductor VOD, progreso, Mi lista, control parental |
| 5 | Pendiente | Panel admin completo, dashboard, usuarios/impersonación, planes, contenido, apariencia, ajustes |
| 6 | Pendiente | Addons externos, agregación de catálogos/streams, PWA final, e2e Playwright, pulido |
