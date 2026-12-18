# JoseteV — Listas M3U/M3U8 personales y gestión admin (diseño)

Fecha: 2026-12-18
Estado: propuesto (pendiente de aprobación)

## Intención

Permitir que **cada usuario añada su propia lista M3U/M3U8** (URL o archivo) y que sus canales aparezcan en **TV en directo** y **Guía** solo para él, mientras **administración puede ver, actualizar (URL/archivo, nombre, cron, prioridad, enabled), sincronizar, deshabilitar o borrar** cualquier lista personal o global desde el panel admin.

## Enfoque elegido

Reutilizar el pipeline existente de `Source` + `Channel` + ofertas + proxy, añadiendo propiedad (`ownerId: ObjectId | null`, `null` = fuente global):

- `ownerId` en `Source`; nombre único por propietario (`{ownerId, name}`), prioridad por defecto 1 para listas personales (admin puede cambiarla), máximo 10 listas personales por usuario.
- Las listas personales importan **solo canales en directo** (las películas/series de un M3U personal se ignoran y se reportan como `skipped`) para no mezclar/liberar metadatos VOD entre usuarios.
- Un canal con el mismo `tvg-id`/nombre que uno global comparte documento y ofertas; las ofertas personales solo son visibles/reproducibles para su dueño.
- **Aislamiento en resolución:** el listado de canales, categorías, EPG/guía, catch-up, playback de canal y addons resuelven ofertas usando solo fuentes globales habilitadas + fuentes habilitadas del usuario autenticado. Un usuario no puede ver ni reproducir por ID los canales/ofertas de otro.
- `available` del canal sigue siendo global (hay alguna oferta habilitada), pero el acceso se filtra por `offers.sourceId ∈ fuentes permitidas`.
- Endpoints de usuario `/api/v1/me/sources`: `GET`, `POST` (URL), `POST /upload` (multipart M3U, 10 MB), `PATCH /:id` (nombre, URL, enabled, cron), `PUT /:id/file` (reemplazar archivo), `DELETE /:id`, `POST /:id/sync`. Crear/actualizar URL/archivo sincroniza automáticamente y devuelve la fuente con su estado; errores de sync quedan en `lastSyncStatus/lastSyncError`.
- Admin `/api/v1/admin/sources`: incluye `ownerId`, `ownerEmail`, `ownerUsername`; `PATCH` ya existente sirve para editar cualquier fuente; se añade `PUT /admin/sources/:id/file` para reemplazar archivo; sync/delete existentes funcionan sobre personales y globales. La UI admin muestra propietario y permite editar URL/nombre/cron/prioridad/enabled, reemplazar archivo, sincronizar, deshabilitar y borrar.
- **UI usuario:** nueva pantalla “Mis listas M3U” (`/my-sources`) accesible desde Ajustes y desde un acceso en TV en directo: añadir por URL o subir archivo (web), pegar URL, ver estado/estadísticas/error, actualizar URL/archivo, sincronizar, activar/desactivar, borrar y botón “Ver canales”. Al sincronizar se invalidan listas de canales/EPG para que aparezcan al instante.
- **UI admin:** en Contenido → Fuentes M3U, crear URL/archivo sincroniza automáticamente y se refrescan canales; formulario de edición por fuente y reemplazo de archivo; etiqueta Global / `usuario (email)`.
- Seguridad: URLs cifradas y nunca devueltas; validación SSRF y límites existentes; un usuario solo puede tocar sus fuentes (404 si no es suya); admin/support gestionan todas; auditoría de acciones de usuario (`user_source.*`) y admin (`source.*`).

## Alternativas descartadas

- **Colección y canales separados por usuario:** aislamiento máximo pero duplica parser/sync, rompe reutilización de proxy/EPG/categorías/favoritos y complica el panel admin; no se elige.
- **Solo global (lo actual):** no cumple que cada usuario añada su lista.

## Fuera de alcance

- Importar películas/series VOD desde listas personales (se puede añadir después con propiedad en `MediaItem`).
- Subida de archivo nativa con selector del sistema (en web funciona; en nativo se puede pegar URL; se puede añadir `expo-document-picker` después).
- Reparto/planes sobre listas personales (límite fijo 10 listas/usuario).

## Verificación

- E2E: usuario A crea lista por URL (auto-sync) y ve sus canales; usuario B no los ve ni puede reproducirlos; admin ve propietario, cambia URL y resincroniza (canales de A cambian), deshabilita/borra; globales siguen visibles para ambos; addons catalog/streams no filtran canales personales ajenos.
- Unit: filtros de nombres por propietario/límite; parseo de canales personales ignorando VOD.
- Smoke Playwright: Ajustes → Mis listas M3U → añadir URL local → “Ver canales” muestra los canales en Directo; admin actualiza la URL y los canales cambian.
