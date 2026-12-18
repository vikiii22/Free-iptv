# Listas M3U/M3U8 personales y gestión admin — Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or subagent-driven-development. Steps use checkbox syntax.

**Goal:** Permitir listas M3U/M3U8 por usuario (URL/archivo) con canales visibles y reproducibles solo para su dueño, y que admin pueda verlas, actualizarlas, sincronizarlas, deshabilitarlas o borrarlas.

**Architecture:** `Source.ownerId` (`null` = global) reutiliza parser/sync/ofertas/proxy. La resolución de canales (listado, categorías, EPG, playback, addons) filtra ofertas por fuentes permitidas = globales habilitadas + personales habilitadas del usuario. Las listas personales solo importan canales en directo.

**Tech Stack:** NestJS/Mongoose/Vitest, Expo React Native, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-josetev-personal-m3u-lists-design.md`

## Global Constraints

- Máx. 10 listas personales por usuario; 10 MB por archivo; nombres únicos por propietario; prioridad personal por defecto 1 (admin editable); URLs cifradas y nunca devueltas.
- Un usuario solo accede a sus fuentes (404 ajena); admin/support gestionan todas; auditoría `user_source.*` y `source.*`.
- Las listas personales ignoran VOD (solo `kind === 'live'`); ofertas personales nunca visibles/reproducibles por otro usuario.
- No modificar `.env` local.

## Review Focus

- Fuga de canales/ofertas personales por `/channels`, `/epg`, `/channels/:id/playback`, catch-up, `/addons/catalog` o `/addons/streams`.
- Cambio de URL/archivo desde admin refleja canales nuevos y elimina los que ya no están, sin afectar a otros usuarios.
- Límite de listas/nombres duplicados entre usuarios distintos permitido.

### Task 1: Backend multiusuario

**Files:** `sources/schemas/source.schema.ts`, `sources/sources.service.ts`, `sources/sources.sync.service.ts`, `sources/admin-sources.controller.ts`, `sources/me-sources.controller.ts` (nuevo), `sources/sources.module.ts`, `sources/dto/source.dto.ts`, `channels/channels.service.ts`, `epg/epg.service.ts`, `addons/*`, `playback/playback.service.ts`, `test/personal-sources.e2e-spec.ts`.

- [ ] `Source.ownerId`, índice único `{ownerId,name}`, migración `dropIndex('name_1')`/`syncIndexes` en arranque; DTO con `ownerId/ownerEmail/ownerUsername`; crear con `ownerId`/prioridad forzada; `replaceFile`; unicidad por propietario; límite 10 en controlador `/me/sources`.
- [ ] Sync: si `source.ownerId` solo procesa entradas `live` (incrementa `skipped` por el resto); no toca VOD.
- [ ] `MeSourcesController`: GET, POST URL, POST upload, PATCH, PUT file, DELETE, POST sync; auto-sync tras crear/actualizar/reemplazar; auditoría.
- [ ] Admin sources: listado con propietario, PATCH existente sobre personales, PUT `/:id/file`.
- [ ] `ChannelsService.getAllowedSourceIds(userId?)` y filtrado por `offers.sourceId` en listado/categorías/favoritos/playbook (`getPlayableStream(channelId, userId?)`); `EpgService` y `PlaybackService`/`LibraryAddon`/`AddonsService` propagan `userId`.
- [ ] E2E `personal-sources.e2e-spec.ts`: A crea lista y ve/reproduce sus canales; B no los ve ni reproduce; nombres repetidos entre usuarios; límite; admin ve propietario, cambia URL y resincroniza; reemplazo de archivo; deshabilitar/borrar; globales visibles para ambos; addons catalog/streams no filtran canales personales ajenos.

### Task 2: UI usuario y admin

**Files:** `apps/mobile/src/api/{sources.ts,types.ts}`, `apps/mobile/src/api/admin.ts`, `features/sources/MySourcesScreen.tsx` (nuevo), `app/(app)/my-sources.tsx` (nuevo), `features/settings/SettingsScreen.tsx`, `features/live/LiveScreen.tsx`, `features/admin/AdminSources.tsx`, `i18n/{es,en}.ts`.

- [ ] Pantalla Mis listas M3U: añadir URL / subir archivo web, listar con estado/estadísticas/error, editar URL/nombre, reemplazar archivo, sync, activar/desactivar, borrar, botón Ver canales; invalidar `['live']`, `['channels']`, `['epg']`, `['me','sources']`.
- [ ] Accesos desde Ajustes y desde TV en directo; i18n es/en.
- [ ] Admin Fuentes M3U: mostrar Global/propietario, auto-sync al crear URL/archivo, editar fuente (nombre/URL/cron/prioridad/enabled), reemplazar archivo, sync/delete, invalidar listas de canales/EPG.
- [ ] Smoke Playwright: demo añade lista local, ve canales; admin actualiza URL y los canales cambian; 0 errores/fugas.

### Task 3: Cierre

- [ ] `npm run openapi`, README (listas personales, endpoints, límites), `npm run verify`, typecheck mobile, `export:web`, `docker compose config`; commit y resumen.
