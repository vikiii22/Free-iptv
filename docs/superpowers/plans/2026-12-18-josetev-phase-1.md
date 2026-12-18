# JoseteV Fase 1 — Esqueleto, autenticación y theming: Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dejar funcionando la base de JoseteV: monorepo, API NestJS/Fastify con MongoDB, autenticación completa por sesiones y dispositivos, theming runtime desde `theme.json` + MongoDB, seed y cliente Expo con login, registro, recuperación, shell responsive y ajustes básicos.

**Architecture:** Monorepo npm workspaces (`apps/api`, `apps/mobile`, `packages/contracts`). La API usa NestJS 12 con adaptador Fastify, Mongoose sobre MongoDB standalone, Redis opcional y OpenAPI. El cliente usa Expo SDK 58 + Expo Router con React Native Web y `react-native-tvos` para TV; consume el bootstrap público para aplicar el tema.

**Tech Stack:** Node 24, TypeScript, NestJS 12, Fastify 5, Mongoose 9, Jest 30 + `@swc/jest` + Supertest + `mongodb-memory-server`, `argon2`, `@nestjs/jwt`, `@nestjs/throttler`, `nodemailer`, Expo SDK 58, Expo Router 58, TanStack Query 5, i18next, `expo-secure-store`, `expo-font`, `@expo-google-fonts/sora`, `@expo-google-fonts/inter`, `react-native-svg`.

**Spec:** `docs/superpowers/specs/2026-12-18-josetev-design.md`

## Global Constraints

- Idioma de UI por defecto: español; diccionarios `es` y `en`; claves i18n para todo texto visible.
- El backend es la única autoridad de permisos; el cliente nunca decide acceso.
- Nunca devolver al cliente `passwordHash`, tokens de verificación/reset, `streamUrl`, URLs de fuentes ni secretos SMTP/TMDB. Todos los DTO de salida son explícitos.
- MongoDB standalone: sin transacciones multi-documento. Usar índices únicos, `findOneAndUpdate` atómico y compensaciones.
- Contraseñas con Argon2id; mínimo 8 caracteres, mayúscula, minúscula y número.
- Access token JWT de 15 min por defecto; refresh token opaco rotativo de un solo uso, hash SHA-256 en BD. Web: cookie httpOnly + CSRF; nativo: cuerpo JSON + `expo-secure-store`.
- Todos los errores tienen forma `{ statusCode, code, message, details? }`; los `code` son estables y en MAYÚSCULAS.
- Paleta y tokens por defecto viven en `theme.json` (raíz). Los valores oscuros/claros son los de la tabla de la sección 5 del spec; no cambiarlos sin actualizar el spec.
- Sin Tailwind, shadcn ni Radix. Estilos con tokens + `StyleSheet` + variables CSS en web.
- Comandos desde la raíz del repo; cada tarea termina con tests/typecheck aplicables en verde y un commit.
- Convención de commits: Conventional Commits (`feat:`, `test:`, `chore:`, `docs:`).

## Review Focus

1. **Reutilización y carrera de refresh tokens:** presentar un refresh ya rotado debe fallar y revocar la sesión; dos refresh concurrentes con el mismo token solo pueden emitir un par nuevo.
2. **Límite de dispositivos bajo concurrencia y expiración:** logins simultáneos no superan `maxDevices`; las sesiones caducadas liberan su slot; cerrar sesión remotamente permite volver a entrar.
3. **Modos de registro:** código de invitación agotado/caducado/usado en carrera se rechaza; en modo aprobación un usuario verificado sigue sin poder entrar hasta que un admin lo aprueba.
4. **Tema hostil o inválido:** hex inválidos, colores que incumplen contraste AA, fuentes no empaquetadas o URLs `javascript:` se rechazan; un override parcial válido se fusiona y aparece en bootstrap; reset restaura defaults.
5. **Transporte de auth web vs. nativo:** refresh por cookie sin `X-CSRF-Token` se rechaza; nativo con `X-Client-Platform: native` y `refreshToken` en cuerpo funciona sin cookies; suspender/revocar invalida el acceso inmediatamente.
6. **Datos de otros usuarios:** un usuario autenticado no puede listar ni revocar sesiones ajenas; `support` no puede editar apariencia/ajustes globales.

---

## Estructura de archivos (Fase 1)

```
package.json, tsconfig.base.json, .env.example, theme.json, docker-compose.yml
packages/contracts/
  package.json, tsconfig.json, src/index.ts, src/theme.ts, src/auth.ts, src/bootstrap.ts, src/generated.ts
apps/api/
  package.json, tsconfig.json, tsconfig.build.json, nest-cli.json, jest.config.js, test/jest-e2e.json, Dockerfile
  src/main.ts, src/app.module.ts, src/app.setup.ts
  src/config/{env.ts,config.module.ts}
  src/common/{app-exception.ts,all-exceptions.filter.ts,encryption.service.ts,cache.service.ts,decorators.ts,guards.ts}
  src/database/database.module.ts
  src/audit/{audit.schema.ts,audit.service.ts,audit.module.ts}
  src/settings/{settings.defaults.ts,settings.service.ts,settings.schema.ts,settings.module.ts}
  src/theme/{theme.service.ts,theme.schema.ts,theme.module.ts,theme.validation.ts}
  src/mail/{mail.service.ts,email-outbox.schema.ts,mail.module.ts}
  src/auth/{schemas/user.schema.ts,schemas/session.schema.ts,schemas/invite-code.schema.ts,schemas/login-attempt.schema.ts,
             auth.service.ts,auth.controller.ts,jwt.service.ts,password.service.ts,token.service.ts,csrf.ts,
             dto/*.ts,guards/*.ts,auth.module.ts}
  src/users/{users.service.ts,users.controller.ts,users.module.ts,dto/*.ts}
  src/admin/{admin-settings.controller.ts,admin-appearance.controller.ts,admin-invites.controller.ts,admin.module.ts}
  src/public/{public.controller.ts,public.module.ts}
  src/health/{health.controller.ts,health.module.ts}
  src/seed/{seed.service.ts,seed.module.ts,seed.data.ts}
  src/scripts/export-openapi.ts
  test/{health.e2e-spec.ts,auth.e2e-spec.ts,registration-modes.e2e-spec.ts,admin.e2e-spec.ts}
apps/mobile/
  package.json, app.json, eas.json, tsconfig.json, babel.config.js, metro.config.js, Dockerfile
  public/{index.html,manifest.webmanifest,sw.js,icons/*.png,brand/josetev-logo.svg}
  assets/brand/*.svg, assets/icon.png, assets/adaptive-icon.png, assets/splash.png, assets/favicon.png
  src/app/_layout.tsx, src/app/index.tsx, src/app/(auth)/*, src/app/(app)/*
  src/theme/{ThemeProvider.tsx,resolve.ts,typography.ts}
  src/i18n/{index.ts,es.ts,en.ts}
  src/api/{client.ts,types.ts,tokenStore.ts,tokenStore.web.ts,tokenStore.native.ts}
  src/auth/AuthProvider.tsx
  src/components/ui/{Text.tsx,Button.tsx,TextField.tsx,PasswordField.tsx,Checkbox.tsx,Card.tsx,Banner.tsx,Skeleton.tsx,Logo.tsx,Screen.tsx,ThemeToggle.tsx,LanguageToggle.tsx}
  src/components/layout/{AppShell.tsx,Sidebar.tsx,BottomTabs.tsx,AvatarMenu.tsx}
  src/features/auth/{LoginScreen.tsx,RegisterScreen.tsx,ForgotPasswordScreen.tsx,ResetPasswordScreen.tsx,VerifyEmailScreen.tsx,LoginBackdrop.tsx}
  src/features/home/HomeScreen.tsx
  src/features/settings/SettingsScreen.tsx
  src/features/settings/{ProfileSection.tsx,AppearanceSection.tsx,PasswordSection.tsx,DevicesSection.tsx}
  src/config.ts
scripts/{generate-brand-assets.mjs}
docker/{nginx.conf}
docs/{openapi.json}
README.md
```

---

### Task 1: Monorepo, contratos, tema por defecto y API mínima con `/health`

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `.gitignore` (añadir `.env`, `uploads/`, `coverage/`, `apps/api/dist/`, `apps/mobile/.expo/`, `apps/mobile/dist/`)
- Create: `theme.json`, `packages/contracts/{package.json,tsconfig.json,src/index.ts,src/theme.ts}`
- Create: `apps/api/{package.json,tsconfig.json,tsconfig.build.json,nest-cli.json,jest.config.js,test/jest-e2e.json}`
- Create: `apps/api/src/{main.ts,app.module.ts,app.setup.ts}`, `src/config/{env.ts,config.module.ts}`, `src/common/{app-exception.ts,all-exceptions.filter.ts}`, `src/health/{health.controller.ts,health.module.ts}`, `src/database/database.module.ts`
- Test: `apps/api/test/health.e2e-spec.ts`

**Interfaces:**
- Consumes: nada previo.
- Produces: `ThemeDefinition`, `ThemeColors`, `ColorScheme`, `LocalizedText` en `@josetev/contracts`; `AppException(code: string, status: number, message: string, details?: unknown)`; `configureApp(app: NestFastifyApplication): Promise<void>`; `GET /api/v1/health`; `NestFastifyApplication` con prefijo `api/v1`, cookies, helmet, CORS y ValidationPipe global.

- [ ] **Step 1: Crear la estructura del monorepo y contratos**

`package.json` raíz con `"private": true`, `"workspaces": ["apps/*", "packages/*"]` y scripts:

```json
{
  "build": "npm run build -w @josetev/contracts && npm run build -w @josetev/api",
  "test": "npm run build -w @josetev/contracts && npm run test -w @josetev/api",
  "test:e2e": "npm run build -w @josetev/contracts && npm run test:e2e -w @josetev/api",
  "typecheck": "npm run build -w @josetev/contracts && npm run typecheck -w @josetev/api && npm run typecheck -w @josetev/mobile",
  "dev:api": "npm run start:dev -w @josetev/api",
  "dev:mobile": "npm run start -w @josetev/mobile",
  "seed": "npm run seed -w @josetev/api"
}
```

`packages/contracts/package.json`: nombre `@josetev/contracts`, `main: dist/index.js`, `types: dist/index.d.ts`, scripts `build: tsc -p tsconfig.json` y `typecheck: tsc -p tsconfig.json --noEmit`. `tsconfig.json` con `declaration: true`, `outDir: dist`, `rootDir: src`, `module: commonjs`, `target: ES2022`, `strict: true`.

`theme.json` raíz: estructura y valores exactos:

```json
{
  "version": 1,
  "brand": { "name": "JoseteV", "logo": "/brand/josetev-logo.svg", "logoMark": "/brand/josetev-logo.svg", "favicon": "/brand/favicon.png" },
  "login": {
    "tagline": { "es": "Tu televisión, a tu manera.", "en": "Your TV, your way." },
    "title": { "es": "Todo tu entretenimiento, en un solo lugar.", "en": "All your entertainment, in one place." },
    "background": { "type": "gradient", "colors": ["#070B18", "#1B1250", "#0A3B45"], "imageUrl": null, "videoUrl": null, "posterUrl": null }
  },
  "fonts": { "heading": "Sora", "body": "Inter", "scale": 1 },
  "radii": { "sm": 8, "md": 12, "lg": 18, "xl": 26, "pill": 999 },
  "defaultScheme": "dark",
  "supportedSchemes": ["dark", "light"],
  "colorSchemes": {
    "dark": { "bg": "#070B18", "surface": "#0F162C", "surface2": "#18213F", "border": "#2B3559", "text": "#F4F6FF", "textMuted": "#A9B3D4", "primary": "#6C4DFF", "onPrimary": "#FFFFFF", "primaryText": "#A99CFF", "accent": "#2EE6C5", "onAccent": "#04231F", "danger": "#FF5C7A", "success": "#3DDC97", "warning": "#FFC857", "focus": "#8BE9FF", "gold": "#F6C453" },
    "light": { "bg": "#F5F6FB", "surface": "#FFFFFF", "surface2": "#EEF1F9", "border": "#D5DBEB", "text": "#10172D", "textMuted": "#556080", "primary": "#5A3FF0", "onPrimary": "#FFFFFF", "primaryText": "#5A3FF0", "accent": "#0B7A6C", "onAccent": "#FFFFFF", "danger": "#C62B4A", "success": "#0E7A55", "warning": "#9A6400", "focus": "#2F5BFF", "gold": "#F6C453" }
  }
}
```

`packages/contracts/src/theme.ts` define `ColorScheme`, `LocalizedText`, `ThemeColors` (las 16 claves de color), `ThemeBackground`, `ThemeDefinition` (espejo exacto del JSON). `src/index.ts` reexporta.

- [ ] **Step 2: Scaffold de la API y test e2e de health que falla**

Dependencias API: `@nestjs/common @nestjs/core @nestjs/platform-fastify @nestjs/config @nestjs/mongoose @nestjs/jwt @nestjs/throttler @nestjs/swagger @nestjs/schedule mongoose fastify @fastify/cookie @fastify/helmet @fastify/cors class-validator class-transformer reflect-metadata rxjs argon2 nodemailer cron-parser`; dev: `@nestjs/cli @nestjs/testing @swc/jest jest @types/jest supertest @types/supertest mongodb-memory-server typescript @types/node`. Scripts: `build: nest build`, `start:dev: nest start --watch`, `start:prod: node dist/main.js`, `test: jest --runInBand`, `test:e2e: jest --config test/jest-e2e.json --runInBand`, `typecheck: tsc -p tsconfig.json --noEmit`.

`test/health.e2e-spec.ts`:

```ts
it('GET /api/v1/health responde ok con la base conectada', async () => {
  const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
  expect(res.body).toMatchObject({ status: 'ok', db: 'up' });
  expect(typeof res.body.version).toBe('string');
});
```

El helper de test arranca `MongoMemoryServer`, fija `MONGODB_URI`, `JWT_ACCESS_SECRET` (32+ chars), `ENCRYPTION_KEY` (64 hex), `THEME_FILE` (ruta al `theme.json` raíz) y `DEV_EXPOSE_AUTH_TOKENS=true` antes de crear la app; usa `Test.createTestingModule({ imports: [AppModule] })`, `createNestApplication<NestFastifyApplication>(new FastifyAdapter())`, `configureApp(app)`, `app.init()`.

- [ ] **Step 3: Ejecutar el test y verificar que falla**

Run: `npm run test:e2e -w @josetev/api -- health`
Expected: FAIL (módulo/ruta health inexistente o conexión).

- [ ] **Step 4: Implementar config, bootstrap y health**

`src/config/env.ts` valida y normaliza variables: `NODE_ENV`, `PORT` (3000), `HOST` (0.0.0.0), `MONGODB_URI` (requerida), `REDIS_URL` (opcional), `JWT_ACCESS_SECRET` (mín. 32), `ENCRYPTION_KEY` (64 hex o base64 de 32 bytes), `CORS_ORIGINS` (lista separada por comas; default `http://localhost:8081,http://localhost:8080`), `WEB_PUBLIC_URL` (`http://localhost:8081`), `THEME_FILE` (opcional; buscar `./theme.json` y `../../theme.json`), `UPLOAD_DIR` (`./uploads`), `DEV_EXPOSE_AUTH_TOKENS` (`false`), `SEED_ON_START` (`false`), `SEED_ADMIN_EMAIL` (`admin@josetev.local`), `SEED_ADMIN_PASSWORD` (`Admin1234!`), `SEED_DEMO_EMAIL` (`demo@josetev.local`), `SEED_DEMO_PASSWORD` (`Demo1234!`), `APP_VERSION` (versión de `package.json`, `0.1.0`). Si falta una requerida o es inválida, lanzar error al arrancar con mensaje claro.

`src/app.setup.ts`:

```ts
export async function configureApp(app: NestFastifyApplication): Promise<void> {
  app.setGlobalPrefix('api/v1');
  await app.register(cookie);
  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } });
  app.enableCors({ origin: corsOrigins, credentials: true, allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Client-Platform'], methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, exceptionFactory: (errors) => new AppException('VALIDATION_ERROR', 400, 'Datos inválidos', flattenErrors(errors)) }));
  app.useGlobalFilters(new AllExceptionsFilter());
}
```

`AllExceptionsFilter` produce `{ statusCode, code, message, details? }`; `AppException` conserva su `code`; errores de Mongo duplicado -> 409 `CONFLICT`; no `HttpException` -> 500 `INTERNAL_ERROR` sin stack al cliente. `HealthController` (`@Public()` se añadirá en Task 3; de momento sin guard) comprueba `connection.readyState === 1`; si no, 503 `{ status: 'error', db: 'down' }`.

`DatabaseModule`: `MongooseModule.forRootAsync` usando `env.mongoUri`; `autoIndex: true` salvo producción (allí `autoIndex` también para demo/tests; mantener `true` en Fase 1). `main.ts`: crear app, `configureApp`, `app.listen(port, host)`.

- [ ] **Step 5: Ejecutar tests y build**

Run: `npm run build -w @josetev/contracts; npm run test:e2e -w @josetev/api -- health; npm run build -w @josetev/api`
Expected: PASS y build sin errores.

- [ ] **Step 6: Commit**

```bash
git add package.json tsconfig.base.json .gitignore theme.json packages/contracts apps/api
git commit -m "chore: scaffold monorepo, contracts, theme defaults and API health"
```

---

### Task 2: Cifrado, caché, settings, auditoría, tema y bootstrap público

**Files:**
- Create: `apps/api/src/common/{encryption.service.ts,cache.service.ts}`, `src/settings/{settings.defaults.ts,settings.schema.ts,settings.service.ts,settings.module.ts}`, `src/theme/{theme.schema.ts,theme.validation.ts,theme.service.ts,theme.module.ts}`, `src/audit/{audit.schema.ts,audit.service.ts,audit.module.ts}`, `src/public/{public.controller.ts,public.module.ts}`
- Modify: `src/app.module.ts`
- Test: `src/common/encryption.service.spec.ts`, `src/theme/theme.validation.spec.ts`, `test/bootstrap.e2e-spec.ts`

**Interfaces:**
- Consumes: `ThemeDefinition` de `@josetev/contracts`, `AppException`.
- Produces:
  - `EncryptionService.encrypt(plain: string): string` / `decrypt(payload: string): string`; formato `enc:v1:<iv_b64url>:<tag_b64url>:<cipher_b64url>`.
  - `CacheService.get<T>(key: string): Promise<T | null>`, `set(key: string, value: unknown, ttlSeconds: number): Promise<void>`, `del(key: string): Promise<void>`; Redis si `REDIS_URL` está definido y conecta, si no `Map` en memoria con expiración.
  - `SettingsService.getGlobal(): Promise<GlobalSettings>` (cacheado en memoria 5 s; defaults fusionados), `updateGlobal(patch: DeepPartial<GlobalSettings>): Promise<GlobalSettings>`.
  - `ThemeService.getEffectiveTheme(): Promise<ThemeDefinition>`, `getOverride(): Promise<DeepPartial<ThemeDefinition> | null>`, `setOverride(override: DeepPartial<ThemeDefinition>): Promise<ThemeDefinition>`, `resetOverride(): Promise<ThemeDefinition>`, `validateTheme(candidate: ThemeDefinition): void`.
  - `AuditService.log(entry: AuditEntry): Promise<void>` con `AuditEntry = { actorId?: string; actorRole?: string; action: string; entityType: string; entityId?: string; changes?: unknown; ip?: string; userAgent?: string }`.
  - `GET /api/v1/public/bootstrap` → `BootstrapResponseDto` (ver abajo).

`GlobalSettings` defaults: `registrationMode: 'open'`, `requireEmailVerification: true`, `defaultMaxDevices: 3`, `accessTokenTtlSeconds: 900`, `refreshTtlDays: 30`, `refreshTtlHoursShort: 12`, `maxLoginAttempts: 5`, `lockoutMinutes: 15`, `maintenance: { enabled: false, message: '' }`, `tmdb: { apiKeyEncrypted: null }`, `smtp: { host: '', port: 587, secure: false, user: '', passwordEncrypted: null, from: 'JoseteV <no-reply@josetev.local>' }`.

`BootstrapResponseDto` (en `packages/contracts/src/bootstrap.ts`):

```ts
{
  app: { name: string; version: string; apiVersion: string };
  theme: ThemeDefinition;
  registration: { mode: 'open' | 'invite' | 'approval'; requiresEmailVerification: boolean; requiresInvite: boolean; requiresApproval: boolean };
  maintenance: { enabled: boolean; message: string };
  locales: ['es', 'en'];
  features: { tmdb: boolean; addons: boolean; live: boolean; epg: boolean; vod: boolean };
}
```

En Fase 1 `features` = `{ tmdb: false, addons: false, live: false, epg: false, vod: false }`; las fases siguientes los activan.

- [ ] **Step 1: Escribir tests que fallan**

`encryption.service.spec.ts`: clave hex válida de 64 caracteres; `decrypt(encrypt('hola ñ')) === 'hola ñ'`; dos cifrados difieren; alterar un carácter del ciphertext lanza; clave inválida lanza en constructor.

`theme.validation.spec.ts` (sin BD, con `defaultTheme = JSON.parse(readFileSync('../../theme.json'))`):
- default válido (no lanza).
- `colorSchemes.dark.primary = 'rojo'` lanza `INVALID_THEME`.
- `colorSchemes.dark.onPrimary = '#6C4DFF'` (contraste 1:1) lanza con detalle de `primary/onPrimary`.
- `fonts.heading = 'Comic Sans MS'` lanza.
- `login.background.imageUrl = 'javascript:alert(1)'` lanza; `/uploads/a.png` y `https://cdn.example/a.jpg` son válidos.
- `fonts.scale = 2` lanza; `1.1` es válido.

`bootstrap.e2e-spec.ts`:

```ts
it('devuelve tema por defecto, versión y modo de registro', async () => {
  const res = await request(app.getHttpServer()).get('/api/v1/public/bootstrap').expect(200);
  expect(res.body.app.name).toBe('JoseteV');
  expect(res.body.app.version).toBe('0.1.0');
  expect(res.body.theme.colorSchemes.dark.primary).toBe('#6C4DFF');
  expect(res.body.registration).toEqual({ mode: 'open', requiresEmailVerification: true, requiresInvite: false, requiresApproval: false });
  expect(res.body.features.live).toBe(false);
});
```

- [ ] **Step 2: Ejecutar y verificar fallo**

Run: `npm run test -w @josetev/api -- encryption theme.validation; npm run test:e2e -w @josetev/api -- bootstrap`
Expected: FAIL.

- [ ] **Step 3: Implementar servicios y endpoints**

`theme.validation.ts` valida: `brand.name` 1–40 chars; hex `/^#[0-9A-Fa-f]{6}$/` en todos los colores; `fonts.heading`/`body` en `['Sora','Inter']`; `fonts.scale` entre 0.9 y 1.15; `radii` enteros 0–999; `defaultScheme` en `supportedSchemes`; URLs de tema vacías/null, `https?://`, `/uploads/` o `/brand/` (rechazar `javascript:`, `data:` y `//`); contrastes WCAG >= 4.5 para `text/bg`, `textMuted/bg`, `text/surface`, `surface2/text`, `onPrimary/primary`, `onAccent/accent`, `primaryText/bg`, `primaryText/surface`; `focus/bg` >= 3.0. Lanza `AppException('INVALID_THEME', 400, 'Tema inválido', errores)`.

`ThemeService`: lee `theme.json` una vez; override en colección `themes` `{ key: 'default', override }`; `setOverride` hace merge profundo de objetos (arrays se reemplazan), valida el resultado completo, guarda override y devuelve el efectivo. `getEffectiveTheme` usa `CacheService` con clave `theme:default:effective` TTL 60 s e invalida al guardar/resetear.

`PublicController` (`@Controller('public')`, ruta `@Get('bootstrap')`): usa `ThemeService`, `SettingsService`, `ConfigService`; `features` según flags de entorno `FEATURE_TMDB` etc. (default `false`); `version` = `APP_VERSION`.

- [ ] **Step 4: Ejecutar tests**

Run: `npm run test -w @josetev/api -- encryption theme.validation; npm run test:e2e -w @josetev/api -- bootstrap`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/common apps/api/src/settings apps/api/src/theme apps/api/src/audit apps/api/src/public apps/api/src/app.module.ts apps/api/src/common/*.spec.ts apps/api/src/theme/*.spec.ts apps/api/test/bootstrap.e2e-spec.ts packages/contracts/src
git commit -m "feat(api): add encryption, settings, audit, theme service and public bootstrap"
```

---

### Task 3: Núcleo de autenticación (registro, verificación, login, refresh rotativo, logout, me)

**Files:**
- Create: `src/common/{decorators.ts,guards.ts}`, `src/auth/password.service.ts`, `src/auth/token.service.ts`, `src/auth/csrf.ts`, `src/auth/jwt.service.ts`, `src/auth/schemas/{user.schema.ts,session.schema.ts,login-attempt.schema.ts}`, `src/auth/auth.service.ts`, `src/auth/auth.controller.ts`, `src/auth/dto/*.ts`, `src/auth/guards/{auth.guard.ts,roles.guard.ts}`, `src/auth/auth.module.ts`, `src/users/{users.service.ts,users.controller.ts,users.module.ts,dto/*.ts}`, `src/mail/{email-outbox.schema.ts,mail.service.ts,mail.module.ts}`
- Modify: `src/app.module.ts`, `src/health/health.controller.ts`, `src/public/public.controller.ts` (`@Public()`), `src/app.setup.ts` (guards globales)
- Test: `src/auth/auth.service.spec.ts`, `test/auth.e2e-spec.ts`

**Interfaces:**
- Consumes: `EncryptionService`, `SettingsService`, `AuditService`, `CacheService`, `AppException`.
- Produces:
  - `PasswordService.hash(plain): Promise<string>`, `verify(hash, plain): Promise<boolean>`; Argon2id.
  - `JwtService.signAccess({ sub, sid, role, imp? }): Promise<{ token: string; expiresIn: number }>`, `verifyAccess(token): Promise<AccessPayload>`; reloj/TTL desde settings.
  - `TokenService.randomToken(bytes=48): string`, `sha256(value): string`.
  - `AuthService` métodos usados por controller: `register(dto, meta)`, `verifyEmail(token)`, `resendVerification(identifier)`, `login(dto, meta)`, `refresh({ refreshToken?, sessionCookie?, csrfValid }, meta)`, `logout(...)`, `me(userId)`, `changePassword(userId, sessionId, dto)`, `listSessions(userId, currentSessionId)`, `revokeSession(userId, sessionId)`, `logoutAll(userId)`.
  - `@Public()`, `@Roles(...roles)`, `@CurrentUser()`; `AuthGuard` global (valida Bearer, sesión activa, usuario activo y no caducado, refresca `req.user` con rol de BD); `RolesGuard` global.
  - Endpoints: `POST /auth/register`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `GET/PATCH /auth/me`, `POST /auth/change-password`, `GET /auth/sessions`, `DELETE /auth/sessions/:id`, `POST /auth/logout-all`.
  - `MailService.send({ to, subject, template, data, locale? }): Promise<{ outboxId: string }>`; plantillas `verify-email`, `reset-password`, `password-changed`; sin SMTP configurado y con `DEV_EXPOSE_AUTH_TOKENS=true` guarda en `emailoutbox` con `status:'logged'`; sin SMTP y sin flag lanza `AppException('MAIL_NOT_CONFIGURED', 503, ...)`.

**Modelo `User`:** `email` (lowercase, unique), `username` (lowercase, unique, 3–24 `[a-z0-9_.-]`), `passwordHash`, `role` (`user|support|admin`, default `user`), `status` (`pending_verification|pending_approval|active|suspended|banned`), `emailVerifiedAt: Date|null`, `emailVerificationTokenHash`, `emailVerificationExpiresAt`, `passwordResetTokenHash`, `passwordResetExpiresAt`, `mustChangePassword`, `expiresAt: Date|null`, `maxDevices: number|null`, `locale: 'es'|'en'`, `avatarUrl: string|null`, `parentalControl: { enabled: boolean; pinHash: string|null; maxRating: number }`, `inviteCodeId: ObjectId|null`, `createdBy: ObjectId|null`, timestamps. `toPublicUser(doc): PublicUserDto`.

**Modelo `Session`:** `userId`, `slot` (int), `refreshTokenHash`, `usedRefreshTokenHashes: string[]`, `familyId`, `deviceId`, `deviceName`, `deviceType` (`web|android|ios|tv`), `userAgent`, `ip`, `rememberMe`, `lastActiveAt`, `expiresAt`, `revokedAt: Date|null`, `revokedReason: string|null`, `impersonatedBy: ObjectId|null`, `adminSessionId: ObjectId|null`, timestamps. Índice único parcial `{ userId: 1, slot: 1 }` con `partialFilterExpression: { revokedAt: null }`. Refresh token con formato `${sessionId}.${secret}`.

**Modelo `LoginAttempt`:** `key` único (sha256 de `identifierNormalizado|ip`), `count`, `lockUntil`, `expiresAt` con índice TTL.

**Web vs nativo:** cabecera `X-Client-Platform: native` => tokens en cuerpo JSON, sin cookies, sin CSRF. Cualquier otro valor => modo web: `refreshToken` nunca en el cuerpo; cookies `jv_rt` (httpOnly, sameSite `lax`, secure si producción, path `/api/v1/auth`, maxAge según rememberMe) y `jv_csrf` (no httpOnly, path `/`, mismo maxAge); respuesta incluye `csrfToken`. `POST /auth/refresh` y `/auth/logout` en web exigen `X-CSRF-Token` igual a cookie `jv_csrf`; si no, 403 `CSRF_INVALID`. El login web no exige CSRF. Access token siempre en cuerpo `accessToken`; nunca en cookie.

- [ ] **Step 1: Tests unitarios y e2e que fallan**

`auth.service.spec.ts` (unidad, con mocks o MongoMemory): hash Argon2 verify true/false; `allocateSlot` libera sesiones caducadas; hash de refresh no aparece en claro en BD.

`test/auth.e2e-spec.ts` (modo web con `request.agent` y modo nativo con header), casos mínimos:

```ts
it('registro abierto → verificación → login → me', async () => {
  const reg = await agent.post('/api/v1/auth/register').send({ email: 'Ana@Example.com', username: 'ana', password: 'Password1' }).expect(201);
  expect(reg.body.user.status).toBe('pending_verification');
  expect(reg.body.user).not.toHaveProperty('passwordHash');
  const token = new URL(reg.body.devVerificationUrl).searchParams.get('token');
  await agent.post('/api/v1/auth/verify-email').send({ token }).expect(200);
  const login = await agent.post('/api/v1/auth/login').send({ identifier: 'ANA@example.com', password: 'Password1', rememberMe: true }).expect(200);
  expect(login.body.accessToken).toBeTruthy();
  expect(login.body.refreshToken).toBeUndefined();
  expect(login.headers['set-cookie'].join(';')).toContain('jv_rt=');
  const me = await agent.get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.accessToken}`).expect(200);
  expect(me.body).toMatchObject({ email: 'ana@example.com', username: 'ana', role: 'user', status: 'active' });
});
```

Más casos: login inválido 401 `INVALID_CREDENTIALS`; usuario no verificado 403 `EMAIL_NOT_VERIFIED`; refresh web sin CSRF 403 y con CSRF 200; refresh rota (el nuevo funciona, el anterior devuelve 401 `REFRESH_REUSE` y revoca la sesión); logout revoca; access token de sesión revocada da 401; bloqueo tras 5 fallos devuelve 429 `ACCOUNT_LOCKED`; límite de dispositivos (maxDevices=2) tercer login 403 `DEVICE_LIMIT_REACHED`; cerrar sesión remota libera slot; cambio de contraseña revoca otras sesiones; `PATCH /auth/me` cambia locale; usuario A no puede borrar sesión de B (404). Modo nativo: login devuelve `refreshToken`, refresh con cuerpo funciona sin cookies, logout con refreshToken.

- [ ] **Step 2: Ejecutar y verificar fallo**

Run: `npm run test -w @josetev/api -- auth.service; npm run test:e2e -w @josetev/api -- auth.e2e`
Expected: FAIL.

- [ ] **Step 3: Implementar modelos, servicios, guards, controller y DTOs**

Reglas concretas:
- Registro: validar modo `open` (en Task 4 se añaden `invite`/`approval`); comprobar email/username únicos (409 `EMAIL_TAKEN` / `USERNAME_TAKEN`); hash Argon2id; si `requireEmailVerification`: status `pending_verification`, crear token aleatorio 32 bytes, guardar SHA-256 y expiry 24 h, enviar email; respuesta `{ user, requiresEmailVerification: true, devVerificationUrl? }`. Si no requiere verificación: `emailVerifiedAt=now`, status `active`.
- `devVerificationUrl`/`devResetUrl` solo se incluyen si `DEV_EXPOSE_AUTH_TOKENS=true` y `NODE_ENV !== 'production'`; URL base `WEB_PUBLIC_URL` + `/verify-email?token=...` o `/reset-password?token=...`.
- Login: normalizar identificador (email lowercase o username lowercase); lockout: clave `sha256(identifier|ip)`, si `lockUntil > now` → 429 `ACCOUNT_LOCKED` con `details.retryAfterSeconds`; buscar usuario por email o username; si no existe o contraseña no coincide → registrar fallo y 401 `INVALID_CREDENTIALS` (mismo mensaje); si `status === 'pending_verification'` → 403 `EMAIL_NOT_VERIFIED`; `pending_approval` → 403 `ACCOUNT_PENDING_APPROVAL`; `suspended`/`banned` → 403 `ACCOUNT_SUSPENDED`/`ACCOUNT_BANNED`; `expiresAt` vencido → 403 `ACCOUNT_EXPIRED`. En éxito borrar intento, asignar slot (maxDevices = `user.maxDevices ?? settings.defaultMaxDevices`), crear sesión con `expiresAt = now + (rememberMe ? refreshTtlDays : refreshTtlHoursShort)`; firmar access. Si no hay slot → 403 `DEVICE_LIMIT_REACHED` con `details.activeSessions`. Al crear sesión, si hay colisión de índice único E11000, reintentar siguiente slot (máx. `maxDevices` intentos). Respuesta `LoginResponseDto`: `{ user, accessToken, expiresIn, csrfToken? (web), refreshToken? (native) }`.
- Refresh: resolver token (cookie web o body nativo); parsear `sessionId.secret`; buscar sesión; si no existe/revocada/caducada → 401 `INVALID_REFRESH`; si `sha256(secret) === refreshTokenHash`: `findOneAndUpdate` condicional al hash actual con `$set` nuevo hash/lastActiveAt y `$push` del hash usado a `usedRefreshTokenHashes` con `$slice: -64`; si la actualización no afecta a 1 documento → 401 `INVALID_REFRESH`; si el hash está en `usedRefreshTokenHashes` → revocar sesión (`refresh_reuse`) y 401 `REFRESH_REUSE`; si no → 401 `INVALID_REFRESH`. Verificar usuario activo/no caducado; emitir nuevo access y nuevo refresh (rotación). Mantener `expiresAt` y `rememberMe`.
- Logout: revocar la sesión del refresh presentado (si existe); en web limpiar cookies; siempre 200 `{ ok: true }`.
- `AuthGuard`: leer `Authorization: Bearer`; verificar JWT (401 `TOKEN_INVALID`/`TOKEN_EXPIRED`); buscar sesión activa no caducada; buscar usuario activo no caducado; si falla 401 `SESSION_REVOKED`/`ACCOUNT_DISABLED`; asignar `req.user = { id, email, username, role, sessionId, impersonatedBy }`; los endpoints `@Public()` se saltan. Aplicar `AuthGuard` y `RolesGuard` como `APP_GUARD` DESPUÉS de `ThrottlerGuard`.
- `logout-all`: revocar todas las sesiones activas del usuario (incluida la actual), 200 `{ ok: true, revoked }`.
- Sesiones: `GET /auth/sessions` devuelve `{ items: [{ id, deviceName, deviceType, ip, userAgent, current, createdAt, lastActiveAt, expiresAt }] }`; `DELETE /auth/sessions/:id` solo del propio usuario y no la actual (400 `CANNOT_REVOKE_CURRENT`); 404 si no es suya.
- `PATCH /auth/me`: cambia `username` (si viene; unicidad 409) y `locale` (`es|en`).
- `changePassword`: verifica actual (401 `INVALID_CURRENT_PASSWORD` si no); valida política; actualiza hash; revoca todas las sesiones excepto la actual; `mustChangePassword=false`; envía email `password-changed` best-effort.
- Throttler: `ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }])`; login 10/min, register 5/min, forgot/reset/verify/resend 5/min con `@Throttle`. `ThrottlerGuard` global primero.
- Cookies: helper `setAuthCookies(reply, refreshToken, maxAgeMs, csrfToken)` y `clearAuthCookies(reply)`.

- [ ] **Step 4: Ejecutar tests**

Run: `npm run test -w @josetev/api -- auth.service; npm run test:e2e -w @josetev/api -- auth.e2e`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src packages/contracts/src
git commit -m "feat(api): add session-based authentication with rotating refresh tokens"
```

---

### Task 4: Modos de registro, recuperación de contraseña, admin de ajustes/apariencia/invitaciones y RBAC

**Files:**
- Create: `src/auth/schemas/invite-code.schema.ts`, `src/auth/invite-codes.service.ts`, `src/admin/{admin-settings.controller.ts,admin-appearance.controller.ts,admin-invites.controller.ts,admin.module.ts}`, `src/auth/dto/forgot-password.dto.ts`, `src/auth/dto/reset-password.dto.ts`
- Modify: `src/auth/auth.service.ts`, `src/auth/auth.controller.ts`, `src/auth/auth.module.ts`, `src/settings/settings.service.ts`, `src/theme/theme.service.ts`
- Test: `test/registration-modes.e2e-spec.ts`, `test/admin.e2e-spec.ts`

**Interfaces:**
- Consumes: auth core, `SettingsService`, `ThemeService`, `AuditService`, `@Roles`.
- Produces:
  - `InviteCodesService.create({ code?, maxUses?, expiresAt?, note? }, actor)`, `list()`, `revoke(id, actor)`, `consume(code): Promise<InviteCode>` (átomico), `release(codeId)`.
  - `POST /auth/forgot-password { email }` → `{ ok: true, devResetUrl? }`; `POST /auth/reset-password { token, password }` → `{ ok: true }`.
  - `@Roles('admin','support')` en `/admin/*`; escritura de settings/appearance/invites solo `admin` (support recibe 403). En Fase 1 no hay más roles de admin.
  - `GET /admin/settings` → `{ settings: GlobalSettingsDto }` con secretos enmascarados (`hasTmdbKey: boolean`, SMTP `hasPassword: boolean`, nunca valores cifrados); `PATCH /admin/settings` acepta `{ registrationMode?, requireEmailVerification?, defaultMaxDevices?, accessTokenTtlSeconds?, refreshTtlDays?, refreshTtlHoursShort?, maxLoginAttempts?, lockoutMinutes?, maintenance? }`; valida rangos (`defaultMaxDevices` 1–20, `accessTokenTtlSeconds` 60–3600, `refreshTtlDays` 1–90, `refreshTtlHoursShort` 1–72, `maxLoginAttempts` 3–20, `lockoutMinutes` 1–120).
  - `GET /admin/appearance` → `{ theme: ThemeDefinitionDto; override: ThemeOverrideDto | null; defaults: ThemeDefinitionDto }`; `PUT /admin/appearance` body `{ override: DeepPartial<ThemeDefinition> }` (validación profunda) → `{ theme: ThemeDefinitionDto }`; `DELETE /admin/appearance` → `{ theme: ThemeDefinitionDto }`. Todas las mutaciones registran `AuditLog` (`settings.update`, `appearance.update`, `appearance.reset`, `invite.create`, `invite.revoke`).
  - `POST /admin/invites` body `{ code?: string; maxUses?: number; expiresAt?: string; note?: string }`; si no hay `code`, generar 8 chars `[A-Z2-9]` únicos; `GET /admin/invites`; `DELETE /admin/invites/:id`.

Reglas:
- Registro con `registrationMode === 'invite'`: `inviteCode` obligatorio (400 `INVITE_REQUIRED` si falta); `InviteCodesService.consume` con `findOneAndUpdate({ code: normalizedUpper, active: true, $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }], $expr: { $lt: ['$usedCount', '$maxUses'] } }, { $inc: { usedCount: 1 } })`; si null → 400 `INVITE_INVALID`; si después falla la creación del usuario (email duplicado, etc.) llamar `release(codeId)` (`$inc: { usedCount: -1 }`). Guardar `inviteCodeId` en el usuario.
- `registrationMode === 'approval'`: tras registro el estado es `pending_approval` si no requiere verificación, o `pending_verification` y al verificar email pasa a `pending_approval`; nunca `active` automáticamente. `approval` no exige código de invitación.
- `forgot-password`: siempre 200 `{ ok: true }` con el mismo mensaje; si el usuario existe y está `active`, crear token 32 bytes (hash SHA-256, expiry 30 min) y enviar email; en dev incluir `devResetUrl`. Si `MAIL_NOT_CONFIGURED` en producción, 503. No revelar existencia.
- `reset-password`: token válido y no expirado (400 `RESET_TOKEN_INVALID`); actualizar hash, limpiar token, `mustChangePassword=false`, revocar todas las sesiones del usuario. No iniciar sesión automáticamente.
- `requireEmailVerification=false` solo afecta a registros nuevos; usuarios existentes `pending_verification` siguen necesitando verificación o acción admin (admin vendrá en Fase 5).
- Settings: `JWT`/refresh TTL se leen en cada login/refresh desde `SettingsService.getGlobal()`; los cambios aplican sin reiniciar. `maintenance` se guarda pero su bloqueo de requests se implementa en Fase 5.
- Audit: en cada mutación admin guardar `actorId`, `actorRole`, `action`, `entityType`, `entityId`, `changes` (sin secretos), `ip`, `userAgent`.

- [ ] **Step 1: Escribir tests e2e que fallan**

`test/registration-modes.e2e-spec.ts` (el helper crea directamente usuarios `admin` y `support` activos con `hash` de Argon2 usando los modelos de la app, y hace login para obtener tokens; no depende del seed):
- Con `registrationMode='invite'`: registro sin código 400 `INVITE_REQUIRED`; con código inexistente 400 `INVITE_INVALID`; admin crea invite `maxUses:1`; registro con código 201; segundo registro con el mismo código 400 `INVITE_INVALID`; código caducado 400; registro fallido por email duplicado no consume el uso.
- Con `registrationMode='approval'`: registro + verificación → `status='pending_approval'`; login 403 `ACCOUNT_PENDING_APPROVAL`.
- `forgot-password` de email inexistente 200 sin `devResetUrl`; de usuario existente devuelve `devResetUrl`; reset con nueva contraseña funciona; el token no se puede reutilizar; las sesiones previas quedan revocadas.

`test/admin.e2e-spec.ts`:
- Usuario normal en `GET /api/v1/admin/settings` 403 `FORBIDDEN`; `support` puede `GET` pero `PATCH /admin/settings`, `PUT /admin/appearance` y `POST /admin/invites` dan 403.
- Admin `PATCH /admin/settings { registrationMode: 'approval', defaultMaxDevices: 4 }` 200 y `GET /public/bootstrap` refleja `registration.mode='approval'`; `GET /admin/settings` no contiene `apiKeyEncrypted` ni `passwordEncrypted`.
- Admin `PUT /admin/appearance` con override `{ brand: { name: 'JoseteV Test' }, colorSchemes: { dark: { primary: '#5A3FF0' } } }` (contraste con blanco 6.17:1) 200; `GET /public/bootstrap` devuelve `brand.name='JoseteV Test'` y `primary='#5A3FF0'`; `DELETE /admin/appearance` restaura `primary='#6C4DFF'`. Override inválido (`primary: '#FFFFFF'`) 400 `INVALID_THEME`.
- `AuditLog` contiene entradas `settings.update`, `appearance.update`, `appearance.reset`, `invite.create` con `actorId` del admin.

- [ ] **Step 2: Ejecutar y verificar fallo**

Run: `npm run test:e2e -w @josetev/api -- registration-modes admin.e2e`
Expected: FAIL.

- [ ] **Step 3: Implementar**

Implementar `InviteCode` (`code` único uppercase, `maxUses` default 1, `usedCount` default 0, `expiresAt: Date|null`, `active` default true, `note`, `createdBy`, timestamps), `InviteCodesService`, endpoints y lógica de modos en `AuthService.register`, forgot/reset, controllers admin y auditoría. `GlobalSettingsDto` con `@ApiProperty` en todos los campos; `PublicUserDto`, `ThemeDefinitionDto` y demás DTOs de respuesta con decoradores Swagger para que OpenAPI sea completo.

- [ ] **Step 4: Ejecutar tests**

Run: `npm run test -w @josetev/api; npm run test:e2e -w @josetev/api`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src apps/api/test packages/contracts/src
git commit -m "feat(api): add registration modes, password recovery and admin settings APIs"
```

---

### Task 5: Seed idempotente (admin, demo, invitación) y arranque con seed

**Files:**
- Create: `src/seed/{seed.data.ts,seed.service.ts,seed.module.ts}`
- Modify: `src/app.module.ts`, `src/main.ts` (o `onApplicationBootstrap` en `SeedService` cuando `SEED_ON_START=true`)
- Test: `src/seed/seed.service.spec.ts` (e2e de seed)

**Interfaces:**
- Consumes: modelos `User`, `InviteCode`, `SettingsService`; `PasswordService`.
- Produces: `SeedService.run(): Promise<{ adminEmail: string; demoEmail: string; createdAdmin: boolean; createdDemo: boolean; demoInviteCode: string }>`; ejecutable `node dist/seed.js` (script `seed` compila y ejecuta `dist/seed.js`); con `SEED_ON_START=true` se ejecuta al arrancar la API.

Datos: admin `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` (rol `admin`, `status:'active'`, email verificado, `maxDevices: 5`, locale `es`); demo `SEED_DEMO_EMAIL`/`SEED_DEMO_PASSWORD` (`user`, activo, verificado, `maxDevices: 3`); invitación `JOSETE-DEMO` (`maxUses: 100`, `active: true`, nota `Invitación de demo`). Idempotente: si el usuario existe no lo duplica ni cambia su contraseña; si la invitación existe no la duplica.

- [ ] **Step 1: Test de seed que falla**

`src/seed/seed.service.spec.ts` (e2e con MongoMemory + AppModule): `run()` dos veces devuelve la misma info; `countDocuments` de admin es 1 y de demo es 1; `PasswordService.verify(admin.passwordHash, 'Admin1234!') === true`; invitación `JOSETE-DEMO` única.

- [ ] **Step 2: Ejecutar y verificar fallo**

Run: `npm run test -w @josetev/api -- seed.service`
Expected: FAIL.

- [ ] **Step 3: Implementar**

`SeedService` usa `OnApplicationBootstrap` si `env.seedOnStart`; `SeedModule` importa `AuthModule`/`UsersModule` o los modelos necesarios. `src/seed.ts` crea `NestFactory.createApplicationContext(AppModule)`, llama `SeedService.run()`, imprime resumen sin contraseñas y cierra. `seed` script: `nest build && node dist/seed.js`. Añadir a `.env.example` las variables `SEED_*`.

- [ ] **Step 4: Ejecutar tests**

Run: `npm run test -w @josetev/api -- seed.service`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/seed apps/api/src/seed.ts apps/api/src/app.module.ts apps/api/.env.example
git commit -m "feat(api): add idempotent seed with admin, demo user and invite code"
```

---

### Task 6: OpenAPI, generación de contratos y artefactos de marca

**Files:**
- Create: `apps/api/src/scripts/export-openapi.ts`, `scripts/generate-brand-assets.mjs`, `apps/mobile/assets/brand/josetev-logo.svg`, `apps/mobile/assets/brand/josetev-mark.svg`, `apps/mobile/public/brand/josetev-logo.svg`, `apps/mobile/public/manifest.webmanifest`, `apps/mobile/public/sw.js`, `apps/mobile/public/index.html`, iconos PNG generados
- Modify: `packages/contracts/{package.json,src/index.ts}`, `apps/api/package.json` (script `openapi:export`), `package.json` (scripts `openapi`, `assets:generate`), `.gitignore`
- Generate: `docs/openapi.json`, `packages/contracts/src/generated.ts`, PNGs (`apps/mobile/assets/icon.png` 1024, `adaptive-icon.png` 1024, `splash.png` 1284×2778, `favicon.png` 64; `apps/mobile/public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png`; `apps/mobile/public/brand/favicon.png`).

**Interfaces:**
- Consumes: `AppModule`, `configureApp`, `THEME_FILE`, `WEB_PUBLIC_URL`.
- Produces: `docs/openapi.json` (OpenAPI 3.0, todas las rutas `/api/v1/...`); `packages/contracts/src/generated.ts` con `export interface paths`, `components`, `operations`; `packages/contracts/src/index.ts` reexporta `generated` y añade alias `export type ApiSchemas = components['schemas']`; `npm run openapi` regenera y compila contratos; `npm run assets:generate` regenera PNGs desde el SVG.

Logo provisional: SVG 512×512 con fondo redondeado `#6C4DFF`→`#2EE6C5` (degradado diagonal), pantalla/play estilizado y una “J” clara; el wordmark se compone en la app con texto Sora (“Josete” blanco + “V” turquesa). No usar camaleón ni rosa/negro. `scripts/generate-brand-assets.mjs` usa `sharp` (devDependency raíz) para rasterizar el SVG y generar iconos/favicon/splash; `@expo-google-fonts/sora` e `inter` se usan en runtime.

OpenAPI export: `export-openapi.ts` arranca `MongoMemoryServer` si `MONGODB_URI` no está definida, fija env por defecto (`JWT_ACCESS_SECRET`, `ENCRYPTION_KEY`, `THEME_FILE`), crea la app con `Test.createTestingModule` o `NestFactory.create`, llama `configureApp`, `SwaggerModule.createDocument` (título `JoseteV API`, versión `APP_VERSION`, bearer auth), escribe `docs/openapi.json` pretty-printed y cierra todo. `main.ts`/`app.setup.ts` deben exponer `buildOpenApiDocument(app)` para reutilizar la configuración de Swagger; en runtime Swagger UI en `/api/docs` y JSON en `/api/docs-json`.

- [ ] **Step 1: Implementar export y generar OpenAPI + contratos**

`packages/contracts/package.json` scripts: `"codegen": "openapi-typescript ../../docs/openapi.json -o src/generated.ts"`, `"build": "tsc -p tsconfig.json"`. Verificar que `docs/openapi.json` contiene `/api/v1/auth/login`, `/api/v1/public/bootstrap`, `/api/v1/admin/appearance` y los esquemas `LoginResponseDto`, `BootstrapResponseDto`, `ThemeDefinitionDto`, `PublicUserDto`.

- [ ] **Step 2: Generar assets y verificar salida**

Run: `npm run openapi; npm run assets:generate; npm run build -w @josetev/contracts`
Expected: `docs/openapi.json` existe y pesa > 5 KB; los PNG existen y `sharp(...).metadata()` devuelve las dimensiones esperadas.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/scripts docs/openapi.json packages/contracts scripts apps/mobile/assets apps/mobile/public package.json .gitignore
git commit -m "feat: export OpenAPI, generate shared API types and brand assets"
```

---

### Task 7: Scaffold Expo (móvil + web/PWA + Android TV), tema runtime, i18n y primitivas UI

**Files:**
- Create: `apps/mobile/{package.json,app.json,eas.json,tsconfig.json,babel.config.js,metro.config.js,expo-env.d.ts}`
- Create: `apps/mobile/src/theme/{resolve.ts,ThemeProvider.tsx,typography.ts}`, `src/i18n/{index.ts,es.ts,en.ts}`, `src/config.ts`, `src/components/ui/*` (lista en estructura), `src/app/_layout.tsx`, `src/app/index.tsx`, `src/app/+not-found.tsx`
- Test: `apps/mobile/src/theme/resolve.test.ts`, `apps/mobile/src/i18n/i18n.test.ts` (con `tsx`: `node --import tsx --test src/theme/resolve.test.ts src/i18n/i18n.test.ts`).

**Interfaces:**
- Consumes: `theme.json` raíz (import relativo `../../../../theme.json` desde `src/theme/resolve.ts`), `ThemeDefinition` de `@josetev/contracts`, `GET /api/v1/public/bootstrap`.
- Produces:
  - `apps/mobile/src/config.ts`: `API_BASE_URL` = `process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'android' ? 'http://10.0.2.2:3000/api/v1' : 'http://localhost:3000/api/v1')`; `API_ORIGIN` (sin `/api/v1`); `APP_VERSION` desde `Constants.expoConfig?.version ?? '0.1.0'`; helpers `resolveMediaUrl(path: string | null | undefined): string | null` (si empieza por `http(s)` tal cual; si empieza por `/` prefijar `API_ORIGIN`; si no, null).
  - `resolveTheme(base: ThemeDefinition, override: unknown): ThemeDefinition` (merge profundo; misma semántica que backend).
  - `ThemeProvider`: contexto `{ theme, colors, scheme, mode, setMode(mode: 'dark'|'light'|'system'), isDark, refreshTheme() }`; `useTheme()`; aplica en web `document.documentElement.style.setProperty('--jv-<token>', valor)` y `color-scheme`; modo persistido en AsyncStorage (`josetev.themeMode`, default `system` con fallback a `theme.defaultScheme`); fuente de tema: query bootstrap con `initialData` = tema por defecto y `refetch` al montar; si el bootstrap falla usa el default silenciosamente (sin bloquear login).
  - `I18nProvider`: `{ t, language, setLanguage(lang: 'es'|'en') }`; detecta idioma guardado en AsyncStorage (`josetev.language`) o `expo-localization` (`es` si empieza por `es`, si no `en`); `t(key, vars?)` con interpolación `{{var}}`; claves faltantes devuelven la clave.
  - `useFonts`: carga `Sora_600SemiBold`, `Sora_700Bold`, `Sora_800ExtraBold`, `Inter_400Regular`, `Inter_500Medium`, `Inter_600SemiBold`; familias `Sora`, `Inter`; `typography(theme)` devuelve escalas `display`, `h1`, `h2`, `h3`, `body`, `caption`, `label` multiplicadas por `fonts.scale`.
  - UI primitives con props tipadas y `testID`/`accessibilityLabel`: `Text` (`variant`, `color`, `align`), `Button` (`label`, `onPress`, `variant: 'primary'|'secondary'|'ghost'|'danger'`, `loading`, `disabled`, `icon?`), `TextField` (`label`, `value`, `onChangeText`, `error?`, `secureTextEntry?`, `autoComplete?`, `inputMode?`, `onSubmitEditing?`), `PasswordField` (TextField + toggle mostrar/ocultar con icono y accesibilidad), `Checkbox` (`checked`, `onChange`, `label`), `Card`, `Banner` (`kind: 'error'|'success'|'info'|'warning'`, `message`), `Skeleton` (pulso de opacidad), `Logo` (`size?`, `showWordmark?`: si `theme.brand.logo` es la ruta por defecto `/brand/josetev-logo.svg` renderiza `JoseteMark` SVG local; si es URL `/uploads/...` o `https://...` usa `Image` con `resolveMediaUrl`; wordmark `Text` Sora con “Josete” + “V” en acento), `Screen` (SafeArea + fondo), `ThemeToggle`, `LanguageToggle`.
  - `LoginBackdrop` en `src/features/auth/LoginBackdrop.tsx`: fondo según `theme.login.background`: `gradient` → `LinearGradient` + dos blobs animados (`Animated.loop` translate/scale, nativo y web); `image` → `ImageBackground`; `video` → `VideoView` de `expo-video` en bucle, muted, sin controles, con `contentFit="cover"` (si falla, cae al gradiente).

- [ ] **Step 1: Scaffold Expo SDK 58**

`apps/mobile/package.json`: `"main": "expo-router/entry"`, `"version": "0.1.0"`, `"react-native": "npm:react-native-tvos@0.89-stable"`. Instalar con `npx expo install` las versiones compatibles SDK 58: `expo expo-router expo-status-bar expo-linking expo-constants expo-font expo-splash-screen expo-secure-store expo-localization expo-video expo-linear-gradient expo-system-ui expo-image react-native-safe-area-context react-native-screens react-native-gesture-handler react-native-reanimated react-native-worklets react-native-web react-dom @expo/metro-runtime react-native-svg @expo/vector-icons @react-native-async-storage/async-storage`; y con npm: `@expo-google-fonts/sora @expo-google-fonts/inter @tanstack/react-query i18next react-i18next hls.js`; dev: `@react-native-tvos/config-tv typescript @types/react tsx`. Scripts: `"test": "node --import tsx --test src/theme/resolve.test.ts src/i18n/i18n.test.ts"`, `"typecheck": "tsc --noEmit"`, `"export:web": "expo export -p web"`. Verificar que `react-native-tvos@0.89-stable` sea la versión instalada (la doc de Expo SDK 58 lo indica).

`app.json`: `name: "JoseteV"`, `slug: "josetev"`, `scheme: "josetev"`, `version: "0.1.0"`, `orientation: "default"`, `userInterfaceStyle: "dark"`, `newArchEnabled: true`, `icon: "./assets/icon.png"`, `splash` con `assets/splash.png` fondo `#070B18`, `ios.bundleIdentifier: "com.josetev.app"`, `ios.supportsTablet: true`, `android.package: "com.josetev.app"`, `android.adaptiveIcon`, `web: { bundler: "metro", output: "single", favicon: "./assets/favicon.png" }`, `plugins`: `"expo-router"`, `"expo-font"`, `"expo-splash-screen"` (color `#070B18`, image), `["expo-video", { "supportsBackgroundPlayback": true, "supportsPictureInPicture": true }]`, `"@react-native-tvos/config-tv"`; `experiments.typedRoutes: false`. `eas.json` con perfiles `development`, `preview`, `production` y `development_tv`, `preview_tv`, `production_tv` con `env.EXPO_TV=1`. `metro.config.js`: `getDefaultConfig(__dirname)` de `expo/metro-config`; añadir la raíz del repo a `watchFolders` sin pisar los existentes (`config.watchFolders = Array.from(new Set([...(config.watchFolders ?? []), repoRoot]))`) para poder importar `theme.json` raíz. `babel.config.js`: `presets: ['babel-preset-expo']`. `tsconfig.json`: extiende `expo/tsconfig.base`, `strict: true`, paths `@/*: ["./src/*"]`; activar `resolveJsonModule: true` si la base no lo trae.

`src/app/_layout.tsx`: providers en orden `GestureHandlerRootView` → `SafeAreaProvider` → `QueryClientProvider` (cliente con `staleTime: 30_000`, `retry: 1`) → `ThemeProvider` → `I18nProvider` → `AuthProvider` (Task 8) → `Stack screenOptions={{ headerShown: false }}` + `StatusBar style="auto"`. Si las fuentes no cargan, mostrar splash/fondo `#070B18` (no bloquear para siempre: si error, continuar con fuentes del sistema). Ocultar splash con `SplashScreen.preventAutoHideAsync()` + `hideAsync()` al montar.

- [ ] **Step 2: Implementar tema, i18n, primitivas y PWA**

`public/index.html` (para `web.output: "single"`): `<html lang="es">`, meta theme-color `#070B18`, `<link rel="manifest" href="/manifest.webmanifest">`, `<link rel="icon" href="/brand/favicon.png">`, root `#root`, `#root { display:flex; min-height:100%; } html,body { background:#070B18; }` y registro de `/sw.js` si `'serviceWorker' in navigator && location.port !== '8081'` (se evita el dev server de Expo; en el export estático y en Docker sí se registra). `manifest.webmanifest`: name/short_name `JoseteV`, start_url `/`, display `standalone`, background_color `#070B18`, theme_color `#070B18`, icons 192/512/maskable. `sw.js`: cache `josetev-shell-v1`; `install` precachea `/`, `/manifest.webmanifest` y `/brand/favicon.png`; `fetch`: ignora métodos != GET, `/api/` y `/uploads/`; navegación network-first con fallback a `/`; assets same-origin cache-first. `public/sw.js` no debe cachear HLS.

Diccionarios `es.ts`/`en.ts` con todas las claves usadas en Fase 1 (auth, nav, common, settings, home). Lista mínima de claves: `common.appName, common.loading, common.retry, common.save, common.cancel, common.close, common.showPassword, common.hidePassword, common.language, common.spanish, common.english, common.theme, common.dark, common.light, common.system, auth.login.title, auth.login.subtitle, auth.login.identifier, auth.login.password, auth.login.remember, auth.login.forgot, auth.login.submit, auth.login.noAccount, auth.login.createAccount, auth.register.title, auth.register.email, auth.register.username, auth.register.password, auth.register.confirmPassword, auth.register.inviteCode, auth.register.submit, auth.register.haveAccount, auth.register.successVerify, auth.register.successApproval, auth.register.successActive, auth.register.devLink, auth.forgot.title, auth.forgot.submit, auth.forgot.sent, auth.forgot.back, auth.reset.title, auth.reset.submit, auth.reset.success, auth.verify.title, auth.verify.loading, auth.verify.success, auth.verify.error, auth.errors.INVALID_CREDENTIALS, auth.errors.EMAIL_NOT_VERIFIED, auth.errors.ACCOUNT_PENDING_APPROVAL, auth.errors.ACCOUNT_LOCKED, auth.errors.DEVICE_LIMIT_REACHED, auth.errors.VALIDATION_ERROR, auth.errors.GENERIC, nav.home, nav.live, nav.guide, nav.vod, nav.myList, nav.settings, nav.admin, nav.logout, home.welcome, home.tagline, home.comingSoon, home.liveTeaser, home.guideTeaser, home.vodTeaser, settings.title, settings.profile, settings.appearance, settings.password, settings.devices, settings.language, settings.logout, settings.currentPassword, settings.newPassword, settings.confirmPassword, settings.deviceCurrent, settings.revoke, settings.noDevices, settings.saved, settings.version, placeholder.phase2, placeholder.phase3, placeholder.phase4, placeholder.phase5. Las traducciones `en` deben ser reales (no copiar español).

`+not-found.tsx`: pantalla simple con enlace a `/`.

- [ ] **Step 3: Verificar tests, typecheck y export web**

`resolve.test.ts`: `resolveTheme(defaultTheme, { brand: { name: 'X' } })` conserva colores y cambia solo el nombre; `resolveTheme(defaultTheme, { colorSchemes: { dark: { primary: '#5A3FF0' } } })` conserva el resto de colores oscuros. `i18n.test.ts`: las claves de `es` existen todas en `en` y viceversa (mismo conjunto de claves); `t('auth.login.submit')` en `es` no es igual a la clave.

Run: `npm run build -w @josetev/contracts; npm run test -w @josetev/mobile; npm run typecheck -w @josetev/mobile; cd apps/mobile && npx expo export -p web`
Expected: tests PASS, sin errores de TypeScript; `apps/mobile/dist/index.html` generado con `manifest.webmanifest` y `sw.js` copiados; el bundle contiene `theme`/`JoseteV`. (Si `expo export` falla por `react-native-tvos` + web, documentar el error y resolver la incompatibilidad antes de continuar; no silenciar.)

- [ ] **Step 4: Commit**

```bash
git add apps/mobile package.json package-lock.json
git commit -m "feat(mobile): scaffold Expo app with theme provider, i18n, PWA shell and UI primitives"
```

---

### Task 8: Cliente API, AuthProvider, pantallas de autenticación y navegación protegida

**Files:**
- Create: `apps/mobile/src/api/{client.ts,types.ts,tokenStore.ts,tokenStore.web.ts,tokenStore.native.ts}`, `src/auth/AuthProvider.tsx`, `src/features/auth/{LoginScreen.tsx,RegisterScreen.tsx,ForgotPasswordScreen.tsx,ResetPasswordScreen.tsx,VerifyEmailScreen.tsx}`, `src/hooks/useBootstrap.ts` (o dentro de api)
- Create routes: `src/app/(auth)/_layout.tsx`, `login.tsx`, `register.tsx`, `forgot-password.tsx`, `reset-password.tsx`, `verify-email.tsx`
- Modify: `src/app/_layout.tsx`, `src/app/index.tsx`

**Interfaces:**
- Consumes: `ApiSchemas` generados (`LoginResponseDto`, `RefreshResponseDto`, `PublicUserDto`, `RegisterResponseDto`, `BootstrapResponseDto`), `API_BASE_URL`/`API_ORIGIN`, `ThemeProvider`, `I18nProvider`, UI primitives, `LoginBackdrop`.
- Produces:
  - `apiFetch<T>(path: string, options?: { method?, body?, auth?: boolean, headers? }): Promise<T>`: añade `Content-Type: application/json`, `Authorization: Bearer` si hay token, `X-Client-Platform` (`native` en iOS/Android/TV, `web` en web); en web añade `X-CSRF-Token` en POST/PATCH/PUT/DELETE leyendo `csrfToken` en memoria o cookie `jv_csrf`; `credentials: 'include'` en web; parsea errores `{ statusCode, code, message, details }` y lanza `ApiError` (`status`, `code`, `message`, `details`). En 401 con `auth !== false` y no ser endpoint de auth, ejecuta un único `refreshSession()` compartido (single-flight) y reintenta una vez; si falla, dispara `onAuthExpired`.
  - `AuthProvider` (`useAuth()`): `{ status: 'loading'|'authenticated'|'guest', user, login(input), register(input), logout(), logoutAll(), refresh(), updateProfile(patch), changePassword(input), sessions, loadSessions(), revokeSession(id), isImpersonating }`. Al montar: bootstrap de sesión (web: si `getCsrfToken()` existe —la cookie `jv_csrf` no es httpOnly—, `POST /auth/refresh` con cookie+CSRF; nativo: leer refresh de SecureStore y `POST /auth/refresh` con cuerpo); si falla → `guest`. `login` guarda refresh nativo en SecureStore si `rememberMe`; web confía en cookies. `logout` llama API (best-effort) y limpia estado.
  - `tokenStore.web.ts`: no guarda refresh; `getCsrfToken()` lee cookie `jv_csrf`; `setCsrfToken(token)` en cookie no httpOnly (`path=/; SameSite=Lax`); `getRefreshToken()` null. `tokenStore.native.ts`: `expo-secure-store` claves `josetev.refresh` (solo si rememberMe) y `josetev.deviceId` (UUID persistente); `tokenStore.ts` elige por `Platform.OS === 'web'`.
  - Pantallas: `LoginScreen` (split: izquierda `LoginBackdrop` con logo, título y lema del tema; derecha `Card` con formulario; versión `v{APP_VERSION}` abajo; checkbox “Recuérdame”; enlace a registro y recuperación; errores traducidos por `code`; si `user.mustChangePassword` redirige a ajustes), `RegisterScreen` (campos según bootstrap: inviteCode si `registration.requiresInvite`, aviso de aprobación si `requiresApproval`, mensaje de éxito con enlace de verificación en dev si `devVerificationUrl`, o mensaje según estado), `ForgotPasswordScreen`, `ResetPasswordScreen` (token de `useLocalSearchParams`), `VerifyEmailScreen` (llama `POST /auth/verify-email` al montar con token; estados loading/success/error; botón a login).
  - Rutas: `(auth)/_layout.tsx` redirige a `/(app)` si autenticado; `(app)/_layout.tsx` (Task 9) redirige a `/(auth)/login` si guest; `src/app/index.tsx` espera `status` y redirige a `/(app)` o `/(auth)/login`. Si `status==='loading'` mostrar pantalla de carga con logo y `Skeleton`.

Reglas UX: todos los inputs con `autoCapitalize="none"`, `autoCorrect={false}`, `textContentType`/`autoComplete` adecuados; submit con Enter (`onSubmitEditing`) y botón; estados `loading` deshabilitan; errores accesibles (`accessibilityLiveRegion="polite"` en Banner); navegación con `router.replace`; nunca mostrar detalles técnicos crudos. En web, `LoginScreen` usa layout de dos columnas cuando `width >= 900`, si no, una columna con cabecera de marca compacta.

- [ ] **Step 1: Implementar cliente, token stores y AuthProvider**

Cuidado con la recursión del refresh: `refreshSession` usa `apiFetch(..., { auth: false })` y un flag `isRefreshing` con promesa compartida; `apiFetch` solo intenta refresh si recibe 401, `auth !== false`, no es `/auth/refresh` ni `/auth/login`. Al hacer login web, guardar `csrfToken` de la respuesta; al hacer refresh web, actualizar `csrfToken`. Tras login/refresh, `AuthProvider` programa un refresh silencioso opcional (no obligatorio) o confía en el reintento 401.

- [ ] **Step 2: Implementar rutas y pantallas de auth**

`(auth)/_layout.tsx`: `Stack` con `headerShown: false`, animación fade; si `status==='authenticated'` `<Redirect href="/(app)" />`. `src/app/index.tsx`: `<Redirect href={status === 'authenticated' ? '/(app)' : '/(auth)/login'} />` cuando status != loading. En `src/app/(auth)/login.tsx` renderizar `LoginScreen`, etc.

- [ ] **Step 3: Verificar typecheck y export**

Run: `npm run build -w @josetev/contracts; npm run typecheck -w @josetev/mobile; cd apps/mobile && npx expo export -p web`
Expected: PASS; rutas `(auth)/login`, etc. incluidas en el bundle.

- [ ] **Step 4: Commit**

```bash
git add apps/mobile/src
git commit -m "feat(mobile): add API client, auth provider and login/register/recovery screens"
```

---

### Task 9: Shell de la app, Home provisional y Ajustes de usuario

**Files:**
- Create routes: `src/app/(app)/_layout.tsx`, `index.tsx`, `live.tsx`, `guide.tsx`, `vod.tsx`, `my-list.tsx`, `settings.tsx`
- Create: `src/components/layout/{AppShell.tsx,Sidebar.tsx,BottomTabs.tsx,AvatarMenu.tsx}`, `src/features/home/HomeScreen.tsx`, `src/features/home/PlaceholderScreen.tsx`, `src/features/settings/SettingsScreen.tsx`, `src/features/settings/{ProfileSection.tsx,AppearanceSection.tsx,PasswordSection.tsx,DevicesSection.tsx}`
- Modify: `src/i18n/{es.ts,en.ts}` si faltan claves.

**Interfaces:**
- Consumes: `useAuth`, `useTheme`, `useI18n`, UI primitives, `apiFetch`, `API_BASE_URL`, generated types (`PublicUserDto`, `SessionListDto`).
- Produces:
  - `AppShell`: en `width >= 1024 || Platform.isTV` sidebar fija izquierda de 248 px (logo arriba; nav: Inicio `/`, TV en directo `/live`, Guía `/guide`, Películas y series `/vod`, Mi lista `/my-list`; abajo `AvatarMenu` con username/rol, Ajustes `/settings`, Administración `/admin` solo si `role === 'admin' || role === 'support'`, Cerrar sesión); en móvil/tablet: top bar compacta con logo + `AvatarMenu` y `BottomTabs` fija inferior con 5 iconos (Inicio, Directo, Guía, VOD, Mi lista). `children` en `ScrollView`/`View` con fondo `colors.bg`; cada item de nav con `accessibilityRole="link"`, `accessibilityState={{ selected }}`, foco visible (borde `colors.focus`), iconos `Ionicons`.
  - `(app)/_layout.tsx`: si `status==='loading'` pantalla de carga; si `guest` `<Redirect href="/(auth)/login" />`; si autenticado `<AppShell><Slot /></AppShell>`; si `user.mustChangePassword` y ruta ≠ `/settings` redirigir a `/settings`.
  - `HomeScreen` (provisional Fase 1): saludo `home.welcome` con username; hero gradiente con título del tema (`theme.login.title`), tagline y CTA “Ver TV en directo” → `/live`; 3 tarjetas teaser (Directo, Guía, VOD) con icono, descripción `placeholder.phase2/3/4`; skeleton mientras carga bootstrap; diseño responsive (grid 1/3 columnas).
  - Placeholders `/live`, `/guide`, `/vod`, `/my-list`: `PlaceholderScreen` con icono, título de sección, texto “Disponible en Fase 2/3/4”, botón volver a Inicio. `/admin` no se enlaza en Fase 1 si no existe ruta: el enlace del avatar solo aparece en Fase 5 (dejar condicional `false` por ahora o crear placeholder `/admin` con aviso Fase 5). Crear `src/app/(app)/admin.tsx` con `PlaceholderScreen` “Panel de administración — Fase 5” para que el enlace funcione y esté protegido por rol en UI (el backend ya protege los endpoints).
  - `SettingsScreen`: secciones apiladas en tarjetas: Perfil (email solo lectura, username editable, idioma `LanguageToggle`), Apariencia (`ThemeToggle`, vista previa de colores), Contraseña (actual, nueva, confirmar; mínimo 8 con mayúscula/minúscula/número; al éxito limpiar y mostrar Banner), Dispositivos (lista de sesiones con nombre/tipo/IP/actual; botón Revocar en las no actuales; recarga tras revocar), Cerrar sesión (botón danger) y “Cerrar sesión en todos los dispositivos”. Versión `v{APP_VERSION}` al pie.
  - `ProfileSection`: `PATCH /auth/me` con `{ username }`; muestra éxito/errores traducidos. `DevicesSection`: `GET /auth/sessions`, `DELETE /auth/sessions/:id`. `PasswordSection`: `POST /auth/change-password`. `AppearanceSection`: `ThemeToggle` + `LanguageToggle`.

- [ ] **Step 1: Implementar layout y navegación**

Usar `usePathname()` y `useRouter()` de `expo-router`; mapa de items `{ href, key, icon, iconActive }`. En `AvatarMenu` (web: `Modal` o menú desplegable anclado; móvil: modal inferior) con opciones y logout; cerrar con Escape/backdrop. En móvil, `BottomTabs` con `paddingBottom` de safe area. Evitar warnings de anidación de `ScrollView` (cada pantalla gestiona su propio scroll).

- [ ] **Step 2: Implementar Home provisional, placeholders y Ajustes**

Cumplir Interfaces. Añadir las claves i18n nuevas que hagan falta en `es.ts` y `en.ts`.

- [ ] **Step 3: Verificar typecheck, export y prueba manual web**

Run: `npm run typecheck -w @josetev/mobile; cd apps/mobile && npx expo export -p web`
Expected: PASS. Manual: servir `apps/mobile/dist` y API con Mongo en memoria, abrir login, comprobar layout partido, versión en esquina, login admin, shell responsive, cambio de tema claro/oscuro y de idioma, cierre de sesión.

- [ ] **Step 4: Commit**

```bash
git add apps/mobile/src
git commit -m "feat(mobile): add responsive app shell, provisional home and user settings"
```

---

### Task 10: Docker Compose, OpenAPI/README y verificación final de Fase 1

**Files:**
- Create: `docker-compose.yml`, `apps/api/Dockerfile`, `apps/api/.dockerignore`, `apps/mobile/Dockerfile`, `apps/mobile/.dockerignore`, `docker/nginx.conf`, `.env.example`, `README.md`
- Modify: `package.json` (scripts `dev`, `docker:up`, `docker:down`, `lint` si aplica), `docs/openapi.json`, `packages/contracts/src/generated.ts` (regenerar si cambió la API)

**Interfaces:**
- Consumes: API construida, web exportada (`apps/mobile/dist`), `theme.json`.
- Produces:
  - `docker-compose.yml`: servicios `mongo` (`mongo:8`, volumen `mongo_data`, healthcheck `mongosh --eval "db.adminCommand('ping')"`), `redis` (`redis:7-alpine`, healthcheck `redis-cli ping`), `api` (build context `.` dockerfile `apps/api/Dockerfile`, env: `NODE_ENV=development`, `PORT=3000`, `MONGODB_URI=mongodb://mongo:27017/josetev`, `REDIS_URL=redis://redis:6379`, `JWT_ACCESS_SECRET=${JWT_ACCESS_SECRET:-josetev-dev-access-secret-change-me-0123456789}`, `ENCRYPTION_KEY=${ENCRYPTION_KEY:-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef}`, `CORS_ORIGINS=http://localhost:8080`, `WEB_PUBLIC_URL=http://localhost:8080`, `THEME_FILE=/app/theme.json`, `UPLOAD_DIR=/app/uploads`, `DEV_EXPOSE_AUTH_TOKENS=true`, `SEED_ON_START=true`, `SEED_*` desde `.env` con defaults, `depends_on` con condiciones `service_healthy`; volumen `uploads_data:/app/uploads`; puerto `3000:3000` opcional), `web` (build `apps/mobile/Dockerfile`, `depends_on: api`, puerto `8080:80`). Los defaults de secretos del compose son solo para desarrollo local y así `docker compose up --build` funciona sin crear `.env`; el README indica cambiarlos en producción. `web` sirve el export estático y proxya `/api/` a `http://api:3000` (incluye `/api/docs`), `/uploads/` a `http://api:3000`, con `try_files $uri $uri/ /index.html` y sin cachear `sw.js`/`index.html`.
  - `apps/api/Dockerfile`: multi-stage `node:24-bookworm-slim`; etapa build copia `package*.json`, `packages/contracts`, `theme.json`, `apps/api`, `npm ci`, `npm run build -w @josetev/contracts && npm run build -w @josetev/api`; etapa runtime instala producción (o copia `node_modules` con dev prune), copia `dist`, `theme.json`, `node_modules`; `CMD ["node", "apps/api/dist/main.js"]`; usuario no root; `EXPOSE 3000`.
  - `apps/mobile/Dockerfile`: `node:24-bookworm-slim` build con `npm ci`, `npm run build -w @josetev/contracts`, `EXPO_PUBLIC_API_URL=/api/v1` (mismo origen), `npx expo export -p web`; etapa `nginx:alpine` copia `dist` a `/usr/share/nginx/html` y `docker/nginx.conf`.
  - `.env.example`: todas las variables de API, seed, Docker Compose (`MONGO_ROOT_USERNAME`/`PASSWORD` si se usan), `EXPO_PUBLIC_API_URL`. Sin secretos reales.
  - `README.md`: requisitos, instalación local (`npm install`, Mongo local o Docker, `npm run dev:api`, `npm run dev:mobile`), Docker Compose (`docker compose up --build` → web `http://localhost:8080`), credenciales seed, variables, cómo regenerar OpenAPI/contratos/assets, cómo cambiar el tema (theme.json vs `/admin/apariencia`), estructura del monorepo y estado de fases.

- [ ] **Step 1: Regenerar OpenAPI y contratos**

Run: `npm run openapi; npm run build -w @josetev/contracts`
Expected: `docs/openapi.json` actualizado y contratos compilando.

- [ ] **Step 2: Crear Dockerfiles, nginx, compose, `.env.example` y README**

Validar sintaxis sin daemon: `docker compose config` (no requiere daemon). Revisar que `docker/nginx.conf` tenga `client_max_body_size 10m;`, proxy headers (`Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`), y `location = /sw.js { add_header Cache-Control "no-cache"; }`.

- [ ] **Step 3: Verificación final de Fase 1**

Run:
```bash
npm run build
npm run test -w @josetev/api
npm run test:e2e -w @josetev/api
npm run typecheck
docker compose config >/dev/null
cd apps/mobile && npx expo export -p web
```
Expected: todo PASS; `docker compose config` sin errores (el daemon puede estar apagado; si se puede iniciar Docker, ejecutar `docker compose up --build -d` y comprobar `http://localhost:8080` y `/api/v1/health`).

- [ ] **Step 4: Commit**

```bash
git add docker-compose.yml apps/api/Dockerfile apps/api/.dockerignore apps/mobile/Dockerfile apps/mobile/.dockerignore docker/nginx.conf .env.example README.md package.json docs/openapi.json packages/contracts/src/generated.ts
git commit -m "chore: add Docker Compose, README and final phase 1 wiring"
```

---

## Cierre de Fase 1 (resumen para el usuario)

Al terminar la Fase 1 se debe poder:

1. Arrancar la API con MongoDB (Docker o memoria) y ver `GET /api/v1/health` y `/api/v1/public/bootstrap`.
2. Registrarse en modo abierto, verificar email (enlace dev visible), iniciar sesión, refrescar sesión, cerrar sesión y recuperar contraseña.
3. Probar los modos de registro por invitación y aprobación vía API admin.
4. Cambiar el tema en runtime vía `PUT /api/v1/admin/appearance` y verlo reflejado en bootstrap.
5. Abrir la app Expo web: login partido con fondo animado, lema, versión; registro, recuperación y verificación; shell responsive con sidebar/bottom tabs; Home provisional; Ajustes con perfil, idioma, tema, contraseña y dispositivos.
6. Pasar todos los tests unitarios/e2e de la API, typecheck de ambos proyectos y `expo export -p web`.

Pendiente para Fase 2: M3U, canales, proxy, reproductor y TV en directo. Los planes de Fase 2–6 se escribirán al comenzar cada una.
