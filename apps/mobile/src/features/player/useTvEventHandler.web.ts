export interface TvRemoteEvent {
  eventType: string;
}

/**
 * En web no existe el mando de Android TV; LiveScreen y los controles VLC tienen
 * sus propios atajos de teclado, así que aquí basta con no hacer nada.
 */
export function useTVEventHandler(_handler: (event: TvRemoteEvent) => void): void {
  // No-op en react-native-web.
}
