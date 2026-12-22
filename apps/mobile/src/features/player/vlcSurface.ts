import { Platform } from 'react-native';

/**
 * En Android 16 (y algunos dispositivos móviles) el TextureView de VLC deja el
 * vídeo en negro aunque el audio avance. SurfaceView funciona correctamente en
 * móvil; en Android TV mantenemos el valor por defecto ya validado.
 */
export const VLC_SURFACE_TYPE: 'surface' | undefined =
  Platform.OS === 'android' && !Platform.isTV ? 'surface' : undefined;
