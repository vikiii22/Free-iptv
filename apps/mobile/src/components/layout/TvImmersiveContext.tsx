import { createContext, useContext } from 'react';

export interface TvImmersiveContextValue {
  immersive: boolean;
  setImmersive: (value: boolean) => void;
}

export const TvImmersiveContext = createContext<TvImmersiveContextValue>({
  immersive: false,
  setImmersive: () => undefined,
});

export function useTvImmersive(): TvImmersiveContextValue {
  return useContext(TvImmersiveContext);
}
