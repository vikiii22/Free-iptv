# JoseteV Fase 4 — VOD, TMDB, Home, reproducción, progreso y control parental: Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convertir `MediaItem` en un catálogo VOD completo (películas/series con temporadas y episodios), enriquecer con TMDB de forma opcional, exponer catálogo/ficha/reproducción VOD por el proxy, persistir progreso e historial, componer la Home con hero y filas configurables, añadir Mi lista, control parental con PIN y construir las pantallas Expo de Home, VOD, ficha, reproductor VOD y Mi lista.

**Architecture:** El módulo `vod` pasa a tener `VodService` (catálogo, ficha, favoritos), `VodPlaybackService` (ticket VOD, selección de oferta, subtítulos/audio declarativos), `TmdbService` (clave cifrada en Settings/env, caché en memoria, fallback silencioso) y `ParentalService` (PIN argon2id, bloqueo temporal, token de desbloqueo cifrado AES-GCM ligado a usuario+sesión+contenido). Se añaden `PlaybackSession` (progreso/historial), `HeroSlide` y `HomeRow` con `HomeService` componiendo `GET /home`. El proxy acepta tokens con `mid` y revalida que el `MediaItem` siga visible/disponible. El móvil gana `Player` web/nativo reutilizable para VOD (HLS o archivo directo), heartbeat cada 20 s y UI de Home/catálogo/ficha/Mi lista/control parental.

**Tech Stack:** NestJS 12 + Fastify + Mongoose (ESM), `jose` ya existente, `EncryptionService` AES-256-GCM, Argon2id (`PasswordService`), fetch nativo + `safeFetch` para TMDB, Vitest; Expo SDK 58, `hls.js`, `expo-video`, React Query, i18n es/en.

**Spec:** `docs/superpowers/specs/2026-12-18-josetev-design.md` (secciones 6.2, 6.3, 7.7, 7.8, 8 y 10)

## Global Constraints

- La clave TMDB se guarda cifrada en Settings (`tmdb.apiKeyEncrypted`) con fallback `TMDB_API_KEY`; nunca se devuelve ni se llama a TMDB desde el cliente. Si no hay clave o TMDB falla, el catálogo funciona con los metadatos del M3U/demo y placeholders.
- TMDB nunca sobrescribe `offers`, `streamUrl` ni el origen M3U; solo enriquece metadatos.
- `ageRating`/`parentalControl.maxRating` son enteros 0–18; rating desconocido = 18 a efectos de bloqueo. Mapeo TMDB: certificación ES si existe; si no MPAA/TV (`G/TV-Y/TV-G=0`, `PG/TV-PG=7`, `PG-13=12`, `TV-14=14`, `R/TV-MA/NC-17=18`). M3U: `+12`, `12`, `TP`, `TV-14`, etc.
- Con control parental activo y `minAge > maxRating`, `POST /vod/:id/playback` exige `parentalUnlockToken` (10 min, ligado a usuario+sesión+media); el PIN se bloquea temporalmente tras 5 fallos. El token no sustituye la autenticación.
- Tokens de proxy VOD: payload con `mid` (y `eid` opcional); el proxy revalida sesión/usuario y que el `MediaItem` siga `available && isVisible`. TTL de entrada VOD = `STREAM_CHILD_TOKEN_TTL_SECONDS` (máx 4 h). El cliente nunca recibe URLs originales ni claves.
- Progreso: un documento `PlaybackSession` por reproducción; “Seguir viendo” agrupa la última sesión VOD no completada (< 92 %) por usuario; heartbeat cada 20 s; `end` marca completada si ≥ 92 %.
- Home respeta `available && isVisible`; filas configurables (`HeroSlide`, `HomeRow`) con fallback automático si no hay configuración.
- DTOs explícitos: nunca serializar `streamUrlEncrypted`, `headersEncrypted`, `passwordHash`, `pinHash`, claves ni tokens.
- Cada tarea en verde y con commit; OpenAPI regenerado al final.

## Review Focus

1. **Seguridad VOD:** ninguna URL/cabecera cifrada sale en catálogo/ficha/ticket; `ProxyService` valida `mid` y visibilidad; ofertas de fuentes deshabilitadas/caídas no se reproducen; parental no se puede saltar con episodios, tokens de otro media/usuario/sesión ni PIN bloqueado.
2. **Progreso correcto:** heartbeat idempotente, ownership por usuario, episodios distintos no se pisan entre sí en “Seguir viendo”, 92 % completa, posición nunca supera duración.
3. **TMDB resiliente:** timeout corto, caché, errores no rompen sync/ficha, claves nunca en logs/DTOs, mapeo de edad correcto (incluido desconocido = 18).
4. **Home/catálogo:** filtros/paginación/orden estables, facets coherentes con filtros, sin N+1 descontrolado, hero/filas respetan activos/orden/visibilidad.
5. **Mobile:** reproducción VOD real (MP4 directo vía proxy con Range y HLS), reanudación, subtítulos/audio cuando existan, responsive, estados vacío/carga/error, i18n es/en completo.

---

### Task 1: Base VOD — rating, TMDB, enriquecimiento y admin settings TMDB

**Files:** `src/common/age-rating.ts` (+spec), `src/vod/tmdb.service.ts` (+spec), `src/vod/schemas/{media-item.schema.ts,hero-slide.schema.ts,home-row.schema.ts,playback-session.schema.ts}`, `src/sources/m3u/m3u.{parser,types}.ts` (rating), `src/sources/sources.sync.service.ts` (persistir rating), `src/admin/admin-settings.controller.ts` + `dto/admin.dto.ts` (TMDB config/test), `src/vod/vod.module.ts`, `src/seed/seed.service.ts` + `seed.data.ts` (metadatos demo enriquecidos), `src/config/env.ts` (`TMDB_API_KEY` opcional).

**Interfaces:**
- `parseAgeRating(raw): number | null` y `effectiveAgeRating(value): number` (null/desconocido = 18). Tests: `+12`→12, `TP`/`T`/`TV-Y`→0, `PG-13`→12, `TV-14`→14, `R`/`TV-MA`→18, `12A`→12, desconocido→null→18.
- `MediaItem` amplía: `originalTitle`, `addedAt` (default now, index), `seasons[].episodes[].subtitles: {lang,label,url}[]` y `audioTracks: string[]` (declarativos); `seasons[].episodes[].tmdbId` opcional. Índices catálogo `{available,isVisible,kind,addedAt}`, `{genres}`.
- `HeroSlide { title, subtitle, mediaId, imageUrl, ctaLabel, order, active }`; `HomeRow { title, type: 'trending'|'continue'|'recent'|'genre'|'manual', genre, mediaIds, order, active, limit }`; `PlaybackSession { userId, sessionId, mediaId, episodeId, kind, positionSeconds, durationSeconds, state, completed, startedAt, lastHeartbeatAt }` con índices `{userId,updatedAt}` y `{mediaId}`.
- `M3uEntry.rating: number | null` desde atributos `tvg-rating|rating|age-rating|parental-rating`; sync guarda `ageRating` en creación (y si es null) sin pisar el de TMDB.
- `TmdbService`: `isConfigured()`, `setApiKey(plain)`, `testConnection(key?)`, `enrichMovie(dto)`/`enrichSeries(dto)`/`enrichMediaItem(item)`; búsqueda por título/año, detalle con créditos/vídeos/certificaciones, temporadas/episodios limitados; timeout 8 s; caché 10 min; fallo devuelve `null` sin lanzar (salvo test de conexión que devuelve resultado tipado).
- Admin: `PUT /api/v1/admin/settings/tmdb` `{ apiKey }` (cifra, auditoría `settings.tmdb`), `POST /api/v1/admin/settings/tmdb/test` `{ apiKey? }`; DTO sigue exponiendo solo `hasTmdbKey`.
- Seed demo: metadatos ricos por título (sinopsis, póster/backdrop, géneros, año, duración, reparto, dirección, `ageRating`, tráiler) para 6 películas y 2 series demo; `SeedResult` sin cambios obligatorios.
- Tests unitarios: age-rating, TMDB con fetch mockeado (éxito, sin clave, error, mapeo edad, caché), m3u rating.

### Task 2: Catálogo, ficha, favoritos, reproducción VOD y control parental

**Files:** `src/vod/{vod.service.ts,vod.controller.ts,vod-playback.service.ts,parental.service.ts,parental.controller.ts}`, `src/vod/dto/vod.dto.ts`, `src/vod/vod.module.ts`, `src/proxy/{proxy-token.service.ts,proxy.service.ts,proxy.module.ts}` (payload `mid`/`eid` + revalidación MediaItem), `src/playback/*` (reutilizar patrón de tickets), `src/favorites/*` (si hace falta), `src/app.module.ts`, tests unitarios/e2e.

**Interfaces:**
- `GET /api/v1/vod?search=&genre=&year=&language=&kind=&sort=recent|popular|title|rating&page=1&limit=20` → `{ items: VodCardDto[], total, page, limit, hasMore, facets: { genres, years, languages } }`; solo `available && isVisible`; `search` regex escapada en `title`/`originalTitle`; orden estable con desempate `_id`.
- `GET /api/v1/vod/:id` → ficha completa (`title, originalTitle, kind, overview, poster, backdrop, year, runtimeMinutes, genres, languages, countries, cast, director, ageRating, effectiveAgeRating, tmdbId, trailerUrl, available, isFavorite, parentalLocked, seasons[{seasonNumber, episodes[{id, episodeNumber, title, overview, still, runtimeMinutes, airDate, available, progress?}]}], progress {positionSeconds, durationSeconds, percentage, episodeId} | null`). 404 `MEDIA_NOT_FOUND`.
- `PUT /api/v1/vod/:id/favorite` `{ favorite }` → `{ favorite }` (usa `FavoritesService` targetType `media`); `GET /api/v1/my-list` → `{ channels: ChannelCard[], media: VodCard[], continueWatching: ContinueItem[], history: HistoryItem[] }`.
- `POST /api/v1/vod/:id/playback` `{ episodeId?, parentalUnlockToken? }` → valida visible/available, oferta reproducible (`pickPlayableOffer` con prioridad de fuentes y descifrado), episodio pertenece a la serie, parental; devuelve `{ proxyUrl, expiresAt, mode:'vod', mediaId, episodeId?, title, format: 'hls'|'file', subtitles: {lang,label}[], audioTracks: string[], positionSeconds }`. Errores: 404 `MEDIA_UNAVAILABLE`, 409 `MEDIA_UNAVAILABLE`/`EPISODE_NOT_FOUND`, 403 `PARENTAL_PIN_REQUIRED` con `{ mediaId, minAge }` en `details`.
- `ProxyService`: si `payload.mid`, valida `MediaItem` `available && isVisible` (y `episodeId` si viene); el token se crea con TTL VOD (`streamChildTokenTtlSeconds`); los hijos conservan `mid`.
- Parental: `GET /api/v1/me/parental` → `{ enabled, maxRating, hasPin }`; `PUT /api/v1/me/parental` `{ enabled, maxRating, pin?, currentPin? }` (activar exige PIN 4–8 dígitos; cambiar/desactivar exige `currentPin` válido; si bloqueado 423 `PARENTAL_LOCKED`); `POST /api/v1/me/parental/pin` `{ currentPin?, pin }`; `POST /api/v1/me/parental/unlock` `{ pin, mediaId }` → `{ unlockToken, expiresAt }` (10 min; 401 `PARENTAL_PIN_INVALID`, 423 `PARENTAL_LOCKED` tras 5 fallos, ventana 15 min). PIN con Argon2id; `User.parentalControl` añade `failedAttempts`, `lockedUntil` (defaults).
- Tests: unitarios de `ParentalService` (hash, bloqueo, token ligado) y `VodPlaybackService` (selección de oferta, parental); e2e `vod.e2e-spec.ts` con upstream local: catálogo/filtros/paginación, ficha, favoritos, my-list, playback MP4/HLS por proxy con Range, episodios, token de otro usuario/media rechazado, parental activado → 403 → PIN incorrecto/bloqueo/desbloqueo → reproducción, proxy rechaza media oculta.

### Task 3: Progreso, historial, Home/hero/filas y admin APIs

**Files:** `src/playback/{playback-sessions.service.ts,playback-sessions.controller.ts,playback.dto.ts,playback.module.ts}`, `src/home/{home.service.ts,home.controller.ts,admin-home.controller.ts,home.module.ts,dto/home.dto.ts}`, `src/vod/vod.module.ts` (exportar modelos), `src/app.module.ts`, tests unitarios/e2e `home-playback.e2e-spec.ts`.

**Interfaces:**
- `POST /api/v1/playback/sessions` `{ mediaId, episodeId?, positionSeconds?, durationSeconds?, kind?: 'vod' }` → crea o reanuda sesión (`{ id, positionSeconds, ... }`); `PATCH /api/v1/playback/sessions/:id` `{ positionSeconds, durationSeconds?, state?: 'playing'|'paused' }` (clamp 0..duration; actualiza `lastHeartbeatAt`; 404 si no es del usuario); `POST /api/v1/playback/sessions/:id/end` `{ positionSeconds? }` → `{ completed }` (≥ 92 %); `GET /api/v1/playback/continue` → items; `GET /api/v1/playback/history?limit=20`.
- `GET /api/v1/home` → `{ hero: HeroSlideDto[], rows: HomeRowDto[] }` con ítems resueltos (`VodCardDto` + `progress` en continue, `rank` en trending Top 10); si no hay `HeroSlide` activos usa top 5 por popularidad con backdrop; si no hay `HomeRow` activos: continue (si hay), trending, recientes y géneros principales; si hay filas configuradas, se respetan orden/activas y se anteponen/añaden continue si aplica (spec: incluye “Seguir viendo” y favoritos si aplica) — documentar regla en DTO/README.
- `GET/POST /api/v1/admin/home/hero`, `PATCH/DELETE /api/v1/admin/home/hero/:id`, `GET/POST /api/v1/admin/home/rows`, `PATCH/DELETE /api/v1/admin/home/rows/:id` (admin/support, auditados `home.hero.*` y `home.row.*`, validación de `mediaId`/`mediaIds` existentes).
- `POST /api/v1/admin/vod/enrich` `{ limit? }` y `POST /api/v1/admin/vod/:id/enrich` (admin/support, auditoría `vod.enrich`, usa `TmdbService` y devuelve `{ enriched, skipped, failed }`); `GET /api/v1/admin/vod` listado con filtros de visibilidad/disponibilidad. (La UI de admin llega en Fase 5.)
- Tests e2e: progreso (crear, heartbeat, clamp, ownership 404/403, end 92 %, continue/history), home por defecto y con hero/rows configurados vía admin, RBAC/auditoría básica.

### Task 4: Pantallas Expo — Home, VOD, ficha, reproductor VOD, Mi lista y control parental

**Files:** `src/api/{vod.ts,home.ts,parental.ts,playback.ts,types.ts}`, `src/features/home/HomeScreen.tsx` (sustituye el placeholder de Inicio), `src/features/vod/{VodScreen.tsx,VodDetailScreen.tsx,VodCard.tsx,PlayerVod.tsx,PlayerVod.web.tsx,ParentalPinModal.tsx,TrackSelector.tsx}`, `src/features/my-list/MyListScreen.tsx`, `src/app/(app)/{index.tsx,vod.tsx,vod/[id].tsx,my-list.tsx}`, `src/features/settings/ParentalSection.tsx` + settings, `src/i18n/{es,en}.ts`, `src/app/(app)/_layout.tsx` (si hace falta ruta dinámica).

**Interfaces:**
- API móvil: `fetchHome()`, `fetchVodCatalog(filters)`, `fetchVodDetail(id)`, `setVodFavorite(id, favorite)`, `fetchMyList()`, `requestVodPlayback(id, body)`, `createPlaybackSession/patchPlaybackSession/endPlaybackSession`, `fetchContinueWatching`, `fetchHistory`, `fetchParental/updateParental/setParentalPin/unlockParental`.
- `PlayerVod` web: si `format === 'hls'` usa `hls.js` con selector de calidad/audio/subtítulos (`renderTextTracksNatively=false`), si `format === 'file'` usa `<video>` nativo con `src` del proxy (Range), controles play/pausa/seek/volumen/PiP/fullscreen, reanuda en `startPosition`, emite progreso (timeupdate) y heartbeat al padre; nativo `expo-video` con pistas disponibles (si no, “Auto”), PiP.
- `HomeScreen`: hero con carrusel (autoavance 8 s pausable, flechas, indicadores, “Ver”/“Información”), filas horizontales: Seguir viendo (tarjeta con barra de progreso), Top 10 con número grande, Recientes, géneros; tarjetas con póster/fallback, acciones rápidas Ver/Mi lista/Info; skeletons/error/estado vacío.
- `VodScreen`: búsqueda debounced, filtros por tipo/género/año/idioma/orden, grid responsive (2/3/4+ columnas) con paginación “Cargar más”, skeletons y estados vacíos.
- `VodDetailScreen`: backdrop/póster, metadatos, sinopsis, reparto/dirección, tráiler (abre enlace), favorito, botón Ver/Continuar; selector de temporada y episodios para series; reproductor embebido en modal/sección 16:9 con heartbeat (crear sesión al reproducir, PATCH cada 20 s con posición/duración, end al terminar/cerrar); si `PARENTAL_PIN_REQUIRED` muestra `ParentalPinModal` y reintenta con `parentalUnlockToken`; errores traducidos.
- `MyListScreen`: favoritos de canales (abre Directo), favoritos VOD (abre ficha), Seguir viendo (con progreso) e historial reciente; estados vacíos.
- Ajustes: sección Control parental (activar/desactivar, preset 0/7/12/16/18, crear/cambiar PIN, mensajes de error/bloqueo) con i18n.
- i18n es/en con paridad; typecheck; tests de diccionarios; `expo export -p web`.
- Smoke Playwright: login demo → Home con hero/filas → catálogo filtra/busca → ficha de película → reproducir MP4 por proxy → progreso aparece en “Seguir viendo”/Mi lista → serie con episodios → búsqueda → móvil (Home/VOD/ficha) → 0 errores de consola y 0 URLs upstream filtradas. Añadir además prueba de control parental (activar PIN en Ajustes demo o vía API, reproducir contenido bloqueado → PIN → reproduce) si el tiempo lo permite.

### Task 5: Cierre Fase 4

- `npm run openapi` (nuevos DTOs/rutas), `docker-compose.yml` `FEATURE_VOD: "true"` + `FEATURE_TMDB` según clave opcional, `.env.example` (`FEATURE_VOD=true`, `TMDB_API_KEY=` opcional, `EXPO_PUBLIC_*` si aplica), README (VOD/TMDB/Home/progreso/parental/demo/flags y endpoints), roadmap actualizado.
- `npm run verify`, `npm run typecheck -w @josetev/mobile`, `npm run export:web`, `docker compose config`, smoke Playwright; revisión final de fase y resumen (incluir Minor diferidos y rulings).
