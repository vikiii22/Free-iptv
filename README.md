# JoseteV

Plataforma propia de **TV en directo + guía de programación (EPG) + contenido bajo demanda (VOD)**, con panel de administración, identidad visual configurable en runtime y una capa de addons inspirada en Stremio.

- **Cliente:** Expo SDK 58 + Expo Router + React Native Web, con `react-native-tvos` para Android TV. Una sola base para **Android, iOS, Web/PWA y Android TV**.
- **Backend:** NestJS 12 (adaptador Fastify, ESM) + MongoDB/Mongoose + Redis opcional, API REST versionada en `/api/v1` y documentada con OpenAPI.
- **Repositorio:** monorepo npm workspaces con `apps/api`, `apps/mobile` y `packages/contracts`.

> **Estado:** Fases 1 a 6 completadas: plataforma funcional con auth, theming runtime, cliente Expo (web/PWA, Android/iOS y Android TV), TV en directo con proxy HLS, EPG XMLTV y catch-up, VOD con TMDB opcional/Home/progreso/control parental, panel de administración completo y capa de addons HTTP externos con agregación de catálogos, fichas y streams.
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

## 2. Qué funciona

### Listas M3U/M3U8 personales

- Cada usuario puede añadir sus propias listas M3U/M3U8 desde **Ajustes → Mis listas M3U** o desde el botón **Mis listas** en TV en directo: por URL (se sincroniza automáticamente) o subiendo un archivo `.m3u/.m3u8` en web; puede editar nombre/URL, reemplazar archivo, activar/desactivar, sincronizar, borrar y pulsar **Ver canales en directo**.
- Los canales de una lista personal aparecen en Directo/Guía **solo para su dueño**; el listado, categorías, EPG, catch-up, playback y addons filtran ofertas por fuentes globales habilitadas + fuentes personales del usuario. Las listas personales importan solo canales en directo (el VOD se ignora y se cuenta en `skipped`).
- Límites: 10 listas personales por usuario, 10 MB por archivo, nombres únicos por propietario, URLs cifradas AES-256-GCM y nunca devueltas; validación SSRF y auditoría (`user_source.create|upload|update|replace_file|delete|sync`).
- **Compatibilidad de códecs en web:** si un canal emite vídeo MPEG-2 (habitual en algunos SD) o `hls.js` no consigue imagen, el reproductor cambia automáticamente al proxy `/api/v1/proxy/transcode`, que transcodifica en directo con FFmpeg (`ffmpeg-static`) a MPEG-TS H.264/AAC. El proceso se inicia solo como fallback y se detiene al cerrar la reproducción; requiere el binario de `ffmpeg-static` (se descarga al ejecutar `npm install`, permitido en `allowScripts`). Calidad configurable por variables de entorno: `TRANSCODE_VIDEO_BITRATE` (por defecto `4500k`), `TRANSCODE_MAXRATE` (`5500k`), `TRANSCODE_BUFSIZE` (`9000k`), `TRANSCODE_PRESET` (`veryfast`), `TRANSCODE_MAX_WIDTH` (`1920`) y `TRANSCODE_MAX_HEIGHT` (`1080`).
- **Reproducción nativa Android/iOS:** los reproductores usan `expo-video` (ExoPlayer en Android) con HLS directo y no arrancan FFmpeg en el servidor. Solo si el dispositivo no puede reproducir un canal se reintenta con `transcodeProxyUrl`. En VOD con torrent, el ticket incluye `directProxyUrl` (`/proxy/stream`) para que el móvil reproduzca el archivo original; si falla, se usa `proxyUrl` (`/proxy/transcode`). La sonda FFmpeg de metadatos/subtítulos de torrents solo se lanza para el cliente web.
- **Motor de reproducción y fallback VLC (`rn-vlc-plyr`/libVLC):** en Android/iOS, **Ajustes → Reproductor** permite elegir `Automático (Nativo → VLC)` (por defecto: ExoPlayer primero y VLC si falla o se queda 10 s sin primer frame/progreso), `Nativo (ExoPlayer)` (sin VLC) o `VLC` forzado. Aplica a directo, catch-up, VOD y addons; la preferencia se guarda en `playerSettings.playerEngine` (`auto|native|vlc`). En web no hay sección de motor ni se importa VLC. Con VLC se usan controles propios (play/pausa, mute, pistas, pantalla completa y seek con D-pad ±10 s o ±5 s en contenido <120 s) y no hay PiP/casting/segundo plano. En VOD, el fallback `auto` reanuda en la última posición conocida para `hls`/`file`; en `transcode` no se hace fallback a mitad de reproducción. Atribución: **Reproducción alternativa con VLC / libVLC (LGPL-2.1)**; `rn-vlc-plyr` incluye `org.videolan.android:libvlc-all:3.7.7` (16 KB alineado).
- **Permiso FFmpeg por usuario (`flagFfmpeg`):** los usuarios nuevos se crean con `flagFfmpeg: false` y no pueden usar `/proxy/transcode` ni metadatos/subtítulos FFmpeg. Un administrador puede activarlo en el panel de usuarios; con `false`, los tickets nativos usan solo reproducción directa y el VOD torrent entrega el archivo raw. Actualmente solo el usuario `vikiii22` tiene el permiso activado.
- **Reproductor VOD:** barra de tiempo propia con pausa, seek, volumen, calidad, pantalla completa y PiP; selección de pista de audio y subtítulos cuando el HLS los ofrece (hls.js) o en streams torrent/transcode (audio por FFmpeg y subtítulos extraídos por ventanas de tiempo y dibujados sobre el vídeo). En nativo se usan los controles de `expo-video` con selector de pistas o los controles propios de VLC cuando el motor efectivo es VLC.
- **Catálogo VOD por proveedores:** cada catálogo de addon (Netflix, HBO Max, Disney+, Prime Video, Apple TV+…) se muestra como una fila horizontal propia, con filtro de proveedor y filtros de tipo, género, año y orden. La búsqueda y los filtros se aplican también del lado del cliente sobre los catálogos externos. En series se muestran temporada y episodios y los streams se solicitan para el episodio elegido (`tt…:T:E`); si el addon solo aporta catálogo, la ficha se completa con Cinemeta como respaldo de metadatos.
- **Addons paginados y TMDB:** se soportan catálogos con `pageSize`/`skip` (botón **Cargar más** por fila), catálogos de búsqueda con `search` obligatorio y parámetros extra de género/año cuando el manifest los declara. Los ítems con id `tmdb:…` resuelven su `imdb_id` para consultar streams en addons como Torrentio; los errores de un addon se muestran por fila con reintento en lugar de ocultarse. Streaming Catalogs solo expone ~100 títulos curados por proveedor e ignora `search`/`skip`; para catálogo completo y búsqueda global hace falta un addon como el TMDB.
- **Directo:** selector de idioma de audio y subtítulos en el reproductor web (`hls.js`) y en nativo (`expo-video` o controles VLC) cuando el manifiesto HLS incluye renditions `EXT-X-MEDIA`.
- **Addons torrent (Torrentio):** los streams con `infoHash` se muestran con calidad, seeds, tamaño y proveedor; al pulsar **Ver**, el servidor usa WebTorrent para descargar por streaming y FFmpeg para transcodificar a MPEG-TS H.264/AAC, que el reproductor web reproduce con `mpegts.js`. El análisis de duración y pistas se hace en segundo plano para empezar a reproducir cuanto antes. El botón **Abrir magnet** sigue disponible para clientes externos. Requiere `webtorrent` y el binario de `node-datachannel` (script permitido en `allowScripts`).
- **Listas Xtream Codes** (`get.php?username=...&password=...`): al sincronizar se usa automáticamente `type=m3u_plus&output=m3u8` (con fallback a la URL original) para importar `group-title` como categorías y streams HLS reproducibles; si el proveedor expone `xmltv.php`, se crea una fuente EPG personal derivada con las mismas credenciales, aislada por usuario y eliminada/deshabilitada junto a su lista. Las EPG personales no aparecen en la administración de EPG global.
- Administración ve todas las fuentes en **Contenido → Fuentes M3U** con etiqueta de propietario (Global o usuario/email) y puede editar nombre/URL/cron/prioridad/enabled, reemplazar el archivo subido, sincronizar, deshabilitar o eliminar cualquier lista, incluida la de un usuario.
- Endpoints: `/api/v1/me/sources` (GET/POST URL/POST upload/PATCH/DELETE), `/api/v1/me/sources/:id/sync`, `/api/v1/me/sources/:id/file` (PUT); admin `/api/v1/admin/sources`, `/api/v1/admin/sources/:id/file` (PUT).

### Fase 6 — Addons HTTP externos

- **Contrato Stremio v1 (subconjunto):** un addon se instala con la URL de su `manifest.json` y expone `catalog/{type}/{id}.json` (con `search`/`skip`), `meta/{type}/{id}.json` y `stream/{type}/{id}.json`. El servidor valida el manifest (id/version/name/resources/types/catalogs), limita respuestas a 2 MB y 8 s de timeout, y aplica `safeFetch`/validación SSRF en cada petición.
- **Administración:** `GET/POST /api/v1/admin/addons`, `PATCH/DELETE /api/v1/admin/addons/:id`, `POST /api/v1/admin/addons/:id/refresh` (admin/support, auditado `addon.install|update|delete|refresh`). Las URLs se guardan cifradas y nunca se devuelven; los addons habilitados se registran en memoria al arrancar y al habilitar/refrescar. La UI `/admin` incluye la pestaña **Addons**.
- **Agregación para usuarios:** `GET /api/v1/addons` (addon interno + externos habilitados), `GET /api/v1/addons/catalog?type=&id=&search=&skip=&addonId=`, `GET /api/v1/addons/meta/:type/:id`, `GET /api/v1/addons/streams/:type/:id`. Los streams se devuelven como descriptores saneados (sin URL ni cabeceras); un addon caído no bloquea al resto.
- **Reproducción segura:** `POST /api/v1/addons/playback` `{type,id,addonId?,index}` vuelve a resolver el stream en servidor, valida la URL http(s) y emite un ticket de proxy firmado (mismas revalidaciones de sesión/usuario que el resto del proxy); los manifiestos HLS se reescriben y ninguna URL original llega al cliente.
- **Pantalla Explorar addons:** accesible desde Ajustes → *Explorar addons*; selector de catálogo, búsqueda debounced, tarjetas de resultados, ficha (sinopsis, reparto, vídeos) y selector de streams con reproducción HLS embebida mediante el proxy.
- **Calidad:** `addons.e2e-spec.ts` con servidor de addon HTTP local (instalación, duplicados, protocolo inválido, agregación catálogo/meta/streams sin fugas, playback HLS por proxy con segmento, deshabilitar/refrescar/eliminar y auditoría) y smoke Playwright admin+usuario con addon mock local (`LEAKS: 0`, `ERRORS: 0`).
- **Cierre:** OpenAPI actualizado, README completo con instalación, variables, tema, fuentes, addons, TV/EAS y pruebas; PWA y `eas.json` presentes para builds nativos/TV.

### Fase 5 — Panel de administración completo

- **Dashboard:** `GET /api/v1/admin/dashboard` con totales, usuarios activos en los últimos 5 min, directos activos (heartbeat cada 20 s desde el reproductor en directo), canales más vistos 7 días y últimos errores de sync/salud.
- **Usuarios:** listado con búsqueda/filtros/paginación, alta, edición (rol, estado, plan, límite de dispositivos, caducidad, cambio obligatorio de contraseña), eliminación, reset de contraseña con correo/enlace dev, verificación de email, cierre remoto de sesiones y detalle con sesiones, favoritos e historial. Protecciones: solo `admin` gestiona cuentas privilegiadas y nadie puede eliminar/degradar al último administrador activo.
- **Planes:** CRUD (`/api/v1/admin/plans`) con límite de dispositivos, `allowCatchup`, categorías y canales permitidos; se aplican en backend a canales (listado, favoritos, ticket en directo, EPG/catch-up), catch-up y límite de dispositivos del login/impersonación.
- **Contenido:** categorías CRUD, VOD admin (listado, edición de metadatos/visibilidad, enriquecimiento TMDB individual o por lote), fuentes M3U (URL/subida en web, sync manual, habilitar/deshabilitar, borrar), canales (búsqueda, edición de nombre/número/logo/EPG/categoría/visibilidad y health check), fuentes EPG (CRUD + sync) y Home (hero y filas CRUD).
- **Apariencia:** editor de tema (marca, textos de login, color primario oscuro/claro + override JSON), restablecer y subida de logo/favicon/fondo a `/uploads/brand/...` (PNG/JPG/WebP/SVG/ICO ≤ 2 MB, SVG peligrosos rechazados); `/uploads` se sirve desde la API y Nginx.
- **Ajustes globales:** modo de registro, verificación de email, límites/TTL/bloqueo, mantenimiento (activo + mensaje), TMDB (clave cifrada + probar conexión), SMTP (clave cifrada, actualización y correo de prueba) y patrones de clasificación M3U usados por el sync.
- **Mantenimiento efectivo:** `MaintenanceGuard` responde 503 `MAINTENANCE` a usuarios/soporte durante el mantenimiento (permitiendo auth, bootstrap, health/docs y admin); la app muestra pantalla de mantenimiento a usuarios no admin y un banner al admin.
- **Impersonación:** `POST /api/v1/auth/impersonate` (solo admin, nunca a otro admin) crea sesión marcada con `impersonatedBy`/`adminSessionId`; la UI muestra banner “Estás viendo como…” con botón “Volver a admin” (`POST /api/v1/auth/stop-impersonation`, cookie httpOnly `jv_orig_rt` en web o refresh tokens en nativo); todo auditado (`user.impersonate|stop_impersonate`).
- **Auditoría y outbox:** `GET /api/v1/admin/audit` filtrable/paginado y `GET /api/v1/admin/outbox` de solo lectura.
- **UI `/admin`:** pestañas responsive (Resumen, Usuarios, Planes, Contenido, Apariencia, Ajustes, Auditoría, Outbox) con permisos de rol; en móvil se usa scroll horizontal de pestañas.
- **Calidad:** e2e `admin.e2e-spec.ts` (RBAC, último admin, CRUD usuarios, planes y acceso/catch-up/límite, mantenimiento, dashboard + heartbeat, SMTP/outbox, clasificación, assets, auditoría, impersonación + stop) y smoke Playwright admin (tema, registro, usuario, canal, plan, impersonación, auditoría, mantenimiento, móvil; 0 errores inesperados).

### Fase 4 — VOD, TMDB, Home, progreso y control parental

- **Catálogo VOD:** `GET /api/v1/vod` con búsqueda (`title`/`originalTitle`), filtros por tipo, género, año e idioma, orden (`recent`, `popular`, `title`, `rating`), paginación y facetas; `GET /api/v1/vod/:id` con ficha completa, temporadas/episodios (`s1e1`), reparto, dirección, tráiler, disponibilidad por episodio y progreso; `PUT /api/v1/vod/:id/favorite` y `GET /api/v1/my-list` (canales favoritos, VOD favorito, “Seguir viendo” e historial).
- **Reproducción VOD por proxy:** `POST /api/v1/vod/:id/playback` selecciona la oferta reproducible por prioridad/salud de fuente, descifra la URL y las cabeceras solo en servidor y devuelve un ticket de proxy con `mid`/`eid` cifrados (TTL máx. 4 h) y `format: 'hls' | 'file'`. El proxy revalida sesión, usuario y que el `MediaItem` (y el episodio) sigan visibles/disponibles. Reproduce MP4 con `Range`/206 y HLS reescrito.
- **TMDB opcional:** clave cifrada en Settings (`PUT /api/v1/admin/settings/tmdb`) o fallback `TMDB_API_KEY`, prueba de conexión (`POST /api/v1/admin/settings/tmdb/test`) y enriquecimiento bajo demanda (`POST /api/v1/admin/vod/:id/enrich`, `POST /api/v1/admin/vod/enrich`) que actualiza metadatos (sinopsis, póster, reparto, géneros, edad, tráiler, temporadas/episodios) sin tocar ofertas ni streams. Si no hay clave o TMDB falla, se usan los metadatos del M3U/demo. La clave nunca sale del servidor.
- **Edad y control parental:** `ageRating` 0–18 unificado (M3U `tvg-rating`/`age-rating`, certificaciones TMDB ES/US; desconocido = 18). `GET/PUT /api/v1/me/parental`, `POST /api/v1/me/parental/pin` y `POST /api/v1/me/parental/unlock` con PIN Argon2id, bloqueo 15 min tras 5 fallos y token AES-GCM de 10 min ligado a usuario+sesión+contenido; `POST /vod/:id/playback` responde 403 `PARENTAL_PIN_REQUIRED` si el contenido supera el límite.
- **Progreso e historial:** `POST /api/v1/playback/sessions`, `PATCH /api/v1/playback/sessions/:id` (heartbeat cada 20 s en el reproductor, posición acotada a la duración) y `POST /api/v1/playback/sessions/:id/end` (completado a partir del 92 %); `GET /api/v1/playback/continue` y `/history`. “Seguir viendo” separa episodios distintos y reutiliza la última sesión no completada.
- **Home componible:** `GET /api/v1/home` con hero (carrusel con autoavance pausable) y filas; por defecto incluye Seguir viendo, favoritos, Tendencias Top 10, añadidas recientemente y géneros; admin CRUD en `GET/POST/PATCH/DELETE /api/v1/admin/home/hero` y `/admin/home/rows` (auditado) con tipos `trending|continue|recent|genre|manual`.
- **Pantallas Expo:** Home con hero y filas; catálogo VOD con búsqueda debounced, filtros, grid responsive y “Cargar más”; ficha con póster/backdrop, tráiler, favorito, selector de temporada y episodios; reproductor VOD (`hls.js`/`<video>` en web con calidad/audio/subtítulos; `expo-video` o VLC según el ajuste de motor en nativo) con reanudación y heartbeat; modal de PIN parental; Mi lista (continuar, favoritos VOD, canales favoritos e historial); sección Control parental en Ajustes.
- **Demo:** seed con 6 películas y 2 series (6 episodios) usando MP4 públicos accesibles (W3C, MDN, test-videos.co.uk) y metadatos demo enriquecidos (sinopsis, pósters/backdrops, géneros, reparto, edad).
- **Calidad:** tests unitarios de edad/TMDB/M3U/seed y e2e `vod.e2e-spec.ts` (catálogo, ficha, favoritos, my-list, MP4 Range + HLS por proxy, revocación, parental completo con bloqueo, progreso/historial, Home + admin CRUD, admin VOD y enriquecimiento TMDB con fetch mockeado); smoke Playwright de Home → catálogo → ficha → MP4 → seguir viendo → serie con episodios → Mi lista → control parental con PIN → móvil.

### Fase 3 — EPG, guía y catch-up

- **Fuentes XMLTV:** CRUD en `/api/v1/admin/epg/sources` (URL cifrada AES-256-GCM o fuente `demo`), sincronización manual (`POST /:id/sync`) y programada por `syncCron`; descarga con timeout 20 s, límite 30 MB y descompresión gzip automática; ventana de programas `[ahora−30 días, ahora+21 días]`; bloqueo por fuente y error estable `EPG_SYNC_FAILED` (502). La URL nunca se devuelve al cliente.
- **Vinculación de canales:** enlace automático por `tvg-id === epgId` o, si el canal no tiene `epgId`, por nombre normalizado único (nunca pisa un mapeo manual ni un `epgId` existente); el mapeo manual se hace con `PATCH /api/v1/admin/channels/:id` `{ epgId }`.
- **Guía y búsqueda:** `GET /api/v1/epg?date=&tzOffset=` devuelve la cuadrícula del día local (con `hasCatchup` por canal y `isLive`/`catchupAvailable` por programa), `GET /api/v1/epg/search?q=&date=&tzOffset=` busca por título, `GET /api/v1/epg/programs/:id` devuelve la ficha y `GET /api/v1/channels/:id/programs` la programación del día de un canal. `GET /api/v1/channels` incluye `currentProgram`.
- **Catch-up:** `POST /api/v1/epg/programs/:id/catchup` emite un ticket de proxy solo si el programa ya terminó, está dentro de `catchup-days` del canal y la oferta activa tiene plantilla válida; expande `{start}`/`{end}` (compacto en zona del canal), `${start}`/`${end}`/`{utc}`/`{utcend}`/`{timestamp}` (segundos Unix), aplica `catchup-correction` y devuelve `{ proxyUrl, expiresAt, mode: 'catchup', programId }`; si no aplica responde 409 `CATCHUP_NOT_AVAILABLE`.
- **Pantalla Guía en Expo:** navegación por días (‹ fecha › + Hoy), búsqueda debounced (300 ms), cuadrícula vertical de 24 h con gutter horario y columnas por canal (bloques posicionados por hora, color por categoría, resaltado y barra de progreso del programa en emisión, icono de catch-up, línea de “ahora” y auto-scroll a la hora actual), estados vacíos/carga/error y modal de ficha con reproducción de catch-up mediante el mismo reproductor y proxy.
- **Tira de programación real:** la pantalla de TV en directo muestra los programas reales del día del canal seleccionado.
- **Demo:** el seed añade la fuente `Demo JoseteV EPG` (tipo `demo`, sin red) con 8 bloques de 3 h por canal para ayer, hoy y mañana (144 programas) y añade atributos catch-up al canal `Mux Demo HD`.
- **Endurecimiento (revisión Fase 2):** el proxy revalida sesión, usuario y canal en cada petición (revocación inmediata tras logout/deshabilitar), se rechazan ofertas marcadas como caídas, el VOD refleja fuentes deshabilitadas, el health checker actualiza solo las ofertas probadas y rota por `lastCheckedAt`, sync/disable/delete se serializan por fuente y las descargas/proxy validan SSRF (bloqueo de loopback/redes privadas/metadatos, redirecciones manuales; `ALLOW_PRIVATE_UPSTREAMS=true` solo para tests o IPTV local).

### Fase 2 — M3U y TV en directo

- **Fuentes M3U/M3U8** por URL (guardada cifrada) o subida de fichero (multipart, máx. 10 MB), con prioridad, habilitar/deshabilitar, cron configurable (`syncCron`, por defecto `0 4 * * *`), sincronización programada y botón “sincronizar ahora” (`POST /api/v1/admin/sources/:id/sync`).
- **Parser M3U robusto** (atributos `tvg-*`, `group-title`, `catchup*`, `#EXTVLCOPT` user-agent/referrer, `#KODIPROP stream_headers`, cabeceras tras `|`, BOM/CRLF, entradas malformadas) con clasificación directo / película / serie y deduplicación por `tvg-id` o nombre normalizado.
- **Ofertas por fuente:** un canal puede estar en varias fuentes; la oferta activa se elige por prioridad de fuente habilitada y salud. Si un canal desaparece de una fuente se oculta (`available=false`) sin borrar el documento ni perder overrides, favoritos o historial; si vuelve, conserva su `_id`.
- **Ingesta VOD mínima:** las películas y episodios de la lista se guardan ya en `MediaItem` (ficha, catálogo y enriquecimiento TMDB completados en Fase 4).
- **Proxy HLS seguro:** `POST /api/v1/channels/:id/playback` devuelve una URL de proxy con token AES-GCM (TTL 120 s); el proxy reescribe manifiestos master/media (variantes, segmentos, `#EXT-X-KEY`, `#EXT-X-MAP`, `#EXT-X-MEDIA`), reenvía cabeceras del canal y `Range`, y nunca expone la URL original al cliente. Tokens hijos de manifiestos: 4 h configurables.
- **Addon interno `org.josetev.library`:** implementa la interfaz común de addons (`manifest`, `catalog`, `meta`, `stream`) y es quien resuelve los streams para playback.
- **Salud de streams:** comprobador con `Range: bytes=0-1023`, timeout 8 s, 1 reintento por oferta, hasta 3 ofertas por canal, scheduler configurable (`HEALTH_CHECK_CRON`, cada 5 min por defecto) y `POST /api/v1/admin/health/check`.
- **TV en directo en Expo:** lista de canales con búsqueda, filtros por categoría, favoritos y logo/fallback; reproductor HLS (`hls.js` + controles propios en web; `expo-video` o VLC según el ajuste de motor en nativo) con play/pausa, volumen, calidad (Auto + niveles), PiP (solo ExoPlayer), pantalla completa, badge EN DIRECTO y overlay “Pulsa para reproducir” si el navegador bloquea el autoplay; reconexión automática con backoff 1/2/4/8 s; zapping con botones, `↑`/`↓` y números (buffer 1,2 s); tira de programación del día (en Fase 2 mostraba estado vacío; desde Fase 3 usa la EPG real).
- **Seed demo:** fuente `Demo JoseteV` con 6 canales HLS públicos (Mux, Apple, Unified Streaming) y VOD de Blender/Google; se crea una sola vez y se sincroniza al arrancar con `SEED_ON_START=true`.

### Fase 1 — base, autenticación y theming

- **Autenticación completa:** registro (modos `open`, `invite`, `approval`), verificación de email, login con usuario o email, “Recuérdame”, refresh token rotativo con detección de reutilización, logout, logout global, recuperación y cambio de contraseña, bloqueo temporal tras 5 intentos fallidos, límite de dispositivos por slots atómicos.
- **Sesiones por dispositivo:** listado y cierre remoto desde Ajustes; web con cookie `httpOnly` + CSRF; nativo con tokens en `expo-secure-store` y cabecera `X-Client-Platform: native`.
- **RBAC real en backend:** `user`, `support`, `admin`; endpoints admin protegidos y auditados (`AuditLog`).
- **Theming runtime:** `theme.json` raíz + override en MongoDB; `GET /api/v1/public/bootstrap`; validación de contraste AA, fuentes empaquetadas y URLs seguras; `GET/PUT/DELETE /api/v1/admin/appearance`.
- **Ajustes globales:** modo de registro, verificación de email, límites de dispositivos, TTL de tokens, bloqueo por fuerza bruta, mantenimiento (el bloqueo efectivo por mantenimiento se conecta en Fase 5), invitaciones.
- **Cliente Expo:** login partido con fondo animado configurable, registro, recuperación, verificación, shell responsive (sidebar en escritorio/TV, barra inferior en móvil), Home provisional, Ajustes (perfil, tema, idioma, contraseña, dispositivos, logout), PWA (manifest + service worker), i18n es/en y logo/iconos propios.
- **Calidad:** tests unitarios y e2e de API con Mongo en memoria (auth, admin, fuentes M3U, proxy/playback con upstream local, salud, seed), tests de móvil, typecheck, export web y OpenAPI 3.0 con tipos TypeScript generados.

La plataforma está funcional de extremo a extremo. El addon interno `org.josetev.library` sigue resolviendo los streams internos y los addons HTTP externos se agregan mediante el contrato descrito.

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
| `PUBLIC_API_URL` | URL pública del API que verán los clientes (tokens de proxy, enlaces) | `http://localhost:3000/api/v1` (local), `http://localhost:8080/api/v1` (Docker) |
| `STREAM_ENTRY_TOKEN_TTL_SECONDS` | TTL del ticket de entrada al proxy | `120` |
| `STREAM_CHILD_TOKEN_TTL_SECONDS` | TTL de tokens hijos de manifiestos HLS | `14400` (4 h) |
| `HEALTH_CHECK_CRON` | Cron del chequeo de salud de streams | `*/5 * * * *` |
| `FEATURE_LIVE`, `FEATURE_EPG`, `FEATURE_VOD`, `FEATURE_TMDB`, `FEATURE_ADDONS` | Flags públicos de features (se activan con las fases) | `LIVE`, `EPG`, `VOD`, `TMDB` = `true`; `ADDONS=false` |
| `TMDB_API_KEY` | Clave TMDB opcional de entorno (fallback de la configurada cifrada desde admin) | vacío |
| `ALLOW_PRIVATE_UPSTREAMS` | Permite descargar fuentes/proxy hacia IPs privadas (solo tests o IPTV en red local; en producción `false` bloquea SSRF) | `false` (`true` en tests/memoria) |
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

## 4.b TV en directo y fuentes M3U (Fase 2)

La UI de administración de fuentes llega en la Fase 5; hasta entonces se gestionan por API con un token de admin (`POST /api/v1/auth/login`).

**Añadir una fuente por URL** (la URL se cifra y nunca se devuelve):

```bash
curl -X POST http://localhost:3000/api/v1/admin/sources \
  -H "Authorization: Bearer <ACCESS_TOKEN>" -H "Content-Type: application/json" \
  -d '{"name":"Mi lista","url":"https://ejemplo.com/lista.m3u8","syncCron":"0 4 * * *","priority":50}'
```

**Subir un fichero M3U** (multipart, campo `file`; campos opcionales `name`, `syncCron`, `priority`, `enabled`):

```bash
curl -X POST http://localhost:3000/api/v1/admin/sources/upload \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -F "name=Mi lista subida" -F "priority=20" -F "file=@lista.m3u"
```

**Sincronizar ahora / listar / editar / borrar:**

```bash
curl -X POST http://localhost:3000/api/v1/admin/sources/<ID>/sync -H "Authorization: Bearer <ACCESS_TOKEN>"
curl http://localhost:3000/api/v1/admin/sources -H "Authorization: Bearer <ACCESS_TOKEN>"
curl -X PATCH http://localhost:3000/api/v1/admin/sources/<ID> -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" -d '{"enabled":false,"priority":10}'
curl -X DELETE http://localhost:3000/api/v1/admin/sources/<ID> -H "Authorization: Bearer <ACCESS_TOKEN>"
```

- **Canales editables:** `GET /api/v1/admin/channels` y `PATCH /api/v1/admin/channels/:id` con `{ name, logo, categoryId, number, isVisible, epgId }`. Los overrides manuales se conservan en las siguientes sincronizaciones.
- **Salud:** `POST /api/v1/admin/health/check` con `{ channelId? , limit? }`.
- **Usuario:** `GET /api/v1/channels?search=&categoryId=&favoritesOnly=true`, `GET /api/v1/channels/categories`, `PUT /api/v1/channels/:id/favorite`, `POST /api/v1/channels/:id/playback` (ticket de proxy), `GET /api/v1/channels/:id/programs?date=&tzOffset=`.
- **EPG:** `GET /api/v1/epg?date=&tzOffset=`, `GET /api/v1/epg/search?q=&date=&tzOffset=`, `GET /api/v1/epg/programs/:id`, `POST /api/v1/epg/programs/:id/catchup`; admin en `GET/POST /api/v1/admin/epg/sources`, `PATCH/DELETE /api/v1/admin/epg/sources/:id`, `POST /api/v1/admin/epg/sources/:id/sync` (auditoría `epg_source.create|update|delete|sync`).
- **Reproducción:** el cliente nunca recibe la URL del canal; recibe `proxyUrl` con token cifrado. El proxy solo acepta esos tokens (no URLs arbitrarias), revalida sesión/usuario/canal en cada petición, reescribe manifiestos HLS y reenvía `Range` y cabeceras del canal.
- **Demo:** con `SEED_ON_START=true` (Compose o `npm run dev:api:memory`) se crea y sincroniza la fuente `Demo JoseteV` con 6 canales HLS públicos (con catch-up en `Mux Demo HD`), 6 películas MP4 y 2 series de 3 episodios con metadatos demo, y la fuente `Demo JoseteV EPG` con 144 programas para ayer/hoy/mañana. En la app: **Inicio** con hero/filas, **TV en directo** para zapping (`↑`/`↓` o número), **Guía de programación** para fechas/búsqueda/ficha/catch-up, **Películas y series** para catálogo/ficha/reproducción y **Mi lista** para favoritos y progreso.
- **Catch-up:** el parser extrae `catchup`, `catchup-days`, `catchup-source`, `catchup-correction` y `catchup-timezone`; `POST /api/v1/epg/programs/:id/catchup` expande la plantilla, firma un ticket de proxy temporal y lo reproduce a través del mismo proxy HLS.
- **Listas personales:** `GET/POST /api/v1/me/sources`, `POST /api/v1/me/sources/upload`, `PATCH/DELETE /api/v1/me/sources/:id`, `PUT /api/v1/me/sources/:id/file`, `POST /api/v1/me/sources/:id/sync`; admin `PUT /api/v1/admin/sources/:id/file`.
- **Addons:** `GET /api/v1/addons`, `GET /api/v1/addons/catalog`, `GET /api/v1/addons/meta/:type/:id`, `GET /api/v1/addons/streams/:type/:id`, `POST /api/v1/addons/playback`; admin `GET/POST /api/v1/admin/addons`, `PATCH/DELETE /api/v1/admin/addons/:id`, `POST /api/v1/admin/addons/:id/refresh`.
- **VOD, Home y parental:** `GET /api/v1/vod`, `GET /api/v1/vod/:id`, `PUT /api/v1/vod/:id/favorite`, `POST /api/v1/vod/:id/playback`, `GET /api/v1/my-list`, `GET /api/v1/home`, `GET/PUT /api/v1/me/parental`, `POST /api/v1/me/parental/pin|unlock`, `POST/PATCH /api/v1/playback/sessions` + `POST /api/v1/playback/sessions/:id/end`, `GET /api/v1/playback/continue|history`. Admin: `GET /api/v1/admin/vod`, `POST /api/v1/admin/vod/:id/enrich`, `POST /api/v1/admin/vod/enrich`, `GET/POST/PATCH/DELETE /api/v1/admin/home/hero|rows`, `PUT /api/v1/admin/settings/tmdb`, `POST /api/v1/admin/settings/tmdb/test`.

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
npm run test -w @josetev/mobile       # tema, i18n y lógica de reproductores (node:test + tsx)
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
- **API en dispositivos físicos (iPhone/Android):** misma Wi-Fi que el PC, usa la IP LAN del PC (ej. `192.168.1.50`) y permite los puertos `3000`/`8081` en el firewall. Con el arranque en memoria:
  - API: `MEMORY_HOST=0.0.0.0 MEMORY_PUBLIC_API_URL=http://192.168.1.50:3000/api/v1 MEMORY_CORS_ORIGINS=http://192.168.1.50:8081 MEMORY_WEB_PUBLIC_URL=http://192.168.1.50:8081 npm run dev:api:memory`
  - Web/PWA: `EXPO_PUBLIC_API_URL=http://192.168.1.50:3000/api/v1 npm run export:web` y `HOST=0.0.0.0 PORT=8081 npm run web:serve`; abrir `http://192.168.1.50:8081` en Safari.
  - App nativa: `EXPO_PUBLIC_API_URL=http://192.168.1.50:3000/api/v1 npm run dev:mobile -- --lan` (Expo Go), o development build con `npx expo run:ios --device` en un Mac con Xcode / EAS Build. En builds nativas iOS el HTTP local requiere configurar ATS (`NSAllowsLocalNetworking`) o usar HTTPS.
- **App nativa:** en emulador Android sin variable se usa `http://10.0.2.2:3000/api/v1`; el motor nativo es `expo-video` (HLS) con fallback/forzado opcional a VLC (`rn-vlc-plyr`), sin el fallback web `mpegts.js`/transcode automático de navegador. Para compilar Android con Nitro/VLC en Windows se fija `android.cmakeVersion=3.31.6` en `apps/mobile/android/gradle.properties` (CMake/Ninja con soporte de rutas largas).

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
| 2 | ✅ Completada | Fuentes M3U/M3U8, parser y sync, canales/ofertas, proxy HLS con tokens, addon interno, salud, seed demo, TV en directo con reproductor y zapping |
| 3 | ✅ Completada | XMLTV/EPG, guía por días, búsqueda, ficha, catch-up y tira de programación real |
| 4 | ✅ Completada | VOD, TMDB opcional, Home con hero/filas, reproductor VOD, progreso, Mi lista, control parental |
| 5 | ✅ Completada | Panel admin completo, dashboard, usuarios/impersonación, planes, contenido, apariencia, ajustes, auditoría, outbox, mantenimiento |
| 6 | ✅ Completada | Addons HTTP externos, agregación de catálogos/meta/streams, UI Explorar addons, admin de addons, PWA/EAS y e2e Playwright |
