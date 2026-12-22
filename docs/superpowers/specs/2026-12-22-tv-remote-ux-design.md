# UX de mando para Android TV (2026-12-22)

## Objetivo

Mejorar el uso de la app con mando en Android TV sin cambiar el flujo de VOD/addons:
Live TV gana pantalla completa con doble `OK` sobre el canal activo, atajos globales
de mando y pistas contextuales; VOD/addons mantienen `tarjeta → ficha → Ver` y solo
añaden atajos dentro del reproductor.

## Decisiones

### Live TV

- `OK` sobre un canal distinto: selecciona y reproduce en el reproductor de la pantalla.
- `OK` sobre el canal que ya está activo (TV): entra en pantalla completa reutilizando
  el mismo `LivePlayer` montado, sin reiniciar la reproducción.
- Pantalla completa = modo inmersivo de la pantalla: se ocultan sidebar, cabecera,
  lista de canales y programa; el reproductor ocupa todo el contenido.
- `Back`: si hay modal de pista/selector se cierra primero (comportamiento existente);
  si no, sale de pantalla completa y vuelve a la vista normal con el canal activo
  enfocado/visible.
- `OK` sobre el botón de pantalla completa en controles o en `VlcPlayerControls`
  alterna el modo; en modo inmersivo el icono muestra “Salir de pantalla completa”.
- Foco al entrar en pantalla completa: `play/pause` enfocable y con foco visible/inicial
  (vía `hasTVPreferredFocus` de controles VLC). Al salir se intenta restaurar foco en
  el canal activo.
- Mando:
  - `CH+` / `CH-` (eventos `channelUp`/`channelDown`): zapping siempre.
  - Teclas `0–9`: buffer de número de canal (1,2 s) para sintonizar por número; ignorar
    si el foco está en el buscador de texto.
  - `↑`/`↓`: zapping cuando el reproductor está en pantalla completa y los controles
    están ocultos; si los controles están visibles navegan por controles.
  - `OK` con controles ocultos: muestra controles.
  - `←`/`→` con controles ocultos y contenido seekable (catch-up): seek ±10 s, o ±5 s
    si la duración es < 120 s, con indicador en la barra/tiempo.
  - Teclas media `playPause`/`play`/`pause`: pausan/reanudan.
  - Mantener `OK` sobre un canal: alterna favorito (acción secundaria) y muestra pista.
- Pistas contextuales (i18n es/en):
  - Lista: `OK Ver · OK otra vez Pantalla completa · ↑↓ / CH± Zap · 0–9 Canal · Mantén OK Favorito`.
  - Pantalla completa (al entrar, temporal): `OK Pausa/Reanudar · ↑↓ Zap · ←→ ±10 s · Back Salir`.
- Layout TV híbrido: se conserva la navegación por sidebar + lista + reproductor; la
  pantalla completa oculta sidebar mediante un contexto de modo inmersivo en `AppShell`.

### VOD y addons

- **No** hay doble `OK` para reproducir ni auto-fullscreen desde tarjeta/ficha.
- El flujo normal se mantiene: tarjeta → ficha → `Ver` → reproductor.
- Dentro del reproductor VOD/addon (controles VLC), con mando:
  - `OK` con controles ocultos: muestra controles (no inicia reproducción por sí solo).
  - `playPause`/`play`/`pause`: pausa/reanuda.
  - `←`/`→` con controles ocultos y contenido seekable/no transcode: seek ±10 s (±5 s
    si duración < 120 s), respetando clamp y el watchdog.
  - `Back`: si el modal de pantalla completa está abierto lo cierra; si no, navegación
    normal de la pantalla.
  - Navegación por controles VLC y pickers de audio/subtítulos existente.

## Patrones de diseño aplicados

- Android TV: eficiencia, predictibilidad, foco siempre visible, `Back` siempre
  retrocede un nivel y `OK`/media keys con semántica de reproducción consistente.
- “Seleccionar lo ya activo expande”: evita temporizadores de doble clic.
- Pistas contextuales de mando y foco recordado/restaurado al cerrar capas.
- Navegación por ejes: sidebar vertical + lista vertical + contenido horizontal.

## No objetivos

- No cambiar el layout a una app totalmente distinta tipo “player-first” con overlay.
- No añadir gestos táctiles nuevos.
- No implementar TV en web.
- No rehacer el reproductor ExoPlayer nativo ni sus controles nativos; los atajos
  nuevos se aplican a los controles propios VLC, que es el reproductor con controles
  propios y el usado en TV cuando aplica. El doble OK/pantalla completa de Live TV
  funciona también con ExoPlayer a nivel de pantalla.
- No commitear automáticamente: el usuario pidió revisar antes de commitear en esta
  fase.

## Validación

- Tests unitarios de helpers puros (selección de canal, zapping por número, atajos).
- Tests de contrato de UI TV (AvatarMenu ya corregido; controles VLC/pistas).
- Typecheck + tests mobile.
- Prueba manual con D-pad en `Television_720p`: doble OK, Back, CH±, números, ↑↓,
  seek en catch-up/VOD si está disponible, foco visible y restaurado.
