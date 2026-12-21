export interface VodFallbackInput {
  format: 'hls' | 'file' | 'transcode';
  hasStarted: boolean;
  startPosition: number;
  lastPosition: number;
}

export interface VodFallbackDecision {
  allowVlc: boolean;
  startPosition: number;
}

export function resolveVodFallbackStart(input: VodFallbackInput): VodFallbackDecision {
  if (!input.hasStarted) {
    return { allowVlc: true, startPosition: input.startPosition };
  }
  if (input.format === 'transcode') {
    return { allowVlc: false, startPosition: input.lastPosition };
  }
  return { allowVlc: true, startPosition: input.lastPosition };
}
