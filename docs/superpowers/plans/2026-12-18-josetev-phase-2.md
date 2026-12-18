# JoseteV Fase 2 — M3U + TV en directo: Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Añadir fuentes M3U/M3U8 (URL/subida, sync manual y cron), canales/categorías con ofertas por fuente, proxy HLS con tokens cifrados, comprobador de salud, addon interno, seed demo y la pantalla completa de TV en directo con reproductor web/nativo, zapping y favoritos.

**Architecture:** Módulos NestJS `sources`, `channels`, `categories`, `favorites`, `playback`, `proxy`, `addons`, `vod` (ingesta M3U mínima) sobre MongoDB standalone. El cliente consume `/channels`, `/channels/:id/playback` y el proxy; nunca ve URLs originales. El addon interno `org.josetev.library` implementa la interfaz común de addons y es quien resuelve los streams para playback.

**Tech Stack:** NestJS 12 + Fastify, Mongoose 9, `cron-parser` 5, `@nestjs/schedule`, `@fastify/multipart` 10, `hls.js` 1.7, `expo-video`, Vitest, Playwright-core.

**Spec:** `docs/superpowers/specs/2026-12-18-josetev-design.md` (secciones 6.2, 7.4, 7.5, 7.9, 8, 9, 10)

## Global Constraints

- Fecha/horas en UTC en BD; el cliente formatea.
- Las URLs de fuentes, `streamUrl` y cabeceras se guardan cifradas (AES-256-GCM, `EncryptionService`) y nunca se devuelven al cliente; los DTO admin solo indican `configured`/estado.
- El proxy solo acepta tokens cifrados emitidos por el servidor; ticket de entrada TTL 120 s; tokens hijos de manifiestos TTL 4 h (configurables por env `STREAM_ENTRY_TOKEN_TTL_SECONDS`, `STREAM_CHILD_TOKEN_TTL_SECONDS`).
- MongoDB standalone: upserts por clave única, `$pull`/`$push` sobre el documento del canal, sin transacciones.
- Ciclo de vida: los ítems que desaparecen de una fuente se ocultan (`available=false`) pero conservan `_id`, overrides, favoritos e historial; si vuelven, reutilizan el documento por `dedupeKey`.
- Estado del canal = ofertas (`offers[]`) por fuente; la oferta activa se elige por prioridad de fuente habilitada (menor número gana; desempate `createdAt`, `_id`) prefiriendo ofertas sanas.
- El cliente nunca recibe detalles técnicos crudos; errores con `code` traducible.
- Todo endpoint admin registra `AuditLog`. Contenido gestionable por `admin` y `support`.
- Cada tarea deja tests/typecheck/export aplicables en verde y un commit.

## Review Focus

1. **Parser hostil:** BOM/CRLF, atributos sin comillas o con comillas simples, títulos con comas, líneas `#EXTINF` sin URL, URLs con `|headers`, `#EXTVLCOPT`/`#KODIPROP` malformados: nunca debe abortar el fichero completo ni producir entradas sin URL.
2. **Sync idempotente y concurrencia:** dos syncs simultáneos de la misma fuente no duplican canales ni ofertas; re-sincronizar no pisa nombre/logo/categoría/orden/visibilidad editados; desaparecer y reaparecer conserva el mismo `_id` y favoritos.
3. **Proxy seguro:** token manipulado/caducado -> 403 sin tocar upstream; el manifiesto reescrito no contiene la URL original ni el host upstream; `URI="..."` de claves/mapas se reescribe; un upstream 404/500 -> 502 `UPSTREAM_ERROR`; nunca se acepta una URL arbitraria por query.
4. **Cambio de canal y reconexión:** cambiar de canal rápidamente no deja timers/hls.js huérfanos ni reproduce el canal anterior; un fallo de red reintenta con backoff y, si se agota, muestra error con botón de reintento; el autoplay bloqueado no se confunde con error.
5. **Datos de otros usuarios / permisos:** un usuario normal no accede a `/admin/sources` ni `/admin/channels`; `support` sí gestiona contenido; las fuentes nunca aparecen en respuestas de usuario.
6. **Health checker:** un fallo único no marca offline definitivamente (2 reintentos); una fuente deshabilitada no se usa en playback; todas las ofertas caídas -> `CHANNEL_UNAVAILABLE`.

---

## Estructura de archivos (Fase 2)

```
apps/api/
  assets/demo/demo.m3u
  src/config/env.ts (+ PUBLIC_API_URL, STREAM_*_TTL_SECONDS)
  src/sources/
    m3u/{m3u.parser.ts, m3u.parser.spec.ts, m3u.classifier.ts, m3u.classifier.spec.ts}
    schemas/source.schema.ts
    sources.service.ts, sources.sync.service.ts, sources.scheduler.ts, admin-sources.controller.ts, sources.module.ts
    dto/source.dto.ts
  src/categories/{schemas/category.schema.ts, categories.service.ts, categories.module.ts}
  src/channels/
    schemas/channel.schema.ts, channel-offers.ts, channels.service.ts, admin-channels.controller.ts, channels.controller.ts,
    channels.module.ts, dto/channel.dto.ts
  src/favorites/{schemas/favorite.schema.ts, favorites.service.ts, favorites.module.ts}
  src/vod/
    schemas/media-item.schema.ts, vod-ingest.service.ts, vod.module.ts
  src/addons/{addon.types.ts, addon.registry.ts, library.addon.ts, addons.module.ts, addons.spec.ts}
  src/proxy/{proxy-token.service.ts, hls-rewrite.ts, hls-rewrite.spec.ts, proxy.controller.ts, proxy.service.ts, proxy.module.ts}
  src/playback/{playback.service.ts, playback.controller.ts, playback.dto.ts, playback.module.ts}
  src/health-check/{stream-health.service.ts, stream-health.scheduler.ts, health-check.module.ts, stream-health.service.spec.ts}
  test/{sources-live.e2e-spec.ts}
apps/mobile/src/
  features/player/{player.types.ts, LivePlayer.tsx, LivePlayer.web.tsx}
  features/live/{LiveScreen.tsx, ChannelListPanel.tsx, ChannelLogo.tsx, ProgramStrip.tsx, usePlayback.ts}
  api/live.ts, api/types.ts (+ DTOs)
  app/(app)/live.tsx (reemplaza placeholder)
  i18n/{es.ts,en.ts} (+ claves live/player)
docs/superpowers/plans/2026-12-18-josetev-phase-2.md
```

---

### Task 1: Parser M3U robusto, clasificador y tests

**Files:** `src/sources/m3u/{m3u.parser.ts,m3u.parser.spec.ts,m3u.classifier.ts,m3u.classifier.spec.ts,m3u.types.ts}`

**Interfaces:**
- `parseM3u(content: string, options?: { classify?: boolean; patterns?: ClassificationPatterns }): ParseM3uResult`
- `ParseM3uResult = { header: Record<string,string>; entries: M3uEntry[]; errors: string[] }`
- `M3uEntry = { name: string; url: string; line: number; headers: Record<string,string>; catchup: CatchupInfo; kind: 'live'|'movie'|'series'; rawGroup: string; tvgId: string | null; tvgName: string | null; tvgLogo: string | null; tvgChno: number | null; language: string | null; vod: VodClassification | null }`
- `VodClassification = { title: string; year: number | null; season: number | null; episode: number | null; episodeTitle: string | null }`
- `CatchupInfo = { supported: boolean; type: string | null; days: number; sourceTemplate: string | null; timezone: string; correctionHours: number }`
- `normalizeName(value: string): string` (minúsculas, sin acentos, espacios colapsados, solo `[a-z0-9 ]`), `slugify(value: string): string`, `channelDedupeKey(entry): string` (`tvg:<id>` normalizado o `name:<normalizeName>`), `vodDedupeKey(kind, title, year)`.
- `classifyEntry(title, groupTitle, url, patterns?) -> { kind, vod }` con patrones por defecto: series (`SxxExx`, `Temporada N`, `Season N`, `Capítulo N`), grupos VOD (`vod`, `película(s)`, `pelicula(s)`, `movie(s)`, `cine`, `estreno`, `serie(s)`, `temporada`), extensión VOD (`.mp4`, `.mkv`, `.avi`, `.mov`, `.webm`, `.m4v`) y año `(19xx|20xx)`.

- [ ] Tests unitarios: atributos `tvg-id`, `tvg-name`, `tvg-logo`, `group-title`, `tvg-chno`, `tvg-language`, `catchup`, `catchup-days`, `catchup-source`; cabeceras `#EXTVLCOPT:http-user-agent`, `http-referrer`, `#KODIPROP:inputstream.adaptive.stream_headers=User-Agent=...&Referer=...`, `|User-Agent=...&Referer=...`; `#EXTGRP`; defaults de cabecera `#EXTM3U catchup=... catchup-days=...`; BOM/CRLF; título con comas; `#EXTINF` sin URL y URL sin EXTINF generan `errors` sin abortar; clasificación live/movie/series; `S01E02`, `Temporada 2 Capítulo 3`, año `(2019)`; `normalizeName('Canal  Ñandú HD') === 'canal nandu hd'`; dedupe keys.
- [ ] Implementar parser línea a línea y clasificador puro; sin dependencias de Nest.
- [ ] `npm run test -w @josetev/api -- m3u` en verde; commit `feat(api): add robust M3U parser and classifier`.

### Task 2: Modelos de contenido y utilidades de ofertas

**Files:** `categories/schemas/category.schema.ts`, `channels/schemas/channel.schema.ts`, `sources/schemas/source.schema.ts`, `favorites/schemas/favorite.schema.ts`, `vod/schemas/media-item.schema.ts`, `channels/channel-offers.ts`, `channels/channel-offers.spec.ts`, `sources/dto/source.dto.ts`.

**Interfaces:**
- `Category { type: 'live'|'vod'|'genre'; name; slug; sort; visible }` único `(type, slug)`.
- `Source { name; type: 'url'|'upload'; urlEncrypted: string|null; filePath: string|null; enabled; priority; syncCron; lastSyncAt; lastSyncStatus: 'never'|'ok'|'error'; lastSyncError; lastSyncStats; nextSyncAt; createdBy }`.
- `Channel { name; dedupeKey (unique); number; logo: string|null; categoryId: ObjectId|null; tvgId: string|null; epgId: string|null; language: string|null; groupTitle: string; isVisible: boolean; available: boolean; offers: ChannelOffer[]; health: { status: 'unknown'|'online'|'offline'; lastCheckedAt: Date|null; lastError: string|null; latencyMs: number|null; consecutiveFailures: number }; }`
- `ChannelOffer { sourceId: ObjectId; streamUrlEncrypted: string; headersEncrypted: string|null; catchup: CatchupInfo; lastSeenAt: Date; healthy: boolean|null; rawName: string }` (subdocumento sin `_id`).
- `pickActiveOffer(offers: ChannelOfferLike[], sources: Map<string, { enabled: boolean; priority: number; createdAt: Date; id: string }>): ChannelOfferLike | null`: filtra fuentes habilitadas; ordena sanas primero (`healthy !== false`), luego `priority` asc, `createdAt` asc, `id` asc.
- `Favorite { userId; targetType: 'channel'|'media'; targetId: ObjectId }` único `(userId,targetType,targetId)`.
- `MediaItem` (base para Fase 4): `kind: 'movie'|'series'; title; slug; dedupeKey (unique); overview; poster; backdrop; year; runtimeMinutes; genres: string[]; languages: string[]; countries: string[]; cast: string[]; director: string[]; ageRating: number|null; tmdbId: string|null; imdbId: string|null; trailerUrl: string|null; popularity; available; isVisible; offers: MediaOffer[]; seasons: [{ seasonNumber; episodes: [{ episodeNumber; title; overview; still; runtimeMinutes; airDate; offers: MediaOffer[] }] }] }`.
- Tests de `pickActiveOffer`: prioridad, desempate por createdAt/id, preferencia por oferta sana, fuente deshabilitada ignorada, sin ofertas -> null. Commit `feat(api): add content models and offer selection`.

### Task 3: Ingesta M3U, sync, cron y admin de fuentes/canales

**Files:** `sources/{sources.service.ts,sources.sync.service.ts,sources.scheduler.ts,admin-sources.controller.ts,sources.module.ts}`, `categories/{categories.service.ts,categories.module.ts}`, `channels/{channels.service.ts,admin-channels.controller.ts,channels.module.ts}`, `vod/{vod-ingest.service.ts,vod.module.ts}`, `favorites/{favorites.service.ts,favorites.module.ts}`, env additions.

**Interfaces:**
- `SourcesService.createUrl(dto, actorId)`, `createUpload(dto, buffer, filename, actorId)` (guarda en `${UPLOAD_DIR}/sources/<uuid>.m3u`, valida `#EXTM3U` y tamaño ≤ 10 MB), `update(id, dto, actorId)`, `remove(id, actorId)`, `list()`, `syncNow(id, actor)` (lanza `SourcesSyncService.syncSource`, devuelve estado), `getDecryptedUrl(source)` / `readContent(source)`.
- `SourcesSyncService.syncSource(sourceId): Promise<SourceSyncStats>`: lock en memoria por fuente; descarga URL (timeout 20 s, 10 MB máx) o lee fichero; parsea; upsert de categorías live/vod; canales por `dedupeKey` añadiendo/actualizando la oferta de la fuente sin tocar overrides; `$pull` ofertas no vistas de esa fuente y recalcular `available`; películas/episodios en `MediaItem` (mínimo: título, slug, dedupeKey, oferta; series agrupadas por título con temporada/episodio); stats `{channels, channelsNew, channelsUpdated, channelsRemoved, movies, series, episodes, skipped, errors}`; actualiza `lastSyncAt/Status/Stats/Error` y `nextSyncAt` con `cron-parser` (`CronExpressionParser.parse(syncCron,{currentDate:now}).next().toDate()`), cron por defecto `0 4 * * *`.
- `SourcesScheduler`: `@Cron(CronExpression.EVERY_MINUTE)` sincroniza fuentes habilitadas con `nextSyncAt <= now` (o `lastSyncStatus==='never'` sin nextSyncAt), aislando errores.
- Admin endpoints (`@Roles('admin','support')`, auditados): `GET /admin/sources` (sin URL, con `hasUrl`, stats), `POST /admin/sources`, `POST /admin/sources/upload` (multipart `file` + campos `name`, `syncCron`, `priority`), `PATCH /admin/sources/:id`, `DELETE /admin/sources/:id`, `POST /admin/sources/:id/sync`; `GET /admin/channels` (filtros `search`, `available`), `PATCH /admin/channels/:id` (`name`, `logo`, `categoryId`, `number`, `isVisible`, `epgId`; auditado).
- User endpoints: `GET /channels?search=&categoryId=&favoritesOnly=true` -> `{ items: LiveChannelDto[] }` (solo `available && isVisible`, orden `number`; incluye `isFavorite`, `categoryName`, `currentProgram: null` en Fase 2); `GET /channels/categories` -> `{ items: [{ id, name, slug, count }] }`; `PUT /channels/:id/favorite { favorite: boolean }`; `POST /channels/:id/playback` (Task 4); `GET /channels/:id/programs` devuelve `{ items: [] }` en Fase 2 (se rellena en Fase 3) o el cliente muestra vacío.
- `@fastify/multipart` registrado en `configureApp` con límite 10 MB.
- Env: `PUBLIC_API_URL` (default `http://localhost:3000/api/v1`), `STREAM_ENTRY_TOKEN_TTL_SECONDS` (120), `STREAM_CHILD_TOKEN_TTL_SECONDS` (14400).
- Tests e2e (`sources-live.e2e-spec.ts` parcial): subida M3U por multipart + sync; canales en `/channels`; sin URLs en respuestas admin/usuario; dedupe de entradas repetidas; deshabilitar fuente oculta canales y re-habilitar los restaura; edición manual de canal persiste tras resync. Commit `feat(api): add M3U sources, sync pipeline and channel APIs`.

### Task 4: Proxy HLS con tokens cifrados, playback y addon interno

**Files:** `proxy/{proxy-token.service.ts,hls-rewrite.ts,hls-rewrite.spec.ts,proxy.service.ts,proxy.controller.ts,proxy.module.ts}`, `playback/{playback.service.ts,playback.controller.ts,playback.dto.ts,playback.module.ts}`, `addons/{addon.types.ts,addon.registry.ts,library.addon.ts,addons.module.ts}`.

**Interfaces:**
- `ProxyTokenService.createToken({ url, headers?, userId, sessionId, channelId?, ttlSeconds? }): { token: string; expiresAt: Date }`, `verifyToken(token): ProxyTokenPayload` (AES-GCM con `EncryptionService`; payload compacto; expiración; error `STREAM_TOKEN_INVALID` 403).
- `rewriteHlsManifest(manifest: string, baseUrl: string, makeProxyUrl: (absoluteUrl: string) => string): string`: reescribe líneas URI y `URI="..."` de cualquier etiqueta; ignora `data:`/`skd:`/URIs no resolubles; conserva el resto de etiquetas.
- `ProxyService.handle(token, rangeHeader?): Promise<ProxyResult>`: valida token; `fetch` upstream con cabeceras del payload + `Range`; detecta manifiesto por pathname `.m3u8` o content-type `mpegurl`; si es manifiesto lee texto (máx 5 MB) y reescribe con `makeProxyUrl` usando tokens hijos TTL 4 h; si no, devuelve stream. Errores upstream -> `502 UPSTREAM_ERROR`.
- `ProxyController`: `@Public() @SkipThrottle() @Get('proxy/stream')` query `t`; responde con cabeceras adecuadas (`Content-Type`, `Content-Range`, `Accept-Ranges`, `Cache-Control: no-store`, CORS global).
- `LibraryAddon`: implementa `Addon` (`manifest { id:'org.josetev.library', version, name:'Biblioteca JoseteV', resources:['catalog','meta','stream'], types:['channel','movie','series'], catalogs:[{type:'channel',id:'live',name:'Canales'}], idPrefixes:['josetev:'] }`); `stream('channel','josetev:channel:<id>')` resuelve la oferta activa (descifrando URL/cabeceras) y devuelve `[{ name:'Directo', title: channel.name, url, behaviorHints:{ proxyHeaders:{ request: headers } } }]`; catálogo/meta básicos de canales.
- `AddonRegistry`: registra `LibraryAddon`; `stream(type,id)` delega en addons registrados.
- `PlaybackService.createChannelTicket(user, channelId)`: valida ObjectId, canal visible/disponible; resuelve streams vía `AddonRegistry`; si no hay -> `409 CHANNEL_UNAVAILABLE`; emite token de entrada TTL 120 s; devuelve `{ proxyUrl: '<PUBLIC_API_URL>/proxy/stream?t=<encoded>', expiresAt, mode:'live', channel: { id, name, number } }`.
- `PlaybackController`: `POST /channels/:id/playback` (auth) -> ticket.
- Tests: unit `hls-rewrite` (master con variantes relativas/absolutas, `#EXT-X-KEY:URI`, `#EXT-X-MAP:URI`, `#EXT-X-MEDIA:URI`, data URI intacta, no contiene host original salvo en comentarios no-URI); unit token (roundtrip, manipulación, expiración, URL oculta); e2e con servidor HTTP local que sirve master/media/segmento: sync desde URL local -> playback -> master proxificado sin host upstream -> seguir URLs reescritas -> segmento con bytes esperados; upstream 404 -> 502. Commit `feat(api): add signed HLS proxy, playback tickets and internal library addon`.

### Task 5: Comprobador de salud de streams

**Files:** `health-check/{stream-health.service.ts,stream-health.scheduler.ts,health-check.module.ts,stream-health.service.spec.ts}`; `POST /admin/health/check` en admin (opcional `channelId`) y auditoría.

**Interfaces:**
- `StreamHealthService.checkChannel(channelId): Promise<HealthResult>`: obtiene ofertas con fuentes habilitadas ordenadas por prioridad; prueba hasta 3 con `fetch(url, { method:'GET', headers: { ...headers, Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(8000), redirect:'follow' })`, 2 reintentos con espera 500 ms; éxito = status 200–399; actualiza `offer.healthy`, y `channel.health` (`online` si alguna responde, `offline` si ninguna, `unknown` sin ofertas); `lastError` sin URLs sensibles; `lastCheckedAt`, `latencyMs`, `consecutiveFailures`.
- `checkAllChannels(limit=20)` con concurrencia 3; scheduler `@Cron('*/5 * * * *')` (configurable `HEALTH_CHECK_CRON`).
- Tests unitarios con `fetch` mockeado: primer intento falla y segundo responde -> online con 2 llamadas; dos fallos -> offline y `healthy=false`; sin ofertas -> unknown. Commit `feat(api): add stream health checker`.

### Task 6: Seed demo M3U + VOD demo mínimo

**Files:** `apps/api/assets/demo/demo.m3u`, `src/seed/{seed.service.ts,seed.data.ts}`, `test/sources-live.e2e-spec.ts` (ampliado).

- `demo.m3u` con 6 canales HLS públicos (Mux `x36xhzz`, Mux `pts_shift`, Apple bipbop 4:3, Apple bipbop advanced, Unified Streaming Tears of Steel, + un canal duplicado de Mux con otro nombre para probar categorías) en grupos `Demo`, `Cultura`, `Cine` y 6 películas + 2 series (2–3 episodios) con MP4 públicos de Google/Blender (`BigBuckBunny.mp4`, `ElephantsDream.mp4`, `Sintel.mp4`, `TearsOfSteel.mp4`, `ForBiggerBlazes.mp4`, `ForBiggerEscapes.mp4`, `ForBiggerFun.mp4`). Títulos y grupos que el clasificador detecte correctamente.
- `SeedService`: si no existe ninguna fuente, crea `Source` tipo `upload` con `filePath` absoluto al asset demo, prioridad 10, cron `0 4 * * *`, y llama a `SourcesSyncService.syncSource`; idempotente (si la fuente demo ya existe con ese nombre no la duplica; si no hay canales, reintenta sync). El `SeedResult` añade `demoSourceName`/`demoChannels` sin romper los campos existentes.
- Tests: e2e seed (AppModule con SEED_ON_START false, `run()` crea canales y VOD demo; segundo `run()` no duplica); el test e2e existente de seed sigue pasando. Commit `feat(api): seed demo M3U channels and VOD`.

### Task 7: Pantalla TV en directo en Expo + reproductor

**Files:** `src/features/player/{player.types.ts,LivePlayer.tsx,LivePlayer.web.tsx}`, `src/features/live/{LiveScreen.tsx,ChannelListPanel.tsx,ChannelLogo.tsx,ProgramStrip.tsx}`, `src/api/live.ts`, `src/app/(app)/live.tsx`, i18n keys, `src/api/types.ts`.

**Interfaces:**
- `LivePlayerProps = { src: string; title?: string; live?: boolean; onPlaying?: () => void; onError?: (message: string) => void }`.
- `LivePlayer.tsx` (nativo): `useVideoPlayer`/`VideoView` de `expo-video`; `useEventListener` para `statusChange`/`playingChange`; PiP y controles nativos; `ActivityIndicator` mientras carga; al fallar llama `onError`.
- `LivePlayer.web.tsx`: `<video>` + `hls.js` (o HLS nativo de Safari si `Hls.isSupported()` es false); estados loading/playing/paused; controles propios: play/pausa, volumen/mute, selector de calidad (Auto + alturas de `hls.levels`), PiP (`requestPictureInPicture` si disponible), pantalla completa (`requestFullscreen`), badge “EN DIRECTO”, título; spinner; overlay “Pulsa para reproducir” si autoplay bloqueado; `onError('network'|'media')` en errores fatales (intenta `recoverMediaError` una vez); cleanup `hls.destroy()` al desmontar/cambiar `src`.
- `usePlayback(channelId | null)`: query `POST /channels/:id/playback` con `retry:false`, `staleTime:0`; expone `{ playback, loading, error, retry(), attempt }`; al cambiar de canal resetea intentos.
- `LiveScreen`: layout responsive (escritorio/TV: panel izquierdo 330 px + zona principal con scroll; móvil: player arriba + panel de canales debajo); lista con búsqueda debounce 250 ms, chips de categoría, filtro favoritos, número/nombre/logo fallback/secundario/programa actual (`currentProgram?.title ?? categoryName ?? 'En directo'`), corazón de favorito (PUT favorite, invalida query); selección guardada en AsyncStorage (`josetev.lastChannelId`); zapping con botones anterior/siguiente y teclado web (`ArrowUp`/`ArrowDown`, dígitos 0-9 con buffer 1,2 s; ignora eventos cuando el foco está en input/select/textarea); reconexión automática con backoff 1/2/4/8 s (máx. 4 intentos) tanto si falla el ticket como si el player llama `onError`; overlay “Reconectando… (intento N)”; al agotar, mensaje + botón Reintentar; `onPlaying` resetea contadores; cleanup de timers; `ProgramStrip` debajo con título “Programación de hoy” y estado vacío limpio (“Sin programación disponible para este canal”) en Fase 2.
- i18n: claves nuevas en es/en (`live.*`, `player.*`), mismos conjuntos de claves.
- Verificación: `npm run test -w @josetev/mobile`, `npm run typecheck -w @josetev/mobile`, `expo export -p web`; prueba manual con Playwright: login → TV en directo → lista cargada → seleccionar canal → solicitud de playback y manifiesto proxificado (sin URL original en red) → controles visibles; zapping por teclado; favorito; vista móvil. Commit `feat(mobile): add live TV screen, HLS player and zapping`.

### Task 8: Verificación integral y docs Fase 2

- `docs/openapi.json` + contratos regenerados (`npm run openapi`); README actualizado (sección TV en directo, cómo añadir fuente M3U por URL/subida, proxy, demo, flags `FEATURE_LIVE=true`, `PUBLIC_API_URL`); `docker-compose.yml` con `FEATURE_LIVE: "true"`, `PUBLIC_API_URL: http://localhost:8080/api/v1`, `FEATURE_EPG/VOD/TMDB/ADDONS` aún false.
- `npm run verify` + e2e nuevos + smoke Playwright; revisión final de fase; resumen al usuario.
