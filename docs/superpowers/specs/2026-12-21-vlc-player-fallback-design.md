# Reproductor VLC como fallback secundario (Android/iOS nativo)

Fecha: 2026-12-21
Estado: diseño propuesto (pendiente de aprobación)

## 1. Intención y objetivo

Añadir **VLC** como segundo motor de reproducción nativo en la app JoseteV para
**todos los reproductores**:

- TV en directo (`LiveScreen` y `MiniLivePlayer` de Home).
- Catch-up de la Guía (`ProgramDetailModal`, que reutiliza `LivePlayer`).
- VOD (`VodDetailScreen`) y addons (`AddonsScreen`), que usan `PlayerVod`.

El usuario podrá elegir en Ajustes entre:

- **Automático (Nativo → VLC)** *(por defecto)*: ExoPlayer primero; si falla o se
  cuelga, se usa VLC automáticamente con el mismo contenido.
- **Nativo (ExoPlayer)**: solo ExoPlayer, como hasta ahora.
- **VLC**: fuerza VLC desde el primer intento.

El objetivo inmediato es reproducir también canales que ExoPlayer no puede
decodificar en Android (p. ej. MPEG-2) o streams problemáticos, sin depender de
FFmpeg, y ofrecer VLC como alternativa manual para cualquier reproducción.

## 2. Fuera de alcance / no objetivos

- VLC en web: la web sigue con `LivePlayer.web.tsx` / `PlayerVod.web.tsx`
  (`hls.js`, `<video>` y `mpegts.js`).
- Picture-in-picture, casting, Chromecast o reproducción en segundo plano con
  VLC: `rn-vlc-plyr` no soporta PiP/casting; con VLC el vídeo es solo en primer
  plano. El reproductor nativo conserva PiP.
- Lanzar la app externa de VLC mediante Intent de Android.
- Añadir funcionalidades nuevas de torrents/subtítulos que el `PlayerVod` nativo
  actual no implementa (p. ej. cues laterales de transcode). VLC tendrá paridad
  con el comportamiento nativo actual.
- Compilar/probar iOS en este entorno (no hay macOS/Xcode); el código quedará
  preparado para iOS mediante la misma librería, pero solo se valida Android.

## 3. Enfoques considerados

### A. `rn-vlc-plyr` + `react-native-nitro-modules` — **elegido**

- Nueva arquitectura (Nitro/Fabric), Expo SDK 53+, React Native >= 0.79.
- API completa de reproductor: `useVlcPlayer`, `VlcPlayerView`,
  `VlcFullscreenModal`, eventos `statusChange`, `timeUpdate`, `loaded`, `error`,
  `buffering`, `tracksChange`, `ended`; métodos `play`, `pause`, `seek`,
  `setAudioTrack`, `setSubtitleTrack`, `reload`.
- Usa `org.videolan.android:libvlc-all:3.7.7` (16 KB alineado) y
  `libvlc`/MobileVLCKit 3.7.
- Permite un único objeto `VlcPlayer` compartido entre vista normal y modal a
  pantalla completa sin recargar el medio.
- Contras: añade dependencia nativa `react-native-nitro-modules` y ~25 MB por
  ABI; no tiene PiP. Debe validarse la compilación con Expo SDK 58 / RN 0.88
  (`react-native-tvos@0.88`) y Nitro 0.37.2.

### B. `@wekor/react-native-vlc-player`

- Componente Fabric directo sin Nitro; `libvlc-all:3.7.4` (16 KB alineado).
- API más reducida, proyecto muy joven (v0.5.3, pocas estrellas), sin modal de
  pantalla completa ni reproducción en background; exigiría más trabajo propio.
- Se descarta como primera opción, pero es la alternativa si Nitro bloquea el
  build y el usuario lo aprueba.

### C. Wrapper nativo propio sobre libVLC

- Máximo control, pero mucho más código Kotlin/Swift, mantenimiento y riesgo.
- Descartado.

## 4. Restricciones técnicas

- El proyecto ya tiene `apps/mobile/android/` generado; no se debe ejecutar un
  `prebuild --clean` que borre personalizaciones. La integración se hace con
  autolinking de Expo/RN y rebuild del development build Android.
- El emulador Pixel usa Android 16 con páginas de 16 KB. `libvlc-all 3.7.7`
  está alineado a 16 KB.
- `react-native-tvos` está aliaseado como `react-native` (`0.88.2-0`). Hay que
  verificar que Nitro compila en Android con esta variante.
- La app usa edge-to-edge y safe area global en `_layout.tsx`; los controles
  propios de VLC deben respetar los bordes del frame del reproductor.
- El repositorio tiene cambios sin commit del usuario; el trabajo debe
  convivir con ellos y no revertirlos.

## 5. Modelo de ajustes y contrato API

### Tipo

```ts
type PlayerEngine = 'auto' | 'native' | 'vlc';
interface PlayerSettings {
  liveBufferSeconds: number; // existente
  playerEngine: PlayerEngine; // nuevo, por defecto 'auto'
}
```

### API (`PATCH /api/v1/auth/me`)

- `PlayerSettingsDto` (respuesta `PublicUserDto.playerSettings`): añade
  `playerEngine` obligatorio con enum `auto|native|vlc`.
- Nuevo `UpdatePlayerSettingsDto` para la petición con:
  - `liveBufferSeconds?: number` validado 5..120.
  - `playerEngine?: 'auto'|'native'|'vlc'` validado con `@IsIn`.
  - Ambos opcionales para permitir parches parciales sin pisar el otro campo.
- `UpdateMeDto.playerSettings?: UpdatePlayerSettingsDto`.
- `User.playerSettings` y su valor por defecto incluyen `playerEngine: 'auto'`.
- `auth.mapper.ts` normaliza valores ausentes/legacy a `'auto'` y buffers fuera
  de rango al valor por defecto; usuarios existentes sin el campo reciben
  `'auto'` sin migración destructiva.
- `auth.service.updateMe` fusiona el parche con los ajustes actuales normalizados
  (si solo llega `liveBufferSeconds`, conserva `playerEngine`, y viceversa).
- Regenerar `docs/openapi.json` y `packages/contracts/src/generated.ts`.
- Tests API: valor por defecto, actualización de solo `playerEngine`, de solo
  `liveBufferSeconds`, actualización conjunta, valor inválido → 400.

### UI de Ajustes

- Nuevo `PlayerSection.tsx`, visible solo en Android/iOS (`Platform.OS !== 'web'`),
  insertado en `SettingsScreen` después de Apariencia.
- Card "Reproductor" con tres opciones tipo radio, con título y descripción
  corta:
  - `Automático (Nativo → VLC)` — `settings.playerEngine.autoHint`.
  - `Nativo (ExoPlayer)` — `settings.playerEngine.nativeHint`.
  - `VLC` — `settings.playerEngine.vlcHint`.
- `testID`: `settings-player-engine-auto`, `settings-player-engine-native`,
  `settings-player-engine-vlc`.
- Al pulsar: `updateProfile({ playerSettings: { playerEngine } })`; estado
  ocupado, error con `translateApiError` y mensaje de guardado. La respuesta
  actualiza `AuthProvider.user` y afecta a las siguientes reproducciones.
- Claves i18n nuevas en `es.ts` y `en.ts`.
- Incluir una línea de atribución discreta: "Reproducción alternativa con VLC /
  libVLC (LGPL-2.1)".

## 6. Librería nativa e integración

- Añadir dependencias en `apps/mobile`:
  - `rn-vlc-plyr@1.5.0` (o `^1.5.0`).
  - `react-native-nitro-modules@^0.37.2`.
- No añadir el config plugin de background audio (no se soporta reproducción en
  segundo plano con VLC en este diseño).
- Rebuild del development build Android (Gradle `assembleDebug`/`expo run:android`
  sin prebuild destructivo) e instalar en `emulator-5554`.
- Verificar que el APK contiene `libvlc.so`, `libvlcjni.so` y que la app arranca
  en el emulador de 16 KB.
- Si `react-native-nitro-modules` no compila con RN 0.88/tvos, **parar y
  reportar**; no cambiar de librería sin aprobación.

## 7. Arquitectura de motores y fallback

### Helpers puros y preferencia

- Nuevo `features/player/playerEngine.ts`:
  - `PlayerEngineMode = 'auto' | 'native' | 'vlc'`.
  - `ActiveEngine = 'native' | 'vlc'`.
  - `normalizePlayerEngine(value): PlayerEngineMode` (inválido → `auto`).
  - `isVlcAvailable(platform): boolean` (true en `android`/`ios`).
  - `initialPlayerEngine(mode, vlcAvailable): ActiveEngine`:
    - `vlc` + disponible → `vlc`; en otro caso → `native`.
  - `shouldFallbackToVlc(mode, current, vlcAvailable): boolean`:
    - solo `mode === 'auto' && current === 'native' && vlcAvailable`.
- Hook `usePlayerEngineMode()` que lee
  `useAuth().user?.playerSettings?.playerEngine ?? 'auto'` y normaliza.
- Los componentes web no importan nada de VLC ni de estos helpers nativos.

### `LivePlayer` nativo adaptativo (Live, Catch-up y MiniLivePlayer)

Se reorganiza el archivo nativo `features/player/LivePlayer.tsx` como
dispatcher adaptativo:

- `ExpoLivePlayer.tsx`: implementación actual de `expo-video` (bufferOptions,
  watchdog de 10 s, tracks, controles nativos), con `contentType` explícito.
  Conserva sus testID y callbacks.
- `VlcLivePlayer.tsx`: implementación con `rn-vlc-plyr` y controles propios.
- `LivePlayer.tsx`: orquesta motor y fuentes. Nueva prop en
  `LivePlayerProps`: `directSrc?: string` (el `directProxyUrl` del ticket).
  `fallbackSrc` sigue siendo el `transcodeProxyUrl` y en web se ignora
  `directSrc`.

Reglas de selección:

- **Web**: `LivePlayer.web.tsx` sin cambios (ignora `directSrc`).
- **`vlc` forzado**: usa VLC directamente.
  - Fuentes VLC: si existe `directSrc`, primero `directSrc` (TS continuo);
    después `src` (HLS) si es distinto; después error.
  - Catch-up sin `directSrc`: usa `src`.
- **`native`**: solo `ExpoLivePlayer`.
  - Mantiene la cadena actual de fuentes nativas:
    `direct` (si `directSrc`) → `hls` → `progressive` → `transcode` (si
    `fallbackSrc`) → `onError`.
  - Un timeout de watchdog se trata como fallo de la etapa y avanza a la
    siguiente.
- **`auto`**:
  - Empieza por ExoPlayer con la misma fuente inicial (`direct` si hay
    `directSrc`, si no `hls`).
  - Ante el **primer error o timeout** de ExoPlayer y con VLC disponible, cambia
    inmediatamente a VLC (no sigue probando variantes nativas).
  - VLC usa la cadena de fuentes VLC (direct TS → HLS).
  - Si VLC también agota sus fuentes, llama a `onError` y se muestra el
    overlay/retry existente de la pantalla.
- Un `retry` manual o el reintento automático de la pantalla remonta el
  reproductor; en `auto` se vuelve a empezar por ExoPlayer.

Integración en pantallas:

- `LiveScreen` y `MiniLivePlayer` dejan de gestionar `nativeStage`/fallback
  manual: pasan `src=proxyUrl`, `directSrc=directProxyUrl`,
  `fallbackSrc=transcodeProxyUrl`. `onError` solo programa el retry/errores
  existentes. `key` incluye ticket/attempt para remontar en reintentos.
- `ProgramDetailModal` sigue usando `LivePlayer` con `src=proxyUrl`,
  `live=false`; hereda automáticamente el fallback.
- `MiniLivePlayer` conserva `startMuted` y el botón de reintento.

### `PlayerVod` nativo adaptativo (VOD y Addons)

- Renombrar la implementación actual de `expo-video` a `ExpoVodPlayer.tsx`.
- Nuevo `VlcVodPlayer.tsx` con VLC y controles propios.
- `PlayerVod.tsx` pasa a ser dispatcher:
  - Lee `usePlayerEngineMode()`.
  - `native` o `auto`: inicia `ExpoVodPlayer`.
  - `vlc`: inicia `VlcVodPlayer`.
  - En `auto`, error o watchdog de 10 s de `ExpoVodPlayer` → cambia a
    `VlcVodPlayer`; error de VLC → `onError(message)`.
  - En `native`, errores van directos a `onError`.
  - En `fallback`/`forced`, `VlcVodPlayer` recibe las mismas props y callbacks
    que el reproductor nativo.
- `PlayerVod.web.tsx` no se modifica.
- `VodDetailScreen` y `AddonsScreen` no cambian su contrato con `PlayerVod`.

#### Reanudación y fallback en VOD (decisión del builder check)

El dispatcher de `PlayerVod` mantiene:

- `hasStartedRef`: se marca al recibir `onPlaying`.
- `lastPositionRef`: empieza en `startPosition` y se actualiza con cada
  `onProgress(positionSeconds, durationSeconds)`.

Reglas en modo `auto`:

- **Fallo/colgado antes de empezar** (`hasStartedRef=false`): VLC arranca con el
  `startPosition` original (o 0), sin seek adicional si es `transcode`.
- **Fallo/colgado tras empezar** (`hasStartedRef=true`):
  - `format === 'hls' | 'file'`: VLC arranca en `lastPositionRef` (seek al
    recibir `loaded`), reanudando donde se quedó ExoPlayer.
  - `format === 'transcode'`: el offset está horneado en el stream del servidor y
    no se puede hacer seek en el mismo stream; no se intenta fallback a mitad de
    reproducción y se llama a `onError` para que la pantalla ofrezca su reintento
    actual. Sí se permite fallback a VLC si el fallo es de arranque (VLC reproduce
    el MPEG-TS de transcode desde su inicio).
- **VLC forzado** funciona para los tres formatos; en `transcode` no hace seek
  inicial y reporta el tiempo que expone el stream.
- Un error de VLC nunca vuelve a ExoPlayer en el mismo montaje (evita bucles);
  se propaga `onError`.

#### Watchdog VOD (decisión del builder check)

- Watchdog de **10 s sin progreso real** (avance de `currentTime` ≥ 0,25 s o paso
  de `playing` real), no solo de estado `loading`/`buffering`.
- Se reinicia con cada avance de posición, al entrar en `playing` y al reanudar
  tras pausa; **no corre mientras el usuario mantiene pausa** ni tras `ended`.
- Aplica en `ExpoVodPlayer` y `VlcVodPlayer`, y se evalúa en todos los modos:
  - `native`: al agotarse llama `onError('playback-timeout')`.
  - `auto`: en ExoPlayer cuenta como fallo para el fallback; en VLC llama
    `onError`.
  - `vlc`: al agotarse llama `onError`.
- El watchdog de LivePlayer sigue la misma filosofía: 10 s sin primer frame o
  sin avance tras haber arrancado, sin contar pausa explícita del usuario.

### Operabilidad en Android TV (decisión del builder check)

VLC debe ser completamente usable con mando D-pad, tanto en inline como en
pantalla completa:

- `VlcPlayerControls` usa `Pressable` enfocables con foco visible; orden de foco
  lógico: play/pausa → mute → (seek en VOD/catch-up) → audio → subtítulos →
  pantalla completa.
- `VlcSeekBar` es un control enfocable (`accessibilityRole="adjustable"`):
  - Táctil: pulsar/arrastrar para hacer seek.
  - D-pad: izquierda/derecha ±10 s (o ±5 s si la duración es corta), con
    indicador visual de posición; el foco del mando queda atrapado en la barra
    mientras se ajusta y `select`/play confirma; acciones de accesibilidad
    `increment`/`decrement` equivalentes.
- `VlcFullscreenModal`: renderiza los mismos controles dentro del modal, enfoca
  inicialmente play/pausa (o salir de pantalla completa), permite abrir
  pickers de audio/subtítulos y salir con Back del mando.
- Se valida con el AVD `Television_720p` si el emulador puede arrancarse, o con
  eventos D-pad por ADB/teclado si no; si no se puede validar TV, se reporta
  explícitamente.

### Paridad de `VlcVodPlayer`

- Reproducción: autoplay, `startPosition` (seek al recibir `loaded` si la fuente
  es seekable y no es `transcode`), pausa/reanudar, mute, pantalla completa.
- Progreso: `timeUpdate` convertido a segundos; `onProgress(positionSeconds,
  durationSeconds)` con el mismo intervalo (~1 s) que el nativo;
  `onEnded(duration, duration)`.
- Controles propios: barra de seek (`VlcSeekBar`), tiempos, play/pausa, mute,
  pantalla completa, selector de audio y subtítulos.
- Pistas: `tracksChange`; audio/subtítulos vía `setAudioTrack`/`setSubtitleTrack`.
- `format === 'transcode'`: no intentar seek inicial (el servidor ya arranca en
  `startSeconds`); reportar el tiempo que expone VLC. Sin cues/subtítulos
  laterales nuevos (paridad con el nativo actual).
- Sin PiP ni controles nativos de PiP en la UI VLC.

### Controles propios de VLC

Componentes compartidos:

- `VlcPlayerControls`:
  - Overlay superior: título, badge `VLC`, botones de audio/subtítulos con
    `TrackPickerModal` existente.
  - Overlay central: spinner mientras `opening`/`buffering`; botón play/pausa.
  - Barra inferior: play/pausa, mute, (seek + tiempos si es VOD/catch-up
    seekable), pantalla completa.
  - Auto-ocultación a los 3 s reproduciendo; tap en el vídeo muestra/oculta.
  - Botones `Pressable` con `accessibilityRole="button"`, foco visible y
    navegación D-pad completa; el seek (cuando aplica) usa `VlcSeekBar`.
- `VlcSeekBar` (táctil + D-pad/accesibilidad) según la sección de Android TV.
- `VlcFullscreenModal` de `rn-vlc-plyr` muestra el mismo `VlcPlayer` y los
  mismos controles.
- `VlcLivePlayer` usa `mediaOptions` de cacheo de red (~1 s) para directo; no
  muestra el selector de `bufferSeconds` (es específico de ExoPlayer). El valor
  de Ajustes se conserva para ExoPlayer.
- Watchdog VLC: si el estado permanece `opening`/`buffering` sin evento
  `playing`/progreso durante 10 s, se trata como error (avanza fuente/motor o
  llama `onError`).

## 8. Archivos previstos

API:
- `apps/api/src/auth/schemas/user.schema.ts`
- `apps/api/src/auth/dto/auth.dto.ts`
- `apps/api/src/auth/dto/auth-responses.dto.ts`
- `apps/api/src/auth/auth.mapper.ts`
- `apps/api/src/auth/auth.service.ts`
- tests e2e/unitarios de auth
- `docs/openapi.json`, `packages/contracts/src/generated.ts` (regenerados)

Mobile:
- `apps/mobile/package.json` (dependencias VLC/Nitro)
- `apps/mobile/src/api/types.ts` (si aplica; tipos generados)
- `apps/mobile/src/features/settings/PlayerSection.tsx`
- `apps/mobile/src/features/settings/SettingsScreen.tsx`
- `apps/mobile/src/i18n/es.ts`, `apps/mobile/src/i18n/en.ts`
- `apps/mobile/src/features/player/playerEngine.ts` (+ tests)
- `apps/mobile/src/features/player/nativePlayback.ts` (+ tests actualizados)
- `apps/mobile/src/features/player/player.types.ts`
- `apps/mobile/src/features/player/LivePlayer.tsx` (dispatcher)
- `apps/mobile/src/features/player/ExpoLivePlayer.tsx`
- `apps/mobile/src/features/player/VlcLivePlayer.tsx`
- `apps/mobile/src/features/player/VlcPlayerControls.tsx`
- `apps/mobile/src/features/player/VlcSeekBar.tsx`
- `apps/mobile/src/features/vod/PlayerVod.tsx` (dispatcher)
- `apps/mobile/src/features/vod/ExpoVodPlayer.tsx`
- `apps/mobile/src/features/vod/VlcVodPlayer.tsx`
- `apps/mobile/src/features/live/LiveScreen.tsx`
- `apps/mobile/src/features/home/MiniLivePlayer.tsx`

## 9. Verificación

Automática:
- Tests unitarios móviles: normalización de ajustes, selección inicial
  (`auto`/`native`/`vlc`), transiciones de fallback, watchdog y fuentes VLC
  direct/HLS.
- `npm run typecheck -w @josetev/mobile`, `npm run typecheck -w @josetev/api`.
- Tests API + e2e de actualización parcial de `playerSettings`; regenerar
  OpenAPI y contratos; e2e de proxy existentes sin regresiones.
- `npm run export:web` para confirmar que web sigue compilando.
- Build nativo Android e instalación en el emulador de 16 KB.

Manual en emulador:
- Ajustes muestra las 3 opciones, guarda y persiste tras recargar/reabrir.
- **VLC forzado**: directo H.264 (516/517), canal MPEG-2 (384/215), catch-up,
  VOD y addon; controles play/pausa, audio/subtítulos, seek VOD, fullscreen,
  carga/errores.
- **Automático**: canal H.264 usa ExoPlayer (sin badge VLC); canal MPEG-2 falla
  en ExoPlayer y pasa solo a VLC; VOD/catch-up/addon forzados o con fallo
  simulado pasan a VLC.
- **Nativo**: MPEG-2 sigue fallando sin activar VLC.
- TV/D-pad: navegación completa por controles VLC, seek ±10 s en VOD/catch-up y
  entrada/salida de pantalla completa con Back.
- Web no muestra la sección Reproductor ni cambia su comportamiento.

## 10. Riesgos y decisiones abiertas para el build

- Compatibilidad de Nitro 0.37.2 con RN 0.88 / `react-native-tvos` y Gradle 9:
  se valida en el primer build. Si falla, se detiene y se consulta antes de
  cambiar de librería.
- Aumento de tamaño del APK por libVLC (~25 MB/ABI) y mayor tiempo de build.
- Sin PiP/casting/background en VLC (limitación aceptada).
- iOS no se compila aquí; requiere `pod install` y build en macOS.
- Licencia LGPL-2.1 de libVLC: incluir atribución visible.
