import { useTVEventHandler as useNativeTVEventHandler } from 'react-native';

export interface TvRemoteEvent {
  eventType: string;
}

/**
 * Wrapper nativo de useTVEventHandler. En web existe `useTvEventHandler.web.ts`
 * con un no-op porque react-native-web no implementa TVEventHandler.
 */
export function useTVEventHandler(handler: (event: TvRemoteEvent) => void): void {
  useNativeTVEventHandler(handler as never);
}
