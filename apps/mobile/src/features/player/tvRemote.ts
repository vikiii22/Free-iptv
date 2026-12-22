export interface LiveFullscreenSelectInput {
  isTV: boolean;
  channelId: string;
  selectedId: string | null;
}

export function shouldEnterLiveFullscreen({
  isTV,
  channelId,
  selectedId,
}: LiveFullscreenSelectInput): boolean {
  return isTV && selectedId === channelId;
}

export function nextChannelNumberBuffer(buffer: string, digit: string): string {
  if (!/^[0-9]$/.test(digit)) return buffer;
  return `${buffer}${digit}`.slice(-4);
}

export function channelNumberBufferToNumber(buffer: string): number | null {
  if (!buffer) return null;
  const value = Number(buffer);
  return Number.isFinite(value) ? value : null;
}
