import React, { useId } from 'react';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

interface MarkProps {
  size?: number;
}

export function JosetevMark({ size = 48 }: MarkProps): React.JSX.Element {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const tileId = `jvTile${uid}`;
  const playId = `jvPlay${uid}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512" accessibilityElementsHidden>
      <Defs>
        <LinearGradient id={tileId} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#6C4DFF" />
          <Stop offset="0.58" stopColor="#6D5BFF" />
          <Stop offset="1" stopColor="#2EE6C5" />
        </LinearGradient>
        <LinearGradient id={playId} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#2EE6C5" />
          <Stop offset="1" stopColor="#8BE9FF" />
        </LinearGradient>
      </Defs>
      <Rect width="512" height="512" rx="116" fill="#070B18" />
      <Rect x="28" y="28" width="456" height="456" rx="98" fill={`url(#${tileId})`} />
      <Rect
        x="28"
        y="28"
        width="456"
        height="456"
        rx="98"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.18"
        strokeWidth="4"
      />
      <Rect x="98" y="132" width="316" height="212" rx="46" fill="#070B18" fillOpacity="0.92" />
      <Rect x="192" y="352" width="128" height="22" rx="11" fill="#070B18" fillOpacity="0.9" />
      <Path
        d="M206 180 H248 V270 C248 300 226 320 194 320 C174 320 156 312 142 298 L164 268 C172 276 181 280 190 280 C200 280 206 275 206 264 Z"
        fill="#F4F6FF"
      />
      <Path
        d="M282 208 C282 199 292 194 300 199 L358 231 C366 236 366 248 358 253 L300 285 C292 290 282 285 282 276 Z"
        fill={`url(#${playId})`}
      />
      <Circle cx="372" cy="136" r="14" fill="#F4F6FF" fillOpacity="0.92" />
    </Svg>
  );
}
