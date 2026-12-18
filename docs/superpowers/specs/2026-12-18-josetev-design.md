# JoseteV — Documento de diseño

- **Fecha:** 2026-12-18
- **Rama:** `josetev/v0.1`
- **Estado:** propuesto para aprobación
- **Referencia:** el repositorio solo contiene `.gitignore` en esta rama. La app Expo antigua de `origin/devel` (SDK 52, `expo-av`) se ignora: se construye desde cero.

## 1. Intención y alcance

JoseteV es una plataforma propia de TV en directo, guía de programación (EPG) y VOD, con panel de administración total, identidad visual configurable en runtime y una capa de addons inspirada en Stremio desde el primer día.

El cliente es **Expo** (una sola base React Native + TypeScript) para **Android, iOS, Web/PWA y Android TV**. El backend es un servicio **Node.js independiente** con API REST versionada y documentada en OpenAPI. Todo se levanta en local con Docker Compose; el cliente nativo se ejecuta con Expo.

El usuario final debe poder entrar, ver un canal o una película y moverse con teclado, mando o táctil sin fricción. El administrador debe poder cambiar cualquier aspecto relevante sin tocar código.

## 2. Objetivos, no objetivos y anti-objetivos

**Objetivos**

- Un único cliente Expo para móvil, web/PWA y Android TV, con navegación por teclado/D-pad.
- Backend modular con RBAC real, sesiones por dispositivo, auditoría y secretos cifrados.
- Fuentes M3U/M3U8 y EPG XMLTV gestionables desde `/admin`, con sincronización manual y programada.
- Catálogo VOD enriquecible con TMDB, reproducción HLS con proxy opcional y progreso guardado.
- Theming completo en runtime: marca, colores, tipografía, fondos, logo, favicon y textos.
- Addons: la fuente M3U es un addon interno que cumple la interfaz; se pueden instalar addons externos por `manifest.json`, agregar catálogos y elegir entre sus streams.
- Demo funcional con contenido libre de derechos, seed y tests.

**No objetivos de esta entrega**

- DRM (Widevine/FairPlay), descargas offline de vídeo, transcodificación o grabación.
- Apps nativas publicadas en tiendas, pagos/suscripciones o multi-tenant.
- Sustituir un sistema EPG profesional a escala de miles de canales.
- Verificación en emulador/dispositivo Android TV o iOS real (no hay SDK nativo en este entorno). Sí se dejan configuración, perfiles EAS/prebuild y tipos correctos.

**Anti-objetivos**

- Que el frontend sea la única barrera de permisos.
- Exponer URLs de fuentes, credenciales, tokens SMTP/TMDB o `streamUrl` al cliente.
- Acoplar el catálogo a M3U: el dominio VOD y los addons no deben depender del parser.

## 3. Enfoques considerados y decisiones

### 3.1 Cliente

| Enfoque | Ventaja | Coste | Decisión |
|---|---|---|---|
| Expo Router + RN Web + `react-native-tvos` | Una base para Android, iOS, web/PWA y Android TV; ecosistema Expo; vídeo nativo con `expo-video` y web con `hls.js` | Web pesada y con algunas diferencias de rendimiento frente a DOM puro; TV exige build específica | **Elegido** |
| Expo solo móvil + web React/Vite aparte | Web más ligera | Dos UIs, dos estados y doble mantenimiento | Descartado |
| React Native CLI puro | Control nativo total | Peor experiencia web/PWA y más configuración manual | Descartado |

- **Expo SDK 58** (versión estable actual), **Expo Router 58**, **React Native TV 0.89-stable** como dependencia de `react-native` y plugin `@react-native-tvos/config-tv`.
- La misma app se compila para móvil y, con `EXPO_TV=1` y perfiles EAS `*_tv`, para Android TV/tvOS. El foco, los tamaños y la navegación D-pad se diseñan desde el principio.
- **Estilos:** no se usa Tailwind ni shadcn/Radix porque no son el modelo natural de React Native. Se usan tokens centralizados + `StyleSheet` + variables CSS en web, con primitivas propias accesibles. Esto cumple el objetivo de theming sin añadir una capa de traducción de clases.
- **Datos de servidor:** TanStack Query. **Estado de cliente:** React Context (sesión, tema, i18n, reproductor). **Formularios:** estado controlado + validación compartida básica en cliente; la fuente de verdad es el backend.
- **Vídeo:** `expo-video` en Android/iOS (HLS nativo, PiP y reproducción en segundo plano vía development/production build), `<video>` + `hls.js` en web (calidades, audio y subtítulos), Safari con HLS nativo.

### 3.2 Backend

| Enfoque | Ventaja | Coste | Decisión |
|---|---|---|---|
| **NestJS 12 con adaptador Fastify + MongoDB/Mongoose + Redis opcional** | Módulos, DI, guards, interceptores, scheduling y Swagger maduros; Fastify da buen rendimiento | Más ceremonia que Fastify puro | **Elegido** |
| Fastify puro + Mongoose | Menos boilerplate | Habría que construir a mano guards, DI, scheduler y validación Swagger | Descartado |
| PostgreSQL + Prisma | Integridad relacional fuerte | El usuario eligió MongoDB; el esquema de addons/metadatos es documental | Descartado |

- **Validación:** `class-validator` + `class-transformer` con `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`). Swagger en `/api/docs` y JSON OpenAPI en `/api/docs-json`.
- **Contratos:** OpenAPI es el contrato fuente. Un script genera tipos TypeScript en `packages/contracts` con `openapi-typescript`; el cliente importa esos tipos.
- **Redis es opcional en ejecución:** se usa para caché (bootstrap/tema/EPG) con fallback a memoria si no está. Las sesiones y el bloqueo por fuerza bruta viven en MongoDB, de modo que los tests y el desarrollo funcionan sin Redis. Docker Compose sí lo incluye.
- **MongoDB standalone, sin transacciones multi-documento:** Compose y `mongodb-memory-server` usan una instancia única. Las invariantes críticas se construyen con operaciones atómicas sobre un documento e índices únicos, no con transacciones:
  - *Refresh rotativo:* el documento `Session` guarda el hash actual y un historial acotado de hashes usados; la rotación es un `findOneAndUpdate` condicionado al hash actual. Un token que coincide con el historial se trata como reutilización y revoca la sesión.
  - *Límite de dispositivos:* cada sesión activa ocupa un `slot` (0..maxDevices-1) con índice único parcial `(userId, slot)` donde `revokedAt: null`. Antes de asignar se revocan sesiones caducadas; si dos logins compiten por el mismo slot, el índice rechaza a uno y se reintenta el siguiente. Cerrar sesión o expirar libera el slot.
  - *Códigos de invitación:* consumo con `findOneAndUpdate({ code, active: true, $expr: { $lt: ["$usedCount", "$maxUses"] } }, { $inc: { usedCount: 1 } })`; si el registro posterior falla, se compensa con `$inc: -1`.
  - *Último admin:* la comprobación y el cambio de rol se serializan con un mutex en proceso (Compose ejecuta una sola instancia de API) y se revierten si dejarían cero admins activos.
  - *Sincronizaciones y salud:* upserts por clave única y actualizaciones por documento; las operaciones multi-paso usan compensación best-effort y son idempotentes.
- **Almacenamiento de archivos:** volumen local (`UPLOAD_DIR`) servido en `/uploads` para logos, fondos y pósters; las listas M3U subidas y XMLTV se guardan en `uploads/sources` (no públicos) y se leen solo en servidor.

### 3.3 Monorepo

```
josetev/
  apps/
    api/                 # NestJS + Fastify + Mongoose (servicio independiente)
    mobile/              # Expo Router: Android, iOS, Web/PWA, Android TV
  packages/
    contracts/           # tipos TS generados de OpenAPI + constantes puras
  docs/
    superpowers/specs/   # este documento
    plans/               # plan de implementación
    openapi.json         # instantánea del contrato
  docker/                # nginx del frontend web
  e2e/                   # Playwright (login -> ver canal)
  docker-compose.yml
  .env.example
  README.md
```

npm workspaces en la raíz. `apps/api` tiene su propio `package.json`, Dockerfile y puede desplegarse solo; `apps/mobile` se desarrolla con Metro/Expo o se exporta como web estática.

## 4. Arquitectura de ejecución

```
Android / iOS / Android TV ─┐
                            ├── HTTPS/JSON ──> Nginx (web) ──┐
Navegador / PWA ────────────┘                               │
                                                             ▼
                                       API NestJS (Fastify)  ──> MongoDB
                                         │      │      │
                                         │      │      └──> Redis (caché opcional)
                                         │      ├──> fuentes M3U, EPG XMLTV, TMDB, SMTP, addons HTTP
                                         │      └──> proxy HLS con tokens cifrados
                                         └── /uploads (logos, fondos)
```

- **Desarrollo:** Expo web en `:8081` y API en `:3000`; CORS limitado a orígenes configurados.
- **Docker Compose:** `mongo`, `redis`, `api` y `web` (build estático de Expo servido por Nginx, que proxya `/api` y `/uploads` al API). Un solo `docker compose up --build` deja la web en `http://localhost:8080`; Metro para dispositivos se arranca aparte con `npm run dev:mobile`.
- **Producción:** mismo esquema con TLS en el proxy; cookies `Secure` y mismo origen para web. Las apps nativas apuntan a `EXPO_PUBLIC_API_URL`.

## 5. Identidad visual y theming

- **Nombre:** JoseteV. **Logo provisional:** SVG propio (monograma de pantalla/play con “J” y destello turquesa, sin camaleón ni rosa/negro) en `apps/mobile/assets/brand/`. Los PNG de icono/splash/favicon se generan desde el SVG; reemplazarlos o subir otro logo desde `/admin` no requiere código.
- **Paleta inicial (modo oscuro por defecto):**

| Token | Oscuro | Claro | Uso |
|---|---|---|---|
| `bg` | `#070B18` | `#F5F6FB` | Fondo app |
| `surface` | `#0F162C` | `#FFFFFF` | Tarjetas/paneles |
| `surface2` | `#18213F` | `#EEF1F9` | Elevación/hover |
| `border` | `#2B3559` | `#D5DBEB` | Bordes |
| `text` | `#F4F6FF` | `#10172D` | Texto principal (18.2:1 / 16.5:1) |
| `textMuted` | `#A9B3D4` | `#556080` | Texto secundario (≥ 6.2:1) |
| `primary` | `#6C4DFF` | `#5A3FF0` | Botón primario; blanco encima 5.1:1 / 6.2:1 |
| `primaryText` | `#A99CFF` | `#5A3FF0` | Texto/icono primario sobre fondos |
| `accent` | `#2EE6C5` | `#0B7A6C` | Acento turquesa; texto oscuro/blanco encima ≥ 4.5:1 |
| `danger` | `#FF5C7A` | `#C62B4A` | Errores y acciones destructivas |
| `success` | `#3DDC97` | `#0E7A55` | Éxito |
| `warning` | `#FFC857` | `#9A6400` | Avisos |
| `focus` | `#8BE9FF` | `#2F5BFF` | Anillo de foco |

Radios: `sm 8`, `md 12`, `lg 18`, `xl 26`, `pill 999`. Tipografía: **Sora** para títulos y **Inter** para cuerpo (paquetes `@expo-google-fonts`, fuentes empaquetadas, sin peticiones en runtime). Espaciado base de 4 px y animaciones sutiles (150–250 ms) respetando `prefers-reduced-motion` en web.

- **Fuente única de verdad:** `apps/mobile/theme.json` define la marca por defecto (nombre, versión visual, colores claro/oscuro, radios, tipografía, logo, favicon, fondo del login, lema). El backend expone `GET /api/v1/public/bootstrap` con el tema efectivo (por defecto + override guardado en MongoDB). El cliente lo aplica al arrancar: variables CSS `--jv-*` en web y objeto de tema en nativo. El tema se sirve con ETag/caché corta y se refresca tras guardar en `/admin`.
- **Edición runtime:** `/admin/apariencia` edita colores (con comprobación de contraste AA antes de guardar), nombre, lema, logo, favicon y fondo del login (color/gradiente, imagen o vídeo, por URL o subida). Los archivos subidos se validan (MIME, tamaño, SVG saneado) y se sirven desde `/uploads`.
- **Tipografía en runtime (alcance v0.1):** el admin puede elegir la familia de títulos y de cuerpo entre las fuentes empaquetadas (Sora e Inter) y ajustar la escala base (90–115 %). No se suben fuentes personalizadas en esta versión: haría falta validar licencias, servir WOFF2 en web y entregar ficheros de fuente a Android/iOS/TV. El esquema del tema ya contempla `fontHeading`, `fontBody` y `fontScale` para añadirlo más adelante.
- **Login:** pantalla partida. Izquierda: fondo configurable (por defecto animación de auroras CSS/Animated, sin vídeo externo) con lema; derecha: formulario. Versión de la app en la esquina inferior.
- **Textos:** i18n con `i18next` + `react-i18next`, diccionarios `es` (por defecto) y `en`; idioma persistido por usuario/dispositivo. El admin puede sobrescribir textos de marca del login (lema, título).

## 6. Cliente Expo

### 6.1 Rutas y navegación

- `(auth)`: `login`, `register`, `forgot-password`, `reset-password`, `verify-email`.
- `(app)`: layout protegido.
  - `index` (Inicio), `live`, `guide`, `vod`, `vod/[id]`, `my-list`, `settings`, `admin/*`.
  - En web/tablet/TV: sidebar izquierda con iconos (Inicio, TV en directo, Guía, Películas y series, Mi lista) y avatar abajo con Ajustes, Administración (si rol) y Cerrar sesión.
  - En móvil: barra inferior (Inicio, Directo, Guía, VOD, Mi lista); avatar en cabecera lleva a Ajustes.
- Guard de rutas por sesión y rol; `admin/*` solo renderiza y llama a endpoints permitidos a `admin`/`soporte` (el backend siempre revalida).
- Layout responsive propio (breakpoints 640/1024/1440) sin librería de UI pesada.

### 6.2 Pantallas

- **Inicio:** hero con carrusel (título, sinopsis, “Ver”, “Información”, indicadores, flechas, autoavance pausable), filas horizontales con scroll: Tendencias (Top 10 con número grande en contorno), Seguir viendo, Añadidas recientemente, filas temáticas configurables y por género. Tarjetas con póster, hover/focus con acciones rápidas (Ver, Mi lista, Info), skeletons.
- **TV en directo:** lista izquierda con logo, número, nombre, programa actual, buscador, filtro por categoría y favoritos; reproductor principal con spinner, pantalla completa, calidad cuando exista, volumen, PiP, reconexión automática con backoff; tira inferior con la programación del día del canal (título, categoría, duración, hora inicio-fin, miniatura, actual resaltado). Zapping con flechas arriba/abajo, números (buffer de 2 s) y botón; en TV, D-pad.
- **EPG:** cuadrícula con columnas por canal y programas posicionados por hora, selector de fecha, línea de hora actual, barra de progreso del programa en curso, buscador de programas, estado vacío limpio si un canal no tiene EPG. Clic en programa abre ficha; si el canal soporta catch-up, botón “Ver catch-up”.
- **VOD:** catálogo con búsqueda y filtros (género, año, idioma), ficha con sinopsis, reparto, tráiler, temporadas/episodios, “Ver” y “Continuar viendo” con progreso. Reproductor con selector de audio y subtítulos cuando la fuente los exponga.
- **Mi lista:** favoritos (canales y VOD) y continuar viendo.
- **Ajustes:** perfil, cambio de contraseña, idioma, dispositivos conectados (cerrar remoto), favoritos, historial y control parental con PIN (nivel máximo permitido; el backend exige PIN/desbloqueo para reproducir contenido por encima del límite).

### 6.3 Reproductor

- Componente común con implementaciones `Player.web.tsx` (hls.js + `<video>`) y `Player.native.tsx` (`expo-video`).
- Estado del reproductor (canal actual, programa, calidad, reintentos) en un contexto propio; el zapping no recarga la pantalla.
- **Reconexión:** ante error de red/`stalled`/`error` del stream, hasta N reintentos con backoff (1, 2, 4, 8 s) y vuelta al directo; en VOD reanuda en la posición guardada. Heartbeat al backend cada 20 s para “seguir viendo”, historial y dashboard.
- **Proxy:** el cliente nunca recibe la URL original. Pide un ticket al backend y reproduce la URL del proxy; el backend decide si un canal requiere proxy (por defecto todos pasan por proxy en demo; los addons externos también se proxifican si son HLS y el admin lo permite). El proxy reescribe manifiestos HLS (URLs relativas/absolutas, `URI="..."`, claves, variantes) a URLs opacas.
- **Tokens de stream:** AES-256-GCM (payload: usuario, sesión, canal/media, URL resuelta, cabeceras, expiración) con formato `?t=`. Ticket de entrada y manifiestos: TTL por defecto 120 s (configurable). Las URLs hijas de un manifiesto se firman con ventana deslizante suficiente para la lista (máximo 4 h en VOD); nunca se expone la URL original. El proxy valida origen permitido (las URLs ya vienen cifradas y firmadas por el servidor; no acepta URLs arbitrarias del cliente), sesión activa y permiso sobre el canal/contenido.
- **Calidad/audio/subtítulos:** en web se usan niveles, pistas de audio y `renderTextTracksNatively=false` de hls.js (o pistas nativas de Safari). En nativo se ofrecen las pistas que exponga `expo-video`; si no hay selector de calidad nativo se muestra “Auto”.
- **Android TV/PiP:** `expo-video` configurado con PiP y reproducción en segundo plano en development/production build; la UI usa `Platform.isTV`, foco nativo y botones grandes.

### 6.4 PWA, accesibilidad e i18n

- Web: `manifest.webmanifest` (nombre, iconos 192/512, `display: standalone`, colores del tema), service worker propio para app shell y assets estáticos (sin cachear API ni vídeo), registro solo en producción.
- Accesibilidad: roles y etiquetas ARIA/`accessibilityLabel`, foco visible de alto contraste, navegación completa por teclado, trampa de foco en modales, `Escape` cierra, tamaños táctiles ≥ 44 px, contraste AA.
- i18n: todos los textos visibles pasan por `t()`; fechas/horas con `Intl` y zona horaria del dispositivo/configuración.

## 7. Backend

### 7.1 Módulos

`config`, `database`, `redis`, `common` (filtros, pipes, decoradores, cifrado), `audit`, `settings`, `theme`, `auth`, `users`, `plans`, `sources` (M3U), `channels`, `categories`, `epg`, `vod` (TMDB), `home`, `playback`, `proxy`, `health-check`, `admin` (dashboard), `addons`, `mail`.

Prefijo global `/api/v1`. Salud en `/api/v1/health`. Errores uniformes: `{ statusCode, code, message, details? }`; los códigos estables permiten i18n en cliente.

### 7.2 Autenticación y sesiones

- **Registro:** `POST /auth/register` según modo global: `open` (verificación de email, luego activo), `invite` (código válido; consume un uso) o `approval` (queda `pending` hasta aprobación admin; el email se verifica igualmente).
- **Login:** identificador usuario o email + contraseña. Verifica estado (`active`), caducidad de cuenta, verificación de email según ajuste y límite de dispositivos. “Recuérdame” decide la vida de la sesión (30 días vs. 12 h).
- **Tokens:** access JWT corto (15 min por defecto) con `sub`, `sid`, `role`, `imp`; refresh token opaco aleatorio (256 bits) guardado como hash SHA-256 en la sesión, rotado en cada refresh. Reutilización de un refresh ya rotado revoca la sesión. Detección de límite de dispositivos: se rechaza el login con `DEVICE_LIMIT_REACHED` y se listan las sesiones activas.
- **Transporte:** web usa cookies `httpOnly` (`jv_at`/`jv_rt`, `SameSite=Lax`, `Secure` en producción) + cookie CSRF no httpOnly y cabecera `X-CSRF-Token` en refresh/logout; el access token vive en memoria. Nativo usa cuerpo JSON y guarda los tokens en `expo-secure-store` (`X-Client-Platform: native`). El backend distingue por cabecera y nunca acepta refresh por cookie sin CSRF.
- **Sesiones por dispositivo:** colección `Session` con `deviceId`, nombre, tipo, user-agent, IP, `lastActiveAt`, `expiresAt`, `revokedAt`, `impersonatedBy`, `adminSessionId`. Listar y cerrar remotamente desde Ajustes y admin.
- **Impersonación:** `POST /admin/users/:id/impersonate` crea una sesión del usuario objetivo marcada con `impersonatedBy` y `adminSessionId`; la app muestra un banner persistente y “Salir de la impersonación” revoca esa sesión y devuelve tokens de la sesión admin original si sigue activa. Todo queda en auditoría. Soporte no puede impersonar a admin/soporte; admin sí (salvo a sí mismo).
- **Contraseñas:** Argon2id (parámetros por defecto de la librería `argon2`), política mínima 8 caracteres con mayúscula, minúscula y número. Cambio de contraseña revoca las demás sesiones. Reset por token aleatorio de un uso (30 min) y verificación de email (24 h), ambos hasheados en BD.
- **Fuerza bruta:** bloqueo temporal por combinación identificador+IP tras 5 fallos durante 15 min (colección con TTL) + rate limit global y específico en login/registro/reset con `@nestjs/throttler`.
- **Email:** `MailService` con SMTP configurado desde admin (host, puerto, seguro, usuario, contraseña cifrada, remitente). Sin SMTP, en desarrollo los correos se guardan en `EmailOutbox` y el admin puede verlos; en producción sin SMTP los endpoints de email fallan de forma explícita y registrada (no se simula envío). Variables de entorno `DEV_EXPOSE_AUTH_TOKENS` solo para demo/tests.

### 7.3 Seguridad de la API

- `@fastify/helmet` (CSP solo donde aplique; API con `contentSecurityPolicy: false` y cabeceras equivalentes), CORS restrictivo con credenciales, `trustProxy` configurable.
- Validación estricta de DTOs, límites de tamaño de cuerpo y subidas, sanitización de nombres de archivo, MIME por magic bytes para imágenes.
- RBAC con `@Roles()` + `RolesGuard`; comprobaciones de propiedad/plan en servicios. `admin` total; `support` gestiona usuarios no privilegiados y contenido, pero no cambia roles, no toca admins, no edita apariencia/ajustes globales ni claves.
- Auditoría (`AuditLog`) de todas las mutaciones admin y acciones sensibles: actor, rol, impersonador, acción, entidad, diff redactado, IP y user-agent. Nunca se registran contraseñas, tokens ni URLs completas.
- Cifrado en reposo AES-256-GCM (`ENCRYPTION_KEY`): URLs de fuentes, cabeceras, `streamUrl` de canales/VOD/episodios, claves TMDB/SMTP. Las respuestas admin solo indican `configured: true` o hosts enmascarados; nunca devuelven secretos.

### 7.4 Fuentes M3U/M3U8

- CRUD admin de fuentes `url` o `upload` (multipart), con nombre, `syncCron`, habilitada y estado del último sync. “Sincronizar ahora” ejecuta el pipeline y devuelve/consulta su resultado.
- Scheduler (`@nestjs/schedule`) revisa cada minuto las fuentes cuyo `nextSyncAt` venció (calculado con `cron-parser`), y ejecuta sync de fuentes y EPG; también hay chequeo de salud periódico.
- **Parser propio y testeado:** `#EXTM3U` con atributos entrecomillados o sin comillas, `#EXTINF` (`tvg-id`, `tvg-name`, `tvg-logo`, `group-title`, `tvg-chno`, `tvg-language`, `catchup`, `catchup-days`, `catchup-source`), `#EXTVLCOPT:http-user-agent`, `#EXTVLCOPT:http-referrer`, `#KODIPROP:inputstream.adaptive.stream_headers`, `#EXTGRP`, cabeceras tras `|` en la URL, BOM/CRLF, líneas vacías y comentarios. Tolera entradas malformadas sin abortar el fichero.
- **Clasificación directo vs. VOD:** patrones configurables (por defecto: episodio `SxxExx`, `Temporada/Season`, grupos con “vod/película/movie/serie” y año `(20xx)` / `19xx`). Directo -> `Channel`; película -> `MediaItem(movie)`; serie -> `MediaItem(series)` con temporada/episodio; si no hay pista clara, directo.
- **Normalización, deduplicación y ofertas:** cada canal se identifica por `dedupeKey` global: `tvg:<tvg-id normalizado>` si existe; si no, `name:<nombre normalizado>`. Cada canal guarda `offers[]` (una por fuente) con `sourceId`, prioridad efectiva, URL y cabeceras cifradas, catch-up, metadatos originales y `lastSeenAt`; los campos de presentación editables (nombre, logo, categoría, número, visibilidad, `epgId` manual) viven en el documento del canal y nunca los pisa una sincronización. Un mismo canal puede estar en varias fuentes sin duplicarse.
- **Precedencia entre fuentes:** la oferta activa es la de menor `Source.priority` (desempate por `createdAt` e `_id`) entre fuentes habilitadas; el chequeo de salud prueba primero la activa y, si falla, las alternativas, marcando el canal como online si alguna responde. El proxy resuelve siempre la oferta activa en el servidor.
- **Ciclo de vida del contenido sincronizado:** nada se borra automáticamente al desaparecer de una lista. Un sync reemplaza solo las ofertas de esa fuente: añade/actualiza las entradas vistas y elimina las ofertas de esa fuente que ya no aparecen. El canal o ítem VOD se conserva con su mismo `_id`; queda `available=false` (oculto para usuarios) cuando no le queda ninguna oferta de fuente habilitada. Deshabilitar una fuente ignora sus ofertas; eliminarla las quita. Si el contenido reaparece, el mismo `dedupeKey` reutiliza el documento, por lo que favoritos, historial, progreso y overrides sobreviven. VOD: `dedupeKey` = ID externo (`imdb`/`tmdb`) si existe; si no, `kind:normTitle:year` para películas y `series:normTitle:year` + `SxxExx` para episodios; mismo esquema de ofertas a nivel de película y de episodio.
- **Categorías:** se crean a partir de `group-title` normalizado, con color/orden/visibilidad; editables y asignables a planes. Si una categoría deja de aparecer en las fuentes no se borra (puede estar asignada a un plan); el admin puede ocultarla o eliminarla si está vacía.
- **Vinculación EPG:** por `tvg-id`; si falta, por nombre normalizado; el admin puede fijar `epgId` manualmente desde la ficha del canal y se respeta en siguientes syncs. Los programas EPG se reemplazan por fuente y ventana temporal (desde `ahora - max(catchup-days)` hasta `ahora + 7 días`), conservando el pasado reciente necesario para catch-up y borrando lo más antiguo.
- **Salud de streams:** comprobador con `fetch` (GET `Range: bytes=0-1023`, timeout, 2 reintentos, concurrencia limitada); guarda `online|offline|unknown`, latencia, error y último chequeo. No marca caído un canal por un único fallo; los canales caídos se muestran con indicador y se excluyen de “Tendencias” si procede.

### 7.5 Proxy de streams

`POST /api/v1/playback/channels/:id` (y equivalentes para VOD/episodios/catch-up/addons) valida sesión, plan, visibilidad y control parental y devuelve `{ proxyUrl, expiresAt, mode, catchup? }`; nunca la URL de origen. El proxy (`GET /api/v1/proxy/stream?t=...`):

- Descifra y valida el token (firma, expiración, sesión activa, permiso).
- Descarga el recurso con las cabeceras del canal (User-Agent/Referer) y `Range` si procede.
- Si es un manifiesto HLS (por URL o `Content-Type`), reescribe todas las URIs: líneas de variante/segmento, `#EXT-X-KEY:URI`, `#EXT-X-MAP:URI`, `#EXT-X-MEDIA:URI` y `#EXT-X-I-FRAME-STREAM-INF:URI`, resolviendo contra la URL del manifiesto y firmando cada URL hija.
- Devuelve el resto como stream, con cabeceras de caché adecuadas y sin exponer la URL de origen.
- Errores upstream -> `502` con código `UPSTREAM_ERROR`; token inválido/caducado -> `401/403`.

El cliente pide un ticket nuevo si el manifiesto caduca; hls.js recarga manifiestos en directo.

### 7.6 EPG

- Fuentes XMLTV por URL (cifrada) con cron, sync manual y última ejecución. Soporta `.xml` y `.xml.gz` (descompresión por magic bytes/extensión), `<channel>` y `<programme start stop channel>` con offsets `+HHMM`; tolera campos ausentes.
- `EpgProgram` guarda `channelId` (si está vinculado), `channelTvgId`, título, descripción, categoría, icono, inicio/fin UTC y rating. Índices por canal+fecha y búsqueda por texto.
- Endpoints: guía por fecha (canales accesibles al usuario con sus programas), búsqueda de programas, ficha de programa, y token de catch-up si el canal lo admite y el plan lo permite.
- **Catch-up (semántica exacta):**
  - Modos soportados: `default` (usa `catchup-source` como plantilla; sin plantilla no hay catch-up) y `append` (si hay `catchup-source`, se usa como plantilla; si no, se añade `utc=<inicioUnix>&lutc=<ahoraUnix>` a la URL del canal). Otros modos (`shift`, `flussonic`, etc.) se aceptan en el parser pero solo funcionan si traen `catchup-source` utilizable; si no, el canal queda sin catch-up. `catchup-days` por defecto 7; `catchup-correction` (horas) se resta al inicio y fin antes de formatear.
  - Plantilla: si empieza por `http(s)://` se usa tal cual; si empieza por `?` o `&` se concatena a la URL del canal respetando el separador; en otro caso se concatena como ruta/sufijo. El resultado se pasa por el proxy (token cifrado), nunca se entrega al cliente.
  - Placeholders (tiempos en UTC salvo indicación): `{utc}`, `${start}`, `{timestamp}`, `${(b)timestamp}` = inicio en segundos Unix; `{utcend}`, `${end}`, `${(e)timestamp}` = fin en segundos Unix; `{utc:YmdHMS}` / `{utc:yyyyMMddHHmmss}` y `{utcend:...}` = inicio/fin UTC compacto; `{start}` y `{end}` = inicio/fin en `YYYYMMDDHHmmss` usando la zona `catchup.timezone` del canal (por defecto `UTC`, editable en admin), y `${(b)yyyyMMddHHmmss}` / `${(e)yyyyMMddHHmmss}` el mismo formato local; `{duration}` = duración en segundos; `{offset}` = segundos desde el inicio del programa hasta ahora; `{start_iso}` / `{end_iso}` = ISO 8601 UTC. Cualquier otro texto se deja literal.
- Seed: XMLTV de demo con varios días y programas para los canales demo; además el admin puede añadir una URL externa.

### 7.7 VOD y TMDB

- `MediaItem`: `kind` (`movie|series`), título, título original, slug, sinopsis, póster, backdrop, año, duración, géneros, idiomas, países, reparto, dirección, rating de edad, `tmdbId`, `imdbId`, tráiler, `sourceId`, `ageRating`, `addedAt`, `popularity`, `seasons[]` (solo series; cada episodio con título, sinopsis, still, duración, aire, `streamUrl` cifrado opcional, `subtitles[]` y `audioTracks[]` declarativas). Los ítems que vienen de M3U conservan su origen; TMDB enriquece metadatos sin sobrescribir el stream.
- **TMDB:** clave configurable y cifrada desde admin (y opcional por entorno como fallback). Servicio con búsqueda por título/año, detalle de película/serie con créditos y vídeos; caché corta; si no hay clave o falla, se usa lo que aporta el M3U y placeholders visuales. Un botón admin “Probar conexión” valida la clave. Nunca se llama a TMDB desde el cliente.
- **Catálogo:** búsqueda, filtros (género, año, idioma, tipo), orden, paginación; ficha con temporadas/episodios; “Continuar viendo” desde `PlaybackSession`.
- **Progreso e historial:** heartbeat del reproductor (`POST /playback/sessions`, `PATCH /playback/sessions/:id` con posición/estado, `POST /playback/sessions/:id/end`). Un documento por reproducción; “Seguir viendo” agrupa la última sesión VOD no completada (< 92 %) por usuario; historial muestra las recientes; dashboard agrega sesiones activas y canales más vistos.
- **Control parental (modelo de edad):** la edad es un entero `minAge` de 0 a 18 (edad mínima recomendada), con presets de UI 0, 7, 12, 16 y 18. `MediaItem.ageRating` y `User.parentalControl.maxRating` usan esa misma escala. Mapeo: TMDB usa la certificación de España (`ES`) si existe; si no, MPAA/TV de EE. UU. (G/TV-Y/TV-G→0, PG/TV-PG→7, PG-13→12, TV-14→14, R/TV-MA/NC-17→18); M3U admite `+12`, `12`, `TP`, `TV-14`, etc. **Un rating desconocido se trata como 18 a efectos de bloqueo.** Con control parental activo, si `minAge` del contenido supera `maxRating`, el backend exige un `parentalUnlockToken` de corta duración (10 min, ligado a usuario+sesión+contenido) obtenido verificando el PIN; el PIN se bloquea temporalmente tras 5 fallos. El control parental aplica a VOD; los canales en directo no tienen rating en v0.1.

### 7.8 Home, hero y favoritos

- `HeroSlide` y `HomeRow` configurables desde admin (título, tipo, género/categoría/colección/IDs manuales, orden, activo). El endpoint `GET /home` compone hero y filas ya resueltas para el usuario (incluye “Seguir viendo” y favoritos si aplica), respetando planes y visibilidad. “Tendencias” sale de reproducciones recientes con fallback a `popularity`.
- `Favorite` (`userId`, `targetType: channel|media`, `targetId`) con endpoints para alternar y listar.

### 7.9 Panel admin

- **Dashboard:** usuarios activos ahora (heartbeat < 5 min), reproducciones en directo activas, canales más vistos (7 días), últimos errores del sistema/sync/health, totales.
- **Usuarios:** búsqueda, filtros (rol, estado, plan), crear/editar/eliminar, rol, estado (activar/suspender/banear), forzar cambio de contraseña, restablecer contraseña (genera enlace/correo), verificar email, caducidad, límite de dispositivos, sesiones activas y cierre remoto, historial, favoritos e impersonar. Un admin no puede eliminarse ni degradarse a sí mismo si es el último admin.
- **Planes:** CRUD con acceso a categorías/canales (y límite de dispositivos, catch-up).
- **Contenido:** fuentes M3U (URL/subida, cron, sync ahora), canales (edición, visibilidad, mapeo EPG, salud), categorías, fuentes EPG, VOD (listar/editar/ocultar/enriquecer), filas del home y hero, chequeo de salud manual.
- **Apariencia:** editor de tema con previsualización, subida de logo/favicon/fondo y textos del login.
- **Ajustes globales:** modo de registro, verificación de email, TMDB, SMTP + correo de prueba, límites (dispositivos, sesiones, TTL de tokens), mantenimiento (activo + mensaje), patrones de clasificación M3U.
- **Auditoría:** listado filtrable por actor/acción/fecha.
- **Outbox (dev):** correos generados cuando no hay SMTP.

### 7.10 Email y versionado

- Plantillas HTML/texto en español e inglés para verificación, reset, invitación/aprobación y aviso de cambio de contraseña.
- Versión de la app en `package.json` (API y mobile) y variable `APP_VERSION`; el login muestra la versión del cliente y el bootstrap expone la del backend.

## 8. Modelo de datos (colecciones MongoDB)

- `users`, `sessions`, `invitecodes`, `loginattempts` (TTL)
- `settings` (clave/valor; secretos cifrados), `themes` (singleton `default`), `auditlogs`, `systemevents` (errores/avisos), `emailoutbox`
- `plans`, `categories`
- `sources`, `channels`, `epgsources`, `epgprograms`, `epgmappings` (o `epgId` en canal)
- `mediaitems`, `heroslides`, `homerows`, `favorites`, `playbacksessions`
- `addons` (addons externos instalados; el addon M3U interno es código)
- `users.parentalControl`: `{ enabled, pinHash, maxRating }`
- `channels.offers[]`: `{ sourceId, streamUrlEnc, headersEnc, catchup, rawName, groupTitle, tvgId, lastSeenAt, healthy }`; `mediaitems.offers[]` y `episodes[].offers[]` siguen el mismo patrón.

Índices relevantes: únicos en `users.email`, `users.username`, `channels.dedupeKey`, `categories(type,slug)`, `mediaitems.dedupeKey`, `favorites(userId,targetType,targetId)`, `sessions(userId,slot)` parcial (`revokedAt: null`), `addons.manifestUrl` o `addons.manifestId` según diseño, `epgprograms(channelId,startAt)`, `epgprograms(sourceId,channelTvgId,startAt)` y TTL en `loginattempts.expiresAt`. Todas las respuestas usan DTOs explícitos: nunca se serializan hashes, tokens, `streamUrl`, URLs de fuentes ni cabeceras.

## 9. Capa de addons (preparada desde la Fase 1, operativa en Fase 6)

Inspirada en el protocolo HTTP de addons de Stremio (transporte HTTP, `manifest.json` + recursos `catalog`, `meta`, `stream`). El addon interno implementa la misma interfaz que los externos:

```ts
interface Addon {
  manifest: AddonManifest; // id, version, name, description, resources, types, catalogs, idPrefixes, behaviorHints
  catalog?(type: string, id: string, extra?: Record<string, string>): Promise<{ metas: MetaPreview[] }>;
  meta?(type: string, id: string): Promise<{ meta: MetaDetail }>;
  stream?(type: string, id: string): Promise<{ streams: Stream[] }>;
}
```

### 9.1 Contrato HTTP externo (subconjunto Stremio v1)

- **Descubrimiento:** `GET {base}/manifest.json`. Campos obligatorios: `id`, `version` (semver), `name`, `description`, `resources`, `types`, `catalogs`. Opcionales que se conservan: `idPrefixes`, `background`, `logo`, `contactEmail`, `behaviorHints`. Cada recurso puede ser string o `{ name, types, idPrefixes? }`. Solo se consumen `catalog`, `meta` y `stream`; si el manifest declara otros (`subtitles`, `player`, `library`, `addon_catalog`) se ignoran. `behaviorHints.configurationRequired` o `behaviorHints.configurable` => se rechaza la instalación con `ADDON_CONFIG_UNSUPPORTED` (v1 no aloja páginas de configuración).
- **Catálogo:** `GET {base}/catalog/{type}/{catalogId}.json` o `GET {base}/catalog/{type}/{catalogId}/{extra}.json`, donde `{extra}` es la query string codificada como un único segmento de path (`URLSearchParams` -> `encodeURIComponent`, p. ej. `search=big%20buck&skip=100`). El agregador solo envía claves declaradas en `catalogs[].extra` (y `skip` si el catálogo lo declara); también se acepta equivalente con `?` como fallback. Respuesta: `{ metas: MetaPreview[] }` (`id`, `type`, `name`, `poster` obligatorio en el protocolo; se tolera su ausencia con placeholder). `type` admitido en v1: `movie` y `series`.
- **Meta:** `GET {base}/meta/{type}/{id}.json` -> `{ meta: MetaObject }` con `id`, `type`, `name`, `poster`, `background`, `description`, `releaseInfo`, `genres`, `cast`, `director`, `imdbRating`, `runtime`, `videos[]` (`id`, `title`, `season`, `episode`, `overview`, `thumbnail`, `released`), etc. Se valida y normaliza; campos desconocidos se descartan.
- **Streams:** `GET {base}/stream/{type}/{videoId}.json` (con `{extra}` opcional) -> `{ streams: Stream[] }`. Para películas `videoId` = id del meta; para episodios, el `id` del vídeo de temporada/episodio tal como lo devolvió `meta.videos` (p. ej. `tt123:1:2`). En v1 solo es reproducible un stream con `url` http/https; `name`, `title`, `description` se muestran; `behaviorHints.proxyHeaders.request` se usa en el proxy y **nunca** se envía al cliente. `ytId`, `infoHash`, `externalUrl`, `nzbUrl` y archivos comprimidos se listan como no reproducibles (`UNSUPPORTED_STREAM`). Subtítulos de addon no se consumen en v1.
- **Límites y validación:** respuestas JSON ≤ 2 MB, timeout 8 s, máximo 50 streams por addon y consulta, cadenas truncadas a longitudes razonables, URLs solo http/https. Los fallos de un addon se aíslan: el agregador devuelve el resto y registra el error.
- **Seguridad SSRF:** antes de cada petición se resuelve el host y se rechazan IPs privadas, loopback, link-local y metadatos; las redirecciones se siguen manualmente (máx. 3) validando cada salto. `ADDONS_ALLOW_PRIVATE=true` permite loopback/red local solo para desarrollo y tests.

### 9.2 Agregación, reproducción e interfaz

- **Addon interno `org.josetev.library`:** `manifest` con resources `catalog`, `meta`, `stream` y types `movie`, `series`; `catalog` expone búsqueda, géneros, tendencias, recientes y colecciones desde MongoDB; `meta` devuelve la ficha desde `MediaItem`; `stream` resuelve las ofertas activas del ítem/episodio. El dominio VOD no conoce M3U: habla con `AddonRegistry`.
- **Addon HTTP externo:** se instala desde `/admin/addons` con la URL de `manifest.json`; se valida, se guarda `baseUrl` (directorio del manifest), `manifest`, `enabled`, `order`, `lastCheckedAt` y `lastError`. Se puede habilitar/deshabilitar, reordenar y eliminar.
- **Catálogos:** `GET /api/v1/addons/catalogs` devuelve catálogos agregados de todos los addons habilitados; `GET /api/v1/addons/catalogs/:addonId/:type/:catalogId?search=&skip=&genre=...` devuelve `metas` normalizados y deduplicados por `type:id` dentro de la respuesta (se conserva el primer addon según `order`). `GET /api/v1/addons/meta/:type/:id` resuelve la ficha en cascada (primero addon interno, luego externos que declaren `meta` y cuyo `idPrefixes`/tipos coincidan).
- **Streams y selector:** `GET /api/v1/addons/streams?type=&id=` consulta en paralelo los addons habilitados que soporten ese tipo/id (incluido el interno) y devuelve solo metadatos: `{ streams: [{ ref, addonId, addonName, name, title, description, playable, reason? }] }`; `ref` es una referencia opaca (`<addonId>:<índice>`) y **nunca se devuelve la URL**. El usuario elige una opción y llama a `POST /api/v1/playback/addons` con `{ addonId, type, id, streamIndex }`; el servidor vuelve a consultar el stream (caché de 60 s), toma el índice, cifra URL + cabeceras en el token de proxy y devuelve `{ proxyUrl, expiresAt }`. Todos los streams externos pasan por el proxy en v1.
- **IDs unificados:** `externalIds { tmdb, imdb }`; IDs canónicos `tt...` (IMDb) o `tmdb:movie:123`/`tmdb:tv:123`; los ítems solo-M3U usan `josetev:<kind>:<id>`. La ingesta M3U/TMDB intenta rellenar ambos. Los addons externos reciben el ID canónico que ellos entiendan según `idPrefixes`.
- **UI Fase 6:** sección “Explorar” (Addons) con catálogos agregados, ficha y selector de streams; en `/admin/addons`, alta por URL de manifest, estado, habilitar/deshabilitar, orden y eliminar.

## 10. Fases y criterios de aceptación

Cada fase termina con: código compilando, tests aplicables en verde, resumen de lo hecho y lo pendiente. No se avanza con la fase anterior rota.

| Fase | Contenido | Criterio de “funcionando” |
|---|---|---|
| **0. Diseño y plan** | Este documento + plan de implementación | Aprobación del usuario |
| **1. Esqueleto, auth y theming** | Monorepo, Docker Compose, NestJS+Mongoose+config cifrado, Settings/Theme/Audit, auth completa (registro, login, refresh rotativo, logout, sesiones, recuperación, verificación, modos de registro), RBAC base, seed admin/demo, Expo Router con shell responsive, tema runtime, i18n, login/registro/recuperación/verificación, home provisional, logout y ajustes básicos | `GET /health` y bootstrap; registro/login/refresh/logout vía API y web; tema aplicado desde backend; tests unitarios y e2e API; typecheck de ambos proyectos |
| **2. M3U + TV en directo** | Parser M3U, fuentes URL/subida, sync/cron, clasificación/dedupe, canales/categorías, health checker, proxy con tokens cifrados, interfaz de addons + addon interno, pantalla TV en directo con lista, filtros, favoritos, reproductor web/nativo, zapping, tira de programación, seed M3U demo | Sync del M3U demo crea canales y VOD; login -> lista de canales -> ticket -> manifiesto proxificado sin URL original; reproductor web reproduce HLS de demo; tests de parser, proxy y e2e API |
| **3. EPG** | Parser XMLTV, fuentes EPG, sync/cron, vinculación por `tvg-id`/nombre y mapeo manual, endpoints de guía/búsqueda, pantalla EPG con cuadrícula, fecha, progreso, búsqueda, ficha y catch-up, seed XMLTV | Cuadrícula con programas demo, navegación por fecha, programa actual resaltado, búsqueda y catch-up si está configurado; tests de parser y API |
| **4. VOD** | Modelo VOD, ingesta M3U de películas/series, TMDB (clave admin, enriquecido, fallback), catálogo/filtros/ficha/temporadas/tráiler, Home completa (hero, Top 10, seguir viendo, recientes, temáticas, géneros), reproductor VOD con audio/subtítulos, progreso/historial/favoritos, Mi lista, control parental | Home y catálogo con datos demo; detalle y reproducción VOD; progreso persistente y “Seguir viendo”; filtros y búsqueda; tests de servicios y e2e de progreso |
| **5. Panel admin completo** | Dashboard, usuarios completo + sesiones/historial/favoritos/impersonación, planes, contenido (fuentes, canales, categorías, EPG, VOD, home/hero), apariencia, ajustes globales (registro, TMDB, SMTP, límites, mantenimiento), auditoría, outbox | Un admin puede cambiar tema, modo de registro, un usuario y un canal desde la UI; impersonación con banner y auditoría; permisos de soporte aplicados en backend; tests de RBAC/auditoría |
| **6. Capa de addons + cierre** | Addon interno formalizado, addons HTTP externos (instalar/listar/habilitar/eliminar), agregación de catálogos/meta/streams, UI de exploración y selector de stream, admin de addons, README completo, PWA, perfiles TV/EAS, e2e Playwright login -> ver canal, pulido | Addon HTTP de prueba (mock local) instalado y agregado; elegir stream de addon y reproducirlo; suite completa en verde; README con instalación, env, tema y fuentes |

## 11. Estrategia de verificación

- **Unitarios API (Jest + SWC):** parser M3U (fixtures con todos los atributos, cabeceras, duplicados, clasificación VOD, malformados), parser XMLTV, cifrado, auth (hash, refresh rotation/reuse, límite de dispositivos, lockout), proxy (firma, expiración, reescritura HLS), TMDB (mock HTTP), planes/RBAC, addons.
- **Integración/e2e API:** MongoDB en memoria (`mongodb-memory-server`) + app Nest real con Fastify; flujos: registro según 3 modos, verificación, login, refresh, logout, recuperación; login -> bootstrap -> sync M3U -> canales -> ticket -> manifiesto proxificado -> segmento con upstream HTTP simulado; EPG; VOD/progreso; admin/RBAC/auditoría/impersonación; addon externo mock.
- **Web e2e (Playwright):** construir/exportar Expo web, servirla con la API y Mongo en memoria; login con usuario demo -> TV en directo -> seleccionar canal -> el reproductor solicita ticket y reproduce (se intercepta/sirve un HLS de prueba local si el entorno no tiene red); capturas ante fallo. Si Chromium/Edge no está disponible en el entorno, se documenta y se mantiene el test ejecutable con `npm run test:e2e:web`.
- **Calidad estática:** `tsc --noEmit`, ESLint (si el tiempo lo permite), `expo export -p web`, `expo-doctor` y `expo prebuild --no-install` en modo TV para validar configuración (sin compilar Android).
- **Manual asistida:** arrancar API+web con Mongo en memoria si Docker no está disponible; verificar endpoints con `curl` y UI con Playwright.

## 12. Supuestos, riesgos y límites

- **Docker:** el daemon no está arrancado en este entorno; el `docker-compose.yml` y los Dockerfiles se entregan y se validan sintácticamente, pero la verificación funcional local usará MongoDB en memoria si no se puede iniciar Docker. Redis es opcional.
- **Contenido demo:** streams HLS/MP4 públicos de Mux, Apple y Google/Blender (libres de derechos) con pósters generados localmente; si algún stream público cambia o falla, la app muestra error y reconexión, y los tests usan un upstream local simulado. No se incluyen listas IPTV piratas.
- **TMDB y SMTP reales:** no hay claves; se implementan y prueban con mocks. La UI y el admin funcionan sin ellos.
- **Android TV/iOS:** se entrega código y configuración `react-native-tvos`/EAS; la compilación y prueba en dispositivo queda fuera de este entorno.
- **PWA:** instalable y con shell cacheado; el vídeo y la API requieren red.
- **Rendimiento web:** Expo Web puede ser más pesada que una web Vite; se mitiga con exportación estática, carga diferida de rutas pesadas y caché de datos. Si en el futuro la web necesita máxima ligereza, el backend y la capa de addons no cambian.
- **Seguridad del proxy/addons:** el proxy solo acepta tokens cifrados emitidos por el servidor; los addons externos se restringen por política SSRF configurable. No se pretende sustituir un WAF ni un gestor de secretos externo.

## 13. Aprobación

Con el visto bueno a este documento se invoca la skill de planificación, se escribe el plan por tareas y se comienza la Fase 1. Cualquier cambio de alcance posterior se refleja aquí antes de implementarlo.
