# JoseteV Fase 3 — EPG XMLTV y catch-up: Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Añadir guía de programación desde fuentes XMLTV (URL, cron, sync manual), vinculación automática/manual con canales, endpoints de guía/búsqueda/ficha, catch-up por plantilla, datos demo y pantalla EPG en cuadrícula con detalle y reproducción catch-up.

**Architecture:** Módulo NestJS `epg` con parser XMLTV puro, `EpgSource`/`EpgProgram`, `EpgSyncService` (descarga/gzip/parseo/ventana temporal), scheduler por `nextSyncAt`, endpoints usuario/admin y `CatchupService`. `Channel.epgId` sigue siendo la fuente de vinculación: por defecto `tvg-id`, editable por admin; las consultas resuelven `canal.epgId -> programas.channelTvgId`. El addon interno y el proxy existentes se reutilizan para emitir tickets catch-up.

**Tech Stack:** `fast-xml-parser`, `zlib` (gunzip), Mongoose, NestJS, Vitest; móvil Expo Router, `LivePlayer` existente para catch-up.

**Spec:** `docs/superpowers/specs/2026-12-18-josetev-design.md` (secciones 6.2, 7.6 y 10)

## Global Constraints

- Tiempos en UTC en BD; el cliente envía `tzOffset` (minutos de `Date.prototype.getTimezoneOffset()`) y `date=YYYY-MM-DD` para alinear la cuadrícula con su día local.
- Las URLs de fuentes EPG se guardan cifradas y nunca se devuelven.
- Catch-up solo para programas ya finalizados (o en curso si el proveedor lo permite; en v0.3 exigimos `endAt <= now`) dentro de `catchup-days`; si no, 409 `CATCHUP_NOT_AVAILABLE`.
- La expansión de plantillas catch-up sigue la sección 7.6 del spec; el resultado se pasa por el proxy (token cifrado), nunca al cliente.
- Sync EPG: reemplaza por fuente y canal en la ventana `[now - 30 días, now + 21 días]`; conserva el resto de fuentes.
- Endpoints admin auditados (`epg_source.create|update|delete|sync`), accesibles a `admin`/`support`.
- Cada tarea en verde y con commit.

## Review Focus

1. **Fechas XMLTV:** offsets `+HHMM`, sin offset (UTC), horas inválidas, `<programme>` sin `start/stop` o con `stop <= start` se descartan sin abortar; gzip mágico `1f 8b` y XML corrupto -> error de sync registrado sin tumbar la API.
2. **Vinculación:** `tvg-id` manda; si el canal no tiene `epgId`, se vincula por nombre normalizado; un `epgId` manual del admin nunca se pisa en resyncs EPG; canal sin EPG muestra columna vacía limpia, no error.
3. **Catch-up:** `{utc}/{utcend}/{timestamp}/${start}/${end}` son segundos Unix UTC; `{start}/{end}` y `${(b)yyyyMMddHHmmss}` usan `catchup.timezone`; `catchup-correction` resta horas; plantilla `?`/`&` se concatena respetando query; sin plantilla y `append` añade `utc&lutc`; URL resultante jamás se devuelve al cliente.
4. **Día local:** un programa de 23:30 local no debe desaparecer al pedir la guía de ese día; `tzOffset` bien aplicado en límites y en `/channels/:id/programs`.
5. **Rendimiento/abuso:** búsqueda limitada (50), regex escapada, payload XMLTV limitado (30 MB), sin bucles por miles de canales en el cliente.

---

### Task 1: Parser XMLTV y expansión de plantillas catch-up (puro + tests)

**Files:** `src/epg/xmltv/xmltv.types.ts`, `src/epg/xmltv/xmltv.parser.ts`, `src/epg/xmltv/xmltv.parser.spec.ts`, `src/epg/catchup.ts`, `src/epg/catchup.spec.ts`.

**Interfaces:**
- `parseXmltv(xml: string): ParsedXmltv` con `{ channels: XmltvChannel[]; programmes: XmltvProgramme[]; errors: string[] }`, `XmltvChannel { id; displayName; icon }`, `XmltvProgramme { channelId; title; description; category; icon; rating; startAt: Date; endAt: Date }`.
- `parseXmltvTime(raw: unknown): Date | null` (formatos `YYYYMMDDHHmmss` + offset opcional `+HHMM`/`-HHMM`; sin offset = UTC).
- `expandCatchupUrl(input: { streamUrl; catchup; startAt: Date; endAt: Date; now?: Date }): string | null` con las reglas de la sección 7.6 del spec; soporta zona IANA con `Intl` (por defecto UTC).

- [ ] Tests: offsets (+0200/-0500), sin offset, fechas inválidas -> null, `<title lang="es">` múltiple, descripciones con CDATA/entidades, `<channel>` sin display-name, programa sin stop -> descartado, XML malformado -> `channels:[]`, `programmes:[]`, `errors` no vacío; catch-up con plantilla absoluta/relativa `?`/`&`, modo append sin plantilla, `catchup-correction`, timezone `Europe/Madrid`, placeholders de duración/offset/ISO y `supported:false` -> null.
- [ ] Implementar parser con `fast-xml-parser` (`ignoreAttributes:false`, `attributeNamePrefix:'@_'`, `isArray` para `channel`/`programme`) y helper catch-up. `npm run test -w @josetev/api -- xmltv catchup` verde; commit `feat(api): add XMLTV parser and catch-up URL expansion`.

### Task 2: Modelos EPG, sync, linking, scheduler, admin y seed demo

**Files:** `src/epg/schemas/{epg-source.schema.ts,epg-program.schema.ts}`, `src/epg/{epg-sync.service.ts,epg.scheduler.ts,epg-source.service.ts,admin-epg.controller.ts,epg.module.ts,dto/epg.dto.ts}`, `src/seed/seed.service.ts` (demo EPG), `apps/api/assets/demo/demo.m3u` (catchup en Mux Demo HD).

**Interfaces:**
- `EpgSource { name unique; type:'url'|'demo'; urlEncrypted:string|null; enabled; syncCron; lastSyncStatus; lastSyncError; lastSyncAt; nextSyncAt; lastSyncStats { channels; programmes; linked }; createdBy }`.
- `EpgProgram { sourceId; channelTvgId; title; description; category; icon; rating; startAt; endAt }`; índices `{sourceId, channelTvgId, startAt}`, `{channelTvgId, startAt, endAt}`, texto en `title`.
- `EpgSourceService.createUrl/update/remove/list/getDto` (cifra URL, valida cron con `computeNextSyncAt`, nombre único, borra programas al eliminar fuente).
- `EpgSyncService.syncSource(id)`: lock por fuente; lee URL (timeout 20 s, máx. 30 MB, `gunzipSync` si magic gzip) o genera XMLTV demo para fuentes `demo`; parsea; ventana `[now-30d, now+21d]`; `deleteMany({sourceId, channelTvgId:{$in:ids}, startAt:{$gte:from,$lte:to}})` + `insertMany`; auto-linking: para cada canal XMLTV, si hay canal con `epgId === id` cuenta linked; si no, busca canal con `epgId:null` y nombre normalizado igual y le fija `epgId = id` (nunca pisa un `epgId` existente); actualiza stats/estado/nextSyncAt; errores -> `EPG_SYNC_FAILED` 502 registrando `lastSyncError` (sin URLs).
- `EpgScheduler`: `@Cron(EVERY_MINUTE)` sincroniza fuentes habilitadas con `nextSyncAt <= now` o nunca sincronizadas.
- Admin endpoints (`@Roles('admin','support')`, auditados): `GET/POST /admin/epg/sources`, `PATCH/DELETE /admin/epg/sources/:id`, `POST /admin/epg/sources/:id/sync`; DTOs sin URL (`hasUrl`).
- Seed: fuente `Demo JoseteV EPG` tipo `demo`; tras seed de canales llama a `epgSyncService.syncSource`; `SeedResult` añade `demoEpgProgrammes`; `demo.m3u` añade a `Mux Demo HD` `catchup="default" catchup-days="3" catchup-source="https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8?utc={utc}&lutc={timestamp}"`.
- Tests: unit/e2e seed actualizado (programas demo > 0, canal demo.mux con catchup en oferta); e2e EPG (Task 3 lo cubre).

### Task 3: Endpoints de guía, búsqueda, ficha, catch-up e integración con canales

**Files:** `src/epg/{epg.service.ts,epg.controller.ts,channel-programs.controller.ts}`, `src/channels/channels.service.ts` (currentProgram), `src/channels/channels.module.ts` (EpgProgram schema), `src/channels/channels.controller.ts` (quitar placeholder programs), `src/epg/epg.module.ts`, `apps/api/src/app.module.ts`, `test/epg.e2e-spec.ts`.

**Interfaces:**
- `EpgService.resolveDay(date?, tzOffset?) -> { date, startAt, endAt }` validando `YYYY-MM-DD` y `tzOffset ∈ [-840, 840]`.
- `GET /api/v1/epg?date=YYYY-MM-DD&tzOffset=0` -> `{ date, startAt, endAt, channels: [{ id, number, name, logo, hasCatchup, programs: EpgProgramSummary[] }] }` con todos los canales accesibles `available && isVisible` ordenados por número; programas del canal (por `epgId`) intersectando `[startAt,endAt)`; resalta `isLive` y `catchupAvailable` (oferta activa con catchup soportado y programa dentro de ventana).
- `GET /api/v1/epg/search?q=&tzOffset=&date=` -> `{ items: [{ ...program, channel: { id, number, name, logo } }] }` (mín. 2 caracteres, máx. 50, regex escapada, ventana del día indicado o `[now-1d, now+7d]` si no hay fecha).
- `GET /api/v1/epg/programs/:id` -> `{ program: EpgProgramSummary, channel: {...}, catchupAvailable: boolean }`.
- `POST /api/v1/epg/programs/:id/catchup` (auth) -> `{ proxyUrl, expiresAt, mode:'catchup', programId }`; valida canal visible/disponible, oferta activa con `catchup.supported`, `endAt <= now`, `startAt >= now - catchup.days*24h`; expande plantilla y emite token de proxy TTL entrada; 409 `CATCHUP_NOT_AVAILABLE` si no aplica.
- `GET /api/v1/channels/:id/programs?date=&tzOffset=` (en `ChannelProgramsController`) -> `{ items: EpgProgramSummary[] }` del canal para el día (vacío si no tiene EPG).
- `ChannelsService.listForUser`: rellena `currentProgram` (título, categoría, horas, etc.) buscando `EpgProgram` con `channelTvgId = channel.epgId`, `startAt <= now < endAt`.
- Tests e2e (`test/epg.e2e-spec.ts`): upstream HTTP local con XMLTV (y variante gzip), M3U con 2 canales (`c1` con tvg-id y catchup, `c2` sin tvg-id), sync de ambos, guía por día con `tzOffset` y programa de 23:30 local, búsqueda, ficha, currentProgram en `/channels`, mapeo manual de `c2` vía `PATCH /admin/channels/:id { epgId:'xml.dos' }` y guía lo refleja sin resync EPG, catch-up de programa pasado -> proxyUrl sin URL original y el proxy reproduce el manifiesto del upstream local; programa futuro -> 409; RBAC normal 403 en admin EPG. Commit `feat(api): add EPG guide, catch-up playback and current program` + tests.

### Task 4: Pantalla Guía EPG en Expo + tira de programación real en TV en directo

**Files:** `apps/mobile/src/api/epg.ts`, `src/api/live.ts` (programs con date/tzOffset), `src/api/types.ts`, `src/features/guide/{GuideScreen.tsx,ProgramDetailModal.tsx}`, `src/app/(app)/guide.tsx`, `src/i18n/{es.ts,en.ts}`, `src/features/live/LiveScreen.tsx` (pasar tzOffset a programs).

**Interfaces:**
- `fetchEpgGrid({date, tzOffset})`, `searchEpg({q, tzOffset, date?})`, `fetchEpgProgram(id)`, `requestCatchup(programId)`, `fetchChannelPrograms(channelId, {date?, tzOffset})`.
- `GuideScreen`: cabecera con título, subtítulo, selector de fecha (‹ fecha › + botón “Hoy”) y búsqueda debounced (300 ms); si búsqueda ≥ 2 muestra resultados (tarjetas con canal, hora, título, categoría, icono catch-up) y estado vacío; si no, cuadrícula: ScrollView vertical con ScrollView horizontal dentro; gutter de horas (00:00–23:00, `HOUR_HEIGHT=64`, header 64) + una columna por canal (ancho 200) con header (logo, número, nombre) y timeline `position:relative` de 24 h; bloques de programa `position:absolute` según minutos desde medianoche con `top/height`, color de fondo por categoría/estado, borde primario y barra de progreso si está en curso, icono de catch-up si aplica; canal sin EPG -> columna con header y estado “Sin programación”; sin canales -> estado vacío global; skeleton de carga; error con Reintentar; auto-scroll inicial a la hora actual (vertical) tras cargar.
- `ProgramDetailModal`: Modal con título, canal, rango horario y duración, categoría, rating, descripción (o texto vacío), botón “Ver catch-up” si `catchupAvailable && endAt <= now`; al pulsar pide ticket, muestra spinner/errores y reproduce con `LivePlayer` (key por ticket) en 16:9; botón cerrar.
- `LiveScreen`: `fetchChannelPrograms(selectedId, { tzOffset: new Date().getTimezoneOffset() })` para que `ProgramStrip` muestre la programación real y resalte el programa en curso.
- i18n es/en con claves `epg.*`; tests de diccionarios; typecheck; `expo export -p web`.
- Verificación manual Playwright: login demo → Guía → columnas y bloques visibles → cambiar fecha → buscar “Documental” → abrir ficha → catch-up de un programa pasado del canal Mux Demo HD (reproduce a través del proxy) → TV en directo muestra tira con programas; capturas y 0 errores de consola. Commit `feat(mobile): add EPG grid, program detail and catch-up playback`.

### Task 5: Cierre Fase 3

- `npm run openapi` (nuevos DTOs/ep), `docker-compose.yml` con `FEATURE_EPG: "true"`, README actualizado (EPG, cómo añadir fuente XMLTV por API, catch-up, demo, flags), `.env.example` con `FEATURE_EPG=true`.
- `npm run verify`, `npm run typecheck -w @josetev/mobile`, `npm run export:web`, `docker compose config`, smoke Playwright; revisión final de fase y resumen.
