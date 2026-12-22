# TV Remote UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hacer la app usable con mando en Android TV: segundo OK en el canal activo entra en pantalla completa, atajos globales de Live TV, pistas contextuales y atajos de reproductor VOD sin cambiar el flujo de reproducción de VOD/addons.

**Architecture:** Helpers puros en `features/player/tvRemote.ts` para decidir doble OK, zapping numérico y seek; `LiveScreen` orquesta el modo inmersivo con un contexto ligero en `AppShell`, reutilizando el mismo `LivePlayer`; `VlcPlayerControls` escucha eventos TV cuando los controles están ocultos; VOD/addons no reciben lógica de doble OK.

**Tech Stack:** React Native TV (`react-native-tvos`), `useTVEventHandler`, `BackHandler`, `VlcPlayerControls`, Node `tsx` tests.

**Spec:** `docs/superpowers/specs/2026-12-22-tv-remote-ux-design.md`

## Global Constraints

- `PlayerEngine` y ajustes existentes no cambian.
- No commitear sin confirmación del usuario.
- No cambiar el flujo de VOD/addons: nunca doble OK → reproducir/fullscreen.
- No reiniciar el `LivePlayer` al entrar/salir de pantalla completa.
- Mantener `testID` existentes y añadir tests de contrato/unitarios.

## Review Focus

- El foco nunca desaparece al entrar o salir de pantalla completa en Live TV.
- Las teclas numéricas no hacen zapping cuando se está escribiendo en el buscador.
- `Back` sale de pantalla completa antes de abandonar Live TV.
- Los atajos de VOD no alteran el flujo tarjeta → ficha → Ver.
- Seek con mando respeta clamp, ±10/±5 s y no dispara el watchdog.

---

### Task 1: Helpers TV y modo inmersivo de Live TV

**Files:**
- Create: `apps/mobile/src/features/player/tvRemote.ts`, `apps/mobile/src/features/player/tvRemote.test.ts`
- Create: `apps/mobile/src/components/layout/TvImmersiveContext.tsx`
- Modify: `apps/mobile/src/components/layout/AppShell.tsx`
- Modify: `apps/mobile/src/features/live/LiveScreen.tsx`
- Modify: `apps/mobile/src/features/live/ChannelListPanel.tsx`
- Modify: `apps/mobile/src/components/ui/TextField.tsx` (solo si falta `onFocus`/`onBlur` passthrough)
- Modify: `apps/mobile/src/features/player/player.types.ts`, `LivePlayer.tsx`, `VlcLivePlayer.tsx`

**Interfaces:**
- `shouldEnterLiveFullscreen(params: { isTV: boolean; channelId: string; selectedId: string | null }): boolean`
- `nextChannelNumberBuffer(buffer: string, digit: string): string`
- `TvImmersiveContext`: `{ immersive: boolean; setImmersive: (value: boolean) => void }`, `useTvImmersive()`.
- `LivePlayerProps`: `fullscreen?: boolean`, `onToggleFullscreen?: () => void`, `onControlsVisibilityChange?: (visible: boolean) => void`, `onTvZap?: (delta: number) => void`.

**Steps:**
- [ ] Escribir tests fallidos de `shouldEnterLiveFullscreen` y `nextChannelNumberBuffer`; ejecutar y ver fallar.
- [ ] Implementar helpers y hacer pasar tests.
- [ ] Añadir `TvImmersiveContext` y hacer que `AppShell` oculte `Sidebar` en modo inmersivo.
- [ ] En `LiveScreen`, doble OK sobre canal activo activa `tvFullscreen`; `BackHandler` lo desactiva; layout inmersivo mantiene el mismo `LivePlayer`.
- [ ] Pasar `fullscreen`/`onToggleFullscreen` al player y hacer que `VlcLivePlayer` use el estado controlado sin remontar.
- [ ] Añadir foco inicial `hasTVPreferredFocus` en play/pausa al entrar en pantalla completa y foco al canal activo al salir (si el componente está montado).
- [ ] Tests + typecheck + prueba D-pad en `Television_720p`.

### Task 2: Atajos de mando en Live TV y pistas contextuales

**Files:**
- Modify: `apps/mobile/src/features/live/LiveScreen.tsx`
- Modify: `apps/mobile/src/features/live/ChannelListPanel.tsx` (`ChannelRow` long press, hint)
- Modify: `apps/mobile/src/features/player/VlcPlayerControls.tsx` (atajos con controles ocultos: OK mostrar, media keys, ←/→ seek, ↑/↓ zap si se pasa callback)
- Modify: `apps/mobile/src/i18n/es.ts`, `apps/mobile/src/i18n/en.ts`
- Test: `apps/mobile/src/features/player/tvRemote.test.ts`, `apps/mobile/src/features/player/vlcTvControls.test.ts`

**Steps:**
- [ ] Tests de helpers para seek TV (`previewSeekSeconds` existente) y nuevo estado de pistas; tests de contrato de `VlcPlayerControls` (atajos ocultos) y `LiveScreen` (CH±, números, ignorar búsqueda).
- [ ] Implementar en `LiveScreen` `useTVEventHandler`: `channelUp`/`channelDown`, dígitos con buffer temporal salvo búsqueda enfocada, `playPause`/`play`/`pause`; manejar zapping en pantalla completa cuando controles ocultos.
- [ ] `ChannelListHint` muestra la pista contextual TV; `ChannelRow` admite `onLongPress` y alterna favorito.
- [ ] `VlcPlayerControls` escucha eventos TV con controles ocultos y notifica `onControlsVisibilityChange`; no rompe `VlcSeekBar` ni pickers.
- [ ] Prueba en emulador: CH±, números, ↑↓ en fullscreen, OK oculto muestra controles, media play/pause, Back y foco.

### Task 3: Atajos de mando en reproductor VOD/addons sin doble OK

**Files:**
- Modify: `apps/mobile/src/features/player/VlcPlayerControls.tsx` (reutilizado por `VlcVodPlayer`)
- Modify: `apps/mobile/src/features/vod/VlcVodPlayer.tsx` si hace falta para `onControlsVisibilityChange`/foco
- Tests: `apps/mobile/src/features/player/vlcTvControls.test.ts`, `apps/mobile/src/features/vod/vodFallback.test.ts` sin cambios de flujo; test de contrato de que VOD/addons no contienen lógica de doble OK ni auto-fullscreen.

**Steps:**
- [ ] Confirmar por test de contrato que `AddonsScreen`/`VodDetailScreen` mantienen un único `onPress` de reproducción y no llaman a pantalla completa en el segundo toque.
- [ ] Reutilizar atajos de `VlcPlayerControls` en VOD (OK oculto muestra controles, media keys, ←/→ seek con clamp/transcode, Back natural del modal/pantalla).
- [ ] Prueba manual en `Television_720p` si el VOD no crashea; si el emulador API 26 sigue crasheando al abrir VOD, reportar limitación y validar con tests + Pixel.
- [ ] Typecheck + tests mobile completos.

### Task 4: Validación final y documentación

**Files:**
- Modify: README/docs si se añaden atajos TV al manual.
- Modify: `docs/superpowers/specs/2026-12-22-tv-remote-ux-design.md` solo si hace falta sincronizar.

**Steps:**
- [ ] `npm run typecheck -w @josetev/mobile && npm run test -w @josetev/mobile`
- [ ] Prueba manual D-pad en `Television_720p` y reportar evidencia/limitaciones.
- [ ] No commitear sin pedir confirmación.
